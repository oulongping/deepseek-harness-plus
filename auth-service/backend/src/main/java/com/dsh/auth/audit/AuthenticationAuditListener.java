package com.dsh.auth.audit;

import com.dsh.auth.mfa.MfaService;
import com.dsh.auth.user.User;
import io.micrometer.core.instrument.MeterRegistry;
import com.dsh.auth.user.UserRepository;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.authentication.event.AbstractAuthenticationFailureEvent;
import org.springframework.security.authentication.event.AuthenticationSuccessEvent;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.stereotype.Component;

/** Records interactive sign-in outcomes; bearer-token and client authentications are ignored. */
@Component
public class AuthenticationAuditListener {

  private static final Logger log = LoggerFactory.getLogger(AuthenticationAuditListener.class);

  private final AuditService audit;
  private final UserRepository users;
  private final MeterRegistry meterRegistry;
  private final MfaService mfa;

  /**
   * Creates the listener.
   *
   * @param audit audit writer
   * @param users account lookup used to resolve the login name
   * @param meterRegistry metrics registry for login outcome counters
   * @param mfa second-factor state used to defer the success record until MFA completes
   */
  public AuthenticationAuditListener(
      AuditService audit, UserRepository users, MeterRegistry meterRegistry, MfaService mfa) {
    this.audit = audit;
    this.users = users;
    this.meterRegistry = meterRegistry;
    this.mfa = mfa;
  }

  /**
   * Records a completed form login.
   *
   * @param event authentication success event
   */
  @EventListener
  public void onSuccess(AuthenticationSuccessEvent event) {
    if (!(event.getAuthentication() instanceof UsernamePasswordAuthenticationToken token)) {
      return;
    }
    if (!(token.getPrincipal() instanceof UserDetails principal)) {
      return;
    }
    String subject = principal.getUsername();
    if (requiresMfa(subject)) {
      return;
    }
    meterRegistry.counter("dsh.auth.logins", "outcome", "success").increment();
    safeRecord(resolveName(subject), AuditAction.LOGIN_SUCCESS, subject, AuditOutcome.SUCCESS, null);
  }

  /**
   * Records a rejected form login without capturing the submitted password.
   *
   * @param event authentication failure event
   */
  @EventListener
  public void onFailure(AbstractAuthenticationFailureEvent event) {
    if (!(event.getAuthentication() instanceof UsernamePasswordAuthenticationToken token)) {
      return;
    }
    if (!(token.getPrincipal() instanceof String username)) {
      return;
    }
    meterRegistry.counter("dsh.auth.logins", "outcome", "failure").increment();
    safeRecord(
        username,
        AuditAction.LOGIN_FAILURE,
        username,
        AuditOutcome.FAILURE,
        event.getException().getClass().getSimpleName());
  }

  private void safeRecord(
      String actor, AuditAction action, String targetId, AuditOutcome outcome, String detail) {
    try {
      audit.record(actor, action, "USER", targetId, outcome, detail);
    } catch (RuntimeException exception) {
      log.warn("Failed to write authentication audit record for '{}'", actor, exception);
    }
  }

  private boolean requiresMfa(String subject) {
    try {
      return mfa.isMfaRequired(UUID.fromString(subject));
    } catch (IllegalArgumentException exception) {
      return false;
    }
  }

  private String resolveName(String subject) {
    try {
      return users.findById(UUID.fromString(subject)).map(User::getUsername).orElse(subject);
    } catch (IllegalArgumentException exception) {
      return subject;
    }
  }
}
