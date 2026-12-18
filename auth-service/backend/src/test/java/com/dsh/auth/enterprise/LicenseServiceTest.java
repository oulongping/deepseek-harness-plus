package com.dsh.auth.enterprise;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.dsh.auth.config.AuthProperties;
import com.dsh.auth.enterprise.EnterpriseDtos.LicenseStatus;
import com.dsh.auth.user.UserRepository;
import com.dsh.auth.user.UserStatus;
import com.dsh.auth.web.ApiException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyPairGenerator;
import java.security.Signature;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class LicenseServiceTest {

  @Test
  void verifiesSignedLicenseAndEnforcesExpiryAndSeats(@TempDir Path directory) throws Exception {
    var pair = KeyPairGenerator.getInstance("Ed25519").generateKeyPair();
    String subject = "星云科技有限公司";
    String expiresAt = LocalDate.now(ZoneOffset.UTC).plusDays(90).toString();
    int seats = 2;
    Signature signer = Signature.getInstance("Ed25519");
    signer.initSign(pair.getPrivate());
    signer.update((subject + "\n" + expiresAt + "\n" + seats).getBytes(StandardCharsets.UTF_8));
    String signature = Base64.getEncoder().encodeToString(signer.sign());
    Path license = directory.resolve("license.json");
    Files.writeString(
        license,
        "{\"subject\":\"" + subject + "\",\"expiresAt\":\"" + expiresAt + "\",\"seats\":" + seats
            + ",\"signature\":\"" + signature + "\"}",
        StandardCharsets.UTF_8);
    AuthProperties properties = mock(AuthProperties.class);
    when(properties.licenseFile()).thenReturn(license.toString());
    when(properties.licensePublicKey())
        .thenReturn(Base64.getEncoder().encodeToString(pair.getPublic().getEncoded()));
    when(properties.licenseEnforce()).thenReturn(true);
    UserRepository users = mock(UserRepository.class);
    when(users.countByStatus(UserStatus.ACTIVE)).thenReturn(2L);
    EnterpriseSettingRepository settings = mock(EnterpriseSettingRepository.class);
    when(settings.findBySettingKey(anyString())).thenReturn(Optional.empty());
    LicenseService service = new LicenseService(properties, users, settings, new ObjectMapper());

    LicenseStatus status = service.status();
    assertThat(status.status()).isEqualTo("WARNING");
    assertThat(status.source()).isEqualTo("signed-file");
    assertThat(status.enforced()).isTrue();
    service.assertOperational();
    assertThatThrownBy(service::assertSeatAvailable)
        .isInstanceOf(ApiException.class)
        .extracting("code")
        .isEqualTo("LICENSE_SEATS_EXCEEDED");

    Files.writeString(
        license,
        "{\"subject\":\"" + subject + "\",\"expiresAt\":\"" + expiresAt + "\",\"seats\":" + seats
            + ",\"signature\":\"AAAA\"}",
        StandardCharsets.UTF_8);
    assertThat(service.status().status()).isEqualTo("INVALID");
    assertThatThrownBy(service::assertOperational)
        .isInstanceOf(ApiException.class)
        .extracting("code")
        .isEqualTo("LICENSE_INVALID");

    when(properties.licenseEnforce()).thenReturn(false);
    service.assertOperational();
  }
}
