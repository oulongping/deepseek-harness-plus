package com.dsh.auth.enterprise;

import com.dsh.auth.user.User;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Authenticates personal access tokens presented as a bearer token or {@code x-api-key}. The
 * resource-server resolver skips these opaque tokens so they never reach JWT decoding.
 */
public class PersonalAccessTokenAuthenticationFilter extends OncePerRequestFilter {

  private final PersonalAccessTokenService tokens;

  /**
   * Creates the filter.
   *
   * @param tokens personal access token service
   */
  public PersonalAccessTokenAuthenticationFilter(PersonalAccessTokenService tokens) {
    this.tokens = tokens;
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    String presented = presentedToken(request);
    if (presented != null && presented.startsWith(PersonalAccessTokenService.TOKEN_PREFIX)) {
      Optional<User> user = tokens.authenticate(presented);
      if (user.isPresent()) {
        SecurityContextHolder.getContext().setAuthentication(authentication(presented, user.get()));
      }
    }
    chain.doFilter(request, response);
  }

  private static String presentedToken(HttpServletRequest request) {
    String authorization = request.getHeader("Authorization");
    if (authorization != null && authorization.regionMatches(true, 0, "Bearer ", 0, 7)) {
      return authorization.substring(7).trim();
    }
    String apiKey = request.getHeader("x-api-key");
    return apiKey == null || apiKey.isBlank() ? null : apiKey.trim();
  }

  private static JwtAuthenticationToken authentication(String presented, User user) {
    Instant now = Instant.now();
    Jwt jwt =
        Jwt.withTokenValue(presented)
            .header("alg", "none")
            .subject(user.getId().toString())
            .claim("preferred_username", user.getUsername())
            .claim("name", user.getDisplayName())
            .claim("roles", List.copyOf(user.getRoles()))
            .issuedAt(now)
            .expiresAt(now.plusSeconds(60))
            .build();
    List<GrantedAuthority> authorities = new ArrayList<>();
    for (String role : user.getRoles()) {
      authorities.add(new SimpleGrantedAuthority("ROLE_" + role));
    }
    return new JwtAuthenticationToken(jwt, authorities);
  }
}
