package com.dsh.auth.enterprise;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** One client installation that heartbeats to the deployment. */
@Entity
@Table(name = "client_devices")
public class ClientDevice {

  @Id private UUID id;

  @Column(name = "user_id", nullable = false)
  private UUID userId;

  @Column(name = "device_id", nullable = false, length = 200)
  private String deviceId;

  @Column(name = "device_name", length = 200)
  private String deviceName;

  @Column(length = 40)
  private String platform;

  @Column(length = 40)
  private String arch;

  @Column(name = "app_version", length = 80)
  private String appVersion;

  /** Last policy version the client acknowledged; a different current version leaves the client behind. */
  @Column(name = "policy_version", length = 80)
  private String policyVersion;

  @Column(name = "first_seen_at", nullable = false, updatable = false)
  private Instant firstSeenAt;

  @Column(name = "last_seen_at", nullable = false)
  private Instant lastSeenAt;

  /** Set when an administrator revokes this installation; null while the installation stays admitted. */
  @Column(name = "revoked_at")
  private Instant revokedAt;

  /** Creates an empty device row for JPA. */
  public ClientDevice() {}

  /**
   * Returns when an administrator revoked this installation.
   *
   * @return revocation time, or null while admitted
   */
  public Instant getRevokedAt() {
    return revokedAt;
  }

  /**
   * Sets when this installation was revoked.
   *
   * @param revokedAt revocation time, or null to admit the installation again
   */
  public void setRevokedAt(Instant revokedAt) {
    this.revokedAt = revokedAt;
  }

  /**
   * Returns the row identifier.
   *
   * @return row UUID
   */
  public UUID getId() {
    return id;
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
   * Returns the human-readable device name.
   *
   * @return device name, or null while unreported
   */
  public String getDeviceName() {
    return deviceName;
  }

  /**
   * Sets the human-readable device name.
   *
   * @param deviceName device name, or null to clear
   */
  public void setDeviceName(String deviceName) {
    this.deviceName = deviceName;
  }

  /**
   * Returns the reported operating-system family.
   *
   * @return platform label, or null while unreported
   */
  public String getPlatform() {
    return platform;
  }

  /**
   * Sets the reported operating-system family.
   *
   * @param platform platform label, or null to clear
   */
  public void setPlatform(String platform) {
    this.platform = platform;
  }

  /**
   * Returns the reported processor architecture.
   *
   * @return architecture label, or null while unreported
   */
  public String getArch() {
    return arch;
  }

  /**
   * Sets the reported processor architecture.
   *
   * @param arch architecture label, or null to clear
   */
  public void setArch(String arch) {
    this.arch = arch;
  }

  /**
   * Returns the reported client application version.
   *
   * @return application version, or null while unreported
   */
  public String getAppVersion() {
    return appVersion;
  }

  /**
   * Sets the reported client application version.
   *
   * @param appVersion application version, or null to clear
   */
  public void setAppVersion(String appVersion) {
    this.appVersion = appVersion;
  }

  /**
   * Returns the last acknowledged policy version.
   *
   * @return acknowledged policy version, or null while unreported
   */
  public String getPolicyVersion() {
    return policyVersion;
  }

  /**
   * Sets the last acknowledged policy version.
   *
   * @param policyVersion acknowledged policy version, or null to clear
   */
  public void setPolicyVersion(String policyVersion) {
    this.policyVersion = policyVersion;
  }

  /**
   * Returns the first heartbeat time.
   *
   * @return first heartbeat time
   */
  public Instant getFirstSeenAt() {
    return firstSeenAt;
  }

  /**
   * Sets the first heartbeat time.
   *
   * @param firstSeenAt first heartbeat time
   */
  public void setFirstSeenAt(Instant firstSeenAt) {
    this.firstSeenAt = firstSeenAt;
  }

  /**
   * Returns the latest heartbeat time.
   *
   * @return latest heartbeat time
   */
  public Instant getLastSeenAt() {
    return lastSeenAt;
  }

  /**
   * Sets the latest heartbeat time.
   *
   * @param lastSeenAt latest heartbeat time
   */
  public void setLastSeenAt(Instant lastSeenAt) {
    this.lastSeenAt = lastSeenAt;
  }

  @PrePersist
  void onCreate() {
    if (id == null) {
      id = UUID.randomUUID();
    }
  }
}
