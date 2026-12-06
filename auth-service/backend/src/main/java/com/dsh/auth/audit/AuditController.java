package com.dsh.auth.audit;

import com.dsh.auth.security.Actor;
import com.dsh.auth.web.ApiException;
import com.dsh.auth.web.PageResponse;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Read-only audit access for the admin console. */
@RestController
@RequestMapping("/api/admin/audit")
public class AuditController {

  private final AuditLogRepository repository;
  private final AuditService audit;

  /**
   * Creates the controller.
   *
   * @param repository audit persistence
   * @param audit audit writer used to record exports
   */
  public AuditController(AuditLogRepository repository, AuditService audit) {
    this.repository = repository;
    this.audit = audit;
  }

  /**
   * Lists audit records newest first.
   *
   * @param page zero-based page index
   * @param size page size, capped at 100
   * @param query text matched against actor, target, IP, and detail
   * @param action required action name, when filtering
   * @param outcome required outcome name, when filtering
   * @return one page of records
   */
  @GetMapping
  public PageResponse<AuditEntryResponse> list(
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size,
      @RequestParam(defaultValue = "") String query,
      @RequestParam(required = false) String action,
      @RequestParam(required = false) String outcome) {
    PageRequest pageable =
        PageRequest.of(
            Math.max(0, page),
            Math.min(Math.max(1, size), 100),
            Sort.by(Sort.Direction.DESC, "createdAt"));
    return PageResponse.from(
        repository.search(parseAction(action), parseOutcome(outcome), query.trim(), pageable),
        entry ->
            new AuditEntryResponse(
                entry.getId(),
                entry.getActor(),
                entry.getAction(),
                entry.getTargetType(),
                entry.getTargetId(),
                entry.getOutcome(),
                entry.getIpAddress(),
                entry.getDetail(),
                entry.getCreatedAt()));
  }

  /**
   * Exports audit records as UTF-8 CSV for spreadsheet review.
   *
   * @param query text matched against actor, target, IP, and detail
   * @param action required action name, when filtering
   * @param outcome required outcome name, when filtering
   * @return CSV attachment capped at the newest 5000 matching records
   */
  @GetMapping("/export")
  public ResponseEntity<byte[]> export(
      JwtAuthenticationToken authentication,
      @RequestParam(defaultValue = "") String query,
      @RequestParam(required = false) String action,
      @RequestParam(required = false) String outcome) {
    List<AuditLog> entries =
        repository
            .search(
                parseAction(action),
                parseOutcome(outcome),
                query.trim(),
                PageRequest.of(0, 5000))
            .getContent();
    StringBuilder csv = new StringBuilder("\uFEFF");
    csv.append("time,actor,action,targetType,targetId,outcome,ipAddress,detail\n");
    for (AuditLog entry : entries) {
      csv.append(csvField(entry.getCreatedAt() == null ? "" : entry.getCreatedAt().toString()))
          .append(',')
          .append(csvField(entry.getActor()))
          .append(',')
          .append(csvField(entry.getAction()))
          .append(',')
          .append(csvField(entry.getTargetType()))
          .append(',')
          .append(csvField(entry.getTargetId()))
          .append(',')
          .append(csvField(entry.getOutcome()))
          .append(',')
          .append(csvField(entry.getIpAddress()))
          .append(',')
          .append(csvField(entry.getDetail()))
          .append('\n');
    }
    audit.record(
        Actor.from(authentication).name(),
        AuditAction.AUDIT_EXPORTED,
        "AUDIT",
        null,
        AuditOutcome.SUCCESS,
        "rows=" + entries.size());
    return ResponseEntity.ok()
        .header(
            HttpHeaders.CONTENT_DISPOSITION,
            ContentDisposition.attachment().filename("audit.csv").build().toString())
        .contentType(new MediaType("text", "csv", StandardCharsets.UTF_8))
        .body(csv.toString().getBytes(StandardCharsets.UTF_8));
  }

  /** @param value - optional action name. @returns the validated action name, or null to accept every action. */
  private static String parseAction(String value) {
    if (value == null || value.isBlank()) {
      return null;
    }
    String normalized = value.trim().toUpperCase(Locale.ROOT);
    try {
      AuditAction.valueOf(normalized);
      return normalized;
    } catch (IllegalArgumentException unknown) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_AUDIT_ACTION", "审计动作筛选无效");
    }
  }

  /** @param value - optional outcome name. @returns the validated outcome name, or null to accept every outcome. */
  private static String parseOutcome(String value) {
    if (value == null || value.isBlank()) {
      return null;
    }
    String normalized = value.trim().toUpperCase(Locale.ROOT);
    try {
      AuditOutcome.valueOf(normalized);
      return normalized;
    } catch (IllegalArgumentException unknown) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_AUDIT_OUTCOME", "审计结果筛选无效");
    }
  }

  private static String csvField(Object value) {
    if (value == null) {
      return "";
    }
    String text = value.toString();
    if (text.indexOf(',') < 0 && text.indexOf('"') < 0 && text.indexOf('\n') < 0) {
      return text;
    }
    return '"' + text.replace("\"", "\"\"") + '"';
  }
}
