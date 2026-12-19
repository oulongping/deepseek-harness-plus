package com.dsh.auth.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

class LoginAttemptServiceTest {

  @Test
  void hashesOversizedUsernamesToColumnSafeKeys() {
    LoginAttemptStore store = mock(LoginAttemptStore.class);
    LoginAttemptService service = new LoginAttemptService(store);

    service.recordFailure("a".repeat(201));

    ArgumentCaptor<String> key = ArgumentCaptor.forClass(String.class);
    verify(store).recordFailure(key.capture());
    assertThat(key.getValue()).hasSize(71).startsWith("sha256:");
  }

  @Test
  void keepsNormalizedUsernameForNormalLengths() {
    LoginAttemptStore store = mock(LoginAttemptStore.class);
    LoginAttemptService service = new LoginAttemptService(store);

    service.recordFailure(" Alice ");

    verify(store).recordFailure("alice");
  }
}
