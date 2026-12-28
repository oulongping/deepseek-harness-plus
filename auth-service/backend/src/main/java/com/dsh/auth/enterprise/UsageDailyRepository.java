package com.dsh.auth.enterprise;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Persistence for reported daily usage. */
public interface UsageDailyRepository extends JpaRepository<UsageDaily, UUID> {

  /**
   * Lists usage on or after a date.
   *
   * @param from first included date
   * @return usage rows newest first
   */
  List<UsageDaily> findByUsageDateGreaterThanEqualOrderByUsageDateDesc(LocalDate from);

  /**
   * Lists usage between two inclusive dates.
   *
   * @param from first included date
   * @param to last included date
   * @return usage rows newest first
   */
  List<UsageDaily> findByUsageDateBetweenOrderByUsageDateDesc(LocalDate from, LocalDate to);

  /**
   * Lists usage for one account on or after a date.
   *
   * @param userId account UUID
   * @param from first included date
   * @return usage rows newest first
   */
  List<UsageDaily> findByUserIdAndUsageDateGreaterThanEqualOrderByUsageDateDesc(
      UUID userId, LocalDate from);

  /**
   * Deletes usage rows dated before a cutoff.
   *
   * @param cutoff first excluded date
   * @return number of deleted rows
   */
  long deleteByUsageDateBefore(LocalDate cutoff);
}
