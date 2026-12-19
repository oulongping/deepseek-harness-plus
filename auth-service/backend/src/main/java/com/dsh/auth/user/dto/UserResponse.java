package com.dsh.auth.user.dto;

import com.dsh.auth.user.UserStatus;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;

/**
 * Administrative view of an account.
 *
 * @param id stable subject UUID
 * @param username sign-in name
 * @param displayName display name
 * @param email email address
 * @param status account status
 * @param roles assigned roles
 * @param dshInstance bound DSH instance identifier
 * @param hostUrl recorded DSH Host URL
 * @param clientAuthorized whether the account may use the deployment client
 * @param createdAt creation time
 * @param updatedAt last update time
 */
public record UserResponse(
    UUID id,
    String username,
    String displayName,
    String email,
    UserStatus status,
    Set<String> roles,
    String dshInstance,
    String hostUrl,
    boolean clientAuthorized,
    Instant createdAt,
    Instant updatedAt) {}
