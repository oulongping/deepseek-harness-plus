package com.dsh.auth.federation;

/**
 * Identity claims returned by an external OIDC provider.
 *
 * @param subject provider subject identifier
 * @param username normalized local sign-in name
 * @param displayName display name
 * @param email email address, empty when not provided
 */
public record OidcIdentity(String subject, String username, String displayName, String email) {}
