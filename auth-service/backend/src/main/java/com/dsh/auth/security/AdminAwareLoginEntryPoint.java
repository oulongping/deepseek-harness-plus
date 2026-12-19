package com.dsh.auth.security;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.authentication.LoginUrlAuthenticationEntryPoint;

/** Redirects admin-console authorization requests to the isolated admin login page. */
public class AdminAwareLoginEntryPoint implements AuthenticationEntryPoint {

  private final LoginUrlAuthenticationEntryPoint standard = new LoginUrlAuthenticationEntryPoint("/login");
  private final LoginUrlAuthenticationEntryPoint admin =
      new LoginUrlAuthenticationEntryPoint("/admin/login");
  private final String adminClientId;

  /**
   * Creates the entry point.
   *
   * @param adminClientId OAuth client id used by the administration console
   */
  public AdminAwareLoginEntryPoint(String adminClientId) {
    this.adminClientId = adminClientId;
  }

  @Override
  public void commence(
      HttpServletRequest request, HttpServletResponse response, AuthenticationException authException)
      throws IOException, jakarta.servlet.ServletException {
    boolean adminFlow = adminClientId.equals(request.getParameter("client_id"));
    (adminFlow ? admin : standard).commence(request, response, authException);
  }
}
