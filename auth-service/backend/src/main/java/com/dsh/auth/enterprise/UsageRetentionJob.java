package com.dsh.auth.enterprise;

import java.time.LocalDate;
import java.time.ZoneOffset;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Deletes usage detail older than the retention configured in the management console. */
@Component
public class UsageRetentionJob {

  private static final Logger LOG = LoggerFactory.getLogger(UsageRetentionJob.class);

  private final UsageDailyRepository repository;
  private final EnterpriseService enterprise;

  /**
   * Creates the retention job.
   *
   * @param repository usage persistence
   * @param enterprise enterprise policy source
   */
  public UsageRetentionJob(UsageDailyRepository repository, EnterpriseService enterprise) {
    this.repository = repository;
    this.enterprise = enterprise;
  }

  /** Applies the configured retention once a day. */
  @Scheduled(cron = "0 40 3 * * *")
  @Transactional
  public void purgeExpiredUsage() {
    int retentionDays = enterprise.config().system().usageRetentionDays();
    if (retentionDays <= 0) {
      return;
    }
    LocalDate cutoff = LocalDate.now(ZoneOffset.UTC).minusDays(retentionDays);
    long deleted = repository.deleteByUsageDateBefore(cutoff);
    if (deleted > 0) {
      LOG.info("usage retention: deleted {} rows older than {} days", deleted, retentionDays);
    }
  }
}
