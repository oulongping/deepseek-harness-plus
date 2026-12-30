package com.dsh.auth.enterprise;

import com.dsh.auth.audit.AuditAction;
import com.dsh.auth.audit.AuditEntryResponse;
import com.dsh.auth.audit.AuditLog;
import com.dsh.auth.audit.AuditLogRepository;
import com.dsh.auth.audit.AuditOutcome;
import com.dsh.auth.audit.AuditService;
import com.dsh.auth.config.AuthProperties;
import com.dsh.auth.enterprise.EnterpriseConfig.ClientPolicy;
import com.dsh.auth.enterprise.EnterpriseConfig.ModelEntry;
import com.dsh.auth.enterprise.EnterpriseConfig.ModelScope;
import com.dsh.auth.enterprise.EnterpriseConfig.PolicyGroup;
import com.dsh.auth.enterprise.EnterpriseConfig.QuotaDefaults;
import com.dsh.auth.enterprise.EnterpriseConfig.UpdateChannel;
import com.dsh.auth.enterprise.EnterpriseDtos.BulkOrgUpdateRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.ClientConfigResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.ClientFacets;
import com.dsh.auth.enterprise.EnterpriseDtos.ClientGroup;
import com.dsh.auth.enterprise.EnterpriseDtos.ClientRelease;
import com.dsh.auth.enterprise.EnterpriseDtos.ClientRow;
import com.dsh.auth.enterprise.EnterpriseDtos.ClientSummary;
import com.dsh.auth.enterprise.EnterpriseDtos.ClientTargetSummary;
import com.dsh.auth.enterprise.EnterpriseDtos.ClientUpdate;
import com.dsh.auth.enterprise.EnterpriseDtos.ClientUsageDay;
import com.dsh.auth.enterprise.EnterpriseDtos.ClientUsageModel;
import com.dsh.auth.enterprise.EnterpriseDtos.ClientUsageSummary;
import com.dsh.auth.enterprise.EnterpriseDtos.ClientVersionSummary;
import com.dsh.auth.enterprise.EnterpriseDtos.ClientsResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.DeviceCleanupResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.DailyUsage;
import com.dsh.auth.enterprise.EnterpriseDtos.DepartmentUsage;
import com.dsh.auth.enterprise.EnterpriseDtos.DesktopUpdatePackageContent;
import com.dsh.auth.enterprise.EnterpriseDtos.DiagnosticReportRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.DiagnosticRow;
import com.dsh.auth.enterprise.EnterpriseDtos.DesktopUpdatePackageRow;
import com.dsh.auth.enterprise.EnterpriseDtos.HeartbeatRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.HeartbeatResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.IdentitySettings;
import com.dsh.auth.enterprise.EnterpriseDtos.InstalledPluginRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.LocalUsageRowRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.LicenseStatus;
import com.dsh.auth.enterprise.EnterpriseDtos.ModelUsage;
import com.dsh.auth.enterprise.EnterpriseDtos.OrgMembersResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.OrgMembersSummary;
import com.dsh.auth.enterprise.EnterpriseDtos.OrgNameRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.OrgResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.OrgQuotaRow;
import com.dsh.auth.enterprise.EnterpriseDtos.OrgQuotaUpdateRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.OrgUnit;
import com.dsh.auth.enterprise.EnterpriseDtos.OrgUpdateRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.OverviewResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.PluginArtifactContent;
import com.dsh.auth.enterprise.EnterpriseDtos.PluginCallUsageRowRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.PluginCatalogResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.PluginCounts;
import com.dsh.auth.enterprise.EnterpriseDtos.PluginGroupResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.PluginRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.PluginResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.PluginSubmissionRow;
import com.dsh.auth.enterprise.EnterpriseDtos.PublicDesktopUpdatePackageRow;
import com.dsh.auth.enterprise.EnterpriseDtos.PublicPluginRow;
import com.dsh.auth.enterprise.EnterpriseDtos.ProviderCredentialStatus;
import com.dsh.auth.enterprise.EnterpriseDtos.ProviderHealth;
import com.dsh.auth.enterprise.EnterpriseDtos.QuotaLedgerResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.QuotaLedgerRow;
import com.dsh.auth.enterprise.EnterpriseDtos.QuotaResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.QuotaRow;
import com.dsh.auth.enterprise.EnterpriseDtos.QuotaSummary;
import com.dsh.auth.enterprise.EnterpriseDtos.QuotaUpdateRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.ReconciliationResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.ReconciliationRow;
import com.dsh.auth.enterprise.EnterpriseDtos.RoleSummary;
import com.dsh.auth.enterprise.EnterpriseDtos.RolesResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.SearchHit;
import com.dsh.auth.enterprise.EnterpriseDtos.SearchResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.TeamSummary;
import com.dsh.auth.enterprise.EnterpriseDtos.UpdateBatch;
import com.dsh.auth.enterprise.EnterpriseDtos.UpdateCheck;
import com.dsh.auth.enterprise.EnterpriseDtos.UpdateReleaseRow;
import com.dsh.auth.enterprise.EnterpriseDtos.UpdateRolloutResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.UsageReportRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.UsageResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.UsageSummary;
import com.dsh.auth.enterprise.EnterpriseDtos.WebhookTestResult;
import com.dsh.auth.security.AdminDataScopeService;
import com.dsh.auth.security.AdminDataScopeService.DataScope;
import com.dsh.auth.user.User;
import com.dsh.auth.user.UserRepository;
import com.dsh.auth.user.UserStatus;
import com.dsh.auth.web.ApiException;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.UUID;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Enterprise policy, catalog, usage, quota, organization, and client configuration. */
@Service
public class EnterpriseService {

  private static final Logger LOG = LoggerFactory.getLogger(EnterpriseService.class);
  private static final String CONFIG_KEY = "enterprise.config";
  private static final String UNASSIGNED = "未分组";
  /** A device counts as online while its last heartbeat is younger than this window. */
  private static final Duration ONLINE_WINDOW = Duration.ofMinutes(5);
  private static final BigDecimal MILLION_TOKENS = new BigDecimal(1_000_000);
  /** Largest plugin package a client may submit. */
  private static final int MAX_PLUGIN_ARTIFACT_BYTES = 20 * 1024 * 1024;
  private static final int MAX_PLUGIN_DETAIL_CHARS = 200_000;
  /** Largest desktop installer accepted from the admin console. */
  private static final long MAX_DESKTOP_INSTALLER_BYTES = 512L * 1024 * 1024;
  /** Desktop platform targets supported by the packaged updater feed. */
  private static final Set<String> DESKTOP_UPDATE_TARGETS =
      Set.of("win-x64", "win-arm64", "mac-arm64", "mac-x64", "linux-x64");
  /** npm package-name grammar accepted for client submissions. */
  private static final Pattern PLUGIN_NAME_PATTERN =
      Pattern.compile("^(?:@[a-z0-9][a-z0-9._-]*/)?[a-z0-9][a-z0-9._-]*$");
  private static final Map<String, List<String>> ROLE_PERMISSIONS =
      Map.of(
          "ADMIN",
          List.of(
              "组织与成员",
              "角色权限",
              "审计日志",
              "客户端管理",
              "更新推送",
              "插件市场",
              "模型配置",
              "额度与计费",
              "系统设置"),
          "USER",
          List.of("使用客户端", "查看个人用量"));

  private final EnterpriseSettingRepository settings;
  private final PluginCatalogRepository plugins;
  private final PluginArtifactRepository artifacts;
  private final DistributionSigner distributionSigner;
  private final LicenseService licenseService;
  private final PluginArtifactStorage storage;
  private final UserQuotaRepository quotas;
  private final OrgQuotaRepository orgQuotas;
  private final OrgDepartmentRepository orgDepartments;
  private final OrgTeamRepository orgTeams;
  private final UpdateReleaseRepository releases;
  private final DesktopUpdatePackageRepository desktopPackages;
  private final ProviderCredentialRepository providerCredentials;
  private final UsageDailyRepository usage;
  private final CustomModelUsageRepository localUsage;
  private final ClientDeviceRepository devices;
  private final ClientPluginInstallRepository pluginInstalls;
  private final ClientPluginCallRepository pluginCalls;
  private final ClientDiagnosticRepository diagnostics;
  private final UserRepository users;
  private final AuditLogRepository auditLog;
  private final AuditService audit;
  private final ObjectMapper objectMapper;
  private final AuthProperties properties;
  private final CredentialCipher credentialCipher;
  private final EnterpriseRoleService roleService;
  private final AdminDataScopeService adminScope;
  private final ZoneId zone;
  private final Set<String> quotaAlerts = java.util.concurrent.ConcurrentHashMap.newKeySet();

  /**
   * Creates the service.
   *
   * @param settings policy persistence
   * @param plugins catalog persistence
   * @param artifacts uploaded plugin package persistence
   * @param quotas quota persistence
   * @param orgQuotas department quota persistence
   * @param orgDepartments department registry
   * @param orgTeams team registry
   * @param releases published update release history
   * @param desktopPackages uploaded desktop installer persistence
   * @param providerCredentials upstream provider credentials
   * @param usage usage persistence
   * @param localUsage client-recorded local usage persistence
   * @param devices client-device persistence
   * @param pluginInstalls reported client plugin installations
   * @param pluginCalls reported plugin and skill call counts
   * @param diagnostics client-diagnostics persistence
   * @param users account persistence
   * @param auditLog audit persistence
   * @param audit audit writer
   * @param objectMapper JSON mapper
   * @param properties deployment settings
   * @param credentialCipher optional provider credential encryption
   * @param roleService role and data-scope service
   * @param adminScope current administrator data scope
   * @param artifactStorage optional MinIO storage for uploaded plugin packages
   */
  public EnterpriseService(
      EnterpriseSettingRepository settings,
      PluginCatalogRepository plugins,
      PluginArtifactRepository artifacts,
      DistributionSigner distributionSigner,
      LicenseService licenseService,
      UserQuotaRepository quotas,
      OrgQuotaRepository orgQuotas,
      OrgDepartmentRepository orgDepartments,
      OrgTeamRepository orgTeams,
      UpdateReleaseRepository releases,
      DesktopUpdatePackageRepository desktopPackages,
      ProviderCredentialRepository providerCredentials,
      UsageDailyRepository usage,
      CustomModelUsageRepository localUsage,
      ClientDeviceRepository devices,
      ClientPluginInstallRepository pluginInstalls,
      ClientPluginCallRepository pluginCalls,
      ClientDiagnosticRepository diagnostics,
      UserRepository users,
      AuditLogRepository auditLog,
      AuditService audit,
      ObjectMapper objectMapper,
      AuthProperties properties,
      CredentialCipher credentialCipher,
      EnterpriseRoleService roleService,
      AdminDataScopeService adminScope,
      ObjectProvider<PluginArtifactStorage> artifactStorage) {
    this.settings = settings;
    this.plugins = plugins;
    this.artifacts = artifacts;
    this.distributionSigner = distributionSigner;
    this.licenseService = licenseService;
    this.quotas = quotas;
    this.orgQuotas = orgQuotas;
    this.orgDepartments = orgDepartments;
    this.orgTeams = orgTeams;
    this.releases = releases;
    this.desktopPackages = desktopPackages;
    this.providerCredentials = providerCredentials;
    this.usage = usage;
    this.localUsage = localUsage;
    this.devices = devices;
    this.pluginInstalls = pluginInstalls;
    this.pluginCalls = pluginCalls;
    this.diagnostics = diagnostics;
    this.users = users;
    this.auditLog = auditLog;
    this.audit = audit;
    this.objectMapper = objectMapper;
    this.properties = properties;
    this.credentialCipher = credentialCipher;
    this.roleService = roleService;
    this.adminScope = adminScope;
    this.zone = resolveZone(properties.timezone());
    this.storage = artifactStorage.getIfAvailable();
  }

  private static ZoneId resolveZone(String value) {
    try {
      return ZoneId.of(value == null || value.isBlank() ? "UTC" : value.trim());
    } catch (RuntimeException failure) {
      throw new IllegalStateException("Invalid auth.timezone: " + value, failure);
    }
  }

  /**
   * Returns the saved policy, or defaults when none was saved.
   *
   * @return normalized enterprise policy
   */
  @Transactional(readOnly = true)
  public EnterpriseConfig config() {
    return settings
        .findBySettingKey(CONFIG_KEY)
        .map(
            stored -> {
              try {
                return objectMapper
                    .readValue(stored.getSettingValue(), EnterpriseConfig.class)
                    .normalized();
              } catch (JsonProcessingException failure) {
                LOG.error("Stored enterprise configuration is invalid", failure);
                throw new ApiException(
                    HttpStatus.INTERNAL_SERVER_ERROR,
                    "CONFIG_CORRUPT",
                    "企业配置已损坏，请修复后重试");
              }
            })
        .orElseGet(EnterpriseConfig::defaults)
        .normalized();
  }

  /**
   * Replaces the enterprise policy.
   *
   * @param actor administrator performing the change
   * @param next new policy
   * @return the saved policy
   */
  @Transactional
  public EnterpriseConfig saveConfig(String actor, EnterpriseConfig next) {
    EnterpriseConfig current = config();
    int expectedVersion = next == null ? 0 : next.configVersion();
    if (expectedVersion > 0 && expectedVersion != current.configVersion()) {
      throw new ApiException(
          HttpStatus.CONFLICT,
          "CONFIG_VERSION_CONFLICT",
          "企业配置已被其他管理员修改，请刷新页面后重试");
    }
    EnterpriseConfig normalized =
        (next == null ? EnterpriseConfig.defaults() : next)
            .normalized()
            .withConfigVersion(current.configVersion() + 1);
    requireConfigPermissions(current, normalized);
    try {
      EnterpriseSetting setting =
          settings
              .findBySettingKey(CONFIG_KEY)
              .orElseGet(() -> new EnterpriseSetting(CONFIG_KEY, "{}"));
      setting.setSettingValue(objectMapper.writeValueAsString(normalized));
      setting.setUpdatedAt(Instant.now());
      settings.save(setting);
    } catch (JsonProcessingException failure) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "INVALID_CONFIG", "企业配置无法序列化");
    }
    audit.record(
        actor,
        AuditAction.ENTERPRISE_CONFIG_UPDATED,
        "ENTERPRISE",
        CONFIG_KEY,
        AuditOutcome.SUCCESS,
        "models=" + normalized.models().size() + ", updates=" + normalized.updates().size());
    return normalized;
  }

  /**
   * Refuses a policy replacement whose changed sections the actor's roles do not cover.
   *
   * @param current stored policy
   * @param next normalized replacement
   */
  private void requireConfigPermissions(EnterpriseConfig current, EnterpriseConfig next) {
    Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
    if (!(authentication instanceof JwtAuthenticationToken jwt)) {
      return;
    }
    UUID actorId;
    try {
      actorId = UUID.fromString(jwt.getToken().getSubject());
    } catch (IllegalArgumentException malformed) {
      return;
    }
    User actor = users.findById(actorId).orElse(null);
    if (actor == null) {
      return;
    }
    Set<String> granted = roleService.permissionsFor(actor.getRoles());
    requireSection(
        granted,
        "models.write",
        !java.util.Objects.equals(current.providers(), next.providers())
            || !java.util.Objects.equals(current.models(), next.models())
            || !java.util.Objects.equals(current.modelScopes(), next.modelScopes())
            || !java.util.Objects.equals(current.defaultModel(), next.defaultModel())
            || !java.util.Objects.equals(current.reasoningEffort(), next.reasoningEffort())
            || !java.util.Objects.equals(current.toolScopes(), next.toolScopes()),
        "模型配置");
    requireSection(
        granted,
        "settings.write",
        !java.util.Objects.equals(current.system(), next.system()),
        "系统设置");
    requireSection(
        granted,
        "settings.write",
        "clients.write",
        !java.util.Objects.equals(current.clientPolicy(), next.clientPolicy())
            || !java.util.Objects.equals(current.policyGroups(), next.policyGroups()),
        "客户端策略");
    requireSection(
        granted,
        "quota.write",
        !java.util.Objects.equals(current.quotaDefaults(), next.quotaDefaults()),
        "默认额度");
    requireSection(
        granted,
        "updates.write",
        !java.util.Objects.equals(current.updates(), next.updates()),
        "更新通道");
  }

  private static void requireSection(
      Set<String> granted, String permission, boolean changed, String section) {
    if (changed && !granted.contains(permission)) {
      throw new ApiException(
          HttpStatus.FORBIDDEN, "FORBIDDEN_SECTION", "当前角色无权修改" + section);
    }
  }

  private static void requireSection(
      Set<String> granted,
      String first,
      String second,
      boolean changed,
      String section) {
    if (changed && !granted.contains(first) && !granted.contains(second)) {
      throw new ApiException(
          HttpStatus.FORBIDDEN, "FORBIDDEN_SECTION", "当前角色无权修改" + section);
    }
  }

  /**
   * Reports which configured providers have a stored upstream credential.
   *
   * @return one status per configured provider, with a masked hint instead of the value
   */
  @Transactional(readOnly = true)
  public List<ProviderCredentialStatus> providerCredentialStatuses() {
    Map<String, ProviderCredential> saved =
        providerCredentials.findAll().stream()
            .collect(
                Collectors.toMap(
                    ProviderCredential::getProviderId, Function.identity(), (left, right) -> left));
    return config().providers().stream()
        .map(
            provider -> {
              ProviderCredential credential = saved.get(provider.id());
              return new ProviderCredentialStatus(
                  provider.id(),
                  credential != null,
                  credential == null ? null : credential.getUpdatedAt(),
                  credential == null
                      ? null
                      : maskCredential(credentialCipher.decrypt(credential.getApiKey())));
            })
        .toList();
  }

  /** Mask a stored credential while keeping its length and a short prefix and suffix visible. */
  private static String maskCredential(String value) {
    if (value == null || value.isBlank()) return null;
    String trimmed = value.trim();
    if (trimmed.length() <= 8) return "********";
    return trimmed.substring(0, 4) + "****" + trimmed.substring(trimmed.length() - 4);
  }

  /**
   * Stores one provider's upstream credential. The value is write-only.
   *
   * @param actor administrator performing the change
   * @param providerId provider id
   * @param apiKey upstream credential
   * @return the updated status
   */
  @Transactional
  public ProviderCredentialStatus setProviderCredential(
      String actor, String providerId, String apiKey) {
    String id = providerId == null ? "" : providerId.trim();
    if (id.isEmpty()
        || config().providers().stream().noneMatch(provider -> provider.id().equals(id))) {
      throw new ApiException(HttpStatus.NOT_FOUND, "PROVIDER_NOT_FOUND", "供应商不存在");
    }
    String value = apiKey == null ? "" : apiKey.trim();
    if (value.isEmpty()) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "INVALID_PROVIDER_CREDENTIAL", "供应商密钥不能为空");
    }
    ProviderCredential credential =
        providerCredentials
            .findById(id)
            .orElseGet(
                () -> {
                  ProviderCredential created = new ProviderCredential();
                  created.setProviderId(id);
                  return created;
                });
    credential.setApiKey(credentialCipher.encrypt(value));
    credential.setUpdatedAt(Instant.now());
    providerCredentials.save(credential);
    audit.record(
        actor,
        AuditAction.PROVIDER_CREDENTIAL_UPDATED,
        "PROVIDER",
        id,
        AuditOutcome.SUCCESS,
        "credential=updated");
    return new ProviderCredentialStatus(
        id, true, credential.getUpdatedAt(), maskCredential(value));
  }

  /**
   * Removes one provider's upstream credential.
   *
   * @param actor administrator performing the change
   * @param providerId provider id
   */
  @Transactional
  public void clearProviderCredential(String actor, String providerId) {
    String id = providerId == null ? "" : providerId.trim();
    providerCredentials.deleteById(id);
    audit.record(
        actor,
        AuditAction.PROVIDER_CREDENTIAL_CLEARED,
        "PROVIDER",
        id,
        AuditOutcome.SUCCESS,
        "credential=cleared");
  }

  /**
   * Probes every configured model provider, sending each stored credential when present.
   * When a provider has no model-list endpoint, a minimal invalid protocol request verifies
   * authentication without consuming model output.
   *
   * @return reachability, authentication result, HTTP status, and latency of each provider
   */
  public List<ProviderHealth> providerHealth() {
    EnterpriseConfig policy = config();
    Map<String, ProviderCredential> saved =
        providerCredentials.findAll().stream()
            .collect(
                Collectors.toMap(
                    ProviderCredential::getProviderId, Function.identity(), (left, right) -> left));
    HttpClient client =
        HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build();
    List<ProviderHealth> result = new ArrayList<>();
    for (EnterpriseConfig.ModelProvider provider : policy.providers()) {
      Instant checkedAt = Instant.now();
      String endpoint = provider.endpoint() == null ? "" : provider.endpoint().trim();
      ProviderCredential credential = saved.get(provider.id());
      boolean credentialConfigured = credential != null;
      if (!endpoint.startsWith("http://") && !endpoint.startsWith("https://")) {
        result.add(
            new ProviderHealth(
                provider.id(), provider.name(), endpoint, credentialConfigured, false,
                false, null, 0, checkedAt, "供应商地址无效"));
        continue;
      }
      String apiKey;
      try {
        apiKey = credential == null ? null : credentialCipher.decrypt(credential.getApiKey());
      } catch (IllegalStateException failure) {
        result.add(
            new ProviderHealth(
                provider.id(), provider.name(), endpoint, credentialConfigured, false,
                false, null, 0, checkedAt, "供应商凭据无法解密"));
        continue;
      }
      long started = System.nanoTime();
      try {
        String protocol = providerProtocol(provider.protocol());
        HttpRequest.Builder builder =
            HttpRequest.newBuilder(providerProbeUri(endpoint))
                .timeout(Duration.ofSeconds(2))
                .method("GET", HttpRequest.BodyPublishers.noBody());
        addProbeCredential(builder, protocol, apiKey);
        HttpResponse<Void> response =
            client.send(builder.build(), HttpResponse.BodyHandlers.discarding());
        int statusCode = response.statusCode();
        boolean authenticated = credentialConfigured && statusCode >= 200 && statusCode < 300;
        if (credentialConfigured && (statusCode == 404 || statusCode == 405)) {
          HttpRequest.Builder authProbe =
              HttpRequest.newBuilder(providerAuthProbeUri(endpoint, protocol))
                  .timeout(Duration.ofSeconds(2))
                  .header("content-type", "application/json")
                  .method("POST", HttpRequest.BodyPublishers.ofString("{}"));
          addProbeCredential(authProbe, protocol, apiKey);
          HttpResponse<Void> authResponse =
              client.send(authProbe.build(), HttpResponse.BodyHandlers.discarding());
          statusCode = authResponse.statusCode();
          authenticated = statusCode == 400 || statusCode == 422;
        }
        long latencyMs = Math.max(0, (System.nanoTime() - started) / 1_000_000);
        result.add(
            new ProviderHealth(
                provider.id(), provider.name(), endpoint, credentialConfigured, authenticated,
                true, statusCode, latencyMs, checkedAt, null));
      } catch (InterruptedException interrupted) {
        Thread.currentThread().interrupt();
        result.add(
            new ProviderHealth(
                provider.id(), provider.name(), endpoint, credentialConfigured, false,
                false, null, 0, checkedAt, "探测被中断"));
      } catch (IOException | IllegalArgumentException failure) {
        long latencyMs = Math.max(0, (System.nanoTime() - started) / 1_000_000);
        result.add(
            new ProviderHealth(
                provider.id(), provider.name(), endpoint, credentialConfigured, false,
                false, null, latencyMs, checkedAt, "供应商不可达"));
      }
    }
    return result;
  }

  /** Probe the provider's model-list endpoint with the same base-path rule as the gateway. */
  private static URI providerProbeUri(String endpoint) {
    String base = endpoint.replaceAll("/+$", "");
    String path = URI.create(base).getPath();
    return URI.create(base + (path != null && path.endsWith("/v1") ? "/models" : "/v1/models"));
  }

  /** Minimal protocol request path used to confirm authentication when no model-list endpoint exists. */
  private static URI providerAuthProbeUri(String endpoint, String protocol) {
    String base = endpoint.replaceAll("/+$", "");
    String path = URI.create(base).getPath();
    boolean hasV1 = path != null && path.endsWith("/v1");
    String suffix =
        protocol.equals("openai-chat")
            ? "/chat/completions"
            : protocol.equals("openai-responses") ? "/responses" : "/messages";
    return URI.create(base + (hasV1 ? suffix : "/v1" + suffix));
  }

  /** Add the provider protocol's credential headers to a probe request. */
  private static void addProbeCredential(
      HttpRequest.Builder builder, String protocol, String apiKey) {
    if (apiKey == null || apiKey.isBlank()) {
      return;
    }
    if (protocol.equals("anthropic")) {
      builder.header("x-api-key", apiKey);
      builder.header("anthropic-version", "2023-06-01");
    } else {
      builder.header("Authorization", "Bearer " + apiKey);
    }
  }

  /** Normalize the provider wire protocol used to pick the health-probe auth header. */
  private static String providerProtocol(String value) {
    String protocol = value == null ? "" : value.trim().toLowerCase(Locale.ROOT);
    return protocol.isEmpty() ? "anthropic" : protocol;
  }

  /**
   * Current release rollout by department and the checks an administrator reviews before publishing.
   *
   * @return rollout progress and pre-release checks
   */
  @Transactional(readOnly = true)
  public UpdateRolloutResponse updateRollout() {
    return updateRollout("");
  }

  /**
   * Current release rollout by department for one platform target and its pre-release checks.
   *
   * @param target platform target such as {@code win-x64}, or empty for the legacy shared release
   * @return rollout progress and pre-release checks
   */
  @Transactional(readOnly = true)
  public UpdateRolloutResponse updateRollout(String target) {
    EnterpriseConfig policy = config();
    String normalizedTarget = target == null ? "" : target.trim().toLowerCase(Locale.ROOT);
    UpdateChannel update = updateChannel(policy, policy.clientPolicy(), normalizedTarget);
    List<ClientRow> rows = latestClientRows(buildClientRows(policy));
    if (!normalizedTarget.isEmpty()) {
      rows =
          rows.stream()
              .filter(
                  row ->
                      normalizedTarget.equalsIgnoreCase(
                          targetForDevice(row.platform(), row.arch())))
              .toList();
    }
    Map<String, long[]> grouped = new TreeMap<>();
    for (ClientRow row : rows) {
      String department = blankTo(row.department(), UNASSIGNED);
      long[] counts = grouped.computeIfAbsent(department, key -> new long[2]);
      counts[0] += 1;
      if ("CURRENT".equals(row.updateStatus())) {
        counts[1] += 1;
      }
    }
    List<UpdateBatch> batches = new ArrayList<>();
    long targetCount = 0;
    long upgraded = 0;
    for (Map.Entry<String, long[]> entry : grouped.entrySet()) {
      long total = entry.getValue()[0];
      long current = entry.getValue()[1];
      targetCount += total;
      upgraded += current;
      String status =
          update.paused()
              ? "PAUSED"
              : current >= total ? "COMPLETE" : current > 0 ? "IN_PROGRESS" : "PENDING";
      batches.add(new UpdateBatch(entry.getKey(), total, current, status));
    }
    List<UpdateCheck> checks = new ArrayList<>();
    checks.add(
        update.version() == null || update.version().isBlank()
            ? new UpdateCheck("VERSION", "发布版本", "尚未设置发布版本", "FAIL")
            : new UpdateCheck("VERSION", "发布版本", update.version(), "PASS"));
    checks.add(
        update.paused()
            ? new UpdateCheck("ROLLOUT", "灰度放量", "当前发布已暂停", "WARN")
            : new UpdateCheck(
                "ROLLOUT", "灰度放量", "目标 " + update.rolloutPercent() + "% 的受管设备", "PASS"));
    boolean hasPrevious =
        releases.findAllByOrderByCreatedAtDesc().stream()
            .anyMatch(
                release ->
                    !release.getVersion().equals(update.version())
                        && releaseMatchesTarget(release, normalizedTarget));
    checks.add(
        hasPrevious
            ? new UpdateCheck("ROLLBACK", "回滚包", "已有历史版本可用于回滚", "PASS")
            : new UpdateCheck("ROLLBACK", "回滚包", "还没有可回滚的历史版本", "WARN"));
    checks.add(
        new UpdateCheck(
            "SIGNING", "安装包签名", "当前部署未接入签名校验，请人工确认私有源包完整性", "WARN"));
    checks.add(
        update.mandatory() && update.deadline() == null
            ? new UpdateCheck("DEADLINE", "强制截止", "强制更新未设置截止日期", "WARN")
            : new UpdateCheck("DEADLINE", "强制截止", "截止策略已设置", "PASS"));
    return new UpdateRolloutResponse(update, batches, checks, targetCount, upgraded);
  }

  /**
   * Delivers a test event to the configured webhook.
   *
   * @return delivery result
   */
  public WebhookTestResult testWebhook() {
    String url = config().system().webhookUrl();
    if (url == null || url.isBlank()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "WEBHOOK_NOT_CONFIGURED", "尚未配置 Webhook 地址");
    }
    return deliverWebhook(url, "test", "Webhook connectivity test");
  }

  /**
   * Returns the effective license state from the signed file or console fallback.
   *
   * @return effective license status
   */
  @Transactional(readOnly = true)
  public LicenseStatus licenseStatus() {
    return licenseService.status();
  }

  /** Refuses client configuration and gateway calls when license enforcement blocks the deployment. */
  public void assertLicenseOperational() {
    licenseService.assertOperational();
  }

  /**
   * Refuses client configuration and gateway calls when an administrator has not authorized
   * this account for client use.
   *
   * @param userId signed-in account UUID
   */
  public void assertClientAuthorized(UUID userId) {
    User user = requireUser(userId);
    if (user.getStatus() != UserStatus.ACTIVE) {
      throw new ApiException(HttpStatus.FORBIDDEN, "ACCOUNT_DISABLED", "账号已被禁用");
    }
    if (!user.isClientAuthorized()) {
      throw new ApiException(
          HttpStatus.FORBIDDEN,
          "CLIENT_UNAUTHORIZED",
          "当前账号未获客户端使用授权，请联系管理员");
    }
  }

  private WebhookTestResult deliverWebhook(String url, String event, String detail) {
    if (!url.startsWith("http://") && !url.startsWith("https://")) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "WEBHOOK_URL_INVALID", "Webhook 地址无效");
    }
    HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build();
    long started = System.nanoTime();
    try {
      String body =
          objectMapper.writeValueAsString(
              Map.of(
                  "event", event,
                  "organization", config().system().orgName(),
                  "detail", detail,
                  "timestamp", Instant.now().toString()));
      HttpRequest.Builder builder =
          HttpRequest.newBuilder(URI.create(url))
              .timeout(Duration.ofSeconds(3))
              .header("content-type", "application/json");
      String secret = config().system().webhookSecret();
      if (secret != null && !secret.isBlank()) {
        builder.header("x-dsh-signature", "sha256=" + webhookSignature(body, secret));
        builder.header("x-dsh-event", event);
      }
      HttpRequest request =
          builder.POST(HttpRequest.BodyPublishers.ofString(body, StandardCharsets.UTF_8)).build();
      HttpResponse<Void> response = client.send(request, HttpResponse.BodyHandlers.discarding());
      long latencyMs = Math.max(0, (System.nanoTime() - started) / 1_000_000);
      return response.statusCode() >= 200 && response.statusCode() < 300
          ? new WebhookTestResult(true, response.statusCode(), latencyMs, null)
          : new WebhookTestResult(false, response.statusCode(), latencyMs, "Webhook 返回非 2xx");
    } catch (InterruptedException interrupted) {
      Thread.currentThread().interrupt();
      return new WebhookTestResult(false, null, 0, "Webhook 发送被中断");
    } catch (IOException | IllegalArgumentException failure) {
      return new WebhookTestResult(false, null, Math.max(0, (System.nanoTime() - started) / 1_000_000), "Webhook 不可达");
    }
  }

  private static String webhookSignature(String body, String secret) {
    try {
      javax.crypto.Mac mac = javax.crypto.Mac.getInstance("HmacSHA256");
      mac.init(
          new javax.crypto.spec.SecretKeySpec(
              secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
      return java.util.HexFormat.of()
          .formatHex(mac.doFinal(body.getBytes(StandardCharsets.UTF_8)));
    } catch (java.security.GeneralSecurityException failure) {
      throw new IllegalStateException("HmacSHA256 unavailable", failure);
    }
  }

  /**
   * Reports whether audit alert forwarding is enabled and has a webhook target.
   *
   * @return true when stored audit records should be forwarded
   */
  @Transactional(readOnly = true)
  public boolean webhookAuditEnabled() {
    EnterpriseConfig.SystemSettings system = config().system();
    return system.webhookAuditAlerts()
        && system.webhookUrl() != null
        && !system.webhookUrl().isBlank();
  }

  /**
   * Forwards one stored audit record to the configured webhook.
   *
   * @param event stored audit record
   */
  public void publishAuditWebhook(com.dsh.auth.audit.AuditRecordedEvent event) {
    String detail =
        "actor="
            + event.actor()
            + ",target="
            + event.targetType()
            + ":"
            + event.targetId()
            + ",outcome="
            + event.outcome()
            + (event.detail() == null || event.detail().isBlank() ? "" : ",detail=" + event.detail());
    notifyWebhook("audit." + event.action().name().toLowerCase(Locale.ROOT), detail);
  }

  private void notifyWebhook(String event, String detail) {
    try {
      String url = config().system().webhookUrl();
      if (url == null || url.isBlank()) return;
      WebhookTestResult result = deliverWebhook(url, event, detail);
      if (!result.delivered()) {
        LOG.warn("Enterprise webhook {} failed: {}", event, result.error());
      }
    } catch (RuntimeException failure) {
      LOG.warn("Enterprise webhook {} failed", event, failure);
    }
  }

  /** Upstream endpoint and credential for one authorized model request. */
  public record GatewayTarget(String endpoint, String apiKey, String protocol) {}

  /** Effective monthly allowance and usage of one account. */
  private record EffectiveQuota(
      long monthlyTokens,
      BigDecimal monthlyCost,
      String overLimitAction,
      String degradeModel,
      long usedTokens,
      BigDecimal usedCost,
      boolean overLimit) {}

  /** Outcome the gateway applies to one model request after evaluating the account allowance. */
  public enum QuotaOutcome {
    /** The allowance is available; forward the requested model. */
    ALLOW,
    /** The allowance is used up and the deployment only warns; forward the requested model. */
    WARN,
    /** The allowance is used up and the deployment blocks model calls. */
    BLOCK,
    /** The allowance is used up and the deployment substitutes its fallback model. */
    DEGRADE
  }

  /**
   * Whether one model request may proceed and which model it must use.
   *
   * @param outcome action the gateway applies
   * @param model model to forward; the requested model unless {@code outcome} is {@code DEGRADE}
   * @param message operator-facing explanation, empty when the allowance is available
   */
  public record QuotaDecision(QuotaOutcome outcome, String model, String message) {}

  /**
   * Resolves the upstream target for a model this account may use.
   *
   * @param userId signed-in account UUID
   * @param modelId requested model id
   * @return provider endpoint and upstream credential
   */
  @Transactional(readOnly = true)
  public GatewayTarget resolveGatewayTarget(UUID userId, String modelId) {
    User user = requireUser(userId);
    EnterpriseConfig policy = config();
    ModelSelection selection = modelSelection(policy, user.getDepartment());
    ModelEntry model =
        selection.models().stream()
            .filter(candidate -> candidate.id().equals(modelId))
            .findFirst()
            .orElseThrow(
                () ->
                    new ApiException(
                        HttpStatus.FORBIDDEN, "MODEL_NOT_ALLOWED", "模型未授权"));
    EnterpriseConfig.ModelProvider provider =
        policy.providers().stream()
            .filter(
                candidate ->
                    candidate.id().equals(model.providerId()) && candidate.enabled())
            .findFirst()
            .orElseThrow(
                () ->
                    new ApiException(
                        HttpStatus.SERVICE_UNAVAILABLE,
                        "PROVIDER_UNAVAILABLE",
                        "供应商不可用"));
    ProviderCredential credential =
        providerCredentials
            .findById(provider.id())
            .orElseThrow(
                () ->
                    new ApiException(
                        HttpStatus.SERVICE_UNAVAILABLE,
                        "PROVIDER_CREDENTIAL_MISSING",
                        "供应商未配置密钥"));
    return new GatewayTarget(
        provider.endpoint(), credentialCipher.decrypt(credential.getApiKey()), provider.protocol());
  }

  /**
   * Evaluates the account allowance before forwarding a model request.
   *
   * @param userId signed-in account UUID
   * @param requestedModel model id from the request
   * @return the action the gateway applies and the model it forwards
   */
  @Transactional(readOnly = true)
  public QuotaDecision resolveQuota(UUID userId, String requestedModel) {
    User user = requireUser(userId);
    EnterpriseConfig policy = config();
    UsageTotals used = currentMonthUsageByUser().getOrDefault(userId, UsageTotals.EMPTY);
    EffectiveQuota quota = effectiveQuota(user, policy, used);
    if (!quota.overLimit()) {
      return new QuotaDecision(QuotaOutcome.ALLOW, requestedModel, "");
    }
    String message = "本月额度已用尽（" + quota.usedTokens() + " / " + quota.monthlyTokens() + " tokens）";
    return switch (quota.overLimitAction()) {
      case "BLOCK" -> new QuotaDecision(QuotaOutcome.BLOCK, requestedModel, message + "，企业策略已阻断模型调用");
      case "DEGRADE" -> degrade(user, policy, quota, requestedModel, message);
      default -> new QuotaDecision(QuotaOutcome.WARN, requestedModel, message + "，企业策略仅告警");
    };
  }

  /**
   * Resolve the fallback model, refusing the request when none is authorized.
   *
   * @param user signed-in account
   * @param policy normalized enterprise policy
   * @param quota effective allowance of the account
   * @param requestedModel model id from the request
   * @param message over-limit explanation
   * @return the degrade decision or a blocking decision when no fallback model is available
   */
  private static QuotaDecision degrade(
      User user, EnterpriseConfig policy, EffectiveQuota quota, String requestedModel, String message) {
    String degradeModel = quota.degradeModel();
    if (degradeModel.isBlank()) {
      return new QuotaDecision(
          QuotaOutcome.BLOCK, requestedModel, message + "，企业策略要求降级但未配置降级模型");
    }
    boolean authorized =
        modelSelection(policy, user.getDepartment()).models().stream()
            .anyMatch(model -> model.id().equals(degradeModel));
    if (!authorized) {
      return new QuotaDecision(
          QuotaOutcome.BLOCK, requestedModel, message + "，降级模型未被授权");
    }
    return new QuotaDecision(QuotaOutcome.DEGRADE, degradeModel, message + "，已降级到 " + degradeModel);
  }

  /**
   * Returns published releases newest first.
   *
   * @return update history
   */
  @Transactional(readOnly = true)
  public List<UpdateReleaseRow> updateHistory() {
    return releases.findAllByOrderByCreatedAtDesc().stream()
        .map(EnterpriseService::releaseRow)
        .toList();
  }

  /**
   * Records a release, then makes it the current release for its channel.
   *
   * @param actor administrator publishing the release
   * @param request release values
   * @return the recorded release
   */
  @Transactional
  public UpdateReleaseRow publishUpdate(String actor, UpdateChannel request) {
    UpdateChannel update = publishable(request);
    UpdateRelease release = new UpdateRelease();
    release.setChannel(update.channel());
    release.setVersion(update.version());
    release.setTarget(update.target());
    release.setRolloutPercent(update.rolloutPercent());
    release.setMandatory(update.mandatory());
    release.setPaused(update.paused());
    release.setPublishedAt(update.publishedAt());
    release.setDeadline(update.deadline());
    release.setNotes(update.notes());
    release.setReleaseNotes(String.join("\n", update.releaseNotes()));
    release.setRollbackReason(update.allowDowngrade() ? update.rollbackReason() : "");
    release.setSupportedSystems(String.join("\n", update.supportedSystems()));
    release.setCreatedBy(actor);
    releases.save(release);
    EnterpriseConfig policy = config();
    List<UpdateChannel> updates = new ArrayList<>();
    updates.add(update);
    for (UpdateChannel row : policy.updates()) {
      if (row.channel().equalsIgnoreCase(update.channel())
          && row.version().equalsIgnoreCase(update.version())
          && row.target().equalsIgnoreCase(update.target())) {
        continue;
      }
      updates.add(row);
    }
    saveConfig(
        actor,
        new EnterpriseConfig(
            policy.providers(),
            policy.models(),
            policy.modelScopes(),
            policy.defaultModel(),
            policy.reasoningEffort(),
            updates,
            policy.system(),
            policy.clientPolicy(),
            policy.policyGroups(),
            policy.quotaDefaults(),
            policy.toolScopes(),
            policy.configVersion()));
    audit.record(
        actor,
        AuditAction.ENTERPRISE_CONFIG_UPDATED,
        "UPDATE",
        release.getId().toString(),
        AuditOutcome.SUCCESS,
        "channel=" + update.channel() + ", version=" + update.version() + ", target=" + update.target());
    notifyWebhook(
        "update.published",
        update.channel()
            + " "
            + update.version()
            + (update.target().isBlank() ? "" : " (" + update.target() + ")"));
    return releaseRow(release);
  }

  /**
   * Rolls one channel back to a recorded release at full rollout.
   *
   * @param actor administrator performing the rollback
   * @param releaseId recorded release UUID
   * @param reason administrator-supplied rollback note
   * @return the release recorded for the rollback
   */
  @Transactional
  public UpdateReleaseRow rollbackUpdate(String actor, UUID releaseId, String reason) {
    String normalizedReason = reason == null ? "" : reason.trim();
    if (normalizedReason.isEmpty()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_ROLLBACK_REASON", "回滚说明不能为空");
    }
    UpdateRelease release =
        releases
            .findById(releaseId)
            .orElseThrow(
                () ->
                    new ApiException(
                        HttpStatus.NOT_FOUND, "UPDATE_RELEASE_NOT_FOUND", "更新记录不存在"));
    List<String> notes = splitLines(release.getReleaseNotes());
    return publishUpdate(
        actor,
        new UpdateChannel(
            release.getChannel(),
            release.getVersion(),
            100,
            release.isMandatory(),
            false,
            LocalDate.now(zone),
            release.getDeadline(),
            releaseNotesSummary(release),
            notes,
            release.getTarget() == null ? "" : release.getTarget(),
            splitLines(release.getSupportedSystems()),
            true,
            normalizedReason));
  }

  /**
   * Deletes one recorded release from update history without changing channel configuration.
   *
   * @param actor administrator performing the change
   * @param releaseId recorded release UUID
   */
  @Transactional
  public void deleteUpdateRelease(String actor, UUID releaseId) {
    UpdateRelease release =
        releases
            .findById(releaseId)
            .orElseThrow(
                () ->
                    new ApiException(
                        HttpStatus.NOT_FOUND, "UPDATE_RELEASE_NOT_FOUND", "更新记录不存在"));
    releases.delete(release);
    audit.record(
        actor,
        AuditAction.UPDATE_RELEASE_DELETED,
        "UPDATE",
        releaseId.toString(),
        AuditOutcome.SUCCESS,
        "channel=" + release.getChannel() + ", version=" + release.getVersion());
  }

  /**
   * Lists every uploaded desktop installer newest first.
   *
   * @return installer rows shown in the admin console
   */
  @Transactional(readOnly = true)
  public List<DesktopUpdatePackageRow> desktopUpdatePackages() {
    return desktopPackages.findAllByOrderByUploadedAtDesc().stream()
        .map(this::desktopPackageRow)
        .toList();
  }

  /**
   * Lists uploaded desktop installers for the public homepage without uploader identity.
   *
   * @return installer rows newest first
   */
  @Transactional(readOnly = true)
  public List<PublicDesktopUpdatePackageRow> publicDesktopUpdatePackages() {
    EnterpriseConfig policy = config();
    List<UpdateRelease> history = releases.findAllByOrderByCreatedAtDesc();
    return desktopPackages.findAllByOrderByUploadedAtDesc().stream()
        .map(
            pkg -> {
              String channel = pkg.getChannel();
              String version = pkg.getVersion();
              String target = pkg.getTarget();
              Changelog changelog = changelogFor(policy, history, channel, version, target);
              return new PublicDesktopUpdatePackageRow(
                  pkg.getId(),
                  channel,
                  version,
                  target,
                  supportedSystemsFor(channel, version, target),
                  pkg.getFilename(),
                  pkg.getSize(),
                  pkg.getSha512(),
                  pkg.getUploadedAt(),
                  "/api/enterprise/updates/packages/" + pkg.getId() + "/download",
                  changelog.notes(),
                  changelog.releaseNotes());
            })
        .toList();
  }

  private record Changelog(String notes, List<String> releaseNotes) {
    boolean isEmpty() {
      return notes.isBlank() && releaseNotes.isEmpty();
    }
  }

  private static Changelog changelogFor(
      EnterpriseConfig policy,
      List<UpdateRelease> history,
      String channel,
      String version,
      String target) {
    String normalizedChannel = channel == null ? "" : channel.trim();
    String normalizedVersion = version == null ? "" : version.trim();
    String normalizedTarget = target == null ? "" : target.trim();
    Changelog legacy = null;
    for (UpdateChannel row : policy.updates()) {
      if (!row.channel().equalsIgnoreCase(normalizedChannel)
          || !row.version().equalsIgnoreCase(normalizedVersion)) {
        continue;
      }
      if (normalizedTarget.equalsIgnoreCase(row.target())) {
        return updateChangelog(row);
      }
      if ((row.target() == null || row.target().isBlank()) && legacy == null) {
        legacy = updateChangelog(row);
      }
    }
    if (legacy != null && !legacy.isEmpty()) return legacy;
    for (UpdateRelease release : history) {
      if (!release.getChannel().equalsIgnoreCase(normalizedChannel)
          || !release.getVersion().equalsIgnoreCase(normalizedVersion)) {
        continue;
      }
      String releaseTarget = release.getTarget() == null ? "" : release.getTarget().trim();
      if (releaseTarget.equalsIgnoreCase(normalizedTarget) || releaseTarget.isBlank()) {
        return new Changelog(
            release.getNotes() == null ? "" : release.getNotes(),
            splitLines(release.getReleaseNotes()));
      }
    }
    return new Changelog("", List.of());
  }

  private static Changelog updateChangelog(UpdateChannel row) {
    return new Changelog(
        row.notes() == null ? "" : row.notes(),
        row.releaseNotes() == null ? List.of() : row.releaseNotes());
  }

  /**
   * Stores or replaces one desktop installer for its channel, version, and platform target.
   *
   * @param actor administrator uploading the installer
   * @param channel update channel
   * @param version release version
   * @param target platform target such as {@code win-x64}
   * @param filename uploaded filename
   * @param contentType uploaded media type
   * @param content installer bytes
   * @return the stored installer row
   */
  @Transactional
  public DesktopUpdatePackageRow uploadDesktopUpdatePackage(
      String actor,
      String channel,
      String version,
      String target,
      String filename,
      String contentType,
      byte[] content) {
    String normalizedChannel = blankTo(channel, "stable");
    String normalizedVersion = version == null ? "" : version.trim();
    if (normalizedVersion.isEmpty()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_UPDATE_VERSION", "版本号不能为空");
    }
    String normalizedTarget = target == null ? "" : target.trim();
    if (!DESKTOP_UPDATE_TARGETS.contains(normalizedTarget)) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_UPDATE_TARGET", "不支持的平台目标");
    }
    if (content == null || content.length == 0) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "UPDATE_PACKAGE_EMPTY", "安装包为空");
    }
    if (content.length > MAX_DESKTOP_INSTALLER_BYTES) {
      throw new ApiException(
          HttpStatus.PAYLOAD_TOO_LARGE, "UPDATE_PACKAGE_TOO_LARGE", "安装包超过 512 MB");
    }
    String storedFilename = safeInstallerFilename(filename, normalizedTarget);
    String storedType = blankTo(contentType, "application/octet-stream");
    desktopPackages
        .findByChannelIgnoreCaseAndVersionAndTarget(
            normalizedChannel, normalizedVersion, normalizedTarget)
        .ifPresent(
            existing -> {
              removeStoredInstaller(existing);
              desktopPackages.delete(existing);
              desktopPackages.flush();
            });
    DesktopUpdatePackage pkg = new DesktopUpdatePackage();
    pkg.setChannel(normalizedChannel);
    pkg.setVersion(normalizedVersion);
    pkg.setTarget(normalizedTarget);
    pkg.setFilename(storedFilename);
    pkg.setContentType(storedType);
    pkg.setSize(content.length);
    pkg.setSha512(sha512Base64(content));
    pkg.setUploadedBy(actor);
    pkg.setUploadedAt(Instant.now());
    if (storage == null) {
      pkg.setContent(Base64.getEncoder().encodeToString(content));
    } else {
      String objectKey =
          "desktop-updates/" + UUID.randomUUID() + "/" + storedFilename;
      try {
        storage.put(objectKey, content, storedType);
      } catch (PluginArtifactStorageException failure) {
        LOG.warn("desktop update package: storing {} in MinIO failed", objectKey, failure);
        throw new ApiException(
            HttpStatus.BAD_GATEWAY, "UPDATE_STORAGE_UNAVAILABLE", "安装包存储不可用");
      }
      pkg.setObjectKey(objectKey);
    }
    desktopPackages.save(pkg);
    audit.record(
        actor,
        AuditAction.DESKTOP_UPDATE_PACKAGE_UPLOADED,
        "UPDATE_PACKAGE",
        pkg.getId().toString(),
        AuditOutcome.SUCCESS,
        "channel="
            + normalizedChannel
            + ", version="
            + normalizedVersion
            + ", target="
            + normalizedTarget
            + ", bytes="
            + content.length);
    return desktopPackageRow(pkg);
  }

  /**
   * Deletes one uploaded desktop installer and its stored object.
   *
   * @param actor administrator performing the deletion
   * @param id installer UUID
   */
  @Transactional
  public void deleteDesktopUpdatePackage(String actor, UUID id) {
    DesktopUpdatePackage pkg =
        desktopPackages
            .findById(id)
            .orElseThrow(
                () ->
                    new ApiException(
                        HttpStatus.NOT_FOUND, "UPDATE_PACKAGE_NOT_FOUND", "安装包不存在"));
    removeStoredInstaller(pkg);
    desktopPackages.delete(pkg);
    audit.record(
        actor,
        AuditAction.DESKTOP_UPDATE_PACKAGE_DELETED,
        "UPDATE_PACKAGE",
        id.toString(),
        AuditOutcome.SUCCESS,
        "channel=" + pkg.getChannel() + ", version=" + pkg.getVersion() + ", target=" + pkg.getTarget());
  }

  /**
   * Reads one uploaded desktop installer for download.
   *
   * @param id installer UUID
   * @return installer bytes and download metadata
   */
  @Transactional(readOnly = true)
  public DesktopUpdatePackageContent desktopUpdatePackage(UUID id) {
    DesktopUpdatePackage pkg =
        desktopPackages
            .findById(id)
            .orElseThrow(
                () ->
                    new ApiException(
                        HttpStatus.NOT_FOUND, "UPDATE_PACKAGE_NOT_FOUND", "安装包不存在"));
    byte[] content;
    if (pkg.getObjectKey() != null) {
      if (storage == null) {
        throw new ApiException(
            HttpStatus.SERVICE_UNAVAILABLE, "UPDATE_STORAGE_UNAVAILABLE", "安装包存储不可用");
      }
      try {
        content = storage.get(pkg.getObjectKey());
      } catch (PluginArtifactStorageException failure) {
        LOG.warn("desktop update package: reading {} from MinIO failed", pkg.getObjectKey(), failure);
        throw new ApiException(
            HttpStatus.BAD_GATEWAY, "UPDATE_STORAGE_UNAVAILABLE", "安装包存储不可用");
      }
    } else if (pkg.getContent() != null) {
      content = Base64.getDecoder().decode(pkg.getContent());
    } else {
      throw new ApiException(
          HttpStatus.NOT_FOUND, "UPDATE_PACKAGE_NOT_FOUND", "安装包不存在");
    }
    return new DesktopUpdatePackageContent(pkg.getFilename(), pkg.getContentType(), content);
  }

  /**
   * Builds the electron-updater generic feed metadata for one target and channel file.
   *
   * @param target platform target such as {@code win-x64}
   * @param filename requested metadata filename such as {@code stable.yml}
   * @return YAML feed document
   */
  @Transactional(readOnly = true)
  public String desktopUpdateFeed(String target, String filename) {
    String normalizedTarget = target == null ? "" : target.trim();
    if (!DESKTOP_UPDATE_TARGETS.contains(normalizedTarget)) {
      throw new ApiException(HttpStatus.NOT_FOUND, "UPDATE_FEED_NOT_FOUND", "更新源不存在");
    }
    String channel = channelFromFeedFilename(filename);
    DesktopUpdatePackage pkg =
        configuredDesktopPackage(channel, normalizedTarget)
            .or(
                () ->
                    desktopPackages.findFirstByChannelIgnoreCaseAndTargetOrderByUploadedAtDesc(
                        channel, normalizedTarget))
            .orElseThrow(
                () ->
                    new ApiException(
                        HttpStatus.NOT_FOUND, "UPDATE_FEED_NOT_FOUND", "该通道尚未上传安装包"));
    UpdateChannel notesUpdate = null;
    for (UpdateChannel update : config().updates()) {
      if (!update.channel().equalsIgnoreCase(channel)) {
        continue;
      }
      if (normalizedTarget.equalsIgnoreCase(update.target())) {
        notesUpdate = update;
        break;
      }
      if (notesUpdate == null
          && (update.target() == null || update.target().isBlank())) {
        notesUpdate = update;
      }
    }
    String notes = "";
    String rollbackReason = "";
    if (notesUpdate != null) {
      rollbackReason = channelRollbackReason(notesUpdate);
      String summary = channelNotesSummary(notesUpdate);
      if (!summary.isBlank()) {
        notes = summary;
      } else if (notesUpdate.releaseNotes() != null && !notesUpdate.releaseNotes().isEmpty()) {
        notes = String.join("\n", notesUpdate.releaseNotes());
      }
    }
    String downloadPath = "/api/enterprise/updates/packages/" + pkg.getId() + "/download";
    StringBuilder yaml = new StringBuilder();
    yaml.append("version: ").append(yamlString(pkg.getVersion())).append('\n');
    yaml.append("files:\n");
    yaml.append("  - url: ").append(yamlString(downloadPath)).append('\n');
    yaml.append("    sha512: ").append(yamlString(pkg.getSha512())).append('\n');
    yaml.append("    size: ").append(pkg.getSize()).append('\n');
    yaml.append("path: ").append(yamlString(downloadPath)).append('\n');
    yaml.append("sha512: ").append(yamlString(pkg.getSha512())).append('\n');
    yaml.append("releaseDate: ").append(yamlString(pkg.getUploadedAt().toString())).append('\n');
    if (!notes.isBlank()) {
      yaml.append("releaseNotes: ").append(yamlString(notes)).append('\n');
    }
    if (notesUpdate != null && notesUpdate.allowDowngrade()) {
      if (!rollbackReason.isBlank()) {
        yaml.append("dshRollbackReason: ").append(yamlString(rollbackReason)).append('\n');
      }
      yaml.append("dshAllowDowngrade: true\n");
    }
    String body = yaml.toString();
    String signature = distributionSigner.signBase64(body.getBytes(java.nio.charset.StandardCharsets.UTF_8));
    return body + "dshSignature: " + yamlString(signature) + '\n';
  }

  private java.util.Optional<DesktopUpdatePackage> configuredDesktopPackage(
      String channel, String target) {
    UpdateChannel selected = null;
    for (UpdateChannel update : config().updates()) {
      if (!update.channel().equalsIgnoreCase(channel)
          || update.version() == null
          || update.version().isBlank()) {
        continue;
      }
      if (target.equalsIgnoreCase(update.target())) {
        selected = update;
        break;
      }
      if (selected == null && (update.target() == null || update.target().isBlank())) {
        selected = update;
      }
    }
    if (selected == null) {
      return java.util.Optional.empty();
    }
    return desktopPackages.findByChannelIgnoreCaseAndVersionAndTarget(
        selected.channel(), selected.version().trim(), target);
  }

  private static boolean releaseMatchesTarget(UpdateRelease release, String target) {
    if (target == null || target.isBlank()) return true;
    String releaseTarget = release.getTarget() == null ? "" : release.getTarget().trim();
    return releaseTarget.isEmpty() || releaseTarget.equalsIgnoreCase(target);
  }

  private void removeStoredInstaller(DesktopUpdatePackage pkg) {
    if (pkg.getObjectKey() == null || storage == null) {
      return;
    }
    try {
      storage.delete(pkg.getObjectKey());
    } catch (PluginArtifactStorageException failure) {
      LOG.warn("desktop update package: removing {} from MinIO failed", pkg.getObjectKey(), failure);
    }
  }

  private DesktopUpdatePackageRow desktopPackageRow(DesktopUpdatePackage pkg) {
    return new DesktopUpdatePackageRow(
        pkg.getId(),
        pkg.getChannel(),
        pkg.getVersion(),
        pkg.getTarget(),
        supportedSystemsFor(pkg.getChannel(), pkg.getVersion(), pkg.getTarget()),
        pkg.getFilename(),
        pkg.getSize(),
        pkg.getSha512(),
        pkg.getUploadedBy(),
        pkg.getUploadedAt(),
        "/api/enterprise/updates/packages/" + pkg.getId() + "/download");
  }

  private static List<String> splitLines(String value) {
    if (value == null || value.isBlank()) return List.of();
    return List.of(value.split("\n")).stream()
        .map(String::trim)
        .filter(line -> !line.isBlank())
        .distinct()
        .toList();
  }

  private List<String> supportedSystemsFor(String channel, String version, String target) {
    String normalizedChannel = channel == null ? "" : channel.trim();
    String normalizedVersion = version == null ? "" : version.trim();
    String normalizedTarget = target == null ? "" : target.trim();
    List<String> legacySystems = List.of();
    for (UpdateChannel row : config().updates()) {
      if (!row.channel().equalsIgnoreCase(normalizedChannel)
          || !row.version().equalsIgnoreCase(normalizedVersion)) {
        continue;
      }
      if (normalizedTarget.equalsIgnoreCase(row.target())) {
        return row.supportedSystems();
      }
      if ((row.target() == null || row.target().isBlank()) && legacySystems.isEmpty()) {
        legacySystems = row.supportedSystems();
      }
    }
    if (!legacySystems.isEmpty()) return legacySystems;
    for (UpdateRelease release : releases.findAllByOrderByCreatedAtDesc()) {
      if (!release.getChannel().equalsIgnoreCase(normalizedChannel)
          || !release.getVersion().equalsIgnoreCase(normalizedVersion)) {
        continue;
      }
      String releaseTarget = release.getTarget() == null ? "" : release.getTarget().trim();
      if (releaseTarget.equalsIgnoreCase(normalizedTarget) || releaseTarget.isBlank()) {
        List<String> systems = splitLines(release.getSupportedSystems());
        if (!systems.isEmpty()) return systems;
      }
    }
    return List.of();
  }

  private static String safeInstallerFilename(String filename, String target) {
    String value = filename == null ? "" : filename.replace('\\', '/');
    int slash = value.lastIndexOf('/');
    if (slash >= 0) {
      value = value.substring(slash + 1);
    }
    value = value.trim();
    if (value.isEmpty()) {
      return "dsh-" + target + ".bin";
    }
    return value.length() > 255 ? value.substring(value.length() - 255) : value;
  }

  private static String channelFromFeedFilename(String filename) {
    String name = filename == null ? "" : filename.trim();
    if (name.endsWith(".yml")) {
      name = name.substring(0, name.length() - 4);
    } else if (name.endsWith(".yaml")) {
      name = name.substring(0, name.length() - 5);
    }
    name = name.replaceFirst("-(?:mac|linux)(?:-[a-z0-9_]+)?$", "");
    if (name.isBlank() || name.equalsIgnoreCase("latest")) {
      return "stable";
    }
    return name;
  }

  private static String sha512Base64(byte[] content) {
    try {
      return Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-512").digest(content));
    } catch (NoSuchAlgorithmException failure) {
      throw new IllegalStateException("SHA-512 is provided by every Java platform", failure);
    }
  }

  private static String yamlString(String value) {
    String text = value == null ? "" : value;
    StringBuilder escaped = new StringBuilder("\"");
    for (int index = 0; index < text.length(); index++) {
      char ch = text.charAt(index);
      switch (ch) {
        case '\\' -> escaped.append("\\\\");
        case '"' -> escaped.append("\\\"");
        case '\n' -> escaped.append("\\n");
        case '\r' -> escaped.append("\\r");
        case '\t' -> escaped.append("\\t");
        default -> {
          if (ch >= 0x20) {
            escaped.append(ch);
          }
        }
      }
    }
    return escaped.append('"').toString();
  }

  private UpdateChannel publishable(UpdateChannel request) {
    String version = request.version() == null ? "" : request.version().trim();
    if (version.isEmpty()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_UPDATE_VERSION", "版本号不能为空");
    }
    String target = request.target() == null ? "" : request.target().trim().toLowerCase(Locale.ROOT);
    if (!target.isEmpty() && !DESKTOP_UPDATE_TARGETS.contains(target)) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_UPDATE_TARGET", "不支持的发布平台");
    }
    return new UpdateChannel(
        blankTo(request.channel(), "stable"),
        version,
        Math.max(0, Math.min(100, request.rolloutPercent())),
        request.mandatory(),
        request.paused(),
        request.publishedAt() == null ? LocalDate.now(zone) : request.publishedAt(),
        request.deadline(),
        request.notes() == null ? "" : request.notes(),
        request.releaseNotes() == null ? List.of() : request.releaseNotes(),
        target,
        request.supportedSystems() == null ? List.of() : request.supportedSystems(),
        request.allowDowngrade(),
        request.allowDowngrade() ? request.rollbackReason() : "");
  }

  private static UpdateReleaseRow releaseRow(UpdateRelease release) {
    List<String> notes = splitLines(release.getReleaseNotes());
    return new UpdateReleaseRow(
        release.getId(),
        release.getChannel(),
        release.getVersion(),
        release.getTarget() == null ? "" : release.getTarget(),
        splitLines(release.getSupportedSystems()),
        release.getRolloutPercent(),
        release.isMandatory(),
        release.isPaused(),
        release.getPublishedAt(),
        release.getDeadline(),
        releaseNotesSummary(release),
        notes,
        releaseRollbackReason(release),
        release.getCreatedBy(),
        release.getCreatedAt());
  }

  /**
   * Builds the overview tiles.
   *
   * @return overview data
   */
  @Transactional(readOnly = true)
  public OverviewResponse overview() {
    DataScope scope = dataScope();
    List<User> allUsers =
        users.findAllByOrderByUsernameAsc().stream().filter(user -> visible(scope, user)).toList();
    long active = allUsers.stream().filter(user -> user.getStatus() == UserStatus.ACTIVE).count();
    long disabled = allUsers.size() - active;
    long clients = allUsers.stream().filter(user -> user.getDshInstance() != null).count();
    Instant startOfDay = LocalDate.now(zone).atStartOfDay(zone).toInstant();
    long auditToday = auditLog.countByCreatedAtAfter(startOfDay);
    long pendingReviews = plugins.findByStatusOrderByCreatedAtDesc(PluginStatus.REVIEW).size();
    Set<UUID> visibleUsers =
        allUsers.stream().map(User::getId).collect(Collectors.toSet());
    List<UsageDaily> monthRows =
        currentMonthUsage().stream()
            .filter(row -> visibleUsers.contains(row.getUserId()))
            .toList();
    UsageSummary month = summarize(monthRows);
    List<AuditEntryResponse> recent =
        auditLog.findAllByOrderByCreatedAtDesc(PageRequest.of(0, 5)).stream()
            .map(EnterpriseService::auditResponse)
            .toList();
    return new OverviewResponse(
        allUsers.size(),
        active,
        disabled,
        clients,
        auditToday,
        pendingReviews,
        month,
        indexUrl(),
        recent);
  }

  /**
   * Builds the usage dashboard.
   *
   * @param windowDays number of days to include, clamped to 1-365
   * @return usage data
   */
  @Transactional(readOnly = true)
  public UsageResponse usage(int windowDays) {
    int days = Math.min(Math.max(windowDays, 1), 365);
    LocalDate from = LocalDate.now(zone).minusDays(days - 1L);
    DataScope scope = dataScope();
    List<User> allUsers = users.findAllByOrderByUsernameAsc();
    Map<UUID, User> userById =
        allUsers.stream()
            .collect(Collectors.toMap(User::getId, Function.identity(), (left, right) -> left));
    Set<UUID> visibleUsers =
        allUsers.stream()
            .filter(user -> visible(scope, user))
            .map(User::getId)
            .collect(Collectors.toSet());
    List<UsageDaily> rows =
        usage.findByUsageDateGreaterThanEqualOrderByUsageDateDesc(from).stream()
            .filter(row -> visibleUsers.contains(row.getUserId()))
            .toList();
    return new UsageResponse(
        summarize(rows),
        summarizeModels(rows),
        summarizeDepartments(rows, userById),
        summarizeDays(rows, from),
        days);
  }

  /**
   * Builds the role dashboard.
   *
   * @return roles and their permissions
   */
  @Transactional(readOnly = true)
  public RolesResponse roles() {
    List<User> allUsers = users.findAllByOrderByUsernameAsc();
    Map<String, Long> counts = new TreeMap<>();
    for (User user : allUsers) {
      for (String role : user.getRoles()) {
        counts.merge(role, 1L, Long::sum);
      }
    }
    List<RoleSummary> result = new ArrayList<>();
    counts.forEach(
        (role, count) ->
            result.add(
                new RoleSummary(
                    role, count, ROLE_PERMISSIONS.getOrDefault(role, List.of()))));
    return new RolesResponse(result);
  }

  /**
   * Builds the organization directory.
   *
   * @return departments and teams
   */
  @Transactional(readOnly = true)
  public OrgResponse org() {
    DataScope scope = dataScope();
    List<User> allUsers =
        users.findAllByOrderByUsernameAsc().stream().filter(user -> visible(scope, user)).toList();
    Map<String, Map<String, long[]>> grouped = new TreeMap<>();
    long unassigned = 0;
    for (User user : allUsers) {
      String department = blankTo(user.getDepartment(), UNASSIGNED);
      if (UNASSIGNED.equals(department)) {
        unassigned++;
      }
      String team = blankTo(user.getTeam(), UNASSIGNED);
      long[] counts =
          grouped
              .computeIfAbsent(department, key -> new TreeMap<>())
              .computeIfAbsent(team, key -> new long[3]);
      counts[0]++;
      if (user.getStatus() == UserStatus.ACTIVE) {
        counts[1]++;
      }
      if (user.isClientAuthorized()) {
        counts[2]++;
      }
    }
    orgDepartments
        .findAllByOrderByNameAsc()
        .forEach(department -> grouped.computeIfAbsent(department.getName(), key -> new TreeMap<>()));
    orgQuotas
        .findAllByOrderByDepartmentAsc()
        .forEach(quota -> grouped.computeIfAbsent(quota.getDepartment(), key -> new TreeMap<>()));
    orgTeams
        .findAllByOrderByDepartmentAscNameAsc()
        .forEach(
            team ->
                grouped
                    .computeIfAbsent(team.getDepartment(), key -> new TreeMap<>())
                    .putIfAbsent(team.getName(), new long[3]));
    List<OrgUnit> units = new ArrayList<>();
    grouped.forEach(
        (department, teams) -> {
          long members = teams.values().stream().mapToLong(counts -> counts[0]).sum();
          long active = teams.values().stream().mapToLong(counts -> counts[1]).sum();
          long authorized = teams.values().stream().mapToLong(counts -> counts[2]).sum();
          List<TeamSummary> teamSummaries =
              teams.entrySet().stream()
                  .map(
                      entry ->
                          new TeamSummary(
                              entry.getKey(),
                              entry.getValue()[0],
                              entry.getValue()[1],
                              entry.getValue()[2]))
                  .toList();
          units.add(new OrgUnit(department, members, active, authorized, teamSummaries));
        });
    return new OrgResponse(units, allUsers.size(), unassigned);
  }

  /**
   * Lists one page of organization members with their assignments and unfiltered directory totals.
   *
   * @param query text matched against member, instance, and organization fields
   * @param status optional account status filter
   * @param authorization optional client-authorization filter
   * @param department optional department filter
   * @param team optional team filter
   * @param page zero-based page index
   * @param size page size, capped at 200
   * @return one page of members ordered by username
   */
  @Transactional(readOnly = true)
  public OrgMembersResponse orgMembers(
      String query,
      String status,
      String authorization,
      String department,
      String team,
      int page,
      int size) {
    int safePage = Math.max(0, page);
    int safeSize = Math.min(Math.max(1, size), 200);
    DataScope scope = dataScope();
    List<User> visibleUsers =
        users.findAllByOrderByUsernameAsc().stream()
            .filter(user -> visible(scope, user))
            .toList();
    long active =
        visibleUsers.stream().filter(user -> user.getStatus() == UserStatus.ACTIVE).count();
    long authorized =
        visibleUsers.stream().filter(User::isClientAuthorized).count();
    OrgMembersSummary summary =
        new OrgMembersSummary(
            visibleUsers.size(),
            active,
            visibleUsers.size() - active,
            authorized,
            visibleUsers.size() - authorized);
    String needle = query == null ? "" : query.trim().toLowerCase(Locale.ROOT);
    String statusFilter = status == null ? "" : status.trim().toUpperCase(Locale.ROOT);
    String authFilter = authorization == null ? "" : authorization.trim().toUpperCase(Locale.ROOT);
    String departmentFilter = department == null ? "" : department.trim();
    String teamFilter = team == null ? "" : team.trim();
    List<User> matching =
        visibleUsers.stream()
            .filter(
                user ->
                    statusFilter.isEmpty()
                        || ("ALL".equals(statusFilter) ? true : statusFilter.equals(user.getStatus().name())))
            .filter(
                user -> {
                  if (authFilter.isEmpty() || "ALL".equals(authFilter)) {
                    return true;
                  }
                  if ("AUTHORIZED".equals(authFilter)) {
                    return user.isClientAuthorized();
                  }
                  if ("UNAUTHORIZED".equals(authFilter)) {
                    return !user.isClientAuthorized();
                  }
                  return true;
                })
            .filter(
                user ->
                    departmentFilter.isEmpty()
                        || departmentFilter.equals(blankTo(user.getDepartment(), UNASSIGNED)))
            .filter(
                user ->
                    teamFilter.isEmpty()
                        || teamFilter.equals(blankTo(user.getTeam(), UNASSIGNED)))
            .filter(
                user ->
                    needle.isEmpty()
                        || contains(user.getDisplayName(), needle)
                        || contains(user.getUsername(), needle)
                        || contains(user.getDshInstance(), needle)
                        || contains(blankTo(user.getDepartment(), UNASSIGNED), needle)
                        || contains(blankTo(user.getTeam(), UNASSIGNED), needle))
            .toList();
    long total = matching.size();
    int from = (int) Math.min((long) safePage * safeSize, total);
    int to = Math.min(from + safeSize, matching.size());
    List<User> pageUsers = from >= matching.size() ? List.of() : matching.subList(from, to);
    List<String> usernames = pageUsers.stream().map(User::getUsername).toList();
    Map<String, Instant> lastLogins =
        usernames.isEmpty()
            ? Map.of()
            : auditLog.findLatestByActionAndActors(AuditAction.LOGIN_SUCCESS.name(), usernames)
                .stream()
                .collect(
                    Collectors.toMap(
                        AuditLogRepository.LastAction::getActor,
                        AuditLogRepository.LastAction::getLastAt));
    List<EnterpriseDtos.OrgMember> items =
        pageUsers.stream()
            .map(
                user ->
                    new EnterpriseDtos.OrgMember(
                        user.getId(),
                        user.getUsername(),
                        user.getDisplayName(),
                        user.getDepartment(),
                        user.getTeam(),
                        user.getStatus().name(),
                        new ArrayList<>(new TreeSet<>(user.getRoles())),
                        user.getDshInstance(),
                        user.getHostUrl(),
                        lastLogins.get(user.getUsername()),
                        user.isClientAuthorized()))
            .toList();
    return new OrgMembersResponse(items, total, safePage, safeSize, summary);
  }

  /**
   * Searches accounts, clients, and private-market plugins visible to the signed-in administrator.
   *
   * @param query text matched against names, addresses, devices, and tags
   * @return matching hits grouped by resource
   */
  @Transactional(readOnly = true)
  public SearchResponse search(String query) {
    String needle = query == null ? "" : query.trim().toLowerCase(Locale.ROOT);
    if (needle.isEmpty()) {
      return new SearchResponse(List.of(), List.of(), List.of());
    }
    DataScope scope = dataScope();
    List<User> visibleUsers =
        users.findAllByOrderByUsernameAsc().stream()
            .filter(user -> visible(scope, user))
            .toList();
    Map<UUID, User> visibleById =
        visibleUsers.stream()
            .collect(Collectors.toMap(User::getId, Function.identity(), (left, right) -> left));
    List<SearchHit> userHits =
        visibleUsers.stream()
            .filter(
                user ->
                    contains(user.getUsername(), needle)
                        || contains(user.getDisplayName(), needle)
                        || contains(user.getEmail(), needle))
            .limit(6)
            .map(
                user ->
                    new SearchHit(
                        user.getId().toString(),
                        user.getDisplayName(),
                        user.getUsername(),
                        "/users?q=" + encodeQuery(user.getUsername())))
            .toList();
    List<SearchHit> clientHits =
        devices.findAllByOrderByLastSeenAtDesc().stream()
            .map(device -> Map.entry(device, visibleById.get(device.getUserId())))
            .filter(entry -> entry.getValue() != null)
            .filter(
                entry -> {
                  User user = entry.getValue();
                  return contains(user.getDisplayName(), needle)
                      || contains(user.getUsername(), needle)
                      || contains(entry.getKey().getDeviceName(), needle)
                      || contains(user.getDshInstance(), needle);
                })
            .limit(6)
            .map(
                entry -> {
                  User user = entry.getValue();
                  String deviceId = entry.getKey().getDeviceId();
                  String deviceName = entry.getKey().getDeviceName();
                  return new SearchHit(
                      deviceId == null ? user.getId().toString() : deviceId,
                      deviceName == null ? user.getDisplayName() : deviceName,
                      user.getUsername() + " · " + user.getDshInstance(),
                      "/clients?q=" + encodeQuery(user.getUsername()));
                })
            .toList();
    List<SearchHit> pluginHits =
        plugins().stream()
            .filter(
                entry ->
                    contains(entry.name(), needle)
                        || contains(entry.title(), needle)
                        || contains(entry.tags(), needle))
            .limit(6)
            .map(
                entry ->
                    new SearchHit(
                        entry.id().toString(),
                        entry.title() == null || entry.title().isBlank() ? entry.name() : entry.title(),
                        entry.name() + " · v" + entry.version(),
                        "/plugins?q=" + encodeQuery(entry.title() == null ? entry.name() : entry.title())))
            .toList();
    return new SearchResponse(userHits, clientHits, pluginHits);
  }

  /**
   * Lists one month of per-account usage rows behind the quota dashboard.
   *
   * @param month `YYYY-MM`, defaulting to the current month when absent
   * @return ledger rows newest first with the month's totals
   */
  @Transactional(readOnly = true)
  public QuotaLedgerResponse quotaLedger(String month) {
    YearMonth target;
    try {
      target = month == null || month.isBlank() ? YearMonth.now(zone) : YearMonth.parse(month);
    } catch (java.time.format.DateTimeParseException invalid) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_MONTH", "月份格式应为 YYYY-MM");
    }
    LocalDate from = target.atDay(1);
    LocalDate to = target.atEndOfMonth();
    DataScope scope = dataScope();
    Map<UUID, User> visibleUsers =
        users.findAllByOrderByUsernameAsc().stream()
            .filter(user -> visible(scope, user))
            .collect(Collectors.toMap(User::getId, Function.identity(), (left, right) -> left));
    Map<LedgerKey, MutableTotals> grouped = new LinkedHashMap<>();
    for (UsageDaily row : usage.findByUsageDateBetweenOrderByUsageDateDesc(from, to)) {
      if (!visibleUsers.containsKey(row.getUserId())) {
        continue;
      }
      grouped
          .computeIfAbsent(
              new LedgerKey(row.getUsageDate(), row.getUserId(), row.getModel()),
              key -> new MutableTotals())
          .add(row);
    }
    List<QuotaLedgerRow> rows =
        grouped.entrySet().stream()
            .map(
                entry -> {
                  LedgerKey key = entry.getKey();
                  MutableTotals total = entry.getValue();
                  User user = visibleUsers.get(key.userId());
                  return new QuotaLedgerRow(
                      key.date(),
                      user.getId(),
                      user.getUsername(),
                      user.getDisplayName(),
                      key.model(),
                      total.input,
                      total.output,
                      total.input + total.output,
                      Math.toIntExact(total.requests),
                      scaleCost(total.cost));
                })
            .sorted(
                Comparator.comparing(QuotaLedgerRow::date)
                    .reversed()
                    .thenComparing(QuotaLedgerRow::username)
                    .thenComparing(QuotaLedgerRow::model))
            .toList();
    long totalTokens = rows.stream().mapToLong(QuotaLedgerRow::tokens).sum();
    BigDecimal totalCost =
        rows.stream()
            .map(QuotaLedgerRow::cost)
            .filter(value -> value != null)
            .reduce(BigDecimal.ZERO, BigDecimal::add)
            .setScale(4, RoundingMode.HALF_UP);
    return new QuotaLedgerResponse(target.toString(), rows, totalTokens, totalCost);
  }

  /**
   * Builds a UTF-8 CSV of one month's quota ledger rows.
   *
   * @param month `YYYY-MM`, defaulting to the current month when blank
   * @return CSV text with a spreadsheet byte-order mark
   */
  @Transactional(readOnly = true)
  public String quotaLedgerCsv(String month) {
    QuotaLedgerResponse ledger = quotaLedger(month);
    Map<UUID, String> departments =
        users.findAllByOrderByUsernameAsc().stream()
            .collect(
                Collectors.toMap(
                    User::getId,
                    user -> blankTo(user.getDepartment(), UNASSIGNED),
                    (left, right) -> left));
    StringBuilder csv = new StringBuilder("\uFEFF");
    csv.append("date,userId,username,displayName,department,model,inputTokens,outputTokens,tokens,requests,cost\n");
    for (QuotaLedgerRow row : ledger.rows()) {
      csv.append(row.date())
          .append(',')
          .append(row.userId())
          .append(',')
          .append(csvLedgerField(row.username()))
          .append(',')
          .append(csvLedgerField(row.displayName()))
          .append(',')
          .append(csvLedgerField(departments.getOrDefault(row.userId(), UNASSIGNED)))
          .append(',')
          .append(csvLedgerField(row.model()))
          .append(',')
          .append(row.inputTokens())
          .append(',')
          .append(row.outputTokens())
          .append(',')
          .append(row.tokens())
          .append(',')
          .append(row.requests())
          .append(',')
          .append(row.cost())
          .append('\n');
    }
    return csv.toString();
  }

  private static String csvLedgerField(String value) {
    if (value != null && !value.isEmpty() && "=+-@".indexOf(value.charAt(0)) >= 0) {
      return csvField("'" + value);
    }
    return csvField(value);
  }

  private static boolean contains(String value, String needle) {
    return value != null && value.toLowerCase(Locale.ROOT).contains(needle);
  }

  private static String encodeQuery(String value) {
    return URLEncoder.encode(value == null ? "" : value, StandardCharsets.UTF_8);
  }

  /**
   * Returns deployment-owned identity endpoints for read-only display in the console.
   *
   * @return issuer, registered callbacks, and allowed console origins
   */
  public IdentitySettings identitySettings() {
    return new IdentitySettings(
        properties.issuer(),
        List.copyOf(properties.dshRedirectUris()),
        List.copyOf(properties.adminClientRedirectUris()),
        List.copyOf(properties.adminConsoleOrigins()));
  }

  /**
   * Lists one page of managed clients, grouped by account or as individual installations.
   *
   * @param query text matched against member, device, instance, and organization fields
   * @param department optional department filter
   * @param status optional online or compliance status filter
   * @param version optional client version filter
   * @param groupBy {@code user} for account groups or {@code installation} for flat rows
   * @param page zero-based page index
   * @param size page size, capped at 200
   * @return one page of client groups with unfiltered summary, facets, and rollout policy
   */
  @Transactional(readOnly = true)
  public ClientsResponse clients(
      String query,
      String department,
      String status,
      String version,
      String groupBy,
      int page,
      int size) {
    int safePage = Math.max(0, page);
    int safeSize = Math.min(Math.max(1, size), 200);
    EnterpriseConfig policy = config();
    List<ClientRow> allRows = buildClientRows(policy);
    ClientSummary summary = summarizeClients(allRows);
    ClientFacets facets = clientFacets(allRows);
    String needle = query == null ? "" : query.trim().toLowerCase(Locale.ROOT);
    String departmentFilter = department == null ? "" : department.trim();
    String statusFilter = status == null ? "" : status.trim().toUpperCase(Locale.ROOT);
    String versionFilter = version == null ? "" : version.trim();
    List<ClientRow> filtered =
        allRows.stream()
            .filter(
                row ->
                    matchesClientFilters(
                        row, needle, departmentFilter, statusFilter, versionFilter))
            .toList();
    List<ClientGroup> groups;
    if ("installation".equalsIgnoreCase(groupBy)) {
      groups =
          filtered.stream()
              .map(
                  row ->
                      new ClientGroup(
                          row.deviceId() == null ? row.userId().toString() : row.deviceId(),
                          row,
                          List.of(row),
                          1))
              .toList();
    } else {
      Map<String, List<ClientRow>> byKey = new LinkedHashMap<>();
      for (ClientRow row : filtered) {
        byKey.computeIfAbsent(clientDeviceKey(row), key -> new ArrayList<>()).add(row);
      }
      groups = new ArrayList<>();
      for (Map.Entry<String, List<ClientRow>> entry : byKey.entrySet()) {
        List<ClientRow> rows = new ArrayList<>(entry.getValue());
        rows.sort(
            Comparator.comparing(
                ClientRow::lastSeenAt, Comparator.nullsLast(Comparator.reverseOrder())));
        groups.add(new ClientGroup(entry.getKey(), rows.get(0), List.copyOf(rows), rows.size()));
      }
    }
    long total = groups.size();
    int from = (int) Math.min((long) safePage * safeSize, total);
    int to = Math.min(from + safeSize, groups.size());
    List<ClientGroup> items = from >= groups.size() ? List.of() : groups.subList(from, to);
    return new ClientsResponse(
        items, total, safePage, safeSize, summary, facets, policy.clientPolicy());
  }

  /**
   * Returns deployment-wide client counts for overview and update dashboards.
   *
   * @return client summary across every account visible to the signed-in administrator
   */
  @Transactional(readOnly = true)
  public ClientSummary clientSummary() {
    return summarizeClients(buildClientRows(config()));
  }

  /**
   * Lists every installation recorded for one account within the administrator's data scope.
   *
   * @param userId account UUID
   * @return installations newest heartbeat first
   */
  @Transactional(readOnly = true)
  public List<ClientRow> clientHistory(UUID userId) {
    User user = requireUser(userId);
    if (!visible(dataScope(), user)) {
      throw new ApiException(HttpStatus.FORBIDDEN, "OUT_OF_DATA_SCOPE", "该成员不在当前账号的数据范围内");
    }
    EnterpriseConfig policy = config();
    String currentPolicy = policyVersion(policy);
    Instant now = Instant.now();
    PolicyGroup group = policyGroupFor(policy, user.getDepartment());
    ClientPolicy effectivePolicy = effectivePolicy(policy.clientPolicy(), group);
    String policyGroupName = group == null ? "默认" : group.name();
    List<ClientRow> rows = new ArrayList<>();
    for (ClientDevice device : devices.findByUserIdOrderByLastSeenAtDesc(userId)) {
      rows.add(
          clientRow(
              user,
              device,
              effectivePolicy,
              updateChannel(
                  policy,
                  effectivePolicy,
                  targetForDevice(device.getPlatform(), device.getArch())),
              policyGroupName,
              currentPolicy,
              now));
    }
    if (rows.isEmpty() && user.getDshInstance() != null) {
      rows.add(placeholderClientRow(user, policyGroupName));
    }
    return rows;
  }

  private List<ClientRow> buildClientRows(EnterpriseConfig policy) {
    String currentPolicy = policyVersion(policy);
    Instant now = Instant.now();
    DataScope scope = dataScope();
    Map<UUID, User> userById = new LinkedHashMap<>();
    for (User user : users.findAllByOrderByUsernameAsc()) {
      if (visible(scope, user)) {
        userById.put(user.getId(), user);
      }
    }
    List<ClientRow> rows = new ArrayList<>();
    Set<UUID> withDevice = new HashSet<>();
    for (ClientDevice device : devices.findAllByOrderByLastSeenAtDesc()) {
      User user = userById.get(device.getUserId());
      if (user == null) {
        continue;
      }
      withDevice.add(user.getId());
      PolicyGroup group = policyGroupFor(policy, user.getDepartment());
      ClientPolicy effectivePolicy = effectivePolicy(policy.clientPolicy(), group);
      rows.add(
          clientRow(
              user,
              device,
              effectivePolicy,
              updateChannel(
                  policy,
                  effectivePolicy,
                  targetForDevice(device.getPlatform(), device.getArch())),
              group == null ? "默认" : group.name(),
              currentPolicy,
              now));
    }
    for (User user : userById.values()) {
      if (user.getDshInstance() == null || withDevice.contains(user.getId())) {
        continue;
      }
      PolicyGroup group = policyGroupFor(policy, user.getDepartment());
      rows.add(placeholderClientRow(user, group == null ? "默认" : group.name()));
    }
    return rows;
  }

  private static ClientRow placeholderClientRow(User user, String policyGroup) {
    return new ClientRow(
        user.getId(),
        user.getUsername(),
        user.getDisplayName(),
        user.getDshInstance(),
        user.getHostUrl(),
        user.getDepartment(),
        user.getTeam(),
        user.getStatus().name(),
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        policyGroup,
        false,
        false,
        false,
        List.of(),
        null,
        false);
  }

  private static boolean matchesClientFilters(
      ClientRow row, String needle, String department, String status, String version) {
    if (!department.isEmpty() && !department.equals(row.department())) {
      return false;
    }
    if (!version.isEmpty() && !version.equals(row.version())) {
      return false;
    }
    if ("ONLINE".equals(status) && !row.online()) {
      return false;
    }
    if ("OFFLINE".equals(status) && row.online()) {
      return false;
    }
    if ("NONCOMPLIANT".equals(status) && row.compliant()) {
      return false;
    }
    if (needle.isEmpty()) {
      return true;
    }
    return contains(row.displayName(), needle)
        || contains(row.username(), needle)
        || contains(row.deviceName(), needle)
        || contains(row.deviceId(), needle)
        || contains(row.dshInstance(), needle)
        || contains(row.department(), needle)
        || contains(row.team(), needle);
  }

  private static ClientFacets clientFacets(List<ClientRow> rows) {
    Set<String> departments = new TreeSet<>();
    Set<String> versions = new TreeSet<>();
    for (ClientRow row : rows) {
      if (row.department() != null && !row.department().isBlank()) {
        departments.add(row.department());
      }
      if (row.version() != null && !row.version().isBlank()) {
        versions.add(row.version());
      }
    }
    return new ClientFacets(List.copyOf(departments), List.copyOf(versions));
  }

  private static ClientSummary summarizeClients(List<ClientRow> rows) {
    long offlineInstallations = rows.stream().filter(row -> !row.online()).count();
    List<ClientRow> latest = latestClientRows(rows);
    long onlineDevices = latest.stream().filter(ClientRow::online).count();
    long pendingUpdateDevices =
        latest.stream().filter(row -> "PENDING".equals(row.updateStatus())).count();
    long nonCompliantDevices = latest.stream().filter(row -> !row.compliant()).count();
    Map<String, long[]> byVersion = new LinkedHashMap<>();
    Map<String, Map<String, Long>> byTarget = new LinkedHashMap<>();
    for (ClientRow row : latest) {
      long[] versionCounts = byVersion.computeIfAbsent(row.version(), key -> new long[2]);
      versionCounts[0]++;
      if (row.online()) {
        versionCounts[1]++;
      }
      String target = targetForDevice(row.platform(), row.arch());
      byTarget
          .computeIfAbsent(target, key -> new LinkedHashMap<>())
          .merge(row.version(), 1L, Long::sum);
    }
    List<ClientVersionSummary> versions =
        byVersion.entrySet().stream()
            .map(
                entry ->
                    new ClientVersionSummary(
                        entry.getKey(), entry.getValue()[0], entry.getValue()[1]))
            .sorted(
                Comparator.comparingLong(ClientVersionSummary::total)
                    .reversed()
                    .thenComparing(
                        ClientVersionSummary::version,
                        Comparator.nullsLast(Comparator.naturalOrder())))
            .toList();
    List<ClientTargetSummary> targets = new ArrayList<>();
    for (Map.Entry<String, Map<String, Long>> targetEntry : byTarget.entrySet()) {
      targetEntry.getValue().entrySet().stream()
          .sorted(
              Map.Entry.<String, Long>comparingByKey(
                  Comparator.nullsLast(Comparator.naturalOrder())))
          .forEach(
              versionEntry ->
                  targets.add(
                      new ClientTargetSummary(
                          targetEntry.getKey(), versionEntry.getKey(), versionEntry.getValue())));
    }
    return new ClientSummary(
        rows.size(),
        offlineInstallations,
        latest.size(),
        onlineDevices,
        latest.size() - onlineDevices,
        pendingUpdateDevices,
        nonCompliantDevices,
        versions,
        List.copyOf(targets));
  }

  /**
   * Removes one offline installation record within the administrator's data scope.
   *
   * @param actor administrator performing the removal
   * @param userId account owning the installation
   * @param deviceId installation identifier
   */
  @Transactional
  public void deleteClientDevice(String actor, UUID userId, String deviceId) {
    User user = requireUser(userId);
    if (!visible(dataScope(), user)) {
      throw new ApiException(HttpStatus.FORBIDDEN, "DEVICE_SCOPE_DENIED", "无权删除该成员的客户端记录");
    }
    ClientDevice device =
        devices.findByUserIdAndDeviceId(userId, deviceId)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "DEVICE_NOT_FOUND", "客户端安装记录不存在"));
    if (!device.getLastSeenAt().isBefore(Instant.now().minus(ONLINE_WINDOW))) {
      throw new ApiException(HttpStatus.CONFLICT, "DEVICE_ONLINE", "在线客户端不能删除，请等待其离线后再清理");
    }
    devices.delete(device);
    pluginInstalls.deleteAll(pluginInstalls.findByUserIdAndDeviceId(userId, deviceId));
    pluginCalls.deleteByUserIdAndDeviceId(userId, deviceId);
    audit.record(
        actor,
        AuditAction.CLIENT_DEVICE_DELETED,
        "CLIENT_DEVICE",
        userId + ":" + deviceId,
        AuditOutcome.SUCCESS,
        "lastSeenAt=" + device.getLastSeenAt());
  }

  /**
   * Removes installation records that have stayed offline beyond the retention window.
   *
   * @param actor administrator performing the cleanup
   * @param days offline retention days, clamped to 1-365
   * @return number of removed records
   */
  @Transactional
  public DeviceCleanupResponse cleanupClientDevices(String actor, int days) {
    int retentionDays = Math.min(Math.max(days, 1), 365);
    Instant cutoff = Instant.now().minus(retentionDays, ChronoUnit.DAYS);
    DataScope scope = dataScope();
    Map<UUID, User> usersById =
        users.findAllByOrderByUsernameAsc().stream()
            .collect(Collectors.toMap(User::getId, Function.identity(), (left, right) -> left));
    List<ClientDevice> stale =
        devices.findByLastSeenAtBefore(cutoff).stream()
            .filter(device -> {
              User user = usersById.get(device.getUserId());
              return user != null && visible(scope, user);
            })
            .toList();
    devices.deleteAll(stale);
    for (ClientDevice device : stale) {
      pluginInstalls.deleteAll(pluginInstalls.findByUserIdAndDeviceId(device.getUserId(), device.getDeviceId()));
      pluginCalls.deleteByUserIdAndDeviceId(device.getUserId(), device.getDeviceId());
    }
    if (!stale.isEmpty()) {
      audit.record(
          actor,
          AuditAction.CLIENT_DEVICE_DELETED,
          "CLIENT_DEVICE",
          null,
          AuditOutcome.SUCCESS,
          "offlineDays=" + retentionDays + ", deleted=" + stale.size());
    }
    return new DeviceCleanupResponse(stale.size());
  }

  /**
   * Records one client heartbeat and reports whether the client acknowledged the current policy.
   *
   * @param userId reporting account UUID from the token subject
   * @param request device identity and acknowledged policy version
   * @return the current policy version and whether the client is up to date
   */
  @Transactional
  public HeartbeatResponse heartbeat(UUID userId, HeartbeatRequest request) {
    requireUser(userId);
    Instant now = Instant.now();
    String deviceId = request.deviceId().trim();
    ClientDevice device =
        devices
            .findByUserIdAndDeviceId(userId, deviceId)
            .orElseGet(
                () -> {
                  ClientDevice created = new ClientDevice();
                  created.setUserId(userId);
                  created.setDeviceId(deviceId);
                  created.setFirstSeenAt(now);
                  return created;
                });
    device.setDeviceName(blankToNull(request.deviceName()));
    device.setPlatform(blankToNull(request.platform()));
    device.setArch(blankToNull(request.arch()));
    device.setAppVersion(blankToNull(request.appVersion()));
    device.setPolicyVersion(blankToNull(request.policyVersion()));
    device.setLastSeenAt(now);
    devices.save(device);
    if (request.installedPlugins() != null) {
      replaceInstalledPlugins(userId, deviceId, request.installedPlugins(), now);
    }
    String currentPolicy = policyVersion();
    return new HeartbeatResponse(
        currentPolicy, currentPolicy.equals(device.getPolicyVersion()));
  }

  /**
   * Replaces the plugins one installation reported, keeping rows whose package name stays installed.
   *
   * @param userId owning account UUID
   * @param deviceId installation identifier
   * @param reported plugins the client reports installed in its profile
   * @param now heartbeat time
   */
  private void replaceInstalledPlugins(
      UUID userId, String deviceId, List<InstalledPluginRequest> reported, Instant now) {
    Map<String, ClientPluginInstall> existing = new LinkedHashMap<>();
    for (ClientPluginInstall row : pluginInstalls.findByUserIdAndDeviceId(userId, deviceId)) {
      existing.put(row.getPluginName(), row);
    }
    Set<String> seen = new HashSet<>();
    List<ClientPluginInstall> saved = new ArrayList<>();
    for (InstalledPluginRequest plugin : reported) {
      String name = plugin.name().trim();
      if (name.isEmpty() || !seen.add(name)) {
        continue;
      }
      ClientPluginInstall row = existing.remove(name);
      if (row == null) {
        row = new ClientPluginInstall();
        row.setUserId(userId);
        row.setDeviceId(deviceId);
        row.setPluginName(name);
      }
      row.setPluginVersion(trimToNull(plugin.version(), 80));
      row.setReportedAt(now);
      saved.add(row);
    }
    pluginInstalls.deleteAll(existing.values());
    pluginInstalls.saveAll(saved);
  }

  /**
   * Counts installations per installed plugin package name.
   *
   * @return distinct reporting installations keyed by package name
   */
  private Map<String, Integer> pluginInstallCounts() {
    Map<String, Set<String>> devicesByPlugin = new HashMap<>();
    for (ClientPluginInstall row : pluginInstalls.findAll()) {
      devicesByPlugin
          .computeIfAbsent(row.getPluginName(), key -> new HashSet<>())
          .add(row.getUserId() + ":" + row.getDeviceId());
    }
    Map<String, Integer> counts = new HashMap<>();
    for (Map.Entry<String, Set<String>> entry : devicesByPlugin.entrySet()) {
      counts.put(entry.getKey(), entry.getValue().size());
    }
    return counts;
  }

  /**
   * Sums reported calls per plugin or skill package name across installations and days.
   *
   * @return total calls keyed by package name
   */
  private Map<String, Long> pluginCallCounts() {
    Map<String, Long> counts = new HashMap<>();
    for (ClientPluginCall row : pluginCalls.findAll()) {
      counts.merge(row.getPluginName(), row.getCalls(), Long::sum);
    }
    return counts;
  }

  /**
   * Sums artifact downloads per plugin package name across published versions.
   *
   * @return total downloads keyed by package name
   */
  private Map<String, Long> pluginDownloadCounts() {
    Map<String, Long> counts = new HashMap<>();
    for (PluginCatalogEntry entry : plugins.findAll()) {
      if (entry.getDownloads() > 0) {
        counts.merge(entry.getName(), entry.getDownloads(), Long::sum);
      }
    }
    return counts;
  }

  private static ClientRow clientRow(
      User user,
      ClientDevice device,
      ClientPolicy clientPolicy,
      UpdateChannel update,
      String policyGroup,
      String currentPolicy,
      Instant now) {
    boolean online =
        device.getLastSeenAt() != null
            && !device.getLastSeenAt().isBefore(now.minus(ONLINE_WINDOW));
    List<String> complianceIssues = new ArrayList<>();
    if (!versionAtLeast(device.getAppVersion(), clientPolicy.minVersion())) {
      complianceIssues.add("VERSION");
    }
    if (!platformAllowed(device.getPlatform(), clientPolicy.allowedPlatforms())) {
      complianceIssues.add("PLATFORM");
    }
    return new ClientRow(
        user.getId(),
        user.getUsername(),
        user.getDisplayName(),
        user.getDshInstance(),
        user.getHostUrl(),
        user.getDepartment(),
        user.getTeam(),
        user.getStatus().name(),
        device.getAppVersion(),
        device.getLastSeenAt(),
        device.getDeviceId(),
        device.getDeviceName(),
        device.getPlatform(),
        device.getArch(),
        device.getPolicyVersion(),
        policyGroup,
        currentPolicy.equals(device.getPolicyVersion()),
        online,
        complianceIssues.isEmpty(),
        complianceIssues,
        updateStatus(device.getAppVersion(), update),
        device.getRevokedAt() != null);
  }

  /**
   * Returns the console device group key for one installation row.
   * Mirrors {@code clientDeviceKey} in {@code admin-web/src/clients.ts}; update both and keep
   * the paired tests aligned when the grouping rule changes.
   *
   * @param row installation row
   * @return account identifier used as the device group key
   */
  static String clientDeviceKey(ClientRow row) {
    return row.userId().toString();
  }

  /**
   * Keeps one current installation per account group for rollout statistics.
   * One deployment account maps to one managed client instance; historical installation rows
   * from reinstalls or upgrades keep different device ids, hostnames, and platforms, but must
   * not be counted as additional devices.
   * Mirrors {@code latestClientRows} in {@code admin-web/src/clients.ts}; update both and keep
   * the paired tests aligned when the grouping rule changes.
   *
   * @param rows installation rows in display order
   * @return latest row per account, in first-seen account order
   */
  static List<ClientRow> latestClientRows(List<ClientRow> rows) {
    Map<String, ClientRow> latest = new LinkedHashMap<>();
    for (ClientRow row : rows) {
      String key = clientDeviceKey(row);
      ClientRow current = latest.get(key);
      if (current == null
          || (row.lastSeenAt() != null
              && (current.lastSeenAt() == null || row.lastSeenAt().isAfter(current.lastSeenAt())))) {
        latest.put(key, row);
      }
    }
    return new ArrayList<>(latest.values());
  }

  /** @param policy - normalized policy. @return the legacy shared release for the channel its client policy names. */
  private static UpdateChannel updateChannel(EnterpriseConfig policy) {
    return updateChannel(policy, policy.clientPolicy(), "");
  }

  private static UpdateChannel updateChannel(EnterpriseConfig policy, ClientPolicy effective) {
    return updateChannel(policy, effective, "");
  }

  /**
   * Selects the release one channel serves to a platform target, falling back to a legacy
   * all-platform release when the target has no platform-specific publication.
   *
   * @param policy normalized policy
   * @param effective client rollout policy
   * @param target platform target such as {@code win-x64}, or empty when unknown
   * @return selected release
   */
  private static UpdateChannel updateChannel(
      EnterpriseConfig policy, ClientPolicy effective, String target) {
    String channelName = effective.updateChannel();
    String normalizedTarget = target == null ? "" : target.trim().toLowerCase(Locale.ROOT);
    List<UpdateChannel> channelRows =
        policy.updates().stream()
            .filter(row -> row.channel().equalsIgnoreCase(channelName))
            .toList();
    if (!normalizedTarget.isEmpty()) {
      for (UpdateChannel row : channelRows) {
        if (normalizedTarget.equalsIgnoreCase(row.target())) return row;
      }
      for (UpdateChannel row : channelRows) {
        if (row.target() == null || row.target().isBlank()) return row;
      }
      return new UpdateChannel(
          channelName, "", 100, false, false, null, null, "", List.of(), normalizedTarget, List.of(), false, "");
    }
    return channelRows.stream()
        .findFirst()
        .or(() -> policy.updates().stream().findFirst())
        .orElseGet(
            () ->
                new UpdateChannel(
                    channelName, "", 100, false, false, null, null, "", List.of(), "", List.of(), false, ""));
  }

  /**
   * Maps a heartbeat's reported platform and architecture to the updater feed target.
   *
   * @param platform reported operating-system family
   * @param arch reported processor architecture
   * @return feed target, or empty while the platform is unknown
   */
  private static String targetForDevice(String platform, String arch) {
    String normalizedPlatform = platform == null ? "" : platform.trim().toLowerCase(Locale.ROOT);
    String normalizedArch = arch == null ? "" : arch.trim().toLowerCase(Locale.ROOT);
    if (normalizedPlatform.contains("win")) {
      return normalizedArch.contains("arm") || normalizedArch.contains("aarch")
          ? "win-arm64"
          : "win-x64";
    }
    if (normalizedPlatform.contains("mac") || normalizedPlatform.contains("darwin")) {
      return normalizedArch.contains("arm") || normalizedArch.contains("aarch")
          ? "mac-arm64"
          : "mac-x64";
    }
    if (normalizedPlatform.contains("linux")) return "linux-x64";
    return "";
  }

  private static PolicyGroup policyGroupFor(EnterpriseConfig policy, String department) {
    String value = department == null ? "" : department.trim();
    return policy.policyGroups().stream()
        .filter(
            group ->
                group.departments().stream()
                    .anyMatch(
                        name ->
                            name.equalsIgnoreCase("ALL")
                                || (!value.isEmpty() && name.equalsIgnoreCase(value))))
        .findFirst()
        .orElse(null);
  }

  private static ClientPolicy effectivePolicy(ClientPolicy base, PolicyGroup group) {
    if (group == null) {
      return base;
    }
    return new ClientPolicy(
        group.minVersion() == null || group.minVersion().isBlank()
            ? base.minVersion()
            : group.minVersion(),
        group.updateChannel() == null || group.updateChannel().isBlank()
            ? base.updateChannel()
            : group.updateChannel(),
        group.telemetryEnabled() == null ? base.telemetryEnabled() : group.telemetryEnabled(),
        base.allowedPlatforms(),
        base.allowExternalEndpoints());
  }

  /**
   * Classifies one installation against the release published for its channel.
   *
   * @param version reported client version, absent before the first heartbeat
   * @param update release published for the client's channel
   * @return CURRENT, PAUSED, or PENDING; null while the version is unknown
   */
  private static String updateStatus(String version, UpdateChannel update) {
    if (version == null || version.isBlank() || update.version() == null || update.version().isBlank()) {
      return null;
    }
    int comparison = compareVersions(version, update.version());
    if (comparison == 0 || (comparison > 0 && !update.allowDowngrade())) {
      return "CURRENT";
    }
    return update.paused() ? "PAUSED" : "PENDING";
  }

  /**
   * Whether one installation falls inside the release rollout. Missing installation
   * identifiers only receive a full rollout.
   *
   * @param deviceId reported installation identifier, when available
   * @param update release published for the client's channel
   * @return whether this installation should install the release
   */
  private static boolean updateEligible(String deviceId, UpdateChannel update) {
    if (update.paused()) {
      return false;
    }
    if (update.rolloutPercent() >= 100) {
      return true;
    }
    if (update.rolloutPercent() <= 0 || deviceId == null || deviceId.isBlank()) {
      return false;
    }
    try {
      byte[] digest =
          MessageDigest.getInstance("SHA-256")
              .digest(
                  (deviceId.trim() + ':' + update.channel() + ':' + update.version())
                      .getBytes(StandardCharsets.UTF_8));
      int bucket = (((digest[0] & 0xff) << 8) | (digest[1] & 0xff)) % 100;
      return bucket < update.rolloutPercent();
    } catch (NoSuchAlgorithmException failure) {
      throw new IllegalStateException("SHA-256 is provided by every Java platform", failure);
    }
  }

  /** Whether a reported version meets the minimum, comparing SemVer precedence. */
  private static boolean versionAtLeast(String version, String minVersion) {
    if (minVersion == null || minVersion.isBlank()) {
      return true;
    }
    return version != null && !version.isBlank() && compareVersions(version, minVersion) >= 0;
  }

  private static int compareVersions(String left, String right) {
    ParsedVersion first = parseVersion(left);
    ParsedVersion second = parseVersion(right);
    for (int index = 0; index < Math.max(first.core().size(), second.core().size()); index++) {
      int difference = first.coreAt(index) - second.coreAt(index);
      if (difference != 0) {
        return Integer.signum(difference);
      }
    }
    List<String> firstPre = first.prerelease();
    List<String> secondPre = second.prerelease();
    if (firstPre.isEmpty() || secondPre.isEmpty()) {
      return Integer.compare(secondPre.size(), firstPre.size());
    }
    for (int index = 0; index < Math.max(firstPre.size(), secondPre.size()); index++) {
      if (index >= firstPre.size()) {
        return -1;
      }
      if (index >= secondPre.size()) {
        return 1;
      }
      String firstPart = firstPre.get(index);
      String secondPart = secondPre.get(index);
      boolean firstNumeric = firstPart.matches("\\d+");
      boolean secondNumeric = secondPart.matches("\\d+");
      if (firstNumeric && secondNumeric) {
        int difference = Integer.compare(Integer.parseInt(firstPart), Integer.parseInt(secondPart));
        if (difference != 0) {
          return difference;
        }
        continue;
      }
      if (firstNumeric) {
        return -1;
      }
      if (secondNumeric) {
        return 1;
      }
      int difference = firstPart.compareTo(secondPart);
      if (difference != 0) {
        return difference;
      }
    }
    return 0;
  }

  private record ParsedVersion(List<Integer> core, List<String> prerelease) {
    int coreAt(int index) {
      return index < core.size() ? core.get(index) : 0;
    }
  }

  private static ParsedVersion parseVersion(String value) {
    String text = value.trim();
    int build = text.indexOf('+');
    if (build >= 0) {
      text = text.substring(0, build);
    }
    int dash = text.indexOf('-');
    String coreText = dash < 0 ? text : text.substring(0, dash);
    String prereleaseText = dash < 0 ? "" : text.substring(dash + 1);
    List<Integer> core = new ArrayList<>();
    if (!coreText.isEmpty()) {
      for (String part : coreText.split("\\.")) {
        try {
          core.add(Integer.parseInt(part));
        } catch (NumberFormatException unparsed) {
          // A non-numeric segment contributes no ordering information.
          core.add(0);
        }
      }
    }
    return new ParsedVersion(
        core, prereleaseText.isEmpty() ? List.of() : List.of(prereleaseText.split("\\.")));
  }

  /** Whether the reported platform is accepted; an empty allowlist accepts every platform. */
  private static boolean platformAllowed(String platform, List<String> allowedPlatforms) {
    if (allowedPlatforms == null || allowedPlatforms.isEmpty()) {
      return true;
    }
    if (platform == null || platform.isBlank()) {
      return false;
    }
    return allowedPlatforms.stream()
        .anyMatch(candidate -> candidate != null && candidate.trim().equalsIgnoreCase(platform.trim()));
  }

  /**
   * Lists one page of per-account quotas and current-month usage.
   *
   * @param query text matched against member, department, and main model fields
   * @param department optional department filter
   * @param status optional quota status filter
   * @param sort ordering key: {@code usage}, {@code cost}, {@code risk}, or {@code name}
   * @param page zero-based page index
   * @param size page size, capped at 200
   * @return one page of quotas with unfiltered aggregates and department policies
   */
  @Transactional(readOnly = true)
  public QuotaResponse quotas(
      String query, String department, String status, String sort, int page, int size) {
    int safePage = Math.max(0, page);
    int safeSize = Math.min(Math.max(1, size), 200);
    EnterpriseConfig policy = config();
    DataScope scope = dataScope();
    Map<UUID, UserQuota> saved =
        quotas.findAll().stream()
            .collect(Collectors.toMap(UserQuota::getUserId, Function.identity(), (l, r) -> l));
    Map<String, OrgQuota> savedOrg =
        orgQuotas.findAllByOrderByDepartmentAsc().stream()
            .collect(Collectors.toMap(OrgQuota::getDepartment, Function.identity(), (l, r) -> l));
    List<UsageDaily> monthRows = currentMonthUsage();
    Map<UUID, UsageTotals> month = usageTotalsByUser(monthRows);
    Map<UUID, String> mainModels = mainModels(monthRows);
    List<User> allUsers = users.findAllByOrderByUsernameAsc();
    List<QuotaRow> rows =
        allUsers.stream()
            .filter(user -> visible(scope, user))
            .map(
                user ->
                    quotaRow(
                        user,
                        saved.get(user.getId()),
                        savedOrg.get(blankTo(user.getDepartment(), "")),
                        month.getOrDefault(user.getId(), UsageTotals.EMPTY),
                        policy.quotaDefaults(),
                        mainModels.getOrDefault(user.getId(), "")))
            .toList();
    QuotaSummary summary = summarizeQuotas(rows);
    String needle = query == null ? "" : query.trim().toLowerCase(Locale.ROOT);
    String departmentFilter = department == null ? "" : department.trim();
    String statusFilter = status == null ? "" : status.trim().toLowerCase(Locale.ROOT);
    List<QuotaRow> filtered =
        rows.stream()
            .filter(
                row -> {
                  if (!departmentFilter.isEmpty()
                      && !departmentFilter.equals(
                          row.department() == null ? UNASSIGNED : row.department())) {
                    return false;
                  }
                  if (!statusFilter.isEmpty() && !"all".equals(statusFilter)) {
                    String rowStatus = quotaStatus(row);
                    if ("healthy".equals(statusFilter)) {
                      if (!"normal".equals(rowStatus) && !"unlimited".equals(rowStatus)) {
                        return false;
                      }
                    } else if (!statusFilter.equals(rowStatus)) {
                      return false;
                    }
                  }
                  if (needle.isEmpty()) {
                    return true;
                  }
                  return contains(row.displayName(), needle)
                      || contains(row.username(), needle)
                      || contains(row.department(), needle)
                      || contains(row.mainModel(), needle);
                })
            .sorted(quotaComparator(sort))
            .toList();
    long total = filtered.size();
    int from = (int) Math.min((long) safePage * safeSize, total);
    int to = Math.min(from + safeSize, filtered.size());
    List<QuotaRow> items = from >= filtered.size() ? List.of() : filtered.subList(from, to);
    List<OrgQuotaRow> organizationRows =
        orgQuotaRows(policy, month, allUsers, saved, savedOrg);
    List<OrgQuotaRow> organizations =
        scope.all()
            ? organizationRows
            : organizationRows.stream()
                .filter(
                    row ->
                        !scope.self()
                            && scope.department() != null
                            && scope.department().equals(row.department()))
                .toList();
    return new QuotaResponse(
        YearMonth.now(zone).toString(),
        items,
        total,
        safePage,
        safeSize,
        summary,
        policy.quotaDefaults(),
        organizations);
  }

  /**
   * Lists department quotas with current-month usage within the administrator's data scope.
   *
   * @return department quota rows ordered by department
   */
  @Transactional(readOnly = true)
  public List<OrgQuotaRow> orgQuotas() {
    EnterpriseConfig policy = config();
    DataScope scope = dataScope();
    Map<UUID, UserQuota> saved =
        quotas.findAll().stream()
            .collect(Collectors.toMap(UserQuota::getUserId, Function.identity(), (l, r) -> l));
    Map<String, OrgQuota> savedOrg =
        orgQuotas.findAllByOrderByDepartmentAsc().stream()
            .collect(Collectors.toMap(OrgQuota::getDepartment, Function.identity(), (l, r) -> l));
    Map<UUID, UsageTotals> month = currentMonthUsageByUser();
    List<User> allUsers = users.findAllByOrderByUsernameAsc();
    List<OrgQuotaRow> organizationRows =
        orgQuotaRows(policy, month, allUsers, saved, savedOrg);
    return scope.all()
        ? organizationRows
        : organizationRows.stream()
            .filter(
                row ->
                    !scope.self()
                        && scope.department() != null
                        && scope.department().equals(row.department()))
            .toList();
  }

  private static QuotaSummary summarizeQuotas(List<QuotaRow> rows) {
    long totalTokens = 0;
    BigDecimal totalCost = BigDecimal.ZERO;
    long activeMembers = 0;
    long personalCount = 0;
    long overCount = 0;
    long nearCount = 0;
    BigDecimal totalCostLimit = BigDecimal.ZERO;
    for (QuotaRow row : rows) {
      totalTokens += row.usedTokens();
      totalCost = totalCost.add(row.usedCost());
      if (row.usedTokens() > 0 || row.usedCost().signum() > 0) {
        activeMembers++;
      }
      if ("USER".equals(row.quotaSource())) {
        personalCount++;
      }
      String status = quotaStatus(row);
      if ("over".equals(status)) {
        overCount++;
      } else if ("near".equals(status)) {
        nearCount++;
      }
      if (row.monthlyCost() != null && row.monthlyCost().signum() > 0) {
        totalCostLimit = totalCostLimit.add(row.monthlyCost());
      }
    }
    return new QuotaSummary(
        rows.size(),
        totalTokens,
        scaleCost(totalCost),
        activeMembers,
        personalCount,
        overCount,
        nearCount,
        scaleCost(totalCostLimit));
  }

  private static String quotaStatus(QuotaRow row) {
    boolean tokenLimited = row.monthlyTokens() > 0;
    boolean costLimited = row.monthlyCost() != null && row.monthlyCost().signum() > 0;
    if (!tokenLimited && !costLimited) {
      return "unlimited";
    }
    boolean over =
        (row.monthlyTokens() > 0 && row.usedTokens() >= row.monthlyTokens())
            || (row.monthlyCost() != null
                && row.monthlyCost().signum() > 0
                && row.usedCost().compareTo(row.monthlyCost()) >= 0);
    if (over) {
      return "over";
    }
    boolean tokenNear =
        row.monthlyTokens() > 0
            && BigDecimal.valueOf(row.usedTokens())
                    .multiply(BigDecimal.valueOf(100))
                    .compareTo(
                        BigDecimal.valueOf(row.monthlyTokens()).multiply(BigDecimal.valueOf(80)))
                >= 0;
    boolean costNear =
        row.monthlyCost() != null
            && row.monthlyCost().signum() > 0
            && row.usedCost()
                    .multiply(BigDecimal.valueOf(100))
                    .compareTo(row.monthlyCost().multiply(BigDecimal.valueOf(80)))
                >= 0;
    return tokenNear || costNear ? "near" : "normal";
  }

  private static Comparator<QuotaRow> quotaComparator(String sort) {
    String key = sort == null ? "usage" : sort.trim().toLowerCase(Locale.ROOT);
    Comparator<QuotaRow> byUsername = Comparator.comparing(QuotaRow::username);
    return switch (key) {
      case "cost" ->
          Comparator.comparing(QuotaRow::usedCost).reversed().thenComparing(byUsername);
      case "risk" ->
          Comparator.comparing(
                  (QuotaRow row) -> row.tokenPercent().max(row.costPercent()),
                  Comparator.reverseOrder())
              .thenComparing(byUsername);
      case "name" -> {
        java.text.Collator collator = java.text.Collator.getInstance(Locale.SIMPLIFIED_CHINESE);
        yield (left, right) -> {
          String leftName = left.displayName() == null ? "" : left.displayName();
          String rightName = right.displayName() == null ? "" : right.displayName();
          int compared = collator.compare(leftName, rightName);
          return compared != 0 ? compared : left.username().compareTo(right.username());
        };
      }
      default ->
          Comparator.comparingLong(QuotaRow::usedTokens).reversed().thenComparing(byUsername);
    };
  }

  /**
   * Replaces one department's monthly quota. Members with an explicit account quota keep it.
   *
   * @param actor administrator performing the change
   * @param department department name
   * @param request new allowance and over-limit action
   * @return the updated department row
   */
  @Transactional
  public OrgQuotaRow updateOrgQuota(
      String actor, String department, OrgQuotaUpdateRequest request) {
    String name = department == null ? "" : department.trim();
    if (name.isEmpty()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_DEPARTMENT", "部门不能为空");
    }
    ensureDepartment(name);
    OrgQuota quota =
        orgQuotas
            .findById(name)
            .orElseGet(
                () -> {
                  OrgQuota created = new OrgQuota();
                  created.setDepartment(name);
                  return created;
                });
    quota.setMonthlyTokens(request.monthlyTokens());
    quota.setMonthlyCost(request.monthlyCost());
    quota.setOverLimitAction(normalizedOverLimitAction(request.overLimitAction()));
    quota.setDegradeModel(blankToNull(request.degradeModel()));
    quota.setUpdatedAt(Instant.now());
    orgQuotas.save(quota);
    audit.record(
        actor,
        AuditAction.QUOTA_UPDATED,
        "ORG",
        name,
        AuditOutcome.SUCCESS,
        "tokens=" + quota.getMonthlyTokens() + ", action=" + quota.getOverLimitAction());
    return orgQuotaRows(config()).stream()
        .filter(row -> row.department().equals(name))
        .findFirst()
        .orElseThrow(
            () ->
                new ApiException(
                    HttpStatus.INTERNAL_SERVER_ERROR, "ORG_QUOTA_UNREADABLE", "部门额度读取失败"));
  }

  private List<OrgQuotaRow> orgQuotaRows(EnterpriseConfig policy) {
    Map<UUID, UsageTotals> month = currentMonthUsageByUser();
    Map<UUID, UserQuota> personalQuotas =
        quotas.findAll().stream()
            .collect(Collectors.toMap(UserQuota::getUserId, Function.identity(), (l, r) -> l));
    List<User> allUsers = users.findAllByOrderByUsernameAsc();
    Map<String, OrgQuota> saved =
        orgQuotas.findAllByOrderByDepartmentAsc().stream()
            .collect(Collectors.toMap(OrgQuota::getDepartment, Function.identity(), (l, r) -> l));
    return orgQuotaRows(policy, month, allUsers, personalQuotas, saved);
  }

  private List<OrgQuotaRow> orgQuotaRows(
      EnterpriseConfig policy,
      Map<UUID, UsageTotals> month,
      List<User> allUsers,
      Map<UUID, UserQuota> personalQuotas,
      Map<String, OrgQuota> saved) {
    Map<String, List<User>> departmentUsers = new TreeMap<>();
    Map<String, Long> usedTokens = new TreeMap<>();
    Map<String, BigDecimal> usedCost = new TreeMap<>();
    for (User user : allUsers) {
      String department = blankTo(user.getDepartment(), UNASSIGNED);
      departmentUsers.computeIfAbsent(department, key -> new ArrayList<>()).add(user);
      UsageTotals used = month.getOrDefault(user.getId(), UsageTotals.EMPTY);
      usedTokens.merge(department, used.tokens(), Long::sum);
      usedCost.merge(department, used.cost(), BigDecimal::add);
    }
    Set<String> departments = new TreeSet<>(departmentUsers.keySet());
    departments.addAll(saved.keySet());
    return departments.stream()
        .map(
            department -> {
              OrgQuota quota = saved.get(department);
              long monthlyTokens =
                  quota == null ? policy.quotaDefaults().monthlyTokens() : quota.getMonthlyTokens();
              BigDecimal monthlyCost =
                  quota == null ? policy.quotaDefaults().monthlyCost() : quota.getMonthlyCost();
              String action =
                  quota == null ? policy.quotaDefaults().overLimitAction() : quota.getOverLimitAction();
              String degrade =
                  quota == null
                      ? policy.quotaDefaults().degradeModel()
                      : blankTo(quota.getDegradeModel(), "");
              long tokens = usedTokens.getOrDefault(department, 0L);
              BigDecimal cost = usedCost.getOrDefault(department, BigDecimal.ZERO);
              long nearLimitMembers = 0;
              long overLimitMembers = 0;
              for (User user : departmentUsers.getOrDefault(department, List.of())) {
                UsageTotals used = month.getOrDefault(user.getId(), UsageTotals.EMPTY);
                UserQuota personal = personalQuotas.get(user.getId());
                long memberTokens = personal == null ? monthlyTokens : personal.getMonthlyTokens();
                BigDecimal memberCost = personal == null ? monthlyCost : personal.getMonthlyCost();
                if (quotaOverLimit(used, memberTokens, memberCost)) {
                  overLimitMembers++;
                } else if (quotaNearLimit(used, memberTokens, memberCost)) {
                  nearLimitMembers++;
                }
              }
              long members = departmentUsers.getOrDefault(department, List.of()).size();
              return new OrgQuotaRow(
                  department,
                  monthlyTokens,
                  monthlyCost,
                  action,
                  degrade,
                  tokens,
                  scaleCost(cost),
                  percent(tokens, monthlyTokens),
                  percent(cost, monthlyCost),
                  members,
                  quota != null,
                  nearLimitMembers,
                  overLimitMembers);
            })
        .toList();
  }

  private static boolean quotaOverLimit(
      UsageTotals used, long monthlyTokens, BigDecimal monthlyCost) {
    return (monthlyTokens > 0 && used.tokens() >= monthlyTokens)
        || (monthlyCost != null
            && monthlyCost.signum() > 0
            && used.cost().compareTo(monthlyCost) >= 0);
  }

  private static boolean quotaNearLimit(
      UsageTotals used, long monthlyTokens, BigDecimal monthlyCost) {
    boolean tokenNear =
        monthlyTokens > 0
            && BigDecimal.valueOf(used.tokens())
                .multiply(BigDecimal.valueOf(100))
                .compareTo(BigDecimal.valueOf(monthlyTokens).multiply(BigDecimal.valueOf(80)))
                >= 0;
    boolean costNear =
        monthlyCost != null
            && monthlyCost.signum() > 0
            && used.cost().multiply(BigDecimal.valueOf(100))
                .compareTo(monthlyCost.multiply(BigDecimal.valueOf(80)))
                >= 0;
    return tokenNear || costNear;
  }

  private static String normalizedOverLimitAction(String value) {
    if (value == null || value.isBlank()) {
      return "WARN";
    }
    String normalized = value.trim().toUpperCase(Locale.ROOT);
    return switch (normalized) {
      case "WARN", "BLOCK", "DEGRADE" -> normalized;
      default -> "WARN";
    };
  }

  /**
   * Replaces one account's monthly quota.
   *
   * @param actor administrator performing the change
   * @param userId account UUID
   * @param request new allowance
   * @return the updated row
   */
  @Transactional
  public QuotaRow updateQuota(String actor, UUID userId, QuotaUpdateRequest request) {
    User user = requireUser(userId);
    UserQuota quota =
        quotas.findById(userId).orElseGet(() -> {
          UserQuota created = new UserQuota();
          created.setUserId(userId);
          return created;
        });
    quota.setMonthlyTokens(request.monthlyTokens());
    quota.setMonthlyCost(request.monthlyCost());
    quota.setUpdatedAt(Instant.now());
    quotas.save(quota);
    audit.record(
        actor,
        AuditAction.QUOTA_UPDATED,
        "USER",
        userId.toString(),
        AuditOutcome.SUCCESS,
        "monthlyTokens=" + request.monthlyTokens());
    EnterpriseConfig policy = config();
    OrgQuota orgQuota =
        user.getDepartment() == null ? null : orgQuotas.findById(user.getDepartment()).orElse(null);
    UsageTotals used =
        currentMonthUsageByUser().getOrDefault(userId, UsageTotals.EMPTY);
    return quotaRow(
        user, quota, orgQuota, used, policy.quotaDefaults(), mainModelFor(user.getId()));
  }

  /**
   * Assigns an account to one department and team, replacing the previous assignment.
   *
   * @param actor administrator performing the change
   * @param userId account UUID
   * @param request new assignment
   */
  @Transactional
  public void updateOrg(String actor, UUID userId, OrgUpdateRequest request) {
    User user = requireUser(userId);
    if (!visible(dataScope(), user)) {
      throw new ApiException(
          HttpStatus.FORBIDDEN, "OUT_OF_DATA_SCOPE", "该成员不在当前账号的数据范围内");
    }
    String department = optionalOrgName(request.department(), "部门名称");
    String team = optionalOrgName(request.team(), "团队名称");
    if (team != null && department == null) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "ORG_TEAM_REQUIRES_DEPARTMENT", "指定团队前请先选择部门");
    }
    if (department != null) {
      ensureDepartment(department);
      ensureTeam(department, team);
    }
    user.setDepartment(department);
    user.setTeam(team);
    users.save(user);
    audit.record(
        actor,
        AuditAction.USER_ORG_UPDATED,
        "USER",
        userId.toString(),
        AuditOutcome.SUCCESS,
        "department=" + user.getDepartment() + ", team=" + user.getTeam());
  }

  /**
   * Replaces the department and team assignment of a batch of accounts in one transaction.
   *
   * @param actor administrator performing the change
   * @param request selected accounts and target assignment
   */
  @Transactional
  public void updateOrgBulk(String actor, BulkOrgUpdateRequest request) {
    if (request == null || request.userIds() == null || request.userIds().isEmpty()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "EMPTY_SELECTION", "请选择成员");
    }
    Set<UUID> unique = new LinkedHashSet<>(request.userIds());
    if (unique.size() > 1000) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "SELECTION_TOO_LARGE", "单次最多操作 1000 名成员");
    }
    String department = optionalOrgName(request.department(), "部门名称");
    String team = optionalOrgName(request.team(), "团队名称");
    if (team != null && department == null) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "ORG_TEAM_REQUIRES_DEPARTMENT", "指定团队前请先选择部门");
    }
    if (department != null) {
      ensureDepartment(department);
      ensureTeam(department, team);
    }
    DataScope scope = dataScope();
    List<User> targets = new ArrayList<>();
    for (UUID id : unique) {
      User user = requireUser(id);
      if (!visible(scope, user)) {
        throw new ApiException(
            HttpStatus.FORBIDDEN, "OUT_OF_DATA_SCOPE", "该成员不在当前账号的数据范围内");
      }
      targets.add(user);
    }
    for (User user : targets) {
      user.setDepartment(department);
      user.setTeam(team);
    }
    users.saveAll(targets);
    audit.record(
        actor,
        AuditAction.USER_ORG_UPDATED,
        "USER",
        null,
        AuditOutcome.SUCCESS,
        "bulk department=" + department + ", team=" + team + ", count=" + targets.size());
  }

  /**
   * Creates a department that may not have members yet.
   *
   * @param actor administrator performing the change
   * @param request department name
   */
  @Transactional
  public void createDepartment(String actor, OrgNameRequest request) {
    String name = requireCustomOrgName(request.name(), "部门名称");
    if (departmentExists(name)) {
      throw new ApiException(HttpStatus.CONFLICT, "ORG_DEPARTMENT_EXISTS", "部门已存在");
    }
    orgDepartments.save(new OrgDepartment(name, Instant.now()));
    audit.record(
        actor,
        AuditAction.ORG_DEPARTMENT_CREATED,
        "ORG",
        name,
        AuditOutcome.SUCCESS,
        "name=" + name);
  }

  /**
   * Renames a department and moves its members, teams, quota, and policy references.
   *
   * @param actor administrator performing the change
   * @param currentName current department name
   * @param request replacement name
   */
  @Transactional
  public void renameDepartment(String actor, String currentName, OrgNameRequest request) {
    String oldName = orgName(currentName, "原部门名称");
    String newName = requireCustomOrgName(request.name(), "新部门名称");
    requireDepartment(oldName);
    if (oldName.equals(newName)) {
      return;
    }
    if (departmentExists(newName)) {
      throw new ApiException(HttpStatus.CONFLICT, "ORG_DEPARTMENT_EXISTS", "目标部门已存在");
    }
    List<User> affected =
        users.findAll().stream().filter(user -> oldName.equals(user.getDepartment())).toList();
    List<OrgTeam> oldTeams = orgTeams.findByDepartmentOrderByNameAsc(oldName);
    orgDepartments.save(new OrgDepartment(newName, Instant.now()));
    oldTeams.forEach(
        team -> ensureTeam(newName, team.getName()));
    affected.forEach(
        user -> {
          user.setDepartment(newName);
          ensureTeam(newName, user.getTeam());
        });
    users.saveAll(affected);
    orgQuotas
        .findById(oldName)
        .ifPresent(
            quota -> {
              OrgQuota moved = new OrgQuota();
              moved.setDepartment(newName);
              moved.setMonthlyTokens(quota.getMonthlyTokens());
              moved.setMonthlyCost(quota.getMonthlyCost());
              moved.setOverLimitAction(quota.getOverLimitAction());
              moved.setDegradeModel(quota.getDegradeModel());
              moved.setUpdatedAt(Instant.now());
              orgQuotas.save(moved);
              orgQuotas.delete(quota);
            });
    orgTeams.deleteByDepartment(oldName);
    if (orgDepartments.existsById(oldName)) {
      orgDepartments.deleteById(oldName);
    }
    renameDepartmentInPolicyGroups(actor, oldName, newName);
    audit.record(
        actor,
        AuditAction.ORG_DEPARTMENT_UPDATED,
        "ORG",
        newName,
        AuditOutcome.SUCCESS,
        "from=" + oldName + ", to=" + newName);
  }

  /**
   * Removes a department, detaches its members, and drops its quota and policy references.
   *
   * @param actor administrator performing the change
   * @param name department name
   */
  @Transactional
  public void deleteDepartment(String actor, String name) {
    String department = requireCustomOrgName(name, "部门名称");
    requireDepartment(department);
    List<User> affected =
        users.findAll().stream()
            .filter(user -> department.equals(user.getDepartment()))
            .toList();
    affected.forEach(
        user -> {
          user.setDepartment(null);
          user.setTeam(null);
        });
    users.saveAll(affected);
    orgTeams.deleteByDepartment(department);
    if (orgDepartments.existsById(department)) {
      orgDepartments.deleteById(department);
    }
    if (orgQuotas.existsById(department)) {
      orgQuotas.deleteById(department);
    }
    removeDepartmentFromPolicyGroups(actor, department);
    audit.record(
        actor,
        AuditAction.ORG_DEPARTMENT_DELETED,
        "ORG",
        department,
        AuditOutcome.SUCCESS,
        "members=" + affected.size());
  }

  /**
   * Creates a team inside an existing department.
   *
   * @param actor administrator performing the change
   * @param department department name
   * @param request team name
   */
  @Transactional
  public void createTeam(String actor, String department, OrgNameRequest request) {
    String parent = requireDepartment(department);
    String name = requireCustomOrgName(request.name(), "团队名称");
    if (teamExists(parent, name)) {
      throw new ApiException(HttpStatus.CONFLICT, "ORG_TEAM_EXISTS", "团队已存在");
    }
    orgTeams.save(new OrgTeam(parent, name, Instant.now()));
    audit.record(
        actor,
        AuditAction.ORG_TEAM_CREATED,
        "ORG",
        parent,
        AuditOutcome.SUCCESS,
        "team=" + name);
  }

  /**
   * Renames a team and moves its members.
   *
   * @param actor administrator performing the change
   * @param department department name
   * @param currentName current team name
   * @param request replacement team name
   */
  @Transactional
  public void renameTeam(
      String actor, String department, String currentName, OrgNameRequest request) {
    String parent = requireDepartment(department);
    String oldName = orgName(currentName, "原团队名称");
    String newName = requireCustomOrgName(request.name(), "新团队名称");
    requireTeam(parent, oldName);
    if (oldName.equals(newName)) {
      return;
    }
    if (teamExists(parent, newName)) {
      throw new ApiException(HttpStatus.CONFLICT, "ORG_TEAM_EXISTS", "目标团队已存在");
    }
    List<User> affected =
        users.findAll().stream()
            .filter(
                user ->
                    parent.equals(user.getDepartment()) && oldName.equals(user.getTeam()))
            .toList();
    affected.forEach(user -> user.setTeam(newName));
    users.saveAll(affected);
    orgTeams.save(new OrgTeam(parent, newName, Instant.now()));
    orgTeams.deleteById(new OrgTeamId(parent, oldName));
    audit.record(
        actor,
        AuditAction.ORG_TEAM_UPDATED,
        "ORG",
        parent,
        AuditOutcome.SUCCESS,
        "from=" + oldName + ", to=" + newName);
  }

  /**
   * Removes a team and detaches its members from that team.
   *
   * @param actor administrator performing the change
   * @param department department name
   * @param name team name
   */
  @Transactional
  public void deleteTeam(String actor, String department, String name) {
    String parent = requireDepartment(department);
    String team = requireCustomOrgName(name, "团队名称");
    requireTeam(parent, team);
    List<User> affected =
        users.findAll().stream()
            .filter(
                user ->
                    parent.equals(user.getDepartment()) && team.equals(user.getTeam()))
            .toList();
    affected.forEach(user -> user.setTeam(null));
    users.saveAll(affected);
    orgTeams.deleteById(new OrgTeamId(parent, team));
    audit.record(
        actor,
        AuditAction.ORG_TEAM_DELETED,
        "ORG",
        parent,
        AuditOutcome.SUCCESS,
        "team=" + team + ", members=" + affected.size());
  }

  private boolean departmentExists(String name) {
    return orgDepartments.existsById(name)
        || orgQuotas.existsById(name)
        || users.findAll().stream().anyMatch(user -> name.equals(user.getDepartment()));
  }

  private boolean teamExists(String department, String name) {
    return orgTeams.existsById(new OrgTeamId(department, name))
        || users.findAll().stream()
            .anyMatch(
                user ->
                    department.equals(user.getDepartment()) && name.equals(user.getTeam()));
  }

  private String requireDepartment(String rawName) {
    String name = orgName(rawName, "部门名称");
    if (!departmentExists(name)) {
      throw new ApiException(HttpStatus.NOT_FOUND, "ORG_DEPARTMENT_NOT_FOUND", "部门不存在");
    }
    ensureDepartment(name);
    return name;
  }

  private void requireTeam(String department, String rawName) {
    String name = orgName(rawName, "团队名称");
    if (!teamExists(department, name)) {
      throw new ApiException(HttpStatus.NOT_FOUND, "ORG_TEAM_NOT_FOUND", "团队不存在");
    }
    ensureTeam(department, name);
  }

  private void ensureDepartment(String name) {
    if (!orgDepartments.existsById(name)) {
      orgDepartments.save(new OrgDepartment(name, Instant.now()));
    }
  }

  private void ensureTeam(String department, String name) {
    if (department != null
        && name != null
        && !orgTeams.existsById(new OrgTeamId(department, name))) {
      orgTeams.save(new OrgTeam(department, name, Instant.now()));
    }
  }

  private static String orgName(String raw, String label) {
    String value = raw == null ? "" : raw.trim().replaceAll("\\s+", " ");
    if (value.isEmpty()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "ORG_NAME_REQUIRED", label + "不能为空");
    }
    if (value.length() > 120) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "ORG_NAME_TOO_LONG", label + "不能超过 120 个字符");
    }
    return value;
  }

  private static String optionalOrgName(String raw, String label) {
    if (raw == null || raw.trim().isEmpty()) {
      return null;
    }
    return orgName(raw, label);
  }

  private static String requireCustomOrgName(String raw, String label) {
    String name = orgName(raw, label);
    if (UNASSIGNED.equals(name) || "ALL".equalsIgnoreCase(name)) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "ORG_NAME_RESERVED", label + "不能使用保留名称");
    }
    return name;
  }

  private void renameDepartmentInPolicyGroups(String actor, String oldName, String newName) {
    EnterpriseConfig current = config();
    boolean changed = false;
    List<PolicyGroup> groups = new ArrayList<>();
    for (PolicyGroup group : current.policyGroups()) {
      if (group.departments().contains(oldName)) {
        LinkedHashSet<String> departments = new LinkedHashSet<>();
        for (String department : group.departments()) {
          departments.add(oldName.equals(department) ? newName : department);
        }
        groups.add(
            new PolicyGroup(
                group.name(),
                List.copyOf(departments),
                group.minVersion(),
                group.updateChannel(),
                group.telemetryEnabled()));
        changed = true;
      } else {
        groups.add(group);
      }
    }
    if (changed) {
      saveConfig(actor, current.withPolicyGroups(groups));
    }
  }

  private void removeDepartmentFromPolicyGroups(String actor, String name) {
    EnterpriseConfig current = config();
    boolean changed = false;
    List<PolicyGroup> groups = new ArrayList<>();
    for (PolicyGroup group : current.policyGroups()) {
      if (group.departments().contains(name)) {
        groups.add(
            new PolicyGroup(
                group.name(),
                group.departments().stream().filter(department -> !name.equals(department)).toList(),
                group.minVersion(),
                group.updateChannel(),
                group.telemetryEnabled()));
        changed = true;
      } else {
        groups.add(group);
      }
    }
    if (changed) {
      saveConfig(actor, current.withPolicyGroups(groups));
    }
  }

  /**
   * Lists one page of catalog entries grouped by package name.
   *
   * @param query text matched against package name, title, description, and tags
   * @param status optional grouped status filter
   * @param type optional package type filter
   * @param page zero-based page index
   * @param size page size, capped at 200
   * @return one page of plugin groups with catalog-wide status counts
   */
  @Transactional(readOnly = true)
  public PluginCatalogResponse plugins(String query, String status, String type, int page, int size) {
    int safePage = Math.max(0, page);
    int safeSize = Math.min(Math.max(1, size), 200);
    Map<String, List<PluginResponse>> byName = new LinkedHashMap<>();
    for (PluginResponse row : allPluginResponses()) {
      byName.computeIfAbsent(row.name(), key -> new ArrayList<>()).add(row);
    }
    List<PluginGroupResponse> groups = new ArrayList<>();
    long all = 0;
    long approved = 0;
    long review = 0;
    long rejected = 0;
    long disabled = 0;
    for (Map.Entry<String, List<PluginResponse>> entry : byName.entrySet()) {
      List<PluginResponse> versions = List.copyOf(entry.getValue());
      String groupStatus = pluginGroupStatus(versions);
      PluginResponse primary =
          versions.stream()
              .filter(version -> groupStatus.equals(version.status()))
              .findFirst()
              .orElse(versions.get(0));
      groups.add(new PluginGroupResponse(entry.getKey(), groupStatus, primary, versions));
      all++;
      switch (groupStatus) {
        case "APPROVED" -> approved++;
        case "REVIEW" -> review++;
        case "REJECTED" -> rejected++;
        default -> disabled++;
      }
    }
    PluginCounts counts = new PluginCounts(all, approved, review, rejected, disabled);
    String needle = query == null ? "" : query.trim().toLowerCase(Locale.ROOT);
    String statusFilter = status == null ? "" : status.trim().toUpperCase(Locale.ROOT);
    String typeFilter = type == null ? "" : type.trim().toUpperCase(Locale.ROOT);
    List<PluginGroupResponse> filtered =
        groups.stream()
            .filter(
                group ->
                    statusFilter.isEmpty()
                        || "ALL".equals(statusFilter)
                        || statusFilter.equals(group.status()))
            .filter(
                group ->
                    typeFilter.isEmpty()
                        || "ALL".equals(typeFilter)
                        || group.versions().stream()
                            .anyMatch(version -> typeFilter.equalsIgnoreCase(version.type())))
            .filter(
                group ->
                    needle.isEmpty()
                        || group.versions().stream()
                            .anyMatch(
                                version ->
                                    contains(version.name(), needle)
                                        || contains(version.title(), needle)
                                        || contains(version.description(), needle)
                                        || contains(version.tags(), needle)))
            .toList();
    long total = filtered.size();
    int from = (int) Math.min((long) safePage * safeSize, total);
    int to = Math.min(from + safeSize, filtered.size());
    List<PluginGroupResponse> items =
        from >= filtered.size() ? List.of() : filtered.subList(from, to);
    return new PluginCatalogResponse(items, total, safePage, safeSize, counts);
  }

  /**
   * Lists catalog entries newest first.
   *
   * @return catalog entries
   */
  @Transactional(readOnly = true)
  public List<PluginResponse> plugins() {
    return allPluginResponses();
  }

  private List<PluginResponse> allPluginResponses() {
    Map<String, Integer> installCounts = pluginInstallCounts();
    Map<String, Long> downloadCounts = pluginDownloadCounts();
    Map<String, Long> callCounts = pluginCallCounts();
    Map<UUID, PluginArtifact> artifactsByPlugin =
        artifacts.findAll().stream()
            .collect(
                Collectors.toMap(
                    PluginArtifact::getPluginId, Function.identity(), (left, right) -> left));
    return plugins.findAllByOrderByCreatedAtDesc().stream()
        .map(
            entry ->
                pluginResponse(
                    entry,
                    installCounts,
                    downloadCounts,
                    callCounts,
                    artifactsByPlugin.get(entry.getId())))
        .toList();
  }

  private static String pluginGroupStatus(List<PluginResponse> versions) {
    if (versions.stream().anyMatch(version -> "REVIEW".equals(version.status()))) {
      return "REVIEW";
    }
    if (versions.stream().anyMatch(version -> "APPROVED".equals(version.status()))) {
      return "APPROVED";
    }
    if (versions.stream().anyMatch(version -> "REJECTED".equals(version.status()))) {
      return "REJECTED";
    }
    return "DISABLED";
  }

  /**
   * Lists approved plugins grouped by package name for the public homepage.
   *
   * @return one row per package carrying its newest approved version
   */
  @Transactional(readOnly = true)
  public List<PublicPluginRow> publicPlugins() {
    Map<String, Integer> installCounts = pluginInstallCounts();
    Map<String, Long> downloadCounts = pluginDownloadCounts();
    Map<String, Long> callCounts = pluginCallCounts();
    Map<String, PluginCatalogEntry> latestByName = new LinkedHashMap<>();
    for (PluginCatalogEntry entry : plugins.findByStatusOrderByCreatedAtDesc(PluginStatus.APPROVED)) {
      latestByName.putIfAbsent(entry.getName(), entry);
    }
    return latestByName.values().stream()
        .map(
            entry ->
                new PublicPluginRow(
                    entry.getId(),
                    entry.getName(),
                    entry.getTitle(),
                    entry.getVersion(),
                    entry.getDescription(),
                    entry.getDetail(),
                    entry.getIcon(),
                    entry.getTags(),
                    entry.getVisibility(),
                    entry.getDistribution(),
                    entry.getType().name(),
                    installCounts.getOrDefault(entry.getName(), 0),
                    downloadCounts.getOrDefault(entry.getName(), 0L),
                    callCounts.getOrDefault(entry.getName(), 0L),
                    entry.getUpdatedAt()))
        .toList();
  }

  /**
   * Creates a catalog entry.
   *
   * @param actor administrator performing the change
   * @param request entry fields
   * @return the created entry
   */
  @Transactional
  public PluginResponse createPlugin(String actor, PluginRequest request) {
    PluginCatalogEntry entry = new PluginCatalogEntry();
    applyPluginRequest(entry, request);
    plugins.save(entry);
    audit.record(
        actor,
        AuditAction.PLUGIN_CATALOG_CREATED,
        "PLUGIN",
        entry.getId().toString(),
        AuditOutcome.SUCCESS,
        "name=" + entry.getName() + ", version=" + entry.getVersion());
    return pluginResponse(entry);
  }

  /**
   * Replaces a catalog entry.
   *
   * @param actor administrator performing the change
   * @param id entry UUID
   * @param request entry fields
   * @return the updated entry
   */
  @Transactional
  public PluginResponse updatePlugin(String actor, UUID id, PluginRequest request) {
    PluginCatalogEntry entry = requirePlugin(id);
    applyPluginRequest(entry, request);
    plugins.save(entry);
    audit.record(
        actor,
        AuditAction.PLUGIN_CATALOG_UPDATED,
        "PLUGIN",
        id.toString(),
        AuditOutcome.SUCCESS,
        "name=" + entry.getName() + ", version=" + entry.getVersion());
    if (entry.getStatus() == PluginStatus.APPROVED) {
      notifyWebhook("plugin.approved", entry.getName() + " " + entry.getVersion());
    }
    return pluginResponse(entry);
  }

  /**
   * Deletes a catalog entry.
   *
   * @param actor administrator performing the change
   * @param id entry UUID
   */
  @Transactional
  public void deletePlugin(String actor, UUID id) {
    PluginCatalogEntry entry = requirePlugin(id);
    artifacts
        .findByPluginId(id)
        .map(PluginArtifact::getObjectKey)
        .filter(key -> key != null && storage != null)
        .ifPresent(
            key -> {
              try {
                storage.delete(key);
              } catch (PluginArtifactStorageException failure) {
                LOG.warn("plugin delete: removing {} from MinIO failed", key, failure);
              }
            });
    plugins.delete(entry);
    audit.record(
        actor,
        AuditAction.PLUGIN_CATALOG_DELETED,
        "PLUGIN",
        id.toString(),
        AuditOutcome.SUCCESS,
        "name=" + entry.getName() + ", version=" + entry.getVersion());
  }

  /**
   * Lists the plugin packages one signed-in account submitted, newest first.
   *
   * @param actor account name recorded on submission
   * @return submissions and their review status
   */
  @Transactional(readOnly = true)
  public List<PluginSubmissionRow> pluginSubmissions(String actor) {
    return plugins.findBySubmittedByOrderBySubmittedAtDesc(actor).stream()
        .map(
            entry ->
                new PluginSubmissionRow(
                    entry.getId(),
                    entry.getName(),
                    entry.getVersion(),
                    entry.getTitle(),
                    entry.getStatus().name(),
                    entry.getSubmittedAt(),
                    entry.getUpdatedAt()))
        .toList();
  }

  /**
   * Records one plugin package a signed-in DSH client built or imported locally.
   *
   * @param actor account submitting the package
   * @param name npm package name declared by the package
   * @param title display title, defaulting to the package name
   * @param version package version
   * @param description package description
   * @param detail detail Markdown document shown on the client detail page
   * @param filename uploaded package filename
   * @param contentType uploaded content type
   * @param content gzipped npm package bytes
   * @param type catalog entry category; blank defaults to PLUGIN
   * @return the pending catalog entry
   */
  @Transactional
  public PluginResponse submitPlugin(
      String actor,
      String name,
      String title,
      String version,
      String description,
      String detail,
      String type,
      String filename,
      String contentType,
      byte[] content) {
    String packageName = name == null ? "" : name.trim();
    if (!PLUGIN_NAME_PATTERN.matcher(packageName).matches()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_PLUGIN_NAME", "插件包名无效");
    }
    String packageVersion = version == null ? "" : version.trim();
    if (packageVersion.isEmpty() || packageVersion.length() > 80) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_PLUGIN_VERSION", "插件版本无效");
    }
    if (content == null || content.length == 0) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "PLUGIN_ARTIFACT_EMPTY", "插件包为空");
    }
    if (content.length > MAX_PLUGIN_ARTIFACT_BYTES) {
      throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "PLUGIN_ARTIFACT_TOO_LARGE", "插件包超过 20 MB");
    }
    if (plugins
        .findFirstByNameAndVersionAndStatus(packageName, packageVersion, PluginStatus.REVIEW)
        .isPresent()) {
      throw new ApiException(HttpStatus.CONFLICT, "PLUGIN_VERSION_IN_REVIEW", "该版本已在审核中");
    }
    if (plugins
        .findFirstByNameAndVersionAndStatus(packageName, packageVersion, PluginStatus.APPROVED)
        .isPresent()) {
      throw new ApiException(HttpStatus.CONFLICT, "PLUGIN_VERSION_APPROVED", "该版本已发布");
    }
    UUID pluginId = UUID.randomUUID();
    PluginCatalogEntry entry = new PluginCatalogEntry();
    entry.setId(pluginId);
    entry.setName(packageName);
    String submittedTitle = trimToNull(title, 200);
    entry.setTitle(submittedTitle == null ? packageName : submittedTitle);
    entry.setVersion(packageVersion);
    entry.setSpec(pluginArtifactUrl(pluginId));
    entry.setDescription(trimToNull(description, 1000));
    entry.setDetail(trimToNull(detail, MAX_PLUGIN_DETAIL_CHARS));
    entry.setType(parseType(type));
    entry.setStatus(PluginStatus.REVIEW);
    entry.setVisibility("ALL");
    entry.setDistribution("OPTIONAL");
    entry.setSubmittedBy(actor);
    entry.setSubmittedAt(Instant.now());
    plugins.save(entry);

    artifacts.save(storeArtifact(pluginId, filename, contentType, content, actor));

    audit.record(
        actor,
        AuditAction.PLUGIN_SUBMITTED,
        "PLUGIN",
        pluginId.toString(),
        AuditOutcome.SUCCESS,
        "name="
            + packageName
            + ", version="
            + packageVersion
            + ", type="
            + entry.getType().name()
            + ", bytes="
            + content.length);
    return pluginResponse(entry);
  }

  /**
   * Attaches or replaces one plugin package an administrator uploads for an existing catalog entry.
   * The entry returns to review so the new package is not distributed before approval.
   *
   * @param actor administrator uploading the package
   * @param pluginId catalog entry UUID
   * @param filename uploaded package filename
   * @param contentType uploaded content type
   * @param content gzipped npm package bytes
   * @return the pending catalog entry
   */
  @Transactional
  public PluginResponse uploadPluginArtifact(
      String actor,
      UUID pluginId,
      String filename,
      String contentType,
      byte[] content) {
    requireGzippedPackage(content);
    PluginCatalogEntry entry = requirePlugin(pluginId);
    artifacts
        .findByPluginId(pluginId)
        .ifPresent(
            existing -> {
              if (existing.getObjectKey() != null && storage != null) {
                try {
                  storage.delete(existing.getObjectKey());
                } catch (PluginArtifactStorageException failure) {
                  LOG.warn("plugin upload: removing {} from MinIO failed", existing.getObjectKey(), failure);
                }
              }
              artifacts.delete(existing);
            });
    PluginArtifact artifact = storeArtifact(pluginId, filename, contentType, content, actor);
    artifacts.save(artifact);
    entry.setSpec(pluginArtifactUrl(pluginId));
    entry.setStatus(PluginStatus.REVIEW);
    plugins.save(entry);
    audit.record(
        actor,
        AuditAction.PLUGIN_ARTIFACT_UPLOADED,
        "PLUGIN",
        pluginId.toString(),
        AuditOutcome.SUCCESS,
        "name=" + entry.getName() + ", version=" + entry.getVersion() + ", bytes=" + content.length);
    return pluginResponse(entry);
  }

  private PluginArtifact storeArtifact(
      UUID pluginId, String filename, String contentType, byte[] content, String actor) {
    PluginArtifact artifact = new PluginArtifact();
    artifact.setPluginId(pluginId);
    artifact.setFilename(blankTo(filename, pluginId + ".tgz"));
    artifact.setContentType(blankTo(contentType, "application/gzip"));
    artifact.setSize(content.length);
    artifact.setSha256(sha256Hex(content));
    if (storage == null) {
      artifact.setContent(Base64.getEncoder().encodeToString(content));
    } else {
      String objectKey = pluginObjectKey(pluginId, artifact.getFilename());
      try {
        storage.put(objectKey, content, artifact.getContentType());
      } catch (PluginArtifactStorageException failure) {
        LOG.warn("plugin submission: storing {} in MinIO failed", objectKey, failure);
        throw new ApiException(
            HttpStatus.BAD_GATEWAY, "PLUGIN_STORAGE_UNAVAILABLE", "插件包存储不可用");
      }
      artifact.setObjectKey(objectKey);
    }
    artifact.setSubmittedBy(actor);
    artifact.setSubmittedAt(Instant.now());
    return artifact;
  }

  private static void requireGzippedPackage(byte[] content) {
    if (content == null || content.length == 0) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "PLUGIN_ARTIFACT_EMPTY", "插件包为空");
    }
    if (content.length > MAX_PLUGIN_ARTIFACT_BYTES) {
      throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "PLUGIN_ARTIFACT_TOO_LARGE", "插件包超过 20 MB");
    }
    if (content.length < 2 || (content[0] & 0xff) != 0x1f || (content[1] & 0xff) != 0x8b) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "PLUGIN_ARTIFACT_INVALID", "插件包必须是 .tgz 文件");
    }
  }

  /**
   * Reads one uploaded package for an approved client install or an administrator review.
   *
   * @param pluginId catalog entry UUID
   * @param approvedOnly whether only an approved entry may be downloaded
   * @return the package bytes and download metadata
   */
  private byte[] artifactContent(PluginArtifact artifact) {
    if (artifact.getObjectKey() != null) {
      if (storage == null) {
        throw new ApiException(
            HttpStatus.SERVICE_UNAVAILABLE, "PLUGIN_STORAGE_UNAVAILABLE", "插件包存储不可用");
      }
      try {
        return storage.get(artifact.getObjectKey());
      } catch (PluginArtifactStorageException failure) {
        LOG.warn("plugin artifact: reading {} from MinIO failed", artifact.getObjectKey(), failure);
        throw new ApiException(
            HttpStatus.BAD_GATEWAY, "PLUGIN_STORAGE_UNAVAILABLE", "插件包存储不可用");
      }
    }
    if (artifact.getContent() != null) {
      return Base64.getDecoder().decode(artifact.getContent());
    }
    throw new ApiException(HttpStatus.NOT_FOUND, "PLUGIN_ARTIFACT_NOT_FOUND", "插件包不存在");
  }

  @Transactional
  public PluginArtifactContent pluginArtifact(UUID pluginId, boolean approvedOnly) {
    PluginCatalogEntry entry = requirePlugin(pluginId);
    if (approvedOnly && entry.getStatus() != PluginStatus.APPROVED) {
      throw new ApiException(
          HttpStatus.NOT_FOUND, "PLUGIN_ARTIFACT_NOT_FOUND", "插件包不存在");
    }
    PluginArtifact artifact =
        artifacts
            .findByPluginId(pluginId)
            .orElseThrow(
                () ->
                    new ApiException(
                        HttpStatus.NOT_FOUND, "PLUGIN_ARTIFACT_NOT_FOUND", "插件包不存在"));
    byte[] content = artifactContent(artifact);
    if (approvedOnly) {
      plugins.incrementDownloads(pluginId);
    }
    return new PluginArtifactContent(
        artifact.getFilename(),
        artifact.getContentType(),
        content,
        artifact.getSha256(),
        distributionSigner.signBase64(content));
  }

  /**
   * Public key clients pin for update-feed and plugin-artifact verification.
   *
   * @return signing algorithm and Base64 Ed25519 public key
   */
  public Map<String, String> distributionPublicKey() {
    return Map.of("algorithm", "Ed25519", "publicKey", distributionSigner.publicKeyBase64());
  }

  /**
   * Builds the plugin-market index published to DSH clients.
   *
   * @return index document in the DSH plugin-market format
   */
  @Transactional(readOnly = true)
  public Map<String, Object> pluginIndex() {
    List<PluginCatalogEntry> approved =
        plugins.findByStatusOrderByCreatedAtDesc(PluginStatus.APPROVED);
    Map<String, List<PluginCatalogEntry>> byName =
        approved.stream()
            // Uploaded tarballs install through the client policy, not the npm/Git market index.
            .filter(entry -> artifacts.findByPluginId(entry.getId()).isEmpty())
            .collect(
                Collectors.groupingBy(
                    PluginCatalogEntry::getName,
                    LinkedHashMap::new,
                    Collectors.toList()));
    List<Map<String, Object>> entries = new ArrayList<>();
    for (Map.Entry<String, List<PluginCatalogEntry>> group : byName.entrySet()) {
      List<PluginCatalogEntry> versions = group.getValue();
      Map<String, Object> plugin = new LinkedHashMap<>();
      plugin.put("name", group.getKey());
      PluginCatalogEntry latest = versions.get(0);
      plugin.put("title", localized(blankTo(latest.getTitle(), latest.getName())));
      if (latest.getDescription() != null && !latest.getDescription().isBlank()) {
        plugin.put("description", localized(latest.getDescription()));
      }
      if (latest.getIcon() != null
          && (latest.getIcon().startsWith("https://") || latest.getIcon().startsWith("data:"))) {
        plugin.put("icon", latest.getIcon());
      }
      plugin.put("author", "企业管理员");
      plugin.put("metadata", Map.of("labels", List.of("enterprise")));
      plugin.put("visibility", latest.getVisibility());
      plugin.put("distribution", latest.getDistribution());
      plugin.put("dist-tags", Map.of("latest", latest.getVersion()));
      List<Map<String, Object>> versionRows = new ArrayList<>();
      for (PluginCatalogEntry entry : versions) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("version", entry.getVersion());
        row.put("publishTimestamp", entry.getCreatedAt().getEpochSecond());
        row.put("source", Map.of("type", "npm"));
        row.put("engines", Map.of("dsh", "*"));
        row.put("visibility", entry.getVisibility());
        row.put("distribution", entry.getDistribution());
        versionRows.add(row);
      }
      plugin.put("versions", versionRows);
      entries.add(plugin);
    }
    Map<String, Object> document = new LinkedHashMap<>();
    document.put("format", 1);
    document.put("title", localizedMap("企业私有市场", "Enterprise Market"));
    document.put("description", localizedMap("管理员审核与签名的企业插件", "Administrator-reviewed enterprise plugins"));
    document.put(
        "metadata",
        Map.of(
            "labels",
            Map.of("enterprise", Map.of("title", localizedMap("企业", "Enterprise"))),
            "sortKeys",
            Map.of(
                "published",
                Map.of(
                    "title", localizedMap("发布时间", "Published"),
                    "order", "desc"))));
    document.put("plugins", entries);
    return document;
  }

  /**
   * Builds a UTF-8 CSV of usage totals, daily rows, models, and departments.
   *
   * @param days number of days to include
   * @return CSV text with a spreadsheet byte-order mark
   */
  @Transactional(readOnly = true)
  public String usageCsv(int days) {
    UsageResponse report = usage(days);
    UsageSummary summary = report.summary();
    StringBuilder csv = new StringBuilder("\uFEFF");
    csv.append("summary,inputTokens,outputTokens,tokens,requests,cost\n");
    csv.append("total,")
        .append(summary.inputTokens())
        .append(',')
        .append(summary.outputTokens())
        .append(',')
        .append(summary.tokens())
        .append(',')
        .append(summary.requests())
        .append(',')
        .append(summary.cost())
        .append('\n');
    csv.append("\ndate,inputTokens,outputTokens,requests,cost\n");
    for (DailyUsage day : report.days()) {
      csv.append(day.date())
          .append(',')
          .append(day.inputTokens())
          .append(',')
          .append(day.outputTokens())
          .append(',')
          .append(day.requests())
          .append(',')
          .append(day.cost())
          .append('\n');
    }
    csv.append("\nmodel,inputTokens,outputTokens,tokens,requests,cost\n");
    for (ModelUsage model : report.models()) {
      csv.append(csvField(model.model()))
          .append(',')
          .append(model.inputTokens())
          .append(',')
          .append(model.outputTokens())
          .append(',')
          .append(model.tokens())
          .append(',')
          .append(model.requests())
          .append(',')
          .append(model.cost())
          .append('\n');
    }
    csv.append("\ndepartment,tokens,requests,cost,members\n");
    for (DepartmentUsage department : report.departments()) {
      csv.append(csvField(department.department()))
          .append(',')
          .append(department.tokens())
          .append(',')
          .append(department.requests())
          .append(',')
          .append(department.cost())
          .append(',')
          .append(department.members())
          .append('\n');
    }
    return csv.toString();
  }

  private static String csvField(String value) {
    if (value == null) {
      return "";
    }
    return value.indexOf(',') < 0 && value.indexOf('"') < 0 && value.indexOf('\n') < 0
        ? value
        : '"' + value.replace("\"", "\"\"") + '"';
  }

  /**
   * Aggregates the signed-in user's server-side usage into today, this month, and daily/model
   * buckets for the requested window.
   *
   * @param userId account UUID from the token subject
   * @param days number of daily buckets to include (clamped to 1-31)
   * @return authoritative usage summary
   */
  @Transactional(readOnly = true)
  public ClientUsageSummary clientUsageSummary(UUID userId, int days) {
    requireUser(userId);
    int windowDays = Math.max(1, Math.min(31, days));
    LocalDate today = LocalDate.now(zone);
    LocalDate windowStart = today.minusDays(windowDays - 1L);
    LocalDate monthStart = today.withDayOfMonth(1);
    LocalDate queryStart = windowStart.isBefore(monthStart) ? windowStart : monthStart;
    List<UsageDaily> rows =
        usage.findByUserIdAndUsageDateGreaterThanEqualOrderByUsageDateDesc(userId, queryStart);
    long todayTokens = 0;
    long monthTokens = 0;
    long monthRequests = 0;
    Map<String, long[]> modelTotals = new LinkedHashMap<>();
    Map<LocalDate, long[]> dayTotals = new LinkedHashMap<>();
    for (UsageDaily row : rows) {
      LocalDate date = row.getUsageDate();
      if (date == null || date.isAfter(today)) {
        continue;
      }
      long tokens = row.getInputTokens() + row.getOutputTokens();
      long requests = row.getRequests();
      if (date.equals(today)) {
        todayTokens += tokens;
      }
      if (!date.isBefore(monthStart)) {
        monthTokens += tokens;
        monthRequests += requests;
        long[] model = modelTotals.computeIfAbsent(row.getModel(), ignored -> new long[2]);
        model[0] += tokens;
        model[1] += requests;
      }
      if (!date.isBefore(windowStart)) {
        long[] day = dayTotals.computeIfAbsent(date, ignored -> new long[2]);
        day[0] += tokens;
        day[1] += requests;
      }
    }
    List<ClientUsageModel> models = modelTotals.entrySet().stream()
        .map(entry -> new ClientUsageModel(entry.getKey(), entry.getValue()[0], entry.getValue()[1]))
        .sorted((left, right) -> Long.compare(right.tokens(), left.tokens()))
        .toList();
    List<ClientUsageDay> dayRows = new java.util.ArrayList<>();
    for (int offset = 0; offset < windowDays; offset++) {
      LocalDate date = windowStart.plusDays(offset);
      long[] totals = dayTotals.getOrDefault(date, new long[2]);
      dayRows.add(new ClientUsageDay(date.toString(), totals[0], totals[1]));
    }
    return new ClientUsageSummary(todayTokens, monthTokens, monthRequests, models, dayRows);
  }

  private static String providerProtocol(EnterpriseConfig policy, String providerId) {
    if (providerId == null) {
      return "anthropic";
    }
    return policy.providers().stream()
        .filter(provider -> provider.id().equals(providerId))
        .map(EnterpriseConfig.ModelProvider::protocol)
        .filter(protocol -> protocol != null && !protocol.isBlank())
        .findFirst()
        .orElse("anthropic");
  }

  /**
   * Builds the signed-in client's effective configuration.
   *
   * @param userId account UUID from the token subject
   * @param deviceId installation identifier used to evaluate the update rollout, when reported
   * @return client configuration
   */
  @Transactional(readOnly = true)
  public ClientConfigResponse clientConfig(UUID userId, String deviceId) {
    User user = requireUser(userId);
    EnterpriseConfig policy = config();
    PolicyGroup group = policyGroupFor(policy, user.getDepartment());
    ClientPolicy effectivePolicy = effectivePolicy(policy.clientPolicy(), group);
    UsageTotals used = currentMonthUsageByUser().getOrDefault(userId, UsageTotals.EMPTY);
    EffectiveQuota quota = effectiveQuota(user, policy, used);
    ClientDevice device =
        deviceId == null || deviceId.isBlank()
            ? null
            : devices.findByUserIdAndDeviceId(userId, deviceId).orElse(null);
    String target = device == null ? "" : targetForDevice(device.getPlatform(), device.getArch());
    UpdateChannel channel = updateChannel(policy, effectivePolicy, target);
    ModelSelection selection = modelSelection(policy, user.getDepartment());
    Instant lastSeenAt = device == null ? null : device.getLastSeenAt();
    boolean deviceRevoked = device != null && device.getRevokedAt() != null;
    List<ClientRelease> updateHistory =
        releases.findAllByOrderByCreatedAtDesc().stream()
            .filter(
                release ->
                    release.getChannel().equalsIgnoreCase(channel.channel())
                        && releaseMatchesTarget(release, target))
            .limit(5)
            .map(EnterpriseService::clientRelease)
            .toList();
    List<EnterpriseDtos.ClientModel> clientModels =
        selection.models().stream()
            .map(
                model ->
                    new EnterpriseDtos.ClientModel(
                        model.id(),
                        model.name(),
                        model.providerId(),
                        model.provider(),
                        model.capabilities() == null ? List.of() : model.capabilities(),
                        model.enabled(),
                        model.contextWindow(),
                        model.inputPrice(),
                        model.outputPrice(),
                        providerProtocol(policy, model.providerId())))
            .toList();
    return new ClientConfigResponse(
        policy.system().orgName(),
        clientModels,
        selection.defaultModel(),
        policy.reasoningEffort(),
        effectivePolicy,
        new ClientUpdate(
            channel.channel(),
            channel.version(),
            channel.target(),
            channel.rolloutPercent(),
            channel.mandatory(),
            channel.paused(),
            channel.publishedAt(),
            channel.deadline(),
            channelNotesSummary(channel),
            channel.releaseNotes() == null ? List.of() : channel.releaseNotes(),
            updateEligible(deviceId, channel),
            channel.allowDowngrade(),
            channelRollbackReason(channel)),
        quota.monthlyTokens(),
        quota.monthlyCost(),
        quota.usedTokens(),
        quota.usedCost(),
        quota.overLimit(),
        quota.overLimitAction(),
        quota.degradeModel(),
        policy.system().allowCustomModels(),
        indexUrl(),
        policyVersion(policy),
        clientPlugins(policy, user.getDepartment()),
        user.getDepartment() == null ? "" : user.getDepartment(),
        user.getTeam() == null ? "" : user.getTeam(),
        List.copyOf(user.getRoles()),
        user.getDshInstance() == null ? "" : user.getDshInstance(),
        lastSeenAt,
        policy.system().diagnosticsUpload(),
        updateHistory,
        clientUsageSummary(userId, 7),
        distributionSigner.publicKeyBase64(),
        deviceRevoked,
        toolPolicy(policy, user.getDepartment()));
  }

  /**
   * Resolves the effective tool visibility for one department.
   *
   * @param policy normalized enterprise policy
   * @param department signed-in account's department, when assigned
   * @return allowed and denied tool names; both empty means every tool stays available
   */
  private static EnterpriseDtos.ToolPolicy toolPolicy(EnterpriseConfig policy, String department) {
    List<EnterpriseConfig.ToolScope> scopes = policy.toolScopes();
    if (scopes == null || scopes.isEmpty()) {
      return new EnterpriseDtos.ToolPolicy(List.of(), List.of());
    }
    EnterpriseConfig.ToolScope selected = null;
    if (department != null && !department.isBlank()) {
      String name = department.trim();
      selected =
          scopes.stream()
              .filter(scope -> scope.scope().equalsIgnoreCase(name))
              .findFirst()
              .orElse(null);
    }
    if (selected == null) {
      selected =
          scopes.stream()
              .filter(scope -> scope.scope().equalsIgnoreCase("ALL"))
              .findFirst()
              .orElse(null);
    }
    if (selected == null) {
      return new EnterpriseDtos.ToolPolicy(List.of(), List.of());
    }
    return new EnterpriseDtos.ToolPolicy(
        selected.allowed() == null ? List.of() : selected.allowed(),
        selected.denied() == null ? List.of() : selected.denied());
  }

  /**
   * Returns whether the deployment requires every signed-in account to enroll a second factor.
   *
   * @return true when the enterprise policy mandates MFA
   */
  @Transactional(readOnly = true)
  public boolean mfaRequired() {
    return config().system().mfaRequired();
  }

  /**
   * Renders the deployment bundle for one account's dedicated Host: the cordis patch, an ingress
   * snippet, and the operator steps that bind the Host to this account.
   *
   * @param userId account UUID
   * @return the rendered deployment bundle
   */
  @Transactional(readOnly = true)
  public EnterpriseDtos.ProvisionBundle provisionBundle(UUID userId) {
    User user = requireUser(userId);
    String instance = user.getDshInstance();
    if (instance == null || instance.isBlank()) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "INSTANCE_NOT_CONFIGURED", "请先为该账号配置 DSH 实例标识");
    }
    String hostUrl = user.getHostUrl();
    if (hostUrl == null || hostUrl.isBlank()) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "HOST_URL_NOT_CONFIGURED", "请先为该账号配置 Host URL");
    }
    String base = hostUrl.endsWith("/") ? hostUrl.substring(0, hostUrl.length() - 1) : hostUrl;
    String issuer = properties.issuer();
    String redirectUri = base + "/auth/callback";
    boolean loopback = base.startsWith("http://localhost") || base.startsWith("http://127.0.0.1");
    String pluginIndexUrl = issuer + "/api/enterprise/plugin-market/index.json";
    String gatewayBaseUrl = issuer + "/api/enterprise/llm";
    String expectedSubject = user.getId().toString();
    String cordisPatch =
        """
        # Dedicated Host patch for %s (%s)
        - id: authentication-token
          disabled: true
        - id: remote-connection
          disabled: true
        - id: deepseek-account
          disabled: true
        - id: llm-deepseek-account
          disabled: true
        - id: ui-settings-account
          disabled: true
        - id: ui-account-notifications
          disabled: true
        - insert:
            - id: enterprise-auth
              name: '@deepseek-ai/dsh-enterprise-auth'
              config:
                issuer: "%s"
                clientId: "dsh-web"
                clientSecret: "${DSH_OIDC_CLIENT_SECRET}"
                redirectUri: "%s"
                cookieMaxAgeDays: 30
                audience: "%s"
                expectedSubject: "%s"
                allowLoopbackHttp: %s
            - id: enterprise-settings
              name: '@deepseek-ai/dsh-client-ui-settings-enterprise'
              config:
                pollIntervalMs: 60000
                requestTimeoutMs: 10000
                publishPluginIndex: true
        - id: plugin-market
          name: '@deepseek-ai/dsh-plugin-market'
          config:
            indexes:
              - "%s"
        - id: llm-deepseek
          name: '@deepseek-ai/dsh-llm-deepseek-api-key'
          config:
            baseURL: "%s"
            apiKeyEnv: DSH_ENTERPRISE_GATEWAY_TOKEN
        """
            .formatted(
                user.getUsername(),
                instance,
                issuer,
                redirectUri,
                instance,
                expectedSubject,
                loopback,
                pluginIndexUrl,
                gatewayBaseUrl);
    String nginxSnippet =
        """
        # Replace the upstream port with this Host's listener.
        server {
          listen 443 ssl;
          server_name %s;
          location / {
            proxy_pass http://127.0.0.1:3080;
            proxy_set_header Host $host;
            proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
            proxy_set_header X-Forwarded-Proto $scheme;
          }
        }
        """
            .formatted(hostUrl.replaceFirst("^https?://", "").replaceFirst("/.*$", ""));
    List<String> steps =
        List.of(
            "为账号创建专属 Host profile，并写入上面的 cordisPatch",
            "通过环境变量 DSH_OIDC_CLIENT_SECRET 提供 dsh-web 客户端密钥",
            "按 nginxSnippet 配置入口，并将回调地址 " + redirectUri + " 加入 DSH_OIDC_REDIRECT_URIS",
            "启动 Host，确认管理端出现该账号的在线心跳",
            "使用该账号登录客户端，企业页应显示已绑定实例");
    return new EnterpriseDtos.ProvisionBundle(
        user.getId(),
        user.getUsername(),
        user.getDisplayName(),
        instance,
        hostUrl,
        expectedSubject,
        issuer,
        redirectUri,
        pluginIndexUrl,
        gatewayBaseUrl,
        cordisPatch,
        nginxSnippet,
        steps);
  }

  /**
   * Stores one sanitized diagnostics report from a signed-in client.
   *
   * @param userId reporting account UUID
   * @param request diagnostics payload
   * @return the stored report
   */
  @Transactional
  public DiagnosticRow reportDiagnostic(UUID userId, DiagnosticReportRequest request) {
    User user = requireUser(userId);
    String kind =
        request.kind() == null || request.kind().isBlank()
            ? "manual"
            : request.kind().trim().toLowerCase(Locale.ROOT);
    if (kind.length() > 40) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "DIAGNOSTIC_KIND_INVALID", "诊断类型过长");
    }
    String message = bounded(request.message(), 2000, "诊断消息过长");
    String detail = bounded(request.detail(), 64 * 1024, "诊断详情过大");
    ClientDiagnostic row = new ClientDiagnostic();
    row.setUserId(userId);
    row.setDeviceId(trimToNull(request.deviceId(), 200));
    row.setDeviceName(trimToNull(request.deviceName(), 200));
    row.setPlatform(trimToNull(request.platform(), 40));
    row.setArch(trimToNull(request.arch(), 40));
    row.setAppVersion(trimToNull(request.appVersion(), 80));
    row.setKind(kind);
    row.setMessage(message);
    row.setDetail(detail);
    row.setCreatedAt(Instant.now());
    return diagnosticRow(diagnostics.save(row), user);
  }

  /**
   * Lists diagnostics reports newest first, optionally matching account text.
   *
   * @param query account or device text filter, empty for all reports
   * @param page zero-based page index
   * @param size page size
   * @return one page of reports
   */
  @Transactional(readOnly = true)
  public com.dsh.auth.web.PageResponse<DiagnosticRow> diagnostics(
      String query, int page, int size) {
    PageRequest pageable = PageRequest.of(Math.max(0, page), Math.max(1, Math.min(100, size)));
    String needle = query == null ? "" : query.trim();
    org.springframework.data.domain.Page<ClientDiagnostic> found;
    if (needle.isEmpty()) {
      found = diagnostics.findAllByOrderByCreatedAtDesc(pageable);
    } else {
      List<UUID> matchingUsers =
          users.findAllByOrderByUsernameAsc().stream()
              .filter(
                  user ->
                      user.getUsername().toLowerCase(Locale.ROOT).contains(needle.toLowerCase(Locale.ROOT))
                          || user.getDisplayName()
                              .toLowerCase(Locale.ROOT)
                              .contains(needle.toLowerCase(Locale.ROOT)))
              .map(User::getId)
              .toList();
      if (matchingUsers.isEmpty()) {
        return new com.dsh.auth.web.PageResponse<>(List.of(), 0, pageable.getPageNumber(), pageable.getPageSize());
      }
      found = diagnostics.findByUserIdInOrderByCreatedAtDesc(matchingUsers, pageable);
    }
    Map<UUID, User> byId = new HashMap<>();
    for (User user : users.findAllById(found.getContent().stream().map(ClientDiagnostic::getUserId).distinct().toList())) {
      byId.put(user.getId(), user);
    }
    List<DiagnosticRow> rows =
        found.getContent().stream()
            .map(row -> diagnosticRow(row, byId.get(row.getUserId())))
            .toList();
    return new com.dsh.auth.web.PageResponse<>(
        rows, found.getTotalElements(), pageable.getPageNumber(), pageable.getPageSize());
  }

  /**
   * Deletes one stored diagnostics report.
   *
   * @param id report UUID
   */
  @Transactional
  public void deleteDiagnostic(UUID id) {
    ClientDiagnostic row =
        diagnostics
            .findById(id)
            .orElseThrow(
                () -> new ApiException(HttpStatus.NOT_FOUND, "DIAGNOSTIC_NOT_FOUND", "诊断记录不存在"));
    diagnostics.delete(row);
  }

  /**
   * Marks one client installation revoked or admitted again.
   *
   * @param actor administrator performing the change
   * @param userId account owning the installation
   * @param deviceId installation identifier
   * @param revoked whether the installation is revoked
   */
  @Transactional
  public void setDeviceRevoked(String actor, UUID userId, String deviceId, boolean revoked) {
    User user = requireUser(userId);
    ClientDevice device =
        devices
            .findByUserIdAndDeviceId(userId, deviceId)
            .orElseThrow(
                () -> new ApiException(HttpStatus.NOT_FOUND, "DEVICE_NOT_FOUND", "客户端安装记录不存在"));
    device.setRevokedAt(revoked ? Instant.now() : null);
    devices.save(device);
    audit.record(
        actor,
        revoked ? AuditAction.CLIENT_DEVICE_REVOKED : AuditAction.CLIENT_DEVICE_RESTORED,
        "CLIENT_DEVICE",
        deviceId,
        AuditOutcome.SUCCESS,
        "user=" + user.getUsername());
  }

  private static DiagnosticRow diagnosticRow(ClientDiagnostic row, User user) {
    return new DiagnosticRow(
        row.getId(),
        row.getUserId(),
        user == null ? "" : user.getUsername(),
        user == null ? "" : user.getDisplayName(),
        row.getDeviceId() == null ? "" : row.getDeviceId(),
        row.getDeviceName() == null ? "" : row.getDeviceName(),
        row.getPlatform() == null ? "" : row.getPlatform(),
        row.getArch() == null ? "" : row.getArch(),
        row.getAppVersion() == null ? "" : row.getAppVersion(),
        row.getKind(),
        row.getMessage() == null ? "" : row.getMessage(),
        row.getDetail() == null ? "" : row.getDetail(),
        row.getCreatedAt());
  }

  private static String bounded(String value, int max, String message) {
    if (value == null) {
      return "";
    }
    if (value.length() > max) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "DIAGNOSTIC_PAYLOAD_TOO_LARGE", message);
    }
    return value;
  }

  private static String trimToNull(String value, int max) {
    if (value == null) {
      return null;
    }
    String trimmed = value.trim();
    if (trimmed.isEmpty()) {
      return null;
    }
    return trimmed.length() > max ? trimmed.substring(0, max) : trimmed;
  }

  /** @param release - recorded release @return its client-facing history row */
  private static ClientRelease clientRelease(UpdateRelease release) {
    return new ClientRelease(
        release.getChannel(),
        release.getVersion(),
        release.getPublishedAt(),
        releaseNotesSummary(release),
        splitLines(release.getReleaseNotes()),
        releaseRollbackReason(release));
  }

  /** @param version - release version @param notes - stored short note @return reason from legacy prefixed notes */
  private static String legacyRollbackReason(String version, String notes) {
    if (notes == null || version == null) return "";
    String prefix = "回滚到 " + version + " · ";
    return notes.startsWith(prefix) ? notes.substring(prefix.length()).trim() : "";
  }

  /** @param release - recorded release @return explicit rollback reason, or the legacy prefixed reason */
  private static String releaseRollbackReason(UpdateRelease release) {
    if (release.getRollbackReason() != null && !release.getRollbackReason().isBlank()) {
      return release.getRollbackReason().trim();
    }
    return legacyRollbackReason(release.getVersion(), release.getNotes());
  }

  /** @param release - recorded release @return original short release note without legacy rollback detail */
  private static String releaseNotesSummary(UpdateRelease release) {
    String notes = release.getNotes() == null ? "" : release.getNotes().trim();
    if (release.getRollbackReason() != null && !release.getRollbackReason().isBlank()) return notes;
    return legacyRollbackReason(release.getVersion(), release.getNotes()).isEmpty() ? notes : "";
  }

  /** @param update - channel release @return explicit rollback reason, or the legacy prefixed reason */
  private static String channelRollbackReason(UpdateChannel update) {
    if (!update.allowDowngrade()) return "";
    if (update.rollbackReason() != null && !update.rollbackReason().isBlank()) {
      return update.rollbackReason().trim();
    }
    return legacyRollbackReason(update.version(), update.notes());
  }

  /** @param update - channel release @return original short release note without legacy rollback detail */
  private static String channelNotesSummary(UpdateChannel update) {
    String notes = update.notes() == null ? "" : update.notes().trim();
    if (update.rollbackReason() != null && !update.rollbackReason().isBlank()) return notes;
    return update.allowDowngrade() && !legacyRollbackReason(update.version(), update.notes()).isEmpty()
        ? ""
        : notes;
  }

  /**
   * Resolve the allowance of one account: its explicit quota, else its department quota, else the default.
   *
   * @param user signed-in account
   * @param policy normalized enterprise policy
   * @param used this month's usage of the account
   * @return the effective allowance and whether it is exhausted
   */
  private EffectiveQuota effectiveQuota(User user, EnterpriseConfig policy, UsageTotals used) {
    UserQuota saved = quotas.findById(user.getId()).orElse(null);
    OrgQuota orgQuota =
        user.getDepartment() == null ? null : orgQuotas.findById(user.getDepartment()).orElse(null);
    long monthlyTokens =
        saved != null
            ? saved.getMonthlyTokens()
            : orgQuota != null
                ? orgQuota.getMonthlyTokens()
                : policy.quotaDefaults().monthlyTokens();
    BigDecimal monthlyCost =
        saved != null
            ? saved.getMonthlyCost()
            : orgQuota != null
                ? orgQuota.getMonthlyCost()
                : policy.quotaDefaults().monthlyCost();
    String overLimitAction =
        saved == null && orgQuota != null
            ? orgQuota.getOverLimitAction()
            : policy.quotaDefaults().overLimitAction();
    String degradeModel =
        saved == null && orgQuota != null
            ? blankTo(orgQuota.getDegradeModel(), "")
            : policy.quotaDefaults().degradeModel();
    boolean overLimit = quotaOverLimit(used, monthlyTokens, monthlyCost);
    return new EffectiveQuota(
        monthlyTokens, monthlyCost, overLimitAction, degradeModel, used.tokens(), used.cost(), overLimit);
  }

  /**
   * Approved enterprise plugins visible to one department, newest approved version per package.
   *
   * @param policy normalized enterprise policy
   * @param department reporting account's department, when assigned
   * @return plugin distribution records in catalog order
   */
  private List<EnterpriseDtos.ClientPlugin> clientPlugins(
      EnterpriseConfig policy, String department) {
    Map<String, Integer> installCounts = pluginInstallCounts();
    Map<String, Long> downloadCounts = pluginDownloadCounts();
    Map<String, Long> callCounts = pluginCallCounts();
    return plugins.findByStatusOrderByCreatedAtDesc(PluginStatus.APPROVED).stream()
        .filter(plugin -> pluginVisible(plugin.getVisibility(), department))
        .collect(
            Collectors.toMap(
                PluginCatalogEntry::getName,
                Function.identity(),
                (newest, older) -> newest,
                LinkedHashMap::new))
        .values().stream()
        .map(
            plugin -> {
              PluginArtifact artifact = artifacts.findByPluginId(plugin.getId()).orElse(null);
              return new EnterpriseDtos.ClientPlugin(
                  plugin.getName(),
                  blankTo(plugin.getTitle(), plugin.getName()),
                  plugin.getDescription() == null ? "" : plugin.getDescription(),
                  pluginAuthor(plugin),
                  plugin.getVersion(),
                  pluginSpec(plugin),
                  plugin.getDistribution(),
                  artifact == null ? "" : artifact.getSha256(),
                  artifact == null ? "" : distributionSigner.signBase64(artifactContent(artifact)),
                  installCounts.getOrDefault(plugin.getName(), 0),
                  downloadCounts.getOrDefault(plugin.getName(), 0L),
                  callCounts.getOrDefault(plugin.getName(), 0L));
            })
        .toList();
  }

  /**
   * Resolves the author shown for one catalog entry: the submitting account's display name when
   * available, otherwise its account name; empty for administrator-created entries.
   *
   * @param plugin catalog entry
   * @return display author, or empty when no submitting account is recorded
   */
  private String pluginAuthor(PluginCatalogEntry plugin) {
    String submittedBy = plugin.getSubmittedBy();
    if (submittedBy == null || submittedBy.isBlank()) return "";
    String account = submittedBy.trim();
    return users
        .findByUsername(account)
        .map(User::getDisplayName)
        .filter(name -> name != null && !name.isBlank())
        .orElse(account);
  }

  /** Whether a catalog entry's visibility scope includes the department; `ALL` includes every department. */
  private static boolean pluginVisible(String visibility, String department) {
    if (visibility == null || visibility.isBlank() || visibility.equalsIgnoreCase("ALL")) {
      return true;
    }
    return department != null && visibility.trim().equalsIgnoreCase(department.trim());
  }

  /** Models visible to one department and the default applied there. */
  private record ModelSelection(List<ModelEntry> models, String defaultModel) {}

  /**
   * Applies the first matching department scope, then the `ALL` scope, then every enabled model.
   *
   * @param policy normalized enterprise policy
   * @param department reporting account's department, when assigned
   * @return visible models in catalog order and the effective default
   */
  private static ModelSelection modelSelection(EnterpriseConfig policy, String department) {
    ModelScope scope =
        policy.modelScopes().stream()
            .filter(
                candidate ->
                    department != null
                        && !candidate.scope().equalsIgnoreCase("ALL")
                        && candidate.scope().equalsIgnoreCase(department))
            .findFirst()
            .or(
                () ->
                    policy.modelScopes().stream()
                        .filter(candidate -> candidate.scope().equalsIgnoreCase("ALL"))
                        .findFirst())
            .orElse(null);
    List<ModelEntry> enabled = policy.models().stream().filter(ModelEntry::enabled).toList();
    List<ModelEntry> visible =
        scope == null || scope.modelIds().isEmpty()
            ? enabled
            : enabled.stream().filter(model -> scope.modelIds().contains(model.id())).toList();
    if (visible.isEmpty()) {
      visible = enabled;
    }
    String candidate =
        scope != null && !scope.defaultModel().isBlank()
            ? scope.defaultModel()
            : policy.defaultModel();
    String effectiveDefault =
        visible.stream().anyMatch(model -> model.id().equals(candidate))
            ? candidate
            : visible.isEmpty() ? policy.defaultModel() : visible.get(0).id();
    return new ModelSelection(visible, effectiveDefault);
  }

  /**
   * Returns the current policy version clients acknowledge in their heartbeats.
   *
   * @return short content digest of the normalized policy
   */
  @Transactional(readOnly = true)
  public String policyVersion() {
    return policyVersion(config());
  }

  private String policyVersion(EnterpriseConfig policy) {
    try {
      byte[] digest =
          MessageDigest.getInstance("SHA-256").digest(objectMapper.writeValueAsBytes(policy));
      return HexFormat.of().formatHex(digest, 0, 8);
    } catch (JsonProcessingException failure) {
      throw new ApiException(
          HttpStatus.INTERNAL_SERVER_ERROR, "CONFIG_UNREADABLE", "企业配置无法生成版本");
    } catch (NoSuchAlgorithmException failure) {
      throw new IllegalStateException("SHA-256 is provided by every Java platform", failure);
    }
  }

  /**
   * Records a client usage report.
   *
   * @param userId reporting account UUID
   * @param request usage fields
   */
  @Transactional
  public void reportUsage(UUID userId, UsageReportRequest request) {
    User user = requireUser(userId);
    String modelId = request.model().trim();
    EnterpriseConfig policy = config();
    // Catalog models are metered by the server-side gateway; a DSH Host report would double count
    // the same calls. Non-catalog local/custom models still rely on client reports.
    if ("dsh-host".equalsIgnoreCase(blankTo(request.source(), "")) && isCatalogModel(policy, modelId)) {
      return;
    }
    UsageDaily row = new UsageDaily();
    row.setUserId(userId);
    row.setModel(modelId);
    row.setUsageDate(request.usageDate() == null ? LocalDate.now(zone) : request.usageDate());
    row.setInputTokens(request.inputTokens());
    row.setOutputTokens(request.outputTokens());
    row.setRequests(request.requests());
    row.setCost(pricedCost(policy, modelId, request));
    row.setSource(blankTo(request.source(), "client"));
    usage.save(row);
    maybeNotifyQuotaExceeded(user, policy);
  }

  /**
   * Records token usage measured by the server-side model gateway. This is the authoritative
   * meter for catalog models: it does not depend on a client reporting the same call.
   *
   * @param userId signed-in account UUID
   * @param modelId effective catalog model that served the request
   * @param inputTokens input tokens reported by the provider
   * @param outputTokens output tokens reported by the provider
   * @param requests completed upstream requests
   */
  @Transactional
  public void recordGatewayUsage(
      UUID userId, String modelId, long inputTokens, long outputTokens, long requests) {
    if (inputTokens < 0 || outputTokens < 0 || requests < 0) {
      return;
    }
    if (inputTokens == 0 && outputTokens == 0 && requests == 0) {
      return;
    }
    User user = requireUser(userId);
    EnterpriseConfig policy = config();
    UsageDaily row = new UsageDaily();
    row.setUserId(userId);
    row.setModel(modelId);
    row.setUsageDate(LocalDate.now(zone));
    row.setInputTokens(inputTokens);
    row.setOutputTokens(outputTokens);
    row.setRequests((int) Math.min(Integer.MAX_VALUE, requests));
    row.setCost(catalogCost(policy, modelId, inputTokens, outputTokens));
    row.setSource("gateway");
    usage.save(row);
    maybeNotifyQuotaExceeded(user, policy);
  }

  private void maybeNotifyQuotaExceeded(User user, EnterpriseConfig policy) {
    if (!policy.system().webhookQuotaAlerts()) {
      return;
    }
    UsageTotals used = currentMonthUsageByUser().getOrDefault(user.getId(), UsageTotals.EMPTY);
    EffectiveQuota quota = effectiveQuota(user, policy, used);
    String alertKey = user.getId() + ":" + LocalDate.now(zone).withDayOfMonth(1);
    if (quota.overLimit() && quotaAlerts.add(alertKey)) {
      notifyWebhook(
          "quota.exceeded",
          user.getUsername() + " " + used.tokens() + " / " + quota.monthlyTokens() + " tokens");
    }
  }

  private static boolean isCatalogModel(EnterpriseConfig policy, String modelId) {
    return policy.models().stream().anyMatch(model -> model.id().equalsIgnoreCase(modelId));
  }

  /**
   * Replaces the cumulative per-day call counts one installation observed for plugin and skill
   * packages. Rows older than the 31-day retention window or dated in the future are ignored.
   *
   * @param userId reporting account UUID
   * @param rows cumulative call counts per device, package, and day
   */
  @Transactional
  public void reportPluginCalls(UUID userId, List<PluginCallUsageRowRequest> rows) {
    requireUser(userId);
    LocalDate today = LocalDate.now(zone);
    LocalDate earliest = today.minusDays(30);
    Instant now = Instant.now();
    for (PluginCallUsageRowRequest row : rows.stream().limit(500).toList()) {
      String deviceId = row.deviceId() == null ? "" : row.deviceId().trim();
      String pluginName = row.pluginName() == null ? "" : row.pluginName().trim();
      LocalDate date = row.usageDate();
      if (deviceId.isEmpty()
          || deviceId.length() > 200
          || pluginName.isEmpty()
          || pluginName.length() > 200
          || date == null
          || date.isAfter(today)
          || date.isBefore(earliest)) {
        continue;
      }
      ClientPluginCall record =
          pluginCalls
              .findByUserIdAndDeviceIdAndPluginNameAndUsageDate(userId, deviceId, pluginName, date)
              .orElseGet(
                  () -> {
                    ClientPluginCall created = new ClientPluginCall();
                    created.setUserId(userId);
                    created.setDeviceId(deviceId);
                    created.setPluginName(pluginName);
                    created.setUsageDate(date);
                    return created;
                  });
      record.setCalls(Math.max(0, row.calls()));
      record.setReportedAt(now);
      pluginCalls.save(record);
    }
  }

  /**
   * Records the local per-model counts one installation observed. Rows older than the 31-day
   * retention window or dated in the future are ignored.
   *
   * @param userId reporting account UUID
   * @param rows local counts per device, day, and model
   */
  @Transactional
  public void reportLocalUsage(UUID userId, List<LocalUsageRowRequest> rows) {
    requireUser(userId);
    LocalDate today = LocalDate.now(zone);
    LocalDate earliest = today.minusDays(30);
    Instant now = Instant.now();
    for (LocalUsageRowRequest row : rows.stream().limit(500).toList()) {
      String deviceId = row.deviceId() == null ? "" : row.deviceId().trim();
      String model = row.model() == null ? "" : row.model().trim();
      LocalDate date = row.usageDate();
      if (deviceId.isEmpty()
          || model.isEmpty()
          || date == null
          || date.isAfter(today)
          || date.isBefore(earliest)) {
        continue;
      }
      CustomModelUsage record =
          localUsage
              .findByUserIdAndDeviceIdAndUsageDateAndModel(userId, deviceId, date, model)
              .orElseGet(
                  () -> {
                    CustomModelUsage created = new CustomModelUsage();
                    created.setId(UUID.randomUUID());
                    created.setUserId(userId);
                    created.setDeviceId(deviceId);
                    created.setUsageDate(date);
                    created.setModel(model);
                    return created;
                  });
      record.setLocalTokens(Math.max(0, row.tokens()));
      record.setLocalRequests(Math.max(0, row.requests()));
      record.setUpdatedAt(now);
      localUsage.save(record);
    }
  }

  /**
   * Compares client-recorded local usage of custom models with what the deployment received.
   *
   * @param windowDays number of days to include, clamped to 1-31
   * @return reconciliation rows and the mismatch count
   */
  @Transactional(readOnly = true)
  public ReconciliationResponse reconciliation(int windowDays) {
    int days = Math.min(Math.max(windowDays, 1), 31);
    LocalDate from = LocalDate.now(zone).minusDays(days - 1L);
    EnterpriseConfig policy = config();
    Set<String> catalogModels =
        policy.models().stream().map(EnterpriseConfig.ModelEntry::id).collect(Collectors.toSet());
    DataScope scope = dataScope();
    Map<UUID, User> visibleUsers =
        users.findAllByOrderByUsernameAsc().stream()
            .filter(user -> visible(scope, user))
            .collect(Collectors.toMap(User::getId, Function.identity(), (left, right) -> left));
    Map<String, String> deviceNames =
        devices.findAllByOrderByLastSeenAtDesc().stream()
            .collect(
                Collectors.toMap(
                    device -> device.getUserId() + ":" + device.getDeviceId(),
                    device ->
                        device.getDeviceName() == null
                            ? device.getDeviceId()
                            : device.getDeviceName(),
                    (left, right) -> left));

    Map<UUID, Map<String, Long>> reported = new LinkedHashMap<>();
    for (UsageDaily row : usage.findByUsageDateGreaterThanEqualOrderByUsageDateDesc(from)) {
      reported
          .computeIfAbsent(row.getUserId(), key -> new LinkedHashMap<>())
          .merge(
              row.getUsageDate() + ":" + row.getModel(),
              row.getInputTokens() + row.getOutputTokens(),
              Long::sum);
    }

    record Mutable(
        UUID userId,
        String model,
        long localTokens,
        Set<String> devices,
        Instant updatedAt) {}
    Map<String, Mutable> grouped = new LinkedHashMap<>();
    for (CustomModelUsage row : localUsage.findByUsageDateGreaterThanEqual(from)) {
      if (!visibleUsers.containsKey(row.getUserId()) || catalogModels.contains(row.getModel())) {
        continue;
      }
      String key = row.getUserId() + ":" + row.getUsageDate() + ":" + row.getModel();
      Mutable current =
          grouped.computeIfAbsent(
              key,
              ignored ->
                  new Mutable(
                      row.getUserId(), row.getModel(), 0, new LinkedHashSet<>(), row.getUpdatedAt()));
      grouped.put(
          key,
          new Mutable(
              current.userId(),
              current.model(),
              current.localTokens() + row.getLocalTokens(),
              mergeDevices(current.devices(), row.getDeviceId()),
              current.updatedAt().isAfter(row.getUpdatedAt())
                  ? current.updatedAt()
                  : row.getUpdatedAt()));
    }

    List<ReconciliationRow> rows = new ArrayList<>();
    for (Map.Entry<String, Mutable> entry : grouped.entrySet()) {
      Mutable value = entry.getValue();
      String[] parts = entry.getKey().split(":");
      LocalDate date = LocalDate.parse(parts[1]);
      User user = visibleUsers.get(value.userId());
      if (user == null) {
        continue;
      }
      long reportedTokens =
          reported.getOrDefault(value.userId(), Map.of()).getOrDefault(date + ":" + value.model(), 0L);
      long difference = Math.abs(value.localTokens() - reportedTokens);
      BigDecimal percent =
          value.localTokens() <= 0
              ? BigDecimal.ZERO
              : BigDecimal.valueOf(difference)
                  .multiply(BigDecimal.valueOf(100))
                  .divide(BigDecimal.valueOf(value.localTokens()), 1, RoundingMode.HALF_UP);
      String status =
          reportedTokens == 0 && value.localTokens() > 0
              ? "MISSING"
              : percent.compareTo(BigDecimal.valueOf(2)) > 0 ? "MISMATCH" : "OK";
      rows.add(
          new ReconciliationRow(
              user.getUsername(),
              user.getDisplayName(),
              value.devices().stream()
                  .map(
                      deviceId ->
                          deviceNames.getOrDefault(
                              value.userId() + ":" + deviceId, deviceId))
                  .collect(Collectors.joining("、")),
              value.model(),
              value.localTokens(),
              reportedTokens,
              percent,
              value.updatedAt(),
              status));
    }
    rows.sort(
        Comparator.comparing((ReconciliationRow row) -> !"OK".equals(row.status()))
            .thenComparing(ReconciliationRow::diffPercent, Comparator.reverseOrder()));
    long mismatches = rows.stream().filter(row -> !"OK".equals(row.status())).count();
    return new ReconciliationResponse(rows, days, mismatches);
  }

  private static Set<String> mergeDevices(Set<String> devices, String device) {
    Set<String> merged = new LinkedHashSet<>(devices);
    merged.add(device);
    return merged;
  }

  /**
   * Price one usage report from the deployment's catalog. Models the catalog does not list keep the
   * cost the client reported.
   *
   * @param policy normalized enterprise policy
   * @param modelId reported model id
   * @param request reported usage counters and client cost
   * @return cost in the deployment's currency
   */
  private static BigDecimal pricedCost(EnterpriseConfig policy, String modelId, UsageReportRequest request) {
    return policy.models().stream()
        .filter(model -> model.id().equalsIgnoreCase(modelId))
        .findFirst()
        .map(
            model ->
                model
                    .inputPrice()
                    .multiply(BigDecimal.valueOf(request.inputTokens()))
                    .add(model.outputPrice().multiply(BigDecimal.valueOf(request.outputTokens())))
                    .divide(MILLION_TOKENS, 4, RoundingMode.HALF_UP))
        .orElse(request.cost());
  }

  private static BigDecimal catalogCost(
      EnterpriseConfig policy, String modelId, long inputTokens, long outputTokens) {
    return policy.models().stream()
        .filter(model -> model.id().equalsIgnoreCase(modelId))
        .findFirst()
        .map(
            model ->
                model
                    .inputPrice()
                    .multiply(BigDecimal.valueOf(inputTokens))
                    .add(model.outputPrice().multiply(BigDecimal.valueOf(outputTokens)))
                    .divide(MILLION_TOKENS, 4, RoundingMode.HALF_UP))
        .orElse(BigDecimal.ZERO);
  }

  private void applyPluginRequest(PluginCatalogEntry entry, PluginRequest request) {
    entry.setName(request.name().trim());
    entry.setTitle(blankTo(request.title(), request.name().trim()));
    entry.setVersion(request.version().trim());
    String spec = request.spec().trim();
    if (entry.getId() != null && artifacts.findByPluginId(entry.getId()).isPresent()) {
      spec = entry.getSpec();
    }
    entry.setSpec(spec);
    entry.setRegistry(blankToNull(request.registry()));
    entry.setDescription(blankToNull(request.description()));
    if (request.detail() != null) {
      entry.setDetail(trimToNull(request.detail(), MAX_PLUGIN_DETAIL_CHARS));
    }
    entry.setIcon(blankToNull(request.icon()));
    entry.setTags(blankToNull(request.tags()));
    entry.setVisibility(normalizedVisibility(request.visibility()));
    entry.setDistribution(normalizedDistribution(request.distribution()));
    entry.setType(parseType(request.type()));
    entry.setStatus(parseStatus(request.status()));
  }

  private static String normalizedVisibility(String value) {
    if (value == null || value.isBlank()) {
      return "ALL";
    }
    String trimmed = value.trim();
    return trimmed.equalsIgnoreCase("ALL") ? "ALL" : trimmed;
  }

  private static String normalizedDistribution(String value) {
    if (value == null || value.isBlank()) {
      return "OPTIONAL";
    }
    String normalized = value.trim().toUpperCase(Locale.ROOT);
    return switch (normalized) {
      case "OPTIONAL", "RECOMMENDED", "REQUIRED" -> normalized;
      default ->
          throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_PLUGIN_DISTRIBUTION", "插件分发级别无效");
    };
  }

  private static PluginType parseType(String value) {
    if (value == null || value.isBlank()) {
      return PluginType.PLUGIN;
    }
    try {
      return PluginType.valueOf(value.trim().toUpperCase(Locale.ROOT));
    } catch (IllegalArgumentException failure) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_PLUGIN_TYPE", "插件类型无效");
    }
  }

  private static PluginStatus parseStatus(String value) {
    if (value == null || value.isBlank()) {
      return PluginStatus.REVIEW;
    }
    try {
      return PluginStatus.valueOf(value.trim().toUpperCase(Locale.ROOT));
    } catch (IllegalArgumentException failure) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_PLUGIN_STATUS", "插件状态无效");
    }
  }

  private PluginResponse pluginResponse(PluginCatalogEntry entry) {
    return pluginResponse(
        entry,
        pluginInstallCounts(),
        pluginDownloadCounts(),
        pluginCallCounts(),
        artifacts.findByPluginId(entry.getId()).orElse(null));
  }

  private PluginResponse pluginResponse(
      PluginCatalogEntry entry,
      Map<String, Integer> installCounts,
      Map<String, Long> downloadCounts,
      Map<String, Long> callCounts,
      PluginArtifact artifact) {
    return new PluginResponse(
        entry.getId(),
        entry.getName(),
        entry.getTitle(),
        entry.getVersion(),
        artifact != null ? pluginArtifactUrl(entry.getId()) : entry.getSpec(),
        entry.getRegistry(),
        entry.getDescription(),
        entry.getDetail(),
        entry.getIcon(),
        entry.getTags(),
        entry.getVisibility(),
        entry.getDistribution(),
        entry.getType().name(),
        entry.getStatus().name(),
        installCounts.getOrDefault(entry.getName(), 0),
        downloadCounts.getOrDefault(entry.getName(), 0L),
        callCounts.getOrDefault(entry.getName(), 0L),
        entry.getCreatedAt(),
        entry.getUpdatedAt(),
        entry.getSubmittedBy(),
        entry.getSubmittedAt(),
        artifact == null ? null : artifact.getSize());
  }

  private PluginCatalogEntry requirePlugin(UUID id) {
    return plugins
        .findById(id)
        .orElseThrow(
            () -> new ApiException(HttpStatus.NOT_FOUND, "PLUGIN_NOT_FOUND", "插件不存在"));
  }

  private User requireUser(UUID userId) {
    return users
        .findById(userId)
        .orElseThrow(
            () -> new ApiException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "用户不存在"));
  }

  private DataScope dataScope() {
    return adminScope.current();
  }

  private static boolean visible(DataScope scope, User user) {
    return scope.visible(user);
  }

  private List<UsageDaily> currentMonthUsage() {
    LocalDate from = LocalDate.now(zone).withDayOfMonth(1);
    return usage.findByUsageDateGreaterThanEqualOrderByUsageDateDesc(from);
  }

  private Map<UUID, UsageTotals> currentMonthUsageByUser() {
    return usageTotalsByUser(currentMonthUsage());
  }

  private static Map<UUID, UsageTotals> usageTotalsByUser(List<UsageDaily> rows) {
    Map<UUID, MutableTotals> totals = new LinkedHashMap<>();
    for (UsageDaily row : rows) {
      totals.computeIfAbsent(row.getUserId(), key -> new MutableTotals()).add(row);
    }
    Map<UUID, UsageTotals> result = new LinkedHashMap<>();
    totals.forEach((userId, value) -> result.put(userId, value.freeze()));
    return result;
  }

  private static UsageSummary summarize(List<UsageDaily> rows) {
    long input = 0;
    long output = 0;
    long requests = 0;
    BigDecimal cost = BigDecimal.ZERO;
    for (UsageDaily row : rows) {
      input += row.getInputTokens();
      output += row.getOutputTokens();
      requests += row.getRequests();
      cost = cost.add(row.getCost());
    }
    return new UsageSummary(input, output, input + output, requests, scaleCost(cost));
  }

  private static List<ModelUsage> summarizeModels(List<UsageDaily> rows) {
    Map<String, MutableTotals> totals = new LinkedHashMap<>();
    for (UsageDaily row : rows) {
      totals.computeIfAbsent(row.getModel(), key -> new MutableTotals()).add(row);
    }
    return totals.entrySet().stream()
        .map(
            entry -> {
              MutableTotals value = entry.getValue();
              return new ModelUsage(
                  entry.getKey(),
                  value.input,
                  value.output,
                  value.input + value.output,
                  value.requests,
                  scaleCost(value.cost));
            })
        .sorted(Comparator.comparingLong(ModelUsage::tokens).reversed())
        .toList();
  }

  private static List<DepartmentUsage> summarizeDepartments(
      List<UsageDaily> rows, Map<UUID, User> userById) {
    Map<String, MutableTotals> totals = new TreeMap<>();
    Map<String, Set<UUID>> members = new TreeMap<>();
    for (UsageDaily row : rows) {
      User user = userById.get(row.getUserId());
      String department =
          user == null ? UNASSIGNED : blankTo(user.getDepartment(), UNASSIGNED);
      totals.computeIfAbsent(department, key -> new MutableTotals()).add(row);
      members.computeIfAbsent(department, key -> new LinkedHashSet<>()).add(row.getUserId());
    }
    return totals.entrySet().stream()
        .map(
            entry -> {
              MutableTotals value = entry.getValue();
              return new DepartmentUsage(
                  entry.getKey(),
                  value.input + value.output,
                  value.requests,
                  scaleCost(value.cost),
                  members.getOrDefault(entry.getKey(), Set.of()).size());
            })
        .toList();
  }

  private List<DailyUsage> summarizeDays(List<UsageDaily> rows, LocalDate from) {
    Map<LocalDate, MutableTotals> totals = new TreeMap<>();
    for (UsageDaily row : rows) {
      totals.computeIfAbsent(row.getUsageDate(), key -> new MutableTotals()).add(row);
    }
    List<DailyUsage> result = new ArrayList<>();
    LocalDate today = LocalDate.now(zone);
    for (LocalDate date = from; !date.isAfter(today); date = date.plusDays(1)) {
      MutableTotals value = totals.get(date);
      if (value == null) {
        result.add(new DailyUsage(date, 0, 0, 0, BigDecimal.ZERO));
      } else {
        result.add(
            new DailyUsage(
                date, value.input, value.output, value.requests, scaleCost(value.cost)));
      }
    }
    return result;
  }

  private static QuotaRow quotaRow(
      User user,
      UserQuota quota,
      OrgQuota orgQuota,
      UsageTotals used,
      QuotaDefaults defaults,
      String mainModel) {
    boolean personal = quota != null;
    boolean department = !personal && orgQuota != null;
    long monthlyTokens =
        personal
            ? quota.getMonthlyTokens()
            : department ? orgQuota.getMonthlyTokens() : defaults.monthlyTokens();
    BigDecimal monthlyCost =
        personal
            ? quota.getMonthlyCost()
            : department ? orgQuota.getMonthlyCost() : defaults.monthlyCost();
    BigDecimal tokenPercent = percent(used.tokens(), monthlyTokens);
    BigDecimal costPercent = percent(used.cost(), monthlyCost);
    return new QuotaRow(
        user.getId(),
        user.getUsername(),
        user.getDisplayName(),
        user.getDepartment(),
        monthlyTokens,
        monthlyCost,
        used.tokens(),
        used.cost(),
        tokenPercent,
        costPercent,
        mainModel,
        personal ? "USER" : department ? "DEPARTMENT" : "DEFAULT");
  }

  private static Map<UUID, String> mainModels(List<UsageDaily> rows) {
    Map<UUID, Map<String, Long>> totals = new LinkedHashMap<>();
    for (UsageDaily row : rows) {
      totals
          .computeIfAbsent(row.getUserId(), key -> new LinkedHashMap<>())
          .merge(row.getModel(), (long) row.getInputTokens() + row.getOutputTokens(), Long::sum);
    }
    Map<UUID, String> result = new LinkedHashMap<>();
    totals.forEach(
        (userId, models) ->
            models.entrySet().stream()
                .max(Map.Entry.comparingByValue())
                .ifPresent(entry -> result.put(userId, entry.getKey())));
    return result;
  }

  private String mainModelFor(UUID userId) {
    List<UsageDaily> rows =
        currentMonthUsage().stream().filter(row -> row.getUserId().equals(userId)).toList();
    return mainModels(rows).getOrDefault(userId, "");
  }

  private static BigDecimal percent(long used, long limit) {
    if (limit <= 0) {
      return BigDecimal.ZERO;
    }
    return BigDecimal.valueOf(used)
        .multiply(BigDecimal.valueOf(100))
        .divide(BigDecimal.valueOf(limit), 1, RoundingMode.HALF_UP);
  }

  private static BigDecimal percent(BigDecimal used, BigDecimal limit) {
    if (limit == null || limit.signum() <= 0) {
      return BigDecimal.ZERO;
    }
    return used.multiply(BigDecimal.valueOf(100)).divide(limit, 1, RoundingMode.HALF_UP);
  }

  private static BigDecimal scaleCost(BigDecimal value) {
    return value == null ? BigDecimal.ZERO : value.setScale(2, RoundingMode.HALF_UP);
  }

  private String indexUrl() {
    String base = properties.issuer().endsWith("/")
        ? properties.issuer().substring(0, properties.issuer().length() - 1)
        : properties.issuer();
    return base + "/api/enterprise/plugin-market/index.json";
  }

  private String pluginArtifactUrl(UUID pluginId) {
    String base = properties.issuer().endsWith("/")
        ? properties.issuer().substring(0, properties.issuer().length() - 1)
        : properties.issuer();
    return base + "/api/enterprise/plugin-artifacts/" + pluginId + "/package.tgz";
  }

  private static String pluginObjectKey(UUID pluginId, String filename) {
    String safe = filename.replaceAll("[^A-Za-z0-9._-]", "_");
    String name = safe.endsWith(".tgz") || safe.endsWith(".tar.gz") ? safe : safe + ".tgz";
    return "plugins/" + pluginId + "/" + name;
  }

  /**
   * Returns the install spec a client uses: the hosted package for an uploaded artifact, otherwise the
   * administrator-entered spec. Stored specs of earlier uploads are normalized at read time.
   *
   * @param entry catalog entry
   * @return exact install spec
   */
  private String pluginSpec(PluginCatalogEntry entry) {
    return artifacts.findByPluginId(entry.getId()).isPresent()
        ? pluginArtifactUrl(entry.getId())
        : entry.getSpec();
  }

  private static String sha256Hex(byte[] content) {
    try {
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(content));
    } catch (NoSuchAlgorithmException failure) {
      throw new IllegalStateException("SHA-256 is provided by every Java platform", failure);
    }
  }

  private static AuditEntryResponse auditResponse(AuditLog entry) {
    return new AuditEntryResponse(
        entry.getId(),
        entry.getActor(),
        entry.getAction(),
        entry.getTargetType(),
        entry.getTargetId(),
        entry.getOutcome(),
        entry.getIpAddress(),
        entry.getDetail(),
        entry.getCreatedAt());
  }

  private static Map<String, String> localized(String value) {
    Map<String, String> text = new LinkedHashMap<>();
    text.put("zh", value);
    text.put("en", value);
    return text;
  }

  private static Map<String, String> localizedMap(String zh, String en) {
    Map<String, String> text = new LinkedHashMap<>();
    text.put("zh", zh);
    text.put("en", en);
    return text;
  }

  private static String blankTo(String value, String fallback) {
    return value == null || value.isBlank() ? fallback : value.trim();
  }

  private static String blankToNull(String value) {
    if (value == null) {
      return null;
    }
    String trimmed = value.trim();
    return trimmed.isEmpty() ? null : trimmed;
  }

  private static final class MutableTotals {
    private long input;
    private long output;
    private long requests;
    private BigDecimal cost = BigDecimal.ZERO;

    private void add(UsageDaily row) {
      input += row.getInputTokens();
      output += row.getOutputTokens();
      requests += row.getRequests();
      cost = cost.add(row.getCost());
    }

    private UsageTotals freeze() {
      return new UsageTotals(input + output, requests, scaleCost(cost));
    }
  }

  private record UsageTotals(long tokens, long requests, BigDecimal cost) {
    private static final UsageTotals EMPTY =
        new UsageTotals(0, 0, BigDecimal.ZERO);
  }

  private record LedgerKey(LocalDate date, UUID userId, String model) {}
}
