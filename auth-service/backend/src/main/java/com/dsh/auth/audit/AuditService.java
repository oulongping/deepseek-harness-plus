package com.dsh.auth.audit;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

/** Writes security and administration records. */
@Service
public class AuditService {

  private final AuditLogRepository repository;

  /**
   * Creates the audit service.
   *
   * @param repository audit persistence
   */
  public AuditService(AuditLogRepository repository) {
    this.repository = repository;
  }

  /**
   * Appends one record, taking the source address from the current request when available.
   *
   * @param actor acting username or subject
   * @param action event kind
   * @param targetType affected entity type
   * @param targetId affected entity identifier
   * @param outcome operation outcome
   * @param detail free-form detail; never include passwords or tokens
   */
  @Transactional
  public void record(
      String actor,
      AuditAction action,
      String targetType,
      String targetId,
      AuditOutcome outcome,
      String detail) {
    AuditLog entry = new AuditLog();
    entry.setActor(truncate(actor, 200));
    entry.setAction(action.name());
    entry.setTargetType(truncate(targetType, 50));
    entry.setTargetId(truncate(targetId, 200));
    entry.setOutcome(outcome.name());
    entry.setIpAddress(truncate(currentIpAddress(), 100));
    entry.setDetail(truncate(detail, 2000));
    repository.save(entry);
  }

  private static String currentIpAddress() {
    RequestAttributes attributes = RequestContextHolder.getRequestAttributes();
    if (!(attributes instanceof ServletRequestAttributes servletAttributes)) {
      return null;
    }
    HttpServletRequest request = servletAttributes.getRequest();
    String forwarded = request.getHeader("X-Forwarded-For");
    if (forwarded != null && !forwarded.isBlank()) {
      return forwarded.split(",")[0].trim();
    }
    return request.getRemoteAddr();
  }

  private static String truncate(String value, int maxLength) {
    if (value == null) {
      return null;
    }
    return value.length() <= maxLength ? value : value.substring(0, maxLength);
  }
}
