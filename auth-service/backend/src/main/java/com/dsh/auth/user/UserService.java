package com.dsh.auth.user;

import com.dsh.auth.audit.AuditAction;
import com.dsh.auth.audit.AuditOutcome;
import com.dsh.auth.audit.AuditService;
import com.dsh.auth.config.AuthProperties;
import com.dsh.auth.enterprise.EnterpriseRoleRepository;
import com.dsh.auth.enterprise.EnterpriseRoleService;
import com.dsh.auth.enterprise.EnterpriseService;
import com.dsh.auth.enterprise.LicenseService;
import com.dsh.auth.security.Actor;
import com.dsh.auth.security.AuthorizationRevocationService;
import com.dsh.auth.user.dto.CreateUserRequest;
import com.dsh.auth.user.dto.InstanceResponse;
import com.dsh.auth.user.dto.MeResponse;
import com.dsh.auth.user.dto.UpdateUserRequest;
import com.dsh.auth.user.dto.UserResponse;
import com.dsh.auth.web.ApiException;
import com.dsh.auth.web.PageResponse;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Account administration and its audit records. */
@Service
public class UserService {

  private static final Set<String> ALLOWED_ROLES = Set.of("ADMIN", "USER");

  private final UserRepository users;
  private final PasswordEncoder passwordEncoder;
  private final AuthProperties properties;
  private final AuthorizationRevocationService revocations;
  private final AuditService audit;
  private final EnterpriseRoleRepository roleDefinitions;
  private final EnterpriseRoleService roleService;
  private final LicenseService licenseService;
  private final EnterpriseService enterprise;

  /**
   * Creates the service.
   *
   * @param users account repository
   * @param passwordEncoder password hasher
   * @param properties deployment settings
   * @param revocations authorization revocation
   * @param audit audit writer
   * @param roleDefinitions administrator-defined role names
   * @param roleService role permission lookup
   * @param licenseService signed license and seat enforcement
   * @param enterprise enterprise policy for password rules
   */
  public UserService(
      UserRepository users,
      PasswordEncoder passwordEncoder,
      AuthProperties properties,
      AuthorizationRevocationService revocations,
      AuditService audit,
      EnterpriseRoleRepository roleDefinitions,
      EnterpriseRoleService roleService,
      LicenseService licenseService,
      EnterpriseService enterprise) {
    this.users = users;
    this.passwordEncoder = passwordEncoder;
    this.properties = properties;
    this.revocations = revocations;
    this.audit = audit;
    this.roleDefinitions = roleDefinitions;
    this.roleService = roleService;
    this.licenseService = licenseService;
    this.enterprise = enterprise;
  }

  /**
   * Creates an account.
   *
   * @param actor administrator performing the change
   * @param request account fields
   * @return the created account
   */
  @Transactional
  public UserResponse create(Actor actor, CreateUserRequest request) {
    licenseService.assertSeatAvailable();
    String username = normalizeUsername(request.username());
    if (users.existsByUsername(username)) {
      throw new ApiException(HttpStatus.CONFLICT, "USERNAME_TAKEN", "用户名已存在");
    }
    validatePassword(request.password());

    String instance = blankToNull(request.dshInstance());
    if (instance != null && users.existsByDshInstance(instance)) {
      throw new ApiException(HttpStatus.CONFLICT, "INSTANCE_TAKEN", "该实例已绑定其他用户");
    }

    User user = new User();
    user.setUsername(username);
    user.setPasswordHash(passwordEncoder.encode(request.password()));
    user.setDisplayName(request.displayName().trim());
    user.setEmail(blankToNull(request.email()));
    user.setRoles(normalizeRoles(request.roles()));
    user.setDshInstance(instance);
    user.setHostUrl(blankToNull(request.hostUrl()));
    user.setStatus(UserStatus.ACTIVE);
    user.setClientAuthorized(false);
    users.save(user);

    audit.record(
        actor.name(),
        AuditAction.USER_CREATED,
        "USER",
        user.getId().toString(),
        AuditOutcome.SUCCESS,
        "username=" + username);
    return toResponse(user);
  }

  /**
   * Updates an account. A {@code null} display name, role set, or status keeps the current value.
   *
   * @param actor administrator performing the change
   * @param userId account to update
   * @param request changed fields
   * @return the updated account
   */
  @Transactional
  public UserResponse update(Actor actor, UUID userId, UpdateUserRequest request) {
    User user = requireUser(userId);
    boolean revokeAuthorizations = false;
    AuditAction statusAction = null;

    if (request.displayName() != null) {
      if (request.displayName().isBlank()) {
        throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_DISPLAY_NAME", "显示名不能为空");
      }
      user.setDisplayName(request.displayName().trim());
    }
    if (request.email() != null) {
      user.setEmail(blankToNull(request.email()));
    }
    if (request.hostUrl() != null) {
      user.setHostUrl(blankToNull(request.hostUrl()));
    }
    if (request.dshInstance() != null) {
      String instance = blankToNull(request.dshInstance());
      if (instance != null && users.existsByDshInstanceAndIdNot(instance, userId)) {
        throw new ApiException(HttpStatus.CONFLICT, "INSTANCE_TAKEN", "该实例已绑定其他用户");
      }
      user.setDshInstance(instance);
    }
    if (request.roles() != null) {
      Set<String> roles = normalizeRoles(request.roles());
      if (actor.id().equals(userId) && !roles.contains("ADMIN")) {
        throw new ApiException(
            HttpStatus.BAD_REQUEST, "CANNOT_DROP_OWN_ADMIN", "不能移除自己的管理员角色");
      }
      if (!roles.equals(new TreeSet<>(user.getRoles()))) {
        revokeAuthorizations = true;
      }
      user.setRoles(roles);
    }
    if (request.clientAuthorized() != null) {
      user.setClientAuthorized(request.clientAuthorized());
    }
    if (request.status() != null) {
      if (request.status() == UserStatus.DISABLED) {
        if (actor.id().equals(userId)) {
          throw new ApiException(HttpStatus.BAD_REQUEST, "CANNOT_DISABLE_SELF", "不能禁用当前账号");
        }
        if (user.getStatus() != UserStatus.DISABLED) {
          statusAction = AuditAction.USER_DISABLED;
          revokeAuthorizations = true;
        }
      } else if (user.getStatus() == UserStatus.DISABLED) {
        statusAction = AuditAction.USER_ENABLED;
      }
      user.setStatus(request.status());
    }

    users.save(user);
    if (revokeAuthorizations) {
      revocations.revokeAllForUser(userId);
    }
    audit.record(
        actor.name(),
        statusAction == null ? AuditAction.USER_UPDATED : statusAction,
        "USER",
        userId.toString(),
        AuditOutcome.SUCCESS,
        "username=" + user.getUsername());
    return toResponse(user);
  }

  /**
   * Replaces an account password and revokes its persisted authorizations.
   *
   * @param actor administrator performing the change
   * @param userId account to update
   * @param password new password
   */
  @Transactional
  public void resetPassword(Actor actor, UUID userId, String password) {
    User user = requireUser(userId);
    validatePassword(password);
    user.setPasswordHash(passwordEncoder.encode(password));
    users.save(user);
    revocations.revokeAllForUser(userId);
    audit.record(
        actor.name(),
        AuditAction.PASSWORD_RESET,
        "USER",
        userId.toString(),
        AuditOutcome.SUCCESS,
        "username=" + user.getUsername());
  }

  /**
   * Replaces the signed-in account's password after verifying the current one, then revokes all
   * persisted authorizations so other sessions must sign in again.
   *
   * @param actor signed-in account
   * @param currentPassword current password
   * @param newPassword replacement password
   */
  @Transactional
  public void changeOwnPassword(Actor actor, String currentPassword, String newPassword) {
    User user = requireUser(actor.id());
    if (currentPassword == null || !passwordEncoder.matches(currentPassword, user.getPasswordHash())) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "CURRENT_PASSWORD_INVALID", "当前密码不正确");
    }
    validatePassword(newPassword);
    if (passwordEncoder.matches(newPassword, user.getPasswordHash())) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "PASSWORD_UNCHANGED", "新密码不能与当前密码相同");
    }
    user.setPasswordHash(passwordEncoder.encode(newPassword));
    users.save(user);
    revocations.revokeAllForUser(user.getId());
    audit.record(
        actor.name(),
        AuditAction.PASSWORD_CHANGED,
        "USER",
        user.getId().toString(),
        AuditOutcome.SUCCESS,
        "username=" + user.getUsername());
  }

  /**
   * Sets a new password after a valid invitation or reset token, revoking every persisted session.
   *
   * @param userId account UUID
   * @param password replacement password
   */
  @Transactional
  public void completePasswordReset(UUID userId, String password) {
    User user = requireUser(userId);
    validatePassword(password);
    user.setPasswordHash(passwordEncoder.encode(password));
    users.save(user);
    revocations.revokeAllForUser(userId);
    audit.record(
        user.getUsername(),
        AuditAction.PASSWORD_RESET,
        "USER",
        userId.toString(),
        AuditOutcome.SUCCESS,
        "self-service");
  }

  /**
   * Revokes every persisted authorization of an account without changing the password.
   *
   * @param actor administrator performing the change
   * @param userId account whose sessions are revoked
   */
  @Transactional
  public void revokeSessions(Actor actor, UUID userId) {
    User user = requireUser(userId);
    revocations.revokeAllForUser(userId);
    audit.record(
        actor.name(),
        AuditAction.SESSIONS_REVOKED,
        "USER",
        userId.toString(),
        AuditOutcome.SUCCESS,
        "username=" + user.getUsername());
  }

  /**
   * Deletes an account and its authorizations.
   *
   * @param actor administrator performing the change
   * @param userId account to delete
   */
  @Transactional
  public void delete(Actor actor, UUID userId) {
    if (actor.id().equals(userId)) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "CANNOT_DELETE_SELF", "不能删除当前账号");
    }
    User user = requireUser(userId);
    revocations.revokeAllForUser(userId);
    users.delete(user);
    audit.record(
        actor.name(),
        AuditAction.USER_DELETED,
        "USER",
        userId.toString(),
        AuditOutcome.SUCCESS,
        "username=" + user.getUsername());
  }

  /**
   * Lists accounts, optionally filtered by username or display name.
   *
   * @param query search fragment, blank for all
   * @param page zero-based page index
   * @param size page size, capped at 100
   * @return one page of accounts
   */
  @Transactional(readOnly = true)
  public PageResponse<UserResponse> list(String query, int page, int size) {
    PageRequest pageable =
        PageRequest.of(
            Math.max(0, page),
            Math.min(Math.max(1, size), 100),
            Sort.by(Sort.Direction.DESC, "createdAt"));
    String search = query == null ? "" : query.trim();
    var result =
        search.isEmpty()
            ? users.findAll(pageable)
            : users.findByUsernameContainingIgnoreCaseOrDisplayNameContainingIgnoreCase(
                search, search, pageable);
    return PageResponse.from(result, this::toResponse);
  }

  /**
   * Returns one account.
   *
   * @param userId account UUID
   * @return the account
   */
  @Transactional(readOnly = true)
  public UserResponse get(UUID userId) {
    return toResponse(requireUser(userId));
  }

  /**
   * Returns the signed-in administrator.
   *
   * @param userId account UUID from the token subject
   * @return the account summary
   */
  @Transactional(readOnly = true)
  public MeResponse me(UUID userId) {
    User user = requireUser(userId);
    return new MeResponse(
        user.getId(),
        user.getUsername(),
        user.getDisplayName(),
        user.getEmail(),
        new TreeSet<>(user.getRoles()),
        new TreeSet<>(roleService.permissionsFor(user.getRoles())),
        user.getDshInstance());
  }

  /**
   * Lists accounts bound to a DSH instance.
   *
   * @return instance bindings ordered by username
   */
  @Transactional(readOnly = true)
  public List<InstanceResponse> instances() {
    return users.findAllByDshInstanceIsNotNullOrderByUsernameAsc().stream()
        .map(
            user ->
                new InstanceResponse(
                    user.getId(),
                    user.getUsername(),
                    user.getDisplayName(),
                    user.getDshInstance(),
                    user.getHostUrl(),
                    user.getStatus()))
        .toList();
  }

  private UserResponse toResponse(User user) {
    return new UserResponse(
        user.getId(),
        user.getUsername(),
        user.getDisplayName(),
        user.getEmail(),
        user.getStatus(),
        new TreeSet<>(user.getRoles()),
        user.getDshInstance(),
        user.getHostUrl(),
        user.isClientAuthorized(),
        user.getCreatedAt(),
        user.getUpdatedAt());
  }

  private User requireUser(UUID userId) {
    return users
        .findById(userId)
        .orElseThrow(
            () -> new ApiException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "用户不存在"));
  }

  private void validatePassword(String password) {
    var system = enterprise.config().system();
    int minimum = Math.max(properties.passwordMinLength(), system.passwordMinLength());
    if (password == null || password.length() < minimum) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST,
          "WEAK_PASSWORD",
          "密码至少需要 " + minimum + " 个字符");
    }
    if (password.length() > 200) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "WEAK_PASSWORD", "密码不能超过 200 个字符");
    }
    if (system.passwordRequireComplexity()
        && !(password.chars().anyMatch(Character::isUpperCase)
            && password.chars().anyMatch(Character::isLowerCase)
            && password.chars().anyMatch(Character::isDigit)
            && password.chars().anyMatch(ch -> !Character.isLetterOrDigit(ch)))) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST,
          "WEAK_PASSWORD",
          "密码需同时包含大写字母、小写字母、数字与特殊字符");
    }
  }

  private Set<String> normalizeRoles(Set<String> requested) {
    Set<String> roles = new TreeSet<>();
    roles.add("USER");
    if (requested == null) {
      return new LinkedHashSet<>(roles);
    }
    for (String role : requested) {
      if (role == null || role.isBlank()) {
        continue;
      }
      String normalized = role.trim().toUpperCase(Locale.ROOT);
      if (!ALLOWED_ROLES.contains(normalized) && !roleDefinitions.existsByName(normalized)) {
        throw new ApiException(
            HttpStatus.BAD_REQUEST, "INVALID_ROLE", "不支持的角色：" + role);
      }
      roles.add(normalized);
    }
    return new LinkedHashSet<>(roles);
  }

  private static String normalizeUsername(String raw) {
    return raw == null ? "" : raw.trim().toLowerCase(Locale.ROOT);
  }

  private static String blankToNull(String value) {
    if (value == null) {
      return null;
    }
    String trimmed = value.trim();
    return trimmed.isEmpty() ? null : trimmed;
  }
}
