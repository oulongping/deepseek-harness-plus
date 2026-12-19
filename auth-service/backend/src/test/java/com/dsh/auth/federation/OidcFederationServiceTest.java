package com.dsh.auth.federation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.dsh.auth.config.AuthProperties;
import com.dsh.auth.config.FederationProperties;
import com.dsh.auth.config.FederationProperties.Ldap;
import com.dsh.auth.config.FederationProperties.Oidc;
import com.dsh.auth.config.FederationProperties.Saml;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.jupiter.api.Test;

class OidcFederationServiceTest {

  @Test
  void buildsPkceAuthorizationRequestFromDiscovery() throws Exception {
    HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.createContext("/.well-known/openid-configuration", exchange -> {
      String base = "http://127.0.0.1:" + server.getAddress().getPort();
      byte[] body = ("{\"issuer\":\"" + base + "\",\"authorization_endpoint\":\"" + base
          + "/authorize\",\"token_endpoint\":\"" + base + "/token\",\"jwks_uri\":\"" + base
          + "/jwks\"}").getBytes(StandardCharsets.UTF_8);
      exchange.sendResponseHeaders(200, body.length);
      exchange.getResponseBody().write(body);
      exchange.close();
    });
    server.start();
    try {
      String issuer = "http://127.0.0.1:" + server.getAddress().getPort();
      AuthProperties auth = mock(AuthProperties.class);
      when(auth.issuer()).thenReturn(issuer);
      FederationProperties properties = new FederationProperties(
          new Oidc(true, issuer, "dsh-web", "secret", List.of("openid", "profile", "email"), "企业登录", true),
          Ldap.disabled(), Saml.disabled());
      OidcFederationService service = new OidcFederationService(properties, auth, new ObjectMapper());
      assertThat(service.enabled()).isTrue();
      OidcFederationService.AuthorizationRequest request = service.authorizationRequest();
      URI uri = URI.create(request.url());
      assertThat(uri.getPath()).isEqualTo("/authorize");
      String query = uri.getRawQuery();
      assertThat(query).contains("client_id=dsh-web");
      assertThat(query).contains("code_challenge_method=S256");
      assertThat(query).contains(
          "redirect_uri=" + java.net.URLEncoder.encode(issuer + "/login/oidc/callback", StandardCharsets.UTF_8));
      assertThat(query).contains("state=" + request.state());
      assertThat(query).contains("nonce=" + request.nonce());
    } finally {
      server.stop(0);
    }
  }
}
