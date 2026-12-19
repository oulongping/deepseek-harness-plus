package com.dsh.auth.web;

import com.dsh.auth.security.Actor;
import com.dsh.auth.user.UserService;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Authenticated self-service account endpoints. */
@RestController
@RequestMapping("/api/account")
public class AccountController {

  private final UserService users;

  /**
   * Creates the controller.
   *
   * @param users account service
   */
  public AccountController(UserService users) {
    this.users = users;
  }

  /** Request body changing the signed-in account's password. */
  public record ChangePasswordRequest(String currentPassword, String newPassword) {}

  /**
   * Changes the signed-in account's password and revokes its persisted sessions.
   *
   * @param authentication validated bearer token
   * @param request current and replacement passwords
   */
  @PostMapping("/password")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void changePassword(
      JwtAuthenticationToken authentication, @RequestBody ChangePasswordRequest request) {
    users.changeOwnPassword(
        Actor.from(authentication),
        request.currentPassword(),
        request.newPassword());
  }
}
