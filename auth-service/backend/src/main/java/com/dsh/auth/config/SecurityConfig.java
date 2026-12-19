package com.dsh.auth.config;

import com.dsh.auth.audit.AuditLogoutHandler;
import com.dsh.auth.enterprise.AdminPermissionFilter;
import com.dsh.auth.enterprise.EnterpriseRoleService;
import com.dsh.auth.mfa.MfaLoginService;
import com.dsh.auth.mfa.MfaLoginSuccessHandler;
import com.dsh.auth.mfa.MfaService;
import com.dsh.auth.security.AccountStatusFilter;
import com.dsh.auth.security.AdminAwareLoginEntryPoint;
import com.dsh.auth.security.AdminSessionIsolationFilter;
import com.dsh.auth.security.JwtAccountStatusFilter;
import com.dsh.auth.security.PublicRefreshClientAuthenticationConverter;
import com.dsh.auth.security.PublicRefreshClientAuthenticationProvider;
import com.dsh.auth.user.UserRepository;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.config.Customizer;
import org.springframework.security.authentication.AuthenticationProvider;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.DelegatingPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.server.authorization.client.RegisteredClientRepository;
import org.springframework.security.oauth2.server.authorization.config.annotation.web.configurers.OAuth2AuthorizationServerConfigurer;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.oauth2.server.resource.authentication.JwtGrantedAuthoritiesConverter;
import org.springframework.security.oauth2.server.resource.web.BearerTokenResolver;
import org.springframework.security.oauth2.server.resource.web.DefaultBearerTokenResolver;
import org.springframework.security.oauth2.server.resource.web.authentication.BearerTokenAuthenticationFilter;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.LoginUrlAuthenticationEntryPoint;
import org.springframework.security.web.context.SecurityContextHolderFilter;
import org.springframework.security.web.util.matcher.MediaTypeRequestMatcher;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

/** HTTP security for the authorization-server endpoints, the login page, and the admin API. */
@Configuration
@EnableWebSecurity
public class SecurityConfig {

  /**
   * Password encoder for local accounts.
   *
   * <p>New hashes use Argon2; the delegating wrapper keeps bcrypt matching for client secrets and
   * any hash created by an earlier deployment.
   *
   * @return delegating password encoder
   */
  @Bean
  public PasswordEncoder passwordEncoder() {
    Map<String, PasswordEncoder> encoders = new HashMap<>();
    encoders.put("argon2", Argon2PasswordEncoder.defaultsForSpringSecurity_v5_8());
    encoders.put("bcrypt", new BCryptPasswordEncoder());
    DelegatingPasswordEncoder encoder = new DelegatingPasswordEncoder("argon2", encoders);
    encoder.setDefaultPasswordEncoderForMatches(encoders.get("bcrypt"));
    return encoder;
  }

  /**
   * Resolves a bearer token from the standard header or, for the enterprise model
   * gateway, the Anthropic-style {@code x-api-key} header.
   *
   * @return bearer token resolver
   */
  @Bean
  public BearerTokenResolver bearerTokenResolver() {
    DefaultBearerTokenResolver authorization = new DefaultBearerTokenResolver();
    return request -> {
      String token = authorization.resolve(request);
      if (token == null) {
        String apiKey = request.getHeader("x-api-key");
        token = apiKey == null || apiKey.isBlank() ? null : apiKey;
      }
      // Personal access tokens are opaque; PersonalAccessTokenAuthenticationFilter validates them.
      return token == null || token.startsWith(com.dsh.auth.enterprise.PersonalAccessTokenService.TOKEN_PREFIX)
          ? null
          : token;
    };
  }

  /**
   * Admits SCIM requests to the controller, which verifies its own opaque bearer token. This chain
   * must run before the resource-server chain so an opaque SCIM token is never decoded as a JWT.
   *
   * @param http security builder for this chain
   * @return SCIM filter chain
   * @throws Exception when the chain cannot be built
   */
  @Bean
  @Order(0)
  public SecurityFilterChain scimSecurityFilterChain(HttpSecurity http) throws Exception {
    http.securityMatcher("/scim/**")
        .csrf(csrf -> csrf.disable())
        .authorizeHttpRequests(authorize -> authorize.anyRequest().permitAll());
    return http.build();
  }

  /**
   * Guards the OpenID Connect and OAuth 2.0 protocol endpoints.
   *
   * @param http security builder for this chain
   * @param corsConfigurationSource cross-origin rules for browser clients
   * @param accountStatusFilter rejects sessions of disabled or deleted accounts
   * @param users account persistence for bearer token status checks
   * @param properties deployment settings naming the admin client
   * @param registeredClients registered client lookup for public refresh authentication
   * @return authorization-server filter chain
   * @throws Exception when the chain cannot be built
   */
  @Bean
  @Order(1)
  public SecurityFilterChain authorizationServerSecurityFilterChain(
      HttpSecurity http,
      CorsConfigurationSource corsConfigurationSource,
      AccountStatusFilter accountStatusFilter,
      UserRepository users,
      AuthProperties properties,
      RegisteredClientRepository registeredClients)
      throws Exception {
    OAuth2AuthorizationServerConfigurer authorizationServer =
        OAuth2AuthorizationServerConfigurer.authorizationServer();

    http
        .securityMatcher(authorizationServer.getEndpointsMatcher())
        .with(
            authorizationServer,
            server -> {
              server.oidc(Customizer.withDefaults());
              server.clientAuthentication(
                  clientAuth ->
                      clientAuth
                          .authenticationConverters(
                              converters ->
                                  converters.add(
                                      0, new PublicRefreshClientAuthenticationConverter()))
                          .authenticationProviders(
                              providers ->
                                  providers.add(
                                      0,
                                      new PublicRefreshClientAuthenticationProvider(
                                          registeredClients))));
            })
        .cors(cors -> cors.configurationSource(corsConfigurationSource))
        .csrf(csrf -> csrf.ignoringRequestMatchers(authorizationServer.getEndpointsMatcher()))
        .authorizeHttpRequests(authorize -> authorize.anyRequest().authenticated())
        .exceptionHandling(
            exceptions ->
                exceptions.defaultAuthenticationEntryPointFor(
                    new AdminAwareLoginEntryPoint(properties.adminClientId()),
                    new MediaTypeRequestMatcher(MediaType.TEXT_HTML)))
        .oauth2ResourceServer(resourceServer -> resourceServer.jwt(Customizer.withDefaults()))
        .addFilterAfter(accountStatusFilter, SecurityContextHolderFilter.class)
        .addFilterAfter(new JwtAccountStatusFilter(users), BearerTokenAuthenticationFilter.class);

    return http.build();
  }

  /**
   * Guards the isolated admin-console login flow under {@code /admin/**}.
   *
   * @param http security builder for this chain
   * @param accountStatusFilter rejects sessions of disabled or deleted accounts
   * @param federationAuthenticationProvider local and LDAP password authenticator
   * @param mfa second-factor state
   * @param mfaLogin pending-login helper
   * @return admin login filter chain
   * @throws Exception when the chain cannot be built
   */
  @Bean
  @Order(2)
  public SecurityFilterChain adminSecurityFilterChain(
      HttpSecurity http,
      AccountStatusFilter accountStatusFilter,
      AuthenticationProvider federationAuthenticationProvider,
      MfaService mfa,
      MfaLoginService mfaLogin,
      com.dsh.auth.enterprise.EnterpriseService enterprise)
      throws Exception {
    http.securityMatcher("/admin/**")
        .csrf(
            csrf ->
                csrf.ignoringRequestMatchers(
                    "/admin/login/mfa/webauthn/**", "/api/mfa/**"))
        .authorizeHttpRequests(
            authorize ->
                authorize
                    .requestMatchers("/admin/login", "/admin/login/**")
                    .permitAll()
                    .anyRequest()
                    .authenticated())
        .authenticationProvider(federationAuthenticationProvider)
        .formLogin(
            form ->
                form.loginPage("/admin/login")
                    .loginProcessingUrl("/admin/login")
                    .permitAll()
                    .failureUrl("/admin/login?error")
                    .successHandler(new MfaLoginSuccessHandler(mfa, mfaLogin, enterprise)))
        .addFilterAfter(accountStatusFilter, SecurityContextHolderFilter.class);
    return http.build();
  }

  /**
   * Guards the login page, logout, health probes, and the admin API.
   *
   * @param http security builder for this chain
   * @param corsConfigurationSource cross-origin rules for browser clients
   * @param accountStatusFilter rejects sessions of disabled or deleted accounts
   * @param auditLogoutHandler records local sign-outs
   * @param jwtAuthenticationConverter maps token scopes and roles to authorities
   * @param federationAuthenticationProvider local and LDAP password authenticator
   * @param mfa second-factor state
   * @param mfaLogin pending-login helper
   * @return application filter chain
   * @throws Exception when the chain cannot be built
   */
  @Bean
  @Order(3)
  public SecurityFilterChain applicationSecurityFilterChain(
      HttpSecurity http,
      CorsConfigurationSource corsConfigurationSource,
      AccountStatusFilter accountStatusFilter,
      AuditLogoutHandler auditLogoutHandler,
      JwtAuthenticationConverter jwtAuthenticationConverter,
      BearerTokenResolver bearerTokenResolver,
      AuthenticationProvider federationAuthenticationProvider,
      UserRepository users,
      EnterpriseRoleService roles,
      MfaService mfa,
      MfaLoginService mfaLogin,
      com.dsh.auth.enterprise.EnterpriseService enterprise,
      com.dsh.auth.enterprise.PersonalAccessTokenService personalAccessTokens)
      throws Exception {
    http.cors(cors -> cors.configurationSource(corsConfigurationSource))
        .csrf(
            csrf ->
                csrf.ignoringRequestMatchers(
                    "/api/admin/**",
                    "/api/enterprise/**",
                    "/api/mfa/**",
                    "/login/mfa/webauthn/**",
                    "/login/saml/acs",
                    "/scim/**"))
        .authorizeHttpRequests(
            authorize ->
                authorize
                    .requestMatchers(HttpMethod.OPTIONS, "/**")
                    .permitAll()
                    .requestMatchers(
                        HttpMethod.GET,
                        "/api/enterprise/plugins",
                        "/api/enterprise/updates/packages")
                    .permitAll()
                    .requestMatchers(
                        "/login",
                        "/login/**",
                        "/error",
                        "/favicon.ico",
                        "/actuator/health",
                        "/actuator/health/**",
                        "/actuator/info",
                        "/api/enterprise/plugin-market/index.json",
                        "/api/enterprise/distribution/public-key",
                        "/api/enterprise/plugin-artifacts/**",
                        "/api/enterprise/updates/feed/**",
                        "/api/enterprise/updates/packages/**",
                        "/scim/**")
                    .permitAll()
                    .requestMatchers("/actuator/prometheus")
                    .hasRole("ADMIN")
                    .requestMatchers("/api/admin/**")
                    .authenticated()
                    .anyRequest()
                    .authenticated())
        .authenticationProvider(federationAuthenticationProvider)
        .formLogin(
            form ->
                form.loginPage("/login")
                    .permitAll()
                    .failureUrl("/login?error")
                    .successHandler(new MfaLoginSuccessHandler(mfa, mfaLogin, enterprise)))
        .logout(
            logout ->
                logout
                    .logoutUrl("/logout")
                    .addLogoutHandler(auditLogoutHandler)
                    .logoutSuccessUrl("/login?logout"))
        .oauth2ResourceServer(
            resourceServer ->
                resourceServer
                    .bearerTokenResolver(bearerTokenResolver)
                    .jwt(jwt -> jwt.jwtAuthenticationConverter(jwtAuthenticationConverter)))
        .addFilterBefore(
            new com.dsh.auth.enterprise.PersonalAccessTokenAuthenticationFilter(personalAccessTokens),
            BearerTokenAuthenticationFilter.class)
        .addFilterAfter(new AdminPermissionFilter(users, roles), BearerTokenAuthenticationFilter.class)
        .addFilterAfter(new JwtAccountStatusFilter(users), AdminPermissionFilter.class)
        .addFilterAfter(accountStatusFilter, SecurityContextHolderFilter.class);

    return http.build();
  }

  /**
   * Registers the session isolation filter before Spring Session and Spring Security so admin and
   * ordinary login cookies never cross flows.
   *
   * @param properties deployment settings naming the admin client
   * @param sessionCookieName configured ordinary session cookie name
   * @return servlet filter registration
   */
  @Bean
  public FilterRegistrationBean<AdminSessionIsolationFilter> adminSessionIsolationFilter(
      AuthProperties properties,
      @Value("${server.servlet.session.cookie.name:AUTH_SESSION}") String sessionCookieName) {
    FilterRegistrationBean<AdminSessionIsolationFilter> registration =
        new FilterRegistrationBean<>(
            new AdminSessionIsolationFilter(sessionCookieName, properties));
    registration.setOrder(Ordered.HIGHEST_PRECEDENCE);
    registration.addUrlPatterns("/*");
    return registration;
  }

  /**
   * Combines OAuth scopes with the {@code roles} claim carried by this issuer's tokens.
   *
   * @return JWT authentication converter
   */
  @Bean
  public JwtAuthenticationConverter jwtAuthenticationConverter() {
    JwtGrantedAuthoritiesConverter scopes = new JwtGrantedAuthoritiesConverter();
    JwtGrantedAuthoritiesConverter roles = new JwtGrantedAuthoritiesConverter();
    roles.setAuthoritiesClaimName("roles");
    roles.setAuthorityPrefix("ROLE_");

    JwtAuthenticationConverter converter = new JwtAuthenticationConverter();
    converter.setJwtGrantedAuthoritiesConverter(
        jwt -> {
          Collection<GrantedAuthority> authorities = new ArrayList<>();
          Collection<GrantedAuthority> scopeAuthorities = scopes.convert(jwt);
          if (scopeAuthorities != null) {
            authorities.addAll(scopeAuthorities);
          }
          Collection<GrantedAuthority> roleAuthorities = roles.convert(jwt);
          if (roleAuthorities != null) {
            authorities.addAll(roleAuthorities);
          }
          return authorities;
        });
    return converter;
  }

  /**
   * Allows the admin console origin to call the protocol and admin endpoints.
   *
   * @param properties deployment settings listing allowed origins
   * @return CORS configuration source
   */
  @Bean
  public CorsConfigurationSource corsConfigurationSource(AuthProperties properties) {
    CorsConfiguration configuration = new CorsConfiguration();
    configuration.setAllowedOrigins(properties.adminConsoleOrigins());
    configuration.setAllowedMethods(
        java.util.List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
    configuration.setAllowedHeaders(java.util.List.of("Authorization", "Content-Type"));
    configuration.setExposedHeaders(java.util.List.of("Location"));
    configuration.setAllowCredentials(false);
    configuration.setMaxAge(3600L);

    UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
    source.registerCorsConfiguration("/api/**", configuration);
    source.registerCorsConfiguration("/oauth2/**", configuration);
    source.registerCorsConfiguration("/connect/**", configuration);
    source.registerCorsConfiguration("/.well-known/**", configuration);
    return source;
  }
}
