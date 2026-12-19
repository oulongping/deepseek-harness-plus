package com.dsh.auth.security;

import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.oauth2.core.OAuth2RefreshToken;
import org.springframework.security.oauth2.server.authorization.OAuth2Authorization;
import org.springframework.security.oauth2.server.authorization.OAuth2AuthorizationService;
import org.springframework.security.oauth2.server.authorization.OAuth2TokenType;
import org.springframework.security.oauth2.server.authorization.client.RegisteredClient;
import org.springframework.security.oauth2.server.authorization.client.RegisteredClientRepository;

/**
 * Stores only HMAC-SHA-256 digests of refresh tokens in {@code oauth2_authorization}. Incoming
 * refresh requests hash the presented token before lookup; rotation records the retired digest so a
 * replayed old token revokes the whole authorization. Legacy plaintext rows are migrated lazily on
 * first lookup.
 */
public class HashedRefreshTokenAuthorizationService implements OAuth2AuthorizationService {

  private static final Logger LOG =
      LoggerFactory.getLogger(HashedRefreshTokenAuthorizationService.class);

  private final OAuth2AuthorizationService delegate;
  private final RefreshTokenHasher hasher;
  private final RefreshTokenHistoryRepository history;
  private final RegisteredClientRepository clients;
  private final JdbcTemplate jdbcTemplate;

  /**
   * Creates the hashing authorization service.
   *
   * @param delegate JDBC authorization persistence
   * @param hasher refresh-token digest helper
   * @param history retired-token digest persistence
   * @param clients registered client lookup for history metadata
   * @param jdbcTemplate reads the previous stored refresh-token digest before rotation
   */
  public HashedRefreshTokenAuthorizationService(
      OAuth2AuthorizationService delegate,
      RefreshTokenHasher hasher,
      RefreshTokenHistoryRepository history,
      RegisteredClientRepository clients,
      JdbcTemplate jdbcTemplate) {
    this.delegate = delegate;
    this.hasher = hasher;
    this.history = history;
    this.clients = clients;
    this.jdbcTemplate = jdbcTemplate;
  }

  @Override
  public void save(OAuth2Authorization authorization) {
    OAuth2Authorization transformed = hashRefreshToken(authorization);
    OAuth2Authorization.Token<OAuth2RefreshToken> original = authorization.getRefreshToken();
    OAuth2Authorization.Token<OAuth2RefreshToken> stored = transformed.getRefreshToken();
    if (original != null && stored != null
        && !hasher.isHashed(original.getToken().getTokenValue())) {
      recordRotation(authorization, stored.getToken().getTokenValue());
    }
    delegate.save(transformed);
  }

  @Override
  public void remove(OAuth2Authorization authorization) {
    delegate.remove(authorization);
    history.deleteByAuthorizationId(authorization.getId());
  }

  @Override
  public OAuth2Authorization findById(String id) {
    return delegate.findById(id);
  }

  @Override
  public OAuth2Authorization findByToken(String token, OAuth2TokenType tokenType) {
    if (token == null) {
      return delegate.findByToken(null, tokenType);
    }
    if (OAuth2TokenType.REFRESH_TOKEN.equals(tokenType)) {
      return findByRefreshToken(token);
    }
    if (tokenType != null) {
      return delegate.findByToken(token, tokenType);
    }
    OAuth2Authorization direct = delegate.findByToken(token, null);
    if (direct != null) {
      return direct;
    }
    return findByRefreshToken(token);
  }

  private OAuth2Authorization findByRefreshToken(String rawToken) {
    String storedHash = hasher.hash(rawToken);
    OAuth2Authorization current = delegate.findByToken(storedHash, OAuth2TokenType.REFRESH_TOKEN);
    if (current != null) {
      return withPresentedRefreshToken(current, rawToken);
    }
    OAuth2Authorization legacy = delegate.findByToken(rawToken, OAuth2TokenType.REFRESH_TOKEN);
    if (legacy != null) {
      OAuth2Authorization migrated = hashRefreshToken(legacy);
      OAuth2Authorization.Token<OAuth2RefreshToken> stored = migrated.getRefreshToken();
      if (stored != null) {
        recordRotation(legacy, stored.getToken().getTokenValue());
      }
      delegate.save(migrated);
      return withPresentedRefreshToken(migrated, rawToken);
    }
    history
        .findById(storedHash)
        .ifPresent(
            retired -> {
              LOG.warn(
                  "Refresh token reuse detected for authorization {}; revoking",
                  retired.getAuthorizationId());
              revokeByReuse(retired.getAuthorizationId());
            });
    return null;
  }

  private OAuth2Authorization hashRefreshToken(OAuth2Authorization authorization) {
    OAuth2Authorization.Token<OAuth2RefreshToken> token = authorization.getRefreshToken();
    if (token == null || hasher.isHashed(token.getToken().getTokenValue())) {
      return authorization;
    }
    OAuth2RefreshToken raw = token.getToken();
    OAuth2RefreshToken hashed =
        new OAuth2RefreshToken(
            hasher.hash(raw.getTokenValue()), raw.getIssuedAt(), raw.getExpiresAt());
    return OAuth2Authorization.from(authorization)
        .token(hashed, metadata -> metadata.putAll(token.getMetadata()))
        .build();
  }

  private OAuth2Authorization withPresentedRefreshToken(
      OAuth2Authorization authorization, String rawToken) {
    OAuth2Authorization.Token<OAuth2RefreshToken> token = authorization.getRefreshToken();
    if (token == null || rawToken.equals(token.getToken().getTokenValue())) {
      return authorization;
    }
    OAuth2RefreshToken presented =
        new OAuth2RefreshToken(
            rawToken, token.getToken().getIssuedAt(), token.getToken().getExpiresAt());
    return OAuth2Authorization.from(authorization)
        .token(presented, metadata -> metadata.putAll(token.getMetadata()))
        .build();
  }

  private void recordRotation(OAuth2Authorization authorization, String newHash) {
    String previous =
        jdbcTemplate
            .query(
                "SELECT refresh_token_value FROM oauth2_authorization WHERE id = ?",
                (resultSet, rowNumber) -> resultSet.getString(1),
                authorization.getId())
            .stream()
            .filter(value -> value != null && !value.isBlank())
            .findFirst()
            .orElse(null);
    if (previous == null || previous.equals(newHash)) {
      return;
    }
    String retiredHash = hasher.isHashed(previous) ? previous : hasher.hash(previous);
    if (history.existsById(retiredHash)) {
      return;
    }
    RegisteredClient registeredClient = clients.findById(authorization.getRegisteredClientId());
    String clientId = registeredClient == null ? null : registeredClient.getClientId();
    history.save(
        new RefreshTokenHistory(
            retiredHash,
            authorization.getId(),
            authorization.getPrincipalName(),
            clientId,
            Instant.now()));
  }

  private void revokeByReuse(String authorizationId) {
    OAuth2Authorization authorization = delegate.findById(authorizationId);
    if (authorization != null) {
      delegate.remove(authorization);
    }
    history.deleteByAuthorizationId(authorizationId);
  }
}
