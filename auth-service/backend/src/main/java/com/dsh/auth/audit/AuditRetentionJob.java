package com.dsh.auth.audit;

import com.dsh.auth.enterprise.EnterpriseService;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Deletes audit records older than the retention configured in the management console. */
@Component
public class AuditRetentionJob {

  private static final Logger LOG = LoggerFactory.getLogger(AuditRetentionJob.class);

  private final AuditLogRepository repository;
  private final EnterpriseService enterprise;

  /**
   * Creates the retention job.
   *
   * @param repository audit persistence
   * @param enterprise enterprise policy source
   */
  public AuditRetentionJob(AuditLogRepository repository, EnterpriseService enterprise) {
    this.repository = repository;
    this.enterprise = enterprise;
  }

  /** Applies the configured retention once a day. */
  @Scheduled(cron = "0 30 3 * * *")
  @Transactional
  public void purgeExpiredRecords() {
    int retentionDays = enterprise.config().system().auditRetentionDays();
    if (retentionDays <= 0) {
      return;
    }
    Instant cutoff = Instant.now().minus(retentionDays, ChronoUnit.DAYS);
    long deleted = repository.deleteByCreatedAtBefore(cutoff);
    if (deleted > 0) {
      LOG.info("audit retention: deleted {} records older than {} days", deleted, retentionDays);
    }
  }
}
