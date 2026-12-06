package com.dsh.auth.enterprise;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

/** A department registered by an administrator, including departments without members yet. */
@Entity
@Table(name = "org_departments")
public class OrgDepartment {

  @Id
  @Column(length = 120)
  private String name;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  /** Creates an empty department for JPA. */
  public OrgDepartment() {}

  /**
   * Creates a department.
   *
   * @param name department name
   * @param createdAt creation timestamp
   */
  public OrgDepartment(String name, Instant createdAt) {
    this.name = name;
    this.createdAt = createdAt;
  }

  /**
   * Returns the department name.
   *
   * @return department name
   */
  public String getName() {
    return name;
  }

  /**
   * Sets the department name.
   *
   * @param name department name
   */
  public void setName(String name) {
    this.name = name;
  }

  /**
   * Returns when the department was registered.
   *
   * @return creation timestamp
   */
  public Instant getCreatedAt() {
    return createdAt;
  }

  /**
   * Sets when the department was registered.
   *
   * @param createdAt creation timestamp
   */
  public void setCreatedAt(Instant createdAt) {
    this.createdAt = createdAt;
  }
}
