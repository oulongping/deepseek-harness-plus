package com.dsh.auth.mfa;

import com.dsh.auth.audit.AuditAction;
import com.dsh.auth.audit.AuditOutcome;
import com.dsh.auth.audit.AuditService;
import com.dsh.auth.security.LoginAttemptService;
import com.dsh.auth.user.User;
import com.dsh.auth.user.UserRepository;
import com.dsh.auth.user.UserStatus;
import com.dsh.auth.web.ApiException;
import io.micrometer.core.instrument.MeterRegistry;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.net.URI;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.savedrequest.HttpSessionRequestCache;
import org.springframework.security.web.savedrequest.SavedRequest;
import org.springframework.stereotype.Service;

/** Holds a pre-authenticated login while the second factor is verified. */
@Service
public class MfaLoginService {

  /** Session attribute naming the account awaiting its second factor. */
  public static final String PENDING_USER = "dsh.mfa.pendingUser";

  private final MfaService mfa;
  private final UserRepository users;
  private final AuditService audit;
  private final LoginAttemptService loginAttempts;
  private final MeterRegistry meterRegistry;

  /**
   * Creates the login helper.
   *
   * @param mfa second-factor operations
   * @param users account lookup
   * @param audit audit writer
   * @param loginAttempts failure limiter
   * @param meterRegistry metrics registry for completed login counts
   */
  public MfaLoginService(
      MfaService mfa,
      UserRepository users,
      AuditService audit,
      LoginAttemptService loginAttempts,
      MeterRegistry meterRegistry) {
    this.mfa = mfa;
    this.users = users;
    this.audit = audit;
    this.loginAttempts = loginAttempts;
    this.meterRegistry = meterRegistry;
  }

  /**
   * Stores the pending account and clears any established authentication until MFA succeeds.
   *
   * @param request current request
   * @param response current response
   * @param userId account awaiting the second factor
   */
  public void beginPending(
      HttpServletRequest request, HttpServletResponse response, UUID userId) {
    HttpSession session = request.getSession(true);
    session.setAttribute(PENDING_USER, userId.toString());
    SecurityContext empty = SecurityContextHolder.createEmptyContext();
    SecurityContextHolder.setContext(empty);
    session.removeAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY);
    new HttpSessionSecurityContextRepository().saveContext(empty, request, response);
  }

  /**
   * Reads the pending account from the session.
   *
   * @param request current request
   * @return pending account UUID, or {@code null}
   */
  public UUID pendingUserId(HttpServletRequest request) {
    HttpSession session = request.getSession(false);
    if (session == null) {
      return null;
    }
    Object value = session.getAttribute(PENDING_USER);
    if (!(value instanceof String text)) {
      return null;
    }
    try {
      return UUID.fromString(text);
    } catch (IllegalArgumentException malformed) {
      return null;
    }
  }

  /**
   * Loads the active account awaiting a second factor.
   *
   * @param request current request
   * @return active account
   */
  public User requirePendingUser(HttpServletRequest request) {
    UUID userId = pendingUserId(request);
    if (userId == null) {
      throw new ApiException(HttpStatus.UNAUTHORIZED, "MFA_SESSION_EXPIRED", "登录会话已过期，请重新登录");
    }
    User user =
        users
            .findById(userId)
            .orElseThrow(
                () -> new ApiException(HttpStatus.UNAUTHORIZED, "MFA_SESSION_EXPIRED", "登录会话已过期，请重新登录"));
    if (user.getStatus() != UserStatus.ACTIVE) {
      throw new ApiException(HttpStatus.FORBIDDEN, "ACCOUNT_DISABLED", "账号已被禁用");
    }
    return user;
  }

  /**
   * Verifies a TOTP or recovery code for the pending account.
   *
   * @param request current request
   * @param userId pending account
   * @param code submitted code
   */
  public void verifyTotpOrRecovery(HttpServletRequest request, UUID userId, String code) {
    User user = requireUser(userId);
    loginAttempts.assertNotLocked(user.getUsername());
    if (!mfa.verifySecondFactor(userId, code)) {
      loginAttempts.recordFailure(user.getUsername());
      audit.record(
          user.getUsername(),
          AuditAction.LOGIN_FAILURE,
          "USER",
          user.getId().toString(),
          AuditOutcome.FAILURE,
          "mfa");
      throw new MfaVerificationException("动态口令或恢复码不正确");
    }
    loginAttempts.recordSuccess(user.getUsername());
  }

  /**
   * Verifies a WebAuthn assertion for the pending account.
   *
   * @param request current request
   * @param userId pending account
   * @param challengeId persisted challenge id
   * @param payload browser assertion
   */
  public void verifyWebAuthn(
      HttpServletRequest request,
      UUID userId,
      UUID challengeId,
      WebAuthnService.AssertionPayload payload) {
    User user = requireUser(userId);
    loginAttempts.assertNotLocked(user.getUsername());
    try {
      mfa.verifyWebAuthnLogin(user, challengeId, payload);
    } catch (MfaVerificationException failure) {
      loginAttempts.recordFailure(user.getUsername());
      audit.record(
          user.getUsername(),
          AuditAction.LOGIN_FAILURE,
          "USER",
          user.getId().toString(),
          AuditOutcome.FAILURE,
          "mfa");
      throw failure;
    }
    loginAttempts.recordSuccess(user.getUsername());
  }

  /**
   * Establishes the authenticated session after the second factor succeeds.
   *
   * @param request current request
   * @param response current response
   * @param user authenticated account
   */
  public void complete(HttpServletRequest request, HttpServletResponse response, User user) {
    if (user.getStatus() != UserStatus.ACTIVE) {
      throw new ApiException(HttpStatus.FORBIDDEN, "ACCOUNT_DISABLED", "账号已被禁用");
    }
    UserDetails details =
        org.springframework.security.core.userdetails.User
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
    HttpSession session = request.getSession(false);
    if (session != null) {
      session.removeAttribute(PENDING_USER);
    }
    meterRegistry.counter("dsh.auth.logins", "outcome", "success").increment();
    audit.record(
        user.getUsername(),
        AuditAction.LOGIN_SUCCESS,
        "USER",
        user.getId().toString(),
        AuditOutcome.SUCCESS,
        "mfa");
  }

  /**
   * Resolves the same-host redirect target saved before authentication.
   *
   * @param request current request
   * @param response current response
   * @return redirect path
   */
  public String redirectTarget(HttpServletRequest request, HttpServletResponse response) {
    HttpSessionRequestCache requestCache = new HttpSessionRequestCache();
    SavedRequest saved = requestCache.getRequest(request, response);
    if (saved != null) {
      requestCache.removeRequest(request, response);
      if (sameHost(saved.getRedirectUrl(), request)) {
        return saved.getRedirectUrl();
      }
    }
    return "/";
  }

  /**
   * Returns the MFA login path matching an admin or user login flow.
   *
   * @param request current request
   * @return {@code /admin/login/mfa} or {@code /login/mfa}
   */
  public static String mfaPath(HttpServletRequest request) {
    return request.getRequestURI().startsWith("/admin/") ? "/admin/login/mfa" : "/login/mfa";
  }

  private User requireUser(UUID userId) {
    return users
        .findById(userId)
        .orElseThrow(
            () -> new ApiException(HttpStatus.UNAUTHORIZED, "MFA_SESSION_EXPIRED", "登录会话已过期，请重新登录"));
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
