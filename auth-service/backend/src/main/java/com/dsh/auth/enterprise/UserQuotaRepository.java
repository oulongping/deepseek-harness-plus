package com.dsh.auth.enterprise;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Persistence for per-account monthly allowances. */
public interface UserQuotaRepository extends JpaRepository<UserQuota, UUID> {

  /**
   * Lists allowances.
   *
   * @return all allowances
   */
  List<UserQuota> findAll();
}
