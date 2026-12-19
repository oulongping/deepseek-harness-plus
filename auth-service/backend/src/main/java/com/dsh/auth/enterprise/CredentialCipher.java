package com.dsh.auth.enterprise;

import com.dsh.auth.config.AuthProperties;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Base64;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.stereotype.Component;

/**
 * Optional AES-256-GCM encryption for stored provider credentials. Values encrypted with a
 * configured key carry an {@code enc:v1:} prefix; unencrypted legacy values stay readable until
 * they are replaced.
 */
@Component
public class CredentialCipher {

  private static final String PREFIX = "enc:v1:";
  private static final int IV_BYTES = 12;
  private static final int TAG_BITS = 128;

  private final SecretKeySpec key;
  private final SecureRandom random = new SecureRandom();

  /**
   * Creates the cipher from the configured key.
   *
   * @param properties deployment settings holding the Base64 32-byte key
   * @throws IllegalStateException when the configured key is not a valid 32-byte AES key
   */
  public CredentialCipher(AuthProperties properties) {
    String encoded = properties.credentialEncryptionKey();
    if (encoded == null || encoded.isBlank()) {
      this.key = null;
      return;
    }
    byte[] raw;
    try {
      raw = Base64.getDecoder().decode(encoded);
    } catch (IllegalArgumentException failure) {
      throw new IllegalStateException("auth.credential-encryption-key must be Base64 encoded", failure);
    }
    if (raw.length != 32) {
      throw new IllegalStateException(
          "auth.credential-encryption-key must decode to 32 bytes, got " + raw.length);
    }
    this.key = new SecretKeySpec(raw, "AES");
  }

  /**
   * Encrypts a credential when a key is configured.
   *
   * @param plaintext credential value
   * @return stored representation, unchanged when encryption is disabled
   */
  public String encrypt(String plaintext) {
    if (plaintext == null || key == null) {
      return plaintext;
    }
    try {
      byte[] iv = new byte[IV_BYTES];
      random.nextBytes(iv);
      Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
      cipher.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, iv));
      byte[] sealed = cipher.doFinal(plaintext.getBytes(StandardCharsets.UTF_8));
      byte[] combined = new byte[iv.length + sealed.length];
      System.arraycopy(iv, 0, combined, 0, iv.length);
      System.arraycopy(sealed, 0, combined, iv.length, sealed.length);
      return PREFIX + Base64.getEncoder().encodeToString(combined);
    } catch (GeneralSecurityException failure) {
      throw new IllegalStateException("provider credential encryption failed", failure);
    }
  }

  /**
   * Decrypts a stored credential, passing through legacy unencrypted values.
   *
   * @param stored stored representation
   * @return plaintext credential
   * @throws IllegalStateException when the value is encrypted but no key is configured or
   *     decryption fails
   */
  public String decrypt(String stored) {
    if (stored == null || !stored.startsWith(PREFIX)) {
      return stored;
    }
    if (key == null) {
      throw new IllegalStateException(
          "provider credential is encrypted but auth.credential-encryption-key is not configured");
    }
    try {
      byte[] combined = Base64.getDecoder().decode(stored.substring(PREFIX.length()));
      if (combined.length <= IV_BYTES) {
        throw new IllegalStateException("provider credential ciphertext is truncated");
      }
      byte[] iv = new byte[IV_BYTES];
      System.arraycopy(combined, 0, iv, 0, IV_BYTES);
      Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
      cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, iv));
      byte[] plain = cipher.doFinal(combined, IV_BYTES, combined.length - IV_BYTES);
      return new String(plain, StandardCharsets.UTF_8);
    } catch (GeneralSecurityException | IllegalArgumentException failure) {
      throw new IllegalStateException("provider credential decryption failed", failure);
    }
  }
}
