package com.dsh.auth.enterprise;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

/** Persistence of published client releases for history and rollback. */
public interface UpdateReleaseRepository extends JpaRepository<UpdateRelease, java.util.UUID> {

  /**
   * Returns every recorded release newest first.
   *
   * @return releases in reverse creation order
   */
  List<UpdateRelease> findAllByOrderByCreatedAtDesc();
}
