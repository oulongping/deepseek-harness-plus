package com.dsh.auth.enterprise;

import com.dsh.auth.config.AuthProperties;
import com.dsh.auth.enterprise.EnterpriseDtos.LicenseStatus;
import com.dsh.auth.user.UserRepository;
import com.dsh.auth.user.UserStatus;
import com.dsh.auth.web.ApiException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/**
 * License evaluation and enforcement. A signed license file is authoritative when configured;
 * otherwise the console fields remain an informational fallback. Enforcement is opt-in through
 * {@code auth.license.enforce} and covers client configuration, model gateway calls, and new seats.
 */
@Service
public class LicenseService {

  private static final Logger LOG = LoggerFactory.getLogger(LicenseService.class);
  private static final String CONFIG_KEY = "enterprise.config";

  private final AuthProperties properties;
  private final UserRepository users;
  private final EnterpriseSettingRepository settings;
  private final ObjectMapper objectMapper;

  /**
   * Creates the license service.
   *
   * @param properties deployment settings
   * @param users account repository for active seat counts
   * @param settings persisted enterprise settings used by the informational fallback
   * @param objectMapper JSON mapper
   */
  public LicenseService(
      AuthProperties properties,
      UserRepository users,
      EnterpriseSettingRepository settings,
      ObjectMapper objectMapper) {
    this.properties = properties;
    this.users = users;
    this.settings = settings;
    this.objectMapper = objectMapper;
  }

  /**
   * Computes the current license status from a signed license file or the console fallback.
   *
   * @return license status including source and enforcement flag
   */
  public LicenseStatus status() {
    long used = users.countByStatus(UserStatus.ACTIVE);
    String licenseFile = properties.licenseFile();
    if (licenseFile != null && !licenseFile.isBlank()) {
      return signedStatus(licenseFile, used);
    }
    return settingsStatus(used);
  }

  /**
   * Refuses client operation when enforcement is enabled and the license is unusable.
   *
   * @throws ApiException with 403 when the license is required, invalid, or expired
   */
  public void assertOperational() {
    if (!properties.licenseEnforce()) {
      return;
    }
    LicenseStatus status = status();
    switch (status.status()) {
      case "VALID", "WARNING", "OVER_SEATS" -> {
        // Existing deployments keep serving while nearing or auditing seat counts.
      }
      case "EXPIRED" -> throw new ApiException(
          HttpStatus.FORBIDDEN, "LICENSE_EXPIRED", "企业许可证已过期，请联系管理员更新许可证");
      case "INVALID" -> throw new ApiException(
          HttpStatus.FORBIDDEN, "LICENSE_INVALID", "企业许可证签名无效，请联系管理员更新许可证");
      default -> throw new ApiException(
          HttpStatus.FORBIDDEN, "LICENSE_REQUIRED", "当前部署未配置有效的企业许可证");
    }
  }

  /**
   * Enforces the operational license and the licensed seat cap before creating an account.
   *
   * @throws ApiException with 403 when the license blocks account creation or seats are full
   */
  public void assertSeatAvailable() {
    assertOperational();
    if (!properties.licenseEnforce()) {
      return;
    }
    LicenseStatus status = status();
    if (status.seats() > 0 && status.usedSeats() >= status.seats()) {
      throw new ApiException(
          HttpStatus.FORBIDDEN, "LICENSE_SEATS_EXCEEDED", "许可证席位已用尽，无法创建新账号");
    }
  }

  private LicenseStatus signedStatus(String licenseFile, long used) {
    boolean enforced = properties.licenseEnforce();
    String publicKeyText = properties.licensePublicKey() == null ? "" : properties.licensePublicKey().trim();
    try {
      String json = Files.readString(Path.of(licenseFile), StandardCharsets.UTF_8);
      JsonNode root = objectMapper.readTree(json);
      String subject = root.path("subject").asText("").trim();
      String expiresAt = root.path("expiresAt").asText("").trim();
      int seats = Math.max(0, root.path("seats").asInt(0));
      String signatureText = root.path("signature").asText("").trim();
      if (publicKeyText.isEmpty() || signatureText.isEmpty() || !verifyLicense(subject, expiresAt, seats, signatureText, publicKeyText)) {
        LOG.warn("signed license file {} failed Ed25519 verification", licenseFile);
        return new LicenseStatus(subject, expiresAt, seats, used, "INVALID", 0, "signed-file", enforced);
      }
      return evaluated(subject, expiresAt, seats, used, "signed-file", enforced);
    } catch (IOException | IllegalArgumentException failure) {
      LOG.warn("signed license file {} could not be read or parsed", licenseFile, failure);
      return new LicenseStatus("", "", 0, used, "INVALID", 0, "signed-file", enforced);
    }
  }

  private static boolean verifyLicense(
      String subject, String expiresAt, int seats, String signatureText, String publicKeyText) {
    try {
      PublicKey publicKey = KeyFactory.getInstance("Ed25519")
          .generatePublic(new X509EncodedKeySpec(Base64.getDecoder().decode(publicKeyText)));
      Signature verifier = Signature.getInstance("Ed25519");
      verifier.initVerify(publicKey);
      verifier.update((subject + "\n" + expiresAt + "\n" + seats).getBytes(StandardCharsets.UTF_8));
      return verifier.verify(Base64.getDecoder().decode(signatureText));
    } catch (GeneralSecurityException | IllegalArgumentException failure) {
      return false;
    }
  }

  private LicenseStatus settingsStatus(long used) {
    boolean enforced = properties.licenseEnforce();
    String subject = "";
    String expiresAt = "";
    int seats = 0;
    var stored = settings.findBySettingKey(CONFIG_KEY);
    if (stored.isPresent()) {
      try {
        JsonNode system = objectMapper.readTree(stored.get().getSettingValue()).path("system");
        subject = system.path("licenseSubject").asText("").trim();
        expiresAt = system.path("licenseExpiresAt").asText("").trim();
        seats = Math.max(0, system.path("licenseSeats").asInt(0));
      } catch (IOException failure) {
        LOG.warn("enterprise settings could not be parsed while evaluating license", failure);
      }
    }
    if (subject.isBlank() || expiresAt.isBlank()) {
      return new LicenseStatus(subject, expiresAt, seats, used, "UNLICENSED", 0, "settings", enforced);
    }
    return evaluated(subject, expiresAt, seats, used, "settings", enforced);
  }

  private ZoneId zone() {
    String value = properties.timezone();
    return ZoneId.of(value == null || value.isBlank() ? "UTC" : value.trim());
  }

  private LicenseStatus evaluated(
      String subject, String expiresAt, int seats, long used, String source, boolean enforced) {
    long daysRemaining;
    try {
      daysRemaining =
          ChronoUnit.DAYS.between(LocalDate.now(zone()), LocalDate.parse(expiresAt));
    } catch (DateTimeParseException malformed) {
      return new LicenseStatus(subject, expiresAt, seats, used, "INVALID", 0, source, enforced);
    }
    String status;
    if (daysRemaining < 0) {
      status = "EXPIRED";
    } else if (seats > 0 && used > seats) {
      status = "OVER_SEATS";
    } else if (daysRemaining <= 30 || (seats > 0 && used * 100 >= seats * 90L)) {
      status = "WARNING";
    } else {
      status = "VALID";
    }
    return new LicenseStatus(subject, expiresAt, seats, used, status, daysRemaining, source, enforced);
  }
}
