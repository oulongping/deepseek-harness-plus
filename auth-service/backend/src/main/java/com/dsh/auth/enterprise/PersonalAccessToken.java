package com.dsh.auth.enterprise;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** One long-lived personal access token used by CLI and script clients. */
@Entity
@Table(name = "personal_access_tokens")
public class PersonalAccessToken {

  @Id
  @GeneratedValue(strategy = GenerationType.UUID)
  private UUID id;

  @Column(name = "user_id", nullable = false)
  private UUID userId;

  @Column(nullable = false, length = 120)
  private String name;

  @Column(name = "token_prefix", nullable = false, length = 16)
  private String tokenPrefix;

  @Column(name = "token_hash", nullable = false, unique = true, length = 64)
  private String tokenHash;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  @Column(name = "expires_at")
  private Instant expiresAt;

  @Column(name = "last_used_at")
  private Instant lastUsedAt;

  @Column(name = "revoked_at")
  private Instant revokedAt;

  /** Creates an empty token row for JPA. */
  public PersonalAccessToken() {}

  /**
   * Returns the row identifier.
   *
   * @return token row UUID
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
   * Returns the administrator-visible token label.
   *
   * @return token name
   */
  public String getName() {
    return name;
  }

  /**
   * Sets the token label.
   *
   * @param name token name
   */
  public void setName(String name) {
    this.name = name;
  }

  /**
   * Returns the public token prefix used for recognition.
   *
   * @return token prefix
   */
  public String getTokenPrefix() {
    return tokenPrefix;
  }

  /**
   * Sets the public token prefix.
   *
   * @param tokenPrefix token prefix
   */
  public void setTokenPrefix(String tokenPrefix) {
    this.tokenPrefix = tokenPrefix;
  }

  /**
   * Returns the SHA-256 hex digest of the full token.
   *
   * @return token hash
   */
  public String getTokenHash() {
    return tokenHash;
  }

  /**
   * Sets the token hash.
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
   * Returns when the token expires, if ever.
   *
   * @return expiry time, or null for a non-expiring token
   */
  public Instant getExpiresAt() {
    return expiresAt;
  }

  /**
   * Sets the token expiry.
   *
   * @param expiresAt expiry time, or null for no expiry
   */
  public void setExpiresAt(Instant expiresAt) {
    this.expiresAt = expiresAt;
  }

  /**
   * Returns the last authenticated use.
   *
   * @return last use time, or null before first use
   */
  public Instant getLastUsedAt() {
    return lastUsedAt;
  }

  /**
   * Sets the last authenticated use.
   *
   * @param lastUsedAt last use time
   */
  public void setLastUsedAt(Instant lastUsedAt) {
    this.lastUsedAt = lastUsedAt;
  }

  /**
   * Returns when the token was revoked.
   *
   * @return revocation time, or null while active
   */
  public Instant getRevokedAt() {
    return revokedAt;
  }

  /**
   * Sets when the token was revoked.
   *
   * @param revokedAt revocation time
   */
  public void setRevokedAt(Instant revokedAt) {
    this.revokedAt = revokedAt;
  }
}
