package com.dsh.auth.config;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import java.net.URI;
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
 * @param dshPostLogoutRedirectUris registered DSH Host post-logout URLs; when empty, the origin
 *     root of every {@code dshRedirectUris} entry is registered
 * @param adminClientRedirectUris registered admin-console callback and post-logout URLs
 * @param adminConsoleOrigins origins allowed to call the admin API from a browser
 * @param accessTokenTtl lifetime of a DSH Host access token
 * @param refreshTokenTtl lifetime of a refresh token
 * @param adminAccessTokenTtl lifetime of an admin-console access token
 * @param passwordMinLength minimum local password length
 * @param signingKeyFile optional file key imported once when the database has no signing key
 * @param licenseFile optional signed license JSON file used as the authoritative license source
 * @param licensePublicKey Base64 X.509 Ed25519 public key verifying {@code licenseFile}
 * @param licenseEnforce whether invalid, expired, or missing licenses block client access and new seats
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
    List<String> dshPostLogoutRedirectUris,
    @NotEmpty List<String> adminClientRedirectUris,
    @NotEmpty List<String> adminConsoleOrigins,
    Duration accessTokenTtl,
    Duration refreshTokenTtl,
    Duration adminAccessTokenTtl,
    int passwordMinLength,
    String signingKeyFile,
    String licenseFile,
    String licensePublicKey,
    boolean licenseEnforce) {

  /** Applies defaults for optional durations, the password policy, and post-logout URLs. */
  public AuthProperties {
    accessTokenTtl = accessTokenTtl == null ? Duration.ofMinutes(15) : accessTokenTtl;
    refreshTokenTtl = refreshTokenTtl == null ? Duration.ofDays(30) : refreshTokenTtl;
    adminAccessTokenTtl = adminAccessTokenTtl == null ? Duration.ofMinutes(15) : adminAccessTokenTtl;
    passwordMinLength = passwordMinLength <= 0 ? 8 : passwordMinLength;
    licenseFile = licenseFile == null ? "" : licenseFile.trim();
    licensePublicKey = licensePublicKey == null ? "" : licensePublicKey.trim();
    dshPostLogoutRedirectUris = postLogoutRedirectUris(dshRedirectUris, dshPostLogoutRedirectUris);
  }

  private static List<String> postLogoutRedirectUris(
      List<String> redirectUris, List<String> configured) {
    List<String> explicit =
        configured == null
            ? List.of()
            : configured.stream().filter(uri -> uri != null && !uri.isBlank()).toList();
    if (!explicit.isEmpty()) {
      return List.copyOf(explicit);
    }
    return redirectUris.stream()
        .map(uri -> URI.create(uri).resolve("/").toString())
        .distinct()
        .toList();
  }
}
