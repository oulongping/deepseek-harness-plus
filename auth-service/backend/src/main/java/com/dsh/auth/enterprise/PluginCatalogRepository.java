package com.dsh.auth.enterprise;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Persistence for private-market catalog entries. */
public interface PluginCatalogRepository extends JpaRepository<PluginCatalogEntry, UUID> {

  /**
   * Lists entries newest first.
   *
   * @return all catalog entries
   */
  List<PluginCatalogEntry> findAllByOrderByCreatedAtDesc();

  /**
   * Lists entries in one publication state.
   *
   * @param status publication state
   * @return matching entries
   */
  List<PluginCatalogEntry> findByStatusOrderByCreatedAtDesc(PluginStatus status);

  /**
   * Finds one exact package version in one publication state.
   *
   * @param name package name
   * @param version package version
   * @param status publication state
   * @return the matching entry, when any
   */
  Optional<PluginCatalogEntry> findFirstByNameAndVersionAndStatus(
      String name, String version, PluginStatus status);

  /**
   * Lists entries one account submitted, newest first.
   *
   * @param submittedBy account name recorded on submission
   * @return matching entries
   */
  List<PluginCatalogEntry> findBySubmittedByOrderBySubmittedAtDesc(String submittedBy);
}
