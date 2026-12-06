package com.dsh.auth.security;

import java.util.UUID;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;

/**
 * The administrator performing one request.
 *
 * @param id stable subject UUID used for self-protection checks
 * @param name username used in audit records
 */
public record Actor(UUID id, String name) {

  /**
   * Reads the actor from a validated bearer token.
   *
   * @param authentication resource-server authentication
   * @return actor
   */
  public static Actor from(JwtAuthenticationToken authentication) {
    String subject = authentication.getToken().getSubject();
    String username = authentication.getToken().getClaimAsString("preferred_username");
    return new Actor(
        UUID.fromString(subject), username == null || username.isBlank() ? subject : username);
  }
}
