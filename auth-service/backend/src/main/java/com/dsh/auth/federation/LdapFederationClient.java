package com.dsh.auth.federation;

import java.util.Optional;

/** Authenticates a sign-in against LDAP or Active Directory. */
public interface LdapFederationClient {

  /**
   * Verifies a username and password against the directory.
   *
   * @param username submitted username
   * @param password submitted password
   * @return the directory identity when authentication succeeds
   */
  Optional<LdapIdentity> authenticate(String username, String password);
}
