package com.dsh.auth.audit;

import java.time.Instant;

/**
 * In-process notification published after one audit record is stored.
 *
 * @param actor acting username or subject
 * @param action audited event kind
 * @param targetType affected entity type
 * @param targetId affected entity identifier
 * @param outcome operation outcome
 * @param detail free-form detail
 * @param ipAddress source address, when known
 * @param occurredAt time the record was stored
 */
public record AuditRecordedEvent(
    String actor,
    AuditAction action,
    String targetType,
    String targetId,
    AuditOutcome outcome,
    String detail,
    String ipAddress,
    Instant occurredAt) {}
