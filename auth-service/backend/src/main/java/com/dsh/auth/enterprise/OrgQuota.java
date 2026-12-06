package com.dsh.auth.enterprise;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;

/** Monthly allowance applied to every member of one department without an explicit quota. */
@Entity
@Table(name = "org_quotas")
public class OrgQuota {

  @Id
  @Column(length = 120)
  private String department;

  @Column(name = "monthly_tokens", nullable = false)
  private long monthlyTokens;

  @Column(name = "monthly_cost", nullable = false, precision = 14, scale = 2)
  private BigDecimal monthlyCost;

  @Column(name = "over_limit_action", nullable = false, length = 20)
  private String overLimitAction;

  @Column(name = "degrade_model", length = 120)
  private String degradeModel;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  /** Creates an empty row for JPA. */
  public OrgQuota() {}

  /**
   * Returns the department this allowance applies to.
   *
   * @return department name
   */
  public String getDepartment() {
    return department;
  }

  /**
   * Sets the department this allowance applies to.
   *
   * @param department department name
   */
  public void setDepartment(String department) {
    this.department = department;
  }

  /**
   * Returns the token allowance.
   *
   * @return monthly tokens
   */
  public long getMonthlyTokens() {
    return monthlyTokens;
  }

  /**
   * Sets the token allowance.
   *
   * @param monthlyTokens monthly tokens
   */
  public void setMonthlyTokens(long monthlyTokens) {
    this.monthlyTokens = monthlyTokens;
  }

  /**
   * Returns the cost allowance.
   *
   * @return monthly cost
   */
  public BigDecimal getMonthlyCost() {
    return monthlyCost;
  }

  /**
   * Sets the cost allowance.
   *
   * @param monthlyCost monthly cost
   */
  public void setMonthlyCost(BigDecimal monthlyCost) {
    this.monthlyCost = monthlyCost;
  }

  /**
   * Returns the configured over-limit action.
   *
   * @return `WARN`, `BLOCK`, or `DEGRADE`
   */
  public String getOverLimitAction() {
    return overLimitAction;
  }

  /**
   * Sets the configured over-limit action.
   *
   * @param overLimitAction over-limit action
   */
  public void setOverLimitAction(String overLimitAction) {
    this.overLimitAction = overLimitAction;
  }

  /**
   * Returns the fallback model for the `DEGRADE` action.
   *
   * @return model id, or null when unset
   */
  public String getDegradeModel() {
    return degradeModel;
  }

  /**
   * Sets the fallback model for the `DEGRADE` action.
   *
   * @param degradeModel model id
   */
  public void setDegradeModel(String degradeModel) {
    this.degradeModel = degradeModel;
  }

  /**
   * Returns when this allowance last changed.
   *
   * @return update timestamp
   */
  public Instant getUpdatedAt() {
    return updatedAt;
  }

  /**
   * Sets when this allowance last changed.
   *
   * @param updatedAt update timestamp
   */
  public void setUpdatedAt(Instant updatedAt) {
    this.updatedAt = updatedAt;
  }
}
