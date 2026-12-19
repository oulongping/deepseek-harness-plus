package com.dsh.auth.config;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * External identity federation settings for OIDC/OAUTH and LDAP/AD sign-in.
 *
 * @param oidc OIDC identity provider settings
 * @param ldap LDAP or Active Directory settings
 */
@ConfigurationProperties(prefix = "auth.federation")
public record FederationProperties(Oidc oidc, Ldap ldap) {

  /** Applies empty defaults so disabled federation sections bind without values. */
  public FederationProperties {
    oidc = oidc == null ? Oidc.disabled() : oidc;
    ldap = ldap == null ? Ldap.disabled() : ldap;
  }

  /** OIDC federation provider settings. */
  public record Oidc(
      boolean enabled,
      String issuer,
      String clientId,
      String clientSecret,
      List<String> scopes,
      String displayName,
      boolean provisionUsers) {

    /** Normalizes optional values and default scopes. */
    public Oidc {
      issuer = issuer == null ? "" : issuer.trim();
      clientId = clientId == null ? "" : clientId.trim();
      clientSecret = clientSecret == null ? "" : clientSecret;
      scopes = scopes == null || scopes.isEmpty() ? List.of("openid", "profile", "email") : List.copyOf(scopes);
      displayName = displayName == null || displayName.isBlank() ? "企业统一身份登录" : displayName.trim();
    }

    /** @return disabled defaults */
    public static Oidc disabled() {
      return new Oidc(false, "", "", "", List.of("openid", "profile", "email"), "企业统一身份登录", true);
    }
  }

  /**
   * LDAP or Active Directory federation settings.
   *
   * @param useStartTls whether to negotiate StartTLS on an {@code ldap://} connection
   */
  public record Ldap(
      boolean enabled,
      String url,
      String baseDn,
      String userFilter,
      String userDnPattern,
      String bindDn,
      String bindPassword,
      String emailAttribute,
      String displayNameAttribute,
      String departmentAttribute,
      boolean provisionUsers,
      boolean useStartTls) {

    /** Keeps the original component list with StartTLS disabled. */
    public Ldap(
        boolean enabled,
        String url,
        String baseDn,
        String userFilter,
        String userDnPattern,
        String bindDn,
        String bindPassword,
        String emailAttribute,
        String displayNameAttribute,
        String departmentAttribute,
        boolean provisionUsers) {
      this(
          enabled,
          url,
          baseDn,
          userFilter,
          userDnPattern,
          bindDn,
          bindPassword,
          emailAttribute,
          displayNameAttribute,
          departmentAttribute,
          provisionUsers,
          false);
    }

    /** Normalizes optional values and default attribute mappings. */
    public Ldap {
      url = url == null ? "" : url.trim();
      baseDn = baseDn == null ? "" : baseDn.trim();
      userFilter = userFilter == null || userFilter.isBlank() ? "(uid={0})" : userFilter.trim();
      userDnPattern = userDnPattern == null ? "" : userDnPattern.trim();
      bindDn = bindDn == null ? "" : bindDn.trim();
      bindPassword = bindPassword == null ? "" : bindPassword;
      emailAttribute = emailAttribute == null || emailAttribute.isBlank() ? "mail" : emailAttribute.trim();
      displayNameAttribute =
          displayNameAttribute == null || displayNameAttribute.isBlank() ? "cn" : displayNameAttribute.trim();
      departmentAttribute = departmentAttribute == null ? "" : departmentAttribute.trim();
    }

    /** @return disabled defaults */
    public static Ldap disabled() {
      return new Ldap(false, "", "", "(uid={0})", "", "", "", "mail", "cn", "", true, false);
    }
  }
}
