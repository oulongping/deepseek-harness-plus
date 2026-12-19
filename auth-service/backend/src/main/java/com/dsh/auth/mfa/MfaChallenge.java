package com.dsh.auth.mfa;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** Short-lived WebAuthn challenge bound to one account and flow kind. */
@Entity
@Table(name = "mfa_challenges")
public class MfaChallenge {

  @Id
  private UUID id;

  @Column(name = "user_id", nullable = false)
  private UUID userId;

  @Column(nullable = false, length = 40)
  private String kind;

  @Column(nullable = false, length = 200)
  private String challenge;

  @Column(name = "expires_at", nullable = false)
  private Instant expiresAt;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  /** Creates an empty row for JPA. */
  public MfaChallenge() {}

  /**
   * Creates a challenge.
   *
   * @param userId account UUID
   * @param kind flow kind
   * @param challenge base64url challenge
   * @param expiresAt expiry time
   * @param createdAt creation time
   */
  public MfaChallenge(
      UUID userId, String kind, String challenge, Instant expiresAt, Instant createdAt) {
    this.id = UUID.randomUUID();
    this.userId = userId;
    this.kind = kind;
    this.challenge = challenge;
    this.expiresAt = expiresAt;
    this.createdAt = createdAt;
  }

  /** @return row id */
  public UUID getId() {
    return id;
  }

  /**
   * Sets the row id.
   *
   * @param id row id
   */
  public void setId(UUID id) {
    this.id = id;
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

  /** @return flow kind */
  public String getKind() {
    return kind;
  }

  /**
   * Sets the flow kind.
   *
   * @param kind flow kind
   */
  public void setKind(String kind) {
    this.kind = kind;
  }

  /** @return challenge value */
  public String getChallenge() {
    return challenge;
  }

  /**
   * Sets the challenge value.
   *
   * @param challenge challenge value
   */
  public void setChallenge(String challenge) {
    this.challenge = challenge;
  }

  /** @return expiry time */
  public Instant getExpiresAt() {
    return expiresAt;
  }

  /**
   * Sets the expiry time.
   *
   * @param expiresAt expiry time
   */
  public void setExpiresAt(Instant expiresAt) {
    this.expiresAt = expiresAt;
  }

  /** @return creation time */
  public Instant getCreatedAt() {
    return createdAt;
  }

  /**
   * Sets the creation time.
   *
   * @param createdAt creation time
   */
  public void setCreatedAt(Instant createdAt) {
    this.createdAt = createdAt;
  }
}
