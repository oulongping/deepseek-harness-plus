package com.dsh.auth.enterprise;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

/**
 * Upstream credential for one model provider. Values are written by the console and
 * only read by the server-side gateway; policy responses and the admin API never
 * return them.
 */
@Entity
@Table(name = "provider_credentials")
public class ProviderCredential {

  @Id
  @Column(name = "provider_id", length = 120)
  private String providerId;

  @Column(name = "api_key", nullable = false, length = 2000)
  private String apiKey;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  /** Creates an empty credential for JPA. */
  public ProviderCredential() {}

  /**
   * Returns the provider this credential belongs to.
   *
   * @return provider id
   */
  public String getProviderId() {
    return providerId;
  }

  /**
   * Sets the provider this credential belongs to.
   *
   * @param providerId provider id
   */
  public void setProviderId(String providerId) {
    this.providerId = providerId;
  }

  /**
   * Returns the upstream credential value.
   *
   * @return provider API key
   */
  public String getApiKey() {
    return apiKey;
  }

  /**
   * Sets the upstream credential value.
   *
   * @param apiKey provider API key
   */
  public void setApiKey(String apiKey) {
    this.apiKey = apiKey;
  }

  /**
   * Returns when this credential last changed.
   *
   * @return update timestamp
   */
  public Instant getUpdatedAt() {
    return updatedAt;
  }

  /**
   * Sets when this credential last changed.
   *
   * @param updatedAt update timestamp
   */
  public void setUpdatedAt(Instant updatedAt) {
    this.updatedAt = updatedAt;
  }
}
