package com.dsh.auth.user.dto;

import com.dsh.auth.user.UserStatus;
import java.util.UUID;

/**
 * One account-to-DSH-instance binding, as shown in the admin console.
 *
 * @param userId account UUID
 * @param username sign-in name
 * @param displayName display name
 * @param dshInstance instance identifier
 * @param hostUrl recorded Host URL
 * @param status account status
 */
public record InstanceResponse(
    UUID userId,
    String username,
    String displayName,
    String dshInstance,
    String hostUrl,
    UserStatus status) {}
