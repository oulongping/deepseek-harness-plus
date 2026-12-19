package com.dsh.auth.mfa;

import com.dsh.auth.user.User;
import com.dsh.auth.web.ApiException;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Authenticated self-service second-factor management endpoints. */
@RestController
@RequestMapping("/api/mfa")
public class MfaController {

  private final MfaService mfa;

  /**
   * Creates the controller.
   *
   * @param mfa second-factor service
   */
  public MfaController(MfaService mfa) {
    this.mfa = mfa;
  }

  /** Request body carrying a verification code. */
  public record CodeRequest(String code) {}

  /** Request body for WebAuthn registration verification. */
  public record RegisterVerifyRequest(
      String challengeId, String name, String transports, JsonNode credential) {}

  /**
   * Returns the current account's MFA status.
   *
   * @param authentication current authentication
   * @return status and registered credentials
   */
  @GetMapping("/status")
  public Map<String, Object> status(Authentication authentication) {
    User user = currentUser(authentication);
    MfaService.MfaStatus status = mfa.status(user.getId());
    Map<String, Object> answer = new LinkedHashMap<>();
    answer.put("totpConfigured", status.totpConfigured());
    answer.put("totpEnabled", status.totpEnabled());
    answer.put("webauthnCredentials", status.webauthnCredentials());
    answer.put("recoveryCodesRemaining", status.recoveryCodesRemaining());
    answer.put("credentials", credentialSummaries(user.getId()));
    return answer;
  }

  /**
   * Starts TOTP enrollment and returns the secret and provisioning URI.
   *
   * @param authentication current authentication
   * @return secret and otpauth URI
   */
  @PostMapping("/totp/setup")
  public Map<String, Object> setupTotp(Authentication authentication) {
    User user = currentUser(authentication);
    MfaService.TotpSetup setup = mfa.beginTotpSetup(user.getId(), user.getUsername());
    Map<String, Object> answer = new LinkedHashMap<>();
    answer.put("secret", setup.secret());
    answer.put("otpauthUri", setup.otpauthUri());
    return answer;
  }

  /**
   * Confirms TOTP enrollment and returns recovery codes once.
   *
   * @param authentication current authentication
   * @param request submitted TOTP code
   * @return recovery codes
   */
  @PostMapping("/totp/enable")
  public Map<String, Object> enableTotp(
      Authentication authentication, @RequestBody CodeRequest request) {
    User user = currentUser(authentication);
    List<String> codes =
        mfa.enableTotp(user.getId(), user.getUsername(), request.code() == null ? "" : request.code());
    return Map.of("recoveryCodes", codes);
  }

  /**
   * Disables TOTP after verifying a current code.
   *
   * @param authentication current authentication
   * @param request submitted TOTP or recovery code
   * @return disabled state
   */
  @PostMapping("/totp/disable")
  public Map<String, Object> disableTotp(
      Authentication authentication, @RequestBody CodeRequest request) {
    User user = currentUser(authentication);
    mfa.disableTotp(user.getId(), user.getUsername(), request.code() == null ? "" : request.code());
    return Map.of("totpEnabled", false);
  }

  /**
   * Issues WebAuthn registration options.
   *
   * @param authentication current authentication
   * @return challenge id and publicKey options
   */
  @PostMapping("/webauthn/register/options")
  public Map<String, Object> registrationOptions(Authentication authentication) {
    User user = currentUser(authentication);
    WebAuthnService.Options options = mfa.registrationOptions(user);
    Map<String, Object> answer = new LinkedHashMap<>();
    answer.put("challengeId", options.challengeId().toString());
    answer.put("options", options.publicKey());
    return answer;
  }

  /**
   * Verifies and stores a WebAuthn registration.
   *
   * @param authentication current authentication
   * @param request registration response
   * @return stored credential summary
   */
  @PostMapping("/webauthn/register/verify")
  public Map<String, Object> verifyRegistration(
      Authentication authentication, @RequestBody RegisterVerifyRequest request) {
    User user = currentUser(authentication);
    UUID challengeId = parseUuid(request.challengeId());
    JsonNode credential = request.credential();
    if (credential == null || !credential.isObject()) {
      throw new MfaVerificationException("缺少凭证数据");
    }
    JsonNode response = credential.path("response");
    String transports = request.transports();
    if ((transports == null || transports.isBlank()) && response.path("transports").isArray()) {
      List<String> values = new ArrayList<>();
      response.path("transports").forEach(item -> values.add(item.asText()));
      transports = String.join(",", values);
    }
    WebAuthnService.RegistrationPayload payload =
        new WebAuthnService.RegistrationPayload(
            MfaLoginController.text(credential.path("id")),
            MfaLoginController.text(credential.path("rawId")),
            MfaLoginController.text(credential.path("type")),
            MfaLoginController.text(response.path("clientDataJSON")),
            MfaLoginController.text(response.path("attestationObject")),
            transports,
            request.name());
    WebAuthnCredential saved = mfa.registerWebAuthn(user, challengeId, payload);
    return credentialSummary(saved);
  }

  /**
   * Lists the current account's WebAuthn credentials.
   *
   * @param authentication current authentication
   * @return credential summaries
   */
  @GetMapping("/webauthn/credentials")
  public List<Map<String, Object>> credentials(Authentication authentication) {
    User user = currentUser(authentication);
    return credentialSummaries(user.getId());
  }

  /**
   * Removes one WebAuthn credential.
   *
   * @param authentication current authentication
   * @param id credential row UUID
   * @return no content
   */
  @DeleteMapping("/webauthn/credentials/{id}")
  public ResponseEntity<Void> deleteCredential(
      Authentication authentication, @PathVariable UUID id) {
    User user = currentUser(authentication);
    mfa.removeWebAuthnCredential(user.getId(), user.getUsername(), id);
    return ResponseEntity.noContent().build();
  }

  private List<Map<String, Object>> credentialSummaries(UUID userId) {
    return mfa.webAuthnCredentials(userId).stream().map(MfaController::credentialSummary).toList();
  }

  private static Map<String, Object> credentialSummary(WebAuthnCredential credential) {
    Map<String, Object> summary = new LinkedHashMap<>();
    summary.put("id", credential.getId().toString());
    summary.put("name", credential.getName());
    summary.put("algorithm", credential.getAlgorithm());
    summary.put("createdAt", credential.getCreatedAt().toString());
    summary.put(
        "lastUsedAt", credential.getLastUsedAt() == null ? null : credential.getLastUsedAt().toString());
    summary.put("transports", credential.getTransports());
    return summary;
  }

  private User currentUser(Authentication authentication) {
    if (authentication == null) {
      throw new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "需要有效令牌");
    }
    UUID userId;
    if (authentication instanceof JwtAuthenticationToken jwt) {
      try {
        userId = UUID.fromString(jwt.getToken().getSubject());
      } catch (IllegalArgumentException malformed) {
        throw new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "令牌主体无效");
      }
    } else if (authentication.getPrincipal() instanceof UserDetails principal) {
      try {
        userId = UUID.fromString(principal.getUsername());
      } catch (IllegalArgumentException malformed) {
        throw new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "账号主体无效");
      }
    } else {
      throw new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "需要有效令牌");
    }
    return mfa.requireUser(userId);
  }

  private static UUID parseUuid(String value) {
    try {
      return UUID.fromString(value);
    } catch (IllegalArgumentException malformed) {
      throw new MfaVerificationException("挑战标识无效");
    }
  }
}
