package com.dsh.auth.user.dto;

import com.dsh.auth.user.UserStatus;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Size;
import java.util.Set;

/**
 * Partial update of an account.
 *
 * <p>A {@code null} display name, role set, or status leaves the current value unchanged. A
 * {@code null} email, instance, or host URL clears that field, so the admin console sends an empty
 * string to clear a binding.
 *
 * @param displayName new display name
 * @param email new email address
 * @param roles new roles; {@code USER} is always added
 * @param dshInstance new instance binding
 * @param hostUrl new DSH Host URL
 * @param status new account status
 * @param clientAuthorized new client-use authorization; {@code null} leaves it unchanged
 */
public record UpdateUserRequest(
    @Size(max = 200) String displayName,
    @Email @Size(max = 320) String email,
    Set<String> roles,
    @Size(max = 200) String dshInstance,
    @Size(max = 500) String hostUrl,
    UserStatus status,
    Boolean clientAuthorized) {}
