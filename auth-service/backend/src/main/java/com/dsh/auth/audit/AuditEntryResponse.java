package com.dsh.auth.audit;

import java.time.Instant;
import java.util.UUID;

/**
 * Administrative view of an audit record.
 *
 * @param id record UUID
 * @param actor acting username or subject
 * @param action event kind
 * @param targetType affected entity type
 * @param targetId affected entity identifier
 * @param outcome operation outcome
 * @param ipAddress source address
 * @param detail free-form detail
 * @param createdAt event time
 */
public record AuditEntryResponse(
    UUID id,
    String actor,
    String action,
    String targetType,
    String targetId,
    String outcome,
    String ipAddress,
    String detail,
    Instant createdAt) {}
