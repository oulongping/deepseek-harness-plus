package com.dsh.auth.enterprise;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Persistence for uploaded desktop installers. */
public interface DesktopUpdatePackageRepository extends JpaRepository<DesktopUpdatePackage, UUID> {

  /**
   * Lists every uploaded installer newest first.
   *
   * @return installer rows
   */
  List<DesktopUpdatePackage> findAllByOrderByUploadedAtDesc();

  /**
   * Finds the installer registered for one channel, version, and platform target.
   *
   * @param channel update channel
   * @param version release version
   * @param target platform target
   * @return matching installer
   */
  Optional<DesktopUpdatePackage> findByChannelIgnoreCaseAndVersionAndTarget(
      String channel, String version, String target);

  /**
   * Finds the newest installer uploaded for one channel and platform target.
   *
   * @param channel update channel
   * @param target platform target
   * @return newest installer
   */
  Optional<DesktopUpdatePackage> findFirstByChannelIgnoreCaseAndTargetOrderByUploadedAtDesc(
      String channel, String target);
}
