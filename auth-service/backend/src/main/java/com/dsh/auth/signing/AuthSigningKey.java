package com.dsh.auth.signing;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

/** One persisted RSA signing key for access and ID tokens. */
@Entity
@Table(name = "auth_signing_keys")
public class AuthSigningKey {

  @Id
  @Column(name = "kid", length = 120, nullable = false)
  private String kid;

  @Column(name = "jwk", length = 8000, nullable = false)
  private String jwk;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  /** JPA constructor. */
  protected AuthSigningKey() {}

  /**
   * Creates one stored key row.
   *
   * @param kid key id
   * @param jwk serialized private JWK
   * @param createdAt insertion time
   */
  public AuthSigningKey(String kid, String jwk, Instant createdAt) {
    this.kid = kid;
    this.jwk = jwk;
    this.createdAt = createdAt;
  }

  /** @return the key id */
  public String getKid() {
    return kid;
  }

  /** @return the serialized private JWK */
  public String getJwk() {
    return jwk;
  }

  /** @return the insertion time */
  public Instant getCreatedAt() {
    return createdAt;
  }
}
