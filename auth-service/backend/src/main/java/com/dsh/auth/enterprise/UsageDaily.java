package com.dsh.auth.enterprise;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** One account's reported model usage on one day. */
@Entity
@Table(name = "usage_daily")
public class UsageDaily {

  @Id private UUID id;

  @Column(name = "user_id", nullable = false)
  private UUID userId;

  @Column(nullable = false, length = 120)
  private String model;

  @Column(name = "usage_date", nullable = false)
  private LocalDate usageDate;

  @Column(name = "input_tokens", nullable = false)
  private long inputTokens;

  @Column(name = "output_tokens", nullable = false)
  private long outputTokens;

  @Column(nullable = false)
  private int requests;

  @Column(nullable = false, precision = 14, scale = 4)
  private BigDecimal cost;

  @Column(nullable = false, length = 40)
  private String source;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  /** Creates an empty usage row for JPA. */
  public UsageDaily() {}

  /**
   * Returns the row identifier.
   *
   * @return row UUID
   */
  public UUID getId() {
    return id;
  }

  /**
   * Sets the row identifier.
   *
   * @param id row UUID
   */
  public void setId(UUID id) {
    this.id = id;
  }

  /**
   * Returns the reporting account.
   *
   * @return account UUID
   */
  public UUID getUserId() {
    return userId;
  }

  /**
   * Sets the reporting account.
   *
   * @param userId account UUID
   */
  public void setUserId(UUID userId) {
    this.userId = userId;
  }

  /**
   * Returns the model id.
   *
   * @return model id
   */
  public String getModel() {
    return model;
  }

  /**
   * Sets the model id.
   *
   * @param model model id
   */
  public void setModel(String model) {
    this.model = model;
  }

  /**
   * Returns the usage date.
   *
   * @return usage date
   */
  public LocalDate getUsageDate() {
    return usageDate;
  }

  /**
   * Sets the usage date.
   *
   * @param usageDate usage date
   */
  public void setUsageDate(LocalDate usageDate) {
    this.usageDate = usageDate;
  }

  /**
   * Returns input tokens.
   *
   * @return input tokens
   */
  public long getInputTokens() {
    return inputTokens;
  }

  /**
   * Sets input tokens.
   *
   * @param inputTokens input tokens
   */
  public void setInputTokens(long inputTokens) {
    this.inputTokens = inputTokens;
  }

  /**
   * Returns output tokens.
   *
   * @return output tokens
   */
  public long getOutputTokens() {
    return outputTokens;
  }

  /**
   * Sets output tokens.
   *
   * @param outputTokens output tokens
   */
  public void setOutputTokens(long outputTokens) {
    this.outputTokens = outputTokens;
  }

  /**
   * Returns the request count.
   *
   * @return request count
   */
  public int getRequests() {
    return requests;
  }

  /**
   * Sets the request count.
   *
   * @param requests request count
   */
  public void setRequests(int requests) {
    this.requests = requests;
  }

  /**
   * Returns the reported cost.
   *
   * @return cost
   */
  public BigDecimal getCost() {
    return cost;
  }

  /**
   * Sets the reported cost.
   *
   * @param cost cost
   */
  public void setCost(BigDecimal cost) {
    this.cost = cost;
  }

  /**
   * Returns the usage source.
   *
   * @return source label
   */
  public String getSource() {
    return source;
  }

  /**
   * Sets the usage source.
   *
   * @param source source label
   */
  public void setSource(String source) {
    this.source = source;
  }

  /**
   * Returns the creation time.
   *
   * @return creation time
   */
  public Instant getCreatedAt() {
    return createdAt;
  }

  @PrePersist
  void onCreate() {
    if (id == null) {
      id = UUID.randomUUID();
    }
    createdAt = Instant.now();
  }
}
