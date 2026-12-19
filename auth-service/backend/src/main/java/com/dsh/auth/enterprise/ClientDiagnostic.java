package com.dsh.auth.enterprise;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** One sanitized diagnostics report uploaded by a signed-in DSH client. */
@Entity
@Table(name = "client_diagnostics")
public class ClientDiagnostic {

  @Id
  @GeneratedValue(strategy = GenerationType.UUID)
  private UUID id;

  @Column(name = "user_id", nullable = false)
  private UUID userId;

  @Column(name = "device_id", length = 200)
  private String deviceId;

  @Column(name = "device_name", length = 200)
  private String deviceName;

  @Column(length = 40)
  private String platform;

  @Column(length = 40)
  private String arch;

  @Column(name = "app_version", length = 80)
  private String appVersion;

  @Column(nullable = false, length = 40)
  private String kind;

  @Column(length = 2000)
  private String message;

  @Column(columnDefinition = "TEXT")
  private String detail;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  /** Creates an empty report for JPA. */
  public ClientDiagnostic() {}

  /**
   * Returns the report identifier.
   *
   * @return report UUID
   */
  public UUID getId() {
    return id;
  }

  /**
   * Returns the reporting account.
   *
   * @return account UUID
   */
  public UUID getUserId() {
    return userId;
  }

  /**
   * Sets the reporting account.
   *
   * @param userId account UUID
   */
  public void setUserId(UUID userId) {
    this.userId = userId;
  }

  /**
   * Returns the reporting installation identifier.
   *
   * @return device identifier, or null when absent
   */
  public String getDeviceId() {
    return deviceId;
  }

  /**
   * Sets the reporting installation identifier.
   *
   * @param deviceId device identifier
   */
  public void setDeviceId(String deviceId) {
    this.deviceId = deviceId;
  }

  /**
   * Returns the reporting device name.
   *
   * @return device name, or null when absent
   */
  public String getDeviceName() {
    return deviceName;
  }

  /**
   * Sets the reporting device name.
   *
   * @param deviceName device name
   */
  public void setDeviceName(String deviceName) {
    this.deviceName = deviceName;
  }

  /**
   * Returns the reported platform label.
   *
   * @return platform, or null when absent
   */
  public String getPlatform() {
    return platform;
  }

  /**
   * Sets the reported platform label.
   *
   * @param platform platform label
   */
  public void setPlatform(String platform) {
    this.platform = platform;
  }

  /**
   * Returns the reported architecture.
   *
   * @return architecture, or null when absent
   */
  public String getArch() {
    return arch;
  }

  /**
   * Sets the reported architecture.
   *
   * @param arch architecture label
   */
  public void setArch(String arch) {
    this.arch = arch;
  }

  /**
   * Returns the reported client version.
   *
   * @return client version, or null when absent
   */
  public String getAppVersion() {
    return appVersion;
  }

  /**
   * Sets the reported client version.
   *
   * @param appVersion client version
   */
  public void setAppVersion(String appVersion) {
    this.appVersion = appVersion;
  }

  /**
   * Returns the report kind.
   *
   * @return report kind such as {@code manual} or {@code crash}
   */
  public String getKind() {
    return kind;
  }

  /**
   * Sets the report kind.
   *
   * @param kind report kind
   */
  public void setKind(String kind) {
    this.kind = kind;
  }

  /**
   * Returns the short report message.
   *
   * @return message, or null when absent
   */
  public String getMessage() {
    return message;
  }

  /**
   * Sets the short report message.
   *
   * @param message report message
   */
  public void setMessage(String message) {
    this.message = message;
  }

  /**
   * Returns the sanitized diagnostic detail.
   *
   * @return detail payload, or null when absent
   */
  public String getDetail() {
    return detail;
  }

  /**
   * Sets the sanitized diagnostic detail.
   *
   * @param detail detail payload
   */
  public void setDetail(String detail) {
    this.detail = detail;
  }

  /**
   * Returns when the report was received.
   *
   * @return receipt time
   */
  public Instant getCreatedAt() {
    return createdAt;
  }

  /**
   * Sets when the report was received.
   *
   * @param createdAt receipt time
   */
  public void setCreatedAt(Instant createdAt) {
    this.createdAt = createdAt;
  }
}
