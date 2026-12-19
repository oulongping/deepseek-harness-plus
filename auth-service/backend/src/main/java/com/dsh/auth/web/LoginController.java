package com.dsh.auth.web;

import com.dsh.auth.config.AuthProperties;
import com.dsh.auth.config.FederationProperties;
import com.dsh.auth.federation.OidcFederationService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;

/** Serves the local sign-in page used by the authorization endpoint and the admin console. */
@Controller
public class LoginController {

  private final OidcFederationService oidcFederation;
  private final AuthProperties properties;
  private final FederationProperties federationProperties;

  /**
   * Creates the controller.
   *
   * @param oidcFederation external OIDC sign-in service
   * @param properties deployment settings controlling local password sign-in
   * @param federationProperties federation settings controlling LDAP password sign-in
   */
  public LoginController(
      OidcFederationService oidcFederation,
      AuthProperties properties,
      FederationProperties federationProperties) {
    this.oidcFederation = oidcFederation;
    this.properties = properties;
    this.federationProperties = federationProperties;
  }

  /**
   * Renders the user or isolated admin login form. Resolve the CSRF token before rendering so its
   * session exists before a long stylesheet can commit the response.
   *
   * @param request current request used to detect the admin login path
   * @param csrfToken the current CSRF token
   * @param model view attributes for the template
   * @return the Thymeleaf template name
   */
  @GetMapping({"/login", "/admin/login"})
  public String login(HttpServletRequest request, CsrfToken csrfToken, Model model) {
    boolean admin = request.getRequestURI().startsWith("/admin/");
    csrfToken.getToken();
    model.addAttribute("admin", admin);
    model.addAttribute("oidcEnabled", !admin && oidcFederation.enabled());
    model.addAttribute("oidcDisplayName", oidcFederation.displayName());
    model.addAttribute("localLoginEnabled", properties.localLoginEnabled());
    model.addAttribute(
        "passwordFormEnabled",
        properties.localLoginEnabled() || federationProperties.ldap().enabled());
    model.addAttribute("loginAction", admin ? "/admin/login" : "/login");
    return "login";
  }
}
