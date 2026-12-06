package com.dsh.auth.config;

import com.dsh.auth.enterprise.MinioPluginArtifactStorage;
import com.dsh.auth.enterprise.PluginArtifactStorage;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Registers MinIO storage only when a plugin-artifact endpoint is configured. */
@Configuration
class PluginArtifactStorageConfiguration {

  /**
   * Creates the MinIO storage used for uploaded plugin packages.
   *
   * @param properties configured endpoint, credentials, and bucket
   * @return MinIO-backed storage
   */
  @Bean
  @ConditionalOnExpression("'${auth.plugin-artifacts.endpoint:}' != ''")
  PluginArtifactStorage minioPluginArtifactStorage(PluginArtifactProperties properties) {
    return new MinioPluginArtifactStorage(properties);
  }
}
