package com.dsh.auth.mfa;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** One hashed single-use MFA recovery code. */
@Entity
@Table(name = "mfa_recovery_codes")
public class MfaRecoveryCode {

  @Id
  private UUID id;

  @Column(name = "user_id", nullable = false)
  private UUID userId;

  @Column(name = "code_hash", nullable = false, length = 128)
  private String codeHash;

  @Column(name = "used_at")
  private Instant usedAt;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  /** Creates an empty row for JPA. */
  public MfaRecoveryCode() {}

  /**
   * Creates an unused recovery code.
   *
   * @param userId account UUID
   * @param codeHash SHA-256 hex of the normalized code
   * @param createdAt creation time
   */
  public MfaRecoveryCode(UUID userId, String codeHash, Instant createdAt) {
    this.id = UUID.randomUUID();
    this.userId = userId;
    this.codeHash = codeHash;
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

  /** @return code hash */
  public String getCodeHash() {
    return codeHash;
  }

  /**
   * Sets the code hash.
   *
   * @param codeHash code hash
   */
  public void setCodeHash(String codeHash) {
    this.codeHash = codeHash;
  }

  /** @return use timestamp, or {@code null} */
  public Instant getUsedAt() {
    return usedAt;
  }

  /**
   * Sets the use timestamp.
   *
   * @param usedAt use timestamp
   */
  public void setUsedAt(Instant usedAt) {
    this.usedAt = usedAt;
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
