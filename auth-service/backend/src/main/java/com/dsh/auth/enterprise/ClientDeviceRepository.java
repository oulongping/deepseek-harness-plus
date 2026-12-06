package com.dsh.auth.enterprise;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Persistence for client installations that heartbeat to the deployment. */
public interface ClientDeviceRepository extends JpaRepository<ClientDevice, UUID> {

  /**
   * Finds one account's installation.
   *
   * @param userId account UUID
   * @param deviceId installation identifier
   * @return the device, when that installation reported before
   */
  Optional<ClientDevice> findByUserIdAndDeviceId(UUID userId, String deviceId);

  /**
   * Lists every installation newest heartbeat first.
   *
   * @return device rows ordered by last heartbeat
   */
  List<ClientDevice> findAllByOrderByLastSeenAtDesc();
}
