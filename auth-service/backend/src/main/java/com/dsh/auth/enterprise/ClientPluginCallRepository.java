package com.dsh.auth.enterprise;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Persistence for plugin and skill call counts reported by client installations. */
public interface ClientPluginCallRepository extends JpaRepository<ClientPluginCall, UUID> {

  /**
   * Finds one installation's row for a package and day.
   *
   * @param userId account UUID
   * @param deviceId installation identifier
   * @param pluginName package name
   * @param usageDate UTC day
   * @return matching row when the installation already reported this day
   */
  Optional<ClientPluginCall> findByUserIdAndDeviceIdAndPluginNameAndUsageDate(
      UUID userId, String deviceId, String pluginName, LocalDate usageDate);

  /**
   * Lists one installation's call rows.
   *
   * @param userId account UUID
   * @param deviceId installation identifier
   * @return call rows for that installation
   */
  List<ClientPluginCall> findByUserIdAndDeviceId(UUID userId, String deviceId);

  /**
   * Deletes one installation's call rows.
   *
   * @param userId account UUID
   * @param deviceId installation identifier
   */
  void deleteByUserIdAndDeviceId(UUID userId, String deviceId);
}
