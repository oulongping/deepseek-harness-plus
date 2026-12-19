package com.dsh.auth.audit;

import com.dsh.auth.config.AuthProperties;
import jakarta.servlet.ServletRequest;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import java.time.Instant;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

/** Writes security and administration records. */
@Service
public class AuditService {

  private final AuditLogRepository repository;
  private final AuthProperties properties;
  private final ApplicationEventPublisher publisher;

  /**
   * Creates the audit service.
   *
   * @param repository audit persistence
   * @param properties deployment settings controlling proxy header trust
   * @param publisher in-process event publisher for audit webhook delivery
   */
  public AuditService(
      AuditLogRepository repository, AuthProperties properties, ApplicationEventPublisher publisher) {
    this.repository = repository;
    this.properties = properties;
    this.publisher = publisher;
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
    String ipAddress = truncate(currentIpAddress(), 100);
    entry.setIpAddress(ipAddress);
    entry.setDetail(truncate(detail, 2000));
    repository.save(entry);
    publisher.publishEvent(
        new AuditRecordedEvent(
            entry.getActor(),
            action,
            entry.getTargetType(),
            entry.getTargetId(),
            outcome,
            entry.getDetail(),
            ipAddress,
            Instant.now()));
  }

  private String currentIpAddress() {
    RequestAttributes attributes = RequestContextHolder.getRequestAttributes();
    if (!(attributes instanceof ServletRequestAttributes servletAttributes)) {
      return null;
    }
    HttpServletRequest original = unwrap(servletAttributes.getRequest());
    if (properties.trustForwardedFor()) {
      String forwarded = original.getHeader("X-Forwarded-For");
      if (forwarded != null && !forwarded.isBlank()) {
        return forwarded.split(",")[0].trim();
      }
    }
    return original.getRemoteAddr();
  }

  private static HttpServletRequest unwrap(HttpServletRequest request) {
    HttpServletRequest current = request;
    while (current instanceof HttpServletRequestWrapper wrapper) {
      ServletRequest inner = wrapper.getRequest();
      if (!(inner instanceof HttpServletRequest http) || inner == current) {
        break;
      }
      current = http;
    }
    return current;
  }

  private static String truncate(String value, int maxLength) {
    if (value == null) {
      return null;
    }
    return value.length() <= maxLength ? value : value.substring(0, maxLength);
  }
}
