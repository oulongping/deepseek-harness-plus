package com.dsh.auth.federation;

import com.dsh.auth.config.AuthProperties;
import com.dsh.auth.config.FederationProperties;
import com.dsh.auth.config.FederationProperties.Oidc;
import com.dsh.auth.web.ApiException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.source.ImmutableJWKSet;
import com.nimbusds.jose.proc.JWSVerificationKeySelector;
import com.nimbusds.jose.proc.SecurityContext;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.nimbusds.jwt.proc.DefaultJWTProcessor;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.Supplier;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/** Authorization-code + PKCE login against an external OIDC provider. */
@Service
public class OidcFederationService {

  private final Supplier<FederationProperties> properties;
  private final AuthProperties authProperties;
  private final ObjectMapper objectMapper;
  private final SecureRandom random = new SecureRandom();
  private final HttpClient httpClient =
      HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
  private volatile Discovery cachedDiscovery;

  /**
   * Creates the service backed by database federation settings.
   *
   * @param settings federation settings provider
   * @param authProperties deployment issuer and redirect base
   * @param objectMapper JSON mapper
   */
  @Autowired
  public OidcFederationService(
      FederationSettingsService settings, AuthProperties authProperties, ObjectMapper objectMapper) {
    this(() -> settings.current(), authProperties, objectMapper);
  }

  /**
   * Creates the service with fixed settings.
   *
   * @param properties federation settings
   * @param authProperties deployment issuer and redirect base
   * @param objectMapper JSON mapper
   */
  public OidcFederationService(
      FederationProperties properties, AuthProperties authProperties, ObjectMapper objectMapper) {
    this(() -> properties, authProperties, objectMapper);
  }

  private OidcFederationService(
      Supplier<FederationProperties> properties, AuthProperties authProperties, ObjectMapper objectMapper) {
    this.properties = properties;
    this.authProperties = authProperties;
    this.objectMapper = objectMapper;
  }

  /** @return whether external OIDC sign-in is enabled and configured */
  public boolean enabled() {
    Oidc oidc = properties.get().oidc();
    return oidc.enabled() && !oidc.issuer().isBlank() && !oidc.clientId().isBlank();
  }

  /** @return display label of the configured provider */
  public String displayName() {
    return properties.get().oidc().displayName();
  }

  /**
   * Builds an authorization-code PKCE request and returns the values to bind to the session.
   *
   * @return authorization URL and the state, nonce, and verifier bound to it
   */
  public AuthorizationRequest authorizationRequest() {
    Oidc oidc = properties.get().oidc();
    Discovery discovery = discovery(oidc.issuer());
    String state = randomToken();
    String nonce = randomToken();
    String verifier = randomToken();
    String challenge = base64Url(sha256(verifier));
    Map<String, String> params = new LinkedHashMap<>();
    params.put("response_type", "code");
    params.put("client_id", oidc.clientId());
    params.put("redirect_uri", redirectUri());
    params.put("scope", String.join(" ", oidc.scopes()));
    params.put("state", state);
    params.put("nonce", nonce);
    params.put("code_challenge", challenge);
    params.put("code_challenge_method", "S256");
    String query = form(params);
    String separator = discovery.authorizationEndpoint().contains("?") ? "&" : "?";
    return new AuthorizationRequest(
        discovery.authorizationEndpoint() + separator + query, state, nonce, verifier, redirectUri());
  }

  /**
   * Exchanges the authorization code and validates the provider's ID token claims.
   *
   * @param code authorization code
   * @param codeVerifier PKCE verifier bound to the request
   * @param expectedNonce nonce bound to the request
   * @param redirectUri exact redirect URI used in the authorization request
   * @return mapped user identity
   */
  public OidcIdentity exchange(
      String code, String codeVerifier, String expectedNonce, String redirectUri) {
    Oidc oidc = properties.get().oidc();
    Discovery discovery = discovery(oidc.issuer());
    Map<String, String> form = new LinkedHashMap<>();
    form.put("grant_type", "authorization_code");
    form.put("code", code);
    form.put("redirect_uri", redirectUri);
    form.put("client_id", oidc.clientId());
    if (!oidc.clientSecret().isBlank()) {
      form.put("client_secret", oidc.clientSecret());
    }
    form.put("code_verifier", codeVerifier);
    JsonNode token = postForm(discovery.tokenEndpoint(), form);
    String idToken = token.path("id_token").asText("");
    if (idToken.isBlank()) {
      throw new ApiException(HttpStatus.UNAUTHORIZED, "FEDERATION_LOGIN_FAILED", "OIDC 未返回 id_token");
    }
    JWTClaimsSet claims = verifyIdToken(idToken, discovery, oidc, expectedNonce);
    String subject = claims.getSubject();
    if (subject == null || subject.isBlank()) {
      throw new ApiException(HttpStatus.UNAUTHORIZED, "FEDERATION_LOGIN_FAILED", "OIDC 身份缺少 subject");
    }
    String email = claimString(claims, "email");
    String preferred = claimString(claims, "preferred_username");
    String username = normalizeUsername(preferred.isBlank() ? email : preferred);
    if (username.isBlank()) {
      username = normalizeUsername(subject);
    }
    String displayName = claimString(claims, "name");
    if (displayName.isBlank()) {
      displayName = username;
    }
    return new OidcIdentity(subject, username, displayName, email);
  }

  private JWTClaimsSet verifyIdToken(
      String idToken, Discovery discovery, Oidc oidc, String expectedNonce) {
    try {
      SignedJWT jwt = SignedJWT.parse(idToken);
      // Reject unsigned or MAC tokens before verifying with the provider's asymmetric JWKS.
      if (jwt.getHeader().getAlgorithm() == null
          || !jwt.getHeader().getAlgorithm().getName().startsWith("RS")
              && !jwt.getHeader().getAlgorithm().getName().startsWith("ES")
              && !jwt.getHeader().getAlgorithm().getName().equals("EdDSA")) {
        throw new ApiException(HttpStatus.UNAUTHORIZED, "FEDERATION_LOGIN_FAILED", "OIDC 签名算法不受支持");
      }
      String jwks = getText(discovery.jwksUri());
      JWKSet keySet = JWKSet.parse(jwks);
      DefaultJWTProcessor<SecurityContext> processor = new DefaultJWTProcessor<>();
      processor.setJWSKeySelector(
          new JWSVerificationKeySelector<>(
              JWSAlgorithm.parse(jwt.getHeader().getAlgorithm().getName()),
              new ImmutableJWKSet<>(keySet)));
      JWTClaimsSet claims = processor.process(jwt, null);
      String issuer = claims.getIssuer();
      if (issuer == null || !trimSlash(issuer).equals(trimSlash(discovery.issuer()))) {
        throw new ApiException(HttpStatus.UNAUTHORIZED, "FEDERATION_LOGIN_FAILED", "OIDC issuer 不匹配");
      }
      List<String> audience = claims.getAudience();
      if (audience == null || !audience.contains(oidc.clientId())) {
        throw new ApiException(HttpStatus.UNAUTHORIZED, "FEDERATION_LOGIN_FAILED", "OIDC audience 不匹配");
      }
      Instant now = Instant.now();
      if (claims.getExpirationTime() == null || claims.getExpirationTime().toInstant().isBefore(now.minusSeconds(60))) {
        throw new ApiException(HttpStatus.UNAUTHORIZED, "FEDERATION_LOGIN_FAILED", "OIDC 令牌已过期");
      }
      String nonce = claimString(claims, "nonce");
      if (!expectedNonce.equals(nonce)) {
        throw new ApiException(HttpStatus.UNAUTHORIZED, "FEDERATION_LOGIN_FAILED", "OIDC nonce 不匹配");
      }
      return claims;
    } catch (ApiException failure) {
      throw failure;
    } catch (Exception failure) {
      throw new ApiException(HttpStatus.UNAUTHORIZED, "FEDERATION_LOGIN_FAILED", "OIDC 令牌校验失败");
    }
  }

  private Discovery discovery(String issuer) {
    Discovery current = cachedDiscovery;
    if (current != null && current.issuer().equals(trimSlash(issuer))
        && current.fetchedAt().plusSeconds(300).isAfter(Instant.now())) {
      return current;
    }
    String url = trimSlash(issuer) + "/.well-known/openid-configuration";
    JsonNode root = getJson(url);
    Discovery loaded = new Discovery(
        trimSlash(issuer),
        root.path("authorization_endpoint").asText(""),
        root.path("token_endpoint").asText(""),
        root.path("jwks_uri").asText(""),
        Instant.now());
    if (loaded.authorizationEndpoint().isBlank() || loaded.tokenEndpoint().isBlank() || loaded.jwksUri().isBlank()) {
      throw new ApiException(HttpStatus.BAD_GATEWAY, "FEDERATION_DISCOVERY_FAILED", "OIDC 发现文档不完整");
    }
    cachedDiscovery = loaded;
    return loaded;
  }

  private JsonNode postForm(String url, Map<String, String> values) {
    try {
      HttpRequest request = HttpRequest.newBuilder(URI.create(url))
          .timeout(Duration.ofSeconds(10))
          .header("accept", "application/json")
          .header("content-type", "application/x-www-form-urlencoded")
          .POST(HttpRequest.BodyPublishers.ofString(form(values), StandardCharsets.UTF_8))
          .build();
      HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
      if (response.statusCode() < 200 || response.statusCode() >= 300) {
        throw new ApiException(HttpStatus.UNAUTHORIZED, "FEDERATION_LOGIN_FAILED", "OIDC 授权码交换失败");
      }
      return objectMapper.readTree(response.body());
    } catch (ApiException failure) {
      throw failure;
    } catch (InterruptedException interrupted) {
      Thread.currentThread().interrupt();
      throw new ApiException(HttpStatus.BAD_GATEWAY, "FEDERATION_LOGIN_FAILED", "OIDC 请求被中断");
    } catch (IOException | IllegalArgumentException failure) {
      throw new ApiException(HttpStatus.BAD_GATEWAY, "FEDERATION_LOGIN_FAILED", "OIDC 服务不可达");
    }
  }

  private JsonNode getJson(String url) {
    try {
      HttpRequest request = HttpRequest.newBuilder(URI.create(url))
          .timeout(Duration.ofSeconds(5))
          .header("accept", "application/json")
          .GET()
          .build();
      HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
      if (response.statusCode() < 200 || response.statusCode() >= 300) {
        throw new ApiException(HttpStatus.BAD_GATEWAY, "FEDERATION_DISCOVERY_FAILED", "OIDC 发现文档不可用");
      }
      return objectMapper.readTree(response.body());
    } catch (ApiException failure) {
      throw failure;
    } catch (InterruptedException interrupted) {
      Thread.currentThread().interrupt();
      throw new ApiException(HttpStatus.BAD_GATEWAY, "FEDERATION_LOGIN_FAILED", "OIDC 请求被中断");
    } catch (IOException | IllegalArgumentException failure) {
      throw new ApiException(HttpStatus.BAD_GATEWAY, "FEDERATION_LOGIN_FAILED", "OIDC 服务不可达");
    }
  }

  private String getText(String url) {
    try {
      HttpRequest request = HttpRequest.newBuilder(URI.create(url))
          .timeout(Duration.ofSeconds(5))
          .header("accept", "application/json")
          .GET()
          .build();
      HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
      if (response.statusCode() < 200 || response.statusCode() >= 300) {
        throw new ApiException(HttpStatus.BAD_GATEWAY, "FEDERATION_LOGIN_FAILED", "OIDC JWKS 不可用");
      }
      return response.body();
    } catch (ApiException failure) {
      throw failure;
    } catch (InterruptedException interrupted) {
      Thread.currentThread().interrupt();
      throw new ApiException(HttpStatus.BAD_GATEWAY, "FEDERATION_LOGIN_FAILED", "OIDC 请求被中断");
    } catch (IOException | IllegalArgumentException failure) {
      throw new ApiException(HttpStatus.BAD_GATEWAY, "FEDERATION_LOGIN_FAILED", "OIDC 服务不可达");
    }
  }

  private String redirectUri() {
    return trimSlash(authProperties.issuer()) + "/login/oidc/callback";
  }

  private static String claimString(JWTClaimsSet claims, String name) {
    Object value = claims.getClaim(name);
    return value == null ? "" : value.toString().trim();
  }

  private static String normalizeUsername(String raw) {
    String lower = raw == null ? "" : raw.trim().toLowerCase(Locale.ROOT);
    String sanitized = lower.replaceAll("[^a-z0-9._@-]", "_");
    return sanitized.length() > 100 ? sanitized.substring(0, 100) : sanitized;
  }

  private static String trimSlash(String value) {
    return value == null ? "" : value.replaceAll("/+$", "");
  }

  private String randomToken() {
    byte[] bytes = new byte[32];
    random.nextBytes(bytes);
    return base64Url(bytes);
  }

  private static String base64Url(byte[] value) {
    return Base64.getUrlEncoder().withoutPadding().encodeToString(value);
  }

  private static byte[] sha256(String value) {
    try {
      return MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
    } catch (NoSuchAlgorithmException failure) {
      throw new IllegalStateException("SHA-256 is unavailable", failure);
    }
  }

  private static String form(Map<String, String> values) {
    return values.entrySet().stream().map(entry ->
        URLEncoder.encode(entry.getKey(), StandardCharsets.UTF_8)
            + "=" + URLEncoder.encode(entry.getValue(), StandardCharsets.UTF_8))
        .collect(Collectors.joining("&"));
  }

  /**
   * Authorization request material bound to one login session.
   *
   * @param url provider authorization URL
   * @param state OAuth state value
   * @param nonce OIDC nonce value
   * @param codeVerifier PKCE verifier
   * @param redirectUri exact redirect URI used in the request
   */
  public record AuthorizationRequest(
      String url, String state, String nonce, String codeVerifier, String redirectUri) {}

  private record Discovery(
      String issuer,
      String authorizationEndpoint,
      String tokenEndpoint,
      String jwksUri,
      Instant fetchedAt) {}
}
