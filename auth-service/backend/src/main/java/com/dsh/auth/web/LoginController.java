package com.dsh.auth.web;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

/** Serves the local sign-in page used by the authorization endpoint and the admin console. */
@Controller
public class LoginController {

  /**
   * Renders the login form.
   *
   * @return the Thymeleaf template name
   */
  @GetMapping("/login")
  public String login() {
    return "login";
  }
}
