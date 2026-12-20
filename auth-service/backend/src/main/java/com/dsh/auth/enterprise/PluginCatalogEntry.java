package com.dsh.auth.enterprise;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** One published plugin version in the enterprise private market. */
@Entity
@Table(name = "plugin_catalog")
public class PluginCatalogEntry {

  @Id private UUID id;

  @Column(nullable = false, length = 200)
  private String name;

  @Column(nullable = false, length = 200)
  private String title;

  @Column(nullable = false, length = 80)
  private String version;

  @Column(nullable = false, length = 500)
  private String spec;

  @Column(length = 500)
  private String registry;

  @Column(length = 1000)
  private String description;

  @Column(columnDefinition = "TEXT")
  private String detail;

  @Column(length = 40)
  private String icon;

  @Column(length = 300)
  private String tags;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, length = 20)
  private PluginStatus status = PluginStatus.REVIEW;

  @Column(nullable = false, length = 120)
  private String visibility = "ALL";

  @Column(nullable = false, length = 20)
  private String distribution = "OPTIONAL";

  @Enumerated(EnumType.STRING)
  @Column(name = "plugin_type", nullable = false, length = 30)
  private PluginType type = PluginType.PLUGIN;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Column(name = "submitted_by", length = 200)
  private String submittedBy;

  @Column(name = "submitted_at")
  private Instant submittedAt;

  @Column(nullable = false)
  private long downloads;

  /** Creates an empty entry for JPA. */
  public PluginCatalogEntry() {}

  /**
   * Returns the entry identifier.
   *
   * @return entry UUID
   */
  public UUID getId() {
    return id;
  }

  /**
   * Sets the entry identifier.
   *
   * @param id entry UUID
   */
  public void setId(UUID id) {
    this.id = id;
  }

  /**
   * Returns the package name.
   *
   * @return package name
   */
  public String getName() {
    return name;
  }

  /**
   * Sets the package name.
   *
   * @param name package name
   */
  public void setName(String name) {
    this.name = name;
  }

  /**
   * Returns the display title.
   *
   * @return display title
   */
  public String getTitle() {
    return title;
  }

  /**
   * Sets the display title.
   *
   * @param title display title
   */
  public void setTitle(String title) {
    this.title = title;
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
   * Returns the exact install spec.
   *
   * @return install spec
   */
  public String getSpec() {
    return spec;
  }

  /**
   * Sets the exact install spec.
   *
   * @param spec install spec
   */
  public void setSpec(String spec) {
    this.spec = spec;
  }

  /**
   * Returns the registry or source hint.
   *
   * @return registry hint or {@code null}
   */
  public String getRegistry() {
    return registry;
  }

  /**
   * Sets the registry or source hint.
   *
   * @param registry registry hint
   */
  public void setRegistry(String registry) {
    this.registry = registry;
  }

  /**
   * Returns the description.
   *
   * @return description or {@code null}
   */
  public String getDescription() {
    return description;
  }

  /**
   * Sets the description.
   *
   * @param description description
   */
  public void setDescription(String description) {
    this.description = description;
  }

  /**
   * Returns the detail Markdown document the client detail page shows.
   *
   * @return detail Markdown or {@code null}
   */
  public String getDetail() {
    return detail;
  }

  /**
   * Sets the detail Markdown document.
   *
   * @param detail detail Markdown or {@code null}
   */
  public void setDetail(String detail) {
    this.detail = detail;
  }

  /**
   * Returns the icon token or URL.
   *
   * @return icon value or {@code null}
   */
  public String getIcon() {
    return icon;
  }

  /**
   * Sets the icon token or URL.
   *
   * @param icon icon value
   */
  public void setIcon(String icon) {
    this.icon = icon;
  }

  /**
   * Returns comma-separated tags.
   *
   * @return tags or {@code null}
   */
  public String getTags() {
    return tags;
  }

  /**
   * Sets comma-separated tags.
   *
   * @param tags tags
   */
  public void setTags(String tags) {
    this.tags = tags;
  }

  /**
   * Returns the publication state.
   *
   * @return publication state
   */
  public PluginStatus getStatus() {
    return status;
  }

  /**
   * Sets the publication state.
   *
   * @param status publication state
   */
  public void setStatus(PluginStatus status) {
    this.status = status;
  }

  /**
   * Returns the audience that can see this plugin.
   *
   * @return `ALL` or a department name
   */
  public String getVisibility() {
    return visibility;
  }

  /**
   * Sets the audience that can see this plugin.
   *
   * @param visibility `ALL` or a department name
   */
  public void setVisibility(String visibility) {
    this.visibility = visibility;
  }

  /**
   * Returns how clients should offer this plugin.
   *
   * @return `OPTIONAL`, `RECOMMENDED`, or `REQUIRED`
   */
  public String getDistribution() {
    return distribution;
  }

  /**
   * Sets how clients should offer this plugin.
   *
   * @param distribution distribution level
   */
  public void setDistribution(String distribution) {
    this.distribution = distribution;
  }

  /**
   * Returns the marketplace entry category.
   *
   * @return entry type
   */
  public PluginType getType() {
    return type;
  }

  /**
   * Sets the marketplace entry category.
   *
   * @param type entry type
   */
  public void setType(PluginType type) {
    this.type = type;
  }

  /**
   * Returns the creation time.
   *
   * @return creation time
   */
  public Instant getCreatedAt() {
    return createdAt;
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
   * Returns the account that submitted a client-built package.
   *
   * @return account name, or {@code null} for administrator-created entries
   */
  public String getSubmittedBy() {
    return submittedBy;
  }

  /**
   * Sets the account that submitted a client-built package.
   *
   * @param submittedBy account name
   */
  public void setSubmittedBy(String submittedBy) {
    this.submittedBy = submittedBy;
  }

  /**
   * Returns the client submission time.
   *
   * @return submission time, or {@code null} for administrator-created entries
   */
  public Instant getSubmittedAt() {
    return submittedAt;
  }

  /**
   * Sets the client submission time.
   *
   * @param submittedAt submission time
   */
  public void setSubmittedAt(Instant submittedAt) {
    this.submittedAt = submittedAt;
  }

  /**
   * Returns how many times this version's artifact was downloaded.
   *
   * @return download count
   */
  public long getDownloads() {
    return downloads;
  }

  /**
   * Sets the displayed download count.
   *
   * @param downloads download count
   */
  public void setDownloads(long downloads) {
    this.downloads = downloads;
  }

  @PrePersist
  void onCreate() {
    if (id == null) {
      id = UUID.randomUUID();
    }
    Instant now = Instant.now();
    createdAt = now;
    updatedAt = now;
  }

  @PreUpdate
  void onUpdate() {
    updatedAt = Instant.now();
  }
}
