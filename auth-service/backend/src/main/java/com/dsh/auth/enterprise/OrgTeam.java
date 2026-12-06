package com.dsh.auth.enterprise;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;
import java.time.Instant;

/** A team registered inside one department. */
@Entity
@Table(name = "org_teams")
@IdClass(OrgTeamId.class)
public class OrgTeam {

  @Id
  @Column(length = 120)
  private String department;

  @Id
  @Column(length = 120)
  private String name;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  /** Creates an empty team for JPA. */
  public OrgTeam() {}

  /**
   * Creates a team.
   *
   * @param department parent department
   * @param name team name
   * @param createdAt creation timestamp
   */
  public OrgTeam(String department, String name, Instant createdAt) {
    this.department = department;
    this.name = name;
    this.createdAt = createdAt;
  }

  /**
   * Returns the parent department.
   *
   * @return department name
   */
  public String getDepartment() {
    return department;
  }

  /**
   * Sets the parent department.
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

  /**
   * Returns when the team was registered.
   *
   * @return creation timestamp
   */
  public Instant getCreatedAt() {
    return createdAt;
  }

  /**
   * Sets when the team was registered.
   *
   * @param createdAt creation timestamp
   */
  public void setCreatedAt(Instant createdAt) {
    this.createdAt = createdAt;
  }
}
