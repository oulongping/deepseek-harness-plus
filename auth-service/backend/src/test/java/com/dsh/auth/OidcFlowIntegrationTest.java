package com.dsh.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.dsh.auth.security.Actor;
import com.dsh.auth.security.RefreshTokenHasher;
import com.dsh.auth.user.User;
import com.dsh.auth.user.UserRepository;
import com.dsh.auth.user.UserStatus;
import com.dsh.auth.user.UserService;
import com.dsh.auth.user.dto.CreateUserRequest;
import com.dsh.auth.user.dto.UpdateUserRequest;
import com.dsh.auth.user.dto.UserResponse;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** Exercises the OIDC contract used by the DSH Host and the admin-console PKCE flow. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class OidcFlowIntegrationTest {

  private static final String DSH_REDIRECT_URI = "http://127.0.0.1:8787/auth/callback";
  private static final String ADMIN_REDIRECT_URI = "http://localhost:5173/callback";

  @Autowired private MockMvc mockMvc;
  @Autowired private ObjectMapper objectMapper;
  @Autowired private UserService userService;
  @Autowired private UserRepository users;
  @Autowired private JdbcTemplate jdbcTemplate;
  @Autowired private RefreshTokenHasher refreshTokenHasher;

  /** Publishes discovery metadata under the configured issuer. */
  @Test
  void publishesDiscoveryAndJwks() throws Exception {
    mockMvc
        .perform(get("/.well-known/openid-configuration"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.issuer").value("http://localhost:8080"))
        .andExpect(
            jsonPath("$.authorization_endpoint").value("http://localhost:8080/oauth2/authorize"))
        .andExpect(jsonPath("$.token_endpoint").value("http://localhost:8080/oauth2/token"))
        .andExpect(jsonPath("$.jwks_uri").value("http://localhost:8080/oauth2/jwks"));

    mockMvc
        .perform(get("/oauth2/jwks"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.keys[0].kid").exists())
        .andExpect(jsonPath("$.keys[0].kty").value("RSA"));
  }

  /** Verifies the claims a per-user DSH Host requires, including instance binding and rotation. */
  @Test
  void issuesDshHostTokensWithInstanceBinding() throws Exception {
    String username = "dsh-alice";
    String password = "Secret123!";
    UserResponse alice =
        createUser(username, password, "dsh:instance-alice", Set.of("USER"), "Alice");

    MockHttpSession session = login(username, password);
    String verifier = randomVerifier();
    String code =
        authorize(
            session,
            "dsh-web",
            DSH_REDIRECT_URI,
            "openid profile email",
            "state-alice",
            "nonce-alice",
            s256(verifier));

    JsonNode tokens = exchangeCode("dsh-web", "test-client-secret", code, DSH_REDIRECT_URI, verifier);
    assertThat(tokens.hasNonNull("access_token")).isTrue();
    assertThat(tokens.hasNonNull("id_token")).isTrue();
    assertThat(tokens.hasNonNull("refresh_token")).isTrue();

    JsonNode claims = jwtClaims(tokens.get("id_token").asText());
    assertThat(claims.get("iss").asText()).isEqualTo("http://localhost:8080");
    assertThat(audience(claims)).contains("dsh-web");
    assertThat(claims.get("sub").asText()).isEqualTo(alice.id().toString());
    assertThat(claims.get("nonce").asText()).isEqualTo("nonce-alice");
    assertThat(claims.get("dsh_instance").asText()).isEqualTo("dsh:instance-alice");
    assertThat(claims.get("email").asText()).isEqualTo("dsh-alice@example.com");
    assertThat(claims.get("name").asText()).isEqualTo("Alice");
    assertThat(stringList(claims.get("roles"))).contains("USER");

    JsonNode accessClaims = jwtClaims(tokens.get("access_token").asText());
    assertThat(accessClaims.get("sub").asText()).isEqualTo(alice.id().toString());
    assertThat(accessClaims.get("dsh_instance").asText()).isEqualTo("dsh:instance-alice");

    String refreshToken = tokens.get("refresh_token").asText();
    MvcResult refreshed = refresh(refreshToken, "dsh-web", "test-client-secret");
    assertThat(refreshed.getResponse().getStatus()).isEqualTo(200);
    JsonNode rotated = objectMapper.readTree(refreshed.getResponse().getContentAsString());
    assertThat(rotated.get("refresh_token").asText()).isNotEqualTo(refreshToken);

    MvcResult replay = refresh(refreshToken, "dsh-web", "test-client-secret");
    assertThat(replay.getResponse().getStatus()).isEqualTo(400);
  }

  /** Ends the issuer session and returns the browser to the registered post-logout URL. */
  @Test
  void endsIssuerSessionAtTheRegisteredPostLogoutUri() throws Exception {
    String username = "dsh-logout";
    String password = "Secret123!";
    createUser(username, password, "dsh:instance-logout", Set.of("USER"), "Logout");

    MockHttpSession session = login(username, password);
    String verifier = randomVerifier();
    String code =
        authorize(
            session,
            "dsh-web",
            DSH_REDIRECT_URI,
            "openid profile email",
            "state-logout",
            "nonce-logout",
            s256(verifier));
    JsonNode tokens = exchangeCode("dsh-web", "test-client-secret", code, DSH_REDIRECT_URI, verifier);

    mockMvc
        .perform(
            get("/connect/logout")
                .queryParam("id_token_hint", tokens.get("id_token").asText())
                .queryParam("post_logout_redirect_uri", "http://127.0.0.1:8787/")
                .session(session))
        .andExpect(status().is3xxRedirection())
        .andExpect(header().string(HttpHeaders.LOCATION, "http://127.0.0.1:8787/"));
  }

  /** Ends the admin issuer session and returns the browser to the console home page. */
  @Test
  void endsAdminIssuerSessionAtConsoleHome() throws Exception {
    MockHttpSession session = login("admin", "ChangeMe123!");
    String verifier = randomVerifier();
    String code =
        authorize(
            session,
            "dsh-admin",
            ADMIN_REDIRECT_URI,
            "openid profile admin",
            "state-admin-logout",
            "nonce-admin-logout",
            s256(verifier));
    JsonNode tokens = exchangeCode("dsh-admin", null, code, ADMIN_REDIRECT_URI, verifier);

    mockMvc
        .perform(
            get("/connect/logout")
                .queryParam("id_token_hint", tokens.get("id_token").asText())
                .queryParam("post_logout_redirect_uri", "http://localhost:5173/")
                .session(session))
        .andExpect(status().is3xxRedirection())
        .andExpect(header().string(HttpHeaders.LOCATION, "http://localhost:5173/"));
  }

  /** Verifies the public admin-console flow, role gate, CORS, and account creation. */
  @Test
  void adminConsoleCanReadAndMutateAccounts() throws Exception {
    MockHttpSession session = login("admin", "ChangeMe123!");
    String verifier = randomVerifier();
    String code =
        authorize(
            session,
            "dsh-admin",
            ADMIN_REDIRECT_URI,
            "openid profile admin",
            "state-admin",
            "nonce-admin",
            s256(verifier));

    JsonNode tokens = exchangeCode("dsh-admin", null, code, ADMIN_REDIRECT_URI, verifier);
    String accessToken = tokens.get("access_token").asText();

    mockMvc
        .perform(get("/api/admin/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + accessToken))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.username").value("admin"))
        .andExpect(jsonPath("$.roles[0]").value("ADMIN"));

    mockMvc
        .perform(get("/api/admin/users").header(HttpHeaders.AUTHORIZATION, "Bearer " + accessToken))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items").isArray())
        .andExpect(jsonPath("$.total").isNumber());

    mockMvc
        .perform(
            post("/api/admin/users")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + accessToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "username", "console-bob",
                            "password", "Secret123!",
                            "displayName", "Bob",
                            "email", "bob@example.com",
                            "roles", List.of("USER"),
                            "dshInstance", "dsh:instance-bob",
                            "hostUrl", "https://dsh-bob.example.com"))))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.username").value("console-bob"))
        .andExpect(jsonPath("$.dshInstance").value("dsh:instance-bob"))
        .andExpect(jsonPath("$.status").value("ACTIVE"));

    mockMvc
        .perform(get("/api/admin/instances").header(HttpHeaders.AUTHORIZATION, "Bearer " + accessToken))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[0].dshInstance").exists());

    mockMvc
        .perform(
            options("/api/admin/users")
                .header(HttpHeaders.ORIGIN, "http://localhost:5173")
                .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "GET")
                .header(HttpHeaders.ACCESS_CONTROL_REQUEST_HEADERS, "authorization"))
        .andExpect(status().isOk())
        .andExpect(
            header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "http://localhost:5173"));

    mockMvc
        .perform(get("/api/admin/audit").header(HttpHeaders.AUTHORIZATION, "Bearer " + accessToken))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items").isArray());
  }

  /** Rejects an authenticated non-admin who requests the admin client's scopes. */
  @Test
  void nonAdminTokenCannotReachAdminApi() throws Exception {
    String username = "plain-user";
    createUser(username, "Secret123!", null, Set.of("USER"), "Plain User");
    MockHttpSession session = login(username, "Secret123!");

    String verifier = randomVerifier();
    String code =
        authorize(
            session,
            "dsh-admin",
            ADMIN_REDIRECT_URI,
            "openid profile admin",
            "state-plain",
            "nonce-plain",
            s256(verifier));
    JsonNode tokens = exchangeCode("dsh-admin", null, code, ADMIN_REDIRECT_URI, verifier);

    mockMvc
        .perform(
            get("/api/admin/users")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokens.get("access_token").asText()))
        .andExpect(status().isForbidden());
  }

  /** A disabled account cannot sign in, complete a pending authorization, or refresh tokens. */
  @Test
  void disablingAccountRevokesAccess() throws Exception {
    String username = "disabled-carol";
    String password = "Secret123!";
    UserResponse carol = createUser(username, password, "dsh:instance-carol", Set.of("USER"), "Carol");

    MockHttpSession session = login(username, password);
    String verifier = randomVerifier();
    String code =
        authorize(
            session,
            "dsh-web",
            DSH_REDIRECT_URI,
            "openid profile email",
            "state-carol",
            "nonce-carol",
            s256(verifier));
    JsonNode tokens = exchangeCode("dsh-web", "test-client-secret", code, DSH_REDIRECT_URI, verifier);
    String refreshToken = tokens.get("refresh_token").asText();

    User admin =
        users.findByUsername("admin").orElseThrow(() -> new AssertionError("admin not seeded"));
    userService.update(
        new Actor(admin.getId(), "admin"),
        carol.id(),
        new UpdateUserRequest(null, null, null, null, null, UserStatus.DISABLED, null));

    MockHttpSession rejected = new MockHttpSession();
    mockMvc
        .perform(
            post("/login")
                .param("username", username)
                .param("password", password)
                .with(csrf())
                .session(rejected))
        .andExpect(status().is3xxRedirection())
        .andExpect(header().string("Location", org.hamcrest.Matchers.containsString("/login?error")));

    MvcResult refreshResult = refresh(refreshToken, "dsh-web", "test-client-secret");
    assertThat(refreshResult.getResponse().getStatus()).isEqualTo(400);

    mockMvc
        .perform(
            get("/oauth2/authorize")
                .queryParam("response_type", "code")
                .queryParam("client_id", "dsh-web")
                .queryParam("redirect_uri", DSH_REDIRECT_URI)
                .queryParam("scope", "openid profile email")
                .queryParam("state", "state-after-disable")
                .queryParam("nonce", "nonce-after-disable")
                .queryParam("code_challenge", s256(randomVerifier()))
                .queryParam("code_challenge_method", "S256")
                .session(session))
        .andExpect(status().is3xxRedirection())
        .andExpect(header().string("Location", org.hamcrest.Matchers.containsString("/login")));
  }

  @Test
  void desktopPublicClientHashesRefreshTokensAndDetectsReuse() throws Exception {
    String username = "desktop-" + UUID.randomUUID().toString().substring(0, 8);
    createUser(username, "Secret123!", "dsh:instance-desktop", Set.of("USER"), "Desktop User");
    MockHttpSession session = login(username, "Secret123!");
    String verifier = randomVerifier();
    String code =
        authorize(
            session,
            "dsh-desktop",
            DSH_REDIRECT_URI,
            "openid profile email",
            "state-desktop",
            "nonce-desktop",
            s256(verifier));

    JsonNode tokens = exchangeCode("dsh-desktop", null, code, DSH_REDIRECT_URI, verifier);
    String refreshToken = tokens.get("refresh_token").asText();
    assertThat(refreshToken).isNotBlank();

    String storedHash = refreshTokenHasher.hash(refreshToken);
    assertThat(
            jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM oauth2_authorization WHERE refresh_token_value = ?",
                Integer.class,
                storedHash))
        .isEqualTo(1);
    assertThat(
            jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM oauth2_authorization WHERE refresh_token_value = ?",
                Integer.class,
                refreshToken))
        .isZero();
    String attributes =
        jdbcTemplate.queryForObject(
            "SELECT attributes FROM oauth2_authorization WHERE refresh_token_value = ?",
            String.class,
            storedHash);
    assertThat(attributes).doesNotContain(refreshToken);

    MvcResult rotatedResult = refresh(refreshToken, "dsh-desktop", null);
    assertThat(rotatedResult.getResponse().getStatus()).isEqualTo(200);
    String rotated =
        objectMapper.readTree(rotatedResult.getResponse().getContentAsString())
            .get("refresh_token")
            .asText();
    assertThat(rotated).isNotBlank().isNotEqualTo(refreshToken);

    assertThat(refresh(refreshToken, "dsh-desktop", null).getResponse().getStatus()).isEqualTo(400);
    assertThat(refresh(rotated, "dsh-desktop", null).getResponse().getStatus()).isEqualTo(400);
  }

  @Test
  void migratesLegacyPlaintextRefreshTokenAndDetectsReplay() throws Exception {
    String username = "legacy-" + UUID.randomUUID().toString().substring(0, 8);
    createUser(username, "Secret123!", "dsh:instance-legacy", Set.of("USER"), "Legacy User");
    MockHttpSession session = login(username, "Secret123!");
    String verifier = randomVerifier();
    String code =
        authorize(
            session,
            "dsh-desktop",
            DSH_REDIRECT_URI,
            "openid profile email",
            "state-legacy",
            "nonce-legacy",
            s256(verifier));
    JsonNode tokens = exchangeCode("dsh-desktop", null, code, DSH_REDIRECT_URI, verifier);
    String legacyToken = tokens.get("refresh_token").asText();
    String legacyHash = refreshTokenHasher.hash(legacyToken);

    jdbcTemplate.update(
        "UPDATE oauth2_authorization SET refresh_token_value = ? WHERE refresh_token_value = ?",
        legacyToken,
        legacyHash);

    MvcResult migrated = refresh(legacyToken, "dsh-desktop", null);
    assertThat(migrated.getResponse().getStatus()).isEqualTo(200);
    String rotated =
        objectMapper
            .readTree(migrated.getResponse().getContentAsString())
            .get("refresh_token")
            .asText();
    assertThat(rotated).isNotBlank().isNotEqualTo(legacyToken);
    assertThat(
            jdbcTemplate.queryForObject(
                "SELECT refresh_token_value FROM oauth2_authorization WHERE refresh_token_value = ?",
                String.class,
                refreshTokenHasher.hash(rotated)))
        .isEqualTo(refreshTokenHasher.hash(rotated));
    assertThat(
            jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM oauth2_refresh_token_history WHERE token_hash = ?",
                Integer.class,
                legacyHash))
        .isEqualTo(1);

    assertThat(refresh(legacyToken, "dsh-desktop", null).getResponse().getStatus()).isEqualTo(400);
    assertThat(refresh(rotated, "dsh-desktop", null).getResponse().getStatus()).isEqualTo(400);
  }

  @Test
  void desktopPublicClientRevokesRefreshTokenByIdentificationOnly() throws Exception {
    String username = "revoke-" + UUID.randomUUID().toString().substring(0, 8);
    createUser(username, "Secret123!", "dsh:instance-revoke", Set.of("USER"), "Revoke User");
    MockHttpSession session = login(username, "Secret123!");
    String verifier = randomVerifier();
    String code =
        authorize(
            session,
            "dsh-desktop",
            DSH_REDIRECT_URI,
            "openid profile email",
            "state-revoke",
            "nonce-revoke",
            s256(verifier));
    JsonNode tokens = exchangeCode("dsh-desktop", null, code, DSH_REDIRECT_URI, verifier);
    String refreshToken = tokens.get("refresh_token").asText();

    mockMvc
        .perform(
            post("/oauth2/revoke")
                .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .param("token", refreshToken)
                .param("client_id", "dsh-desktop"))
        .andExpect(status().isOk());

    assertThat(refresh(refreshToken, "dsh-desktop", null).getResponse().getStatus()).isEqualTo(400);
  }

  private UserResponse createUser(
      String username, String password, String instance, Set<String> roles, String displayName) {
    return userService.create(
        new Actor(UUID.randomUUID(), "test-operator"),
        new CreateUserRequest(
            username,
            password,
            displayName,
            username + "@example.com",
            roles,
            instance,
            instance == null ? null : "https://" + username + ".example.com"));
  }

  private MockHttpSession login(String username, String password) throws Exception {
    MockHttpSession session = new MockHttpSession();
    mockMvc
        .perform(
            post("/login")
                .param("username", username)
                .param("password", password)
                .with(csrf())
                .session(session))
        .andExpect(status().is3xxRedirection());
    return session;
  }

  private String authorize(
      MockHttpSession session,
      String clientId,
      String redirectUri,
      String scope,
      String state,
      String nonce,
      String challenge)
      throws Exception {
    MvcResult result =
        mockMvc
            .perform(
                get("/oauth2/authorize")
                    .queryParam("response_type", "code")
                    .queryParam("client_id", clientId)
                    .queryParam("redirect_uri", redirectUri)
                    .queryParam("scope", scope)
                    .queryParam("state", state)
                    .queryParam("nonce", nonce)
                    .queryParam("code_challenge", challenge)
                    .queryParam("code_challenge_method", "S256")
                    .session(session))
            .andExpect(status().is3xxRedirection())
            .andReturn();
    String location = result.getResponse().getRedirectedUrl();
    assertThat(location).isNotNull().startsWith(redirectUri);
    String code = queryParameter(location, "code");
    assertThat(code).isNotBlank();
    assertThat(queryParameter(location, "state")).isEqualTo(state);
    return code;
  }

  private JsonNode exchangeCode(
      String clientId, String clientSecret, String code, String redirectUri, String verifier)
      throws Exception {
    MockHttpServletRequestBuilder request =
        post("/oauth2/token")
            .contentType(MediaType.APPLICATION_FORM_URLENCODED)
            .param("grant_type", "authorization_code")
            .param("code", code)
            .param("redirect_uri", redirectUri)
            .param("code_verifier", verifier);
    if (clientSecret == null) {
      request.param("client_id", clientId);
    } else {
      request.header(HttpHeaders.AUTHORIZATION, basic(clientId, clientSecret));
    }
    MvcResult result = mockMvc.perform(request).andExpect(status().isOk()).andReturn();
    return objectMapper.readTree(result.getResponse().getContentAsString());
  }

  private MvcResult refresh(String refreshToken, String clientId, String clientSecret)
      throws Exception {
    MockHttpServletRequestBuilder request =
        post("/oauth2/token")
            .contentType(MediaType.APPLICATION_FORM_URLENCODED)
            .param("grant_type", "refresh_token")
            .param("refresh_token", refreshToken);
    if (clientSecret == null) {
      request.param("client_id", clientId);
    } else {
      request.header(HttpHeaders.AUTHORIZATION, basic(clientId, clientSecret));
    }
    return mockMvc.perform(request).andReturn();
  }

  private JsonNode jwtClaims(String token) throws Exception {
    return objectMapper.readTree(Base64.getUrlDecoder().decode(token.split("\\.")[1]));
  }

  private static List<String> audience(JsonNode claims) {
    JsonNode aud = claims.get("aud");
    if (aud.isArray()) {
      return stringList(aud);
    }
    return List.of(aud.asText());
  }

  private static List<String> stringList(JsonNode array) {
    List<String> values = new ArrayList<>();
    array.forEach(node -> values.add(node.asText()));
    return values;
  }

  private static String basic(String clientId, String secret) {
    return "Basic "
        + Base64.getEncoder()
            .encodeToString((clientId + ":" + secret).getBytes(StandardCharsets.UTF_8));
  }

  private static String randomVerifier() {
    byte[] bytes = new byte[48];
    new java.security.SecureRandom().nextBytes(bytes);
    return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
  }

  private static String s256(String verifier) throws Exception {
    byte[] digest =
        MessageDigest.getInstance("SHA-256")
            .digest(verifier.getBytes(StandardCharsets.US_ASCII));
    return Base64.getUrlEncoder().withoutPadding().encodeToString(digest);
  }

  private static String queryParameter(String url, String name) {
    String query = URI.create(url).getRawQuery();
    if (query == null) {
      return null;
    }
    for (String pair : query.split("&")) {
      int separator = pair.indexOf('=');
      if (separator > 0 && pair.substring(0, separator).equals(name)) {
        return URLDecoder.decode(pair.substring(separator + 1), StandardCharsets.UTF_8);
      }
    }
    return null;
  }
}
