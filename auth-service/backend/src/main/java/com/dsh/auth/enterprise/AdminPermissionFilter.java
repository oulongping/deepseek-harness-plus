package com.dsh.auth.enterprise;

import com.dsh.auth.user.User;
import com.dsh.auth.user.UserRepository;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpMethod;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Authorizes each administration request against the permissions its account's roles grant. The
 * JWT proves the account; roles and permissions are read from the database on every request so a
 * permission change takes effect without a new token.
 */
public class AdminPermissionFilter extends OncePerRequestFilter {

  /** Sentinel route requirement that accepts any granted administration permission. */
  private static final List<String> ANY_PERMISSION = List.of("*");

  private final UserRepository users;
  private final EnterpriseRoleService roles;

  /**
   * Creates the filter.
   *
   * @param users account persistence
   * @param roles role and permission service
   */
  public AdminPermissionFilter(UserRepository users, EnterpriseRoleService roles) {
    this.users = users;
    this.roles = roles;
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    String path = request.getRequestURI();
    if (!path.startsWith("/api/admin/") || path.equals("/api/admin/me")) {
      chain.doFilter(request, response);
      return;
    }
    Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
    if (!(authentication instanceof JwtAuthenticationToken jwt)) {
      writeError(response, HttpServletResponse.SC_UNAUTHORIZED, "UNAUTHORIZED", "需要有效令牌");
      return;
    }
    UUID subject;
    try {
      subject = UUID.fromString(jwt.getToken().getSubject());
    } catch (IllegalArgumentException malformed) {
      writeError(response, HttpServletResponse.SC_FORBIDDEN, "FORBIDDEN", "令牌主体无效");
      return;
    }
    User user = users.findById(subject).orElse(null);
    if (user == null) {
      writeError(response, HttpServletResponse.SC_FORBIDDEN, "FORBIDDEN", "账号不存在");
      return;
    }
    if (user.getStatus() != com.dsh.auth.user.UserStatus.ACTIVE) {
      writeError(response, HttpServletResponse.SC_FORBIDDEN, "ACCOUNT_DISABLED", "账号已被禁用");
      return;
    }
    List<String> required = requiredPermissions(path, request.getMethod());
    Set<String> granted = roles.permissionsFor(user.getRoles());
    boolean allowed;
    if (required.equals(ANY_PERMISSION)) {
      allowed = !granted.isEmpty();
    } else {
      allowed = required.stream().anyMatch(permission -> allows(granted, permission));
    }
    if (!allowed) {
      writeError(
          response, HttpServletResponse.SC_FORBIDDEN, "FORBIDDEN", "当前角色无权执行此操作");
      return;
    }
    chain.doFilter(request, response);
  }

  /**
   * Maps one administration route to the permissions that satisfy it. Read permissions are also
   * satisfied by the matching write permission.
   *
   * @param path request path
   * @param method HTTP method
   * @return accepted permission ids, or {@link #ANY_PERMISSION} for routes open to any administrator
   */
  static List<String> requiredPermissions(String path, String method) {
    boolean write =
        !(HttpMethod.GET.matches(method)
            || HttpMethod.HEAD.matches(method)
            || HttpMethod.OPTIONS.matches(method));
    String suffix = write ? ".write" : ".read";
    if (path.startsWith("/api/admin/enterprise/config")) {
      return write
          ? List.of(
              "settings.write", "models.write", "quota.write", "updates.write", "clients.write")
          : List.of(
              "settings.read", "models.read", "quota.read", "updates.read", "clients.read");
    }
    if (path.startsWith("/api/admin/enterprise/search")) {
      return ANY_PERMISSION;
    }
    if (path.startsWith("/api/admin/enterprise/license")) {
      return List.of("settings.read", "org.read");
    }
    if (path.startsWith("/api/admin/enterprise/identity")
        || path.startsWith("/api/admin/enterprise/federation")
        || path.startsWith("/api/admin/enterprise/webhook")) {
      return List.of("settings" + suffix);
    }
    if (path.startsWith("/api/admin/users") || path.startsWith("/api/admin/instances")) {
      return List.of("org" + suffix);
    }
    if (path.startsWith("/api/admin/audit")) {
      return List.of("audit.read");
    }
    if (path.startsWith("/api/admin/enterprise/roles")) {
      return List.of("roles" + suffix);
    }
    if (path.startsWith("/api/admin/enterprise/org")
        || path.startsWith("/api/admin/enterprise/scim")
        || path.startsWith("/api/admin/enterprise/users")) {
      return List.of("org" + suffix);
    }
    if (path.startsWith("/api/admin/enterprise/clients")
        || path.startsWith("/api/admin/enterprise/diagnostics")) {
      return List.of("clients" + suffix);
    }
    if (path.startsWith("/api/admin/enterprise/tokens")
        || path.startsWith("/api/admin/enterprise/instances")) {
      return List.of("org" + suffix);
    }
    if (path.startsWith("/api/admin/enterprise/updates")) {
      return List.of("updates" + suffix);
    }
    if (path.startsWith("/api/admin/enterprise/plugins")) {
      return List.of("plugins" + suffix);
    }
    if (path.startsWith("/api/admin/enterprise/providers")) {
      return List.of("models" + suffix);
    }
    if (path.startsWith("/api/admin/enterprise/quotas")) {
      return List.of("quota" + suffix);
    }
    if (path.startsWith("/api/admin/enterprise/usage")
        || path.startsWith("/api/admin/enterprise/overview")) {
      return List.of("usage.read");
    }
    return List.of("settings" + suffix);
  }

  /**
   * Tests whether granted permissions satisfy one required permission; write implies read.
   *
   * @param granted permission ids granted by the actor's roles
   * @param permission required permission id
   * @return whether the requirement is satisfied
   */
  static boolean allows(Set<String> granted, String permission) {
    if (granted.contains(permission)) {
      return true;
    }
    if (permission.endsWith(".read")) {
      String write = permission.substring(0, permission.length() - ".read".length()) + ".write";
      return granted.contains(write);
    }
    return false;
  }

  private static void writeError(
      HttpServletResponse response, int status, String code, String message) throws IOException {
    response.setStatus(status);
    response.setContentType("application/json; charset=utf-8");
    response
        .getWriter()
        .write("{\"code\":\"" + code + "\",\"message\":\"" + message + "\"}");
  }
}
