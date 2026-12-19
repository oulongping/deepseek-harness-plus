package com.dsh.auth.security;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Locale;
import org.springframework.stereotype.Service;

/** Tracks failed sign-in attempts per account name and applies a temporary lockout. */
@Service
public class LoginAttemptService {

  private static final int MAX_KEY_LENGTH = 200;
  private static final String LONG_USERNAME_PREFIX = "sha256:";

  private final LoginAttemptStore store;

  /**
   * Creates the service.
   *
   * @param store failure storage selected by deployment configuration
   */
  public LoginAttemptService(LoginAttemptStore store) {
    this.store = store;
  }

  /**
   * Rejects a name that is currently locked out.
   *
   * @param username submitted account name
   */
  public void assertNotLocked(String username) {
    String key = normalize(username);
    if (!key.isEmpty()) {
      store.assertNotLocked(key);
    }
  }

  /**
   * Records one failed sign-in and locks the name once the configured threshold is reached.
   *
   * @param username submitted account name
   */
  public void recordFailure(String username) {
    String key = normalize(username);
    if (!key.isEmpty()) {
      store.recordFailure(key);
    }
  }

  /**
   * Clears failure state after a successful sign-in.
   *
   * @param username submitted account name
   */
  public void recordSuccess(String username) {
    String key = normalize(username);
    if (!key.isEmpty()) {
      store.recordSuccess(key);
    }
  }

  private static String normalize(String username) {
    String normalized = username == null ? "" : username.trim().toLowerCase(Locale.ROOT);
    if (normalized.length() <= MAX_KEY_LENGTH) {
      return normalized;
    }
    try {
      byte[] digest =
          MessageDigest.getInstance("SHA-256")
              .digest(normalized.getBytes(StandardCharsets.UTF_8));
      return LONG_USERNAME_PREFIX + HexFormat.of().formatHex(digest);
    } catch (NoSuchAlgorithmException failure) {
      throw new IllegalStateException("SHA-256 is unavailable", failure);
    }
  }
}
