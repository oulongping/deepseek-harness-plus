package com.dsh.auth.federation;

import com.dsh.auth.config.AuthProperties;
import com.dsh.auth.config.FederationProperties;
import com.dsh.auth.enterprise.LicenseService;
import com.dsh.auth.security.LoginAttemptService;
import com.dsh.auth.user.User;
import com.dsh.auth.user.UserRepository;
import com.dsh.auth.user.UserStatus;
import com.dsh.auth.web.ApiException;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.authentication.AuthenticationProvider;
import org.springframework.security.authentication.AuthenticationServiceException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.DisabledException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Form-login authenticator that accepts local passwords and falls back to LDAP/AD when enabled.
 * Directory users are mapped to local accounts by normalized username or email and provisioned
 * on first sign-in when configured.
 */
@Component
public class FederationAuthenticationProvider implements AuthenticationProvider {

  private final UserRepository users;
  private final PasswordEncoder passwordEncoder;
  private final LdapFederationClient ldap;
  private final Supplier<FederationProperties> properties;
  private final AuthProperties authProperties;
  private final LoginAttemptService loginAttempts;
  private final LicenseService licenseService;

  /**
   * Creates the provider backed by database federation settings.
   *
   * @param users account repository
   * @param passwordEncoder local password encoder
   * @param ldap directory client
   * @param settings federation settings provider
   * @param authProperties deployment settings controlling local login and lockout
   * @param loginAttempts persistent failure limiter
   * @param licenseService seat check for directory-provisioned accounts
   */
  @Autowired
  public FederationAuthenticationProvider(
      UserRepository users,
      PasswordEncoder passwordEncoder,
      LdapFederationClient ldap,
      FederationSettingsService settings,
      AuthProperties authProperties,
      LoginAttemptService loginAttempts,
      LicenseService licenseService) {
    this(users, passwordEncoder, ldap, () -> settings.current(), authProperties, loginAttempts, licenseService);
  }

  /**
   * Creates the provider with fixed settings.
   *
   * @param users account repository
   * @param passwordEncoder local password encoder
   * @param ldap directory client
   * @param properties federation settings
   * @param authProperties deployment settings controlling local login and lockout
   * @param loginAttempts persistent failure limiter
   * @param licenseService seat check for directory-provisioned accounts
   */
  public FederationAuthenticationProvider(
      UserRepository users,
      PasswordEncoder passwordEncoder,
      LdapFederationClient ldap,
      FederationProperties properties,
      AuthProperties authProperties,
      LoginAttemptService loginAttempts,
      LicenseService licenseService) {
    this(users, passwordEncoder, ldap, () -> properties, authProperties, loginAttempts, licenseService);
  }

  private FederationAuthenticationProvider(
      UserRepository users,
      PasswordEncoder passwordEncoder,
      LdapFederationClient ldap,
      Supplier<FederationProperties> properties,
      AuthProperties authProperties,
      LoginAttemptService loginAttempts,
      LicenseService licenseService) {
    this.users = users;
    this.passwordEncoder = passwordEncoder;
    this.ldap = ldap;
    this.properties = properties;
    this.authProperties = authProperties;
    this.loginAttempts = loginAttempts;
    this.licenseService = licenseService;
  }

  @Override
  @Transactional
  public Authentication authenticate(Authentication authentication) {
    String username = authentication.getName();
    String password = authentication.getCredentials() == null ? "" : authentication.getCredentials().toString();
    String normalized = username == null ? "" : username.trim().toLowerCase(Locale.ROOT);
    loginAttempts.assertNotLocked(normalized);
    if (authProperties.localLoginEnabled()) {
      Optional<User> local = users.findByUsername(normalized);
      if (local.isPresent() && passwordEncoder.matches(password, local.get().getPasswordHash())) {
        Authentication result = authenticated(local.get(), authentication);
        loginAttempts.recordSuccess(normalized);
        return result;
      }
    }
    if (properties.get().ldap().enabled()) {
      Optional<LdapIdentity> directory = ldap.authenticate(normalized, password);
      if (directory.isPresent()) {
        User user = mapDirectoryUser(directory.get());
        Authentication result = authenticated(user, authentication);
        loginAttempts.recordSuccess(normalized);
        return result;
      }
    }
    loginAttempts.recordFailure(normalized);
    throw new BadCredentialsException("用户名或密码错误");
  }

  private User mapDirectoryUser(LdapIdentity identity) {
    User user = users.findByUsername(identity.username())
        .or(() -> identity.email().isBlank() ? Optional.empty() : users.findFirstByEmailIgnoreCase(identity.email()))
        .orElse(null);
    if (user == null) {
      FederationProperties.Ldap ldap = properties.get().ldap();
      if (!ldap.provisionUsers()) {
        throw new BadCredentialsException("目录账号尚未在本地开通");
      }
      try {
        licenseService.assertSeatAvailable();
      } catch (ApiException failure) {
        throw new AuthenticationServiceException(failure.getMessage(), failure);
      }
      user = new User();
      user.setUsername(identity.username());
      user.setPasswordHash(passwordEncoder.encode(UUID.randomUUID().toString()));
      user.setDisplayName(identity.displayName());
      user.setEmail(identity.email().isBlank() ? null : identity.email());
      user.setRoles(new java.util.LinkedHashSet<>(Set.of("USER")));
      user.setStatus(UserStatus.ACTIVE);
      user.setClientAuthorized(true);
      if (!identity.department().isBlank()) {
        user.setDepartment(identity.department());
      }
      users.save(user);
      return user;
    }
    if (user.getStatus() != UserStatus.ACTIVE) {
      throw new DisabledException("账号已被禁用");
    }
    boolean changed = false;
    if (!identity.displayName().isBlank() && !identity.displayName().equals(user.getDisplayName())) {
      user.setDisplayName(identity.displayName());
      changed = true;
    }
    if (!identity.email().isBlank() && !identity.email().equals(user.getEmail())) {
      user.setEmail(identity.email());
      changed = true;
    }
    if (!identity.department().isBlank() && !identity.department().equals(user.getDepartment())) {
      user.setDepartment(identity.department());
      changed = true;
    }
    if (changed) {
      users.save(user);
    }
    return user;
  }

  private static Authentication authenticated(User user, Authentication request) {
    if (user.getStatus() != UserStatus.ACTIVE) {
      throw new DisabledException("账号已被禁用");
    }
    UserDetails details = org.springframework.security.core.userdetails.User
        .withUsername(user.getId().toString())
        .password(user.getPasswordHash())
        .disabled(false)
        .roles(user.getRoles().toArray(String[]::new))
        .build();
    UsernamePasswordAuthenticationToken result = UsernamePasswordAuthenticationToken.authenticated(
        details, null, details.getAuthorities());
    result.setDetails(request.getDetails());
    return result;
  }

  @Override
  public boolean supports(Class<?> authentication) {
    return UsernamePasswordAuthenticationToken.class.isAssignableFrom(authentication);
  }
}
