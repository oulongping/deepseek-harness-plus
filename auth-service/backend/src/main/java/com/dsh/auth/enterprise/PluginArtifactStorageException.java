package com.dsh.auth.enterprise;

/** Object storage failure reported as a deployment dependency outage. */
public class PluginArtifactStorageException extends RuntimeException {

  /**
   * Creates a storage failure.
   *
   * @param message actionable diagnostic without credentials
   * @param cause underlying MinIO failure
   */
  public PluginArtifactStorageException(String message, Throwable cause) {
    super(message, cause);
  }
}
