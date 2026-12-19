package com.dsh.auth.audit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.dsh.auth.config.AuthProperties;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

class AuditServiceTest {

  @AfterEach
  void clearRequestContext() {
    RequestContextHolder.resetRequestAttributes();
  }

  @Test
  void ignoresForwardedAddressWhenTrustDisabled() {
    AuditLogRepository repository = mock(AuditLogRepository.class);
    AuthProperties properties = mock(AuthProperties.class);
    when(properties.trustForwardedFor()).thenReturn(false);
    MockHttpServletRequest raw = new MockHttpServletRequest();
    raw.setRemoteAddr("10.0.0.5");
    raw.addHeader("X-Forwarded-For", "203.0.113.9");

    auditWithForwardedWrapper(repository, properties, raw);

    assertThat(savedIp(repository)).isEqualTo("10.0.0.5");
  }

  @Test
  void usesForwardedAddressWhenTrustEnabled() {
    AuditLogRepository repository = mock(AuditLogRepository.class);
    AuthProperties properties = mock(AuthProperties.class);
    when(properties.trustForwardedFor()).thenReturn(true);
    MockHttpServletRequest raw = new MockHttpServletRequest();
    raw.setRemoteAddr("10.0.0.5");
    raw.addHeader("X-Forwarded-For", "203.0.113.9, 10.0.0.2");

    auditWithForwardedWrapper(repository, properties, raw);

    assertThat(savedIp(repository)).isEqualTo("203.0.113.9");
  }

  private static void auditWithForwardedWrapper(
      AuditLogRepository repository, AuthProperties properties, MockHttpServletRequest raw) {
    HttpServletRequest forwarded =
        new HttpServletRequestWrapper(raw) {
          @Override
          public String getRemoteAddr() {
            return "203.0.113.9";
          }

          @Override
          public String getHeader(String name) {
            if ("X-Forwarded-For".equalsIgnoreCase(name)) {
              return null;
            }
            return super.getHeader(name);
          }
        };
    RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(forwarded));
    new AuditService(repository, properties, event -> {})
        .record("alice", AuditAction.LOGIN_SUCCESS, "session", "1", AuditOutcome.SUCCESS, "ok");
  }

  private static String savedIp(AuditLogRepository repository) {
    ArgumentCaptor<AuditLog> captor = ArgumentCaptor.forClass(AuditLog.class);
    verify(repository).save(captor.capture());
    return captor.getValue().getIpAddress();
  }
}
