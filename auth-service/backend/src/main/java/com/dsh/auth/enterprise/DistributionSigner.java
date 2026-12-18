package com.dsh.auth.enterprise;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.PKCS8EncodedKeySpec;
import java.security.spec.X509EncodedKeySpec;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;
import org.springframework.stereotype.Component;

/**
 * Ed25519 signing key for private update feeds and plugin artifacts. The key pair is generated
 * once and persisted as an enterprise setting record so every server restart keeps the same
 * pinned identity.
 */
@Component
public class DistributionSigner {

  private static final String SETTING_KEY = "distribution-signing-key";

  private final EnterpriseSettingRepository settings;
  private final ObjectMapper objectMapper;
  private volatile KeyMaterial material;

  /**
   * Creates the signer.
   *
   * @param settings durable enterprise settings
   * @param objectMapper JSON mapper
   */
  public DistributionSigner(EnterpriseSettingRepository settings, ObjectMapper objectMapper) {
    this.settings = settings;
    this.objectMapper = objectMapper;
  }

  /**
   * Returns the public key clients pin for feed and artifact verification.
   *
   * @return Base64 X.509 Ed25519 public key
   */
  public String publicKeyBase64() {
    return material().publicKeyBase64;
  }

  /**
   * Signs one payload with the deployment's Ed25519 key.
   *
   * @param payload exact bytes a client verifies
   * @return Base64 Ed25519 signature
   */
  public String signBase64(byte[] payload) {
    try {
      Signature signature = Signature.getInstance("Ed25519");
      signature.initSign(material().privateKey);
      signature.update(payload);
      return Base64.getEncoder().encodeToString(signature.sign());
    } catch (GeneralSecurityException failure) {
      throw new IllegalStateException("Ed25519 signing is unavailable", failure);
    }
  }

  /**
   * Verifies one signature with the deployment's public key.
   *
   * @param payload signed bytes
   * @param signatureBase64 Base64 Ed25519 signature
   * @return whether the signature matches the payload and current key
   */
  public boolean verify(byte[] payload, String signatureBase64) {
    if (signatureBase64 == null || signatureBase64.isBlank()) {
      return false;
    }
    try {
      Signature verifier = Signature.getInstance("Ed25519");
      verifier.initVerify(material().publicKey);
      verifier.update(payload);
      return verifier.verify(Base64.getDecoder().decode(signatureBase64));
    } catch (GeneralSecurityException | IllegalArgumentException failure) {
      return false;
    }
  }

  private KeyMaterial material() {
    KeyMaterial current = material;
    if (current != null) {
      return current;
    }
    synchronized (this) {
      if (material != null) {
        return material;
      }
      material = loadOrCreate();
      return material;
    }
  }

  private KeyMaterial loadOrCreate() {
    EnterpriseSetting stored = settings.findBySettingKey(SETTING_KEY).orElse(null);
    if (stored != null) {
      KeyMaterial parsed = parse(stored.getSettingValue());
      if (parsed != null) {
        return parsed;
      }
    }
    try {
      KeyPairGenerator generator = KeyPairGenerator.getInstance("Ed25519");
      KeyPair pair = generator.generateKeyPair();
      String publicKey = Base64.getEncoder().encodeToString(pair.getPublic().getEncoded());
      String privateKey = Base64.getEncoder().encodeToString(pair.getPrivate().getEncoded());
      EnterpriseSetting record = new EnterpriseSetting();
      record.setSettingKey(SETTING_KEY);
      record.setSettingValue(objectMapper.writeValueAsString(Map.of(
          "privateKey", privateKey, "publicKey", publicKey, "createdAt", Instant.now().toString())));
      record.setUpdatedAt(Instant.now());
      settings.save(record);
      return new KeyMaterial(
          KeyFactory.getInstance("Ed25519").generatePrivate(
              new PKCS8EncodedKeySpec(Base64.getDecoder().decode(privateKey))),
          KeyFactory.getInstance("Ed25519").generatePublic(
              new X509EncodedKeySpec(Base64.getDecoder().decode(publicKey))),
          publicKey);
    } catch (GeneralSecurityException | IOException failure) {
      throw new IllegalStateException("Could not initialize distribution signing key", failure);
    }
  }

  private KeyMaterial parse(String json) {
    try {
      JsonNode root = objectMapper.readTree(json);
      String publicText = root.path("publicKey").asText("");
      String privateText = root.path("privateKey").asText("");
      if (publicText.isBlank() || privateText.isBlank()) {
        return null;
      }
      KeyFactory factory = KeyFactory.getInstance("Ed25519");
      PrivateKey privateKey =
          factory.generatePrivate(new PKCS8EncodedKeySpec(Base64.getDecoder().decode(privateText)));
      PublicKey publicKey =
          factory.generatePublic(new X509EncodedKeySpec(Base64.getDecoder().decode(publicText)));
      return new KeyMaterial(privateKey, publicKey, publicText);
    } catch (IOException | GeneralSecurityException | IllegalArgumentException failure) {
      return null;
    }
  }

  private record KeyMaterial(PrivateKey privateKey, PublicKey publicKey, String publicKeyBase64) {}
}
