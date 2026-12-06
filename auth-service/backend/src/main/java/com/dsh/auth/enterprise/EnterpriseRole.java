package com.dsh.auth.enterprise;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** One administrator-defined role with a permission list and a data scope. */
@Entity
@Table(name = "enterprise_roles")
public class EnterpriseRole {

  @Id private UUID id;

  @Column(nullable = false, unique = true, length = 80)
  private String name;

  @Column(nullable = false, length = 500)
  private String description;

  @Column(name = "data_scope", nullable = false, length = 20)
  private String dataScope;

  @Column(nullable = false, length = 2000)
  private String permissions;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  /** Creates an empty record for JPA and the role service. */
  public EnterpriseRole() {}

  /** @return role UUID. */
  public UUID getId() {
    return id;
  }

  /** @param id role UUID. */
  public void setId(UUID id) {
    this.id = id;
  }

  /** @return role name used in account role assignments. */
  public String getName() {
    return name;
  }

  /** @param name role name. */
  public void setName(String name) {
    this.name = name;
  }

  /** @return administrator-facing description. */
  public String getDescription() {
    return description;
  }

  /** @param description administrator-facing description. */
  public void setDescription(String description) {
    this.description = description;
  }

  /** @return data scope: {@code ALL}, {@code DEPARTMENT}, or {@code SELF}. */
  public String getDataScope() {
    return dataScope;
  }

  /** @param dataScope data scope. */
  public void setDataScope(String dataScope) {
    this.dataScope = dataScope;
  }

  /** @return comma-separated permission ids. */
  public String getPermissions() {
    return permissions;
  }

  /** @param permissions comma-separated permission ids. */
  public void setPermissions(String permissions) {
    this.permissions = permissions;
  }

  /** @return creation time. */
  public Instant getCreatedAt() {
    return createdAt;
  }

  /** @param createdAt creation time. */
  public void setCreatedAt(Instant createdAt) {
    this.createdAt = createdAt;
  }

  /** @return last update time. */
  public Instant getUpdatedAt() {
    return updatedAt;
  }

  /** @param updatedAt last update time. */
  public void setUpdatedAt(Instant updatedAt) {
    this.updatedAt = updatedAt;
  }
}
