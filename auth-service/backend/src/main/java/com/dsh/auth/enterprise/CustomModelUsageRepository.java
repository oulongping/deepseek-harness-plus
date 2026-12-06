package com.dsh.auth.enterprise;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Persistence for client-recorded local usage of custom models. */
public interface CustomModelUsageRepository extends JpaRepository<CustomModelUsage, UUID> {

  /**
   * Finds one local-usage row.
   * @param userId reporting account UUID.
   * @param deviceId reporting installation id.
   * @param usageDate usage date.
   * @param model model id.
   * @return the matching row, when reported.
   */
  Optional<CustomModelUsage> findByUserIdAndDeviceIdAndUsageDateAndModel(
      UUID userId, String deviceId, LocalDate usageDate, String model);

  /**
   * Lists local-usage rows at or after a date.
   * @param from first included date.
   * @return matching rows.
   */
  List<CustomModelUsage> findByUsageDateGreaterThanEqual(LocalDate from);
}
