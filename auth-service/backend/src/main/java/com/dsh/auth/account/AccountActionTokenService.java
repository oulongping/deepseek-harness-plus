package com.dsh.auth.account;

import com.dsh.auth.user.User;
import com.dsh.auth.user.UserRepository;
import com.dsh.auth.user.UserStatus;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Issues and consumes single-use invitation and password-reset tokens. */
@Service
public class AccountActionTokenService {

  /** Purpose of an administrator invitation. */
  public static final String INVITE = "INVITE";
  /** Purpose of a self-service password reset. */
  public static final String PASSWORD_RESET = "PASSWORD_RESET";

  private final AccountActionTokenRepository tokens;
  private final UserRepository users;
  private final SecureRandom random = new SecureRandom();

  /**
   * Creates the service.
   *
   * @param tokens token persistence
   * @param users account lookup
   */
  public AccountActionTokenService(AccountActionTokenRepository tokens, UserRepository users) {
    this.tokens = tokens;
    this.users = users;
  }

  /**
   * Issues one token and returns its plaintext value once.
   *
   * @param userId target account UUID
   * @param purpose {@link #INVITE} or {@link #PASSWORD_RESET}
   * @param ttl lifetime of the token
   * @return the plaintext token
   */
  @Transactional
  public String create(UUID userId, String purpose, Duration ttl) {
    byte[] secret = new byte[32];
    random.nextBytes(secret);
    String raw = Base64.getUrlEncoder().withoutPadding().encodeToString(secret);
    AccountActionToken row = new AccountActionToken();
    row.setUserId(userId);
    row.setPurpose(purpose);
    row.setTokenHash(hash(raw));
    row.setCreatedAt(Instant.now());
    row.setExpiresAt(Instant.now().plus(ttl));
    tokens.save(row);
    return raw;
  }

  /**
   * Consumes one token and resolves its active account.
   *
   * @param raw presented token
   * @return the target account when the token is unused, unexpired, and the account active
   */
  @Transactional
  public Optional<User> consume(String raw) {
    if (raw == null || raw.isBlank()) {
      return Optional.empty();
    }
    Optional<AccountActionToken> found = tokens.findByTokenHash(hash(raw.trim()));
    if (found.isEmpty()) {
      return Optional.empty();
    }
    AccountActionToken row = found.get();
    Instant now = Instant.now();
    if (row.getUsedAt() != null || !row.getExpiresAt().isAfter(now)) {
      return Optional.empty();
    }
    Optional<User> user = users.findById(row.getUserId());
    if (user.isEmpty() || user.get().getStatus() != UserStatus.ACTIVE) {
      return Optional.empty();
    }
    row.setUsedAt(now);
    tokens.save(row);
    return user;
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
