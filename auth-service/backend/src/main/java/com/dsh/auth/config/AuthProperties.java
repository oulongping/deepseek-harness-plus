package com.dsh.auth.config;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import java.time.Duration;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/**
 * Deployment choices of the identity service.
 *
 * @param issuer public issuer identifier published in discovery
 * @param adminUsername bootstrap administrator login name
 * @param adminPassword bootstrap administrator password, used only on first boot
 * @param adminEmail bootstrap administrator email
 * @param dshClientSecret secret of the confidential {@code dsh-web} client
 * @param dshRedirectUris registered DSH Host callback URLs
 * @param adminClientRedirectUris registered admin-console callback and post-logout URLs
 * @param adminConsoleOrigins origins allowed to call the admin API from a browser
 * @param accessTokenTtl lifetime of a DSH Host access token
 * @param refreshTokenTtl lifetime of a refresh token
 * @param adminAccessTokenTtl lifetime of an admin-console access token
 * @param passwordMinLength minimum local password length
 * @param signingKeyFile optional file key imported once when the database has no signing key
 */
@Validated
@ConfigurationProperties(prefix = "auth")
public record AuthProperties(
    @NotBlank String issuer,
    @NotBlank String adminUsername,
    @NotBlank String adminPassword,
    @NotBlank String adminEmail,
    @NotBlank String dshClientSecret,
    @NotEmpty List<String> dshRedirectUris,
    @NotEmpty List<String> adminClientRedirectUris,
    @NotEmpty List<String> adminConsoleOrigins,
    Duration accessTokenTtl,
    Duration refreshTokenTtl,
    Duration adminAccessTokenTtl,
    int passwordMinLength,
    String signingKeyFile) {

  /** Applies defaults for optional durations and the password policy. */
  public AuthProperties {
    accessTokenTtl = accessTokenTtl == null ? Duration.ofMinutes(15) : accessTokenTtl;
    refreshTokenTtl = refreshTokenTtl == null ? Duration.ofHours(8) : refreshTokenTtl;
    adminAccessTokenTtl = adminAccessTokenTtl == null ? Duration.ofMinutes(15) : adminAccessTokenTtl;
    passwordMinLength = passwordMinLength <= 0 ? 8 : passwordMinLength;
  }
}
