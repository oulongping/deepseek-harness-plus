package com.dsh.auth.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.dsh.auth.signing.AuthSigningKey;
import com.dsh.auth.signing.AuthSigningKeyRepository;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.ArgumentCaptor;

class SigningKeyPersistenceTest {

  @TempDir Path directory;

  private final AuthSigningKeyRepository keys = mock(AuthSigningKeyRepository.class);

  @Test
  void importsTheFileKeyWhenTheDatabaseIsEmpty() throws Exception {
    RSAKey original = new RSAKeyGenerator(2048).keyID("imported-kid").generate();
    Path file = directory.resolve("signing-key.jwk");
    Files.writeString(file, original.toJSONString());
    when(keys.findFirstByOrderByCreatedAtDesc()).thenReturn(Optional.empty());

    RSAKey loaded = AuthorizationServerConfig.signingKey(keys, file.toString());

    assertThat(loaded.getKeyID()).isEqualTo("imported-kid");
    ArgumentCaptor<AuthSigningKey> stored = ArgumentCaptor.forClass(AuthSigningKey.class);
    verify(keys).save(stored.capture());
    assertThat(stored.getValue().getKid()).isEqualTo("imported-kid");
    assertThat(stored.getValue().getJwk()).contains("imported-kid");
  }

  @Test
  void reusesTheStoredKeyWithoutSavingAgain() throws Exception {
    RSAKey original = new RSAKeyGenerator(2048).keyID("stored-kid").generate();
    when(keys.findFirstByOrderByCreatedAtDesc())
        .thenReturn(Optional.of(new AuthSigningKey("stored-kid", original.toJSONString(), Instant.now())));

    RSAKey loaded = AuthorizationServerConfig.signingKey(keys, null);

    assertThat(loaded.getKeyID()).isEqualTo("stored-kid");
    verify(keys, never()).save(any(AuthSigningKey.class));
  }

  @Test
  void generatesAndStoresAKeyWhenNoneExists() {
    when(keys.findFirstByOrderByCreatedAtDesc()).thenReturn(Optional.empty());

    RSAKey generated = AuthorizationServerConfig.signingKey(keys, "");

    assertThat(generated.getKeyID()).isNotBlank();
    verify(keys).save(any(AuthSigningKey.class));
  }

  @Test
  void failsLoudForAMalformedImportFile() throws Exception {
    Path file = directory.resolve("signing-key.jwk");
    Files.writeString(file, "not-a-jwk");

    assertThatThrownBy(() -> AuthorizationServerConfig.signingKey(keys, file.toString()))
        .isInstanceOf(IllegalStateException.class);
  }

  @Test
  void failsLoudForAMalformedStoredKey() {
    when(keys.findFirstByOrderByCreatedAtDesc())
        .thenReturn(Optional.of(new AuthSigningKey("broken", "not-a-jwk", Instant.now())));

    assertThatThrownBy(() -> AuthorizationServerConfig.signingKey(keys, null))
        .isInstanceOf(IllegalStateException.class);
    verify(keys, never()).save(any(AuthSigningKey.class));
  }
}
