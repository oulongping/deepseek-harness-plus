package com.dsh.auth.enterprise;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

/** Persistence of administrator-maintained departments. */
public interface OrgDepartmentRepository extends JpaRepository<OrgDepartment, String> {

  /**
   * Returns departments in display order.
   *
   * @return departments ordered by name
   */
  List<OrgDepartment> findAllByOrderByNameAsc();
}
