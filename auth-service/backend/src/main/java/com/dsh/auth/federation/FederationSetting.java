package com.dsh.auth.federation;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

/** Single-row JSON override of the environment-provided federation settings. */
@Entity
@Table(name = "federation_settings")
public class FederationSetting {

  @Id
  private Integer id;

  @Column(nullable = false, columnDefinition = "TEXT")
  private String payload;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  /** Creates an empty row for JPA. */
  public FederationSetting() {}

  /**
   * Returns the fixed row identifier.
   *
   * @return row id
   */
  public Integer getId() {
    return id;
  }

  /**
   * Sets the fixed row identifier.
   *
   * @param id row id
   */
  public void setId(Integer id) {
    this.id = id;
  }

  /**
   * Returns the serialized federation settings.
   *
   * @return JSON payload
   */
  public String getPayload() {
    return payload;
  }

  /**
   * Sets the serialized federation settings.
   *
   * @param payload JSON payload
   */
  public void setPayload(String payload) {
    this.payload = payload;
  }

  /**
   * Returns when the override was last saved.
   *
   * @return save time
   */
  public Instant getUpdatedAt() {
    return updatedAt;
  }

  /**
   * Sets when the override was last saved.
   *
   * @param updatedAt save time
   */
  public void setUpdatedAt(Instant updatedAt) {
    this.updatedAt = updatedAt;
  }
}
