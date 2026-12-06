package com.dsh.auth.enterprise;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** One uploaded plugin package awaiting or holding an approved catalog entry. */
@Entity
@Table(name = "plugin_artifacts")
public class PluginArtifact {

  @Id private UUID id;

  @Column(name = "plugin_id", nullable = false, unique = true)
  private UUID pluginId;

  @Column(nullable = false, length = 255)
  private String filename;

  @Column(name = "content_type", nullable = false, length = 100)
  private String contentType;

  @Column(nullable = false)
  private long size;

  @Column(nullable = false, length = 64)
  private String sha256;

  /** Base64 package bytes for database-backed storage; null when the package lives in MinIO. */
  @Column(columnDefinition = "text")
  private String content;

  @Column(name = "object_key", length = 500)
  private String objectKey;

  @Column(name = "submitted_by", nullable = false, length = 200)
  private String submittedBy;

  @Column(name = "submitted_at", nullable = false)
  private Instant submittedAt;

  /** Creates an empty artifact for JPA. */
  public PluginArtifact() {}

  /**
   * Returns the artifact identifier.
   *
   * @return artifact UUID
   */
  public UUID getId() {
    return id;
  }

  /**
   * Sets the artifact identifier.
   *
   * @param id artifact UUID
   */
  public void setId(UUID id) {
    this.id = id;
  }

  /**
   * Returns the catalog entry this artifact belongs to.
   *
   * @return catalog entry UUID
   */
  public UUID getPluginId() {
    return pluginId;
  }

  /**
   * Sets the catalog entry this artifact belongs to.
   *
   * @param pluginId catalog entry UUID
   */
  public void setPluginId(UUID pluginId) {
    this.pluginId = pluginId;
  }

  /**
   * Returns the original package filename.
   *
   * @return filename
   */
  public String getFilename() {
    return filename;
  }

  /**
   * Sets the original package filename.
   *
   * @param filename filename
   */
  public void setFilename(String filename) {
    this.filename = filename;
  }

  /**
   * Returns the uploaded content type.
   *
   * @return content type
   */
  public String getContentType() {
    return contentType;
  }

  /**
   * Sets the uploaded content type.
   *
   * @param contentType content type
   */
  public void setContentType(String contentType) {
    this.contentType = contentType;
  }

  /**
   * Returns the package size in bytes.
   *
   * @return size in bytes
   */
  public long getSize() {
    return size;
  }

  /**
   * Sets the package size in bytes.
   *
   * @param size size in bytes
   */
  public void setSize(long size) {
    this.size = size;
  }

  /**
   * Returns the package SHA-256 digest.
   *
   * @return lowercase hex digest
   */
  public String getSha256() {
    return sha256;
  }

  /**
   * Sets the package SHA-256 digest.
   *
   * @param sha256 lowercase hex digest
   */
  public void setSha256(String sha256) {
    this.sha256 = sha256;
  }

  /**
   * Returns the Base64 package bytes.
   *
   * @return Base64 content
   */
  public String getContent() {
    return content;
  }

  /**
   * Sets the Base64 package bytes.
   *
   * @param content Base64 content
   */
  public void setContent(String content) {
    this.content = content;
  }

  /**
   * Returns the MinIO object key.
   *
   * @return object key, or {@code null} for database-backed content
   */
  public String getObjectKey() {
    return objectKey;
  }

  /**
   * Sets the MinIO object key.
   *
   * @param objectKey object key
   */
  public void setObjectKey(String objectKey) {
    this.objectKey = objectKey;
  }

  /**
   * Returns the submitting account name.
   *
   * @return account name
   */
  public String getSubmittedBy() {
    return submittedBy;
  }

  /**
   * Sets the submitting account name.
   *
   * @param submittedBy account name
   */
  public void setSubmittedBy(String submittedBy) {
    this.submittedBy = submittedBy;
  }

  /**
   * Returns the submission time.
   *
   * @return submission time
   */
  public Instant getSubmittedAt() {
    return submittedAt;
  }

  /**
   * Sets the submission time.
   *
   * @param submittedAt submission time
   */
  public void setSubmittedAt(Instant submittedAt) {
    this.submittedAt = submittedAt;
  }

  @PrePersist
  void onCreate() {
    if (id == null) {
      id = UUID.randomUUID();
    }
  }
}
