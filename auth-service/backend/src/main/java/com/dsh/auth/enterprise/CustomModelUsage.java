package com.dsh.auth.enterprise;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** Local usage one client recorded for one custom model and day. */
@Entity
@Table(name = "custom_model_usage")
public class CustomModelUsage {

  @Id private UUID id;

  @Column(name = "user_id", nullable = false)
  private UUID userId;

  @Column(name = "device_id", nullable = false, length = 200)
  private String deviceId;

  @Column(nullable = false, length = 200)
  private String model;

  @Column(name = "usage_date", nullable = false)
  private LocalDate usageDate;

  @Column(name = "local_tokens", nullable = false)
  private long localTokens;

  @Column(name = "local_requests", nullable = false)
  private int localRequests;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  /** Creates an empty record for JPA and the usage service. */
  public CustomModelUsage() {}

  /** @return record UUID. */
  public UUID getId() {
    return id;
  }

  /** @param id record UUID. */
  public void setId(UUID id) {
    this.id = id;
  }

  /** @return reporting account UUID. */
  public UUID getUserId() {
    return userId;
  }

  /** @param userId reporting account UUID. */
  public void setUserId(UUID userId) {
    this.userId = userId;
  }

  /** @return reporting installation id. */
  public String getDeviceId() {
    return deviceId;
  }

  /** @param deviceId reporting installation id. */
  public void setDeviceId(String deviceId) {
    this.deviceId = deviceId;
  }

  /** @return model id. */
  public String getModel() {
    return model;
  }

  /** @param model model id. */
  public void setModel(String model) {
    this.model = model;
  }

  /** @return usage date. */
  public LocalDate getUsageDate() {
    return usageDate;
  }

  /** @param usageDate usage date. */
  public void setUsageDate(LocalDate usageDate) {
    this.usageDate = usageDate;
  }

  /** @return tokens the client recorded locally. */
  public long getLocalTokens() {
    return localTokens;
  }

  /** @param localTokens tokens the client recorded locally. */
  public void setLocalTokens(long localTokens) {
    this.localTokens = localTokens;
  }

  /** @return requests the client recorded locally. */
  public int getLocalRequests() {
    return localRequests;
  }

  /** @param localRequests requests the client recorded locally. */
  public void setLocalRequests(int localRequests) {
    this.localRequests = localRequests;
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
