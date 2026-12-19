package com.dsh.auth.security;

import com.dsh.auth.user.UserRepository;
import com.dsh.auth.user.UserStatus;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.io.IOException;
import java.util.UUID;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Ends a form-login session whose account was disabled or deleted.
 *
 * <p>Without this check the authorization endpoint would keep trusting a session that was created
 * before an administrator disabled the account. Bearer tokens are stateless and simply expire.
 */
@Component
public class AccountStatusFilter extends OncePerRequestFilter {

  private final UserRepository users;

  /**
   * Creates the filter.
   *
   * @param users account repository
   */
  public AccountStatusFilter(UserRepository users) {
    this.users = users;
  }

  /**
   * Clears the security context and invalidates the session when the account is no longer active.
   *
   * @param request current request
   * @param response current response
   * @param filterChain remaining filters
   * @throws ServletException when a filter fails
   * @throws IOException when the response cannot be written
   */
  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
      throws ServletException, IOException {
    Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
    UUID accountId = null;
    if (authentication != null && authentication.isAuthenticated()) {
      if (authentication.getPrincipal() instanceof UserDetails principal) {
        accountId = parse(principal.getUsername());
      } else if (authentication instanceof JwtAuthenticationToken jwt) {
        accountId = parse(jwt.getToken().getSubject());
      }
    }
    boolean inactive =
        accountId != null
            && users.findById(accountId)
                .map(user -> user.getStatus() != UserStatus.ACTIVE)
                .orElse(true);
    if (inactive) {
      SecurityContextHolder.clearContext();
      HttpSession session = request.getSession(false);
      if (session != null) {
        session.invalidate();
      }
    }
    filterChain.doFilter(request, response);
  }

  private static UUID parse(String value) {
    try {
      return UUID.fromString(value);
    } catch (IllegalArgumentException exception) {
      return null;
    }
  }
}
