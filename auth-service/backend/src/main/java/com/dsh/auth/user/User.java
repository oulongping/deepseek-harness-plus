package com.dsh.auth.user;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.UUID;

/**
 * A local account.
 *
 * <p>The UUID is the OIDC subject; {@code username} is only the sign-in name. At most one account
 * may bind a given {@code dshInstance}, which is what keeps a token for one DSH Host from being
 * accepted by another.
 */
@Entity
@Table(name = "users")
public class User {

  @Id
  @GeneratedValue(strategy = GenerationType.UUID)
  private UUID id;

  @Column(nullable = false, unique = true, length = 100)
  private String username;

  @Column(name = "password_hash", nullable = false, length = 255)
  private String passwordHash;

  @Column(name = "display_name", nullable = false, length = 200)
  private String displayName;

  @Column(length = 320)
  private String email;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, length = 20)
  private UserStatus status = UserStatus.ACTIVE;

  @ElementCollection(fetch = FetchType.EAGER)
  @CollectionTable(name = "user_roles", joinColumns = @JoinColumn(name = "user_id"))
  @Column(name = "role", nullable = false, length = 50)
  private Set<String> roles = new LinkedHashSet<>();

  @Column(name = "dsh_instance", unique = true, length = 200)
  private String dshInstance;

  @Column(name = "client_authorized", nullable = false)
  private boolean clientAuthorized;

  @Column(name = "host_url", length = 500)
  private String hostUrl;

  @Column(length = 120)
  private String department;

  @Column(length = 120)
  private String team;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  /** Creates an empty account for JPA and the initializer. */
  public User() {}

  /**
   * Returns the stable account identifier.
   *
   * @return account UUID
   */
  public UUID getId() {
    return id;
  }

  /**
   * Sets the account identifier; used by tests that seed rows directly.
   *
   * @param id account UUID
   */
  public void setId(UUID id) {
    this.id = id;
  }

  /**
   * Returns the normalized sign-in name.
   *
   * @return lower-case username
   */
  public String getUsername() {
    return username;
  }

  /**
   * Sets the normalized sign-in name.
   *
   * @param username lower-case username
   */
  public void setUsername(String username) {
    this.username = username;
  }

  /**
   * Returns whether this account may use the deployment client and models.
   *
   * @return {@code true} when an administrator granted client use
   */
  public boolean isClientAuthorized() {
    return clientAuthorized;
  }

  /**
   * Grants or revokes client use for this account.
   *
   * @param clientAuthorized whether the account may use the client
   */
  public void setClientAuthorized(boolean clientAuthorized) {
    this.clientAuthorized = clientAuthorized;
  }

  /**
   * Returns the encoded password.
   *
   * @return password hash with its encoder identifier
   */
  public String getPasswordHash() {
    return passwordHash;
  }

  /**
   * Sets the encoded password.
   *
   * @param passwordHash encoded password
   */
  public void setPasswordHash(String passwordHash) {
    this.passwordHash = passwordHash;
  }

  /**
   * Returns the display name.
   *
   * @return display name
   */
  public String getDisplayName() {
    return displayName;
  }

  /**
   * Sets the display name.
   *
   * @param displayName display name
   */
  public void setDisplayName(String displayName) {
    this.displayName = displayName;
  }

  /**
   * Returns the email address.
   *
   * @return email or {@code null}
   */
  public String getEmail() {
    return email;
  }

  /**
   * Sets the email address.
   *
   * @param email email or {@code null}
   */
  public void setEmail(String email) {
    this.email = email;
  }

  /**
   * Returns the account status.
   *
   * @return current status
   */
  public UserStatus getStatus() {
    return status;
  }

  /**
   * Sets the account status.
   *
   * @param status new status
   */
  public void setStatus(UserStatus status) {
    this.status = status;
  }

  /**
   * Returns the account roles.
   *
   * @return roles such as {@code USER} and {@code ADMIN}
   */
  public Set<String> getRoles() {
    return roles;
  }

  /**
   * Sets the account roles.
   *
   * @param roles role names
   */
  public void setRoles(Set<String> roles) {
    this.roles = roles;
  }

  /**
   * Returns the bound DSH instance identifier.
   *
   * @return instance identifier such as {@code dsh:instance-alice}, or {@code null}
   */
  public String getDshInstance() {
    return dshInstance;
  }

  /**
   * Sets the bound DSH instance identifier.
   *
   * @param dshInstance instance identifier or {@code null}
   */
  public void setDshInstance(String dshInstance) {
    this.dshInstance = dshInstance;
  }

  /**
   * Returns the DSH Host URL recorded for this account.
   *
   * @return host URL or {@code null}
   */
  public String getHostUrl() {
    return hostUrl;
  }

  /**
   * Sets the DSH Host URL recorded for this account.
   *
   * @param hostUrl host URL or {@code null}
   */
  public void setHostUrl(String hostUrl) {
    this.hostUrl = hostUrl;
  }

  /**
   * Returns the department label.
   *
   * @return department or {@code null}
   */
  public String getDepartment() {
    return department;
  }

  /**
   * Sets the department label.
   *
   * @param department department or {@code null}
   */
  public void setDepartment(String department) {
    this.department = department;
  }

  /**
   * Returns the team label.
   *
   * @return team or {@code null}
   */
  public String getTeam() {
    return team;
  }

  /**
   * Sets the team label.
   *
   * @param team team or {@code null}
   */
  public void setTeam(String team) {
    this.team = team;
  }

  /**
   * Returns the creation timestamp.
   *
   * @return creation time
   */
  public Instant getCreatedAt() {
    return createdAt;
  }

  /**
   * Returns the last-update timestamp.
   *
   * @return last update time
   */
  public Instant getUpdatedAt() {
    return updatedAt;
  }

  @PrePersist
  void onCreate() {
    Instant now = Instant.now();
    this.createdAt = now;
    this.updatedAt = now;
  }

  @PreUpdate
  void onUpdate() {
    this.updatedAt = Instant.now();
  }
}
