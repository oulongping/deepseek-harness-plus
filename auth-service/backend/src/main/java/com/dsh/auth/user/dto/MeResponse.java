package com.dsh.auth.user.dto;

import java.util.Set;
import java.util.UUID;

/**
 * The signed-in administrator.
 *
 * @param id stable subject UUID
 * @param username sign-in name
 * @param displayName display name
 * @param email email address
 * @param roles assigned roles
 * @param dshInstance bound DSH instance identifier
 */
public record MeResponse(
    UUID id,
    String username,
    String displayName,
    String email,
    Set<String> roles,
    String dshInstance) {}
