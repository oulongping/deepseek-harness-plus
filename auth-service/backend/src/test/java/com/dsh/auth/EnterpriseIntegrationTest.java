package com.dsh.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.redirectedUrl;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.dsh.auth.enterprise.ClientDevice;
import com.dsh.auth.enterprise.ClientDeviceRepository;
import com.dsh.auth.enterprise.ClientPluginCallRepository;
import com.dsh.auth.enterprise.ClientPluginInstall;
import com.dsh.auth.enterprise.ClientPluginInstallRepository;
import com.dsh.auth.enterprise.DesktopUpdatePackageRepository;
import com.dsh.auth.account.AccountActionTokenRepository;
import com.dsh.auth.enterprise.ClientDiagnosticRepository;
import com.dsh.auth.enterprise.PersonalAccessTokenRepository;
import com.dsh.auth.audit.AuditAction;
import com.dsh.auth.audit.AuditLog;
import com.dsh.auth.audit.AuditLogRepository;
import com.dsh.auth.enterprise.EnterpriseSettingRepository;
import com.dsh.auth.enterprise.OrgDepartmentRepository;
import com.dsh.auth.enterprise.OrgQuotaRepository;
import com.dsh.auth.enterprise.OrgTeamRepository;
import com.dsh.auth.enterprise.PluginCatalogRepository;
import com.dsh.auth.enterprise.ProviderCredentialRepository;
import com.dsh.auth.enterprise.UsageDaily;
import com.dsh.auth.enterprise.UsageDailyRepository;
import com.dsh.auth.enterprise.UpdateReleaseRepository;
import com.dsh.auth.enterprise.UserQuotaRepository;
import com.dsh.auth.signing.AuthSigningKeyRepository;
import com.dsh.auth.user.User;
import com.dsh.auth.user.UserRepository;
import com.dsh.auth.user.UserStatus;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import java.util.zip.GZIPOutputStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.actuate.observability.AutoConfigureObservability;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/** Exercises the enterprise console API and the public plugin-market index. */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureObservability
@ActiveProfiles("test")
class EnterpriseIntegrationTest {

  @Autowired private MockMvc mockMvc;
  @Autowired private ObjectMapper objectMapper;
  @Autowired private UserRepository users;
  @Autowired private EnterpriseSettingRepository settings;
  @Autowired private PluginCatalogRepository plugins;
  @Autowired private UsageDailyRepository usage;
  @Autowired private UserQuotaRepository quotas;
  @Autowired private ClientDeviceRepository devices;
  @Autowired private ClientPluginInstallRepository pluginInstalls;
  @Autowired private ClientPluginCallRepository pluginCalls;
  @Autowired private DesktopUpdatePackageRepository desktopPackages;
  @Autowired private ClientDiagnosticRepository diagnostics;
  @Autowired private PersonalAccessTokenRepository accessTokens;
  @Autowired private AccountActionTokenRepository actionTokens;
  @Autowired private OrgQuotaRepository orgQuotas;
  @Autowired private OrgDepartmentRepository orgDepartments;
  @Autowired private OrgTeamRepository orgTeams;
  @Autowired private UpdateReleaseRepository releases;
  @Autowired private ProviderCredentialRepository providerCredentials;
  @Autowired private AuthSigningKeyRepository signingKeys;
  @Autowired private AuditLogRepository auditLogs;
  @Autowired private com.dsh.auth.federation.FederationSettingRepository federationSettings;
  @Autowired private org.springframework.jdbc.core.JdbcTemplate jdbc;
  @Autowired private org.springframework.security.crypto.password.PasswordEncoder passwordEncoder;

  @BeforeEach
  void resetEnterpriseState() {
    diagnostics.deleteAll();
    accessTokens.deleteAll();
    actionTokens.deleteAll();
    pluginInstalls.deleteAll();
    pluginCalls.deleteAll();
    desktopPackages.deleteAll();
    devices.deleteAll();
    orgTeams.deleteAll();
    orgDepartments.deleteAll();
    orgQuotas.deleteAll();
    releases.deleteAll();
    providerCredentials.deleteAll();
    usage.deleteAll();
    quotas.deleteAll();
    plugins.deleteAll();
    settings.deleteAll();
    federationSettings.deleteAll();
  }

  /** Returns defaults, saves a policy, and reads it back. */
  @Test
  void savesAndReadsEnterpriseConfig() throws Exception {
    mockMvc
        .perform(get("/api/admin/enterprise/config").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.defaultModel").value("deepseek-flash"))
        .andExpect(jsonPath("$.models").isArray());

    Map<String, Object> policy =
        Map.of(
            "models",
            List.of(
                Map.of(
                    "id", "deepseek-v4.1",
                    "name", "DeepSeek-V4.1",
                    "provider", "DeepSeek",
                    "enabled", true,
                    "contextWindow", 128000)),
            "defaultModel", "deepseek-v4.1",
            "reasoningEffort", "medium",
            "updates",
            List.of(
                Map.of(
                    "channel", "stable",
                    "version", "0.2.4",
                    "rolloutPercent", 35,
                    "mandatory", false,
                    "paused", false,
                    "publishedAt", "2026-12-05",
                    "deadline", "2026-12-08",
                    "notes", "灰度",
                    "releaseNotes", List.of("修复长时间会话内存增长", "插件市场支持离线包导入"))));

    mockMvc
        .perform(
            put("/api/admin/enterprise/config")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(policy)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.defaultModel").value("deepseek-v4.1"))
        .andExpect(jsonPath("$.updates[0].version").value("0.2.4"))
        .andExpect(jsonPath("$.updates[0].publishedAt").value("2026-12-05"))
        .andExpect(jsonPath("$.updates[0].deadline").value("2026-12-08"))
        .andExpect(jsonPath("$.updates[0].releaseNotes[1]").value("插件市场支持离线包导入"));

    mockMvc
        .perform(get("/api/admin/enterprise/config").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.reasoningEffort").value("medium"));
  }

  /** Publishes a catalog entry and exposes it through the unauthenticated index. */
  @Test
  void publishesCatalogEntryToPublicIndex() throws Exception {
    mockMvc
        .perform(
            post("/api/admin/enterprise/plugins")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "name", "@acme/kb",
                            "title", "企业知识库",
                            "version", "1.0.0",
                            "spec", "@acme/kb@1.0.0",
                            "status", "APPROVED",
                            "description", "知识库检索"))))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.status").value("APPROVED"));

    mockMvc
        .perform(get("/api/enterprise/plugin-market/index.json"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.format").value(1))
        .andExpect(jsonPath("$.plugins[0].name").value("@acme/kb"))
        .andExpect(jsonPath("$.plugins[0].distribution").value("OPTIONAL"))
        .andExpect(jsonPath("$.plugins[0].visibility").value("ALL"))
        .andExpect(jsonPath("$.plugins[0].versions[0].version").value("1.0.0"));
  }

  /** Lists approved plugins and uploaded installers on the unauthenticated homepage endpoints. */
  @Test
  void listsApprovedPluginsAndInstallersPublicly() throws Exception {
    mockMvc
        .perform(
            post("/api/admin/enterprise/plugins")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "name", "@acme/kb",
                            "title", "企业知识库",
                            "version", "1.0.0",
                            "spec", "@acme/kb@1.0.0",
                            "description", "知识库检索",
                            "detail", "## 使用说明\n\n连接企业知识库。",
                            "tags", "知识库,检索",
                            "type", "MCP",
                            "status", "APPROVED"))))
        .andExpect(status().isCreated());
    mockMvc
        .perform(
            post("/api/admin/enterprise/plugins")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "name", "@acme/bad-type",
                            "title", "无效类型",
                            "version", "1.0.0",
                            "spec", "@acme/bad-type@1.0.0",
                            "type", "UNKNOWN",
                            "status", "APPROVED"))))
        .andExpect(status().isBadRequest());
    mockMvc
        .perform(
            post("/api/admin/enterprise/plugins")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "name", "@acme/pending",
                            "title", "待审核插件",
                            "version", "1.0.0",
                            "spec", "@acme/pending@1.0.0",
                            "status", "REVIEW"))))
        .andExpect(status().isCreated());

    mockMvc
        .perform(get("/api/enterprise/plugins"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.length()").value(1))
        .andExpect(jsonPath("$[0].name").value("@acme/kb"))
        .andExpect(jsonPath("$[0].title").value("企业知识库"))
        .andExpect(jsonPath("$[0].detail").value("## 使用说明\n\n连接企业知识库。"))
        .andExpect(jsonPath("$[0].tags").value("知识库,检索"))
        .andExpect(jsonPath("$[0].type").value("MCP"));

    byte[] installer = "installer-bytes".getBytes(StandardCharsets.UTF_8);
    mockMvc
        .perform(
            post("/api/admin/enterprise/updates/publish")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "channel", "stable",
                            "version", "0.3.0",
                            "target", "win-x64",
                            "rolloutPercent", 100,
                            "mandatory", false,
                            "paused", false,
                            "publishedAt", "2026-12-06",
                            "notes", "桌面端 0.3.0",
                            "releaseNotes", List.of("修复登录态丢失", "支持在线更新")))))
        .andExpect(status().isCreated());
    mockMvc
        .perform(
            multipart("/api/admin/enterprise/updates/packages")
                .file(
                    new MockMultipartFile(
                        "file", "DSH-Setup-0.3.0.exe", "application/octet-stream", installer))
                .param("channel", "stable")
                .param("version", "0.3.0")
                .param("target", "win-x64")
                .with(admin()))
        .andExpect(status().isCreated());

    String response =
        mockMvc
            .perform(get("/api/enterprise/updates/packages"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].channel").value("stable"))
            .andExpect(jsonPath("$[0].version").value("0.3.0"))
            .andExpect(jsonPath("$[0].target").value("win-x64"))
            .andExpect(jsonPath("$[0].filename").value("DSH-Setup-0.3.0.exe"))
            .andExpect(jsonPath("$[0].size").value(installer.length))
            .andExpect(jsonPath("$[0].uploadedBy").doesNotExist())
            .andExpect(jsonPath("$[0].notes").value("桌面端 0.3.0"))
            .andExpect(jsonPath("$[0].releaseNotes[0]").value("修复登录态丢失"))
            .andExpect(jsonPath("$[0].releaseNotes[1]").value("支持在线更新"))
            .andReturn()
            .getResponse()
            .getContentAsString();
    String downloadUrl = objectMapper.readTree(response).get(0).get("downloadUrl").asText();
    mockMvc
        .perform(get(downloadUrl))
        .andExpect(status().isOk())
        .andExpect(content().bytes(installer));
  }

  /** Keeps installer changelogs available after their channel card left the current config. */
  @Test
  void servesInstallerChangelogFromReleaseHistory() throws Exception {
    mockMvc
        .perform(
            post("/api/admin/enterprise/updates/publish")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "channel", "stable",
                            "version", "0.3.1",
                            "target", "win-x64",
                            "rolloutPercent", 100,
                            "mandatory", false,
                            "paused", false,
                            "publishedAt", "2026-12-06",
                            "notes", "修复说明",
                            "releaseNotes", List.of("修复崩溃")))))
        .andExpect(status().isCreated());
    mockMvc
        .perform(
            put("/api/admin/enterprise/config")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("updates", List.of()))))
        .andExpect(status().isOk());
    mockMvc
        .perform(
            multipart("/api/admin/enterprise/updates/packages")
                .file(
                    new MockMultipartFile(
                        "file",
                        "DSH-Setup-0.3.1.exe",
                        "application/octet-stream",
                        new byte[] {1}))
                .param("channel", "stable")
                .param("version", "0.3.1")
                .param("target", "win-x64")
                .with(admin()))
        .andExpect(status().isCreated());

    mockMvc
        .perform(get("/api/enterprise/updates/packages"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[0].notes").value("修复说明"))
        .andExpect(jsonPath("$[0].releaseNotes[0]").value("修复崩溃"));
  }

  /** Accepts one client-built package, hides it until approval, then serves it to clients. */
  @Test
  void acceptsClientPluginSubmissionAndServesItAfterApproval() throws Exception {
    User alice =
        users
            .findByUsername("alice")
            .orElseGet(
                () -> {
                  User created = new User();
                  created.setUsername("alice");
                  created.setDisplayName("Alice");
                  created.setEmail("alice@example.com");
                  created.setPasswordHash("unused");
                  created.setStatus(UserStatus.ACTIVE);
                  created.setClientAuthorized(true);
                  return users.save(created);
                });
    byte[] tgz = gzip("{\"name\":\"@acme/demo\"}".getBytes(StandardCharsets.UTF_8));
    String response =
        mockMvc
            .perform(
                multipart("/api/enterprise/plugin-submissions")
                    .file(new MockMultipartFile("file", "acme-demo-1.0.0.tgz", "application/gzip", tgz))
                    .param("name", "@acme/demo")
                    .param("version", "1.0.0")
                    .param("title", "演示插件")
                    .param("description", "客户端提交")
                    .param("detail", "# 详细介绍\n\n正文")
                    .param("type", "SKILL")
                    .with(userToken(alice)))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.status").value("REVIEW"))
            .andExpect(jsonPath("$.submittedBy").value("alice"))
            .andExpect(jsonPath("$.detail").value("# 详细介绍\n\n正文"))
            .andExpect(jsonPath("$.type").value("SKILL"))
            .andExpect(jsonPath("$.artifactSize").value(tgz.length))
            .andReturn()
            .getResponse()
            .getContentAsString();
    String id = objectMapper.readTree(response).get("id").asText();

    mockMvc
        .perform(get("/api/enterprise/plugin-artifacts/{id}", id))
        .andExpect(status().isNotFound());
    mockMvc
        .perform(get("/api/admin/enterprise/plugins/{id}/artifact", id).with(userToken(alice)))
        .andExpect(status().isForbidden());
    mockMvc
        .perform(get("/api/admin/enterprise/plugins/{id}/artifact", id).with(admin()))
        .andExpect(status().isOk())
        .andExpect(content().bytes(tgz));

    mockMvc
        .perform(
            put("/api/admin/enterprise/plugins/{id}", id)
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "name", "@acme/demo",
                            "title", "演示插件",
                            "version", "1.0.0",
                            "spec", "@acme/demo@1.0.0",
                            "description", "客户端提交",
                            "distribution", "OPTIONAL",
                            "status", "REJECTED"))))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("REJECTED"))
        .andExpect(jsonPath("$.detail").value("# 详细介绍\n\n正文"));

    mockMvc
        .perform(
            put("/api/admin/enterprise/plugins/{id}", id)
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "name", "@acme/demo",
                            "title", "演示插件",
                            "version", "1.0.0",
                            "spec", "@acme/demo@1.0.0",
                            "description", "客户端提交",
                            "distribution", "OPTIONAL",
                            "status", "APPROVED"))))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("APPROVED"))
        .andExpect(
            jsonPath("$.spec")
                .value(org.hamcrest.Matchers.containsString("/api/enterprise/plugin-artifacts/")));

    mockMvc
        .perform(get("/api/enterprise/plugin-artifacts/{id}", id))
        .andExpect(status().isOk())
        .andExpect(header().exists("X-DSH-Signature"))
        .andExpect(header().exists("X-DSH-Sha256"))
        .andExpect(content().bytes(tgz));
    mockMvc
        .perform(get("/api/enterprise/config").with(userToken(alice)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.plugins.length()").value(1))
        .andExpect(jsonPath("$.plugins[0].name").value("@acme/demo"))
        .andExpect(jsonPath("$.plugins[0].author").value("Alice"))
        .andExpect(jsonPath("$.roles").isArray())
        .andExpect(jsonPath("$.department").value(""))
        .andExpect(jsonPath("$.lastSeenAt").doesNotExist())
        .andExpect(jsonPath("$.diagnosticsUpload").value(true))
        .andExpect(jsonPath("$.updateHistory").isArray())
        .andExpect(
            jsonPath("$.plugins[0].spec")
                .value(org.hamcrest.Matchers.containsString("/api/enterprise/plugin-artifacts/")));
    mockMvc
        .perform(get("/api/enterprise/plugin-market/index.json"))
        .andExpect(jsonPath("$.plugins.length()").value(0));

    mockMvc
        .perform(
            multipart("/api/enterprise/plugin-submissions")
                .file(new MockMultipartFile("file", "again.tgz", "application/gzip", tgz))
                .param("name", "@acme/demo")
                .param("version", "1.0.0")
                .with(userToken(alice)))
        .andExpect(status().isConflict());
    mockMvc
        .perform(
            multipart("/api/enterprise/plugin-submissions")
                .file(
                    new MockMultipartFile(
                        "file", "bad.tgz", "application/gzip", "nope".getBytes(StandardCharsets.UTF_8)))
                .param("name", "@acme/other")
                .param("version", "1.0.0")
                .with(userToken(alice)))
        .andExpect(status().isBadRequest());
  }

  /** Records a usage report and returns it through the admin aggregate. */
  @Test
  void reportsUsageAndAggregatesIt() throws Exception {
    mockMvc
        .perform(
            post("/api/enterprise/usage")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "model", "deepseek-v4.1-flash",
                            "usageDate", LocalDate.now(ZoneOffset.UTC).toString(),
                            "inputTokens", 1200,
                            "outputTokens", 800,
                            "requests", 2,
                            "cost", 0.12,
                            "source", "test"))))
        .andExpect(status().isNoContent());

    mockMvc
        .perform(get("/api/admin/enterprise/usage").param("days", "30").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.summary.tokens").value(2000))
        .andExpect(jsonPath("$.summary.requests").value(2))
        .andExpect(jsonPath("$.models[0].model").value("deepseek-v4.1-flash"));

    assertThat(usage.findAll()).hasSize(1);
  }

  /** Counts distinct installations per plugin package from the installed plugins heartbeats report. */
  @Test
  void countsInstalledPluginsFromHeartbeats() throws Exception {
    mockMvc
        .perform(
            post("/api/admin/enterprise/plugins")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "name", "@acme/kb",
                            "title", "企业知识库",
                            "version", "1.0.0",
                            "spec", "@acme/kb@1.0.0",
                            "status", "APPROVED"))))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.installs").value(0));

    reportInstalledPlugins(
        "device-a",
        List.of(
            Map.of("name", "@acme/kb", "version", "1.0.0"),
            Map.of("name", "@acme/other", "version", "2.0.0")));
    mockMvc
        .perform(get("/api/admin/enterprise/plugins").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].primary.installs").value(1));

    reportInstalledPlugins("device-b", List.of(Map.of("name", "@acme/kb", "version", "1.0.1")));
    mockMvc
        .perform(get("/api/admin/enterprise/plugins").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[0].primary.installs").value(2));

    // A heartbeat without the field leaves the last reported plugins in place.
    heartbeat("device-a", "0.2.3");
    mockMvc
        .perform(get("/api/admin/enterprise/plugins").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[0].primary.installs").value(2));

    // An empty report clears that installation's plugins; re-reporting the same package keeps one row.
    reportInstalledPlugins("device-b", List.of());
    mockMvc
        .perform(get("/api/admin/enterprise/plugins").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[0].primary.installs").value(1));

    reportInstalledPlugins("device-a", List.of(Map.of("name", "@acme/kb", "version", "1.0.2")));
    mockMvc
        .perform(get("/api/admin/enterprise/plugins").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[0].primary.installs").value(1));
    assertThat(pluginInstalls.findAll())
        .extracting(ClientPluginInstall::getPluginName, ClientPluginInstall::getPluginVersion)
        .containsExactly(org.assertj.core.groups.Tuple.tuple("@acme/kb", "1.0.2"));
  }

  /** Counts skill installs reported with the heartbeat and accumulates plugin and skill calls. */
  @Test
  void countsSkillInstallsAndPluginCalls() throws Exception {
    for (Map<String, String> entry : List.of(
        Map.of(
            "name", "@acme/kb",
            "title", "企业知识库",
            "version", "1.0.0",
            "spec", "@acme/kb@1.0.0",
            "status", "APPROVED"),
        Map.of(
            "name", "@skills/alpha",
            "title", "Alpha",
            "version", "1.0.0",
            "spec", "@skills/alpha@1.0.0",
            "status", "APPROVED",
            "type", "SKILL"))) {
      mockMvc
          .perform(
              post("/api/admin/enterprise/plugins")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(objectMapper.writeValueAsString(entry)))
          .andExpect(status().isCreated());
    }

    reportInstalledPlugins(
        "device-a",
        List.of(
            Map.of("name", "@acme/kb", "version", "1.0.0"),
            Map.of("name", "@skills/alpha", "version", "1.0.0")));
    String today = LocalDate.now(ZoneOffset.UTC).toString();
    String old = LocalDate.now(ZoneOffset.UTC).minusDays(40).toString();
    String future = LocalDate.now(ZoneOffset.UTC).plusDays(1).toString();
    mockMvc
        .perform(
            post("/api/enterprise/plugin-usage")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        List.of(
                            Map.of(
                                "deviceId", "device-a",
                                "pluginName", "@acme/kb",
                                "usageDate", today,
                                "calls", 3),
                            Map.of(
                                "deviceId", "device-a",
                                "pluginName", "@skills/alpha",
                                "usageDate", today,
                                "calls", 2),
                            Map.of(
                                "deviceId", "device-a",
                                "pluginName", "@acme/kb",
                                "usageDate", old,
                                "calls", 9),
                            Map.of(
                                "deviceId", "device-a",
                                "pluginName", "@acme/kb",
                                "usageDate", future,
                                "calls", 1)))))
        .andExpect(status().isNoContent());

    JsonNode adminRows =
        objectMapper
            .readTree(
                mockMvc
                    .perform(get("/api/admin/enterprise/plugins").with(admin()))
                    .andExpect(status().isOk())
                    .andReturn()
                    .getResponse()
                    .getContentAsString());
    JsonNode kb = pluginNamed(adminRows, "@acme/kb");
    assertThat(kb.path("installs").asInt()).isEqualTo(1);
    assertThat(kb.path("calls").asLong()).isEqualTo(3L);
    JsonNode skill = pluginNamed(adminRows, "@skills/alpha");
    assertThat(skill.path("installs").asInt()).isEqualTo(1);
    assertThat(skill.path("calls").asLong()).isEqualTo(2L);

    JsonNode clientRows =
        objectMapper
            .readTree(
                mockMvc
                    .perform(get("/api/enterprise/config").with(admin()))
                    .andExpect(status().isOk())
                    .andReturn()
                    .getResponse()
                    .getContentAsString())
            .get("plugins");
    JsonNode clientSkill = pluginNamed(clientRows, "@skills/alpha");
    assertThat(clientSkill.path("installs").asInt()).isEqualTo(1);
    assertThat(clientSkill.path("calls").asLong()).isEqualTo(2L);

    // Re-reporting replaces the day's cumulative total for the installation.
    mockMvc
        .perform(
            post("/api/enterprise/plugin-usage")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        List.of(
                            Map.of(
                                "deviceId", "device-a",
                                "pluginName", "@acme/kb",
                                "usageDate", today,
                                "calls", 5)))))
        .andExpect(status().isNoContent());
    mockMvc
        .perform(get("/api/admin/enterprise/plugins").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(2));
    JsonNode updated =
        pluginNamed(
            objectMapper.readTree(
                mockMvc
                    .perform(get("/api/admin/enterprise/plugins").with(admin()))
                    .andReturn()
                    .getResponse()
                    .getContentAsString()),
            "@acme/kb");
    assertThat(updated.path("calls").asLong()).isEqualTo(5L);
  }

  /** Counts approved artifact downloads per package across versions and ignores review downloads. */
  @Test
  void countsPluginDownloadsAcrossVersions() throws Exception {
    byte[] tgz = gzip("{\"name\":\"@acme/dl\"}".getBytes(StandardCharsets.UTF_8));
    String first = createPluginWithArtifact("@acme/dl", "1.0.0", tgz);
    String second = createPluginWithArtifact("@acme/dl", "1.1.0", tgz);

    mockMvc
        .perform(get("/api/admin/enterprise/plugins/{id}/artifact", first).with(admin()))
        .andExpect(status().isOk());
    mockMvc
        .perform(get("/api/admin/enterprise/plugins").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].versions.length()").value(2))
        .andExpect(jsonPath("$.items[0].primary.downloads").value(0));

    mockMvc.perform(get("/api/enterprise/plugin-artifacts/{id}", first)).andExpect(status().isOk());
    mockMvc.perform(get("/api/enterprise/plugin-artifacts/{id}", first)).andExpect(status().isOk());
    mockMvc
        .perform(get("/api/enterprise/plugin-artifacts/{id}", second))
        .andExpect(status().isOk());

    JsonNode adminRows =
        objectMapper.readTree(
            mockMvc
                .perform(get("/api/admin/enterprise/plugins").with(admin()))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString());
    JsonNode versions = adminRows.path("items").get(0).path("versions");
    assertThat(versions).hasSize(2);
    for (JsonNode row : versions) {
      assertThat(row.path("downloads").asLong()).isEqualTo(3L);
    }
    mockMvc
        .perform(get("/api/enterprise/plugins"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[0].downloads").value(3));
    JsonNode clientPlugins =
        objectMapper
            .readTree(
                mockMvc
                    .perform(get("/api/enterprise/config").with(admin()))
                    .andExpect(status().isOk())
                    .andReturn()
                    .getResponse()
                    .getContentAsString())
            .get("plugins");
    assertThat(pluginNamed(clientPlugins, "@acme/dl").path("downloads").asLong()).isEqualTo(3L);
  }

  private String createPluginWithArtifact(String name, String version, byte[] tgz) throws Exception {
    String response =
        mockMvc
            .perform(
                post("/api/admin/enterprise/plugins")
                    .with(admin())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        objectMapper.writeValueAsString(
                            Map.of(
                                "name", name,
                                "title", "下载插件",
                                "version", version,
                                "spec", name + "@" + version,
                                "status", "APPROVED"))))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    String id = objectMapper.readTree(response).get("id").asText();
    mockMvc
        .perform(
            multipart("/api/admin/enterprise/plugins/{id}/artifact", id)
                .file(
                    new MockMultipartFile(
                        "file",
                        name.substring(1).replace('/', '-') + "-" + version + ".tgz",
                        "application/gzip",
                        tgz))
                .with(admin()))
        .andExpect(status().isOk());
    mockMvc
        .perform(
            put("/api/admin/enterprise/plugins/{id}", id)
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "name", name,
                            "title", "下载插件",
                            "version", version,
                            "spec", name + "@" + version,
                            "status", "APPROVED"))))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("APPROVED"));
    return id;
  }

  private static JsonNode pluginNamed(JsonNode rows, String name) {
    JsonNode items = rows.isObject() && rows.has("items") ? rows.path("items") : rows;
    for (JsonNode row : items) {
      if (name.equals(row.path("name").asText())) {
        return row.has("primary") ? row.path("primary") : row;
      }
    }
    throw new AssertionError("plugin row not found: " + name);
  }

  private void reportInstalledPlugins(String deviceId, List<Map<String, String>> plugins)
      throws Exception {
    mockMvc
        .perform(
            post("/api/enterprise/heartbeat")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of("deviceId", deviceId, "appVersion", "0.2.3", "installedPlugins", plugins))))
        .andExpect(status().isOk());
  }

  /** Registers one device from its heartbeat and exposes it to the admin client list. */
  @Test
  void registersDeviceHeartbeatAndAcknowledgesPolicy() throws Exception {
    String policyVersion =
        objectMapper
            .readTree(
                mockMvc
                    .perform(get("/api/enterprise/config").with(admin()))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.policyVersion").isNotEmpty())
                    .andReturn()
                    .getResponse()
                    .getContentAsString())
            .get("policyVersion")
            .asText();

    mockMvc
        .perform(
            post("/api/enterprise/heartbeat")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "deviceId", "device-1",
                            "deviceName", "MacBook Pro",
                            "platform", "macOS",
                            "arch", "arm64",
                            "appVersion", "0.2.3",
                            "policyVersion", policyVersion))))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.policyVersion").value(policyVersion))
        .andExpect(jsonPath("$.policyUpToDate").value(true));

    mockMvc
        .perform(get("/api/admin/enterprise/clients").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[0].primary.deviceId").value("device-1"))
        .andExpect(jsonPath("$.items[0].primary.deviceName").value("MacBook Pro"))
        .andExpect(jsonPath("$.items[0].primary.platform").value("macOS"))
        .andExpect(jsonPath("$.items[0].primary.arch").value("arm64"))
        .andExpect(jsonPath("$.items[0].primary.version").value("0.2.3"))
        .andExpect(jsonPath("$.items[0].primary.online").value(true))
        .andExpect(jsonPath("$.items[0].primary.policyUpToDate").value(true))
        .andExpect(jsonPath("$.items[0].primary.compliant").value(true))
        .andExpect(jsonPath("$.items[0].primary.complianceIssues").isEmpty())
        .andExpect(jsonPath("$.items[0].primary.updateStatus").value("CURRENT"))
        .andExpect(jsonPath("$.items[0].primary.lastSeenAt").exists());

    mockMvc
        .perform(
            post("/api/enterprise/heartbeat")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of("deviceId", "device-1", "policyVersion", "stale"))))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.policyUpToDate").value(false));

    mockMvc
        .perform(get("/api/admin/enterprise/clients").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[0].primary.policyVersion").value("stale"))
        .andExpect(jsonPath("$.items[0].primary.policyUpToDate").value(false));

    assertThat(devices.count()).isEqualTo(1);
  }

  /** Deletes only offline installations and audits individual and bulk cleanup. */
  @Test
  void deletesOnlyOfflineClientDevices() throws Exception {
    User admin = adminUser();
    Instant now = Instant.now();
    saveDevice(admin.getId(), "online-device", now.minusSeconds(60));
    saveDevice(admin.getId(), "stale-device", now.minus(40, java.time.temporal.ChronoUnit.DAYS));
    saveDevice(admin.getId(), "recent-device", now.minus(2, java.time.temporal.ChronoUnit.DAYS));

    mockMvc
        .perform(
            delete("/api/admin/enterprise/clients/" + admin.getId() + "/devices/online-device")
                .with(admin()))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("DEVICE_ONLINE"));

    mockMvc
        .perform(
            delete("/api/admin/enterprise/clients/" + admin.getId() + "/devices/stale-device")
                .with(admin()))
        .andExpect(status().isNoContent());

    mockMvc
        .perform(
            delete("/api/admin/enterprise/clients/devices")
                .param("days", "30")
                .with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.deleted").value(0));

    saveDevice(admin.getId(), "another-stale-device", now.minus(60, java.time.temporal.ChronoUnit.DAYS));
    mockMvc
        .perform(
            delete("/api/admin/enterprise/clients/devices")
                .param("days", "30")
                .with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.deleted").value(1));

    assertThat(devices.findAll())
        .extracting(ClientDevice::getDeviceId)
        .containsExactlyInAnyOrder("online-device", "recent-device");
    assertThat(auditLogs.findAll())
        .anyMatch(entry -> AuditAction.CLIENT_DEVICE_DELETED.name().equals(entry.getAction()));
  }

  private void saveDevice(UUID userId, String deviceId, Instant lastSeenAt) {
    ClientDevice device = new ClientDevice();
    device.setUserId(userId);
    device.setDeviceId(deviceId);
    device.setFirstSeenAt(lastSeenAt.minusSeconds(60));
    device.setLastSeenAt(lastSeenAt);
    device.setDeviceName("MacBook Pro");
    device.setPlatform("macOS");
    devices.save(device);
  }

  /** Reports every unmet client-policy requirement for an outdated device. */
  @Test
  void reportsClientPolicyComplianceIssues() throws Exception {
    mockMvc
        .perform(
            post("/api/enterprise/heartbeat")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "deviceId", "device-old",
                            "platform", "iOS",
                            "appVersion", "0.1.0"))))
        .andExpect(status().isOk());

    mockMvc
        .perform(get("/api/admin/enterprise/clients").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[0].primary.compliant").value(false))
        .andExpect(jsonPath("$.items[0].primary.complianceIssues[0]").value("VERSION"))
        .andExpect(jsonPath("$.items[0].primary.complianceIssues[1]").value("PLATFORM"));
  }

  /** Rejects a heartbeat without a bearer token. */
  @Test
  void rejectsUnauthenticatedHeartbeat() throws Exception {
    mockMvc
        .perform(
            post("/api/enterprise/heartbeat")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("deviceId", "device-1"))))
        .andExpect(status().isUnauthorized());
  }

  /** Updates a quota and reads the stored allowance back. */
  @Test
  void updatesQuota() throws Exception {
    User admin = adminUser();
    mockMvc
        .perform(
            put("/api/admin/enterprise/quotas/" + admin.getId())
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("monthlyTokens", 50000000, "monthlyCost", 2000))))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.monthlyTokens").value(50000000));

    mockMvc
        .perform(get("/api/admin/enterprise/quotas").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.defaults.monthlyTokens").value(30000000));
  }

  /** Returns the organization directory and member assignments. */
  @Test
  void readsOrganizationDirectory() throws Exception {
    mockMvc
        .perform(get("/api/admin/enterprise/org").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalMembers").isNumber());

    mockMvc
        .perform(get("/api/admin/enterprise/org/members").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[0].username").exists())
        .andExpect(jsonPath("$.summary.total").isNumber());
  }

  /** Filters and paginates the grouped console lists on the server. */
  @Test
  void paginatesAndFiltersGroupedAdminLists() throws Exception {
    User admin = adminUser();
    UUID bobId = null;
    try {
      String created =
          mockMvc
              .perform(
                  post("/api/admin/users")
                      .with(admin())
                      .contentType(MediaType.APPLICATION_JSON)
                      .content(
                          objectMapper.writeValueAsString(
                              Map.of(
                                  "username", "bob.paged",
                                  "password", "StrongPass123!",
                                  "displayName", "Bob Paged",
                                  "email", "bob.paged@example.com",
                                  "roles", List.of("USER")))))
              .andExpect(status().isCreated())
              .andReturn()
              .getResponse()
              .getContentAsString();
      bobId = UUID.fromString(objectMapper.readTree(created).get("id").asText());
      mockMvc
          .perform(
              patch("/api/admin/enterprise/users/" + bobId + "/org")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(
                          Map.of("department", "研发中心", "team", "平台组"))))
          .andExpect(status().isNoContent());

      heartbeat("device-old", "Studio", "macOS", "0.2.3");
      heartbeat("device-new", "Studio", "macOS", "0.2.4");

      mockMvc
          .perform(get("/api/admin/enterprise/clients").with(admin()))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.total").value(1))
          .andExpect(jsonPath("$.items[0].installationCount").value(2))
          .andExpect(jsonPath("$.summary.installations").value(2))
          .andExpect(jsonPath("$.summary.devices").value(1))
          .andExpect(jsonPath("$.facets.versions[0]").value("0.2.3"));
      mockMvc
          .perform(
              get("/api/admin/enterprise/clients")
                  .param("groupBy", "installation")
                  .param("page", "0")
                  .param("size", "1")
                  .with(admin()))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.total").value(2))
          .andExpect(jsonPath("$.items.length()").value(1));
      mockMvc
          .perform(
              get("/api/admin/enterprise/clients")
                  .param("version", "0.2.3")
                  .param("status", "ONLINE")
                  .with(admin()))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.total").value(1))
          .andExpect(jsonPath("$.items[0].primary.version").value("0.2.3"));
      mockMvc
          .perform(get("/api/admin/enterprise/clients/summary").with(admin()))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.installations").value(2))
          .andExpect(jsonPath("$.versions.length()").value(1))
          .andExpect(jsonPath("$.versions[0].version").value("0.2.4"))
          .andExpect(jsonPath("$.targets[0].target").value("mac-x64"));
      mockMvc
          .perform(get("/api/admin/enterprise/clients/" + admin.getId() + "/history").with(admin()))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.length()").value(2));

      mockMvc
          .perform(
              get("/api/admin/enterprise/quotas")
                  .param("query", "admin")
                  .param("status", "healthy")
                  .param("sort", "name")
                  .param("page", "0")
                  .param("size", "1")
                  .with(admin()))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.items.length()").value(1))
          .andExpect(jsonPath("$.items[0].username").value("admin"))
          .andExpect(jsonPath("$.total").value(1))
          .andExpect(jsonPath("$.summary.members").isNumber())
          .andExpect(jsonPath("$.summary.personalCount").isNumber());

      for (Map<String, Object> plugin :
          List.<Map<String, Object>>of(
              Map.of(
                  "name", "@acme/paged",
                  "title", "分页插件",
                  "version", "1.0.0",
                  "spec", "@acme/paged@1.0.0",
                  "type", "MCP",
                  "status", "APPROVED"),
              Map.of(
                  "name", "@acme/paged",
                  "title", "分页插件",
                  "version", "1.1.0",
                  "spec", "@acme/paged@1.1.0",
                  "type", "PLUGIN",
                  "status", "REVIEW"),
              Map.of(
                  "name", "@acme/other",
                  "title", "其他插件",
                  "version", "1.0.0",
                  "spec", "@acme/other@1.0.0",
                  "status", "APPROVED"))) {
        mockMvc
            .perform(
                post("/api/admin/enterprise/plugins")
                    .with(admin())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(objectMapper.writeValueAsString(plugin)))
            .andExpect(status().isCreated());
      }
      mockMvc
          .perform(get("/api/admin/enterprise/plugins").with(admin()))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.total").value(2))
          .andExpect(jsonPath("$.counts.ALL").value(2))
          .andExpect(jsonPath("$.counts.REVIEW").value(1))
          .andExpect(jsonPath("$.counts.APPROVED").value(1));
      mockMvc
          .perform(
              get("/api/admin/enterprise/plugins")
                  .param("status", "REVIEW")
                  .param("type", "MCP")
                  .param("query", "分页")
                  .with(admin()))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.total").value(1))
          .andExpect(jsonPath("$.items[0].name").value("@acme/paged"))
          .andExpect(jsonPath("$.items[0].status").value("REVIEW"))
          .andExpect(jsonPath("$.items[0].primary.version").value("1.1.0"))
          .andExpect(jsonPath("$.items[0].versions.length()").value(2));
      mockMvc
          .perform(
              get("/api/admin/enterprise/plugins")
                  .param("page", "0")
                  .param("size", "1")
                  .with(admin()))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.total").value(2))
          .andExpect(jsonPath("$.items.length()").value(1));

      mockMvc
          .perform(
              get("/api/admin/enterprise/org/members")
                  .param("query", "bob")
                  .with(admin()))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.total").value(1))
          .andExpect(jsonPath("$.items[0].username").value("bob.paged"))
          .andExpect(jsonPath("$.summary.total").value(org.hamcrest.Matchers.greaterThanOrEqualTo(2)));
      mockMvc
          .perform(
              get("/api/admin/enterprise/org/members")
                  .param("authorization", "UNAUTHORIZED")
                  .param("department", "研发中心")
                  .param("team", "平台组")
                  .with(admin()))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.total").value(1))
          .andExpect(jsonPath("$.items[0].username").value("bob.paged"));
      mockMvc
          .perform(
              get("/api/admin/enterprise/org/members")
                  .param("page", "0")
                  .param("size", "1")
                  .with(admin()))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.items.length()").value(1))
          .andExpect(jsonPath("$.size").value(1));

      mockMvc
          .perform(
              patch("/api/admin/users/client-authorization/scope")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(
                          Map.of(
                              "department", "研发中心",
                              "team", "平台组",
                              "clientAuthorized", true))))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.updated").value(1));
      mockMvc
          .perform(
              get("/api/admin/enterprise/org/members")
                  .param("query", "bob.paged")
                  .with(admin()))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.items[0].clientAuthorized").value(true));
      mockMvc
          .perform(
              patch("/api/admin/users/client-authorization/scope")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(
                          Map.of(
                              "department", "研发中心",
                              "team", "平台组",
                              "clientAuthorized", false))))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.updated").value(1));
    } finally {
      if (bobId != null) {
        users.deleteById(bobId);
      }
    }
  }

  /** Maintains departments and teams and replaces a member's previous organization. */
  @Test
  void maintainsOrganizationsAndReplacesMemberAssignment() throws Exception {
    User admin = adminUser();
    String previousDepartment = admin.getDepartment();
    String previousTeam = admin.getTeam();
    try {
      mockMvc
          .perform(
              post("/api/admin/enterprise/org/departments")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(objectMapper.writeValueAsString(Map.of("name", "研发中心"))))
          .andExpect(status().isCreated());
      mockMvc
          .perform(
              post("/api/admin/enterprise/org/departments/研发中心/teams")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(objectMapper.writeValueAsString(Map.of("name", "平台组"))))
          .andExpect(status().isCreated());

      JsonNode organization = readJson(get("/api/admin/enterprise/org"));
      assertThat(findUnit(organization, "研发中心")).isNotNull();
      assertThat(findUnit(organization, "研发中心").path("members").asLong()).isZero();
      assertThat(findTeam(findUnit(organization, "研发中心"), "平台组")).isNotNull();

      mockMvc
          .perform(
              patch("/api/admin/enterprise/users/" + admin.getId() + "/org")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(
                          Map.of("department", "研发中心", "team", "平台组"))))
          .andExpect(status().isNoContent());
      assertThat(findMember(readJson(get("/api/admin/enterprise/org/members")), "admin")
              .path("department")
              .asText())
          .isEqualTo("研发中心");

      mockMvc
          .perform(
              post("/api/admin/enterprise/org/departments")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(objectMapper.writeValueAsString(Map.of("name", "产品部"))))
          .andExpect(status().isCreated());
      mockMvc
          .perform(
              put("/api/admin/enterprise/quotas/orgs/产品部")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(
                          Map.of(
                              "monthlyTokens",
                              1000,
                              "monthlyCost",
                              10,
                              "overLimitAction",
                              "WARN",
                              "degradeModel",
                              ""))))
          .andExpect(status().isOk());
      mockMvc
          .perform(
              put("/api/admin/enterprise/config")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(
                          Map.of(
                              "policyGroups",
                              List.of(
                                  Map.of(
                                      "name", "产品部策略",
                                      "departments", List.of("产品部"),
                                      "minVersion", "",
                                      "updateChannel", "stable",
                                      "telemetryEnabled", true))))))
          .andExpect(status().isOk());
      mockMvc
          .perform(
              patch("/api/admin/enterprise/users/" + admin.getId() + "/org")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(
                          Map.of("department", "产品部", "team", ""))))
          .andExpect(status().isNoContent());

      organization = readJson(get("/api/admin/enterprise/org"));
      assertThat(findUnit(organization, "研发中心").path("members").asLong()).isZero();
      assertThat(findUnit(organization, "产品部").path("members").asLong()).isEqualTo(1);
      assertThat(findMember(readJson(get("/api/admin/enterprise/org/members")), "admin")
              .path("department")
              .asText())
          .isEqualTo("产品部");

      mockMvc
          .perform(
              patch("/api/admin/enterprise/org/departments/产品部")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(objectMapper.writeValueAsString(Map.of("name", "产品中心"))))
          .andExpect(status().isNoContent());
      organization = readJson(get("/api/admin/enterprise/org"));
      assertThat(findUnit(organization, "产品部")).isNull();
      assertThat(findUnit(organization, "产品中心").path("members").asLong()).isEqualTo(1);
      assertThat(findMember(readJson(get("/api/admin/enterprise/org/members")), "admin")
              .path("department")
              .asText())
          .isEqualTo("产品中心");
      JsonNode quotas = readJson(get("/api/admin/enterprise/quotas/orgs"));
      assertThat(findDepartment(quotas, "产品部")).isNull();
      assertThat(findDepartment(quotas, "产品中心")).isNotNull();
      JsonNode config = readJson(get("/api/admin/enterprise/config"));
      assertThat(
              config.path("policyGroups").get(0).path("departments").get(0).asText())
          .isEqualTo("产品中心");

      mockMvc
          .perform(
              patch("/api/admin/enterprise/org/departments/研发中心/teams/平台组")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(objectMapper.writeValueAsString(Map.of("name", "平台架构"))))
          .andExpect(status().isNoContent());
      organization = readJson(get("/api/admin/enterprise/org"));
      assertThat(findTeam(findUnit(organization, "研发中心"), "平台组")).isNull();
      assertThat(findTeam(findUnit(organization, "研发中心"), "平台架构")).isNotNull();

      mockMvc
          .perform(
              delete("/api/admin/enterprise/org/departments/研发中心/teams/平台架构")
                  .with(admin()))
          .andExpect(status().isNoContent());
      assertThat(
              findTeam(
                  findUnit(readJson(get("/api/admin/enterprise/org")), "研发中心"), "平台架构"))
          .isNull();

      mockMvc
          .perform(delete("/api/admin/enterprise/org/departments/产品中心").with(admin()))
          .andExpect(status().isNoContent());
      assertThat(findUnit(readJson(get("/api/admin/enterprise/org")), "产品中心")).isNull();
      JsonNode member = findMember(readJson(get("/api/admin/enterprise/org/members")), "admin");
      assertThat(member.path("department").isNull() || member.path("department").asText().isEmpty())
          .isTrue();
      config = readJson(get("/api/admin/enterprise/config"));
      assertThat(config.path("policyGroups").get(0).path("departments")).isEmpty();
    } finally {
      User restored = adminUser();
      restored.setDepartment(previousDepartment);
      restored.setTeam(previousTeam);
      users.save(restored);
      orgTeams.deleteAll();
      orgDepartments.deleteAll();
    }
  }

  private JsonNode readJson(org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder request)
      throws Exception {
    return objectMapper.readTree(
        mockMvc.perform(request.with(admin())).andExpect(status().isOk()).andReturn()
            .getResponse()
            .getContentAsString());
  }

  private static JsonNode findUnit(JsonNode organization, String name) {
    for (JsonNode unit : organization.path("units")) {
      if (name.equals(unit.path("department").asText())) {
        return unit;
      }
    }
    return null;
  }

  private static JsonNode findTeam(JsonNode unit, String name) {
    if (unit == null) {
      return null;
    }
    for (JsonNode team : unit.path("teams")) {
      if (name.equals(team.path("team").asText())) {
        return team;
      }
    }
    return null;
  }

  private static JsonNode findMember(JsonNode members, String username) {
    JsonNode items = members.isObject() && members.has("items") ? members.path("items") : members;
    for (JsonNode member : items) {
      if (username.equals(member.path("username").asText())) {
        return member;
      }
    }
    throw new AssertionError("member not found: " + username);
  }

  private static JsonNode findDepartment(JsonNode rows, String name) {
    for (JsonNode row : rows) {
      if (name.equals(row.path("department").asText())) {
        return row;
      }
    }
    return null;
  }

  /** Publishes release metadata and applies the channel rollout to each installation. */
  @Test
  void publishesUpdateMetadataAndEvaluatesRollout() throws Exception {
    saveUpdates(updateRow(100, false));
    mockMvc
        .perform(get("/api/enterprise/config").with(admin()).header("x-dsh-device-id", "device-1"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.updateChannel.channel").value("stable"))
        .andExpect(jsonPath("$.updateChannel.version").value("0.2.4"))
        .andExpect(jsonPath("$.updateChannel.mandatory").value(true))
        .andExpect(jsonPath("$.updateChannel.publishedAt").value("2026-12-05"))
        .andExpect(jsonPath("$.updateChannel.deadline").value("2026-12-08"))
        .andExpect(jsonPath("$.updateChannel.releaseNotes[0]").value("修复长时间会话内存增长"))
        .andExpect(jsonPath("$.updateChannel.eligible").value(true));

    saveUpdates(updateRow(50, false));
    List<Boolean> eligibility = new ArrayList<>();
    for (int index = 0; index < 12; index++) {
      eligibility.add(readClientConfig("device-" + index).get("updateChannel").get("eligible").asBoolean());
    }
    assertThat(eligibility).contains(true);
    assertThat(eligibility).contains(false);

    mockMvc
        .perform(get("/api/enterprise/config").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.updateChannel.eligible").value(false));

    saveUpdates(updateRow(100, true));
    mockMvc
        .perform(get("/api/enterprise/config").with(admin()).header("x-dsh-device-id", "device-1"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.updateChannel.paused").value(true))
        .andExpect(jsonPath("$.updateChannel.eligible").value(false));
  }

  /** Classifies installations below the published release as pending or paused. */
  @Test
  void classifiesDeviceUpdateStatus() throws Exception {
    saveUpdates(updateRow(100, false));
    heartbeat("device-pending", "0.2.3");
    mockMvc
        .perform(get("/api/admin/enterprise/clients").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[0].primary.updateStatus").value("PENDING"));

    heartbeat("device-pending", "0.2.4");
    mockMvc
        .perform(get("/api/admin/enterprise/clients").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[0].primary.updateStatus").value("CURRENT"));

    saveUpdates(updateRow(100, true));
    heartbeat("device-pending", "0.2.3");
    mockMvc
        .perform(get("/api/admin/enterprise/clients").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[0].primary.updateStatus").value("PAUSED"));

    Map<String, Object> rollback = new java.util.HashMap<>(updateRow(100, false));
    rollback.put("allowDowngrade", true);
    saveUpdates(rollback);
    heartbeat("device-pending", "0.2.5");
    mockMvc
        .perform(get("/api/admin/enterprise/clients").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[0].primary.updateStatus").value("PENDING"));
  }

  /** Applies organization-scoped model visibility to the signed-in client. */
  @Test
  void appliesModelScopesAndReportsProviders() throws Exception {
    User admin = adminUser();
    String previousDepartment = admin.getDepartment();
    try {
      mockMvc
          .perform(
              patch("/api/admin/enterprise/users/" + admin.getId() + "/org")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(
                          Map.of("department", "研发中心", "team", "平台组"))))
          .andExpect(status().isNoContent());

      mockMvc
          .perform(
              put("/api/admin/enterprise/config")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(
                          Map.of(
                              "providers",
                              List.of(
                                  Map.of(
                                      "id", "deepseek",
                                      "name", "DeepSeek 私有网关",
                                      "endpoint", "https://llm.example.com/v1",
                                      "credentialRef", "vault://deepseek",
                                      "enabled", true)),
                              "models",
                              List.of(
                                  Map.of(
                                      "id", "deepseek-v4.1",
                                      "name", "DeepSeek-V4.1",
                                      "providerId", "deepseek",
                                      "provider", "DeepSeek 私有网关",
                                      "capabilities", List.of("推理", "工具"),
                                      "enabled", true,
                                      "contextWindow", 128000,
                                      "inputPrice", 2,
                                      "outputPrice", 8),
                                  Map.of(
                                      "id", "qwen2.5-72b",
                                      "name", "Qwen2.5-72B",
                                      "providerId", "local",
                                      "provider", "本地推理",
                                      "capabilities", List.of("通用"),
                                      "enabled", true,
                                      "contextWindow", 32768,
                                      "inputPrice", 0.8,
                                      "outputPrice", 2)),
                              "modelScopes",
                              List.of(
                                  Map.of(
                                      "scope", "研发中心",
                                      "modelIds", List.of("deepseek-v4.1"),
                                      "defaultModel", "deepseek-v4.1"))))))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.providers[0].name").value("DeepSeek 私有网关"))
          .andExpect(jsonPath("$.models[0].capabilities[1]").value("工具"));

      mockMvc
          .perform(get("/api/enterprise/config").with(admin()))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.models.length()").value(1))
          .andExpect(jsonPath("$.models[0].id").value("deepseek-v4.1"))
          .andExpect(jsonPath("$.models[0].protocol").value("anthropic"))
          .andExpect(jsonPath("$.defaultModel").value("deepseek-v4.1"))
          .andExpect(jsonPath("$.clientPolicy.allowExternalEndpoints").value(false));
    } finally {
      User restored = adminUser();
      restored.setDepartment(previousDepartment);
      users.save(restored);
    }
  }

  /** Applies a department quota to members without an explicit account quota. */
  @Test
  void appliesDepartmentQuotaToMembersWithoutExplicitQuota() throws Exception {
    User admin = adminUser();
    String previousDepartment = admin.getDepartment();
    try {
      mockMvc
          .perform(
              patch("/api/admin/enterprise/users/" + admin.getId() + "/org")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(
                          Map.of("department", "research", "team", "platform"))))
          .andExpect(status().isNoContent());

      mockMvc
          .perform(
              put("/api/admin/enterprise/quotas/orgs/research")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(
                          Map.of(
                              "monthlyTokens", 1000,
                              "monthlyCost", 10,
                              "overLimitAction", "DEGRADE",
                              "degradeModel", "qwen2.5-72b"))))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.department").value("research"))
          .andExpect(jsonPath("$.overLimitAction").value("DEGRADE"))
          .andExpect(jsonPath("$.members").value(1));

      reportUsage("qwen2.5-72b", 600, 600, "0");

      JsonNode organizations =
          objectMapper
              .readTree(
                  mockMvc
                      .perform(get("/api/admin/enterprise/quotas").with(admin()))
                      .andExpect(status().isOk())
                      .andReturn()
                      .getResponse()
                      .getContentAsString())
              .get("organizations");
      JsonNode research = null;
      for (JsonNode row : organizations) {
        if (row.get("department").asText().equals("research")) {
          research = row;
        }
      }
      assertThat(research).isNotNull();
      assertThat(research.get("usedTokens").asLong()).isEqualTo(1200);
      assertThat(research.get("configured").asBoolean()).isTrue();
      assertThat(research.get("overLimitMembers").asLong()).isEqualTo(1);

      mockMvc
          .perform(get("/api/admin/enterprise/quotas").with(admin()))
          .andExpect(status().isOk())
          .andExpect(
              jsonPath("$.items[?(@.username == 'admin')].monthlyTokens")
                  .value(org.hamcrest.Matchers.contains(1000)))
          .andExpect(
              jsonPath("$.items[?(@.username == 'admin')].quotaSource")
                  .value(org.hamcrest.Matchers.contains("DEPARTMENT")));

      mockMvc
          .perform(get("/api/enterprise/config").with(admin()))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.monthlyTokens").value(1000))
          .andExpect(jsonPath("$.overLimit").value(true))
          .andExpect(jsonPath("$.overLimitAction").value("DEGRADE"))
          .andExpect(jsonPath("$.degradeModel").value("qwen2.5-72b"));
    } finally {
      User restored = adminUser();
      restored.setDepartment(previousDepartment);
      users.save(restored);
    }
  }

  /** Filters audit records by text, action, and outcome. */
  @Test
  void filtersAuditRecords() throws Exception {
    auditLogs.deleteAll();
    AuditLog matching = new AuditLog();
    matching.setActor("filter-actor");
    matching.setAction("LOGIN_SUCCESS");
    matching.setOutcome("SUCCESS");
    matching.setIpAddress("10.0.0.9");
    matching.setDetail("filter-target");
    auditLogs.save(matching);
    AuditLog other = new AuditLog();
    other.setActor("someone-else");
    other.setAction("USER_CREATED");
    other.setOutcome("FAILURE");
    auditLogs.save(other);

    mockMvc
        .perform(
            get("/api/admin/audit")
                .param("query", "filter-actor")
                .param("action", "LOGIN_SUCCESS")
                .param("outcome", "SUCCESS")
                .with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].actor").value("filter-actor"));
    mockMvc
        .perform(get("/api/admin/audit").param("action", "USER_CREATED").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].actor").value("someone-else"));
    mockMvc
        .perform(get("/api/admin/audit").param("action", "NOT_AN_ACTION").with(admin()))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("INVALID_AUDIT_ACTION"));
  }

  /** Issues a SCIM token and syncs users and departments through the SCIM 2.0 endpoints. */
  @Test
  void syncsDirectoryThroughScim() throws Exception {
    mockMvc
        .perform(get("/scim/v2/ServiceProviderConfig"))
        .andExpect(status().isUnauthorized());
    String rotated =
        mockMvc
            .perform(post("/api/admin/enterprise/scim/token").with(admin()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.token").isNotEmpty())
            .andExpect(jsonPath("$.status.configured").value(true))
            .andReturn()
            .getResponse()
            .getContentAsString();
    String token = objectMapper.readTree(rotated).get("token").asText();

    mockMvc
        .perform(
            get("/scim/v2/ServiceProviderConfig")
                .header("Authorization", "Bearer " + token))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.patch.supported").value(true));

    String created =
        mockMvc
            .perform(
                post("/scim/v2/Users")
                    .header("Authorization", "Bearer " + token)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        objectMapper.writeValueAsString(
                            Map.of(
                                "schemas", List.of("urn:ietf:params:scim:schemas:core:2.0:User"),
                                "userName", "scim.alice",
                                "displayName", "SCIM Alice",
                                "emails", List.of(Map.of("value", "scim.alice@example.com", "primary", true)),
                                "active", true,
                                "urn:ietf:params:scim:schemas:extension:enterprise:2.0:User",
                                Map.of("department", "研发中心")))))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.userName").value("scim.alice"))
            .andExpect(jsonPath("$.active").value(true))
            .andReturn()
            .getResponse()
            .getContentAsString();
    String userId = objectMapper.readTree(created).get("id").asText();

    mockMvc
        .perform(
            get("/scim/v2/Users")
                .header("Authorization", "Bearer " + token)
                .param("filter", "userName eq \"scim.alice\""))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalResults").value(1))
        .andExpect(jsonPath("$.Resources[0].id").value(userId));

    JsonNode groups =
        objectMapper.readTree(
            mockMvc
                .perform(
                    get("/scim/v2/Groups").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString());
    boolean groupContainsUser = false;
    for (JsonNode group : groups.get("Resources")) {
      if (!"研发中心".equals(group.get("displayName").asText())) continue;
      for (JsonNode member : group.get("members")) {
        groupContainsUser |= userId.equals(member.get("value").asText());
      }
    }
    assertThat(groupContainsUser).isTrue();

    mockMvc
        .perform(
            patch("/scim/v2/Users/" + userId)
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "schemas", List.of("urn:ietf:params:scim:api:messages:2.0:PatchOp"),
                            "Operations", List.of(Map.of("op", "replace", "path", "active", "value", false))))))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.active").value(false));

    mockMvc
        .perform(
            delete("/scim/v2/Users/" + userId)
                .header("Authorization", "Bearer " + token))
        .andExpect(status().isNoContent());
    mockMvc
        .perform(
            get("/scim/v2/Users/" + userId).header("Authorization", "Bearer " + token))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.active").value(false));
    users.deleteById(UUID.fromString(userId));
  }

  /** Compares client-recorded custom-model usage with received reports. */
  @Test
  void reconcilesCustomModelUsage() throws Exception {
    reportUsage("ollama/qwen2.5-coder", 60, 40, "0");
    LocalDate today = LocalDate.now(ZoneOffset.UTC);
    mockMvc
        .perform(
            post("/api/enterprise/local-usage")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        List.of(
                            Map.of(
                                "deviceId", "device-reconcile",
                                "usageDate", today.toString(),
                                "model", "ollama/qwen2.5-coder",
                                "tokens", 90,
                                "requests", 2),
                            Map.of(
                                "deviceId", "device-reconcile",
                                "usageDate", today.toString(),
                                "model", "deepseek-flash",
                                "tokens", 500,
                                "requests", 5)))))
        .andExpect(status().isNoContent());
    mockMvc
        .perform(
            get("/api/admin/enterprise/usage/reconciliation")
                .param("days", "7")
                .with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.rows.length()").value(1))
        .andExpect(jsonPath("$.rows[0].model").value("ollama/qwen2.5-coder"))
        .andExpect(jsonPath("$.rows[0].localTokens").value(90))
        .andExpect(jsonPath("$.rows[0].reportedTokens").value(100))
        .andExpect(jsonPath("$.rows[0].diffPercent").value(11.1))
        .andExpect(jsonPath("$.rows[0].status").value("MISMATCH"))
        .andExpect(jsonPath("$.mismatches").value(1));
  }

  /** Exports audit records as a UTF-8 CSV attachment. */
  @Test
  void exportsAuditCsv() throws Exception {
    var response =
        mockMvc
            .perform(get("/api/admin/audit/export").with(admin()))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse();
    assertThat(response.getContentType()).contains("text/csv");
    assertThat(response.getHeader("Content-Disposition")).contains("audit.csv");
    assertThat(response.getContentAsString())
        .contains("time,actor,action,targetType,targetId,outcome,ipAddress,detail");
  }

  /** Publishes a release into history and rolls the channel back to it. */
  @Test
  void publishesAndRollsBackUpdateRelease() throws Exception {
    String created =
        mockMvc
            .perform(
                post("/api/admin/enterprise/updates/publish")
                    .with(admin())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        objectMapper.writeValueAsString(
                            Map.of(
                                "channel", "stable",
                                "version", "0.2.4",
                                "rolloutPercent", 35,
                                "mandatory", true,
                                "paused", false,
                                "publishedAt", "2026-12-06",
                                "deadline", "2026-12-08",
                                "notes", "灰度",
                                "releaseNotes", List.of("修复内存增长", "离线插件导入")))))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.version").value("0.2.4"))
            .andExpect(jsonPath("$.createdBy").value("admin"))
            .andReturn()
            .getResponse()
            .getContentAsString();
    String releaseId = objectMapper.readTree(created).get("id").asText();

    mockMvc
        .perform(get("/api/enterprise/config").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.updateChannel.version").value("0.2.4"))
        .andExpect(jsonPath("$.updateChannel.rolloutPercent").value(35))
        .andExpect(jsonPath("$.updateChannel.allowDowngrade").value(false));

    mockMvc
        .perform(get("/api/admin/enterprise/updates/history").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[0].id").value(releaseId))
        .andExpect(jsonPath("$[0].releaseNotes[1]").value("离线插件导入"));

    mockMvc
        .perform(
            post("/api/admin/enterprise/updates/" + releaseId + "/rollback")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("reason", " "))))
        .andExpect(status().isBadRequest());
    mockMvc
        .perform(
            post("/api/admin/enterprise/updates/" + releaseId + "/rollback")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("reason", "修复严重问题"))))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.version").value("0.2.4"))
        .andExpect(jsonPath("$.rolloutPercent").value(100))
        .andExpect(jsonPath("$.notes").value("灰度"))
        .andExpect(jsonPath("$.rollbackReason").value("修复严重问题"))
        .andExpect(jsonPath("$.releaseNotes[0]").value("修复内存增长"));

    mockMvc
        .perform(get("/api/enterprise/config").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.updateChannel.version").value("0.2.4"))
        .andExpect(jsonPath("$.updateChannel.allowDowngrade").value(true))
        .andExpect(jsonPath("$.updateChannel.notes").value("灰度"))
        .andExpect(jsonPath("$.updateChannel.rollbackReason").value("修复严重问题"));

    mockMvc
        .perform(get("/api/admin/enterprise/updates/history").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.length()").value(2));

    mockMvc
        .perform(delete("/api/admin/enterprise/updates/" + releaseId).with(admin()))
        .andExpect(status().isNoContent());

    mockMvc
        .perform(get("/api/admin/enterprise/updates/history").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.length()").value(1));

    mockMvc
        .perform(delete("/api/admin/enterprise/updates/" + releaseId).with(admin()))
        .andExpect(status().isNotFound());
  }

  /** Publishes one release per platform target without replacing another target's current version. */
  @Test
  void isolatesPlatformUpdateReleases() throws Exception {
    mockMvc
        .perform(
            post("/api/admin/enterprise/updates/publish")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "channel", "stable",
                            "version", "0.2.5",
                            "target", "win-x64",
                            "supportedSystems", List.of("Windows 10", "Windows 11"),
                            "rolloutPercent", 100,
                            "mandatory", false,
                            "paused", false,
                            "publishedAt", "2026-12-06",
                            "notes", "Windows 版本",
                            "releaseNotes", List.of("Windows 修复")))))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.target").value("win-x64"))
        .andExpect(jsonPath("$.supportedSystems[0]").value("Windows 10"))
        .andExpect(jsonPath("$.supportedSystems[1]").value("Windows 11"));

    mockMvc
        .perform(
            post("/api/admin/enterprise/updates/publish")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "channel", "stable",
                            "version", "0.2.6",
                            "target", "mac-arm64",
                            "supportedSystems", List.of("macOS 13 及以上"),
                            "rolloutPercent", 100,
                            "mandatory", false,
                            "paused", false,
                            "publishedAt", "2026-12-07",
                            "notes", "macOS 版本",
                            "releaseNotes", List.of("macOS 修复")))))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.target").value("mac-arm64"));

    mockMvc
        .perform(
            post("/api/admin/enterprise/updates/publish")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "channel", "stable",
                            "version", "0.2.7",
                            "target", "win-arm64",
                            "supportedSystems", List.of("Windows 11 及以上"),
                            "rolloutPercent", 100,
                            "mandatory", false,
                            "paused", false,
                            "publishedAt", "2026-12-08",
                            "notes", "Windows ARM64 版本",
                            "releaseNotes", List.of("Windows ARM64 修复")))))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.target").value("win-arm64"));

    registerClient("client-win", "Windows", "x64", "0.2.4");
    registerClient("client-win-arm", "Windows", "arm64", "0.2.4");
    registerClient("client-mac", "macOS", "arm64", "0.2.4");

    assertThat(readClientConfig("client-win").get("updateChannel").get("version").asText())
        .isEqualTo("0.2.5");
    assertThat(readClientConfig("client-win").get("updateChannel").get("target").asText())
        .isEqualTo("win-x64");
    assertThat(readClientConfig("client-win-arm").get("updateChannel").get("version").asText())
        .isEqualTo("0.2.7");
    assertThat(readClientConfig("client-win-arm").get("updateChannel").get("target").asText())
        .isEqualTo("win-arm64");
    assertThat(readClientConfig("client-mac").get("updateChannel").get("version").asText())
        .isEqualTo("0.2.6");
    assertThat(readClientConfig("client-mac").get("updateChannel").get("target").asText())
        .isEqualTo("mac-arm64");

    mockMvc
        .perform(get("/api/admin/enterprise/updates/rollout").param("target", "win-x64").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.update.version").value("0.2.5"))
        .andExpect(jsonPath("$.update.target").value("win-x64"))
        .andExpect(jsonPath("$.update.supportedSystems[0]").value("Windows 10"));
    mockMvc
        .perform(get("/api/admin/enterprise/updates/rollout").param("target", "win-arm64").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.update.version").value("0.2.7"))
        .andExpect(jsonPath("$.update.target").value("win-arm64"))
        .andExpect(jsonPath("$.update.supportedSystems[0]").value("Windows 11 及以上"));
    mockMvc
        .perform(get("/api/admin/enterprise/updates/rollout").param("target", "mac-arm64").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.update.version").value("0.2.6"))
        .andExpect(jsonPath("$.update.target").value("mac-arm64"));

    mockMvc
        .perform(post("/api/admin/enterprise/updates/publish").with(admin())
            .contentType(MediaType.APPLICATION_JSON)
            .content(objectMapper.writeValueAsString(Map.of("channel", "stable", "version", "0.2.8", "target", "tvos"))))
        .andExpect(status().isBadRequest());
  }

  /** Serves the Windows ARM64 update feed from its uploaded installer. */
  @Test
  void servesWindowsArm64UpdateFeed() throws Exception {
    mockMvc
        .perform(
            post("/api/admin/enterprise/updates/publish")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "channel", "stable",
                            "version", "0.3.2",
                            "target", "win-arm64",
                            "rolloutPercent", 100,
                            "mandatory", false,
                            "paused", false,
                            "publishedAt", "2026-12-08",
                            "notes", "Windows ARM64 版本",
                            "releaseNotes", List.of("Windows ARM64 修复")))))
        .andExpect(status().isCreated());
    mockMvc
        .perform(
            multipart("/api/admin/enterprise/updates/packages")
                .file(
                    new MockMultipartFile(
                        "file",
                        "deepseek-harness-plus-0.3.2-win-arm64.exe",
                        "application/octet-stream",
                        "arm64-installer".getBytes(StandardCharsets.UTF_8)))
                .param("channel", "stable")
                .param("version", "0.3.2")
                .param("target", "win-arm64")
                .with(admin()))
        .andExpect(status().isCreated());
    mockMvc
        .perform(get("/api/enterprise/updates/feed/win-arm64/stable.yml"))
        .andExpect(status().isOk())
        .andExpect(content().string(containsString("version: \"0.3.2\"")))
        .andExpect(content().string(containsString("dshSignature:")))
        .andExpect(content().string(not(containsString("dshAllowDowngrade"))));
  }

  /** Marks a rolled-back feed as allowing downgrade and clears the marker on the next publish. */
  @Test
  void rollbackUpdateFeedAllowsClientDowngrade() throws Exception {
    publishAndUpload("0.3.2");
    publishAndUpload("0.3.3");
    String history =
        mockMvc
            .perform(get("/api/admin/enterprise/updates/history").with(admin()))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    String releaseId = null;
    for (JsonNode entry : objectMapper.readTree(history)) {
      if ("0.3.2".equals(entry.get("version").asText())) {
        releaseId = entry.get("id").asText();
      }
    }
    assertThat(releaseId).isNotNull();
    mockMvc
        .perform(
            post("/api/admin/enterprise/updates/" + releaseId + "/rollback")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("reason", "回滚验证"))))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.version").value("0.3.2"))
        .andExpect(jsonPath("$.notes").value("版本 0.3.2"))
        .andExpect(jsonPath("$.rollbackReason").value("回滚验证"))
        .andExpect(jsonPath("$.releaseNotes[0]").value("修复 0.3.2"));
    mockMvc
        .perform(get("/api/admin/enterprise/updates/history").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[0].version").value("0.3.2"))
        .andExpect(jsonPath("$[0].notes").value("版本 0.3.2"))
        .andExpect(jsonPath("$[0].rollbackReason").value("回滚验证"));
    mockMvc
        .perform(get("/api/enterprise/updates/feed/win-arm64/stable.yml"))
        .andExpect(status().isOk())
        .andExpect(content().string(containsString("version: \"0.3.2\"")))
        .andExpect(content().string(containsString("releaseNotes: \"版本 0.3.2\"")))
        .andExpect(content().string(containsString("dshRollbackReason: \"回滚验证\"")))
        .andExpect(content().string(containsString("dshAllowDowngrade: true")));

    publishAndUpload("0.3.4");
    mockMvc
        .perform(get("/api/enterprise/config").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.updateChannel.version").value("0.3.4"))
        .andExpect(jsonPath("$.updateChannel.allowDowngrade").value(false));
    mockMvc
        .perform(get("/api/enterprise/updates/feed/win-arm64/stable.yml"))
        .andExpect(status().isOk())
        .andExpect(content().string(containsString("version: \"0.3.4\"")))
        .andExpect(content().string(not(containsString("dshAllowDowngrade"))));
  }

  private void publishAndUpload(String version) throws Exception {
    mockMvc
        .perform(
            post("/api/admin/enterprise/updates/publish")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "channel", "stable",
                            "version", version,
                            "target", "win-arm64",
                            "rolloutPercent", 100,
                            "mandatory", false,
                            "paused", false,
                            "publishedAt", "2026-12-08",
                            "notes", "版本 " + version,
                            "releaseNotes", List.of("修复 " + version)))))
        .andExpect(status().isCreated());
    mockMvc
        .perform(
            multipart("/api/admin/enterprise/updates/packages")
                .file(
                    new MockMultipartFile(
                        "file",
                        "deepseek-harness-plus-" + version + "-win-arm64.exe",
                        "application/octet-stream",
                        version.getBytes(StandardCharsets.UTF_8)))
                .param("channel", "stable")
                .param("version", version)
                .param("target", "win-arm64")
                .with(admin()))
        .andExpect(status().isCreated());
  }

  private void registerClient(String deviceId, String platform, String arch, String version)
      throws Exception {
    mockMvc
        .perform(
            post("/api/enterprise/heartbeat")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "deviceId", deviceId,
                            "platform", platform,
                            "arch", arch,
                            "appVersion", version))))
        .andExpect(status().isOk());
  }

  /** Exports usage totals as a UTF-8 CSV attachment. */
  @Test
  void exportsUsageCsv() throws Exception {
    var response =
        mockMvc
            .perform(get("/api/admin/enterprise/usage/export").with(admin()))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse();
    assertThat(response.getContentType()).contains("text/csv");
    assertThat(response.getContentAsString())
        .contains("summary,inputTokens,outputTokens,tokens,requests,cost");
  }

  /** Stores the token-signing key in the database so restarts reuse it. */
  @Test
  void storesTheSigningKeyInTheDatabase() {
    assertThat(signingKeys.count()).isEqualTo(1);
    assertThat(signingKeys.findFirstByOrderByCreatedAtDesc()).isPresent();
  }

  /** Stores and clears a provider credential without exposing its value. */
  @Test
  void managesProviderCredentials() throws Exception {
    mockMvc
        .perform(get("/api/admin/enterprise/providers/credentials").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[0].providerId").value("deepseek"))
        .andExpect(jsonPath("$[0].configured").value(false))
        .andExpect(jsonPath("$[0].maskedKey").value(org.hamcrest.Matchers.nullValue()))
        .andExpect(jsonPath("$[0].apiKey").doesNotExist());

    mockMvc
        .perform(
            put("/api/admin/enterprise/providers/deepseek/credential")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("apiKey", "sk-upstream-test"))))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.configured").value(true))
        .andExpect(jsonPath("$.maskedKey").value("sk-u****test"))
        .andExpect(jsonPath("$.apiKey").doesNotExist());

    mockMvc
        .perform(get("/api/admin/enterprise/providers/credentials").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[0].configured").value(true))
        .andExpect(jsonPath("$[0].maskedKey").value("sk-u****test"));

    mockMvc
        .perform(
            delete("/api/admin/enterprise/providers/deepseek/credential").with(admin()))
        .andExpect(status().isNoContent());

    mockMvc
        .perform(get("/api/admin/enterprise/providers/credentials").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[0].configured").value(false))
        .andExpect(jsonPath("$[0].maskedKey").value(org.hamcrest.Matchers.nullValue()));
  }

  /** Proxies an authorized model request with the stored upstream credential. */
  @Test
  void proxiesAuthorizedModelRequests() throws Exception {
    AtomicReference<String> upstreamKey = new AtomicReference<>();
    AtomicReference<String> upstreamPath = new AtomicReference<>();
    AtomicReference<String> upstreamBody = new AtomicReference<>();
    HttpServer upstream = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    upstream.createContext(
        "/v1/messages",
        exchange -> {
          upstreamKey.set(exchange.getRequestHeaders().getFirst("x-api-key"));
          upstreamPath.set(exchange.getRequestURI().getPath());
          upstreamBody.set(
              new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
          byte[] responseBody = "{\"ok\":true}".getBytes(StandardCharsets.UTF_8);
          exchange.getResponseHeaders().add("Content-Type", "application/json");
          exchange.sendResponseHeaders(200, responseBody.length);
          exchange.getResponseBody().write(responseBody);
          exchange.close();
        });
    upstream.start();
    try {
      String endpoint = "http://127.0.0.1:" + upstream.getAddress().getPort();
      mockMvc
          .perform(
              put("/api/admin/enterprise/config")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(
                          Map.of(
                              "providers",
                              List.of(
                                  Map.of(
                                      "id", "deepseek",
                                      "name", "DeepSeek",
                                      "endpoint", endpoint,
                                      "credentialRef", "DEEPSEEK_API_KEY",
                                      "enabled", true)),
                              "models",
                              List.of(
                                  Map.of(
                                      "id", "deepseek-v4.1",
                                      "name", "DeepSeek-V4.1",
                                      "providerId", "deepseek",
                                      "provider", "DeepSeek",
                                      "capabilities", List.of("推理"),
                                      "enabled", true,
                                      "contextWindow", 128000,
                                      "inputPrice", 2,
                                      "outputPrice", 8))))))
          .andExpect(status().isOk());

      Map<String, Object> request =
          Map.of(
              "model", "deepseek-v4.1",
              "max_tokens", 16,
              "messages", List.of(Map.of("role", "user", "content", "hi")));

      mockMvc
          .perform(
              post("/api/enterprise/llm/v1/messages")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(objectMapper.writeValueAsString(request)))
          .andExpect(status().isServiceUnavailable());

      mockMvc
          .perform(
              put("/api/admin/enterprise/providers/deepseek/credential")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(Map.of("apiKey", "sk-upstream-test"))))
          .andExpect(status().isOk());

      mockMvc
          .perform(
              post("/api/enterprise/llm/v1/messages")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(objectMapper.writeValueAsString(request)))
          .andExpect(status().isOk())
          .andExpect(content().string("{\"ok\":true}"));
      assertThat(upstreamKey.get()).isEqualTo("sk-upstream-test");
      assertThat(upstreamPath.get()).isEqualTo("/v1/messages");
      assertThat(upstreamBody.get()).contains("\"model\":\"deepseek-v4.1\"");

      mockMvc
          .perform(
              post("/api/enterprise/llm/v1/messages")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(Map.of("model", "gpt-9", "messages", List.of()))))
          .andExpect(status().isForbidden());
      mockMvc
          .perform(
              post("/api/enterprise/llm/v1/messages")
                  .with(admin())
                  .header("Accept", "text/event-stream")
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(Map.of("model", "gpt-9", "messages", List.of()))))
          .andExpect(status().isForbidden())
          .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
          .andExpect(jsonPath("$.code").value("MODEL_NOT_ALLOWED"));
    } finally {
      upstream.stop(0);
    }
  }

  /** Distributes approved enterprise plugins with their required, recommended, or optional level. */
  @Test
  void distributesApprovedPluginsToClients() throws Exception {
    mockMvc
        .perform(
            post("/api/admin/enterprise/plugins")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "name", "@acme/guard",
                            "title", "数据导出守卫",
                            "version", "0.9.1",
                            "spec", "@acme/guard@0.9.1",
                            "description", "阻断敏感外发",
                            "distribution", "REQUIRED",
                            "status", "APPROVED"))))
        .andExpect(status().isCreated());
    mockMvc
        .perform(
            post("/api/admin/enterprise/plugins")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "name", "@acme/review",
                            "title", "待审核插件",
                            "version", "1.0.0",
                            "spec", "@acme/review@1.0.0",
                            "distribution", "REQUIRED",
                            "status", "REVIEW"))))
        .andExpect(status().isCreated());

    mockMvc
        .perform(get("/api/enterprise/config").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.plugins.length()").value(1))
        .andExpect(jsonPath("$.plugins[0].name").value("@acme/guard"))
        .andExpect(jsonPath("$.plugins[0].author").value(""))
        .andExpect(jsonPath("$.plugins[0].title").value("数据导出守卫"))
        .andExpect(jsonPath("$.plugins[0].spec").value("@acme/guard@0.9.1"))
        .andExpect(jsonPath("$.plugins[0].distribution").value("REQUIRED"));
  }

  /** Blocks, degrades, or warns on model requests after the account allowance is used up. */
  @Test
  void enforcesQuotaOnModelRequests() throws Exception {
    AtomicReference<String> upstreamBody = new AtomicReference<>();
    HttpServer upstream = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    upstream.createContext(
        "/v1/messages",
        exchange -> {
          upstreamBody.set(
              new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
          byte[] responseBody = "{\"ok\":true}".getBytes(StandardCharsets.UTF_8);
          exchange.getResponseHeaders().add("Content-Type", "application/json");
          exchange.sendResponseHeaders(200, responseBody.length);
          exchange.getResponseBody().write(responseBody);
          exchange.close();
        });
    upstream.start();
    try {
      String endpoint = "http://127.0.0.1:" + upstream.getAddress().getPort();
      mockMvc
          .perform(
              put("/api/admin/enterprise/config")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(
                          Map.of(
                              "providers",
                              List.of(
                                  Map.of(
                                      "id", "deepseek",
                                      "name", "DeepSeek",
                                      "endpoint", endpoint,
                                      "credentialRef", "DEEPSEEK_API_KEY",
                                      "enabled", true)),
                              "models",
                              List.of(
                                  Map.of(
                                      "id", "deepseek-v4.1",
                                      "name", "DeepSeek-V4.1",
                                      "providerId", "deepseek",
                                      "provider", "DeepSeek",
                                      "enabled", true,
                                      "contextWindow", 128000),
                                  Map.of(
                                      "id", "deepseek-v4-pro",
                                      "name", "DeepSeek-V4-Pro",
                                      "providerId", "deepseek",
                                      "provider", "DeepSeek",
                                      "enabled", true,
                                      "contextWindow", 128000)),
                              "quotaDefaults",
                              Map.of(
                                  "monthlyTokens", 1000,
                                  "monthlyCost", 10,
                                  "overLimitAction", "DEGRADE",
                                  "degradeModel", "deepseek-v4-pro")))))
          .andExpect(status().isOk());
      mockMvc
          .perform(
              put("/api/admin/enterprise/providers/deepseek/credential")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(objectMapper.writeValueAsString(Map.of("apiKey", "sk-upstream-test"))))
          .andExpect(status().isOk());

      Map<String, Object> request =
          Map.of(
              "model", "deepseek-v4.1",
              "max_tokens", 16,
              "messages", List.of(Map.of("role", "user", "content", "hi")));

      reportUsage("deepseek-v4.1", 600, 600, "0");
      mockMvc
          .perform(
              post("/api/enterprise/llm/v1/messages")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(objectMapper.writeValueAsString(request)))
          .andExpect(status().isOk())
          .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header()
              .string("x-dsh-quota-action", "degrade"))
          .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header()
              .string("x-dsh-quota-model", "deepseek-v4-pro"));
      assertThat(upstreamBody.get()).contains("\"model\":\"deepseek-v4-pro\"");

      saveQuotaAction(endpoint, "WARN", "");
      mockMvc
          .perform(
              post("/api/enterprise/llm/v1/messages")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(objectMapper.writeValueAsString(request)))
          .andExpect(status().isOk())
          .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header()
              .string("x-dsh-quota-action", "warn"));
      assertThat(upstreamBody.get()).contains("\"model\":\"deepseek-v4.1\"");

      saveQuotaAction(endpoint, "BLOCK", "");
      mockMvc
          .perform(
              post("/api/enterprise/llm/v1/messages")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(objectMapper.writeValueAsString(request)))
          .andExpect(status().isTooManyRequests())
          .andExpect(jsonPath("$.code").value("QUOTA_EXHAUSTED"));

      saveQuotaAction(endpoint, "DEGRADE", "");
      mockMvc
          .perform(
              post("/api/enterprise/llm/v1/messages")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(objectMapper.writeValueAsString(request)))
          .andExpect(status().isTooManyRequests())
          .andExpect(jsonPath("$.code").value("QUOTA_EXHAUSTED"));
    } finally {
      upstream.stop(0);
    }
  }

  private void saveQuotaAction(String endpoint, String action, String degradeModel) throws Exception {
    mockMvc
        .perform(
            put("/api/admin/enterprise/config")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "providers",
                            List.of(
                                Map.of(
                                    "id", "deepseek",
                                    "name", "DeepSeek",
                                    "endpoint", endpoint,
                                    "credentialRef", "DEEPSEEK_API_KEY",
                                    "enabled", true)),
                            "models",
                            List.of(
                                Map.of(
                                    "id", "deepseek-v4.1",
                                    "name", "DeepSeek-V4.1",
                                    "providerId", "deepseek",
                                    "provider", "DeepSeek",
                                    "enabled", true,
                                    "contextWindow", 128000),
                                Map.of(
                                    "id", "deepseek-v4-pro",
                                    "name", "DeepSeek-V4-Pro",
                                    "providerId", "deepseek",
                                    "provider", "DeepSeek",
                                    "enabled", true,
                                    "contextWindow", 128000)),
                            "quotaDefaults",
                            Map.of(
                                "monthlyTokens", 1000,
                                "monthlyCost", 10,
                                "overLimitAction", action,
                                "degradeModel", degradeModel)))))
        .andExpect(status().isOk());
  }

  /** Removes every update channel without defaults restoring one, and keeps client reads working. */
  @Test
  void removesAllUpdateChannels() throws Exception {
    saveUpdates(updateRow(100, false));
    mockMvc
        .perform(
            put("/api/admin/enterprise/config")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("updates", List.of()))))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.updates").isEmpty());

    mockMvc
        .perform(get("/api/admin/enterprise/config").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.updates").isEmpty());
    mockMvc
        .perform(get("/api/admin/enterprise/updates/rollout").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.update.version").value(""));
    mockMvc
        .perform(get("/api/admin/enterprise/clients").with(admin()))
        .andExpect(status().isOk());
    mockMvc
        .perform(get("/api/enterprise/config").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.updateChannel.version").value(""));
  }

  /** Reports rollout progress by department and the checks shown before publishing. */
  @Test
  void reportsUpdateRolloutProgress() throws Exception {
    saveUpdates(updateRow(35, false));
    heartbeat("device-rollout", "0.2.3");
    mockMvc
        .perform(get("/api/admin/enterprise/updates/rollout").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.update.version").value("0.2.4"))
        .andExpect(jsonPath("$.batches").isArray())
        .andExpect(jsonPath("$.batches[0].department").exists())
        .andExpect(jsonPath("$.checks[0].id").value("VERSION"))
        .andExpect(jsonPath("$.checks[0].status").value("PASS"))
        .andExpect(jsonPath("$.checks[1].status").value("PASS"))
        .andExpect(jsonPath("$.checks[2].id").value("ROLLBACK"))
        .andExpect(jsonPath("$.checks[2].status").value("WARN"))
        .andExpect(jsonPath("$.checks[3].id").value("SIGNING"))
        .andExpect(jsonPath("$.checks[3].status").value("WARN"));
  }

  /** Counts one physical device group once in rollout progress despite historical installation rows. */
  @Test
  void countsOneRolloutTargetPerDeviceGroup() throws Exception {
    saveUpdates(updateRow(100, false));
    heartbeat("device-old", "Studio", "macOS", "0.2.3");
    heartbeat("device-new", "Studio", "macOS", "0.2.4");
    mockMvc
        .perform(get("/api/admin/enterprise/clients").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items.length()").value(1))
        .andExpect(jsonPath("$.items[0].installationCount").value(2))
        .andExpect(jsonPath("$.summary.devices").value(1))
        .andExpect(jsonPath("$.summary.installations").value(2));
    mockMvc
        .perform(get("/api/admin/enterprise/updates/rollout").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.target").value(1))
        .andExpect(jsonPath("$.upgraded").value(1));
  }

  /** Probes provider endpoints with stored credentials and never exposes them. */
  @Test
  void probesProviderHealth() throws Exception {
    AtomicReference<String> authorization = new AtomicReference<>();
    AtomicReference<String> path = new AtomicReference<>();
    AtomicReference<String> anthropicKey = new AtomicReference<>();
    AtomicReference<String> anthropicPath = new AtomicReference<>();
    HttpServer upstream = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    upstream.createContext(
        "/v1",
        exchange -> {
          authorization.set(exchange.getRequestHeaders().getFirst("Authorization"));
          path.set(exchange.getRequestURI().getPath());
          if (!"Bearer sk-upstream-test".equals(authorization.get())) {
            exchange.sendResponseHeaders(401, -1);
          } else {
            exchange.sendResponseHeaders(204, -1);
          }
          exchange.close();
        });
    upstream.createContext(
        "/anthropic",
        exchange -> {
          anthropicKey.set(exchange.getRequestHeaders().getFirst("x-api-key"));
          anthropicPath.set(exchange.getRequestURI().getPath());
          if (!"sk-upstream-test".equals(anthropicKey.get())) {
            exchange.sendResponseHeaders(401, -1);
          } else if ("GET".equals(exchange.getRequestMethod())) {
            exchange.sendResponseHeaders(404, -1);
          } else {
            exchange.sendResponseHeaders(422, -1);
          }
          exchange.close();
        });
    upstream.start();
    try {
      String endpoint = "http://127.0.0.1:" + upstream.getAddress().getPort() + "/v1";
      String anthropicEndpoint =
          "http://127.0.0.1:" + upstream.getAddress().getPort() + "/anthropic";
      mockMvc
          .perform(
              put("/api/admin/enterprise/config")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(
                          Map.of(
                              "providers",
                              List.of(
                                  Map.of(
                                      "id", "up",
                                      "name", "Upstream",
                                      "endpoint", endpoint,
                                      "credentialRef", "KEY",
                                      "enabled", true,
                                      "protocol", "openai-chat"),
                                  Map.of(
                                      "id", "broken",
                                      "name", "Broken",
                                      "endpoint", "not-a-url",
                                      "credentialRef", "",
                                      "enabled", true),
                                  Map.of(
                                      "id", "ds",
                                      "name", "Anthropic Compatible",
                                      "endpoint", anthropicEndpoint,
                                      "credentialRef", "KEY",
                                      "enabled", true,
                                      "protocol", "anthropic"))))))
          .andExpect(status().isOk());
      mockMvc
          .perform(
              put("/api/admin/enterprise/providers/up/credential")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(objectMapper.writeValueAsString(Map.of("apiKey", "sk-upstream-test"))))
          .andExpect(status().isOk());
      mockMvc
          .perform(
              put("/api/admin/enterprise/providers/ds/credential")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(objectMapper.writeValueAsString(Map.of("apiKey", "sk-upstream-test"))))
          .andExpect(status().isOk());

      mockMvc
          .perform(get("/api/admin/enterprise/providers/health").with(admin()))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$[0].providerId").value("up"))
          .andExpect(jsonPath("$[0].credentialConfigured").value(true))
          .andExpect(jsonPath("$[0].authenticated").value(true))
          .andExpect(jsonPath("$[0].reachable").value(true))
          .andExpect(jsonPath("$[0].statusCode").value(204))
          .andExpect(jsonPath("$[0].error").value(org.hamcrest.Matchers.nullValue()))
          .andExpect(jsonPath("$[1].providerId").value("broken"))
          .andExpect(jsonPath("$[1].reachable").value(false))
          .andExpect(jsonPath("$[1].error").value("供应商地址无效"))
          .andExpect(jsonPath("$[2].providerId").value("ds"))
          .andExpect(jsonPath("$[2].credentialConfigured").value(true))
          .andExpect(jsonPath("$[2].authenticated").value(true))
          .andExpect(jsonPath("$[2].reachable").value(true))
          .andExpect(jsonPath("$[2].statusCode").value(422))
          .andExpect(jsonPath("$[2].error").value(org.hamcrest.Matchers.nullValue()))
          .andExpect(jsonPath("$[0].apiKey").doesNotExist());
      org.assertj.core.api.Assertions.assertThat(authorization.get())
          .isEqualTo("Bearer sk-upstream-test");
      org.assertj.core.api.Assertions.assertThat(path.get()).isEqualTo("/v1/models");
      org.assertj.core.api.Assertions.assertThat(anthropicKey.get()).isEqualTo("sk-upstream-test");
      org.assertj.core.api.Assertions.assertThat(anthropicPath.get())
          .isEqualTo("/anthropic/v1/messages");
    } finally {
      upstream.stop(0);
    }
  }

  /** Creates a custom role and enforces its permission set on administration endpoints. */
  @Test
  void enforcesCustomRolePermissions() throws Exception {
    String createdRole =
        mockMvc
            .perform(
                post("/api/admin/enterprise/roles")
                    .with(admin())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        objectMapper.writeValueAsString(
                            Map.of(
                                "name", "AUDITOR",
                                "description", "组织只读",
                                "dataScope", "ALL",
                                "permissions", List.of("org.read")))))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.name").value("AUDITOR"))
            .andExpect(jsonPath("$.builtIn").value(false))
            .andReturn()
            .getResponse()
            .getContentAsString();
    UUID roleId = UUID.fromString(objectMapper.readTree(createdRole).get("id").asText());

    String createdUser =
        mockMvc
            .perform(
                post("/api/admin/users")
                    .with(admin())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        objectMapper.writeValueAsString(
                            Map.of(
                                "username", "rbac.auditor",
                                "password", "StrongPass123!",
                                "displayName", "RBAC Auditor",
                                "email", "rbac@example.com",
                                "roles", List.of("AUDITOR")))))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    UUID userId = UUID.fromString(objectMapper.readTree(createdUser).get("id").asText());
    try {
      User auditor = users.findById(userId).orElseThrow();
      RequestPostProcessor limited = userToken(auditor);
      mockMvc
          .perform(get("/api/admin/enterprise/org").with(limited))
          .andExpect(status().isOk());
      mockMvc
          .perform(get("/api/admin/enterprise/quotas").with(limited))
          .andExpect(status().isForbidden())
          .andExpect(jsonPath("$.code").value("FORBIDDEN"));
      mockMvc
          .perform(get("/api/admin/enterprise/config").with(limited))
          .andExpect(status().isForbidden());
      mockMvc
          .perform(get("/api/admin/audit").with(limited))
          .andExpect(status().isForbidden());
    } finally {
      users.deleteById(userId);
      mockMvc
          .perform(
              delete("/api/admin/enterprise/roles/" + roleId).with(admin()))
          .andExpect(status().isNoContent());
    }
  }

  /** Increments the configuration version on every save. */
  @Test
  void incrementsConfigVersionOnSave() throws Exception {
    String before =
        mockMvc
            .perform(get("/api/admin/enterprise/config").with(admin()))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    int version = objectMapper.readTree(before).get("configVersion").asInt();

    mockMvc
        .perform(
            put("/api/admin/enterprise/config")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(before))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.configVersion").value(version + 1));
  }

  /** Searches accounts, clients, and plugins from the console header. */
  @Test
  void searchesMembersClientsAndPlugins() throws Exception {
    mockMvc
        .perform(
            get("/api/admin/enterprise/search")
                .param("query", "admin")
                .with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.users[0].subtitle").value("admin"))
        .andExpect(jsonPath("$.users[0].route").value("/users?q=admin"));
  }

  /** Lists per-account usage behind the quota dashboard. */
  @Test
  void listsQuotaLedgerRows() throws Exception {
    reportUsage("deepseek-flash", 120, 30, "0.0004");
    reportUsage("deepseek-flash", 80, 20, "0.0002");
    String month = LocalDate.now().toString().substring(0, 7);

    mockMvc
        .perform(
            get("/api/admin/enterprise/quotas/ledger")
                .param("month", month)
                .with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.month").value(month))
        .andExpect(jsonPath("$.rows.length()").value(1))
        .andExpect(jsonPath("$.rows[0].inputTokens").value(200))
        .andExpect(jsonPath("$.rows[0].outputTokens").value(50))
        .andExpect(jsonPath("$.rows[0].tokens").value(250))
        .andExpect(jsonPath("$.rows[0].requests").value(2))
        .andExpect(jsonPath("$.totalTokens").value(250));

    mockMvc
        .perform(
            get("/api/admin/enterprise/quotas/ledger/export")
                .param("month", month)
                .with(admin()))
        .andExpect(status().isOk())
        .andExpect(content().contentTypeCompatibleWith(MediaType.parseMediaType("text/csv")))
        .andExpect(content().string(org.hamcrest.Matchers.containsString("date,userId,username")))
        .andExpect(content().string(org.hamcrest.Matchers.containsString("deepseek-flash")));
  }

  /** Uploads an administrator-built package and returns the entry to review. */
  @Test
  void uploadsAdminPluginArtifactForReview() throws Exception {
    String created =
        mockMvc
            .perform(
                post("/api/admin/enterprise/plugins")
                    .with(admin())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        objectMapper.writeValueAsString(
                            Map.of(
                                "name", "@acme/admin-upload",
                                "title", "管理端上传",
                                "version", "1.0.0",
                                "spec", "@acme/admin-upload@1.0.0",
                                "status", "APPROVED"))))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    String id = objectMapper.readTree(created).get("id").asText();
    byte[] tgz = gzip("{\"name\":\"@acme/admin-upload\"}".getBytes(StandardCharsets.UTF_8));
    try {
      mockMvc
          .perform(
              multipart("/api/admin/enterprise/plugins/{id}/artifact", id)
                  .file(new MockMultipartFile("file", "admin-upload-1.0.0.tgz", "application/gzip", tgz))
                  .with(admin()))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.status").value("REVIEW"))
          .andExpect(jsonPath("$.artifactSize").value(tgz.length));
      mockMvc
          .perform(get("/api/admin/enterprise/plugins/{id}/artifact", id).with(admin()))
          .andExpect(status().isOk())
          .andExpect(content().bytes(tgz));
    } finally {
      mockMvc
          .perform(delete("/api/admin/enterprise/plugins/{id}", id).with(admin()))
          .andExpect(status().isNoContent());
    }
  }

  private RequestPostProcessor userToken(User user) {
    return jwt()
        .jwt(
            token ->
                token
                    .subject(user.getId().toString())
                    .claim("preferred_username", user.getUsername()));
  }

  /** Exposes Prometheus metrics to administrators. */
  @Test
  void exposesPrometheusMetricsToAdministrators() throws Exception {
    mockMvc
        .perform(get("/actuator/prometheus").with(admin()))
        .andExpect(status().isOk())
        .andExpect(content().string(org.hamcrest.Matchers.containsString("jvm_")));
  }

  /** Publishes the Ed25519 distribution public key for client pinning. */
  @Test
  void publishesDistributionPublicKey() throws Exception {
    mockMvc
        .perform(get("/api/enterprise/distribution/public-key"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.algorithm").value("Ed25519"))
        .andExpect(jsonPath("$.publicKey").isNotEmpty());
  }

  /** Gateway responses meter catalog usage once and ignore duplicate Host reports for catalog models. */
  @Test
  void gatewayMetersSseUsageAndIgnoresCatalogClientReports() throws Exception {
    String sse =
        "event: message_start\n"
            + "data: {\"type\":\"message_start\",\"message\":{\"model\":\"deepseek-v4.1\","
            + "\"usage\":{\"input_tokens\":12,\"output_tokens\":1}}}\n\n"
            + "event: message_delta\n"
            + "data: {\"type\":\"message_delta\",\"usage\":{\"output_tokens\":5}}\n\n";
    HttpServer upstream = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    upstream.createContext(
        "/v1/messages",
        exchange -> {
          byte[] body = sse.getBytes(StandardCharsets.UTF_8);
          exchange.getResponseHeaders().add("Content-Type", "text/event-stream");
          exchange.sendResponseHeaders(200, body.length);
          exchange.getResponseBody().write(body);
          exchange.close();
        });
    upstream.start();
    try {
      String endpoint = "http://127.0.0.1:" + upstream.getAddress().getPort();
      mockMvc
          .perform(
              put("/api/admin/enterprise/config")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(
                          Map.of(
                              "providers",
                              List.of(
                                  Map.of(
                                      "id", "deepseek",
                                      "name", "DeepSeek",
                                      "endpoint", endpoint,
                                      "credentialRef", "DEEPSEEK_API_KEY",
                                      "enabled", true)),
                              "models",
                              List.of(
                                  Map.of(
                                      "id", "deepseek-v4.1",
                                      "name", "DeepSeek-V4.1",
                                      "providerId", "deepseek",
                                      "provider", "DeepSeek",
                                      "enabled", true,
                                      "contextWindow", 128000,
                                      "inputPrice", 2,
                                      "outputPrice", 8))))))
          .andExpect(status().isOk());
      mockMvc
          .perform(
              put("/api/admin/enterprise/providers/deepseek/credential")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(objectMapper.writeValueAsString(Map.of("apiKey", "sk-upstream-test"))))
          .andExpect(status().isOk());
      mockMvc
          .perform(
              post("/api/enterprise/llm/v1/messages")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(
                          Map.of(
                              "model", "deepseek-v4.1",
                              "messages", List.of(Map.of("role", "user", "content", "hi"))))))
          .andExpect(status().isOk())
          .andExpect(content().string(sse));
      List<UsageDaily> rows = usage.findAll();
      assertThat(rows).hasSize(1);
      assertThat(rows.get(0).getSource()).isEqualTo("gateway");
      assertThat(rows.get(0).getModel()).isEqualTo("deepseek-v4.1");
      assertThat(rows.get(0).getInputTokens()).isEqualTo(12L);
      assertThat(rows.get(0).getOutputTokens()).isEqualTo(5L);
      assertThat(rows.get(0).getRequests()).isEqualTo(1);

      String today = LocalDate.now(ZoneOffset.UTC).toString();
      mockMvc
          .perform(
              post("/api/enterprise/usage")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(
                          Map.of(
                              "model", "deepseek-v4.1",
                              "usageDate", today,
                              "inputTokens", 100,
                              "outputTokens", 100,
                              "requests", 1,
                              "cost", 0,
                              "source", "dsh-host"))))
          .andExpect(status().isNoContent());
      assertThat(usage.findAll()).hasSize(1);

      mockMvc
          .perform(
              post("/api/enterprise/usage")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(
                          Map.of(
                              "model", "local-custom",
                              "usageDate", today,
                              "inputTokens", 10,
                              "outputTokens", 5,
                              "requests", 1,
                              "cost", 0,
                              "source", "dsh-host"))))
          .andExpect(status().isNoContent());
      assertThat(usage.findAll()).hasSize(2);
    } finally {
      upstream.stop(0);
    }
  }

  /** Exposes the signed-in user's server-side usage summary directly and through client config. */
  @Test
  void exposesPersonalUsageSummary() throws Exception {
    User alice =
        users
            .findByUsername("alice")
            .orElseGet(
                () -> {
                  User created = new User();
                  created.setUsername("alice");
                  created.setDisplayName("Alice");
                  created.setEmail("alice@example.com");
                  created.setPasswordHash("unused");
                  created.setStatus(UserStatus.ACTIVE);
                  created.setClientAuthorized(true);
                  return users.save(created);
                });
    LocalDate today = LocalDate.now(ZoneOffset.UTC);
    LocalDate monthStart = today.withDayOfMonth(1);
    UsageDaily first = new UsageDaily();
    first.setUserId(alice.getId());
    first.setModel("model-a");
    first.setUsageDate(today);
    first.setInputTokens(100L);
    first.setOutputTokens(50L);
    first.setRequests(2);
    first.setCost(java.math.BigDecimal.ZERO);
    first.setSource("gateway");
    usage.save(first);
    UsageDaily second = new UsageDaily();
    second.setUserId(alice.getId());
    second.setModel("model-b");
    second.setUsageDate(today.minusDays(1));
    second.setInputTokens(10L);
    second.setOutputTokens(5L);
    second.setRequests(1);
    second.setCost(java.math.BigDecimal.ZERO);
    second.setSource("gateway");
    usage.save(second);
    long expectedMonth = today.minusDays(1).isBefore(monthStart) ? 150L : 165L;

    mockMvc
        .perform(get("/api/enterprise/usage/summary").param("days", "7").with(userToken(alice)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.todayTokens").value(150))
        .andExpect(jsonPath("$.monthTokens").value(expectedMonth))
        .andExpect(jsonPath("$.days.length()").value(7))
        .andExpect(jsonPath("$.models").isArray());
    mockMvc
        .perform(get("/api/enterprise/config").with(userToken(alice)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.accountUsage.todayTokens").value(150))
        .andExpect(jsonPath("$.accountUsage.days.length()").value(7))
        .andExpect(jsonPath("$.distributionPublicKey").isNotEmpty());
  }

  /** Persists supported protocols and rejects unsupported provider protocols loudly. */
  @Test
  void normalizesProviderProtocolsAndRejectsUnknownOnes() throws Exception {
    mockMvc
        .perform(
            put("/api/admin/enterprise/config")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "providers",
                            List.of(
                                Map.of(
                                    "id", "openai",
                                    "name", "OpenAI",
                                    "endpoint", "https://api.openai.com/v1",
                                    "credentialRef", "OPENAI_API_KEY",
                                    "enabled", true,
                                    "protocol", "openai-chat"),
                                Map.of(
                                    "id", "responses",
                                    "name", "Responses",
                                    "endpoint", "https://api.openai.com/v1",
                                    "credentialRef", "OPENAI_API_KEY",
                                    "enabled", true,
                                    "protocol", "openai-responses"),
                                Map.of(
                                    "id", "legacy",
                                    "name", "Legacy",
                                    "endpoint", "https://api.deepseek.com/anthropic",
                                    "credentialRef", "DEEPSEEK_API_KEY",
                                    "enabled", true)),
                            "models", List.of()))))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.providers[0].protocol").value("openai-chat"))
        .andExpect(jsonPath("$.providers[1].protocol").value("openai-responses"))
        .andExpect(jsonPath("$.providers[2].protocol").value("anthropic"));

    mockMvc
        .perform(
            put("/api/admin/enterprise/config")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "providers",
                            List.of(
                                Map.of(
                                    "id", "broken",
                                    "name", "Broken",
                                    "endpoint", "https://example.com",
                                    "credentialRef", "KEY",
                                    "enabled", true,
                                    "protocol", "grpc")),
                            "models", List.of()))))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("PROVIDER_PROTOCOL_UNSUPPORTED"));
  }

  /** Forwards OpenAI Chat requests with Bearer auth, injects include_usage, and meters final SSE usage. */
  @Test
  void gatewayForwardsAndMetersOpenAiChat() throws Exception {
    String sse =
        "data: {\"id\":\"chatcmpl-1\",\"choices\":[{\"delta\":{\"content\":\"hi\"}}]}\n\n"
            + "data: {\"id\":\"chatcmpl-1\",\"choices\":[],\"usage\":{\"prompt_tokens\":20,"
            + "\"completion_tokens\":7,\"total_tokens\":27}}\n\n"
            + "data: [DONE]\n\n";
    java.util.concurrent.atomic.AtomicReference<String> authHeader = new java.util.concurrent.atomic.AtomicReference<>();
    java.util.concurrent.atomic.AtomicReference<String> requestBody = new java.util.concurrent.atomic.AtomicReference<>();
    java.util.concurrent.atomic.AtomicReference<String> requestPath = new java.util.concurrent.atomic.AtomicReference<>();
    HttpServer upstream = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    upstream.createContext(
        "/v1/chat/completions",
        exchange -> {
          authHeader.set(exchange.getRequestHeaders().getFirst("Authorization"));
          requestPath.set(exchange.getRequestURI().getPath());
          requestBody.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
          byte[] body = sse.getBytes(StandardCharsets.UTF_8);
          exchange.getResponseHeaders().add("Content-Type", "text/event-stream");
          exchange.sendResponseHeaders(200, body.length);
          exchange.getResponseBody().write(body);
          exchange.close();
        });
    upstream.start();
    try {
      String endpoint = "http://127.0.0.1:" + upstream.getAddress().getPort() + "/v1";
      saveProviderConfig(endpoint, "openai-chat", "gpt-4.1");
      mockMvc
          .perform(
              post("/api/enterprise/llm/v1/chat/completions")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(
                          Map.of(
                              "model", "gpt-4.1",
                              "stream", true,
                              "messages", List.of(Map.of("role", "user", "content", "hi"))))))
          .andExpect(status().isOk())
          .andExpect(content().string(sse));
      mockMvc
          .perform(get("/api/enterprise/config").with(admin()))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.models[0].protocol").value("openai-chat"));
      assertThat(authHeader.get()).isEqualTo("Bearer sk-openai-test");
      assertThat(requestPath.get()).isEqualTo("/v1/chat/completions");
      JsonNode forwarded = objectMapper.readTree(requestBody.get());
      assertThat(forwarded.path("stream_options").path("include_usage").asBoolean()).isTrue();
      List<UsageDaily> rows = usage.findAll();
      assertThat(rows).hasSize(1);
      assertThat(rows.get(0).getSource()).isEqualTo("gateway");
      assertThat(rows.get(0).getModel()).isEqualTo("gpt-4.1");
      assertThat(rows.get(0).getInputTokens()).isEqualTo(20L);
      assertThat(rows.get(0).getOutputTokens()).isEqualTo(7L);
      assertThat(rows.get(0).getRequests()).isEqualTo(1);

      mockMvc
          .perform(
              post("/api/enterprise/llm/v1/messages")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(
                          Map.of(
                              "model", "gpt-4.1",
                              "messages", List.of(Map.of("role", "user", "content", "hi"))))))
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.code").value("GATEWAY_PROTOCOL_PATH_MISMATCH"));
    } finally {
      upstream.stop(0);
    }
  }

  /** Forwards OpenAI Responses requests and meters response.completed SSE usage. */
  @Test
  void gatewayForwardsAndMetersOpenAiResponses() throws Exception {
    String sse =
        "event: response.output_text.delta\n"
            + "data: {\"type\":\"response.output_text.delta\",\"delta\":\"hi\"}\n\n"
            + "event: response.completed\n"
            + "data: {\"type\":\"response.completed\",\"response\":{\"id\":\"resp-1\","
            + "\"usage\":{\"input_tokens\":11,\"output_tokens\":4}}}\n\n";
    java.util.concurrent.atomic.AtomicReference<String> authHeader = new java.util.concurrent.atomic.AtomicReference<>();
    java.util.concurrent.atomic.AtomicReference<String> requestPath = new java.util.concurrent.atomic.AtomicReference<>();
    HttpServer upstream = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    upstream.createContext(
        "/v1/responses",
        exchange -> {
          authHeader.set(exchange.getRequestHeaders().getFirst("Authorization"));
          requestPath.set(exchange.getRequestURI().getPath());
          exchange.getRequestBody().readAllBytes();
          byte[] body = sse.getBytes(StandardCharsets.UTF_8);
          exchange.getResponseHeaders().add("Content-Type", "text/event-stream");
          exchange.sendResponseHeaders(200, body.length);
          exchange.getResponseBody().write(body);
          exchange.close();
        });
    upstream.start();
    try {
      String endpoint = "http://127.0.0.1:" + upstream.getAddress().getPort() + "/v1";
      saveProviderConfig(endpoint, "openai-responses", "gpt-5");
      mockMvc
          .perform(
              post("/api/enterprise/llm/v1/responses")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(
                          Map.of(
                              "model", "gpt-5",
                              "stream", true,
                              "input", "hi"))))
          .andExpect(status().isOk())
          .andExpect(content().string(sse));
      assertThat(authHeader.get()).isEqualTo("Bearer sk-openai-test");
      assertThat(requestPath.get()).isEqualTo("/v1/responses");
      List<UsageDaily> rows = usage.findAll();
      assertThat(rows).hasSize(1);
      assertThat(rows.get(0).getSource()).isEqualTo("gateway");
      assertThat(rows.get(0).getModel()).isEqualTo("gpt-5");
      assertThat(rows.get(0).getInputTokens()).isEqualTo(11L);
      assertThat(rows.get(0).getOutputTokens()).isEqualTo(4L);
      assertThat(rows.get(0).getRequests()).isEqualTo(1);
    } finally {
      upstream.stop(0);
    }
  }

  private void saveProviderConfig(String endpoint, String protocol, String modelId) throws Exception {
    mockMvc
        .perform(
            put("/api/admin/enterprise/config")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "providers",
                            List.of(
                                Map.of(
                                    "id", "openai",
                                    "name", "OpenAI",
                                    "endpoint", endpoint,
                                    "credentialRef", "OPENAI_API_KEY",
                                    "enabled", true,
                                    "protocol", protocol)),
                            "models",
                            List.of(
                                Map.of(
                                    "id", modelId,
                                    "name", modelId,
                                    "providerId", "openai",
                                    "provider", "OpenAI",
                                    "enabled", true,
                                    "contextWindow", 128000,
                                    "inputPrice", 2,
                                    "outputPrice", 8))))))
        .andExpect(status().isOk());
    mockMvc
        .perform(
            put("/api/admin/enterprise/providers/openai/credential")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("apiKey", "sk-openai-test"))))
        .andExpect(status().isOk());
  }

  /** Delivers a test webhook and reports the configured license state. */
  @Test
  void testsWebhookAndReportsLicense() throws Exception {
    AtomicReference<String> received = new AtomicReference<>();
    HttpServer hook = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    hook.createContext(
        "/hook",
        exchange -> {
          received.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
          exchange.sendResponseHeaders(204, -1);
          exchange.close();
        });
    hook.start();
    try {
      String url = "http://127.0.0.1:" + hook.getAddress().getPort() + "/hook";
      mockMvc
          .perform(
              put("/api/admin/enterprise/config")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(
                          Map.of(
                              "system",
                              Map.ofEntries(
                                  Map.entry("orgName", "星云科技"),
                                  Map.entry("adminEmail", "admin@example.com"),
                                  Map.entry("sessionTtlMinutes", 480),
                                  Map.entry("auditRetentionDays", 180),
                                  Map.entry("diagnosticsUpload", true),
                                  Map.entry("allowCustomModels", true),
                                  Map.entry("ssoIssuer", ""),
                                  Map.entry("webhookUrl", url),
                                  Map.entry("webhookCrashAlerts", true),
                                  Map.entry("webhookQuotaAlerts", true),
                                  Map.entry("licenseSubject", "星云科技有限公司"),
                                  Map.entry("licenseExpiresAt", "2027-06-30"),
                                  Map.entry("licenseSeats", 1500))))))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.system.webhookUrl").value(url));

      mockMvc
          .perform(post("/api/admin/enterprise/webhook/test").with(admin()))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.delivered").value(true))
          .andExpect(jsonPath("$.statusCode").value(204));
      assertThat(received.get()).contains("\"event\":\"test\"");

      mockMvc
          .perform(get("/api/admin/enterprise/license").with(admin()))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.subject").value("星云科技有限公司"))
          .andExpect(jsonPath("$.seats").value(1500))
          .andExpect(jsonPath("$.status").value("VALID"));
    } finally {
      hook.stop(0);
    }
  }

  private Map<String, Object> updateRow(int rolloutPercent, boolean paused) {
    return Map.of(
        "channel", "stable",
        "version", "0.2.4",
        "rolloutPercent", rolloutPercent,
        "mandatory", true,
        "paused", paused,
        "publishedAt", "2026-12-05",
        "deadline", "2026-12-08",
        "notes", "灰度",
        "releaseNotes", List.of("修复长时间会话内存增长", "插件市场支持离线包导入"));
  }

  private void saveUpdates(Map<String, Object> update) throws Exception {
    mockMvc
        .perform(
            put("/api/admin/enterprise/config")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("updates", List.of(update)))))
        .andExpect(status().isOk());
  }

  private JsonNode readClientConfig(String deviceId) throws Exception {
    return objectMapper.readTree(
        mockMvc
            .perform(get("/api/enterprise/config").with(admin()).header("x-dsh-device-id", deviceId))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString());
  }

  private void heartbeat(String deviceId, String appVersion) throws Exception {
    mockMvc
        .perform(
            post("/api/enterprise/heartbeat")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of("deviceId", deviceId, "appVersion", appVersion))))
        .andExpect(status().isOk());
  }

  private void heartbeat(String deviceId, String deviceName, String platform, String appVersion)
      throws Exception {
    mockMvc
        .perform(
            post("/api/enterprise/heartbeat")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "deviceId", deviceId,
                            "deviceName", deviceName,
                            "platform", platform,
                            "appVersion", appVersion))))
        .andExpect(status().isOk());
  }

  /** Prices catalog models from the configured rates and keeps client cost for unknown models. */
  @Test
  void pricesUsageFromCatalog() throws Exception {
    mockMvc
        .perform(
            put("/api/admin/enterprise/config")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "models",
                            List.of(
                                Map.of(
                                    "id", "deepseek-v4.1",
                                    "name", "DeepSeek-V4.1",
                                    "provider", "DeepSeek",
                                    "enabled", true,
                                    "contextWindow", 128000,
                                    "inputPrice", 2,
                                    "outputPrice", 8))))))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.models[0].inputPrice").value(2))
        .andExpect(jsonPath("$.models[0].outputPrice").value(8));

    reportUsage("deepseek-v4.1", 1_000_000, 500_000, "0.99");
    reportUsage("custom-model", 1_000, 1_000, "0.25");

    mockMvc
        .perform(get("/api/admin/enterprise/usage").param("days", "30").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.summary.cost").value(6.25))
        .andExpect(jsonPath("$.models[0].model").value("deepseek-v4.1"))
        .andExpect(jsonPath("$.models[0].cost").value(6.0))
        .andExpect(jsonPath("$.models[1].model").value("custom-model"))
        .andExpect(jsonPath("$.models[1].cost").value(0.25));
  }

  /** Reports the configured over-limit action and whether the account exhausted its allowance. */
  @Test
  void reportsQuotaOverLimitState() throws Exception {
    mockMvc
        .perform(
            put("/api/admin/enterprise/config")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "quotaDefaults",
                            Map.of(
                                "monthlyTokens", 1000,
                                "monthlyCost", 10,
                                "overLimitAction", "DEGRADE",
                                "degradeModel", "qwen2.5-72b")))))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.quotaDefaults.overLimitAction").value("DEGRADE"));

    mockMvc
        .perform(get("/api/enterprise/config").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.overLimit").value(false))
        .andExpect(jsonPath("$.overLimitAction").value("DEGRADE"))
        .andExpect(jsonPath("$.degradeModel").value("qwen2.5-72b"));

    reportUsage("qwen2.5-72b", 600, 600, "0");

    mockMvc
        .perform(get("/api/enterprise/config").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.usedTokens").value(1200))
        .andExpect(jsonPath("$.overLimit").value(true))
        .andExpect(jsonPath("$.overLimitAction").value("DEGRADE"));
  }

  /** Enabled audit alerting forwards stored audit records to the configured webhook. */
  @Test
  void forwardsAuditRecordsToWebhookWhenEnabled() throws Exception {
    com.sun.net.httpserver.HttpServer server =
        com.sun.net.httpserver.HttpServer.create(new java.net.InetSocketAddress(0), 0);
    java.util.concurrent.CountDownLatch delivered = new java.util.concurrent.CountDownLatch(1);
    java.util.concurrent.atomic.AtomicReference<String> payload =
        new java.util.concurrent.atomic.AtomicReference<>();
    java.util.concurrent.atomic.AtomicReference<String> signature =
        new java.util.concurrent.atomic.AtomicReference<>();
    server.createContext(
        "/hook",
        exchange -> {
          payload.set(new String(exchange.getRequestBody().readAllBytes(), java.nio.charset.StandardCharsets.UTF_8));
          signature.set(exchange.getRequestHeaders().getFirst("X-DSH-Signature"));
          exchange.sendResponseHeaders(200, -1);
          exchange.close();
          delivered.countDown();
        });
    server.start();
    try {
      String url = "http://127.0.0.1:" + server.getAddress().getPort() + "/hook";
      mockMvc
          .perform(
              put("/api/admin/enterprise/config")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(
                          Map.of(
                              "system",
                              Map.of(
                                  "orgName", "Webhook Org",
                                  "webhookUrl", url,
                                  "webhookAuditAlerts", true,
                                  "webhookSecret", "top-secret")))))
          .andExpect(status().isOk());
      mockMvc
          .perform(
              put("/api/admin/enterprise/config")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(
                          Map.of(
                              "system",
                              Map.of(
                                  "orgName", "Webhook Org 2",
                                  "webhookUrl", url,
                                  "webhookAuditAlerts", true,
                                  "webhookSecret", "top-secret")))))
          .andExpect(status().isOk());
      assertThat(delivered.await(5, java.util.concurrent.TimeUnit.SECONDS)).isTrue();
      assertThat(payload.get()).contains("audit.enterprise_config_updated");
      javax.crypto.Mac mac = javax.crypto.Mac.getInstance("HmacSHA256");
      mac.init(
          new javax.crypto.spec.SecretKeySpec(
              "top-secret".getBytes(java.nio.charset.StandardCharsets.UTF_8), "HmacSHA256"));
      String expected =
          "sha256="
              + java.util.HexFormat.of()
                  .formatHex(
                      mac.doFinal(payload.get().getBytes(java.nio.charset.StandardCharsets.UTF_8)));
      assertThat(signature.get()).isEqualTo(expected);
    } finally {
      server.stop(0);
    }
  }

  /** An invitation link sets the account password once and forgot-password accepts identifiers. */
  @Test
  void invitationLinkSetsPasswordOnce() throws Exception {
    String created =
        mockMvc
            .perform(
                post("/api/admin/users")
                    .with(admin())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        objectMapper.writeValueAsString(
                            Map.of(
                                "username", "invite.target",
                                "password", "StrongPass123!",
                                "displayName", "Invite Target",
                                "email", "invite@example.com",
                                "roles", List.of("USER")))))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    UUID userId = UUID.fromString(objectMapper.readTree(created).get("id").asText());
    try {
      String inviteBody =
          mockMvc
              .perform(post("/api/admin/users/" + userId + "/invite").with(admin()))
              .andExpect(status().isCreated())
              .andExpect(jsonPath("$.delivered").value(false))
              .andReturn()
              .getResponse()
              .getContentAsString();
      String inviteUrl = objectMapper.readTree(inviteBody).get("inviteUrl").asText();
      assertThat(inviteUrl).contains("/login/reset-password?token=");
      String token = inviteUrl.substring(inviteUrl.indexOf("token=") + 6, inviteUrl.indexOf("&purpose="));

      mockMvc
          .perform(get("/login/reset-password").param("token", token).param("purpose", "invite"))
          .andExpect(status().isOk());
      mockMvc
          .perform(
              post("/login/reset-password")
                  .with(org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf())
                  .param("token", token)
                  .param("purpose", "invite")
                  .param("password", "NewStrongPass456!")
                  .param("confirm", "NewStrongPass456!"))
          .andExpect(status().is3xxRedirection())
          .andExpect(redirectedUrl("/login?reset=1"));
      assertThat(passwordEncoder.matches("NewStrongPass456!", users.findById(userId).orElseThrow().getPasswordHash()))
          .isTrue();
      mockMvc
          .perform(
              post("/login/reset-password")
                  .with(org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf())
                  .param("token", token)
                  .param("purpose", "invite")
                  .param("password", "AnotherPass789!")
                  .param("confirm", "AnotherPass789!"))
          .andExpect(status().isOk())
          .andExpect(content().string(org.hamcrest.Matchers.containsString("链接无效或已过期")));

      mockMvc.perform(get("/login/forgot-password")).andExpect(status().isOk());
      mockMvc
          .perform(
              post("/login/forgot-password")
                  .with(org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf())
                  .param("identifier", "invite@example.com"))
          .andExpect(status().is3xxRedirection())
          .andExpect(redirectedUrl("/login/forgot-password?sent=1"));
      assertThat(actionTokens.count()).isEqualTo(2);
    } finally {
      users.deleteById(userId);
    }
  }

  /** Administrators can list and revoke one individual account session. */
  @Test
  void listsAndRevokesIndividualAccountSessions() throws Exception {
    User admin = adminUser();
    String sessionId = "session-test-" + UUID.randomUUID();
    try {
      jdbc.update(
          "INSERT INTO oauth2_authorization (id, registered_client_id, principal_name, authorization_grant_type, authorized_scopes, access_token_issued_at, access_token_expires_at) VALUES (?,?,?,?,?,?,?)",
          sessionId,
          "dsh-web",
          admin.getId().toString(),
          "authorization_code",
          "openid",
          java.sql.Timestamp.from(java.time.Instant.now()),
          java.sql.Timestamp.from(java.time.Instant.now().plusSeconds(3600)));
      String body =
          mockMvc
              .perform(get("/api/admin/users/" + admin.getId() + "/sessions").with(admin()))
              .andExpect(status().isOk())
              .andReturn()
              .getResponse()
              .getContentAsString();
      JsonNode row = null;
      for (JsonNode candidate : objectMapper.readTree(body)) {
        if (sessionId.equals(candidate.path("id").asText())) {
          row = candidate;
        }
      }
      assertThat(row).isNotNull();
      assertThat(row.path("active").asBoolean()).isTrue();

      mockMvc
          .perform(
              delete("/api/admin/users/" + admin.getId() + "/sessions/" + sessionId).with(admin()))
          .andExpect(status().isNoContent());
      mockMvc
          .perform(
              delete("/api/admin/users/" + admin.getId() + "/sessions/" + sessionId).with(admin()))
          .andExpect(status().isNotFound());
    } finally {
      jdbc.update("DELETE FROM oauth2_authorization WHERE id = ?", sessionId);
    }
  }

  /** A signed-in account can change its own password after proving the current one. */
  @Test
  void changesOwnPasswordAfterVerifyingCurrentPassword() throws Exception {
    String created =
        mockMvc
            .perform(
                post("/api/admin/users")
                    .with(admin())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        objectMapper.writeValueAsString(
                            Map.of(
                                "username", "self.password",
                                "password", "StrongPass123!",
                                "displayName", "Self Password",
                                "email", "self@example.com",
                                "roles", List.of("USER")))))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    UUID userId = UUID.fromString(objectMapper.readTree(created).get("id").asText());
    try {
      User user = users.findById(userId).orElseThrow();
      mockMvc
          .perform(
              post("/api/account/password")
                  .with(userToken(user))
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(
                          Map.of(
                              "currentPassword", "WrongPass123!",
                              "newPassword", "NewStrongPass456!"))))
          .andExpect(status().isBadRequest());
      mockMvc
          .perform(
              post("/api/account/password")
                  .with(userToken(user))
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(
                          Map.of(
                              "currentPassword", "StrongPass123!",
                              "newPassword", "NewStrongPass456!"))))
          .andExpect(status().isNoContent());
      assertThat(passwordEncoder.matches("NewStrongPass456!", users.findById(userId).orElseThrow().getPasswordHash()))
          .isTrue();
    } finally {
      users.deleteById(userId);
    }
  }

  /** Requiring MFA diverts an account without a factor to mandated TOTP enrollment. */
  @Test
  void mfaRequiredPolicyDivertsLoginToEnrollment() throws Exception {
    mockMvc
        .perform(
            put("/api/admin/enterprise/config")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("system", Map.of("mfaRequired", true)))))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.system.mfaRequired").value(true));

    String created =
        mockMvc
            .perform(
                post("/api/admin/users")
                    .with(admin())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        objectMapper.writeValueAsString(
                            Map.of(
                                "username", "mfa.enroll",
                                "password", "StrongPass123!",
                                "displayName", "MFA Enroll",
                                "email", "mfa@example.com",
                                "roles", List.of("USER")))))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    UUID userId = UUID.fromString(objectMapper.readTree(created).get("id").asText());
    try {
      mockMvc
          .perform(
              post("/login")
                  .with(org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf())
                  .param("username", "mfa.enroll")
                  .param("password", "StrongPass123!"))
          .andExpect(status().is3xxRedirection())
          .andExpect(redirectedUrl("/login/mfa?enroll=1"));
    } finally {
      users.deleteById(userId);
    }
  }

  /** Administrators can render a per-user Host provisioning bundle. */
  @Test
  void rendersPerUserHostProvisioningBundle() throws Exception {
    String createdUser =
        mockMvc
            .perform(
                post("/api/admin/users")
                    .with(admin())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        objectMapper.writeValueAsString(
                            Map.of(
                                "username", "provision.target",
                                "password", "StrongPass123!",
                                "displayName", "Provision Target",
                                "email", "provision@example.com",
                                "roles", List.of("USER")))))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    UUID userId = UUID.fromString(objectMapper.readTree(createdUser).get("id").asText());
    try {
      User target = users.findById(userId).orElseThrow();
      target.setDshInstance("dsh:provision-test");
      target.setHostUrl("https://host.example.com/");
      users.save(target);

      mockMvc
          .perform(get("/api/admin/enterprise/instances/" + userId + "/provision").with(admin()))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.dshInstance").value("dsh:provision-test"))
          .andExpect(jsonPath("$.expectedSubject").value(userId.toString()))
          .andExpect(jsonPath("$.redirectUri").value("https://host.example.com/auth/callback"))
          .andExpect(jsonPath("$.cordisPatch").value(containsString("audience: \"dsh:provision-test\"")))
          .andExpect(jsonPath("$.steps.length()").value(5));
    } finally {
      users.deleteById(userId);
    }
  }

  /** A signed-in client can upload diagnostics that administrators list and delete. */
  @Test
  void storesListsAndDeletesClientDiagnostics() throws Exception {
    mockMvc
        .perform(
            post("/api/enterprise/diagnostics")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "deviceId", "device-1",
                            "deviceName", "MacBook",
                            "platform", "darwin",
                            "arch", "arm64",
                            "appVersion", "0.3.0",
                            "kind", "crash",
                            "message", "Host exited",
                            "detail", "{\"compliance\":true}"))))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.kind").value("crash"))
        .andExpect(jsonPath("$.message").value("Host exited"));

    String body =
        mockMvc
            .perform(get("/api/admin/enterprise/diagnostics").with(admin()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.total").value(1))
            .andExpect(jsonPath("$.items[0].deviceId").value("device-1"))
            .andReturn()
            .getResponse()
            .getContentAsString();
    String id = objectMapper.readTree(body).path("items").get(0).path("id").asText();

    mockMvc
        .perform(delete("/api/admin/enterprise/diagnostics/" + id).with(admin()))
        .andExpect(status().isNoContent());
    mockMvc
        .perform(get("/api/admin/enterprise/diagnostics").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(0));
  }

  /** Personal access tokens authenticate client APIs until revoked. */
  @Test
  void personalAccessTokenAuthenticatesUntilRevoked() throws Exception {
    String created =
        mockMvc
            .perform(
                post("/api/enterprise/tokens")
                    .with(admin())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(objectMapper.writeValueAsString(Map.of("name", "cli"))))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.value").isString())
            .andReturn()
            .getResponse()
            .getContentAsString();
    JsonNode node = objectMapper.readTree(created);
    String value = node.path("value").asText();
    String tokenId = node.path("token").path("id").asText();

    mockMvc
        .perform(get("/api/enterprise/config").header("Authorization", "Bearer " + value))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.defaultModel").isString());

    mockMvc
        .perform(get("/api/enterprise/tokens").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[0].name").value("cli"))
        .andExpect(jsonPath("$[0].prefix").isString());

    mockMvc
        .perform(delete("/api/enterprise/tokens/" + tokenId).with(admin()))
        .andExpect(status().isNoContent());
    mockMvc
        .perform(get("/api/enterprise/config").header("Authorization", "Bearer " + value))
        .andExpect(status().isUnauthorized());
  }

  /** Revoking one device reports the revocation to that installation and restoring clears it. */
  @Test
  void revokesAndRestoresOneClientDevice() throws Exception {
    mockMvc
        .perform(
            post("/api/enterprise/heartbeat")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "deviceId", "device-revoke",
                            "deviceName", "MacBook",
                            "platform", "darwin",
                            "arch", "arm64",
                            "appVersion", "0.3.0",
                            "policyVersion", ""))))
        .andExpect(status().isOk());
    User admin = adminUser();
    mockMvc
        .perform(
            post("/api/admin/enterprise/clients/" + admin.getId() + "/devices/device-revoke/revoke")
                .with(admin()))
        .andExpect(status().isNoContent());
    mockMvc
        .perform(
            get("/api/enterprise/config")
                .with(admin())
                .header("x-dsh-device-id", "device-revoke"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.deviceRevoked").value(true));
    mockMvc
        .perform(
            delete("/api/admin/enterprise/clients/" + admin.getId() + "/devices/device-revoke/revoke")
                .with(admin()))
        .andExpect(status().isNoContent());
    mockMvc
        .perform(
            get("/api/enterprise/config")
                .with(admin())
                .header("x-dsh-device-id", "device-revoke"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.deviceRevoked").value(false));
  }

  /** Tool scopes are normalized, saved, and delivered to clients matching their department. */
  @Test
  void deliversEffectiveToolPolicyToClientConfig() throws Exception {
    mockMvc
        .perform(
            put("/api/admin/enterprise/config")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "toolScopes",
                            List.of(
                                Map.of("scope", "ALL", "allowed", List.of(), "denied", List.of("bash")),
                                Map.of(
                                    "scope", "研发中心",
                                    "allowed", List.of("read_file"),
                                    "denied", List.of("write_file")))))))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.toolScopes[0].scope").value("ALL"));

    mockMvc
        .perform(get("/api/enterprise/config").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.toolPolicy.denied[0]").value("bash"));
  }

  /** Federation overrides are validated, saved, and returned with secrets masked. */
  @Test
  void managesFederationSettingsWithSecretMasking() throws Exception {
    mockMvc
        .perform(get("/api/admin/enterprise/federation").with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.oidc.enabled").value(false))
        .andExpect(jsonPath("$.saml.enabled").value(false));

    mockMvc
        .perform(
            put("/api/admin/enterprise/federation")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"saml\":{\"enabled\":true,\"ssoUrl\":\"\",\"certificate\":\"\"}}"))
        .andExpect(status().isBadRequest());

    mockMvc
        .perform(
            put("/api/admin/enterprise/federation")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {
                      "oidc": {
                        "enabled": true,
                        "issuer": "https://idp.example.com",
                        "clientId": "dsh-admin",
                        "clientSecret": "s3cret",
                        "scopes": ["openid", "email"],
                        "displayName": "Corp SSO",
                        "provisionUsers": true
                      }
                    }
                    """))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.oidc.enabled").value(true))
        .andExpect(jsonPath("$.oidc.clientId").value("dsh-admin"))
        .andExpect(jsonPath("$.oidc.clientSecretConfigured").value(true))
        .andExpect(jsonPath("$.oidc.clientSecret").doesNotExist());

    mockMvc
        .perform(
            put("/api/admin/enterprise/federation")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"oidc\":{\"displayName\":\"Corp Login\",\"clientSecret\":\"\"}}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.oidc.displayName").value("Corp Login"))
        .andExpect(jsonPath("$.oidc.clientSecretConfigured").value(true));

    assertThat(federationSettings.findById(1).orElseThrow().getPayload())
        .contains("s3cret")
        .contains("Corp Login");
    assertThat(
            auditLogs.findAll().stream()
                .anyMatch(entry -> "FEDERATION_CONFIG_UPDATED".equals(entry.getAction())))
        .isTrue();
  }

  /** Enterprise password policy applies to administrator-created accounts. */
  @Test
  void enforcesEnterprisePasswordPolicy() throws Exception {
    mockMvc
        .perform(
            put("/api/admin/enterprise/config")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "system",
                            Map.of(
                                "passwordMinLength", 12,
                                "passwordRequireComplexity", true)))))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.system.passwordMinLength").value(12));

    mockMvc
        .perform(
            post("/api/admin/users")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "username", "policy.short",
                            "password", "Short1!",
                            "displayName", "Policy Short",
                            "email", "policy.short@example.com",
                            "roles", List.of("USER")))))
        .andExpect(status().isBadRequest());

    mockMvc
        .perform(
            post("/api/admin/users")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "username", "policy.weak",
                            "password", "longpassword1",
                            "displayName", "Policy Weak",
                            "email", "policy.weak@example.com",
                            "roles", List.of("USER")))))
        .andExpect(status().isBadRequest());

    mockMvc
        .perform(
            post("/api/admin/users")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "username", "policy.strong",
                            "password", "LongPassword1!",
                            "displayName", "Policy Strong",
                            "email", "policy.strong@example.com",
                            "roles", List.of("USER")))))
        .andExpect(status().isCreated());
  }

  /** Federation tests report provider reachability and expose SP metadata publicly. */
  @Test
  void testsFederationProvidersAndPublishesSpMetadata() throws Exception {
    mockMvc
        .perform(get("/login/saml/metadata"))
        .andExpect(status().isOk())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_XML))
        .andExpect(content().string(org.hamcrest.Matchers.containsString("entityID=\"http://localhost:8080/saml\"")))
        .andExpect(content().string(org.hamcrest.Matchers.containsString("http://localhost:8080/login/saml/acs")));

    com.sun.net.httpserver.HttpServer server =
        com.sun.net.httpserver.HttpServer.create(new java.net.InetSocketAddress(0), 0);
    server.createContext(
        "/.well-known/openid-configuration",
        exchange -> {
          String base = "http://127.0.0.1:" + server.getAddress().getPort();
          byte[] body =
              ("{\"issuer\":\"" + base + "\",\"authorization_endpoint\":\"" + base
                      + "/authorize\",\"token_endpoint\":\"" + base
                      + "/token\",\"jwks_uri\":\"" + base + "/jwks\"}")
                  .getBytes(java.nio.charset.StandardCharsets.UTF_8);
          exchange.sendResponseHeaders(200, body.length);
          exchange.getResponseBody().write(body);
          exchange.close();
        });
    server.start();
    try {
      String base = "http://127.0.0.1:" + server.getAddress().getPort();
      mockMvc
          .perform(
              put("/api/admin/enterprise/federation")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(
                          Map.of(
                              "oidc",
                              Map.of(
                                  "enabled", true,
                                  "issuer", base,
                                  "clientId", "dsh-admin")))))
          .andExpect(status().isOk());
      mockMvc
          .perform(
              post("/api/admin/enterprise/federation/test")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content("{\"provider\":\"oidc\"}"))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.ok").value(true));

      mockMvc
          .perform(
              put("/api/admin/enterprise/federation")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      objectMapper.writeValueAsString(
                          Map.of(
                              "ldap",
                              Map.of(
                                  "enabled", true,
                                  "url", "ldap://127.0.0.1:1",
                                  "baseDn", "dc=example",
                                  "bindDn", "cn=read,dc=example",
                                  "bindPassword", "pw")))))
          .andExpect(status().isOk());
      mockMvc
          .perform(
              post("/api/admin/enterprise/federation/test")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content("{\"provider\":\"ldap\"}"))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.ok").value(false));

      mockMvc
          .perform(
              post("/api/admin/enterprise/federation/test")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content("{\"provider\":\"saml\"}"))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.ok").value(false));

      mockMvc
          .perform(
              post("/api/admin/enterprise/federation/test")
                  .with(admin())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content("{\"provider\":\"unknown\"}"))
          .andExpect(status().isBadRequest());
    } finally {
      server.stop(0);
    }
  }

  private void reportUsage(String model, long inputTokens, long outputTokens, String cost) throws Exception {
    mockMvc
        .perform(
            post("/api/enterprise/usage")
                .with(admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of(
                            "model", model,
                            "usageDate", LocalDate.now(ZoneOffset.UTC).toString(),
                            "inputTokens", inputTokens,
                            "outputTokens", outputTokens,
                            "requests", 1,
                            "cost", new java.math.BigDecimal(cost),
                            "source", "test"))))
        .andExpect(status().isNoContent());
  }

  private static byte[] gzip(byte[] content) throws IOException {
    ByteArrayOutputStream buffer = new ByteArrayOutputStream();
    try (GZIPOutputStream stream = new GZIPOutputStream(buffer)) {
      stream.write(content);
    }
    return buffer.toByteArray();
  }

  private RequestPostProcessor admin() {
    User admin = adminUser();
    return jwt()
        .authorities(new SimpleGrantedAuthority("ROLE_ADMIN"))
        .jwt(
            token ->
                token
                    .subject(admin.getId().toString())
                    .claim("preferred_username", admin.getUsername()));
  }

  private User adminUser() {
    return users.findByUsername("admin").orElseThrow(() -> new AssertionError("admin not seeded"));
  }
}
