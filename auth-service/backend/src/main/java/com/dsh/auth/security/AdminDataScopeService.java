package com.dsh.auth.security;

import com.dsh.auth.enterprise.EnterpriseRoleService;
import com.dsh.auth.user.User;
import com.dsh.auth.user.UserRepository;
import com.dsh.auth.web.ApiException;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Service;

/**
 * Resolves the account set an administrator may read and modify from the signed-in JWT's roles.
 * Calls without a JWT principal, such as internal jobs and tests, see every account.
 */
@Service
public class AdminDataScopeService {

  /**
   * Accounts and departments the current actor may access.
   *
   * @param all whether every account is accessible
   * @param userIds explicit accessible account ids when {@code all} is false
   * @param department department that defines a department-scoped actor
   * @param self whether the scope is limited to the actor account
   */
  public record DataScope(boolean all, Set<UUID> userIds, String department, boolean self) {

    /**
     * Returns a scope that covers every account.
     *
     * @return an all-accounts scope
     */
    public static DataScope everyAccount() {
      return new DataScope(true, Set.of(), null, false);
    }

    /**
     * Tests whether one account is inside this scope.
     *
     * @param user account to test
     * @return whether the account is visible
     */
    public boolean visible(User user) {
      return all || (user != null && userIds.contains(user.getId()));
    }
  }

  private final UserRepository users;
  private final EnterpriseRoleService roles;

  /**
   * Creates the service.
   *
   * @param users account persistence
   * @param roles role and data-scope lookup
   */
  public AdminDataScopeService(UserRepository users, EnterpriseRoleService roles) {
    this.users = users;
    this.roles = roles;
  }

  /**
   * Resolves the current actor's data scope.
   *
   * @return readable account ids or an all-accounts marker
   */
  public DataScope current() {
    Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
    if (!(authentication instanceof JwtAuthenticationToken jwt)) {
      return DataScope.everyAccount();
    }
    UUID actorId;
    try {
      actorId = UUID.fromString(jwt.getToken().getSubject());
    } catch (IllegalArgumentException malformed) {
      return DataScope.everyAccount();
    }
    User actor = users.findById(actorId).orElse(null);
    if (actor == null) {
      return DataScope.everyAccount();
    }
    String scope = roles.dataScopeFor(actor.getRoles());
    if (EnterpriseRoleService.SCOPE_ALL.equals(scope)) {
      return DataScope.everyAccount();
    }
    Set<UUID> visible = new LinkedHashSet<>();
    if (EnterpriseRoleService.SCOPE_DEPARTMENT.equals(scope)
        && actor.getDepartment() != null
        && !actor.getDepartment().isBlank()) {
      for (User user : users.findAllByOrderByUsernameAsc()) {
        if (actor.getDepartment().equals(user.getDepartment())) {
          visible.add(user.getId());
        }
      }
    } else {
      visible.add(actor.getId());
    }
    return new DataScope(
        false, visible, actor.getDepartment(), EnterpriseRoleService.SCOPE_SELF.equals(scope));
  }

  /**
   * Tests whether one account is inside the current actor's data scope.
   *
   * @param user account to test
   * @return whether the account is accessible
   */
  public boolean visible(User user) {
    return current().visible(user);
  }

  /**
   * Rejects an account outside the current actor's data scope.
   *
   * @param user account that must be accessible
   */
  public void requireVisible(User user) {
    if (!visible(user)) {
      throw new ApiException(
          HttpStatus.FORBIDDEN, "OUT_OF_DATA_SCOPE", "该成员不在当前账号的数据范围内");
    }
  }
}
