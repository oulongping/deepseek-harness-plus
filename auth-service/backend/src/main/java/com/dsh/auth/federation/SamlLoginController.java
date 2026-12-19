package com.dsh.auth.federation;

import com.dsh.auth.audit.AuditAction;
import com.dsh.auth.audit.AuditOutcome;
import com.dsh.auth.audit.AuditService;
import com.dsh.auth.enterprise.LicenseService;
import com.dsh.auth.mfa.MfaLoginService;
import com.dsh.auth.mfa.MfaService;
import com.dsh.auth.user.User;
import com.dsh.auth.user.UserRepository;
import com.dsh.auth.user.UserStatus;
import com.dsh.auth.web.ApiException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.net.URI;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.UUID;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.savedrequest.HttpSessionRequestCache;
import org.springframework.security.web.savedrequest.SavedRequest;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseBody;

/** Starts SP-initiated SAML login and completes the assertion consumer service. */
@Controller
public class SamlLoginController {

  private final SamlFederationService saml;
  private final FederationSettingsService settings;
  private final UserRepository users;
  private final PasswordEncoder passwordEncoder;
  private final LicenseService licenseService;
  private final AuditService audit;
  private final MfaService mfa;
  private final MfaLoginService mfaLogin;

  /**
   * Creates the controller.
   *
   * @param saml SAML federation service
   * @param settings federation settings provider
   * @param users local accounts
   * @param passwordEncoder local password encoder for unusable JIT passwords
   * @param licenseService seat check for federated auto-provisioning
   * @param audit audit writer
   * @param mfa second-factor state
   * @param mfaLogin pending-login helper
   */
  public SamlLoginController(
      SamlFederationService saml,
      FederationSettingsService settings,
      UserRepository users,
      PasswordEncoder passwordEncoder,
      LicenseService licenseService,
      AuditService audit,
      MfaService mfa,
      MfaLoginService mfaLogin) {
    this.saml = saml;
    this.settings = settings;
    this.users = users;
    this.passwordEncoder = passwordEncoder;
    this.licenseService = licenseService;
    this.audit = audit;
    this.mfa = mfa;
    this.mfaLogin = mfaLogin;
  }

  /**
   * Redirects the browser to the IdP with a signed-request-independent AuthnRequest.
   *
   * @param session HTTP session holding the request id and relay state
   * @return redirect to the IdP or the login page when SAML is disabled
   */
  @GetMapping("/login/saml")
  public String start(HttpSession session) {
    if (!saml.enabled()) {
      return "redirect:/login";
    }
    try {
      return "redirect:" + saml.start(session).url();
    } catch (ApiException failure) {
      return "redirect:/login?error";
    }
  }

  /**
   * Serves the Service Provider metadata XML for IdP configuration.
   *
   * @return EntityDescriptor XML
   */
  @GetMapping(value = "/login/saml/metadata", produces = MediaType.APPLICATION_XML_VALUE)
  @ResponseBody
  public ResponseEntity<String> metadata() {
    return ResponseEntity.ok()
        .contentType(MediaType.APPLICATION_XML)
        .body(saml.spMetadata());
  }

  /**
   * Consumes the IdP's POST binding response, maps the local account, and saves the session.
   *
   * @param samlResponse Base64 SAMLResponse
   * @param relayState RelayState echoed by the IdP
   * @param request HTTP request
   * @param response HTTP response
   * @param session HTTP session holding the request state
   * @return redirect to the saved target or the login page on failure
   */
  @PostMapping("/login/saml/acs")
  @Transactional
  public String acs(
      @RequestParam("SAMLResponse") String samlResponse,
      @RequestParam(value = "RelayState", required = false) String relayState,
      HttpServletRequest request,
      HttpServletResponse response,
      HttpSession session) {
    if (!saml.enabled()) {
      return "redirect:/login?error";
    }
    SamlFederationService.SamlIdentity identity;
    try {
      identity = saml.complete(samlResponse, relayState, session);
    } catch (ApiException failure) {
      return "redirect:/login?error";
    }
    User user = resolveUser(identity);
    if (user == null) {
      audit.record(
          identity.username(),
          AuditAction.LOGIN_FAILURE,
          "USER",
          identity.username(),
          AuditOutcome.FAILURE,
          "saml");
      return "redirect:/login?error";
    }
    if (mfa.isMfaRequired(user.getId())) {
      mfaLogin.beginPending(request, response, user.getId());
      return "redirect:/login/mfa";
    }
    UserDetails details =
        org.springframework.security.core.userdetails.User.withUsername(user.getId().toString())
            .password(user.getPasswordHash())
            .disabled(false)
            .roles(user.getRoles().toArray(String[]::new))
            .build();
    UsernamePasswordAuthenticationToken authentication =
        UsernamePasswordAuthenticationToken.authenticated(details, null, details.getAuthorities());
    authentication.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
    SecurityContext context = SecurityContextHolder.createEmptyContext();
    context.setAuthentication(authentication);
    SecurityContextHolder.setContext(context);
    new HttpSessionSecurityContextRepository().saveContext(context, request, response);
    audit.record(
        user.getUsername(),
        AuditAction.LOGIN_SUCCESS,
        "USER",
        user.getId().toString(),
        AuditOutcome.SUCCESS,
        "saml");
    HttpSessionRequestCache requestCache = new HttpSessionRequestCache();
    SavedRequest saved = requestCache.getRequest(request, response);
    if (saved != null) {
      requestCache.removeRequest(request, response);
      if (sameHost(saved.getRedirectUrl(), request)) {
        return "redirect:" + saved.getRedirectUrl();
      }
    }
    return "redirect:/";
  }

  private User resolveUser(SamlFederationService.SamlIdentity identity) {
    User user =
        users
            .findByUsername(identity.username())
            .or(
                () ->
                    identity.email().isBlank()
                        ? java.util.Optional.empty()
                        : users.findFirstByEmailIgnoreCase(identity.email()))
            .orElse(null);
    if (user == null) {
      if (!settings.current().saml().provisionUsers()) {
        return null;
      }
      try {
        licenseService.assertSeatAvailable();
      } catch (ApiException failure) {
        return null;
      }
      user = new User();
      user.setUsername(identity.username());
      user.setPasswordHash(passwordEncoder.encode(UUID.randomUUID().toString()));
      user.setDisplayName(identity.displayName());
      user.setEmail(identity.email().isBlank() ? null : identity.email());
      if (!identity.department().isBlank()) {
        user.setDepartment(identity.department());
      }
      user.setRoles(new LinkedHashSet<>(Set.of("USER")));
      user.setStatus(UserStatus.ACTIVE);
      user.setClientAuthorized(true);
      users.save(user);
      return user;
    }
    if (user.getStatus() != UserStatus.ACTIVE) {
      return null;
    }
    boolean changed = false;
    if (!identity.displayName().isBlank() && !identity.displayName().equals(user.getDisplayName())) {
      user.setDisplayName(identity.displayName());
      changed = true;
    }
    if (!identity.email().isBlank() && !identity.email().equals(user.getEmail())) {
      user.setEmail(identity.email());
      changed = true;
    }
    if (!identity.department().isBlank() && !identity.department().equals(user.getDepartment())) {
      user.setDepartment(identity.department());
      changed = true;
    }
    if (changed) {
      users.save(user);
    }
    return user;
  }

  private static boolean sameHost(String target, HttpServletRequest request) {
    try {
      URI uri = URI.create(target);
      if (uri.getHost() == null) {
        return target.startsWith("/") && !target.startsWith("//");
      }
      return uri.getHost().equalsIgnoreCase(request.getServerName());
    } catch (IllegalArgumentException malformed) {
      return false;
    }
  }
}
