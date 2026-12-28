package com.dsh.auth.user.dto;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import java.util.UUID;

/**
 * Batch client-authorization change.
 *
 * @param userIds selected account UUIDs
 * @param clientAuthorized whether the selected accounts may use the client
 */
public record BulkClientAuthorizationRequest(
    @NotEmpty List<@NotNull UUID> userIds, boolean clientAuthorized) {}
