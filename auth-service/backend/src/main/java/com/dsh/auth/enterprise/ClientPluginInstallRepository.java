package com.dsh.auth.enterprise;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Persistence for profile-installed plugins reported by client heartbeats. */
public interface ClientPluginInstallRepository extends JpaRepository<ClientPluginInstall, UUID> {

  /**
   * Lists one installation's reported plugins.
   *
   * @param userId account UUID
   * @param deviceId installation identifier
   * @return reported plugin rows for that installation
   */
  List<ClientPluginInstall> findByUserIdAndDeviceId(UUID userId, String deviceId);
}
