package com.dsh.auth.user.dto;

/**
 * Result of a scoped client-authorization change.
 *
 * @param updated number of accounts whose authorization state changed
 */
public record ClientAuthorizationScopeResponse(long updated) {}
