package com.dsh.auth.enterprise;

/**
 * Object storage for uploaded plugin packages. Implementations may be remote; callers treat every
 * failure as a storage outage and keep the catalog transaction uncommitted.
 */
public interface PluginArtifactStorage {

  /**
   * Stores one package object.
   *
   * @param key object key inside the configured bucket
   * @param content gzipped package bytes
   * @param contentType package media type
   */
  void put(String key, byte[] content, String contentType);

  /**
   * Reads one package object.
   *
   * @param key object key inside the configured bucket
   * @return gzipped package bytes
   */
  byte[] get(String key);

  /**
   * Removes one package object; an absent object is not an error.
   *
   * @param key object key inside the configured bucket
   */
  void delete(String key);
}
