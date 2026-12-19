package com.dsh.auth.enterprise;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** One profile-installed plugin reported by a client installation's heartbeat. */
@Entity
@Table(name = "client_plugin_installs")
public class ClientPluginInstall {

  @Id private UUID id;

  @Column(name = "user_id", nullable = false)
  private UUID userId;

  @Column(name = "device_id", nullable = false, length = 200)
  private String deviceId;

  @Column(name = "plugin_name", nullable = false, length = 200)
  private String pluginName;

  @Column(name = "plugin_version", length = 80)
  private String pluginVersion;

  @Column(name = "reported_at", nullable = false)
  private Instant reportedAt;

  /** Creates an empty row for JPA. */
  public ClientPluginInstall() {}

  /**
   * Returns the row identifier.
   *
   * @return row UUID
   */
  public UUID getId() {
    return id;
  }

  /**
   * Sets the row identifier.
   *
   * @param id row UUID
   */
  public void setId(UUID id) {
    this.id = id;
  }

  /**
   * Returns the owning account.
   *
   * @return account UUID
   */
  public UUID getUserId() {
    return userId;
  }

  /**
   * Sets the owning account.
   *
   * @param userId account UUID
   */
  public void setUserId(UUID userId) {
    this.userId = userId;
  }

  /**
   * Returns the installation-owned device identifier.
   *
   * @return device identifier
   */
  public String getDeviceId() {
    return deviceId;
  }

  /**
   * Sets the installation-owned device identifier.
   *
   * @param deviceId device identifier
   */
  public void setDeviceId(String deviceId) {
    this.deviceId = deviceId;
  }

  /**
   * Returns the installed plugin's package name.
   *
   * @return package name
   */
  public String getPluginName() {
    return pluginName;
  }

  /**
   * Sets the installed plugin's package name.
   *
   * @param pluginName package name
   */
  public void setPluginName(String pluginName) {
    this.pluginName = pluginName;
  }

  /**
   * Returns the installed plugin version.
   *
   * @return version, or {@code null} when the client reported none
   */
  public String getPluginVersion() {
    return pluginVersion;
  }

  /**
   * Sets the installed plugin version.
   *
   * @param pluginVersion version, or {@code null} when the client reported none
   */
  public void setPluginVersion(String pluginVersion) {
    this.pluginVersion = pluginVersion;
  }

  /**
   * Returns when the installation last reported this plugin.
   *
   * @return report time
   */
  public Instant getReportedAt() {
    return reportedAt;
  }

  /**
   * Sets when the installation last reported this plugin.
   *
   * @param reportedAt report time
   */
  public void setReportedAt(Instant reportedAt) {
    this.reportedAt = reportedAt;
  }

  @PrePersist
  void onCreate() {
    if (id == null) {
      id = UUID.randomUUID();
    }
  }
}
