package com.dsh.auth.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Optional MinIO storage for client-submitted plugin packages.
 *
 * <p>When {@code endpoint} is blank, uploaded packages stay in the plugin artifact row and the
 * database remains the only dependency. A configured endpoint requires credentials and a bucket.
 *
 * @param endpoint MinIO service endpoint, such as {@code http://minio:9000}
 * @param accessKey MinIO access key
 * @param secretKey MinIO secret key
 * @param bucket bucket holding plugin packages
 */
@ConfigurationProperties(prefix = "auth.plugin-artifacts")
public record PluginArtifactProperties(
    String endpoint, String accessKey, String secretKey, String bucket) {

  /** Applies the default bucket name. */
  public PluginArtifactProperties {
    bucket = bucket == null || bucket.isBlank() ? "dsh-plugins" : bucket;
  }

  /**
   * Reports whether MinIO owns uploaded packages.
   *
   * @return true when an endpoint is configured
   */
  public boolean configured() {
    return endpoint != null && !endpoint.isBlank();
  }
}
