package com.dsh.auth.enterprise;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** One published client release retained for the console's update history and rollback. */
@Entity
@Table(name = "update_releases")
public class UpdateRelease {

  @Id private UUID id;

  @Column(nullable = false, length = 40)
  private String channel;

  @Column(nullable = false, length = 80)
  private String version;

  @Column(length = 40)
  private String target;

  @Column(name = "rollout_percent", nullable = false)
  private int rolloutPercent;

  @Column(nullable = false)
  private boolean mandatory;

  @Column(nullable = false)
  private boolean paused;

  @Column(name = "published_at", nullable = false)
  private LocalDate publishedAt;

  private LocalDate deadline;

  @Column(length = 1000)
  private String notes;

  @Column(name = "release_notes")
  private String releaseNotes;

  @Column(name = "rollback_reason", length = 1000)
  private String rollbackReason;

  @Column(name = "supported_systems")
  private String supportedSystems;

  @Column(name = "created_by", length = 120)
  private String createdBy;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  /** Creates an empty release for JPA. */
  public UpdateRelease() {}

  /**
   * Returns the release identifier.
   *
   * @return release UUID
   */
  public UUID getId() {
    return id;
  }

  /**
   * Sets the release identifier.
   *
   * @param id release UUID
   */
  public void setId(UUID id) {
    this.id = id;
  }

  /**
   * Returns the channel this release was published on.
   *
   * @return update channel
   */
  public String getChannel() {
    return channel;
  }

  /**
   * Sets the channel this release was published on.
   *
   * @param channel update channel
   */
  public void setChannel(String channel) {
    this.channel = channel;
  }

  /**
   * Returns the published version.
   *
   * @return version string
   */
  public String getVersion() {
    return version;
  }

  /**
   * Sets the published version.
   *
   * @param version version string
   */
  public void setVersion(String version) {
    this.version = version;
  }

  /**
   * Returns the platform target for this release, empty for legacy shared releases.
   *
   * @return platform target
   */
  public String getTarget() {
    return target;
  }

  /**
   * Sets the platform target for this release.
   *
   * @param target platform target such as {@code win-x64}
   */
  public void setTarget(String target) {
    this.target = target;
  }

  /**
   * Returns the supported operating-system versions stored one per line, empty when unset.
   *
   * @return supported operating-system versions
   */
  public String getSupportedSystems() {
    return supportedSystems;
  }

  /**
   * Sets the supported operating-system versions, one per line.
   *
   * @param supportedSystems supported operating-system versions
   */
  public void setSupportedSystems(String supportedSystems) {
    this.supportedSystems = supportedSystems;
  }

  /**
   * Returns the rollout percentage.
   *
   * @return percentage from 0 to 100
   */
  public int getRolloutPercent() {
    return rolloutPercent;
  }

  /**
   * Sets the rollout percentage.
   *
   * @param rolloutPercent percentage from 0 to 100
   */
  public void setRolloutPercent(int rolloutPercent) {
    this.rolloutPercent = rolloutPercent;
  }

  /**
   * Returns whether the release is required.
   *
   * @return mandatory flag
   */
  public boolean isMandatory() {
    return mandatory;
  }

  /**
   * Sets whether the release is required.
   *
   * @param mandatory mandatory flag
   */
  public void setMandatory(boolean mandatory) {
    this.mandatory = mandatory;
  }

  /**
   * Returns whether rollout was paused at publication.
   *
   * @return paused flag
   */
  public boolean isPaused() {
    return paused;
  }

  /**
   * Sets whether rollout is paused.
   *
   * @param paused paused flag
   */
  public void setPaused(boolean paused) {
    this.paused = paused;
  }

  /**
   * Returns the publication date.
   *
   * @return publication date
   */
  public LocalDate getPublishedAt() {
    return publishedAt;
  }

  /**
   * Sets the publication date.
   *
   * @param publishedAt publication date
   */
  public void setPublishedAt(LocalDate publishedAt) {
    this.publishedAt = publishedAt;
  }

  /**
   * Returns the required installation deadline.
   *
   * @return deadline, or null when unset
   */
  public LocalDate getDeadline() {
    return deadline;
  }

  /**
   * Sets the required installation deadline.
   *
   * @param deadline deadline
   */
  public void setDeadline(LocalDate deadline) {
    this.deadline = deadline;
  }

  /**
   * Returns the short release note.
   *
   * @return release note, or null when unset
   */
  public String getNotes() {
    return notes;
  }

  /**
   * Sets the short release note.
   *
   * @param notes release note
   */
  public void setNotes(String notes) {
    this.notes = notes;
  }

  /**
   * Returns newline-separated release items.
   *
   * @return release items, or null when unset
   */
  public String getReleaseNotes() {
    return releaseNotes;
  }

  /**
   * Sets newline-separated release items.
   *
   * @param releaseNotes release items
   */
  public void setReleaseNotes(String releaseNotes) {
    this.releaseNotes = releaseNotes;
  }

  /**
   * Returns the administrator rollback reason.
   *
   * @return rollback reason, or null for an ordinary release
   */
  public String getRollbackReason() {
    return rollbackReason;
  }

  /**
   * Sets the administrator rollback reason.
   *
   * @param rollbackReason rollback reason
   */
  public void setRollbackReason(String rollbackReason) {
    this.rollbackReason = rollbackReason;
  }

  /**
   * Returns the administrator that published this release.
   *
   * @return actor name, or null when unset
   */
  public String getCreatedBy() {
    return createdBy;
  }

  /**
   * Sets the administrator that published this release.
   *
   * @param createdBy actor name
   */
  public void setCreatedBy(String createdBy) {
    this.createdBy = createdBy;
  }

  /**
   * Returns the record creation time.
   *
   * @return creation timestamp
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
