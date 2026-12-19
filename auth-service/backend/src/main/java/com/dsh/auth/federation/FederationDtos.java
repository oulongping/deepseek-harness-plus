package com.dsh.auth.federation;

import java.util.List;

/** Administration-console payloads for identity federation settings. */
public final class FederationDtos {

  private FederationDtos() {}

  /** Current federation settings with secrets masked. */
  public record FederationView(OidcView oidc, LdapView ldap, SamlView saml) {}

  /** OIDC settings shown to administrators. */
  public record OidcView(
      boolean enabled,
      String issuer,
      String clientId,
      boolean clientSecretConfigured,
      List<String> scopes,
      String displayName,
      boolean provisionUsers) {}

  /** LDAP settings shown to administrators. */
  public record LdapView(
      boolean enabled,
      String url,
      String baseDn,
      String userFilter,
      String userDnPattern,
      String bindDn,
      boolean bindPasswordConfigured,
      String emailAttribute,
      String displayNameAttribute,
      String departmentAttribute,
      boolean provisionUsers,
      boolean useStartTls) {}

  /** SAML settings shown to administrators. */
  public record SamlView(
      boolean enabled,
      String idpEntityId,
      String ssoUrl,
      String certificate,
      String metadataUrl,
      String displayName,
      boolean provisionUsers,
      String emailAttribute,
      String displayNameAttribute,
      String departmentAttribute) {}

  /** Connection test request. */
  public record TestRequest(String provider) {}

  /** Connection test outcome. */
  public record TestResult(boolean ok, String message) {}

  /** Update payload; null fields keep their stored values and blank secrets keep the stored secret. */
  public record UpdateRequest(OidcUpdate oidc, LdapUpdate ldap, SamlUpdate saml) {}

  /** OIDC update fields. */
  public record OidcUpdate(
      Boolean enabled,
      String issuer,
      String clientId,
      String clientSecret,
      List<String> scopes,
      String displayName,
      Boolean provisionUsers) {}

  /** LDAP update fields. */
  public record LdapUpdate(
      Boolean enabled,
      String url,
      String baseDn,
      String userFilter,
      String userDnPattern,
      String bindDn,
      String bindPassword,
      String emailAttribute,
      String displayNameAttribute,
      String departmentAttribute,
      Boolean provisionUsers,
      Boolean useStartTls) {}

  /** SAML update fields. */
  public record SamlUpdate(
      Boolean enabled,
      String idpEntityId,
      String ssoUrl,
      String certificate,
      String metadataUrl,
      String displayName,
      Boolean provisionUsers,
      String emailAttribute,
      String displayNameAttribute,
      String departmentAttribute) {}
}
