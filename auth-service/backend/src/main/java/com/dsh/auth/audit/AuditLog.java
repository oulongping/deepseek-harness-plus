package com.dsh.auth.audit;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** One append-only security or administration record. */
@Entity
@Table(name = "audit_log")
public class AuditLog {

  @Id
  @GeneratedValue(strategy = GenerationType.UUID)
  private UUID id;

  @Column(nullable = false, length = 200)
  private String actor;

  @Column(nullable = false, length = 100)
  private String action;

  @Column(name = "target_type", length = 50)
  private String targetType;

  @Column(name = "target_id", length = 200)
  private String targetId;

  @Column(nullable = false, length = 20)
  private String outcome;

  @Column(name = "ip_address", length = 100)
  private String ipAddress;

  @Column(length = 2000)
  private String detail;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  /** Creates an empty record for JPA and the audit service. */
  public AuditLog() {}

  /**
   * Returns the record identifier.
   *
   * @return record UUID
   */
  public UUID getId() {
    return id;
  }

  /**
   * Returns the acting username, or a client or subject identifier when no account matched.
   *
   * @return actor label
   */
  public String getActor() {
    return actor;
  }

  /**
   * Sets the acting username.
   *
   * @param actor actor label
   */
  public void setActor(String actor) {
    this.actor = actor;
  }

  /**
   * Returns the event kind.
   *
   * @return action name
   */
  public String getAction() {
    return action;
  }

  /**
   * Sets the event kind.
   *
   * @param action action name
   */
  public void setAction(String action) {
    this.action = action;
  }

  /**
   * Returns the affected entity type.
   *
   * @return entity type such as {@code USER}
   */
  public String getTargetType() {
    return targetType;
  }

  /**
   * Sets the affected entity type.
   *
   * @param targetType entity type
   */
  public void setTargetType(String targetType) {
    this.targetType = targetType;
  }

  /**
   * Returns the affected entity identifier.
   *
   * @return entity identifier
   */
  public String getTargetId() {
    return targetId;
  }

  /**
   * Sets the affected entity identifier.
   *
   * @param targetId entity identifier
   */
  public void setTargetId(String targetId) {
    this.targetId = targetId;
  }

  /**
   * Returns the operation outcome.
   *
   * @return outcome name
   */
  public String getOutcome() {
    return outcome;
  }

  /**
   * Sets the operation outcome.
   *
   * @param outcome outcome name
   */
  public void setOutcome(String outcome) {
    this.outcome = outcome;
  }

  /**
   * Returns the source address.
   *
   * @return forwarded or remote address, or {@code null}
   */
  public String getIpAddress() {
    return ipAddress;
  }

  /**
   * Sets the source address.
   *
   * @param ipAddress source address
   */
  public void setIpAddress(String ipAddress) {
    this.ipAddress = ipAddress;
  }

  /**
   * Returns the free-form detail.
   *
   * @return detail text
   */
  public String getDetail() {
    return detail;
  }

  /**
   * Sets the free-form detail.
   *
   * @param detail detail text
   */
  public void setDetail(String detail) {
    this.detail = detail;
  }

  /**
   * Returns the event time.
   *
   * @return event time
   */
  public Instant getCreatedAt() {
    return createdAt;
  }

  /**
   * Sets the event time.
   *
   * @param createdAt event time
   */
  public void setCreatedAt(Instant createdAt) {
    this.createdAt = createdAt;
  }

  @PrePersist
  void onCreate() {
    if (this.createdAt == null) {
      this.createdAt = Instant.now();
    }
  }
}
