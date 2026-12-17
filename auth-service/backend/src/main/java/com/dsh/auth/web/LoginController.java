package com.dsh.auth.web;

import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

/** Serves the local sign-in page used by the authorization endpoint and the admin console. */
@Controller
public class LoginController {

  /**
   * Renders the login form. Resolve the CSRF token before rendering so its session exists
   * before a long stylesheet can commit the response.
   *
   * @param csrfToken the current CSRF token
   * @return the Thymeleaf template name
   */
  @GetMapping("/login")
  public String login(CsrfToken csrfToken) {
    csrfToken.getToken();
    return "login";
  }
}
