package com.dsh.auth.user.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Request that replaces an account password.
 *
 * @param password new password, validated against the configured minimum length
 */
public record ResetPasswordRequest(@NotBlank @Size(max = 200) String password) {}
