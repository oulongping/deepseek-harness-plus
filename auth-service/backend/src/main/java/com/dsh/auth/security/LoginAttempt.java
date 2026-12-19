package com.dsh.auth.security;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

/**
 * Persisted sign-in failure state for one normalized account name. Rows survive restarts so
 * lockouts cannot be reset by restarting the service.
 */
@Entity
@Table(name = "login_attempts")
public class LoginAttempt {

  @Id
  @Column(name = "username", length = 200)
  private String username;

  @Column(name = "failure_count", nullable = false)
  private int failureCount;

  @Column(name = "first_failure_at", nullable = false)
  private Instant firstFailureAt;

  @Column(name = "locked_until")
  private Instant lockedUntil;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  /** Creates an empty row for JPA. */
  public LoginAttempt() {}

  /**
   * Creates a failure row.
   *
   * @param username normalized account name
   * @param failureCount failures recorded in the current window
   * @param firstFailureAt start of the counting window
   * @param lockedUntil lockout expiry, or {@code null} when not locked
   * @param updatedAt last change
   */
  public LoginAttempt(
      String username,
      int failureCount,
      Instant firstFailureAt,
      Instant lockedUntil,
      Instant updatedAt) {
    this.username = username;
    this.failureCount = failureCount;
    this.firstFailureAt = firstFailureAt;
    this.lockedUntil = lockedUntil;
    this.updatedAt = updatedAt;
  }

  /**
   * Returns the normalized account name.
   *
   * @return account name
   */
  public String getUsername() {
    return username;
  }

  /**
   * Sets the normalized account name.
   *
   * @param username account name
   */
  public void setUsername(String username) {
    this.username = username;
  }

  /**
   * Returns the failures recorded in the current window.
   *
   * @return failure count
   */
  public int getFailureCount() {
    return failureCount;
  }

  /**
   * Sets the failures recorded in the current window.
   *
   * @param failureCount failure count
   */
  public void setFailureCount(int failureCount) {
    this.failureCount = failureCount;
  }

  /**
   * Returns the start of the counting window.
   *
   * @return window start
   */
  public Instant getFirstFailureAt() {
    return firstFailureAt;
  }

  /**
   * Sets the start of the counting window.
   *
   * @param firstFailureAt window start
   */
  public void setFirstFailureAt(Instant firstFailureAt) {
    this.firstFailureAt = firstFailureAt;
  }

  /**
   * Returns when the lockout ends, or {@code null} when not locked.
   *
   * @return lockout expiry
   */
  public Instant getLockedUntil() {
    return lockedUntil;
  }

  /**
   * Sets when the lockout ends.
   *
   * @param lockedUntil lockout expiry
   */
  public void setLockedUntil(Instant lockedUntil) {
    this.lockedUntil = lockedUntil;
  }

  /**
   * Returns the last change timestamp.
   *
   * @return update timestamp
   */
  public Instant getUpdatedAt() {
    return updatedAt;
  }

  /**
   * Sets the last change timestamp.
   *
   * @param updatedAt update timestamp
   */
  public void setUpdatedAt(Instant updatedAt) {
    this.updatedAt = updatedAt;
  }
}
