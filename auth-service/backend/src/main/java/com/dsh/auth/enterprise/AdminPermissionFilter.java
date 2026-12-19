package com.dsh.auth.enterprise;

import com.dsh.auth.user.User;
import com.dsh.auth.user.UserRepository;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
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
    String permission = requiredPermission(path, request.getMethod());
    if (path.equals("/api/admin/enterprise/config")) {
      boolean read =
          HttpMethod.GET.matches(request.getMethod()) || HttpMethod.HEAD.matches(request.getMethod());
      List<String> candidates =
          read
              ? List.of("settings.read", "models.read", "quota.read", "updates.read")
              : List.of("settings.write", "models.write", "quota.write", "updates.write");
      if (!roles.canAny(user.getRoles(), candidates)) {
        writeError(response, HttpServletResponse.SC_FORBIDDEN, "FORBIDDEN", "当前角色无权查看或修改企业配置");
        return;
      }
      chain.doFilter(request, response);
      return;
    }
    if (!roles.can(user.getRoles(), permission)) {
      writeError(response, HttpServletResponse.SC_FORBIDDEN, "FORBIDDEN", "当前角色无权执行此操作");
      return;
    }
    chain.doFilter(request, response);
  }

  /**
   * Maps one administration route to the permission it needs.
   *
   * @param path request path
   * @param method HTTP method
   * @return permission id
   */
  static String requiredPermission(String path, String method) {
    boolean write =
        !(HttpMethod.GET.matches(method)
            || HttpMethod.HEAD.matches(method)
            || HttpMethod.OPTIONS.matches(method));
    String suffix = write ? ".write" : ".read";
    if (path.startsWith("/api/admin/users") || path.startsWith("/api/admin/instances")) {
      return "org" + suffix;
    }
    if (path.startsWith("/api/admin/audit")) {
      return "audit.read";
    }
    if (path.startsWith("/api/admin/enterprise/roles")) {
      return "roles" + suffix;
    }
    if (path.startsWith("/api/admin/enterprise/org")
        || path.startsWith("/api/admin/enterprise/scim")) {
      return "org" + suffix;
    }
    if (path.startsWith("/api/admin/enterprise/clients")
        || path.startsWith("/api/admin/enterprise/diagnostics")) {
      return "clients" + suffix;
    }
    if (path.startsWith("/api/admin/enterprise/tokens")
        || path.startsWith("/api/admin/enterprise/instances")) {
      return "org" + suffix;
    }
    if (path.startsWith("/api/admin/enterprise/updates")) {
      return "updates" + suffix;
    }
    if (path.startsWith("/api/admin/enterprise/plugins")) {
      return "plugins" + suffix;
    }
    if (path.startsWith("/api/admin/enterprise/providers")) {
      return "models" + suffix;
    }
    if (path.startsWith("/api/admin/enterprise/quotas")) {
      return "quota" + suffix;
    }
    if (path.startsWith("/api/admin/enterprise/usage")
        || path.startsWith("/api/admin/enterprise/overview")) {
      return "usage.read";
    }
    return "settings" + suffix;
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
