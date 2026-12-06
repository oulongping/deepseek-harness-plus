package com.dsh.auth.web;

import java.time.Instant;
import java.util.Map;

/**
 * Error response of the admin API.
 *
 * @param code stable machine-readable code
 * @param message localized message
 * @param fieldErrors per-field validation failures, empty when not applicable
 * @param timestamp server time
 */
public record ApiError(
    String code, String message, Map<String, String> fieldErrors, Instant timestamp) {}
