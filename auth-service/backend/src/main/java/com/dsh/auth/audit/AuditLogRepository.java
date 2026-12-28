package com.dsh.auth.audit;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Persistence for security and administration records. */
public interface AuditLogRepository extends JpaRepository<AuditLog, UUID> {

  /**
   * Lists records newest first.
   *
   * @param pageable page request
   * @return a page of records
   */
  Page<AuditLog> findAllByOrderByCreatedAtDesc(Pageable pageable);

  /**
   * Searches records by actor, target, IP, or detail text with optional action and outcome filters.
   *
   * @param action required action, or null for every action
   * @param outcome required outcome, or null for every outcome
   * @param query text matched against actor, target id, IP, and detail; empty matches every record
   * @param pageable page request
   * @return matching records newest first
   */
  @Query(
      """
      select entry from AuditLog entry
      where (:action is null or entry.action = :action)
        and (:outcome is null or entry.outcome = :outcome)
        and (:query = '' or lower(entry.actor) like lower(concat('%', :query, '%'))
          or lower(entry.targetId) like lower(concat('%', :query, '%'))
          or lower(entry.ipAddress) like lower(concat('%', :query, '%'))
          or lower(entry.detail) like lower(concat('%', :query, '%')))
      order by entry.createdAt desc
      """)
  Page<AuditLog> search(
      @Param("action") String action,
      @Param("outcome") String outcome,
      @Param("query") String query,
      Pageable pageable);

  /**
   * Counts records created after an instant.
   *
   * @param after first included instant
   * @return matching record count
   */
  long countByCreatedAtAfter(Instant after);

  /**
   * Finds the newest record for one actor and action.
   *
   * @param actor acting username
   * @param action event kind
   * @return the newest matching record, when any
   */
  Optional<AuditLog> findFirstByActorAndActionOrderByCreatedAtDesc(String actor, String action);

  /**
   * Finds the newest timestamp of one action for every listed actor in a single query.
   *
   * @param action event kind
   * @param actors acting usernames
   * @return one projection per actor that has a matching record
   */
  @Query(
      """
      select entry.actor as actor, max(entry.createdAt) as lastAt
      from AuditLog entry
      where entry.action = :action and entry.actor in :actors
      group by entry.actor
      """)
  List<LastAction> findLatestByActionAndActors(
      @Param("action") String action, @Param("actors") Collection<String> actors);

  /** Projection of one actor's newest matching audit timestamp. */
  interface LastAction {
    /**
     * Returns the acting username.
     *
     * @return acting username
     */
    String getActor();

    /**
     * Returns the newest matching timestamp.
     *
     * @return newest timestamp
     */
    Instant getLastAt();
  }

  /**
   * Deletes records created before an instant.
   *
   * @param cutoff first excluded instant
   * @return number of deleted records
   */
  long deleteByCreatedAtBefore(Instant cutoff);
}
