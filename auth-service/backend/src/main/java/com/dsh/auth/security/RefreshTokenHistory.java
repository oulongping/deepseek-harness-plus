package com.dsh.auth.security;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

/** Hash of a rotated refresh token retained to detect replay of already-used tokens. */
@Entity
@Table(name = "oauth2_refresh_token_history")
public class RefreshTokenHistory {

  @Id
  @Column(name = "token_hash", length = 120)
  private String tokenHash;

  @Column(name = "authorization_id", nullable = false, length = 100)
  private String authorizationId;

  @Column(name = "principal_name", length = 200)
  private String principalName;

  @Column(name = "client_id", length = 100)
  private String clientId;

  @Column(name = "recorded_at", nullable = false)
  private Instant recordedAt;

  /** Creates an empty row for JPA. */
  public RefreshTokenHistory() {}

  /**
   * Creates a rotated-token record.
   *
   * @param tokenHash stored hash of the retired refresh token
   * @param authorizationId owning authorization row id
   * @param principalName account UUID used as authorization principal
   * @param clientId OAuth client id
   * @param recordedAt rotation time
   */
  public RefreshTokenHistory(
      String tokenHash,
      String authorizationId,
      String principalName,
      String clientId,
      Instant recordedAt) {
    this.tokenHash = tokenHash;
    this.authorizationId = authorizationId;
    this.principalName = principalName;
    this.clientId = clientId;
    this.recordedAt = recordedAt;
  }

  /** @return hash of the retired refresh token */
  public String getTokenHash() {
    return tokenHash;
  }

  /**
   * Sets the hash of the retired refresh token.
   *
   * @param tokenHash token hash
   */
  public void setTokenHash(String tokenHash) {
    this.tokenHash = tokenHash;
  }

  /** @return owning authorization row id */
  public String getAuthorizationId() {
    return authorizationId;
  }

  /**
   * Sets the owning authorization row id.
   *
   * @param authorizationId authorization row id
   */
  public void setAuthorizationId(String authorizationId) {
    this.authorizationId = authorizationId;
  }

  /** @return account UUID used as authorization principal */
  public String getPrincipalName() {
    return principalName;
  }

  /**
   * Sets the principal name.
   *
   * @param principalName account UUID
   */
  public void setPrincipalName(String principalName) {
    this.principalName = principalName;
  }

  /** @return OAuth client id */
  public String getClientId() {
    return clientId;
  }

  /**
   * Sets the OAuth client id.
   *
   * @param clientId client id
   */
  public void setClientId(String clientId) {
    this.clientId = clientId;
  }

  /** @return rotation time */
  public Instant getRecordedAt() {
    return recordedAt;
  }

  /**
   * Sets the rotation time.
   *
   * @param recordedAt rotation time
   */
  public void setRecordedAt(Instant recordedAt) {
    this.recordedAt = recordedAt;
  }
}
