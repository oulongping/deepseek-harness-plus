package com.dsh.auth.enterprise;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Persistence for uploaded plugin packages. */
public interface PluginArtifactRepository extends JpaRepository<PluginArtifact, UUID> {

  /**
   * Finds the package uploaded for one catalog entry.
   *
   * @param pluginId catalog entry UUID
   * @return the uploaded package, when any
   */
  Optional<PluginArtifact> findByPluginId(UUID pluginId);
}
