package com.dsh.auth.security;

import com.dsh.auth.user.UserRepository;
import com.dsh.auth.user.UserStatus;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.UUID;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.web.filter.OncePerRequestFilter;

/** Rejects bearer tokens issued to accounts that were disabled or deleted. */
public class JwtAccountStatusFilter extends OncePerRequestFilter {

  private final UserRepository users;

  /**
   * Creates the filter.
   *
   * @param users account repository
   */
  public JwtAccountStatusFilter(UserRepository users) {
    this.users = users;
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
      throws ServletException, IOException {
    Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
    if (authentication instanceof JwtAuthenticationToken jwt) {
      UUID accountId = parse(jwt.getToken().getSubject());
      boolean inactive =
          accountId == null
              || users.findById(accountId)
                  .map(user -> user.getStatus() != UserStatus.ACTIVE)
                  .orElse(true);
      if (inactive) {
        SecurityContextHolder.clearContext();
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
