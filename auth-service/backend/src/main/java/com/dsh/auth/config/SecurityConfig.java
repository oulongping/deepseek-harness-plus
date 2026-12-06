package com.dsh.auth.config;

import com.dsh.auth.audit.AuditLogoutHandler;
import com.dsh.auth.security.AccountStatusFilter;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.DelegatingPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.server.authorization.config.annotation.web.configurers.OAuth2AuthorizationServerConfigurer;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.oauth2.server.resource.authentication.JwtGrantedAuthoritiesConverter;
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
   * Guards the OpenID Connect and OAuth 2.0 protocol endpoints.
   *
   * @param http security builder for this chain
   * @param corsConfigurationSource cross-origin rules for browser clients
   * @param accountStatusFilter rejects sessions of disabled or deleted accounts
   * @return authorization-server filter chain
   * @throws Exception when the chain cannot be built
   */
  @Bean
  @Order(1)
  public SecurityFilterChain authorizationServerSecurityFilterChain(
      HttpSecurity http,
      CorsConfigurationSource corsConfigurationSource,
      AccountStatusFilter accountStatusFilter)
      throws Exception {
    OAuth2AuthorizationServerConfigurer authorizationServer =
        OAuth2AuthorizationServerConfigurer.authorizationServer();

    http
        .securityMatcher(authorizationServer.getEndpointsMatcher())
        .with(authorizationServer, server -> server.oidc(Customizer.withDefaults()))
        .cors(cors -> cors.configurationSource(corsConfigurationSource))
        .csrf(csrf -> csrf.ignoringRequestMatchers(authorizationServer.getEndpointsMatcher()))
        .authorizeHttpRequests(authorize -> authorize.anyRequest().authenticated())
        .exceptionHandling(
            exceptions ->
                exceptions.defaultAuthenticationEntryPointFor(
                    new LoginUrlAuthenticationEntryPoint("/login"),
                    new MediaTypeRequestMatcher(MediaType.TEXT_HTML)))
        .oauth2ResourceServer(resourceServer -> resourceServer.jwt(Customizer.withDefaults()))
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
   * @return application filter chain
   * @throws Exception when the chain cannot be built
   */
  @Bean
  @Order(2)
  public SecurityFilterChain applicationSecurityFilterChain(
      HttpSecurity http,
      CorsConfigurationSource corsConfigurationSource,
      AccountStatusFilter accountStatusFilter,
      AuditLogoutHandler auditLogoutHandler,
      JwtAuthenticationConverter jwtAuthenticationConverter)
      throws Exception {
    http.cors(cors -> cors.configurationSource(corsConfigurationSource))
        .csrf(csrf -> csrf.ignoringRequestMatchers("/api/admin/**"))
        .authorizeHttpRequests(
            authorize ->
                authorize
                    .requestMatchers(HttpMethod.OPTIONS, "/**")
                    .permitAll()
                    .requestMatchers(
                        "/login",
                        "/error",
                        "/favicon.ico",
                        "/actuator/health",
                        "/actuator/health/**",
                        "/actuator/info")
                    .permitAll()
                    .requestMatchers("/api/admin/**")
                    .hasAuthority("ROLE_ADMIN")
                    .anyRequest()
                    .authenticated())
        .formLogin(
            form ->
                form.loginPage("/login")
                    .permitAll()
                    .failureUrl("/login?error"))
        .logout(
            logout ->
                logout
                    .logoutUrl("/logout")
                    .addLogoutHandler(auditLogoutHandler)
                    .logoutSuccessUrl("/login?logout"))
        .oauth2ResourceServer(
            resourceServer ->
                resourceServer.jwt(jwt -> jwt.jwtAuthenticationConverter(jwtAuthenticationConverter)))
        .addFilterAfter(accountStatusFilter, SecurityContextHolderFilter.class);

    return http.build();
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
