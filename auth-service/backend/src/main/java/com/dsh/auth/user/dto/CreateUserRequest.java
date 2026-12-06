package com.dsh.auth.user.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.Set;

/**
 * Request to create a local account.
 *
 * @param username 3-64 character sign-in name; stored in lower case
 * @param password initial password, validated against the configured minimum length
 * @param displayName display name
 * @param email optional email address
 * @param roles requested roles; {@code USER} is always added
 * @param dshInstance optional DSH instance binding
 * @param hostUrl optional DSH Host URL
 */
public record CreateUserRequest(
    @NotBlank
        @Size(max = 100)
        @Pattern(
            regexp = "^[A-Za-z0-9][A-Za-z0-9._-]{2,63}$",
            message = "用户名需为 3-64 位字母、数字或 . _ -，并以字母或数字开头")
        String username,
    @NotBlank @Size(max = 200) String password,
    @NotBlank @Size(max = 200) String displayName,
    @Email @Size(max = 320) String email,
    Set<String> roles,
    @Size(max = 200) String dshInstance,
    @Size(max = 500) String hostUrl) {}
