package com.dsh.auth.enterprise;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** Call count one client installation recorded for one plugin or skill package and day. */
@Entity
@Table(name = "client_plugin_calls")
public class ClientPluginCall {

  @Id private UUID id;

  @Column(name = "user_id", nullable = false)
  private UUID userId;

  @Column(name = "device_id", nullable = false, length = 200)
  private String deviceId;

  @Column(name = "plugin_name", nullable = false, length = 200)
  private String pluginName;

  @Column(name = "usage_date", nullable = false)
  private LocalDate usageDate;

  @Column(nullable = false)
  private long calls;

  @Column(name = "reported_at", nullable = false)
  private Instant reportedAt;

  /** Creates an empty row for JPA. */
  public ClientPluginCall() {}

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
   * Returns the package name of the called plugin or skill.
   *
   * @return package name
   */
  public String getPluginName() {
    return pluginName;
  }

  /**
   * Sets the package name of the called plugin or skill.
   *
   * @param pluginName package name
   */
  public void setPluginName(String pluginName) {
    this.pluginName = pluginName;
  }

  /**
   * Returns the UTC day these calls were counted for.
   *
   * @return usage date
   */
  public LocalDate getUsageDate() {
    return usageDate;
  }

  /**
   * Sets the UTC day these calls were counted for.
   *
   * @param usageDate usage date
   */
  public void setUsageDate(LocalDate usageDate) {
    this.usageDate = usageDate;
  }

  /**
   * Returns the cumulative calls recorded for the day on that installation.
   *
   * @return call count
   */
  public long getCalls() {
    return calls;
  }

  /**
   * Sets the cumulative calls recorded for the day on that installation.
   *
   * @param calls call count
   */
  public void setCalls(long calls) {
    this.calls = calls;
  }

  /**
   * Returns the last time the installation reported this row.
   *
   * @return report time
   */
  public Instant getReportedAt() {
    return reportedAt;
  }

  /**
   * Sets the last time the installation reported this row.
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
