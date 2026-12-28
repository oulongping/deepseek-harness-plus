package com.dsh.auth.enterprise;

import com.dsh.auth.enterprise.EnterpriseDtos.CreatedToken;
import com.dsh.auth.enterprise.EnterpriseDtos.TokenRow;
import com.dsh.auth.security.AdminDataScopeService;
import com.dsh.auth.user.User;
import com.dsh.auth.user.UserRepository;
import com.dsh.auth.user.UserStatus;
import com.dsh.auth.web.ApiException;
import io.micrometer.core.instrument.MeterRegistry;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Issues, lists, revokes, and authenticates personal access tokens for CLI and script clients. */
@Service
public class PersonalAccessTokenService {

  /** Prefix every personal access token carries so authentication can recognize it. */
  public static final String TOKEN_PREFIX = "dsh_pat_";

  private static final int SECRET_BYTES = 32;
  private static final int PREFIX_HEX_LENGTH = 8;
  private static final int MAX_NAME_LENGTH = 120;

  private final PersonalAccessTokenRepository tokens;
  private final UserRepository users;
  private final MeterRegistry meterRegistry;
  private final AdminDataScopeService dataScope;
  private final SecureRandom random = new SecureRandom();

  /**
   * Creates the service.
   *
   * @param tokens token persistence
   * @param users account persistence
   * @param meterRegistry metric registry
   * @param dataScope current administrator data scope
   */
  public PersonalAccessTokenService(
      PersonalAccessTokenRepository tokens,
      UserRepository users,
      MeterRegistry meterRegistry,
      AdminDataScopeService dataScope) {
    this.tokens = tokens;
    this.users = users;
    this.meterRegistry = meterRegistry;
    this.dataScope = dataScope;
  }

  /**
   * Issues one token for an account. The plaintext value is returned once and stored only as a
   * SHA-256 digest.
   *
   * @param userId account UUID
   * @param name administrator-visible label
   * @param expiresAt optional expiry time
   * @return the token metadata and plaintext value
   */
  @Transactional
  public CreatedToken create(UUID userId, String name, Instant expiresAt) {
    User user = requireUser(userId);
    dataScope.requireVisible(user);
    String label = name == null ? "" : name.trim();
    if (label.isEmpty() || label.length() > MAX_NAME_LENGTH) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "TOKEN_NAME_INVALID", "令牌名称不能为空且不能超过 120 个字符");
    }
    if (expiresAt != null && !expiresAt.isAfter(Instant.now())) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "TOKEN_EXPIRY_INVALID", "令牌过期时间必须晚于当前时间");
    }
    String prefix = randomHex(PREFIX_HEX_LENGTH / 2);
    byte[] secret = new byte[SECRET_BYTES];
    random.nextBytes(secret);
    String value =
        TOKEN_PREFIX
            + prefix
            + "_"
            + Base64.getUrlEncoder().withoutPadding().encodeToString(secret);
    PersonalAccessToken row = new PersonalAccessToken();
    row.setUserId(userId);
    row.setName(label);
    row.setTokenPrefix(prefix);
    row.setTokenHash(hash(value));
    row.setCreatedAt(Instant.now());
    row.setExpiresAt(expiresAt);
    PersonalAccessToken saved = tokens.save(row);
    return new CreatedToken(row(saved, user), value);
  }

  /**
   * Lists one account's tokens newest first.
   *
   * @param userId account UUID
   * @return token metadata
   */
  @Transactional(readOnly = true)
  public List<TokenRow> list(UUID userId) {
    User user = requireUser(userId);
    dataScope.requireVisible(user);
    return tokens.findByUserIdOrderByCreatedAtDesc(userId).stream()
        .map(row -> row(row, user))
        .toList();
  }

  /**
   * Lists every account's tokens newest first, limited to the current actor's data scope.
   *
   * @param userId optional account filter
   * @return token metadata
   */
  @Transactional(readOnly = true)
  public List<TokenRow> listAll(UUID userId) {
    if (userId != null) {
      User user = requireUser(userId);
      dataScope.requireVisible(user);
      return tokens.findByUserIdOrderByCreatedAtDesc(userId).stream()
          .map(row -> row(row, user))
          .toList();
    }
    AdminDataScopeService.DataScope scope = dataScope.current();
    Map<UUID, User> visibleUsers = new LinkedHashMap<>();
    for (User user : users.findAllByOrderByUsernameAsc()) {
      if (scope.visible(user)) {
        visibleUsers.put(user.getId(), user);
      }
    }
    return tokens.findAllByOrderByCreatedAtDesc().stream()
        .filter(row -> visibleUsers.containsKey(row.getUserId()))
        .map(row -> row(row, visibleUsers.get(row.getUserId())))
        .toList();
  }

  /**
   * Revokes one token.
   *
   * @param tokenId token row UUID
   * @param ownerId owning account UUID, or null for an administrator revoking any token
   * @return the revoked token metadata
   */
  @Transactional
  public TokenRow revoke(UUID tokenId, UUID ownerId) {
    PersonalAccessToken row =
        tokens
            .findById(tokenId)
            .filter(candidate -> ownerId == null || candidate.getUserId().equals(ownerId))
            .orElseThrow(
                () -> new ApiException(HttpStatus.NOT_FOUND, "TOKEN_NOT_FOUND", "令牌不存在"));
    User user = users.findById(row.getUserId()).orElse(null);
    if (ownerId == null && user != null) {
      dataScope.requireVisible(user);
    }
    if (row.getRevokedAt() == null) {
      row.setRevokedAt(Instant.now());
      tokens.save(row);
    }
    return row(row, user);
  }

  /**
   * Resolves a presented token to its active account and records the use.
   *
   * @param presented raw bearer token
   * @return the owning account when the token is valid, unrevoked, unexpired, and its account active
   */
  @Transactional
  public Optional<User> authenticate(String presented) {
    if (presented == null || !presented.startsWith(TOKEN_PREFIX)) {
      return Optional.empty();
    }
    Optional<PersonalAccessToken> found = tokens.findByTokenHash(hash(presented));
    if (found.isEmpty()) {
      return Optional.empty();
    }
    PersonalAccessToken row = found.get();
    Instant now = Instant.now();
    if (row.getRevokedAt() != null
        || (row.getExpiresAt() != null && !row.getExpiresAt().isAfter(now))) {
      return Optional.empty();
    }
    Optional<User> user = users.findById(row.getUserId());
    if (user.isEmpty() || user.get().getStatus() != UserStatus.ACTIVE) {
      return Optional.empty();
    }
    row.setLastUsedAt(now);
    tokens.save(row);
    meterRegistry.counter("dsh_auth_pat_authentications_total").increment();
    return user;
  }

  /**
   * Returns the public prefix and masked label of a token.
   *
   * @param row persisted token
   * @param user owning account, when present
   * @return token metadata
   */
  private static TokenRow row(PersonalAccessToken row, User user) {
    return new TokenRow(
        row.getId(),
        row.getUserId(),
        user == null ? "" : user.getUsername(),
        user == null ? "" : user.getDisplayName(),
        row.getName(),
        row.getTokenPrefix(),
        row.getCreatedAt(),
        row.getExpiresAt(),
        row.getLastUsedAt(),
        row.getRevokedAt());
  }

  private User requireUser(UUID userId) {
    return users
        .findById(userId)
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "账号不存在"));
  }

  private String randomHex(int bytes) {
    byte[] value = new byte[bytes];
    random.nextBytes(value);
    return HexFormat.of().formatHex(value);
  }

  private static String hash(String value) {
    try {
      MessageDigest digest = MessageDigest.getInstance("SHA-256");
      return HexFormat.of().formatHex(digest.digest(value.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException failure) {
      throw new IllegalStateException("SHA-256 is unavailable", failure);
    }
  }
}
