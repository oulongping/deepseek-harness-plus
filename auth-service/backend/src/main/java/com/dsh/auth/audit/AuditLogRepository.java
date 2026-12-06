package com.dsh.auth.audit;

import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

/** Persistence for security and administration records. */
public interface AuditLogRepository extends JpaRepository<AuditLog, UUID> {

  /**
   * Lists records newest first.
   *
   * @param pageable page request
   * @return a page of records
   */
  Page<AuditLog> findAllByOrderByCreatedAtDesc(Pageable pageable);
}
