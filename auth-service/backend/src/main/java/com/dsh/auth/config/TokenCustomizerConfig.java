package com.dsh.auth.config;

import com.dsh.auth.user.User;
import com.dsh.auth.user.UserRepository;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.TreeSet;
import java.util.UUID;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.oauth2.core.oidc.endpoint.OidcParameterNames;
import org.springframework.security.oauth2.server.authorization.OAuth2TokenType;
import org.springframework.security.oauth2.server.authorization.token.JwtEncodingContext;
import org.springframework.security.oauth2.server.authorization.token.OAuth2TokenCustomizer;

/**
 * Adds the claims the DSH Host and the admin console rely on.
 *
 * <p>The subject is always the account's stable UUID, matching the {@code expectedSubject} a Host
 * is configured with. {@code dsh_instance} is emitted only for accounts bound to an instance.
 */
@Configuration
public class TokenCustomizerConfig {

  /**
   * Customizes access and ID tokens.
   *
   * @param users account repository
   * @return JWT claims customizer
   */
  @Bean
  public OAuth2TokenCustomizer<JwtEncodingContext> jwtTokenCustomizer(UserRepository users) {
    return context -> {
      boolean idToken = OidcParameterNames.ID_TOKEN.equals(context.getTokenType().getValue());
      boolean accessToken = OAuth2TokenType.ACCESS_TOKEN.equals(context.getTokenType());
      if (!idToken && !accessToken) {
        return;
      }

      UUID userId = accountId(context.getPrincipal().getName());
      if (userId == null) {
        return;
      }

      Optional<User> account = users.findById(userId);
      if (account.isEmpty()) {
        return;
      }
      User user = account.get();
      // Persisted authorization metadata is deserialized through a strict allowlist; immutable
      // collection implementations such as List.of are rejected there, so emit ArrayList.
      List<String> roles = new ArrayList<>(new TreeSet<>(user.getRoles()));

      context.getClaims().subject(user.getId().toString());
      context.getClaims().claim("preferred_username", user.getUsername());
      context.getClaims().claim("name", user.getDisplayName());
      context.getClaims().claim("roles", roles);
      if (user.getEmail() != null && !user.getEmail().isBlank()) {
        context.getClaims().claim("email", user.getEmail());
      }
      if (user.getDshInstance() != null && !user.getDshInstance().isBlank()) {
        context.getClaims().claim("dsh_instance", user.getDshInstance());
      }
    };
  }

  private static UUID accountId(String principalName) {
    if (principalName == null) {
      return null;
    }
    try {
      return UUID.fromString(principalName);
    } catch (IllegalArgumentException exception) {
      return null;
    }
  }
}
