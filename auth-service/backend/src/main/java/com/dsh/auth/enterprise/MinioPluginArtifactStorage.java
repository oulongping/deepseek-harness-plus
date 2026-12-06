package com.dsh.auth.enterprise;

import com.dsh.auth.config.PluginArtifactProperties;
import io.minio.BucketExistsArgs;
import io.minio.GetObjectArgs;
import io.minio.MakeBucketArgs;
import io.minio.MinioClient;
import io.minio.PutObjectArgs;
import io.minio.RemoveObjectArgs;
import java.io.ByteArrayInputStream;

/** MinIO-backed plugin package storage. */
public final class MinioPluginArtifactStorage implements PluginArtifactStorage {

  private final MinioClient client;
  private final String bucket;
  private volatile boolean bucketReady;

  /**
   * Creates the storage client.
   *
   * @param properties configured endpoint, credentials, and bucket
   */
  public MinioPluginArtifactStorage(PluginArtifactProperties properties) {
    if (isBlank(properties.accessKey()) || isBlank(properties.secretKey())) {
      throw new IllegalStateException(
          "auth.plugin-artifacts requires access-key and secret-key when endpoint is set");
    }
    this.client =
        MinioClient.builder()
            .endpoint(properties.endpoint())
            .credentials(properties.accessKey(), properties.secretKey())
            .build();
    this.bucket = properties.bucket();
  }

  @Override
  public void put(String key, byte[] content, String contentType) {
    ensureBucket();
    try (ByteArrayInputStream stream = new ByteArrayInputStream(content)) {
      client.putObject(
          PutObjectArgs.builder()
              .bucket(bucket)
              .object(key)
              .stream(stream, content.length, -1)
              .contentType(contentType)
              .build());
    } catch (Exception failure) {
      throw new PluginArtifactStorageException("上传插件包到 MinIO 失败", failure);
    }
  }

  @Override
  public byte[] get(String key) {
    try (var object = client.getObject(GetObjectArgs.builder().bucket(bucket).object(key).build())) {
      return object.readAllBytes();
    } catch (Exception failure) {
      throw new PluginArtifactStorageException("从 MinIO 读取插件包失败", failure);
    }
  }

  @Override
  public void delete(String key) {
    try {
      client.removeObject(RemoveObjectArgs.builder().bucket(bucket).object(key).build());
    } catch (Exception failure) {
      throw new PluginArtifactStorageException("从 MinIO 删除插件包失败", failure);
    }
  }

  private void ensureBucket() {
    if (bucketReady) {
      return;
    }
    synchronized (this) {
      if (bucketReady) {
        return;
      }
      try {
        if (!client.bucketExists(BucketExistsArgs.builder().bucket(bucket).build())) {
          client.makeBucket(MakeBucketArgs.builder().bucket(bucket).build());
        }
        bucketReady = true;
      } catch (Exception failure) {
        throw new PluginArtifactStorageException("初始化 MinIO 插件包桶失败", failure);
      }
    }
  }

  private static boolean isBlank(String value) {
    return value == null || value.isBlank();
  }
}
