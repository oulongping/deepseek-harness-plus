package com.dsh.auth.mfa;

import java.net.URLEncoder;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Locale;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.stereotype.Service;

/** RFC 6238 TOTP generation and verification with SHA-1, six digits, and a 30-second period. */
@Service
public class TotpService {

  private static final int PERIOD_SECONDS = 30;
  private static final int DIGITS = 6;
  private static final int WINDOW = 1;
  private static final String BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

  private final SecureRandom random = new SecureRandom();

  /** @return a new random 160-bit Base32 secret */
  public String generateSecret() {
    byte[] bytes = new byte[20];
    random.nextBytes(bytes);
    return base32Encode(bytes);
  }

  /**
   * Builds the provisioning URI consumed by authenticator apps.
   *
   * @param issuer service name
   * @param account account label, usually the username
   * @param secret Base32 secret
   * @return otpauth URI
   */
  public String otpauthUri(String issuer, String account, String secret) {
    String label = urlEncode(issuer) + ":" + urlEncode(account);
    return "otpauth://totp/"
        + label
        + "?secret="
        + secret
        + "&issuer="
        + urlEncode(issuer)
        + "&algorithm=SHA1&digits="
        + DIGITS
        + "&period="
        + PERIOD_SECONDS;
  }

  /**
   * Verifies a code inside the allowed clock-drift window.
   *
   * @param secret Base32 secret
   * @param code submitted six-digit code
   * @param now verification time
   * @return matched time step, or {@code -1} when the code is invalid
   */
  public long verifyStep(String secret, String code, Instant now) {
    if (secret == null || secret.isBlank() || code == null) {
      return -1;
    }
    String normalized = code.replaceAll("\\s+", "");
    if (normalized.length() != DIGITS || !normalized.chars().allMatch(Character::isDigit)) {
      return -1;
    }
    byte[] key;
    try {
      key = base32Decode(secret);
    } catch (IllegalArgumentException malformed) {
      return -1;
    }
    if (key.length == 0) {
      return -1;
    }
    long currentStep = Math.floorDiv(now.getEpochSecond(), PERIOD_SECONDS);
    for (long step = currentStep - WINDOW; step <= currentStep + WINDOW; step++) {
      byte[] expected = code(key, step).getBytes(StandardCharsets.US_ASCII);
      if (MessageDigest.isEqual(expected, normalized.getBytes(StandardCharsets.US_ASCII))) {
        return step;
      }
    }
    return -1;
  }

  /**
   * Generates the current six-digit code for one time step.
   *
   * @param key decoded secret
   * @param step 30-second counter
   * @return zero-padded code
   */
  static String code(byte[] key, long step) {
    try {
      Mac mac = Mac.getInstance("HmacSHA1");
      mac.init(new SecretKeySpec(key, "HmacSHA1"));
      byte[] hash = mac.doFinal(ByteBuffer.allocate(8).putLong(step).array());
      int offset = hash[hash.length - 1] & 0x0f;
      int binary =
          ((hash[offset] & 0x7f) << 24)
              | ((hash[offset + 1] & 0xff) << 16)
              | ((hash[offset + 2] & 0xff) << 8)
              | (hash[offset + 3] & 0xff);
      int otp = binary % 1_000_000;
      return String.format(Locale.ROOT, "%06d", otp);
    } catch (GeneralSecurityException failure) {
      throw new IllegalStateException("HmacSHA1 is required by the Java runtime", failure);
    }
  }

  static String base32Encode(byte[] data) {
    StringBuilder out = new StringBuilder((data.length * 8 + 4) / 5);
    int buffer = 0;
    int bits = 0;
    for (byte value : data) {
      buffer = (buffer << 8) | (value & 0xff);
      bits += 8;
      while (bits >= 5) {
        bits -= 5;
        out.append(BASE32_ALPHABET.charAt((buffer >> bits) & 0x1f));
      }
    }
    if (bits > 0) {
      out.append(BASE32_ALPHABET.charAt((buffer << (5 - bits)) & 0x1f));
    }
    return out.toString();
  }

  static byte[] base32Decode(String encoded) {
    String cleaned = encoded.replace("=", "").replace(" ", "").trim().toUpperCase(Locale.ROOT);
    if (cleaned.isEmpty()) {
      return new byte[0];
    }
    java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
    int buffer = 0;
    int bits = 0;
    for (int index = 0; index < cleaned.length(); index++) {
      int value = BASE32_ALPHABET.indexOf(cleaned.charAt(index));
      if (value < 0) {
        throw new IllegalArgumentException("invalid Base32 character");
      }
      buffer = (buffer << 5) | value;
      bits += 5;
      if (bits >= 8) {
        bits -= 8;
        out.write((buffer >> bits) & 0xff);
      }
    }
    return out.toByteArray();
  }

  private static String urlEncode(String value) {
    return URLEncoder.encode(value == null ? "" : value, StandardCharsets.UTF_8);
  }

  /** @return current 30-second time step */
  static long currentStep() {
    return Instant.now().truncatedTo(ChronoUnit.SECONDS).getEpochSecond() / PERIOD_SECONDS;
  }
}
