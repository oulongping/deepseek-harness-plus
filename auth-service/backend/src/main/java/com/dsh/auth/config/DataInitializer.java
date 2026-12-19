package com.dsh.auth.config;

import com.dsh.auth.user.User;
import com.dsh.auth.user.UserRepository;
import com.dsh.auth.user.UserStatus;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.oauth2.core.AuthorizationGrantType;
import org.springframework.security.oauth2.core.ClientAuthenticationMethod;
import org.springframework.security.oauth2.core.oidc.OidcScopes;
import org.springframework.security.oauth2.server.authorization.client.RegisteredClient;
import org.springframework.security.oauth2.server.authorization.client.RegisteredClientRepository;
import org.springframework.security.oauth2.server.authorization.settings.ClientSettings;
import org.springframework.security.oauth2.server.authorization.settings.TokenSettings;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Creates the bootstrap administrator and the trusted OAuth clients on first boot.
 *
 * <p>Seeding is idempotent: an existing account or client keeps its current password, secret, and
 * redirect URIs. Change deployment settings before the first start, or update the stored row.
 */
@Component
public class DataInitializer implements ApplicationRunner {

  private static final Logger log = LoggerFactory.getLogger(DataInitializer.class);
  private static final PasswordEncoder CLIENT_SECRET_ENCODER =
      PasswordEncoderFactories.createDelegatingPasswordEncoder();

  /** Default bootstrap password that must not survive into a real deployment. */
  private static final String INSECURE_DEFAULT_PASSWORD = "ChangeMe123!";

  private final UserRepository users;
  private final RegisteredClientRepository clients;
  private final AuthProperties properties;
  private final PasswordEncoder passwordEncoder;

  /**
   * Creates the initializer.
   *
   * @param users account repository
   * @param clients registered-client repository
   * @param properties deployment settings
   * @param passwordEncoder local-account password encoder
   */
  public DataInitializer(
      UserRepository users,
      RegisteredClientRepository clients,
      AuthProperties properties,
      PasswordEncoder passwordEncoder) {
    this.users = users;
    this.clients = clients;
    this.properties = properties;
    this.passwordEncoder = passwordEncoder;
  }

  /**
   * Seeds the administrator account and OAuth clients.
   *
   * @param args application arguments, unused
   */
  @Override
  @Transactional
  public void run(ApplicationArguments args) {
    seedAdministrator();
    seedDshClient();
    seedDesktopClient();
    seedAdminClient();
  }

  private void seedAdministrator() {
    String username = properties.adminUsername().trim().toLowerCase(Locale.ROOT);
    if (users.existsByUsername(username)) {
      return;
    }
    User admin = new User();
    admin.setUsername(username);
    admin.setPasswordHash(passwordEncoder.encode(properties.adminPassword()));
    admin.setDisplayName("Administrator");
    admin.setEmail(properties.adminEmail());
    admin.setStatus(UserStatus.ACTIVE);
    admin.setClientAuthorized(true);
    admin.setRoles(new LinkedHashSet<>(Set.of("ADMIN", "USER")));
    users.save(admin);
    log.info("Created bootstrap administrator '{}'", username);
    if (INSECURE_DEFAULT_PASSWORD.equals(properties.adminPassword())) {
      log.warn(
          "Bootstrap administrator still uses the documented default password; set "
              + "AUTH_ADMIN_PASSWORD before exposing this service");
    }
  }

  private void seedDshClient() {
    if (clients.findByClientId("dsh-web") != null) {
      return;
    }
    RegisteredClient client =
        RegisteredClient.withId(UUID.randomUUID().toString())
            .clientId("dsh-web")
            .clientName("DeepSeek Harness Host")
            .clientSecret(CLIENT_SECRET_ENCODER.encode(properties.dshClientSecret()))
            .clientAuthenticationMethod(ClientAuthenticationMethod.CLIENT_SECRET_BASIC)
            .clientAuthenticationMethod(ClientAuthenticationMethod.CLIENT_SECRET_POST)
            .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
            .authorizationGrantType(AuthorizationGrantType.REFRESH_TOKEN)
            .redirectUris(uris -> uris.addAll(properties.dshRedirectUris()))
            .postLogoutRedirectUris(uris -> uris.addAll(properties.dshPostLogoutRedirectUris()))
            .scope(OidcScopes.OPENID)
            .scope(OidcScopes.PROFILE)
            .scope(OidcScopes.EMAIL)
            .clientSettings(
                ClientSettings.builder()
                    .requireProofKey(true)
                    .requireAuthorizationConsent(false)
                    .build())
            .tokenSettings(
                TokenSettings.builder()
                    .accessTokenTimeToLive(properties.accessTokenTtl())
                    .refreshTokenTimeToLive(properties.refreshTokenTtl())
                    .reuseRefreshTokens(false)
                    .idTokenSignatureAlgorithm(SignatureAlgorithm.RS256)
                    .build())
            .build();
    clients.save(client);
    log.info("Registered OAuth client 'dsh-web'");
    if ("change-me-dsh-secret".equals(properties.dshClientSecret())) {
      log.warn(
          "OAuth client 'dsh-web' uses the documented default secret; set "
              + "DSH_OIDC_CLIENT_SECRET before exposing this service");
    }
  }

  private void seedDesktopClient() {
    String clientId = properties.desktopClientId();
    if (clients.findByClientId(clientId) != null) {
      return;
    }
    RegisteredClient client =
        RegisteredClient.withId(UUID.randomUUID().toString())
            .clientId(clientId)
            .clientName("DeepSeek Harness Desktop")
            .clientAuthenticationMethod(ClientAuthenticationMethod.NONE)
            .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
            .authorizationGrantType(AuthorizationGrantType.REFRESH_TOKEN)
            .redirectUris(uris -> uris.addAll(properties.desktopRedirectUris()))
            .postLogoutRedirectUris(
                uris -> uris.addAll(properties.desktopPostLogoutRedirectUris()))
            .scope(OidcScopes.OPENID)
            .scope(OidcScopes.PROFILE)
            .scope(OidcScopes.EMAIL)
            .clientSettings(
                ClientSettings.builder()
                    .requireProofKey(true)
                    .requireAuthorizationConsent(false)
                    .build())
            .tokenSettings(
                TokenSettings.builder()
                    .accessTokenTimeToLive(properties.accessTokenTtl())
                    .refreshTokenTimeToLive(properties.refreshTokenTtl())
                    .reuseRefreshTokens(false)
                    .idTokenSignatureAlgorithm(SignatureAlgorithm.RS256)
                    .build())
            .build();
    clients.save(client);
    log.info("Registered OAuth client '{}'", clientId);
  }

  private void seedAdminClient() {
    String clientId = properties.adminClientId();
    if (clients.findByClientId(clientId) != null) {
      return;
    }
    RegisteredClient client =
        RegisteredClient.withId(UUID.randomUUID().toString())
            .clientId(clientId)
            .clientName("DeepSeek Harness Admin Console")
            .clientAuthenticationMethod(ClientAuthenticationMethod.NONE)
            .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
            .authorizationGrantType(AuthorizationGrantType.REFRESH_TOKEN)
            .redirectUris(uris -> uris.addAll(properties.adminClientRedirectUris()))
            .postLogoutRedirectUris(uris -> uris.addAll(properties.adminClientRedirectUris()))
            .scope(OidcScopes.OPENID)
            .scope(OidcScopes.PROFILE)
            .scope("admin")
            .clientSettings(
                ClientSettings.builder()
                    .requireProofKey(true)
                    .requireAuthorizationConsent(false)
                    .build())
            .tokenSettings(
                TokenSettings.builder()
                    .accessTokenTimeToLive(properties.adminAccessTokenTtl())
                    .refreshTokenTimeToLive(properties.refreshTokenTtl())
                    .reuseRefreshTokens(false)
                    .idTokenSignatureAlgorithm(SignatureAlgorithm.RS256)
                    .build())
            .build();
    clients.save(client);
    log.info("Registered OAuth client '{}'", clientId);
  }
}
