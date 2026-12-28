package com.dsh.auth.user;

import com.dsh.auth.audit.AuditAction;
import com.dsh.auth.audit.AuditOutcome;
import com.dsh.auth.audit.AuditService;
import com.dsh.auth.security.Actor;
import com.dsh.auth.security.SessionAdminService;
import com.dsh.auth.web.ApiException;
import com.dsh.auth.user.dto.BulkClientAuthorizationRequest;
import com.dsh.auth.user.dto.ClientAuthorizationScopeRequest;
import com.dsh.auth.user.dto.ClientAuthorizationScopeResponse;
import com.dsh.auth.user.dto.CreateUserRequest;
import com.dsh.auth.user.dto.InstanceResponse;
import com.dsh.auth.user.dto.MeResponse;
import com.dsh.auth.user.dto.ResetPasswordRequest;
import com.dsh.auth.user.dto.UpdateUserRequest;
import com.dsh.auth.user.dto.UserResponse;
import com.dsh.auth.web.PageResponse;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Administrative account and instance API. Every route requires the {@code ROLE_ADMIN} authority. */
@RestController
@RequestMapping("/api/admin")
public class AdminUserController {

  private final UserService userService;
  private final SessionAdminService sessions;
  private final AuditService audit;

  /**
   * Creates the controller.
   *
   * @param userService account administration
   * @param sessions per-session administration
   * @param audit audit writer
   */
  public AdminUserController(
      UserService userService, SessionAdminService sessions, AuditService audit) {
    this.userService = userService;
    this.sessions = sessions;
    this.audit = audit;
  }

  /**
   * Returns the signed-in administrator.
   *
   * @param authentication validated bearer token
   * @return account summary
   */
  @GetMapping("/me")
  public MeResponse me(JwtAuthenticationToken authentication) {
    return userService.me(Actor.from(authentication).id());
  }

  /**
   * Lists accounts inside the caller's data scope.
   *
   * @param query optional username, display-name, or email fragment
   * @param role optional role filter
   * @param status optional account status filter
   * @param page zero-based page index
   * @param size page size
   * @return one page of accounts
   */
  @GetMapping("/users")
  public PageResponse<UserResponse> listUsers(
      @RequestParam(defaultValue = "") String query,
      @RequestParam(defaultValue = "") String role,
      @RequestParam(defaultValue = "") String status,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size) {
    return userService.list(query, role, status, page, size);
  }

  /**
   * Grants or revokes client authorization for a batch of accounts.
   *
   * @param authentication validated bearer token
   * @param request selected account ids and target authorization state
   * @return updated accounts
   */
  @PatchMapping("/users/client-authorization")
  public List<UserResponse> setClientAuthorization(
      JwtAuthenticationToken authentication, @Valid @RequestBody BulkClientAuthorizationRequest request) {
    return userService.setClientAuthorized(
        Actor.from(authentication), request.userIds(), request.clientAuthorized());
  }

  /**
   * Grants or revokes client authorization for every member in one organization scope.
   *
   * @param authentication validated bearer token
   * @param request organization scope and target authorization state
   * @return number of accounts whose authorization state changed
   */
  @PatchMapping("/users/client-authorization/scope")
  public ClientAuthorizationScopeResponse setClientAuthorizationScope(
      JwtAuthenticationToken authentication,
      @Valid @RequestBody ClientAuthorizationScopeRequest request) {
    return userService.setClientAuthorizedScope(
        Actor.from(authentication),
        request.department(),
        request.team(),
        request.clientAuthorized());
  }

  /**
   * Creates an account.
   *
   * @param authentication validated bearer token
   * @param request account fields
   * @return the created account
   */
  @PostMapping("/users")
  @ResponseStatus(HttpStatus.CREATED)
  public UserResponse createUser(
      JwtAuthenticationToken authentication, @Valid @RequestBody CreateUserRequest request) {
    return userService.create(Actor.from(authentication), request);
  }

  /**
   * Returns one account.
   *
   * @param id account UUID
   * @return the account
   */
  @GetMapping("/users/{id}")
  public UserResponse getUser(@PathVariable UUID id) {
    return userService.get(id);
  }

  /**
   * Updates an account.
   *
   * @param authentication validated bearer token
   * @param id account UUID
   * @param request changed fields
   * @return the updated account
   */
  @PatchMapping("/users/{id}")
  public UserResponse updateUser(
      JwtAuthenticationToken authentication,
      @PathVariable UUID id,
      @Valid @RequestBody UpdateUserRequest request) {
    return userService.update(Actor.from(authentication), id, request);
  }

  /**
   * Replaces an account password and revokes its authorizations.
   *
   * @param authentication validated bearer token
   * @param id account UUID
   * @param request new password
   */
  @PostMapping("/users/{id}/reset-password")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void resetPassword(
      JwtAuthenticationToken authentication,
      @PathVariable UUID id,
      @Valid @RequestBody ResetPasswordRequest request) {
    userService.resetPassword(Actor.from(authentication), id, request.password());
  }

  /**
   * Revokes an account's refresh tokens and consents.
   *
   * @param authentication validated bearer token
   * @param id account UUID
   */
  @PostMapping("/users/{id}/revoke-sessions")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void revokeSessions(JwtAuthenticationToken authentication, @PathVariable UUID id) {
    userService.revokeSessions(Actor.from(authentication), id);
  }

  /**
   * Lists one account's persisted sessions.
   *
   * @param id account UUID
   * @return session rows, newest first
   */
  @GetMapping("/users/{id}/sessions")
  public List<SessionAdminService.SessionRow> listSessions(@PathVariable UUID id) {
    userService.get(id);
    return sessions.list(id);
  }

  /**
   * Revokes one individual session of an account.
   *
   * @param authentication validated bearer token
   * @param id account UUID
   * @param sessionId authorization row id
   */
  @DeleteMapping("/users/{id}/sessions/{sessionId}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void revokeSession(
      JwtAuthenticationToken authentication,
      @PathVariable UUID id,
      @PathVariable String sessionId) {
    userService.get(id);
    if (!sessions.revoke(id, sessionId)) {
      throw new ApiException(HttpStatus.NOT_FOUND, "SESSION_NOT_FOUND", "会话不存在");
    }
    audit.record(
        Actor.from(authentication).name(),
        AuditAction.SESSION_REVOKED,
        "USER",
        id.toString(),
        AuditOutcome.SUCCESS,
        "session=" + sessionId);
  }

  /**
   * Deletes an account.
   *
   * @param authentication validated bearer token
   * @param id account UUID
   */
  @DeleteMapping("/users/{id}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void deleteUser(JwtAuthenticationToken authentication, @PathVariable UUID id) {
    userService.delete(Actor.from(authentication), id);
  }

  /**
   * Lists account-to-instance bindings.
   *
   * @return bindings ordered by username
   */
  @GetMapping("/instances")
  public List<InstanceResponse> listInstances() {
    return userService.instances();
  }
}
