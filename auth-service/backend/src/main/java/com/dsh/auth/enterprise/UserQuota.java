package com.dsh.auth.enterprise;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/** Administrator-set monthly allowance for one account. */
@Entity
@Table(name = "user_quotas")
public class UserQuota {

  @Id
  @Column(name = "user_id")
  private UUID userId;

  @Column(name = "monthly_tokens", nullable = false)
  private long monthlyTokens;

  @Column(name = "monthly_cost", nullable = false, precision = 14, scale = 2)
  private BigDecimal monthlyCost;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  /** Creates an empty quota for JPA. */
  public UserQuota() {}

  /**
   * Returns the account identifier.
   *
   * @return account UUID
   */
  public UUID getUserId() {
    return userId;
  }

  /**
   * Sets the account identifier.
   *
   * @param userId account UUID
   */
  public void setUserId(UUID userId) {
    this.userId = userId;
  }

  /**
   * Returns the monthly token allowance.
   *
   * @return token allowance
   */
  public long getMonthlyTokens() {
    return monthlyTokens;
  }

  /**
   * Sets the monthly token allowance.
   *
   * @param monthlyTokens token allowance
   */
  public void setMonthlyTokens(long monthlyTokens) {
    this.monthlyTokens = monthlyTokens;
  }

  /**
   * Returns the monthly cost allowance.
   *
   * @return cost allowance
   */
  public BigDecimal getMonthlyCost() {
    return monthlyCost;
  }

  /**
   * Sets the monthly cost allowance.
   *
   * @param monthlyCost cost allowance
   */
  public void setMonthlyCost(BigDecimal monthlyCost) {
    this.monthlyCost = monthlyCost;
  }

  /**
   * Returns the last-update time.
   *
   * @return update time
   */
  public Instant getUpdatedAt() {
    return updatedAt;
  }

  /**
   * Sets the last-update time.
   *
   * @param updatedAt update time
   */
  public void setUpdatedAt(Instant updatedAt) {
    this.updatedAt = updatedAt;
  }
}
