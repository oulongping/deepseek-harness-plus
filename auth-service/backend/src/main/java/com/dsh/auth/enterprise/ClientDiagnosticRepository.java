package com.dsh.auth.enterprise;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

/** Persistence for diagnostics reports uploaded by DSH clients. */
public interface ClientDiagnosticRepository extends JpaRepository<ClientDiagnostic, UUID> {

  /**
   * Lists reports newest first.
   *
   * @param pageable page request
   * @return one page of reports
   */
  Page<ClientDiagnostic> findAllByOrderByCreatedAtDesc(Pageable pageable);

  /**
   * Lists one account's reports newest first.
   *
   * @param userId account UUID
   * @param pageable page request
   * @return one page of reports
   */
  Page<ClientDiagnostic> findByUserIdOrderByCreatedAtDesc(UUID userId, Pageable pageable);

  /**
   * Lists reports of selected accounts newest first.
   *
   * @param userIds account UUIDs
   * @param pageable page request
   * @return one page of reports
   */
  Page<ClientDiagnostic> findByUserIdInOrderByCreatedAtDesc(List<UUID> userIds, Pageable pageable);

  /**
   * Lists one account's reports newest first.
   *
   * @param userId account UUID
   * @return matching reports
   */
  List<ClientDiagnostic> findByUserIdOrderByCreatedAtDesc(UUID userId);

  /**
   * Finds reports older than the retention cutoff.
   *
   * @param cutoff earliest receipt time to retain
   * @return stale reports
   */
  List<ClientDiagnostic> findByCreatedAtBefore(Instant cutoff);
}
