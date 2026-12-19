package com.dsh.auth.mfa;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.dsh.auth.security.Actor;
import com.dsh.auth.user.dto.CreateUserRequest;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

/** Enrolls TOTP, confirms login challenges the second factor, and accepts a recovery code. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class MfaFlowIntegrationTest {

  @Autowired private MockMvc mockMvc;
  @Autowired private ObjectMapper objectMapper;
  @Autowired private com.dsh.auth.user.UserService userService;

  @Test
  void totpEnrollmentRequiresSecondFactorAtLogin() throws Exception {
    String username = "mfa-" + UUID.randomUUID().toString().substring(0, 8);
    String password = "Secret123!";
    userService.create(
        new Actor(UUID.randomUUID(), "test-operator"),
        new CreateUserRequest(
            username,
            password,
            "MFA User",
            username + "@example.com",
            Set.of("USER"),
            "dsh:instance-" + username,
            "https://" + username + ".example.com"));

    MockHttpSession session = new MockHttpSession();
    mockMvc
        .perform(
            post("/login")
                .param("username", username)
                .param("password", password)
                .with(csrf())
                .session(session))
        .andExpect(status().is3xxRedirection());

    MvcResult setupResult =
        mockMvc
            .perform(post("/api/mfa/totp/setup").session(session))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.secret").isNotEmpty())
            .andExpect(jsonPath("$.otpauthUri").isNotEmpty())
            .andReturn();
    String secret = json(setupResult).get("secret").asText();
    long step = Instant.now().getEpochSecond() / 30;
    String code = TotpService.code(TotpService.base32Decode(secret), step);

    MvcResult enableResult =
        mockMvc
            .perform(
                post("/api/mfa/totp/enable")
                    .session(session)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(objectMapper.writeValueAsString(java.util.Map.of("code", code))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.recoveryCodes.length()").value(10))
            .andReturn();
    String recoveryCode = json(enableResult).get("recoveryCodes").get(0).asText();

    MockHttpSession secondLogin = new MockHttpSession();
    mockMvc
        .perform(
            post("/login")
                .param("username", username)
                .param("password", password)
                .with(csrf())
                .session(secondLogin))
        .andExpect(status().is3xxRedirection())
        .andExpect(
            result ->
                assertThat(result.getResponse().getRedirectedUrl()).endsWith("/login/mfa"));
    assertThat(secondLogin.getAttribute(MfaLoginService.PENDING_USER)).isNotNull();
    mockMvc
        .perform(get("/api/mfa/status").session(secondLogin))
        .andExpect(status().isUnauthorized());

    mockMvc
        .perform(
            post("/login/mfa")
                .param("code", recoveryCode)
                .with(csrf())
                .session(secondLogin))
        .andExpect(status().is3xxRedirection());
    assertThat(secondLogin.getAttribute(MfaLoginService.PENDING_USER)).isNull();

    mockMvc
        .perform(get("/api/mfa/status").session(secondLogin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totpEnabled").value(true))
        .andExpect(jsonPath("$.recoveryCodesRemaining").value(9));
  }

  private JsonNode json(MvcResult result) throws Exception {
    return objectMapper.readTree(result.getResponse().getContentAsString());
  }
}
