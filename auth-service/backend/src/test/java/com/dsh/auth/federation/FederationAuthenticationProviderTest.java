package com.dsh.auth.federation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.dsh.auth.config.AuthProperties;
import com.dsh.auth.config.FederationProperties;
import com.dsh.auth.config.FederationProperties.Ldap;
import com.dsh.auth.config.FederationProperties.Oidc;
import com.dsh.auth.config.FederationProperties.Saml;
import com.dsh.auth.enterprise.LicenseService;
import com.dsh.auth.security.LoginAttemptService;
import com.dsh.auth.user.User;
import com.dsh.auth.user.UserRepository;
import com.dsh.auth.user.UserStatus;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;

class FederationAuthenticationProviderTest {

  @Test
  void authenticatesLocalPasswordsAndFallsBackToLdapForKnownUsers() {
    UUID id = UUID.randomUUID();
    User user = mock(User.class);
    when(user.getId()).thenReturn(id);
    when(user.getStatus()).thenReturn(UserStatus.ACTIVE);
    when(user.getPasswordHash()).thenReturn("hash");
    when(user.getDisplayName()).thenReturn("Alice");
    when(user.getEmail()).thenReturn("alice@example.com");
    when(user.getDepartment()).thenReturn("研发部");
    when(user.getRoles()).thenReturn(Set.of("USER"));
    UserRepository users = mock(UserRepository.class);
    when(users.findByUsername("alice")).thenReturn(Optional.of(user));
    PasswordEncoder encoder = mock(PasswordEncoder.class);
    when(encoder.matches("local-secret", "hash")).thenReturn(true);
    when(encoder.matches("ldap-secret", "hash")).thenReturn(false);
    LdapFederationClient ldap = mock(LdapFederationClient.class);
    when(ldap.authenticate("alice", "ldap-secret"))
        .thenReturn(Optional.of(new LdapIdentity("alice", "Alice", "alice@example.com", "研发部", "uid=alice")));
    FederationProperties properties =
        new FederationProperties(
            Oidc.disabled(),
            new Ldap(
                true, "ldap://ldap", "dc=example", "(uid={0})", "", "cn=read", "pw", "mail", "cn",
                "department", true), Saml.disabled());
    AuthProperties authProperties = mock(AuthProperties.class);
    when(authProperties.localLoginEnabled()).thenReturn(true);
    FederationAuthenticationProvider provider =
        new FederationAuthenticationProvider(
            users,
            encoder,
            ldap,
            properties,
            authProperties,
            mock(LoginAttemptService.class),
            mock(LicenseService.class));

    Authentication local = provider.authenticate(
        UsernamePasswordAuthenticationToken.unauthenticated("Alice", "local-secret"));
    assertThat(local.isAuthenticated()).isTrue();
    assertThat(local.getName()).isEqualTo(id.toString());

    Authentication directory = provider.authenticate(
        UsernamePasswordAuthenticationToken.unauthenticated("alice", "ldap-secret"));
    assertThat(directory.isAuthenticated()).isTrue();

    assertThatThrownBy(() -> provider.authenticate(
            UsernamePasswordAuthenticationToken.unauthenticated("alice", "wrong")))
        .isInstanceOf(BadCredentialsException.class);
  }

  @Test
  void escapesLdapFilterAndDnValues() {
    assertThat(JndiLdapFederationClient.escapeFilterValue("a*(b)\\c"))
        .isEqualTo("a\\2a\\28b\\29\\5cc");
    assertThat(JndiLdapFederationClient.escapeDnValue("a,b=c")).isEqualTo("a\\,b\\=c");
  }
}
