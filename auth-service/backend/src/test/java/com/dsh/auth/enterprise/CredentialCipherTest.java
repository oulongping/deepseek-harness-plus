package com.dsh.auth.enterprise;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.dsh.auth.config.AuthProperties;
import java.util.Base64;
import org.junit.jupiter.api.Test;

class CredentialCipherTest {

  @Test
  void encryptsAndDecryptsWithConfiguredKey() {
    AuthProperties properties = mock(AuthProperties.class);
    when(properties.credentialEncryptionKey())
        .thenReturn(Base64.getEncoder().encodeToString(new byte[32]));
    CredentialCipher cipher = new CredentialCipher(properties);

    String sealed = cipher.encrypt("sk-secret-value");

    assertThat(sealed).startsWith("enc:v1:");
    assertThat(cipher.decrypt(sealed)).isEqualTo("sk-secret-value");
    assertThat(cipher.decrypt("legacy-plaintext")).isEqualTo("legacy-plaintext");
  }

  @Test
  void passesThroughValuesWhenNoKeyIsConfigured() {
    AuthProperties properties = mock(AuthProperties.class);
    when(properties.credentialEncryptionKey()).thenReturn("");
    CredentialCipher cipher = new CredentialCipher(properties);

    assertThat(cipher.encrypt("sk-secret-value")).isEqualTo("sk-secret-value");
    assertThat(cipher.decrypt("sk-secret-value")).isEqualTo("sk-secret-value");
  }

  @Test
  void rejectsEncryptedValueWhenKeyIsMissing() {
    AuthProperties properties = mock(AuthProperties.class);
    when(properties.credentialEncryptionKey()).thenReturn("");
    CredentialCipher cipher = new CredentialCipher(properties);

    assertThatThrownBy(() -> cipher.decrypt("enc:v1:AAAAAAAAAAAAAAAA"))
        .isInstanceOf(IllegalStateException.class);
  }

  @Test
  void rejectsKeysThatAreNot32Bytes() {
    AuthProperties properties = mock(AuthProperties.class);
    when(properties.credentialEncryptionKey())
        .thenReturn(Base64.getEncoder().encodeToString(new byte[16]));

    assertThatThrownBy(() -> new CredentialCipher(properties))
        .isInstanceOf(IllegalStateException.class);
  }
}
