package com.dsh.auth.account;

import com.dsh.auth.security.Actor;
import com.dsh.auth.web.ApiException;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseBody;
import org.springframework.web.bind.annotation.ResponseStatus;

/** Serves invitation and self-service password-reset pages and the admin invite endpoint. */
@Controller
public class AccountRecoveryController {

  private final AccountRecoveryService recovery;

  /**
   * Creates the controller.
   *
   * @param recovery recovery service
   */
  public AccountRecoveryController(AccountRecoveryService recovery) {
    this.recovery = recovery;
  }

  /**
   * Issues an invitation for one account.
   *
   * @param authentication validated administrator token
   * @param id target account UUID
   * @return delivery outcome and invitation link
   */
  @PostMapping("/api/admin/users/{id}/invite")
  @ResponseStatus(HttpStatus.CREATED)
  @ResponseBody
  public AccountRecoveryService.InviteResult invite(
      JwtAuthenticationToken authentication, @PathVariable UUID id) {
    return recovery.invite(Actor.from(authentication).name(), id);
  }

  /**
   * Renders the forgot-password form.
   *
   * @return template name
   */
  @GetMapping("/login/forgot-password")
  public String forgotPasswordPage() {
    return "forgot-password";
  }

  /**
   * Accepts a forgot-password request and always redirects to the confirmation state.
   *
   * @param identifier username or email address
   * @return redirect to the confirmation page
   */
  @PostMapping("/login/forgot-password")
  public String requestReset(@RequestParam(required = false) String identifier) {
    recovery.requestPasswordReset(identifier);
    return "redirect:/login/forgot-password?sent=1";
  }

  /**
   * Renders the invitation or reset form for a token.
   *
   * @param token one-time token
   * @param purpose {@code invite} or {@code reset}
   * @param model template model
   * @return template name or redirect when the token is absent
   */
  @GetMapping("/login/reset-password")
  public String resetPasswordPage(
      @RequestParam(required = false) String token,
      @RequestParam(required = false) String purpose,
      Model model) {
    if (token == null || token.isBlank()) {
      return "redirect:/login";
    }
    model.addAttribute("token", token);
    model.addAttribute("purpose", purpose == null ? "reset" : purpose);
    model.addAttribute("invite", "invite".equals(purpose));
    return "reset-password";
  }

  /**
   * Completes an invitation or password reset.
   *
   * @param token one-time token
   * @param purpose {@code invite} or {@code reset}
   * @param password replacement password
   * @param confirm repeated replacement password
   * @param model template model
   * @return redirect to sign-in on success, or the form with an error
   */
  @PostMapping("/login/reset-password")
  public String submitReset(
      @RequestParam(required = false) String token,
      @RequestParam(required = false) String purpose,
      @RequestParam(required = false) String password,
      @RequestParam(required = false) String confirm,
      Model model) {
    try {
      recovery.resetPassword(token, password, confirm);
      return "redirect:/login?reset=1";
    } catch (ApiException failure) {
      model.addAttribute("token", token == null ? "" : token);
      model.addAttribute("purpose", purpose == null ? "reset" : purpose);
      model.addAttribute("invite", "invite".equals(purpose));
      model.addAttribute("error", failure.getMessage());
      return "reset-password";
    }
  }
}
