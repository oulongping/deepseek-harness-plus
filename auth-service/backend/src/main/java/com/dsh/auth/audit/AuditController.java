package com.dsh.auth.audit;

import com.dsh.auth.web.PageResponse;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Read-only audit access for the admin console. */
@RestController
@RequestMapping("/api/admin/audit")
public class AuditController {

  private final AuditLogRepository repository;

  /**
   * Creates the controller.
   *
   * @param repository audit persistence
   */
  public AuditController(AuditLogRepository repository) {
    this.repository = repository;
  }

  /**
   * Lists audit records newest first.
   *
   * @param page zero-based page index
   * @param size page size, capped at 100
   * @return one page of records
   */
  @GetMapping
  public PageResponse<AuditEntryResponse> list(
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size) {
    PageRequest pageable =
        PageRequest.of(
            Math.max(0, page),
            Math.min(Math.max(1, size), 100),
            Sort.by(Sort.Direction.DESC, "createdAt"));
    return PageResponse.from(
        repository.findAllByOrderByCreatedAtDesc(pageable),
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
}
