package com.dsh.auth.security;

import com.dsh.auth.config.AuthProperties;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Base64;
import java.util.HexFormat;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.stereotype.Component;

/**
 * Hashes refresh tokens before they are persisted. Configured HMAC keys keep the digest
 * deterministic across replicas; when no explicit key is set, the key is derived from the issuer
 * and {@code dshClientSecret}.
 */
@Component
public class RefreshTokenHasher {

  private static final String PREFIX = "hmac-sha256:";
  private final SecretKeySpec key;

  /**
   * Creates the hasher.
   *
   * @param properties deployment settings providing the optional hash key
   * @throws IllegalStateException when the configured key is not Base64 32-byte material
   */
  public RefreshTokenHasher(AuthProperties properties) {
    String configured = properties.refreshTokenHashKey();
    byte[] raw;
    if (configured == null || configured.isBlank()) {
      raw = derivedKey(properties);
    } else {
      try {
        raw = Base64.getDecoder().decode(configured);
      } catch (IllegalArgumentException failure) {
        throw new IllegalStateException("auth.refresh-token-hash-key must be Base64 encoded", failure);
      }
      if (raw.length != 32) {
        throw new IllegalStateException(
            "auth.refresh-token-hash-key must decode to 32 bytes, got " + raw.length);
      }
    }
    this.key = new SecretKeySpec(raw, "HmacSHA256");
  }

  /**
   * Hashes one presented refresh token.
   *
   * @param token raw refresh token
   * @return deterministic stored digest
   */
  public String hash(String token) {
    try {
      Mac mac = Mac.getInstance("HmacSHA256");
      mac.init(key);
      byte[] digest = mac.doFinal(token.getBytes(StandardCharsets.UTF_8));
      return PREFIX + HexFormat.of().formatHex(digest);
    } catch (GeneralSecurityException failure) {
      throw new IllegalStateException("HmacSHA256 is required by the Java runtime", failure);
    }
  }

  /**
   * Reports whether a stored value is already a hashed refresh token.
   *
   * @param value stored token value
   * @return true when the value carries the digest prefix
   */
  public boolean isHashed(String value) {
    return value != null && value.startsWith(PREFIX);
  }

  private static byte[] derivedKey(AuthProperties properties) {
    try {
      String material =
          "dsh-refresh-token-hash|"
              + properties.issuer()
              + "|"
              + properties.dshClientSecret();
      return MessageDigest.getInstance("SHA-256")
          .digest(material.getBytes(StandardCharsets.UTF_8));
    } catch (NoSuchAlgorithmException failure) {
      throw new IllegalStateException("SHA-256 is provided by every Java platform", failure);
    }
  }
}
