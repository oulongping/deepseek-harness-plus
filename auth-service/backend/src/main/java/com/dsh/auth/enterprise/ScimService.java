package com.dsh.auth.enterprise;

import com.dsh.auth.audit.AuditAction;
import com.dsh.auth.audit.AuditOutcome;
import com.dsh.auth.audit.AuditService;
import com.dsh.auth.config.AuthProperties;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.dsh.auth.web.ApiException;

/** SCIM bearer-token issuance, verification, and last-sync tracking. */
@Service
public class ScimService {

  private static final String SETTING_KEY = "enterprise.scim";
  private final EnterpriseSettingRepository settings;
  private final AuditService audit;
  private final ObjectMapper objectMapper;
  private final AuthProperties properties;
  private final SecureRandom random = new SecureRandom();

  /**
   * Creates the service.
   *
   * @param settings policy and integration persistence
   * @param audit audit writer
   * @param objectMapper JSON mapper
   * @param properties deployment settings
   */
  public ScimService(
      EnterpriseSettingRepository settings,
      AuditService audit,
      ObjectMapper objectMapper,
      AuthProperties properties) {
    this.settings = settings;
    this.audit = audit;
    this.objectMapper = objectMapper;
    this.properties = properties;
  }

  /** Public SCIM integration state, never including the token or its hash. */
  public record ScimStatus(
      boolean configured, Instant createdAt, Instant lastSyncAt, String endpoint) {}

  /** A rotated token shown once together with the resulting status. */
  public record RotatedToken(String token, ScimStatus status) {}

  /** Stored integration document. */
  private record Stored(String tokenHash, Instant createdAt, Instant lastSyncAt) {}

  /**
   * Reads the integration state.
   * @return configured state and the SCIM base URL.
   */
  @Transactional(readOnly = true)
  public ScimStatus status() {
    Stored stored = read();
    return new ScimStatus(
        stored != null && stored.tokenHash() != null,
        stored == null ? null : stored.createdAt(),
        stored == null ? null : stored.lastSyncAt(),
        scimEndpoint());
  }

  /**
   * Generates a new bearer token, invalidating the previous one.
   *
   * @param actor administrator performing the rotation
   * @return the plaintext token, shown once
   */
  @Transactional
  public RotatedToken rotate(String actor) {
    byte[] bytes = new byte[32];
    random.nextBytes(bytes);
    String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    Stored stored = new Stored(hash(token), Instant.now(), null);
    write(stored);
    audit.record(
        actor,
        AuditAction.ENTERPRISE_CONFIG_UPDATED,
        "SCIM",
        "token",
        AuditOutcome.SUCCESS,
        "token=rotated");
    return new RotatedToken(token, status());
  }

  /**
   * Verifies one bearer token.
   *
   * @param authorization HTTP {@code Authorization} header
   * @return whether the token matches the current integration token
   */
  @Transactional(readOnly = true)
  public boolean authorized(String authorization) {
    Stored stored = read();
    if (stored == null || stored.tokenHash() == null || authorization == null) {
      return false;
    }
    String prefix = "Bearer ";
    if (!authorization.regionMatches(true, 0, prefix, 0, prefix.length())) {
      return false;
    }
    String token = authorization.substring(prefix.length()).trim();
    return token.length() > 0 && MessageDigest.isEqual(
        stored.tokenHash().getBytes(StandardCharsets.US_ASCII),
        hash(token).getBytes(StandardCharsets.US_ASCII));
  }

  /**
   * Records one accepted SCIM request.
   *
   * @param resourceType resource that changed
   * @param operation SCIM operation
   */
  @Transactional
  public void markSync(String resourceType, String operation) {
    Stored stored = read();
    Instant now = Instant.now();
    if (stored != null && stored.tokenHash() != null) {
      write(new Stored(stored.tokenHash(), stored.createdAt(), now));
    }
    audit.record(
        "scim", AuditAction.SCIM_DIRECTORY_SYNCED, "SCIM", resourceType, AuditOutcome.SUCCESS, operation);
  }

  /**
   * Rejects a request without a valid SCIM token.
   *
   * @param authorization HTTP {@code Authorization} header
   */
  public void requireAuthorized(String authorization) {
    if (!authorized(authorization)) {
      throw new ApiException(HttpStatus.UNAUTHORIZED, "SCIM_UNAUTHORIZED", "SCIM 令牌无效");
    }
  }

  /** @return the SCIM base URL advertised to the identity provider. */
  public String scimEndpoint() {
    String base =
        properties.issuer().endsWith("/")
            ? properties.issuer().substring(0, properties.issuer().length() - 1)
            : properties.issuer();
    return base + "/scim/v2";
  }

  private Stored read() {
    return settings
        .findBySettingKey(SETTING_KEY)
        .map(
            setting -> {
              try {
                return objectMapper.readValue(setting.getSettingValue(), Stored.class);
              } catch (JsonProcessingException failure) {
                throw new ApiException(
                    HttpStatus.INTERNAL_SERVER_ERROR, "SCIM_CONFIG_CORRUPT", "SCIM 配置已损坏");
              }
            })
        .orElse(null);
  }

  private void write(Stored stored) {
    try {
      EnterpriseSetting setting =
          settings
              .findBySettingKey(SETTING_KEY)
              .orElseGet(() -> new EnterpriseSetting(SETTING_KEY, "{}"));
      setting.setSettingValue(objectMapper.writeValueAsString(stored));
      setting.setUpdatedAt(Instant.now());
      settings.save(setting);
    } catch (JsonProcessingException failure) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "SCIM_CONFIG_UNWRITABLE", "SCIM 配置无法保存");
    }
  }

  private static String hash(String token) {
    try {
      return HexFormat.of()
          .formatHex(
              MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException failure) {
      throw new IllegalStateException("SHA-256 is provided by every Java platform", failure);
    }
  }
}
