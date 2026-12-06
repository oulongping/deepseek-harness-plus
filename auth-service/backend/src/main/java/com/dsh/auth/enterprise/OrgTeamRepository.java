package com.dsh.auth.enterprise;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

/** Persistence of teams registered inside departments. */
public interface OrgTeamRepository extends JpaRepository<OrgTeam, OrgTeamId> {

  /**
   * Returns every team in department and name order.
   *
   * @return ordered teams
   */
  List<OrgTeam> findAllByOrderByDepartmentAscNameAsc();

  /**
   * Returns the teams of one department.
   *
   * @param department department name
   * @return teams ordered by name
   */
  List<OrgTeam> findByDepartmentOrderByNameAsc(String department);

  /**
   * Removes every team of one department.
   *
   * @param department department name
   */
  void deleteByDepartment(String department);
}
