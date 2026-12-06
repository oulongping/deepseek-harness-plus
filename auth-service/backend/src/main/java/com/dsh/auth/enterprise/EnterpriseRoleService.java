package com.dsh.auth.enterprise;

import com.dsh.auth.audit.AuditAction;
import com.dsh.auth.audit.AuditOutcome;
import com.dsh.auth.audit.AuditService;
import com.dsh.auth.enterprise.EnterpriseDtos.PermissionDescriptor;
import com.dsh.auth.enterprise.EnterpriseDtos.RoleDefinition;
import com.dsh.auth.enterprise.EnterpriseDtos.RoleDefinitionsResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.RoleInput;
import com.dsh.auth.user.User;
import com.dsh.auth.user.UserRepository;
import com.dsh.auth.web.ApiException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Administrator-defined roles, their permission sets, and their data scopes. */
@Service
public class EnterpriseRoleService {

  /** Built-in administrator role. */
  public static final String ADMIN = "ADMIN";
  /** Built-in member role. */
  public static final String USER = "USER";
  /** Data scope spanning every account. */
  public static final String SCOPE_ALL = "ALL";
  /** Data scope limited to the actor's department. */
  public static final String SCOPE_DEPARTMENT = "DEPARTMENT";
  /** Data scope limited to the actor. */
  public static final String SCOPE_SELF = "SELF";

  private static final UUID ADMIN_ID = UUID.fromString("00000000-0000-0000-0000-000000000001");
  private static final UUID USER_ID = UUID.fromString("00000000-0000-0000-0000-000000000002");
  private static final Map<String, String> PERMISSION_LABELS = permissionLabels();

  private final EnterpriseRoleRepository roles;
  private final UserRepository users;
  private final AuditService audit;

  /**
   * Creates the service.
   *
   * @param roles custom-role persistence
   * @param users account persistence
   * @param audit audit writer
   */
  public EnterpriseRoleService(
      EnterpriseRoleRepository roles, UserRepository users, AuditService audit) {
    this.roles = roles;
    this.users = users;
    this.audit = audit;
  }

  /**
   * Lists built-in and custom role definitions with the permission catalog.
   *
   * @return role definitions and assignable permissions
   */
  @Transactional(readOnly = true)
  public RoleDefinitionsResponse definitions() {
    Map<String, Long> counts = new LinkedHashMap<>();
    for (User user : users.findAllByOrderByUsernameAsc()) {
      for (String role : user.getRoles()) {
        counts.merge(role, 1L, Long::sum);
      }
    }
    List<RoleDefinition> result = new ArrayList<>();
    result.add(
        new RoleDefinition(
            ADMIN_ID, ADMIN, "全局管理权限，不可删除。", true, SCOPE_ALL,
            new ArrayList<>(PERMISSION_LABELS.keySet()), counts.getOrDefault(ADMIN, 0L)));
    result.add(
        new RoleDefinition(
            USER_ID, USER, "使用客户端并查看本人用量。", true, SCOPE_SELF,
            List.of(), counts.getOrDefault(USER, 0L)));
    roles.findAll().stream()
        .sorted(Comparator.comparing(EnterpriseRole::getName))
        .map(
            role ->
                new RoleDefinition(
                    role.getId(),
                    role.getName(),
                    role.getDescription(),
                    false,
                    role.getDataScope(),
                    splitPermissions(role.getPermissions()),
                    counts.getOrDefault(role.getName(), 0L)))
        .forEach(result::add);
    return new RoleDefinitionsResponse(
        result,
        PERMISSION_LABELS.entrySet().stream()
            .map(entry -> new PermissionDescriptor(entry.getKey(), entry.getValue()))
            .toList());
  }

  /**
   * Creates one administrator-defined role.
   *
   * @param actor administrator performing the change
   * @param input role fields
   * @return the created definition
   */
  @Transactional
  public RoleDefinition create(String actor, RoleInput input) {
    String name = validatedName(input.name());
    if (ADMIN.equals(name) || USER.equals(name) || roles.existsByName(name)) {
      throw new ApiException(HttpStatus.CONFLICT, "ROLE_NAME_TAKEN", "角色名称已存在");
    }
    EnterpriseRole role = new EnterpriseRole();
    role.setId(UUID.randomUUID());
    role.setName(name);
    role.setDescription(description(input.description()));
    role.setDataScope(validatedScope(input.dataScope()));
    role.setPermissions(joinPermissions(input.permissions()));
    role.setCreatedAt(Instant.now());
    role.setUpdatedAt(role.getCreatedAt());
    roles.save(role);
    audit.record(
        actor,
        AuditAction.ENTERPRISE_CONFIG_UPDATED,
        "ROLE",
        role.getId().toString(),
        AuditOutcome.SUCCESS,
        "name=" + role.getName());
    return definition(role);
  }

  /**
   * Replaces one administrator-defined role.
   *
   * @param actor administrator performing the change
   * @param id role UUID
   * @param input role fields
   * @return the updated definition
   */
  @Transactional
  public RoleDefinition update(String actor, UUID id, RoleInput input) {
    EnterpriseRole role = requireCustom(id);
    role.setDescription(description(input.description()));
    role.setDataScope(validatedScope(input.dataScope()));
    role.setPermissions(joinPermissions(input.permissions()));
    role.setUpdatedAt(Instant.now());
    roles.save(role);
    audit.record(
        actor,
        AuditAction.ENTERPRISE_CONFIG_UPDATED,
        "ROLE",
        id.toString(),
        AuditOutcome.SUCCESS,
        "name=" + role.getName());
    return definition(role);
  }

  /**
   * Deletes one administrator-defined role and removes it from every account.
   *
   * @param actor administrator performing the change
   * @param id role UUID
   */
  @Transactional
  public void delete(String actor, UUID id) {
    EnterpriseRole role = requireCustom(id);
    for (User user : users.findAllByOrderByUsernameAsc()) {
      if (user.getRoles().remove(role.getName())) {
        users.save(user);
      }
    }
    roles.delete(role);
    audit.record(
        actor,
        AuditAction.ENTERPRISE_CONFIG_UPDATED,
        "ROLE",
        id.toString(),
        AuditOutcome.SUCCESS,
        "name=" + role.getName());
  }

  /**
   * Permissions granted by a set of role names.
   *
   * @param roleNames assigned roles
   * @return permission ids
   */
  @Transactional(readOnly = true)
  public Set<String> permissionsFor(Set<String> roleNames) {
    Set<String> permissions = new LinkedHashSet<>();
    if (roleNames.contains(ADMIN)) {
      permissions.addAll(PERMISSION_LABELS.keySet());
      return permissions;
    }
    for (String name : roleNames) {
      roles
          .findByName(name)
          .ifPresent(role -> permissions.addAll(splitPermissions(role.getPermissions())));
    }
    return permissions;
  }

  /**
   * Whether any assigned role grants a permission.
   *
   * @param roleNames assigned roles
   * @param permission permission id
   * @return whether the permission is granted
   */
  @Transactional(readOnly = true)
  public boolean can(Set<String> roleNames, String permission) {
    return roleNames.contains(ADMIN) || permissionsFor(roleNames).contains(permission);
  }

  /**
   * Whether any assigned role grants at least one of the permissions.
   *
   * @param roleNames assigned roles
   * @param permissions candidate permission ids
   * @return whether one permission is granted
   */
  @Transactional(readOnly = true)
  public boolean canAny(Set<String> roleNames, List<String> permissions) {
    if (roleNames.contains(ADMIN)) {
      return true;
    }
    Set<String> granted = permissionsFor(roleNames);
    return permissions.stream().anyMatch(granted::contains);
  }

  /**
   * Effective data scope of a set of roles: the broadest scope any role grants.
   *
   * @param roleNames assigned roles
   * @return {@code ALL}, {@code DEPARTMENT}, or {@code SELF}
   */
  @Transactional(readOnly = true)
  public String dataScopeFor(Set<String> roleNames) {
    if (roleNames.contains(ADMIN)) {
      return SCOPE_ALL;
    }
    String scope = SCOPE_SELF;
    for (String name : roleNames) {
      EnterpriseRole role = roles.findByName(name).orElse(null);
      if (role == null) {
        continue;
      }
      if (SCOPE_ALL.equals(role.getDataScope())) {
        return SCOPE_ALL;
      }
      if (SCOPE_DEPARTMENT.equals(role.getDataScope())) {
        scope = SCOPE_DEPARTMENT;
      }
    }
    return scope;
  }

  private EnterpriseRole requireCustom(UUID id) {
    EnterpriseRole role =
        roles
            .findById(id)
            .orElseThrow(
                () -> new ApiException(HttpStatus.NOT_FOUND, "ROLE_NOT_FOUND", "角色不存在"));
    if (ADMIN.equals(role.getName()) || USER.equals(role.getName())) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "ROLE_BUILT_IN", "内置角色不可修改");
    }
    return role;
  }

  private RoleDefinition definition(EnterpriseRole role) {
    long count =
        users.findAllByOrderByUsernameAsc().stream()
            .filter(user -> user.getRoles().contains(role.getName()))
            .count();
    return new RoleDefinition(
        role.getId(),
        role.getName(),
        role.getDescription(),
        false,
        role.getDataScope(),
        splitPermissions(role.getPermissions()),
        count);
  }

  private static String validatedName(String value) {
    String name = value == null ? "" : value.trim().toUpperCase(Locale.ROOT);
    if (!name.matches("^[A-Z][A-Z0-9_]{1,49}$")) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST,
          "INVALID_ROLE_NAME",
          "角色名需为 2-50 位大写字母、数字或下划线");
    }
    return name;
  }

  private static String validatedScope(String value) {
    String scope = value == null ? "" : value.trim().toUpperCase(Locale.ROOT);
    return switch (scope) {
      case SCOPE_ALL, SCOPE_DEPARTMENT, SCOPE_SELF -> scope;
      default ->
          throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_DATA_SCOPE", "数据范围无效");
    };
  }

  private static String description(String value) {
    String text = value == null ? "" : value.trim();
    if (text.length() > 500) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "ROLE_DESCRIPTION_TOO_LONG", "角色说明过长");
    }
    return text;
  }

  private static String joinPermissions(List<String> permissions) {
    if (permissions == null || permissions.isEmpty()) {
      return "";
    }
    List<String> normalized = new ArrayList<>();
    for (String permission : permissions) {
      String id = permission == null ? "" : permission.trim();
      if (!PERMISSION_LABELS.containsKey(id)) {
        throw new ApiException(
            HttpStatus.BAD_REQUEST, "INVALID_PERMISSION", "权限不存在：" + id);
      }
      if (!normalized.contains(id)) {
        normalized.add(id);
      }
    }
    normalized.sort(String::compareTo);
    return String.join(",", normalized);
  }

  private static List<String> splitPermissions(String value) {
    if (value == null || value.isBlank()) {
      return List.of();
    }
    return List.of(value.split(","));
  }

  private static Map<String, String> permissionLabels() {
    Map<String, String> labels = new LinkedHashMap<>();
    labels.put("org.read", "组织与成员（只读）");
    labels.put("org.write", "组织与成员（管理）");
    labels.put("roles.read", "角色权限（只读）");
    labels.put("roles.write", "角色权限（管理）");
    labels.put("clients.read", "客户端管理（只读）");
    labels.put("clients.write", "客户端管理（管理）");
    labels.put("updates.read", "更新推送（只读）");
    labels.put("updates.write", "更新推送（发布/回滚）");
    labels.put("plugins.read", "插件市场（只读）");
    labels.put("plugins.write", "插件市场（审核/分发）");
    labels.put("models.read", "模型配置（只读）");
    labels.put("models.write", "模型配置（管理）");
    labels.put("quota.read", "额度与计费（只读）");
    labels.put("quota.write", "额度与计费（管理）");
    labels.put("audit.read", "审计日志（只读）");
    labels.put("usage.read", "使用分析（只读）");
    labels.put("settings.read", "系统设置（只读）");
    labels.put("settings.write", "系统设置（管理）");
    return labels;
  }
}
