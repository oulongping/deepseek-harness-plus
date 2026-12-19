package com.dsh.auth.config;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * External identity federation settings for OIDC/OAUTH and LDAP/AD sign-in.
 *
 * @param oidc OIDC identity provider settings
 * @param ldap LDAP or Active Directory settings
 * @param saml SAML 2.0 identity provider settings
 */
@ConfigurationProperties(prefix = "auth.federation")
public record FederationProperties(Oidc oidc, Ldap ldap, Saml saml) {

  /** Applies empty defaults so disabled federation sections bind without values. */
  public FederationProperties {
    oidc = oidc == null ? Oidc.disabled() : oidc;
    ldap = ldap == null ? Ldap.disabled() : ldap;
    saml = saml == null ? Saml.disabled() : saml;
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

  /**
   * SAML 2.0 identity provider settings.
   *
   * @param enabled whether SAML sign-in is offered
   * @param idpEntityId expected IdP entity id; empty accepts any issuer signed by the certificate
   * @param ssoUrl IdP HTTP-Redirect SSO endpoint
   * @param certificate IdP signing certificate in PEM or Base64 DER form
   * @param metadataUrl optional IdP metadata URL used to fill missing entity id, SSO URL, and certificate
   * @param displayName sign-in button label
   * @param provisionUsers whether first sign-in creates a local account
   * @param emailAttribute assertion attribute carrying the email address
   * @param displayNameAttribute assertion attribute carrying the display name
   * @param departmentAttribute assertion attribute carrying the department
   */
  public record Saml(
      boolean enabled,
      String idpEntityId,
      String ssoUrl,
      String certificate,
      String metadataUrl,
      String displayName,
      boolean provisionUsers,
      String emailAttribute,
      String displayNameAttribute,
      String departmentAttribute) {

    /** Normalizes optional values and default attribute names. */
    public Saml {
      idpEntityId = idpEntityId == null ? "" : idpEntityId.trim();
      ssoUrl = ssoUrl == null ? "" : ssoUrl.trim();
      certificate = certificate == null ? "" : certificate.trim();
      metadataUrl = metadataUrl == null ? "" : metadataUrl.trim();
      displayName = displayName == null || displayName.isBlank() ? "SAML 单点登录" : displayName.trim();
      emailAttribute = emailAttribute == null || emailAttribute.isBlank() ? "email" : emailAttribute.trim();
      displayNameAttribute =
          displayNameAttribute == null || displayNameAttribute.isBlank() ? "displayName" : displayNameAttribute.trim();
      departmentAttribute = departmentAttribute == null ? "" : departmentAttribute.trim();
    }

    /** @return disabled defaults */
    public static Saml disabled() {
      return new Saml(false, "", "", "", "", "SAML 单点登录", true, "email", "displayName", "");
    }
  }
}
