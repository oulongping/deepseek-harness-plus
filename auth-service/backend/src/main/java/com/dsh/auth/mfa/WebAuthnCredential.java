package com.dsh.auth.mfa;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** One registered WebAuthn authenticator belonging to an account. */
@Entity
@Table(name = "webauthn_credentials")
public class WebAuthnCredential {

  @Id
  private UUID id;

  @Column(name = "user_id", nullable = false)
  private UUID userId;

  @Column(name = "credential_id", nullable = false, unique = true, length = 1024)
  private String credentialId;

  @Column(name = "public_key", nullable = false, length = 2000)
  private String publicKey;

  @Column(nullable = false, length = 20)
  private String algorithm;

  @Column(name = "sign_count", nullable = false)
  private long signCount;

  @Column(length = 200)
  private String name;

  @Column(length = 200)
  private String transports;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "last_used_at")
  private Instant lastUsedAt;

  /** Creates an empty row for JPA. */
  public WebAuthnCredential() {}

  /**
   * Creates a registered credential.
   *
   * @param userId account UUID
   * @param credentialId base64url credential id
   * @param publicKey base64 X.509 public key
   * @param algorithm {@code ES256} or {@code RS256}
   * @param signCount signature counter
   * @param name operator-facing label
   * @param transports comma-separated transports
   * @param createdAt registration time
   */
  public WebAuthnCredential(
      UUID userId,
      String credentialId,
      String publicKey,
      String algorithm,
      long signCount,
      String name,
      String transports,
      Instant createdAt) {
    this.id = UUID.randomUUID();
    this.userId = userId;
    this.credentialId = credentialId;
    this.publicKey = publicKey;
    this.algorithm = algorithm;
    this.signCount = signCount;
    this.name = name;
    this.transports = transports;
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

  /** @return base64url credential id */
  public String getCredentialId() {
    return credentialId;
  }

  /**
   * Sets the credential id.
   *
   * @param credentialId base64url credential id
   */
  public void setCredentialId(String credentialId) {
    this.credentialId = credentialId;
  }

  /** @return base64 X.509 public key */
  public String getPublicKey() {
    return publicKey;
  }

  /**
   * Sets the public key.
   *
   * @param publicKey base64 X.509 public key
   */
  public void setPublicKey(String publicKey) {
    this.publicKey = publicKey;
  }

  /** @return signature algorithm */
  public String getAlgorithm() {
    return algorithm;
  }

  /**
   * Sets the signature algorithm.
   *
   * @param algorithm {@code ES256} or {@code RS256}
   */
  public void setAlgorithm(String algorithm) {
    this.algorithm = algorithm;
  }

  /** @return stored signature counter */
  public long getSignCount() {
    return signCount;
  }

  /**
   * Sets the signature counter.
   *
   * @param signCount signature counter
   */
  public void setSignCount(long signCount) {
    this.signCount = signCount;
  }

  /** @return operator-facing label */
  public String getName() {
    return name;
  }

  /**
   * Sets the label.
   *
   * @param name label
   */
  public void setName(String name) {
    this.name = name;
  }

  /** @return comma-separated transports */
  public String getTransports() {
    return transports;
  }

  /**
   * Sets the transports.
   *
   * @param transports comma-separated transports
   */
  public void setTransports(String transports) {
    this.transports = transports;
  }

  /** @return registration time */
  public Instant getCreatedAt() {
    return createdAt;
  }

  /**
   * Sets the registration time.
   *
   * @param createdAt registration time
   */
  public void setCreatedAt(Instant createdAt) {
    this.createdAt = createdAt;
  }

  /** @return last successful use time */
  public Instant getLastUsedAt() {
    return lastUsedAt;
  }

  /**
   * Sets the last successful use time.
   *
   * @param lastUsedAt last use time
   */
  public void setLastUsedAt(Instant lastUsedAt) {
    this.lastUsedAt = lastUsedAt;
  }
}
