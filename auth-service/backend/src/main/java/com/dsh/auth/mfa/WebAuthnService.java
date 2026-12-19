package com.dsh.auth.mfa;

import com.dsh.auth.config.AuthProperties;
import com.dsh.auth.user.User;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.math.BigInteger;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.AlgorithmParameters;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.PublicKey;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPublicKeySpec;
import java.security.spec.RSAPublicKeySpec;
import java.security.spec.X509EncodedKeySpec;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Verifies WebAuthn registration and assertion ceremonies. Challenges are persisted in the
 * database so registrations and sign-ins work across identity-service replicas.
 */
@Service
public class WebAuthnService {

  /** Challenge kind for registering a new authenticator. */
  public static final String KIND_REGISTER = "webauthn_register";
  /** Challenge kind for signing in with an existing authenticator. */
  public static final String KIND_LOGIN = "webauthn_login";

  private static final Duration CHALLENGE_TTL = Duration.ofMinutes(5);
  private static final int TIMEOUT_MILLIS = 60_000;

  private final AuthProperties properties;
  private final ObjectMapper objectMapper;
  private final MfaChallengeRepository challenges;
  private final WebAuthnCredentialRepository credentials;
  private final SecureRandom random = new SecureRandom();

  /**
   * Creates the service.
   *
   * @param properties deployment settings providing issuer, accepted origins, and RP id
   * @param objectMapper JSON mapper for client data
   * @param challenges persisted challenges
   * @param credentials registered authenticators
   */
  public WebAuthnService(
      AuthProperties properties,
      ObjectMapper objectMapper,
      MfaChallengeRepository challenges,
      WebAuthnCredentialRepository credentials) {
    this.properties = properties;
    this.objectMapper = objectMapper;
    this.challenges = challenges;
    this.credentials = credentials;
  }

  /** Options returned to the browser together with the persisted challenge id. */
  public record Options(UUID challengeId, Map<String, Object> publicKey) {}

  /** Browser registration response fields. */
  public record RegistrationPayload(
      String id,
      String rawId,
      String type,
      String clientDataJSON,
      String attestationObject,
      String transports,
      String name) {}

  /** Browser assertion response fields. */
  public record AssertionPayload(
      String id,
      String rawId,
      String type,
      String clientDataJSON,
      String authenticatorData,
      String signature,
      String userHandle) {}

  /**
   * Builds creation options for a signed-in account.
   *
   * @param user account enrolling an authenticator
   * @param existing current credentials to exclude from re-registration
   * @return challenge id and publicKey options
   */
  @Transactional
  public Options registrationOptions(User user, List<WebAuthnCredential> existing) {
    String challenge = newChallenge();
    UUID challengeId = persistChallenge(user.getId(), KIND_REGISTER, challenge);
    Map<String, Object> options = new LinkedHashMap<>();
    options.put("challenge", challenge);
    Map<String, Object> rp = new LinkedHashMap<>();
    rp.put("name", "DeepSeek Harness");
    rp.put("id", rpId());
    options.put("rp", rp);
    Map<String, Object> userInfo = new LinkedHashMap<>();
    userInfo.put("id", encodeBase64Url(user.getId().toString().getBytes(StandardCharsets.UTF_8)));
    userInfo.put("name", user.getUsername());
    userInfo.put("displayName", user.getDisplayName());
    options.put("user", userInfo);
    options.put(
        "pubKeyCredParams",
        List.of(
            Map.of("type", "public-key", "alg", -7),
            Map.of("type", "public-key", "alg", -257)));
    options.put("timeout", TIMEOUT_MILLIS);
    options.put("attestation", "none");
    options.put(
        "authenticatorSelection",
        Map.of("residentKey", "preferred", "userVerification", "preferred"));
    List<Map<String, Object>> exclude = new ArrayList<>();
    for (WebAuthnCredential credential : existing) {
      Map<String, Object> descriptor = new LinkedHashMap<>();
      descriptor.put("type", "public-key");
      descriptor.put("id", credential.getCredentialId());
      if (credential.getTransports() != null && !credential.getTransports().isBlank()) {
        descriptor.put("transports", List.of(credential.getTransports().split(",")));
      }
      exclude.add(descriptor);
    }
    if (!exclude.isEmpty()) {
      options.put("excludeCredentials", exclude);
    }
    return new Options(challengeId, options);
  }

  /**
   * Verifies a registration response and stores the new credential.
   *
   * @param user account completing enrollment
   * @param challengeId persisted challenge id
   * @param payload browser response
   * @return stored credential
   */
  @Transactional
  public WebAuthnCredential verifyRegistration(
      User user, UUID challengeId, RegistrationPayload payload) {
    String expectedChallenge = consumeChallenge(user.getId(), challengeId, KIND_REGISTER);
    if (!"public-key".equals(payload.type())) {
      throw new MfaVerificationException("凭证类型无效");
    }
    byte[] clientDataBytes = decodeBase64Url(requireText(payload.clientDataJSON(), "clientDataJSON"));
    JsonNode clientData = parseClientData(clientDataBytes);
    validateClientData(clientData, "webauthn.create", expectedChallenge);
    byte[] attestationBytes = decodeBase64Url(requireText(payload.attestationObject(), "attestationObject"));
    Object decoded = CborDecoder.decode(attestationBytes, 0);
    if (!(decoded instanceof Map<?, ?> attestation)) {
      throw new MfaVerificationException("attestationObject 格式无效");
    }
    Object authDataValue = attestation.get("authData");
    if (!(authDataValue instanceof byte[] authData) || authData.length < 55) {
      throw new MfaVerificationException("认证器数据无效");
    }
    validateRpIdHash(authData);
    int flags = authData[32] & 0xff;
    if ((flags & 0x01) == 0) {
      throw new MfaVerificationException("用户存在标志缺失");
    }
    if ((flags & 0x40) == 0) {
      throw new MfaVerificationException("缺少凭证公钥");
    }
    long signCount = readUnsignedInt(authData, 33);
    int credentialLength = ((authData[53] & 0xff) << 8) | (authData[54] & 0xff);
    if (credentialLength <= 0 || credentialLength > 1023 || 55 + credentialLength >= authData.length) {
      throw new MfaVerificationException("凭证公钥数据无效");
    }
    byte[] credentialIdBytes = Arrays.copyOfRange(authData, 55, 55 + credentialLength);
    String credentialId = encodeBase64Url(credentialIdBytes);
    if (payload.id() != null && !payload.id().equals(credentialId)) {
      throw new MfaVerificationException("凭证标识不匹配");
    }
    if (payload.rawId() != null && !Arrays.equals(decodeBase64Url(payload.rawId()), credentialIdBytes)) {
      throw new MfaVerificationException("凭证原始标识不匹配");
    }
    ParsedKey key = parseCoseKey(CborDecoder.decode(authData, 55 + credentialLength));
    String label =
        payload.name() == null || payload.name().isBlank()
            ? "安全密钥"
            : payload.name().trim().substring(0, Math.min(200, payload.name().trim().length()));
    WebAuthnCredential credential =
        new WebAuthnCredential(
            user.getId(),
            credentialId,
            Base64.getEncoder().encodeToString(key.publicKey().getEncoded()),
            key.algorithm(),
            signCount,
            label,
            payload.transports(),
            Instant.now());
    return credentials.save(credential);
  }

  /**
   * Builds assertion options for an account with registered authenticators.
   *
   * @param user account signing in
   * @param existing registered credentials
   * @return challenge id and publicKey options
   */
  @Transactional
  public Options assertionOptions(User user, List<WebAuthnCredential> existing) {
    if (existing.isEmpty()) {
      throw new MfaVerificationException("未注册任何安全密钥");
    }
    String challenge = newChallenge();
    UUID challengeId = persistChallenge(user.getId(), KIND_LOGIN, challenge);
    Map<String, Object> options = new LinkedHashMap<>();
    options.put("challenge", challenge);
    options.put("rpId", rpId());
    options.put("timeout", TIMEOUT_MILLIS);
    options.put("userVerification", "preferred");
    List<Map<String, Object>> allow = new ArrayList<>();
    for (WebAuthnCredential credential : existing) {
      Map<String, Object> descriptor = new LinkedHashMap<>();
      descriptor.put("type", "public-key");
      descriptor.put("id", credential.getCredentialId());
      if (credential.getTransports() != null && !credential.getTransports().isBlank()) {
        descriptor.put("transports", List.of(credential.getTransports().split(",")));
      }
      allow.add(descriptor);
    }
    options.put("allowCredentials", allow);
    return new Options(challengeId, options);
  }

  /**
   * Verifies an assertion response and advances the stored signature counter.
   *
   * @param user account signing in
   * @param challengeId persisted challenge id
   * @param payload browser response
   * @param credential matching registered credential
   */
  @Transactional
  public void verifyAssertion(
      User user, UUID challengeId, AssertionPayload payload, WebAuthnCredential credential) {
    if (!credential.getUserId().equals(user.getId())) {
      throw new MfaVerificationException("安全密钥不属于当前账号");
    }
    String expectedChallenge = consumeChallenge(user.getId(), challengeId, KIND_LOGIN);
    if (!"public-key".equals(payload.type())) {
      throw new MfaVerificationException("凭证类型无效");
    }
    byte[] clientDataBytes = decodeBase64Url(requireText(payload.clientDataJSON(), "clientDataJSON"));
    JsonNode clientData = parseClientData(clientDataBytes);
    validateClientData(clientData, "webauthn.get", expectedChallenge);
    byte[] authData = decodeBase64Url(requireText(payload.authenticatorData(), "authenticatorData"));
    if (authData.length < 37) {
      throw new MfaVerificationException("认证器数据无效");
    }
    validateRpIdHash(authData);
    if ((authData[32] & 0x01) == 0) {
      throw new MfaVerificationException("用户存在标志缺失");
    }
    long signCount = readUnsignedInt(authData, 33);
    if (credential.getSignCount() > 0 && signCount <= credential.getSignCount()) {
      throw new MfaVerificationException("签名计数器未递增");
    }
    byte[] signature = decodeBase64Url(requireText(payload.signature(), "signature"));
    byte[] clientHash = sha256(clientDataBytes);
    byte[] signed = new byte[authData.length + clientHash.length];
    System.arraycopy(authData, 0, signed, 0, authData.length);
    System.arraycopy(clientHash, 0, signed, authData.length, clientHash.length);
    try {
      String keyAlgorithm = "ES256".equals(credential.getAlgorithm()) ? "EC" : "RSA";
      String signatureAlgorithm =
          "ES256".equals(credential.getAlgorithm()) ? "SHA256withECDSA" : "SHA256withRSA";
      PublicKey publicKey =
          KeyFactory.getInstance(keyAlgorithm)
              .generatePublic(
                  new X509EncodedKeySpec(Base64.getDecoder().decode(credential.getPublicKey())));
      Signature verifier = Signature.getInstance(signatureAlgorithm);
      verifier.initVerify(publicKey);
      verifier.update(signed);
      if (!verifier.verify(signature)) {
        throw new MfaVerificationException("安全密钥签名验证失败");
      }
    } catch (GeneralSecurityException | IllegalArgumentException failure) {
      throw new MfaVerificationException("安全密钥签名验证失败", failure);
    }
    credential.setSignCount(Math.max(credential.getSignCount(), signCount));
    credential.setLastUsedAt(Instant.now());
    credentials.save(credential);
  }

  private void validateRpIdHash(byte[] authData) {
    byte[] expected = sha256(rpId().getBytes(StandardCharsets.UTF_8));
    if (!MessageDigest.isEqual(expected, Arrays.copyOfRange(authData, 0, 32))) {
      throw new MfaVerificationException("RP ID 不匹配");
    }
  }

  private JsonNode parseClientData(byte[] clientDataBytes) {
    try {
      return objectMapper.readTree(clientDataBytes);
    } catch (IOException failure) {
      throw new MfaVerificationException("clientDataJSON 无法解析", failure);
    }
  }

  private void validateClientData(JsonNode clientData, String expectedType, String expectedChallenge) {
    if (!expectedType.equals(clientData.path("type").asText())) {
      throw new MfaVerificationException("clientData 类型不匹配");
    }
    if (!expectedChallenge.equals(clientData.path("challenge").asText())) {
      throw new MfaVerificationException("挑战值不匹配");
    }
    String origin = stripSlash(clientData.path("origin").asText());
    if (!allowedOrigins().contains(origin)) {
      throw new MfaVerificationException("来源不在允许列表内");
    }
  }

  private ParsedKey parseCoseKey(Object value) {
    if (!(value instanceof Map<?, ?> map)) {
      throw new MfaVerificationException("COSE 公钥格式无效");
    }
    long kty = number(map.get(1L));
    long alg = number(map.get(3L));
    try {
      if (kty == 2 && alg == -7) {
        long crv = number(map.get(-1L));
        if (crv != 1) {
          throw new MfaVerificationException("仅支持 P-256 曲线");
        }
        byte[] x = bytes(map.get(-2L));
        byte[] y = bytes(map.get(-3L));
        if (x.length != 32 || y.length != 32) {
          throw new MfaVerificationException("EC 公钥坐标无效");
        }
        AlgorithmParameters parameters = AlgorithmParameters.getInstance("EC");
        parameters.init(new ECGenParameterSpec("secp256r1"));
        ECParameterSpec spec = parameters.getParameterSpec(ECParameterSpec.class);
        PublicKey key =
            KeyFactory.getInstance("EC")
                .generatePublic(
                    new ECPublicKeySpec(new ECPoint(new BigInteger(1, x), new BigInteger(1, y)), spec));
        return new ParsedKey(key, "ES256");
      }
      if (kty == 3 && alg == -257) {
        BigInteger modulus = new BigInteger(1, bytes(map.get(-1L)));
        BigInteger exponent = new BigInteger(1, bytes(map.get(-2L)));
        PublicKey key =
            KeyFactory.getInstance("RSA")
                .generatePublic(new RSAPublicKeySpec(modulus, exponent));
        return new ParsedKey(key, "RS256");
      }
    } catch (GeneralSecurityException failure) {
      throw new MfaVerificationException("COSE 公钥无法解析", failure);
    }
    throw new MfaVerificationException("不支持的 COSE 公钥类型");
  }

  private static long number(Object value) {
    if (value instanceof Long number) {
      return number;
    }
    throw new MfaVerificationException("COSE 公钥字段无效");
  }

  private static byte[] bytes(Object value) {
    if (value instanceof byte[] bytes) {
      return bytes;
    }
    throw new MfaVerificationException("COSE 公钥字段无效");
  }

  private UUID persistChallenge(UUID userId, String kind, String challenge) {
    Instant now = Instant.now();
    challenges.deleteByExpiresAtBefore(now);
    MfaChallenge row =
        new MfaChallenge(userId, kind, challenge, now.plus(CHALLENGE_TTL), now);
    challenges.save(row);
    return row.getId();
  }

  private String consumeChallenge(UUID userId, UUID challengeId, String kind) {
    MfaChallenge row =
        challenges
            .findByIdAndKind(challengeId, kind)
            .orElseThrow(() -> new MfaVerificationException("挑战不存在或已失效"));
    if (!row.getUserId().equals(userId) || !row.getExpiresAt().isAfter(Instant.now())) {
      throw new MfaVerificationException("挑战已失效");
    }
    challenges.delete(row);
    return row.getChallenge();
  }

  private String newChallenge() {
    byte[] bytes = new byte[32];
    random.nextBytes(bytes);
    return encodeBase64Url(bytes);
  }

  private String rpId() {
    if (!properties.webauthnRpId().isBlank()) {
      return properties.webauthnRpId();
    }
    String host = URI.create(properties.issuer()).getHost();
    if (host == null || host.isBlank()) {
      throw new MfaVerificationException("无法从 issuer 推导 WebAuthn RP ID");
    }
    return host;
  }

  private Set<String> allowedOrigins() {
    Set<String> origins = new LinkedHashSet<>();
    URI issuer = URI.create(properties.issuer());
    if (issuer.getScheme() != null && issuer.getRawAuthority() != null) {
      origins.add(issuer.getScheme() + "://" + issuer.getRawAuthority());
    }
    if (properties.adminConsoleOrigins() != null) {
      for (String origin : properties.adminConsoleOrigins()) {
        if (origin != null && !origin.isBlank()) {
          origins.add(stripSlash(origin.trim()));
        }
      }
    }
    return origins;
  }

  private static String stripSlash(String value) {
    return value.endsWith("/") ? value.substring(0, value.length() - 1) : value;
  }

  private static String requireText(String value, String field) {
    if (value == null || value.isBlank()) {
      throw new MfaVerificationException(field + " 缺失");
    }
    return value;
  }

  private static byte[] sha256(byte[] data) {
    try {
      return MessageDigest.getInstance("SHA-256").digest(data);
    } catch (NoSuchAlgorithmException failure) {
      throw new IllegalStateException("SHA-256 is provided by every Java platform", failure);
    }
  }

  private static long readUnsignedInt(byte[] data, int offset) {
    return ((data[offset] & 0xffL) << 24)
        | ((data[offset + 1] & 0xffL) << 16)
        | ((data[offset + 2] & 0xffL) << 8)
        | (data[offset + 3] & 0xffL);
  }

  private static String encodeBase64Url(byte[] value) {
    return Base64.getUrlEncoder().withoutPadding().encodeToString(value);
  }

  private static byte[] decodeBase64Url(String value) {
    try {
      return Base64.getUrlDecoder().decode(value);
    } catch (IllegalArgumentException failure) {
      throw new MfaVerificationException("Base64URL 字段无效", failure);
    }
  }

  private record ParsedKey(PublicKey publicKey, String algorithm) {}
}
