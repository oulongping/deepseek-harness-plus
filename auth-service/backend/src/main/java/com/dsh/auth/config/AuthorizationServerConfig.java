package com.dsh.auth.config;

import com.dsh.auth.security.HashedRefreshTokenAuthorizationService;
import com.dsh.auth.security.RefreshTokenHasher;
import com.dsh.auth.security.RefreshTokenHistoryRepository;
import com.dsh.auth.security.RotatingRefreshTokenGenerator;
import com.dsh.auth.signing.AuthSigningKey;
import com.dsh.auth.signing.AuthSigningKeyRepository;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.source.JWKSource;
import com.nimbusds.jose.proc.SecurityContext;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.interfaces.RSAPrivateKey;
import java.security.interfaces.RSAPublicKey;
import java.text.ParseException;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.DependsOn;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.security.oauth2.server.authorization.JdbcOAuth2AuthorizationConsentService;
import org.springframework.security.oauth2.server.authorization.JdbcOAuth2AuthorizationService;
import org.springframework.security.oauth2.server.authorization.OAuth2AuthorizationConsentService;
import org.springframework.security.oauth2.server.authorization.OAuth2AuthorizationService;
import org.springframework.security.oauth2.server.authorization.client.JdbcRegisteredClientRepository;
import org.springframework.security.oauth2.server.authorization.client.RegisteredClientRepository;
import org.springframework.security.oauth2.server.authorization.config.annotation.web.configuration.OAuth2AuthorizationServerConfiguration;
import org.springframework.security.oauth2.server.authorization.settings.AuthorizationServerSettings;
import org.springframework.security.oauth2.server.authorization.token.DelegatingOAuth2TokenGenerator;
import org.springframework.security.oauth2.server.authorization.token.JwtEncodingContext;
import org.springframework.security.oauth2.server.authorization.token.JwtGenerator;
import org.springframework.security.oauth2.server.authorization.token.OAuth2AccessTokenGenerator;
import org.springframework.security.oauth2.server.authorization.token.OAuth2TokenCustomizer;
import org.springframework.security.oauth2.server.authorization.token.OAuth2TokenGenerator;

/** Wires the OpenID Connect authorization-server persistence and signing keys. */
@Configuration
public class AuthorizationServerConfig {

  /**
   * Persists registered OAuth clients in PostgreSQL.
   *
   * @param jdbcTemplate configured JDBC access
   * @return the JDBC-backed client repository
   */
  @Bean
  public RegisteredClientRepository registeredClientRepository(JdbcTemplate jdbcTemplate) {
    return new JdbcRegisteredClientRepository(jdbcTemplate);
  }

  /**
   * Persists authorization codes, tokens, and refresh-token rotation state, storing only hashes of
   * refresh tokens.
   *
   * @param jdbcTemplate configured JDBC access
   * @param clients registered client lookup used when reading authorizations
   * @param hasher refresh-token digest helper
   * @param history rotated-token digest persistence
   * @return the hashing JDBC-backed authorization service
   */
  @Bean
  public OAuth2AuthorizationService authorizationService(
      JdbcTemplate jdbcTemplate,
      RegisteredClientRepository clients,
      RefreshTokenHasher hasher,
      RefreshTokenHistoryRepository history) {
    return new HashedRefreshTokenAuthorizationService(
        new JdbcOAuth2AuthorizationService(jdbcTemplate, clients),
        hasher,
        history,
        clients,
        jdbcTemplate);
  }

  /**
   * Persists per-client consent decisions.
   *
   * @param jdbcTemplate configured JDBC access
   * @param clients registered client lookup
   * @return the JDBC-backed consent service
   */
  @Bean
  public OAuth2AuthorizationConsentService authorizationConsentService(
      JdbcTemplate jdbcTemplate, RegisteredClientRepository clients) {
    return new JdbcOAuth2AuthorizationConsentService(jdbcTemplate, clients);
  }

  /**
   * Publishes the configured issuer identifier in discovery metadata and tokens.
   *
   * @param properties deployment settings
   * @return authorization-server settings
   */
  @Bean
  public AuthorizationServerSettings authorizationServerSettings(AuthProperties properties) {
    return AuthorizationServerSettings.builder().issuer(properties.issuer()).build();
  }

  /**
   * Loads the token-signing key from the database, or creates and stores one.
   *
   * <p>The first startup imports an optional file-based key so existing sessions survive the
   * migration to database storage. Later startups reuse the stored key, so a restart keeps
   * issued tokens verifiable.
   *
   * @param signingKeys persisted key lookup
   * @param properties deployment settings
   * @return JWK source backed by one RSA key
   */
  @Bean
  @DependsOn("flywayInitializer")
  public JWKSource<SecurityContext> jwkSource(
      AuthSigningKeyRepository signingKeys, AuthProperties properties) {
    RSAKey rsaKey = signingKey(signingKeys, properties.signingKeyFile());
    JWKSet jwkSet = new JWKSet(rsaKey);
    return (jwkSelector, securityContext) -> jwkSelector.select(jwkSet);
  }

  /**
   * Read the persisted signing key, import the configured file, or create a new one.
   *
   * @param signingKeys persisted key lookup
   * @param importFile optional file-based key to import when the database has none
   * @return the RSA signing key
   */
  static RSAKey signingKey(AuthSigningKeyRepository signingKeys, String importFile) {
    Optional<AuthSigningKey> stored = signingKeys.findFirstByOrderByCreatedAtDesc();
    if (stored.isPresent()) return parseStoredKey(stored.get().getJwk());
    RSAKey key = importKey(importFile).orElseGet(AuthorizationServerConfig::generateRsaKey);
    try {
      signingKeys.save(new AuthSigningKey(key.getKeyID(), key.toJSONString(), Instant.now()));
      return key;
    } catch (DataIntegrityViolationException raced) {
      return signingKeys
          .findFirstByOrderByCreatedAtDesc()
          .map(row -> parseStoredKey(row.getJwk()))
          .orElseThrow(() -> new IllegalStateException("签名密钥并发写入后未能读取", raced));
    }
  }

  private static RSAKey parseStoredKey(String jwk) {
    try {
      return RSAKey.parse(jwk);
    } catch (ParseException failure) {
      throw new IllegalStateException("数据库中的 RSA 签名密钥无法解析", failure);
    }
  }

  private static Optional<RSAKey> importKey(String fileName) {
    if (fileName == null || fileName.isBlank()) return Optional.empty();
    Path path = Path.of(fileName);
    if (!Files.exists(path)) return Optional.empty();
    try {
      return Optional.of(RSAKey.parse(Files.readString(path, StandardCharsets.UTF_8)));
    } catch (IOException | ParseException failure) {
      throw new IllegalStateException("无法读取 RSA 签名密钥导入文件: " + path, failure);
    }
  }

  private static RSAKey generateRsaKey() {
    try {
      KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
      generator.initialize(2048);
      KeyPair keyPair = generator.generateKeyPair();
      return new RSAKey.Builder((RSAPublicKey) keyPair.getPublic())
          .privateKey((RSAPrivateKey) keyPair.getPrivate())
          .keyID(UUID.randomUUID().toString())
          .build();
    } catch (Exception exception) {
      throw new IllegalStateException("无法生成 RSA 签名密钥", exception);
    }
  }

  /**
   * Verifies bearer tokens on the admin API and at the UserInfo endpoint.
   *
   * @param jwkSource signing keys of this issuer
   * @return JWT decoder
   */
  @Bean
  public JwtDecoder jwtDecoder(JWKSource<SecurityContext> jwkSource) {
    return OAuth2AuthorizationServerConfiguration.jwtDecoder(jwkSource);
  }

  /**
   * Signs access and ID tokens.
   *
   * @param jwkSource signing keys of this issuer
   * @return JWT encoder
   */
  @Bean
  public JwtEncoder jwtEncoder(JWKSource<SecurityContext> jwkSource) {
    return new NimbusJwtEncoder(jwkSource);
  }

  /**
   * Builds the default token generators while replacing refresh-token issuance so public PKCE
   * clients receive rotating refresh tokens.
   *
   * @param jwtEncoder JWT signer for access and ID tokens
   * @param jwtCustomizer claim customizer adding DSH instance and role claims
   * @return composite token generator
   */
  @Bean
  public OAuth2TokenGenerator<?> tokenGenerator(
      JwtEncoder jwtEncoder, OAuth2TokenCustomizer<JwtEncodingContext> jwtCustomizer) {
    JwtGenerator jwtGenerator = new JwtGenerator(jwtEncoder);
    jwtGenerator.setJwtCustomizer(jwtCustomizer);
    return new DelegatingOAuth2TokenGenerator(
        jwtGenerator, new OAuth2AccessTokenGenerator(), new RotatingRefreshTokenGenerator());
  }
}
