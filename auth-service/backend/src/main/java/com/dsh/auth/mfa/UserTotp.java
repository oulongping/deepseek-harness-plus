package com.dsh.auth.mfa;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** TOTP enrollment of one account; the secret is encrypted when a credential key is configured. */
@Entity
@Table(name = "user_totp")
public class UserTotp {

  @Id
  @Column(name = "user_id")
  private UUID userId;

  @Column(nullable = false, length = 1000)
  private String secret;

  @Column(nullable = false)
  private boolean enabled;

  @Column(name = "last_used_step")
  private Long lastUsedStep;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "confirmed_at")
  private Instant confirmedAt;

  /** Creates an empty row for JPA. */
  public UserTotp() {}

  /**
   * Creates a pending TOTP enrollment.
   *
   * @param userId account UUID
   * @param secret stored secret
   * @param createdAt creation timestamp
   */
  public UserTotp(UUID userId, String secret, Instant createdAt) {
    this.userId = userId;
    this.secret = secret;
    this.createdAt = createdAt;
    this.enabled = false;
  }

  /** @return account UUID */
  public UUID getUserId() {
    return userId;
  }

  /**
   * Sets the account UUID.
   *
   * @param userId account UUID
   */
  public void setUserId(UUID userId) {
    this.userId = userId;
  }

  /** @return stored secret */
  public String getSecret() {
    return secret;
  }

  /**
   * Sets the stored secret.
   *
   * @param secret stored secret
   */
  public void setSecret(String secret) {
    this.secret = secret;
  }

  /** @return whether TOTP is enabled for sign-in */
  public boolean isEnabled() {
    return enabled;
  }

  /**
   * Sets whether TOTP is enabled.
   *
   * @param enabled enabled flag
   */
  public void setEnabled(boolean enabled) {
    this.enabled = enabled;
  }

  /** @return last accepted time step, or {@code null} */
  public Long getLastUsedStep() {
    return lastUsedStep;
  }

  /**
   * Sets the last accepted time step.
   *
   * @param lastUsedStep time step
   */
  public void setLastUsedStep(Long lastUsedStep) {
    this.lastUsedStep = lastUsedStep;
  }

  /** @return creation timestamp */
  public Instant getCreatedAt() {
    return createdAt;
  }

  /**
   * Sets the creation timestamp.
   *
   * @param createdAt creation timestamp
   */
  public void setCreatedAt(Instant createdAt) {
    this.createdAt = createdAt;
  }

  /** @return confirmation timestamp, or {@code null} */
  public Instant getConfirmedAt() {
    return confirmedAt;
  }

  /**
   * Sets the confirmation timestamp.
   *
   * @param confirmedAt confirmation timestamp
   */
  public void setConfirmedAt(Instant confirmedAt) {
    this.confirmedAt = confirmedAt;
  }
}
