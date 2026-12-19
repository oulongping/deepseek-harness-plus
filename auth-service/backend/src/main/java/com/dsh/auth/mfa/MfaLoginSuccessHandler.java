package com.dsh.auth.mfa;

import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.UUID;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.web.authentication.AuthenticationSuccessHandler;
import org.springframework.security.web.authentication.SavedRequestAwareAuthenticationSuccessHandler;

/** Diverts accounts with MFA to the second-factor page and completes ordinary logins normally. */
public class MfaLoginSuccessHandler implements AuthenticationSuccessHandler {

  private final MfaService mfa;
  private final MfaLoginService login;
  private final com.dsh.auth.enterprise.EnterpriseService enterprise;
  private final SavedRequestAwareAuthenticationSuccessHandler delegate =
      new SavedRequestAwareAuthenticationSuccessHandler();

  /**
   * Creates the handler.
   *
   * @param mfa second-factor state
   * @param login pending-login helper
   * @param enterprise enterprise policy reader
   */
  public MfaLoginSuccessHandler(
      MfaService mfa,
      MfaLoginService login,
      com.dsh.auth.enterprise.EnterpriseService enterprise) {
    this.mfa = mfa;
    this.login = login;
    this.enterprise = enterprise;
    delegate.setDefaultTargetUrl("/");
  }

  @Override
  public void onAuthenticationSuccess(
      HttpServletRequest request, HttpServletResponse response, Authentication authentication)
      throws IOException, ServletException {
    if (authentication.getPrincipal() instanceof UserDetails principal) {
      UUID userId = UUID.fromString(principal.getUsername());
      if (mfa.isMfaRequired(userId)) {
        login.beginPending(request, response, userId);
        response.sendRedirect(MfaLoginService.mfaPath(request));
        return;
      }
      if (enterprise.mfaRequired()) {
        login.beginPending(request, response, userId);
        response.sendRedirect(MfaLoginService.mfaPath(request) + "?enroll=1");
        return;
      }
    }
    delegate.onAuthenticationSuccess(request, response, authentication);
  }
}
