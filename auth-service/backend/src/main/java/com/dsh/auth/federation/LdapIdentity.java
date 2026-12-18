package com.dsh.auth.federation;

/**
 * Directory entry returned after a successful LDAP bind.
 *
 * @param username normalized sign-in name
 * @param displayName directory display name
 * @param email directory email address
 * @param department directory department, empty when unmapped
 * @param subject stable directory subject such as the entry DN
 */
public record LdapIdentity(
    String username, String displayName, String email, String department, String subject) {}
