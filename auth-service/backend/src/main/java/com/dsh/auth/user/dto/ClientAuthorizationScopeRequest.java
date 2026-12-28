package com.dsh.auth.user.dto;

import jakarta.validation.constraints.Size;

/**
 * Client-authorization change applied to every member in one organization scope.
 *
 * @param department department name, blank for every visible member
 * @param team team name inside the department, blank for the whole department
 * @param clientAuthorized whether the scoped accounts may use the client
 */
public record ClientAuthorizationScopeRequest(
    @Size(max = 120) String department,
    @Size(max = 120) String team,
    boolean clientAuthorized) {}
