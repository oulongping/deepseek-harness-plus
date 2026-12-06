package com.dsh.auth.enterprise;

import java.io.Serializable;
import java.util.Objects;

/** Composite key of a team within one department. */
public class OrgTeamId implements Serializable {

  private String department;
  private String name;

  /** Creates an empty key for JPA. */
  public OrgTeamId() {}

  /**
   * Creates a team key.
   *
   * @param department department name
   * @param name team name
   */
  public OrgTeamId(String department, String name) {
    this.department = department;
    this.name = name;
  }

  /**
   * Returns the department name.
   *
   * @return department name
   */
  public String getDepartment() {
    return department;
  }

  /**
   * Sets the department name.
   *
   * @param department department name
   */
  public void setDepartment(String department) {
    this.department = department;
  }

  /**
   * Returns the team name.
   *
   * @return team name
   */
  public String getName() {
    return name;
  }

  /**
   * Sets the team name.
   *
   * @param name team name
   */
  public void setName(String name) {
    this.name = name;
  }

  @Override
  public boolean equals(Object other) {
    if (this == other) {
      return true;
    }
    if (!(other instanceof OrgTeamId key)) {
      return false;
    }
    return Objects.equals(department, key.department) && Objects.equals(name, key.name);
  }

  @Override
  public int hashCode() {
    return Objects.hash(department, name);
  }
}
