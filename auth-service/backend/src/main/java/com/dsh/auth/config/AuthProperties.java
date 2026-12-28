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
 * @param localLoginEnabled whether username and password sign-in is accepted; disable for SSO-only
 *     deployments
 * @param trustForwardedFor whether audit records take the client address from
 *     {@code X-Forwarded-For}; enable only behind a reverse proxy that overwrites the header
 * @param loginMaxFailures failed sign-in attempts before a temporary lockout
 * @param loginFailureWindow window in which failed attempts are counted
 * @param loginLockout how long a locked account name stays rejected
 * @param credentialEncryptionKey Base64 32-byte AES-256 key for provider credentials; empty stores
 *     credentials unencrypted
 * @param adminClientId OAuth client id of the administration console whose browser flow uses an
 *     isolated admin session cookie
 * @param loginAttemptStore login failure limiter backend: {@code db} or {@code redis}
 * @param webauthnRpId relying-party id for WebAuthn; empty derives the issuer host
 * @param desktopClientId OAuth client id for the public desktop client using PKCE without a secret
 * @param desktopRedirectUris registered desktop callback URLs; when empty, the
 *     {@code dshRedirectUris} list is reused
 * @param refreshTokenHashKey optional Base64 32-byte key for HMAC-SHA-256 refresh-token hashing;
 *     when empty a key is derived from the issuer and {@code dshClientSecret}
 * @param timezone zone id used for calendar-day and month boundaries in usage, quota, and audit
 *     summaries; defaults to UTC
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
    boolean licenseEnforce,
    boolean localLoginEnabled,
    boolean trustForwardedFor,
    int loginMaxFailures,
    Duration loginFailureWindow,
    Duration loginLockout,
    String credentialEncryptionKey,
    String adminClientId,
    String loginAttemptStore,
    String webauthnRpId,
    String desktopClientId,
    List<String> desktopRedirectUris,
    String refreshTokenHashKey,
    String timezone) {

  /** Applies defaults for optional durations, the password policy, and post-logout URLs. */
  public AuthProperties {
    accessTokenTtl = accessTokenTtl == null ? Duration.ofMinutes(15) : accessTokenTtl;
    refreshTokenTtl = refreshTokenTtl == null ? Duration.ofDays(30) : refreshTokenTtl;
    adminAccessTokenTtl = adminAccessTokenTtl == null ? Duration.ofMinutes(15) : adminAccessTokenTtl;
    passwordMinLength = passwordMinLength <= 0 ? 8 : passwordMinLength;
    licenseFile = licenseFile == null ? "" : licenseFile.trim();
    licensePublicKey = licensePublicKey == null ? "" : licensePublicKey.trim();
    dshPostLogoutRedirectUris = postLogoutRedirectUris(dshRedirectUris, dshPostLogoutRedirectUris);
    loginMaxFailures = loginMaxFailures <= 0 ? 5 : loginMaxFailures;
    loginFailureWindow =
        loginFailureWindow == null || loginFailureWindow.isNegative() || loginFailureWindow.isZero()
            ? Duration.ofMinutes(15)
            : loginFailureWindow;
    loginLockout =
        loginLockout == null || loginLockout.isNegative() || loginLockout.isZero()
            ? Duration.ofMinutes(15)
            : loginLockout;
    credentialEncryptionKey =
        credentialEncryptionKey == null ? "" : credentialEncryptionKey.trim();
    adminClientId =
        adminClientId == null || adminClientId.isBlank() ? "dsh-admin" : adminClientId.trim();
    loginAttemptStore =
        loginAttemptStore == null || loginAttemptStore.isBlank()
            ? "db"
            : loginAttemptStore.trim().toLowerCase(java.util.Locale.ROOT);
    webauthnRpId = webauthnRpId == null ? "" : webauthnRpId.trim();
    desktopClientId =
        desktopClientId == null || desktopClientId.isBlank()
            ? "dsh-desktop"
            : desktopClientId.trim();
    desktopRedirectUris =
        desktopRedirectUris == null
            ? List.of()
            : desktopRedirectUris.stream()
                .filter(uri -> uri != null && !uri.isBlank())
                .map(String::trim)
                .toList();
    if (desktopRedirectUris.isEmpty()) {
      desktopRedirectUris = List.copyOf(dshRedirectUris);
    }
    refreshTokenHashKey = refreshTokenHashKey == null ? "" : refreshTokenHashKey.trim();
    timezone = timezone == null || timezone.isBlank() ? "UTC" : timezone.trim();
  }

  /**
   * Post-logout URLs registered for the desktop public client, derived from the origin root of
   * each desktop callback URL.
   *
   * @return registered desktop post-logout URLs
   */
  public List<String> desktopPostLogoutRedirectUris() {
    return postLogoutRedirectUris(desktopRedirectUris, List.of());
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
