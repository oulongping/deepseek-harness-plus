package com.dsh.auth.enterprise;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import java.time.Instant;

/** One JSON enterprise policy document keyed by section name. */
@Entity
@Table(name = "enterprise_settings")
public class EnterpriseSetting {

  @Id
  @Column(name = "setting_key", length = 80)
  private String settingKey;

  @Column(name = "setting_value", nullable = false, length = 200000)
  private String settingValue;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  /** Creates an empty setting for JPA. */
  public EnterpriseSetting() {}

  /**
   * Creates a setting.
   *
   * @param settingKey section key
   * @param settingValue serialized JSON value
   */
  public EnterpriseSetting(String settingKey, String settingValue) {
    this.settingKey = settingKey;
    this.settingValue = settingValue;
    this.updatedAt = Instant.now();
  }

  /**
   * Returns the section key.
   *
   * @return section key
   */
  public String getSettingKey() {
    return settingKey;
  }

  /**
   * Sets the section key.
   *
   * @param settingKey section key
   */
  public void setSettingKey(String settingKey) {
    this.settingKey = settingKey;
  }

  /**
   * Returns the serialized JSON value.
   *
   * @return JSON value
   */
  public String getSettingValue() {
    return settingValue;
  }

  /**
   * Sets the serialized JSON value.
   *
   * @param settingValue JSON value
   */
  public void setSettingValue(String settingValue) {
    this.settingValue = settingValue;
  }

  /**
   * Returns the last-write time.
   *
   * @return update time
   */
  public Instant getUpdatedAt() {
    return updatedAt;
  }

  /**
   * Sets the last-write time.
   *
   * @param updatedAt update time
   */
  public void setUpdatedAt(Instant updatedAt) {
    this.updatedAt = updatedAt;
  }

  @PreUpdate
  void onUpdate() {
    this.updatedAt = Instant.now();
  }
}
