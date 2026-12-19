package com.dsh.auth.security;

import jakarta.servlet.http.HttpServletRequest;
import java.util.HashMap;
import java.util.Map;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.core.ClientAuthenticationMethod;
import org.springframework.security.oauth2.core.endpoint.OAuth2ParameterNames;
import org.springframework.security.oauth2.server.authorization.authentication.OAuth2ClientAuthenticationToken;
import org.springframework.security.web.authentication.AuthenticationConverter;
import org.springframework.util.StringUtils;

/**
 * Authenticates a public client that presents {@code client_id} on the refresh-token grant.
 * Spring Authorization Server's built-in public-client converter only covers the authorization
 * code exchange, so public PKCE clients need this converter to rotate refresh tokens.
 */
public class PublicRefreshClientAuthenticationConverter implements AuthenticationConverter {

  /** Marker parameter distinguishing public refresh requests from authorization-code PKCE. */
  static final String PUBLIC_REFRESH_MARKER = "dsh_public_refresh_grant";

  /** Marker parameter distinguishing public revocation requests from authorization-code PKCE. */
  static final String PUBLIC_REFRESH_REVOKE_MARKER = "dsh_public_refresh_revoke";

  @Override
  public Authentication convert(HttpServletRequest request) {
    if (!"POST".equals(request.getMethod())
        || StringUtils.hasText(request.getHeader("Authorization"))
        || StringUtils.hasText(request.getParameter(OAuth2ParameterNames.CLIENT_SECRET))) {
      return null;
    }
    boolean refreshGrant =
        "refresh_token".equals(request.getParameter(OAuth2ParameterNames.GRANT_TYPE));
    boolean revocationRequest =
        request.getRequestURI().endsWith("/oauth2/revoke")
            && StringUtils.hasText(request.getParameter("token"));
    if (!refreshGrant && !revocationRequest) {
      return null;
    }
    String[] clientIds = request.getParameterValues(OAuth2ParameterNames.CLIENT_ID);
    if (clientIds == null || clientIds.length != 1 || !StringUtils.hasText(clientIds[0])) {
      return null;
    }
    Map<String, Object> additionalParameters = new HashMap<>();
    request
        .getParameterMap()
        .forEach(
            (name, values) ->
                additionalParameters.put(name, values.length == 1 ? values[0] : values));
    additionalParameters.put(
        refreshGrant ? PUBLIC_REFRESH_MARKER : PUBLIC_REFRESH_REVOKE_MARKER, true);
    return new OAuth2ClientAuthenticationToken(
        clientIds[0], ClientAuthenticationMethod.NONE, null, additionalParameters);
  }
}
