package com.dsh.auth.mfa;

import com.dsh.auth.audit.AuditAction;
import com.dsh.auth.audit.AuditOutcome;
import com.dsh.auth.audit.AuditService;
import com.dsh.auth.config.AuthProperties;
import com.dsh.auth.enterprise.CredentialCipher;
import com.dsh.auth.user.User;
import com.dsh.auth.user.UserRepository;
import com.dsh.auth.web.ApiException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Second-factor enrollment, verification, and recovery-code handling for local accounts. */
@Service
public class MfaService {

  private static final int RECOVERY_CODE_COUNT = 10;
  private static final String RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

  private final UserRepository users;
  private final UserTotpRepository totp;
  private final WebAuthnCredentialRepository webAuthnCredentials;
  private final MfaRecoveryCodeRepository recoveryCodes;
  private final TotpService totpService;
  private final WebAuthnService webAuthn;
  private final CredentialCipher cipher;
  private final AuthProperties properties;
  private final AuditService audit;
  private final SecureRandom random = new SecureRandom();

  /**
   * Creates the service.
   *
   * @param users account lookup
   * @param totp TOTP enrollment persistence
   * @param webAuthnCredentials WebAuthn credential persistence
   * @param recoveryCodes recovery code persistence
   * @param totpService TOTP algorithm
   * @param webAuthn WebAuthn verifier
   * @param cipher optional secret encryption
   * @param properties deployment settings
   * @param audit audit writer
   */
  public MfaService(
      UserRepository users,
      UserTotpRepository totp,
      WebAuthnCredentialRepository webAuthnCredentials,
      MfaRecoveryCodeRepository recoveryCodes,
      TotpService totpService,
      WebAuthnService webAuthn,
      CredentialCipher cipher,
      AuthProperties properties,
      AuditService audit) {
    this.users = users;
    this.totp = totp;
    this.webAuthnCredentials = webAuthnCredentials;
    this.recoveryCodes = recoveryCodes;
    this.totpService = totpService;
    this.webAuthn = webAuthn;
    this.cipher = cipher;
    this.properties = properties;
    this.audit = audit;
  }

  /** Whether an account has at least one enabled second factor. */
  public record MfaStatus(
      boolean totpConfigured,
      boolean totpEnabled,
      int webauthnCredentials,
      long recoveryCodesRemaining) {}

  /** Pending TOTP setup details shown once. */
  public record TotpSetup(String secret, String otpauthUri) {}

  /**
   * Returns whether sign-in for this account must pass a second factor.
   *
   * @param userId account UUID
   * @return true when TOTP is enabled or a WebAuthn credential is registered
   */
  @Transactional(readOnly = true)
  public boolean isMfaRequired(UUID userId) {
    boolean totpEnabled = totp.findById(userId).map(UserTotp::isEnabled).orElse(false);
    return totpEnabled || webAuthnCredentials.countByUserId(userId) > 0;
  }

  /**
   * Returns the current second-factor state of one account.
   *
   * @param userId account UUID
   * @return MFA status
   */
  @Transactional(readOnly = true)
  public MfaStatus status(UUID userId) {
    UserTotp enrollment = totp.findById(userId).orElse(null);
    return new MfaStatus(
        enrollment != null,
        enrollment != null && enrollment.isEnabled(),
        (int) webAuthnCredentials.countByUserId(userId),
        recoveryCodes.countByUserIdAndUsedAtIsNull(userId));
  }

  /**
   * Starts TOTP enrollment by generating and storing an unconfirmed secret.
   *
   * @param userId account UUID
   * @param username account login name
   * @return secret and provisioning URI
   */
  @Transactional
  public TotpSetup beginTotpSetup(UUID userId, String username) {
    UserTotp existing = totp.findById(userId).orElse(null);
    if (existing != null && existing.isEnabled()) {
      throw new ApiException(HttpStatus.CONFLICT, "TOTP_ALREADY_ENABLED", "已启用动态口令");
    }
    String secret = totpService.generateSecret();
    if (existing == null) {
      existing = new UserTotp(userId, cipher.encrypt(secret), Instant.now());
    } else {
      existing.setSecret(cipher.encrypt(secret));
      existing.setCreatedAt(Instant.now());
      existing.setConfirmedAt(null);
      existing.setLastUsedStep(null);
    }
    totp.save(existing);
    return new TotpSetup(secret, totpService.otpauthUri("DeepSeek Harness", username, secret));
  }

  /**
   * Confirms TOTP enrollment and issues single-use recovery codes.
   *
   * @param userId account UUID
   * @param username account login name for audit
   * @param code current authenticator code
   * @return plaintext recovery codes shown once
   */
  @Transactional
  public List<String> enableTotp(UUID userId, String username, String code) {
    UserTotp enrollment =
        totp.findById(userId)
            .orElseThrow(
                () -> new ApiException(HttpStatus.BAD_REQUEST, "TOTP_NOT_SETUP", "请先开始绑定动态口令"));
    if (enrollment.isEnabled()) {
      throw new ApiException(HttpStatus.CONFLICT, "TOTP_ALREADY_ENABLED", "已启用动态口令");
    }
    String secret = cipher.decrypt(enrollment.getSecret());
    long step = totpService.verifyStep(secret, code, Instant.now());
    if (step < 0) {
      throw new MfaVerificationException("动态口令不正确");
    }
    enrollment.setEnabled(true);
    enrollment.setConfirmedAt(Instant.now());
    enrollment.setLastUsedStep(step);
    totp.save(enrollment);
    List<String> plaintext = replaceRecoveryCodes(userId);
    audit.record(
        username,
        AuditAction.MFA_TOTP_ENABLED,
        "USER",
        userId.toString(),
        AuditOutcome.SUCCESS,
        null);
    return plaintext;
  }

  /**
   * Disables TOTP after verifying a current TOTP or recovery code.
   *
   * @param userId account UUID
   * @param username account login name for audit
   * @param code TOTP or recovery code
   */
  @Transactional
  public void disableTotp(UUID userId, String username, String code) {
    UserTotp enrollment =
        totp.findById(userId)
            .orElseThrow(
                () -> new ApiException(HttpStatus.BAD_REQUEST, "TOTP_NOT_ENABLED", "未启用动态口令"));
    if (!enrollment.isEnabled()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "TOTP_NOT_ENABLED", "未启用动态口令");
    }
    if (!verifyTotpCode(enrollment, code) && !consumeRecoveryCode(userId, code)) {
      throw new MfaVerificationException("动态口令或恢复码不正确");
    }
    totp.delete(enrollment);
    for (MfaRecoveryCode row : recoveryCodes.findByUserId(userId)) {
      recoveryCodes.delete(row);
    }
    audit.record(
        username,
        AuditAction.MFA_TOTP_DISABLED,
        "USER",
        userId.toString(),
        AuditOutcome.SUCCESS,
        null);
  }

  /**
   * Verifies a TOTP code for sign-in and rejects replayed time steps.
   *
   * @param userId account UUID
   * @param code submitted six-digit code
   * @return whether the code is valid
   */
  @Transactional
  public boolean verifyTotpForLogin(UUID userId, String code) {
    UserTotp enrollment = totp.findById(userId).orElse(null);
    return enrollment != null && enrollment.isEnabled() && verifyTotpCode(enrollment, code);
  }

  private boolean verifyTotpCode(UserTotp enrollment, String code) {
    String secret = cipher.decrypt(enrollment.getSecret());
    long step = totpService.verifyStep(secret, code, Instant.now());
    if (step < 0) {
      return false;
    }
    if (enrollment.getLastUsedStep() != null && step <= enrollment.getLastUsedStep()) {
      return false;
    }
    enrollment.setLastUsedStep(step);
    totp.save(enrollment);
    return true;
  }

  /**
   * Verifies and consumes a single-use recovery code.
   *
   * @param userId account UUID
   * @param code submitted recovery code
   * @return whether the code was valid
   */
  @Transactional
  public boolean consumeRecoveryCode(UUID userId, String code) {
    String normalized = normalizeRecoveryCode(code);
    if (normalized.isEmpty()) {
      return false;
    }
    return recoveryCodes
        .findByUserIdAndCodeHashAndUsedAtIsNull(userId, sha256(normalized))
        .map(
            row -> {
              row.setUsedAt(Instant.now());
              recoveryCodes.save(row);
              return true;
            })
        .orElse(false);
  }

  /**
   * Verifies a TOTP code or consumes a recovery code for sign-in.
   *
   * @param userId account UUID
   * @param code TOTP or recovery code
   * @return whether a second factor matched
   */
  @Transactional
  public boolean verifySecondFactor(UUID userId, String code) {
    if (verifyTotpForLogin(userId, code)) {
      return true;
    }
    return consumeRecoveryCode(userId, code);
  }

  /**
   * Builds WebAuthn registration options for an account.
   *
   * @param user account enrolling a key
   * @return challenge and options
   */
  @Transactional
  public WebAuthnService.Options registrationOptions(User user) {
    return webAuthn.registrationOptions(
        user, webAuthnCredentials.findByUserIdOrderByCreatedAtAsc(user.getId()));
  }

  /**
   * Verifies and stores a WebAuthn registration.
   *
   * @param user account enrolling a key
   * @param challengeId persisted challenge id
   * @param payload browser response
   * @return stored credential
   */
  @Transactional
  public WebAuthnCredential registerWebAuthn(
      User user, UUID challengeId, WebAuthnService.RegistrationPayload payload) {
    WebAuthnCredential saved = webAuthn.verifyRegistration(user, challengeId, payload);
    audit.record(
        user.getUsername(),
        AuditAction.MFA_WEBAUTHN_REGISTERED,
        "USER",
        user.getId().toString(),
        AuditOutcome.SUCCESS,
        saved.getName());
    return saved;
  }

  /**
   * Lists an account's registered WebAuthn credentials.
   *
   * @param userId account UUID
   * @return credentials oldest first
   */
  @Transactional(readOnly = true)
  public List<WebAuthnCredential> webAuthnCredentials(UUID userId) {
    return webAuthnCredentials.findByUserIdOrderByCreatedAtAsc(userId);
  }

  /**
   * Builds WebAuthn assertion options for sign-in.
   *
   * @param user account signing in
   * @return challenge and options
   */
  @Transactional
  public WebAuthnService.Options assertionOptions(User user) {
    return webAuthn.assertionOptions(
        user, webAuthnCredentials.findByUserIdOrderByCreatedAtAsc(user.getId()));
  }

  /**
   * Verifies a WebAuthn assertion for sign-in.
   *
   * @param user account signing in
   * @param challengeId persisted challenge id
   * @param payload browser response
   */
  @Transactional
  public void verifyWebAuthnLogin(
      User user, UUID challengeId, WebAuthnService.AssertionPayload payload) {
    String credentialId = payload.id() != null ? payload.id() : payload.rawId();
    if (credentialId == null || credentialId.isBlank()) {
      throw new MfaVerificationException("缺少凭证标识");
    }
    WebAuthnCredential credential =
        webAuthnCredentials
            .findByCredentialId(credentialId)
            .orElseThrow(() -> new MfaVerificationException("安全密钥未注册"));
    webAuthn.verifyAssertion(user, challengeId, payload, credential);
  }

  /**
   * Removes one WebAuthn credential from an account.
   *
   * @param userId account UUID
   * @param username account login name for audit
   * @param credentialRowId credential row UUID
   */
  @Transactional
  public void removeWebAuthnCredential(UUID userId, String username, UUID credentialRowId) {
    WebAuthnCredential credential =
        webAuthnCredentials
            .findById(credentialRowId)
            .filter(row -> row.getUserId().equals(userId))
            .orElseThrow(
                () -> new ApiException(HttpStatus.NOT_FOUND, "MFA_CREDENTIAL_NOT_FOUND", "安全密钥不存在"));
    webAuthnCredentials.delete(credential);
    audit.record(
        username,
        AuditAction.MFA_WEBAUTHN_REMOVED,
        "USER",
        userId.toString(),
        AuditOutcome.SUCCESS,
        credential.getName());
  }

  /**
   * Looks up an account, rejecting unknown identifiers.
   *
   * @param userId account UUID
   * @return account
   */
  @Transactional(readOnly = true)
  public User requireUser(UUID userId) {
    return users
        .findById(userId)
        .orElseThrow(
            () -> new ApiException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "用户不存在"));
  }

  private List<String> replaceRecoveryCodes(UUID userId) {
    for (MfaRecoveryCode row : recoveryCodes.findByUserId(userId)) {
      recoveryCodes.delete(row);
    }
    List<String> plaintext = new ArrayList<>(RECOVERY_CODE_COUNT);
    Instant now = Instant.now();
    for (int index = 0; index < RECOVERY_CODE_COUNT; index++) {
      String code = randomRecoveryCode();
      plaintext.add(code);
      recoveryCodes.save(new MfaRecoveryCode(userId, sha256(normalizeRecoveryCode(code)), now));
    }
    return plaintext;
  }

  private String randomRecoveryCode() {
    StringBuilder code = new StringBuilder(9);
    for (int index = 0; index < 8; index++) {
      if (index == 4) {
        code.append('-');
      }
      code.append(RECOVERY_ALPHABET.charAt(random.nextInt(RECOVERY_ALPHABET.length())));
    }
    return code.toString();
  }

  private static String normalizeRecoveryCode(String code) {
    if (code == null) {
      return "";
    }
    return code.replace("-", "").replace(" ", "").trim().toUpperCase(Locale.ROOT);
  }

  private static String sha256(String value) {
    try {
      return HexFormat.of()
          .formatHex(
              MessageDigest.getInstance("SHA-256")
                  .digest(value.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException failure) {
      throw new IllegalStateException("SHA-256 is provided by every Java platform", failure);
    }
  }
}
