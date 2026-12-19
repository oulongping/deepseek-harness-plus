package com.dsh.auth.security;

import java.util.Map;
import org.springframework.security.authentication.AuthenticationProvider;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.oauth2.core.AuthorizationGrantType;
import org.springframework.security.oauth2.core.ClientAuthenticationMethod;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.server.authorization.authentication.OAuth2ClientAuthenticationToken;
import org.springframework.security.oauth2.server.authorization.client.RegisteredClient;
import org.springframework.security.oauth2.server.authorization.client.RegisteredClientRepository;

/** Authenticates public clients identified by {@code client_id} on the refresh-token grant. */
public class PublicRefreshClientAuthenticationProvider implements AuthenticationProvider {

  private final RegisteredClientRepository clients;

  /**
   * Creates the provider.
   *
   * @param clients registered client lookup
   */
  public PublicRefreshClientAuthenticationProvider(RegisteredClientRepository clients) {
    this.clients = clients;
  }

  @Override
  public Authentication authenticate(Authentication authentication) throws AuthenticationException {
    if (!(authentication instanceof OAuth2ClientAuthenticationToken clientAuthentication)) {
      return null;
    }
    if (!ClientAuthenticationMethod.NONE.equals(clientAuthentication.getClientAuthenticationMethod())) {
      return null;
    }
    Map<String, Object> additional = clientAuthentication.getAdditionalParameters();
    boolean refreshGrant =
        Boolean.TRUE.equals(
            additional.get(PublicRefreshClientAuthenticationConverter.PUBLIC_REFRESH_MARKER));
    boolean revokeGrant =
        Boolean.TRUE.equals(
            additional.get(
                PublicRefreshClientAuthenticationConverter.PUBLIC_REFRESH_REVOKE_MARKER));
    if (!refreshGrant && !revokeGrant) {
      return null;
    }
    String clientId = clientAuthentication.getPrincipal().toString();
    RegisteredClient registeredClient = clients.findByClientId(clientId);
    if (registeredClient == null
        || !registeredClient
            .getClientAuthenticationMethods()
            .contains(ClientAuthenticationMethod.NONE)
        || (refreshGrant
            && !registeredClient
                .getAuthorizationGrantTypes()
                .contains(AuthorizationGrantType.REFRESH_TOKEN))
        || (revokeGrant
            && !registeredClient
                .getAuthorizationGrantTypes()
                .contains(AuthorizationGrantType.AUTHORIZATION_CODE))) {
      throw new OAuth2AuthenticationException(
          new OAuth2Error(
              "invalid_client", "Public client is not allowed to use this endpoint", null));
    }
    return new OAuth2ClientAuthenticationToken(
        registeredClient, ClientAuthenticationMethod.NONE, null);
  }

  @Override
  public boolean supports(Class<?> authentication) {
    return OAuth2ClientAuthenticationToken.class.isAssignableFrom(authentication);
  }
}
