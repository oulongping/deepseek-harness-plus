package com.dsh.auth.enterprise;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;

class DistributionSignerTest {

  @Test
  void persistsKeyAndVerifiesSignedPayloads() {
    EnterpriseSettingRepository repository = mock(EnterpriseSettingRepository.class);
    AtomicReference<EnterpriseSetting> stored = new AtomicReference<>();
    when(repository.findBySettingKey(eq("distribution-signing-key")))
        .thenAnswer(invocation -> Optional.ofNullable(stored.get()));
    when(repository.save(any(EnterpriseSetting.class)))
        .thenAnswer(
            invocation -> {
              stored.set(invocation.getArgument(0));
              return stored.get();
            });
    ObjectMapper mapper = new ObjectMapper();
    DistributionSigner signer = new DistributionSigner(repository, mapper);
    byte[] payload = "feed: stable".getBytes(StandardCharsets.UTF_8);
    String signature = signer.signBase64(payload);
    assertThat(signer.verify(payload, signature)).isTrue();
    assertThat(signer.verify("tampered".getBytes(StandardCharsets.UTF_8), signature)).isFalse();

    DistributionSigner restarted = new DistributionSigner(repository, mapper);
    assertThat(restarted.publicKeyBase64()).isEqualTo(signer.publicKeyBase64());
    assertThat(restarted.verify(payload, signature)).isTrue();
  }
}
