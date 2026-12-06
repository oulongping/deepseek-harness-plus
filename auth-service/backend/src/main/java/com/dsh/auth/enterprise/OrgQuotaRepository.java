package com.dsh.auth.enterprise;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

/** Persistence of department-level monthly allowances. */
public interface OrgQuotaRepository extends JpaRepository<OrgQuota, String> {

  /**
   * Returns every department allowance in department order.
   *
   * @return ordered allowances
   */
  List<OrgQuota> findAllByOrderByDepartmentAsc();
}
