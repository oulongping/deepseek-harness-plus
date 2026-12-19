package com.dsh.auth.mfa;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import org.junit.jupiter.api.Test;

class TotpServiceTest {

  private final TotpService service = new TotpService();

  @Test
  void generatesSecretAndVerifiesCurrentWindowCode() {
    String secret = service.generateSecret();
    assertThat(secret).hasSize(32);
    Instant now = Instant.parse("2026-01-01T00:00:00Z");
    long step = now.getEpochSecond() / 30;
    String code = TotpService.code(TotpService.base32Decode(secret), step);

    assertThat(service.verifyStep(secret, code, now)).isEqualTo(step);
    assertThat(service.verifyStep(secret, code, now.plusSeconds(120))).isEqualTo(-1);
    assertThat(service.otpauthUri("DeepSeek Harness", "alice", secret))
        .contains("otpauth://totp/")
        .contains("secret=" + secret);
  }

  @Test
  void decodesRfc4648Base32() {
    assertThat(new String(TotpService.base32Decode("JBSWY3DPEHPK3PXP"), StandardCharsets.ISO_8859_1))
        .isEqualTo("Hello!\u00de\u00ad\u00be\u00ef");
  }
}
