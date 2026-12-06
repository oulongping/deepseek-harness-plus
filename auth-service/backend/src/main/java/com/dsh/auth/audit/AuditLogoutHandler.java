package com.dsh.auth.audit;

import com.dsh.auth.user.User;
import com.dsh.auth.user.UserRepository;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.web.authentication.logout.LogoutHandler;
import org.springframework.stereotype.Component;

/** Records local sign-outs without letting an audit failure block the logout. */
@Component
public class AuditLogoutHandler implements LogoutHandler {

  private static final Logger log = LoggerFactory.getLogger(AuditLogoutHandler.class);

  private final AuditService audit;
  private final UserRepository users;

  /**
   * Creates the handler.
   *
   * @param audit audit writer
   * @param users account lookup used to resolve the login name
   */
  public AuditLogoutHandler(AuditService audit, UserRepository users) {
    this.audit = audit;
    this.users = users;
  }

  /**
   * Appends a logout record when the current principal is a local account.
   *
   * @param request current request
   * @param response current response
   * @param authentication current authentication, possibly {@code null}
   */
  @Override
  public void logout(
      HttpServletRequest request, HttpServletResponse response, Authentication authentication) {
    if (authentication == null
        || !(authentication.getPrincipal() instanceof UserDetails principal)) {
      return;
    }
    String subject = principal.getUsername();
    String actor = subject;
    try {
      actor = users.findById(UUID.fromString(subject)).map(User::getUsername).orElse(subject);
    } catch (IllegalArgumentException exception) {
      log.debug("Logout principal '{}' is not an account UUID", subject);
    }
    try {
      audit.record(actor, AuditAction.LOGOUT, "USER", subject, AuditOutcome.SUCCESS, null);
    } catch (RuntimeException exception) {
      log.warn("Failed to write logout audit record", exception);
    }
  }
}
