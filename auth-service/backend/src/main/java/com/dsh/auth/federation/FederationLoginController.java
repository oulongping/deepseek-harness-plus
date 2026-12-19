package com.dsh.auth.federation;

import com.dsh.auth.audit.AuditAction;
import com.dsh.auth.audit.AuditOutcome;
import com.dsh.auth.audit.AuditService;
import com.dsh.auth.config.FederationProperties;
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
import java.util.Locale;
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
import org.springframework.stereotype.Controller;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;

/** Starts and completes external OIDC sign-in and establishes the local session. */
@Controller
public class FederationLoginController {

  private static final String STATE = "dsh.oidc.state";
  private static final String NONCE = "dsh.oidc.nonce";
  private static final String VERIFIER = "dsh.oidc.verifier";
  private static final String REDIRECT_URI = "dsh.oidc.redirect_uri";

  private final OidcFederationService oidc;
  private final FederationProperties properties;
  private final UserRepository users;
  private final PasswordEncoder passwordEncoder;
  private final LicenseService licenseService;
  private final AuditService audit;
  private final MfaService mfa;
  private final MfaLoginService mfaLogin;

  /**
   * Creates the controller.
   *
   * @param oidc OIDC federation service
   * @param properties federation settings
   * @param users local accounts
   * @param passwordEncoder local password encoder for unusable JIT passwords
   * @param licenseService seat check for federated auto-provisioning
   * @param audit audit writer
   * @param mfa second-factor state
   * @param mfaLogin pending-login helper
   */
  public FederationLoginController(
      OidcFederationService oidc,
      FederationProperties properties,
      UserRepository users,
      PasswordEncoder passwordEncoder,
      LicenseService licenseService,
      AuditService audit,
      MfaService mfa,
      MfaLoginService mfaLogin) {
    this.oidc = oidc;
    this.properties = properties;
    this.users = users;
    this.passwordEncoder = passwordEncoder;
    this.licenseService = licenseService;
    this.audit = audit;
    this.mfa = mfa;
    this.mfaLogin = mfaLogin;
  }

  /**
   * Starts the authorization-code flow and stores state, nonce, and verifier in the session.
   *
   * @param session HTTP session
   * @return redirect to the provider or back to the login page when disabled
   */
  @GetMapping("/login/oidc")
  public String start(HttpSession session) {
    if (!oidc.enabled()) {
      return "redirect:/login";
    }
    OidcFederationService.AuthorizationRequest request;
    try {
      request = oidc.authorizationRequest();
    } catch (ApiException failure) {
      return "redirect:/login?error";
    }
    session.setAttribute(STATE, request.state());
    session.setAttribute(NONCE, request.nonce());
    session.setAttribute(VERIFIER, request.codeVerifier());
    session.setAttribute(REDIRECT_URI, request.redirectUri());
    return "redirect:" + request.url();
  }

  /**
   * Validates the callback, exchanges the code, maps the local account, and saves the session.
   *
   * @param code authorization code
   * @param state OAuth state echoed by the provider
   * @param error provider error code, when authorization failed
   * @param request HTTP request
   * @param response HTTP response
   * @param session HTTP session
   * @return redirect to the saved target or the login page on failure
   */
  @GetMapping("/login/oidc/callback")
  @Transactional
  public String callback(
      @RequestParam(required = false) String code,
      @RequestParam(required = false) String state,
      @RequestParam(required = false) String error,
      HttpServletRequest request,
      HttpServletResponse response,
      HttpSession session) {
    if (!oidc.enabled() || error != null || code == null || code.isBlank() || state == null) {
      return "redirect:/login?error";
    }
    Object expectedState = session.getAttribute(STATE);
    String nonce = stringAttribute(session, NONCE);
    String verifier = stringAttribute(session, VERIFIER);
    String redirectUri = stringAttribute(session, REDIRECT_URI);
    session.removeAttribute(STATE);
    session.removeAttribute(NONCE);
    session.removeAttribute(VERIFIER);
    session.removeAttribute(REDIRECT_URI);
    if (!(expectedState instanceof String expected) || !expected.equals(state)
        || verifier.isBlank() || redirectUri.isBlank()) {
      return "redirect:/login?error";
    }
    OidcIdentity identity;
    try {
      identity = oidc.exchange(code, verifier, nonce, redirectUri);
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
          "oidc");
      return "redirect:/login?error";
    }
    if (mfa.isMfaRequired(user.getId())) {
      mfaLogin.beginPending(request, response, user.getId());
      return "redirect:/login/mfa";
    }
    UserDetails details = org.springframework.security.core.userdetails.User
        .withUsername(user.getId().toString())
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
        "oidc");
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

  private User resolveUser(OidcIdentity identity) {
    User user = users.findByUsername(identity.username())
        .or(() -> identity.email().isBlank() ? java.util.Optional.empty() : users.findFirstByEmailIgnoreCase(identity.email()))
        .orElse(null);
    if (user == null) {
      if (!properties.oidc().provisionUsers()) {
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
    if (changed) {
      users.save(user);
    }
    return user;
  }

  private static String stringAttribute(HttpSession session, String name) {
    Object value = session.getAttribute(name);
    return value instanceof String text ? text : "";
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
