package com.dsh.auth.account;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** One single-use invitation or password-reset token stored only as a SHA-256 digest. */
@Entity
@Table(name = "account_action_tokens")
public class AccountActionToken {

  @Id
  @GeneratedValue(strategy = GenerationType.UUID)
  private UUID id;

  @Column(name = "user_id", nullable = false)
  private UUID userId;

  @Column(nullable = false, length = 20)
  private String purpose;

  @Column(name = "token_hash", nullable = false, unique = true, length = 64)
  private String tokenHash;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  @Column(name = "expires_at", nullable = false)
  private Instant expiresAt;

  @Column(name = "used_at")
  private Instant usedAt;

  /** Creates an empty token row for JPA. */
  public AccountActionToken() {}

  /**
   * Returns the row identifier.
   *
   * @return token row UUID
   */
  public UUID getId() {
    return id;
  }

  /**
   * Returns the target account.
   *
   * @return account UUID
   */
  public UUID getUserId() {
    return userId;
  }

  /**
   * Sets the target account.
   *
   * @param userId account UUID
   */
  public void setUserId(UUID userId) {
    this.userId = userId;
  }

  /**
   * Returns the token purpose.
   *
   * @return purpose such as {@code INVITE} or {@code PASSWORD_RESET}
   */
  public String getPurpose() {
    return purpose;
  }

  /**
   * Sets the token purpose.
   *
   * @param purpose token purpose
   */
  public void setPurpose(String purpose) {
    this.purpose = purpose;
  }

  /**
   * Returns the token digest.
   *
   * @return SHA-256 hex digest
   */
  public String getTokenHash() {
    return tokenHash;
  }

  /**
   * Sets the token digest.
   *
   * @param tokenHash SHA-256 hex digest
   */
  public void setTokenHash(String tokenHash) {
    this.tokenHash = tokenHash;
  }

  /**
   * Returns when the token was issued.
   *
   * @return issue time
   */
  public Instant getCreatedAt() {
    return createdAt;
  }

  /**
   * Sets when the token was issued.
   *
   * @param createdAt issue time
   */
  public void setCreatedAt(Instant createdAt) {
    this.createdAt = createdAt;
  }

  /**
   * Returns when the token expires.
   *
   * @return expiry time
   */
  public Instant getExpiresAt() {
    return expiresAt;
  }

  /**
   * Sets when the token expires.
   *
   * @param expiresAt expiry time
   */
  public void setExpiresAt(Instant expiresAt) {
    this.expiresAt = expiresAt;
  }

  /**
   * Returns when the token was consumed.
   *
   * @return consumption time, or null while unused
   */
  public Instant getUsedAt() {
    return usedAt;
  }

  /**
   * Sets when the token was consumed.
   *
   * @param usedAt consumption time
   */
  public void setUsedAt(Instant usedAt) {
    this.usedAt = usedAt;
  }
}
