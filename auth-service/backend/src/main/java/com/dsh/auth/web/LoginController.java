package com.dsh.auth.web;

import com.dsh.auth.federation.OidcFederationService;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;

/** Serves the local sign-in page used by the authorization endpoint and the admin console. */
@Controller
public class LoginController {

  private final OidcFederationService oidcFederation;

  /**
   * Creates the controller.
   *
   * @param oidcFederation external OIDC sign-in service
   */
  public LoginController(OidcFederationService oidcFederation) {
    this.oidcFederation = oidcFederation;
  }

  /**
   * Renders the login form. Resolve the CSRF token before rendering so its session exists
   * before a long stylesheet can commit the response.
   *
   * @param csrfToken the current CSRF token
   * @param model view attributes for the template
   * @return the Thymeleaf template name
   */
  @GetMapping("/login")
  public String login(CsrfToken csrfToken, Model model) {
    csrfToken.getToken();
    model.addAttribute("oidcEnabled", oidcFederation.enabled());
    model.addAttribute("oidcDisplayName", oidcFederation.displayName());
    return "login";
  }
}
