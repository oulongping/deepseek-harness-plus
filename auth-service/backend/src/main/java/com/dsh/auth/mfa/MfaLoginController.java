package com.dsh.auth.mfa;

import com.dsh.auth.user.User;
import com.dsh.auth.web.ApiException;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.LockedException;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseBody;

/** Second-factor challenge pages and endpoints for user and admin login flows. */
@Controller
public class MfaLoginController {

  private final MfaLoginService login;
  private final MfaService mfa;
  private final com.dsh.auth.enterprise.EnterpriseService enterprise;

  /**
   * Creates the controller.
   *
   * @param login pending-login helper
   * @param mfa second-factor state
   * @param enterprise enterprise policy reader
   */
  public MfaLoginController(
      MfaLoginService login,
      MfaService mfa,
      com.dsh.auth.enterprise.EnterpriseService enterprise) {
    this.login = login;
    this.mfa = mfa;
    this.enterprise = enterprise;
  }

  /**
   * Renders the second-factor challenge page.
   *
   * @param request current request
   * @param model view model
   * @return template name or redirect
   */
  @GetMapping({"/login/mfa", "/admin/login/mfa"})
  public String page(HttpServletRequest request, Model model) {
    UUID userId = login.pendingUserId(request);
    if (userId == null) {
      return "redirect:" + loginPath(request);
    }
    User user;
    try {
      user = login.requirePendingUser(request);
    } catch (ApiException expired) {
      return "redirect:" + loginPath(request);
    }
    boolean admin = request.getRequestURI().startsWith("/admin/");
    String base = admin ? "/admin/login/mfa" : "/login/mfa";
    MfaService.MfaStatus status = mfa.status(userId);
    model.addAttribute("username", user.getUsername());
    model.addAttribute("actionPath", base);
    model.addAttribute("webauthnOptionsPath", base + "/webauthn/options");
    model.addAttribute("webauthnVerifyPath", base + "/webauthn/verify");
    boolean enrollRequired =
        !status.totpEnabled()
            && status.webauthnCredentials() == 0
            && enterprise.mfaRequired();
    if (enrollRequired) {
      MfaService.TotpSetup setup = mfa.beginTotpSetup(userId, user.getUsername());
      model.addAttribute("enrollRequired", true);
      model.addAttribute("secret", setup.secret());
      model.addAttribute("otpauthUri", setup.otpauthUri());
      model.addAttribute("enrollPath", base + "/enroll");
    }
    model.addAttribute("hasTotp", status.totpEnabled());
    model.addAttribute("hasWebAuthn", status.webauthnCredentials() > 0);
    return "mfa";
  }

  /**
   * Completes a mandated TOTP enrollment and signs the account in.
   *
   * @param request current request
   * @param response current response
   * @param code submitted authenticator code
   * @return redirect to the originally requested page
   */
  @PostMapping({"/login/mfa/enroll", "/admin/login/mfa/enroll"})
  public String enrollTotp(
      HttpServletRequest request,
      HttpServletResponse response,
      @RequestParam(required = false) String code) {
    String base = MfaLoginService.mfaPath(request);
    UUID userId = login.pendingUserId(request);
    if (userId == null) {
      return "redirect:" + loginPath(request);
    }
    User user;
    try {
      user = login.requirePendingUser(request);
      mfa.enableTotp(userId, user.getUsername(), code == null ? "" : code.trim());
    } catch (MfaVerificationException | LockedException | ApiException failure) {
      return "redirect:" + base + "?enroll=1&error";
    }
    login.complete(request, response, user);
    return "redirect:" + login.redirectTarget(request, response);
  }

  /**
   * Verifies a TOTP or recovery code and completes the login.
   *
   * @param request current request
   * @param response current response
   * @param code submitted code
   * @return redirect to the originally requested page
   */
  @PostMapping({"/login/mfa", "/admin/login/mfa"})
  public String verifyForm(
      HttpServletRequest request,
      HttpServletResponse response,
      @RequestParam(required = false) String code) {
    String base = MfaLoginService.mfaPath(request);
    UUID userId = login.pendingUserId(request);
    if (userId == null) {
      return "redirect:" + loginPath(request);
    }
    try {
      login.verifyTotpOrRecovery(request, userId, code == null ? "" : code.trim());
    } catch (MfaVerificationException | LockedException failure) {
      return "redirect:" + base + "?error";
    }
    User user = login.requirePendingUser(request);
    login.complete(request, response, user);
    return "redirect:" + login.redirectTarget(request, response);
  }

  /**
   * Issues WebAuthn assertion options for the pending login.
   *
   * @param request current request
   * @return challenge id and publicKey options
   */
  @PostMapping({"/login/mfa/webauthn/options", "/admin/login/mfa/webauthn/options"})
  @ResponseBody
  public Map<String, Object> webauthnOptions(HttpServletRequest request) {
    User user = login.requirePendingUser(request);
    WebAuthnService.Options options = mfa.assertionOptions(user);
    Map<String, Object> answer = new LinkedHashMap<>();
    answer.put("challengeId", options.challengeId().toString());
    answer.put("options", options.publicKey());
    return answer;
  }

  /**
   * Verifies a WebAuthn assertion and completes the login.
   *
   * @param request current request
   * @param response current response
   * @param body challenge id and credential assertion
   * @return redirect target
   */
  @PostMapping({"/login/mfa/webauthn/verify", "/admin/login/mfa/webauthn/verify"})
  @ResponseBody
  public Map<String, Object> webauthnVerify(
      HttpServletRequest request,
      HttpServletResponse response,
      @RequestBody JsonNode body) {
    UUID userId = login.pendingUserId(request);
    if (userId == null) {
      throw new ApiException(HttpStatus.UNAUTHORIZED, "MFA_SESSION_EXPIRED", "登录会话已过期，请重新登录");
    }
    UUID challengeId = parseChallengeId(body.path("challengeId").asText(""));
    WebAuthnService.AssertionPayload payload = assertionPayload(body.path("credential"));
    login.verifyWebAuthn(request, userId, challengeId, payload);
    User user = login.requirePendingUser(request);
    login.complete(request, response, user);
    return Map.of("redirect", login.redirectTarget(request, response));
  }

  private static UUID parseChallengeId(String value) {
    try {
      return UUID.fromString(value);
    } catch (IllegalArgumentException malformed) {
      throw new MfaVerificationException("挑战标识无效");
    }
  }

  static WebAuthnService.AssertionPayload assertionPayload(JsonNode credential) {
    JsonNode response = credential.path("response");
    return new WebAuthnService.AssertionPayload(
        text(credential.path("id")),
        text(credential.path("rawId")),
        text(credential.path("type")),
        text(response.path("clientDataJSON")),
        text(response.path("authenticatorData")),
        text(response.path("signature")),
        text(response.path("userHandle")));
  }

  static String text(JsonNode node) {
    return node.isTextual() ? node.asText() : null;
  }

  private static String loginPath(HttpServletRequest request) {
    return request.getRequestURI().startsWith("/admin/") ? "/admin/login" : "/login";
  }
}
