package com.dsh.auth.enterprise;

import com.dsh.auth.web.ApiException;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Locale;
import org.springframework.http.HttpStatus;

/**
 * Administrator-managed enterprise policy.
 *
 * <p>One JSON document holds the choices that the admin console edits and the DSH client reads:
 * model providers and catalog, model visibility scopes, update channels, organization settings,
 * client policy, and default quotas.
 *
 * @param providers upstream model providers
 * @param models allowed models
 * @param modelScopes model visibility per organization scope; empty means every enabled model
 * @param defaultModel default model id
 * @param reasoningEffort default reasoning effort
 * @param updates published update channels
 * @param system organization settings
 * @param clientPolicy client rollout policy
 * @param policyGroups department policy overrides; empty means the global client policy applies
 * @param quotaDefaults default monthly quota
 * @param toolScopes allowed and denied tools per organization scope; empty allows every tool
 * @param configVersion monotonic version incremented on every save
 */
public record EnterpriseConfig(
    List<ModelProvider> providers,
    List<ModelEntry> models,
    List<ModelScope> modelScopes,
    String defaultModel,
    String reasoningEffort,
    List<UpdateChannel> updates,
    SystemSettings system,
    ClientPolicy clientPolicy,
    List<PolicyGroup> policyGroups,
    QuotaDefaults quotaDefaults,
    List<ToolScope> toolScopes,
    int configVersion) {

  /**
   * One upstream model provider. Credentials live in the deployment's secret store and are
   * referenced, never copied into this policy.
   *
   * @param id stable identifier referenced by models
   * @param name display name
   * @param endpoint Provider base URL
   * @param credentialRef reference to deployment-owned credentials
   * @param enabled whether clients may use its models
   * @param protocol wire protocol: `anthropic`, `openai-chat`, or `openai-responses`
   */
  public record ModelProvider(
      String id, String name, String endpoint, String credentialRef, boolean enabled, String protocol) {}

  /**
   * One model available to clients.
   *
   * @param id provider model id
   * @param name display name
   * @param providerId provider this model belongs to
   * @param provider display provider label
   * @param capabilities advertised capabilities in display order
   * @param enabled whether clients may select it
   * @param contextWindow context window in tokens
   * @param inputPrice price per million input tokens
   * @param outputPrice price per million output tokens
   */
  public record ModelEntry(
      String id,
      String name,
      String providerId,
      String provider,
      List<String> capabilities,
      boolean enabled,
      int contextWindow,
      BigDecimal inputPrice,
      BigDecimal outputPrice) {}

  /**
   * Model visibility for one organization scope.
   *
   * @param scope `ALL` or a department name
   * @param modelIds model ids visible in this scope; empty means every enabled model
   * @param defaultModel default model for this scope, empty to use the global default
   */
  public record ModelScope(String scope, List<String> modelIds, String defaultModel) {}

  /**
   * One published client update.
   *
   * @param channel update channel
   * @param version version string
   * @param rolloutPercent rollout percentage from 0 to 100
   * @param mandatory whether the update is required
   * @param paused whether rollout is paused
   * @param publishedAt publication date, absent before the administrator publishes
   * @param deadline date by which a required update must be installed, when one is set
   * @param notes short release note
   * @param releaseNotes detailed release items in display order
   * @param target platform target such as {@code win-x64}; empty for a legacy shared release
   * @param supportedSystems operating-system versions this release supports, such as Windows 10 or Windows 11
   * @param allowDowngrade whether installations on a newer version may install this release
   * @param rollbackReason administrator rollback reason; empty for ordinary releases
   */
  public record UpdateChannel(
      String channel,
      String version,
      int rolloutPercent,
      boolean mandatory,
      boolean paused,
      LocalDate publishedAt,
      LocalDate deadline,
      String notes,
      List<String> releaseNotes,
      String target,
      List<String> supportedSystems,
      boolean allowDowngrade,
      String rollbackReason) {

    public UpdateChannel {
      target = target == null ? "" : target.trim().toLowerCase(Locale.ROOT);
      supportedSystems =
          supportedSystems == null
              ? List.of()
              : supportedSystems.stream()
                  .filter(system -> system != null && !system.isBlank())
                  .map(String::trim)
                  .distinct()
                  .toList();
      rollbackReason = rollbackReason == null ? "" : rollbackReason.trim();
    }

    /**
     * Creates a platform-scoped release without declared supported operating-system versions.
     *
     * @param channel update channel
     * @param version version string
     * @param rolloutPercent rollout percentage from 0 to 100
     * @param mandatory whether the update is required
     * @param paused whether rollout is paused
     * @param publishedAt publication date, absent before the administrator publishes
     * @param deadline date by which a required update must be installed, when one is set
     * @param notes short release note
     * @param releaseNotes detailed release items in display order
     * @param target platform target such as {@code win-x64}
     */
    public UpdateChannel(
        String channel,
        String version,
        int rolloutPercent,
        boolean mandatory,
        boolean paused,
        LocalDate publishedAt,
        LocalDate deadline,
        String notes,
        List<String> releaseNotes,
        String target) {
      this(
          channel,
          version,
          rolloutPercent,
          mandatory,
          paused,
          publishedAt,
          deadline,
          notes,
          releaseNotes,
          target,
          List.of(),
          false,
          "");
    }

    /**
     * Creates a legacy release that applies to every platform.
     *
     * @param channel update channel
     * @param version version string
     * @param rolloutPercent rollout percentage from 0 to 100
     * @param mandatory whether the update is required
     * @param paused whether rollout is paused
     * @param publishedAt publication date, absent before the administrator publishes
     * @param deadline date by which a required update must be installed, when one is set
     * @param notes short release note
     * @param releaseNotes detailed release items in display order
     */
    public UpdateChannel(
        String channel,
        String version,
        int rolloutPercent,
        boolean mandatory,
        boolean paused,
        LocalDate publishedAt,
        LocalDate deadline,
        String notes,
        List<String> releaseNotes) {
      this(
          channel,
          version,
          rolloutPercent,
          mandatory,
          paused,
          publishedAt,
          deadline,
          notes,
          releaseNotes,
          "",
          List.of(),
          false,
          "");
    }
  }

  /**
   * Organization-level settings.
   *
   * @param orgName display name of the organization
   * @param adminEmail contact address for administrators
   * @param sessionTtlMinutes session lifetime in minutes
   * @param auditRetentionDays audit retention in days
   * @param usageRetentionDays usage-detail retention in days
   * @param diagnosticsUpload whether clients upload sanitized diagnostics
   * @param allowCustomModels whether clients may use local custom models
   * @param mfaRequired whether signed-in accounts must enroll a second factor
   * @param passwordMinLength minimum local password length
   * @param passwordRequireComplexity whether local passwords need upper, lower, digit, and symbol
   * @param ssoIssuer organization single-sign-on issuer
   * @param webhookUrl notification webhook address, empty when none
   * @param webhookCrashAlerts whether crash events notify the webhook
   * @param webhookQuotaAlerts whether quota events notify the webhook
   * @param webhookAuditAlerts whether audit events notify the webhook
   * @param webhookSecret optional HMAC-SHA256 secret used to sign webhook requests
   * @param licenseSubject licensed organization
   * @param licenseExpiresAt license expiry as `YYYY-MM-DD`, empty when unset
   * @param licenseSeats licensed seat count; zero means unlimited
   */
  public record SystemSettings(
      String orgName,
      String adminEmail,
      int sessionTtlMinutes,
      int auditRetentionDays,
      int usageRetentionDays,
      boolean diagnosticsUpload,
      boolean allowCustomModels,
      boolean mfaRequired,
      int passwordMinLength,
      boolean passwordRequireComplexity,
      String ssoIssuer,
      String webhookUrl,
      boolean webhookCrashAlerts,
      boolean webhookQuotaAlerts,
      boolean webhookAuditAlerts,
      String webhookSecret,
      String licenseSubject,
      String licenseExpiresAt,
      int licenseSeats) {}

  /**
   * Client rollout policy.
   *
   * @param minVersion minimum accepted client version
   * @param updateChannel channel clients follow
   * @param telemetryEnabled whether clients report usage
   * @param allowedPlatforms accepted platform identifiers
   * @param allowExternalEndpoints whether custom model endpoints may reach public networks
   */
  public record ClientPolicy(
      String minVersion,
      String updateChannel,
      boolean telemetryEnabled,
      List<String> allowedPlatforms,
      boolean allowExternalEndpoints) {}

  /**
   * Client policy override for one named group of departments.
   *
   * @param name display name of the policy group
   * @param departments department names covered by the group; `ALL` covers every department
   * @param minVersion minimum client version, empty to inherit the global policy
   * @param updateChannel update channel, empty to inherit the global policy
   * @param telemetryEnabled usage-reporting override, null to inherit the global policy
   */
  public record PolicyGroup(
      String name,
      List<String> departments,
      String minVersion,
      String updateChannel,
      Boolean telemetryEnabled) {}

  /**
   * Default monthly quota applied when an account has no explicit quota.
   *
   * @param monthlyTokens token allowance
   * @param monthlyCost cost allowance
   * @param overLimitAction action after the allowance is exhausted: `WARN`, `BLOCK`, or `DEGRADE`
   * @param degradeModel model clients should fall back to when the action is `DEGRADE`
   */
  public record QuotaDefaults(
      long monthlyTokens, BigDecimal monthlyCost, String overLimitAction, String degradeModel) {}

  /**
   * Tool visibility for one organization scope.
   *
   * @param scope `ALL` or a department name
   * @param allowed tool names that stay visible; empty keeps every tool not denied
   * @param denied tool names removed from visibility
   */
  public record ToolScope(String scope, List<String> allowed, List<String> denied) {}

  /**
   * Returns the initial policy used before an administrator saves one.
   *
   * @return default enterprise policy
   */
  public static EnterpriseConfig defaults() {
    return new EnterpriseConfig(
        List.of(
            new ModelProvider(
                "deepseek", "DeepSeek 私有网关", "https://api.deepseek.com/anthropic", "DEEPSEEK_API_KEY", true,
                "anthropic"),
            new ModelProvider(
                "local", "本地推理", "http://127.0.0.1:8000/v1", "", true, "openai-chat")),
        List.of(
            new ModelEntry(
                "deepseek-flash", "DeepSeek-V4.1-Flash", "deepseek", "DeepSeek 私有网关",
                List.of("推理", "工具"), true, 1048576,
                new BigDecimal("0.50"), new BigDecimal("2.00")),
            new ModelEntry(
                "deepseek-v4-pro", "DeepSeek-V4-Pro", "deepseek", "DeepSeek 私有网关",
                List.of("深度推理", "工具"), true, 1048576,
                new BigDecimal("2.00"), new BigDecimal("8.00"))),
        List.of(),
        "deepseek-flash",
        "high",
        List.of(
            new UpdateChannel(
                "stable", "0.2.3-alpha.3", 100, false, false, null, null, "当前企业稳定版本", List.of())),
        new SystemSettings(
            "星云科技", "admin@example.com", 480, 180, 730, true, true, false, 8, false, "",
            "", true, true, false, "", "星云科技有限公司", "2027-06-30", 1500),
        new ClientPolicy(
            "0.2.3-alpha.3", "stable", true, List.of("macOS", "Windows", "Linux"), false),
        List.of(),
        new QuotaDefaults(30_000_000L, new BigDecimal("1000.00"), "WARN", ""),
        List.of(),
        1);
  }

  /**
   * Returns this policy with a replacement configuration version.
   *
   * @param version monotonic version
   * @return policy carrying the version
   */
  public EnterpriseConfig withConfigVersion(int version) {
    return new EnterpriseConfig(
        providers,
        models,
        modelScopes,
        defaultModel,
        reasoningEffort,
        updates,
        system,
        clientPolicy,
        policyGroups,
        quotaDefaults,
        toolScopes,
        version);
  }

  /**
   * Returns a copy with replaced department policy groups.
   *
   * @param groups replacement policy groups
   * @return copied policy
   */
  public EnterpriseConfig withPolicyGroups(List<PolicyGroup> groups) {
    return new EnterpriseConfig(
        providers,
        models,
        modelScopes,
        defaultModel,
        reasoningEffort,
        updates,
        system,
        clientPolicy,
        groups,
        quotaDefaults,
        toolScopes,
        configVersion);
  }

  /**
   * Fills absent sections and values so every consumer reads a complete policy.
   *
   * @return normalized policy
   */
  public EnterpriseConfig normalized() {
    EnterpriseConfig base = defaults();
    List<ModelProvider> normalizedProviders = normalizedProviders(providers, base);
    List<ModelEntry> normalizedModels =
        models == null || models.isEmpty()
            ? base.models()
            : models.stream().map(EnterpriseConfig::normalizedModel).toList();
    List<ModelScope> normalizedScopes =
        modelScopes == null
            ? List.of()
            : modelScopes.stream().map(EnterpriseConfig::normalizedScope).toList();
    List<UpdateChannel> normalizedUpdates =
        updates == null
            ? base.updates()
            : updates.stream()
                .filter(update -> update != null)
                .map(EnterpriseConfig::normalizedUpdate)
                .toList();
    SystemSettings normalizedSystem =
        system == null
            ? base.system()
            : new SystemSettings(
                blankTo(system.orgName(), base.system().orgName()),
                blankTo(system.adminEmail(), base.system().adminEmail()),
                system.sessionTtlMinutes() <= 0 ? base.system().sessionTtlMinutes() : system.sessionTtlMinutes(),
                system.auditRetentionDays() <= 0
                    ? base.system().auditRetentionDays()
                    : system.auditRetentionDays(),
                system.usageRetentionDays() <= 0
                    ? base.system().usageRetentionDays()
                    : system.usageRetentionDays(),
                system.diagnosticsUpload(),
                system.allowCustomModels(),
                system.mfaRequired(),
                system.passwordMinLength() <= 0
                    ? base.system().passwordMinLength()
                    : system.passwordMinLength(),
                system.passwordRequireComplexity(),
                system.ssoIssuer() == null ? "" : system.ssoIssuer(),
                system.webhookUrl() == null ? "" : system.webhookUrl().trim(),
                system.webhookCrashAlerts(),
                system.webhookQuotaAlerts(),
                system.webhookAuditAlerts(),
                system.webhookSecret() == null ? "" : system.webhookSecret().trim(),
                system.licenseSubject() == null ? "" : system.licenseSubject().trim(),
                system.licenseExpiresAt() == null ? "" : system.licenseExpiresAt().trim(),
                Math.max(0, system.licenseSeats()));
    ClientPolicy normalizedPolicy =
        clientPolicy == null
            ? base.clientPolicy()
            : new ClientPolicy(
                blankTo(clientPolicy.minVersion(), base.clientPolicy().minVersion()),
                blankTo(clientPolicy.updateChannel(), base.clientPolicy().updateChannel()),
                clientPolicy.telemetryEnabled(),
                clientPolicy.allowedPlatforms() == null || clientPolicy.allowedPlatforms().isEmpty()
                    ? base.clientPolicy().allowedPlatforms()
                    : clientPolicy.allowedPlatforms(),
                clientPolicy.allowExternalEndpoints());
    QuotaDefaults normalizedQuota =
        quotaDefaults == null
            ? base.quotaDefaults()
            : new QuotaDefaults(
                quotaDefaults.monthlyTokens() <= 0
                    ? base.quotaDefaults().monthlyTokens()
                    : quotaDefaults.monthlyTokens(),
                quotaDefaults.monthlyCost() == null
                    ? base.quotaDefaults().monthlyCost()
                    : quotaDefaults.monthlyCost(),
                overLimitAction(quotaDefaults.overLimitAction()),
                quotaDefaults.degradeModel() == null ? "" : quotaDefaults.degradeModel().trim());
    List<PolicyGroup> normalizedGroups =
        policyGroups == null
            ? List.of()
            : policyGroups.stream()
                .filter(group -> group != null && group.name() != null && !group.name().isBlank())
                .map(
                    group ->
                        new PolicyGroup(
                            group.name().trim(),
                            group.departments() == null
                                ? List.of()
                                : group.departments().stream()
                                    .filter(name -> name != null && !name.isBlank())
                                    .map(String::trim)
                                    .distinct()
                                    .toList(),
                            group.minVersion() == null ? "" : group.minVersion().trim(),
                            group.updateChannel() == null ? "" : group.updateChannel().trim(),
                            group.telemetryEnabled()))
                .toList();
    List<ToolScope> normalizedToolScopes =
        toolScopes == null
            ? List.of()
            : toolScopes.stream()
                .filter(scope -> scope != null && scope.scope() != null && !scope.scope().isBlank())
                .map(
                    scope ->
                        new ToolScope(
                            blankTo(scope.scope(), "ALL").equalsIgnoreCase("ALL")
                                ? "ALL"
                                : scope.scope().trim(),
                            toolNames(scope.allowed()),
                            toolNames(scope.denied())))
                .toList();
    return new EnterpriseConfig(
        normalizedProviders,
        normalizedModels,
        normalizedScopes,
        effectiveDefault(blankTo(defaultModel, base.defaultModel()), normalizedModels, base.defaultModel()),
        blankTo(reasoningEffort, base.reasoningEffort()),
        normalizedUpdates,
        normalizedSystem,
        normalizedPolicy,
        normalizedGroups,
        normalizedQuota,
        normalizedToolScopes,
        configVersion <= 0 ? base.configVersion() : configVersion);
  }

  private static List<String> toolNames(List<String> names) {
    return names == null
        ? List.of()
        : names.stream()
            .filter(name -> name != null && !name.isBlank())
            .map(String::trim)
            .distinct()
            .toList();
  }

  private static List<ModelProvider> normalizedProviders(
      List<ModelProvider> providers, EnterpriseConfig base) {
    if (providers == null || providers.isEmpty()) {
      return base.providers();
    }
    List<ModelProvider> normalized =
        providers.stream()
            .filter(provider -> provider.id() != null && !provider.id().isBlank())
            .map(
                provider ->
                    new ModelProvider(
                        provider.id().trim(),
                        blankTo(provider.name(), provider.id().trim()),
                        provider.endpoint() == null ? "" : provider.endpoint().trim(),
                        provider.credentialRef() == null ? "" : provider.credentialRef().trim(),
                        provider.enabled(),
                        normalizedProtocol(provider.protocol())))
            .toList();
    return normalized.isEmpty() ? base.providers() : normalized;
  }

  private static String normalizedProtocol(String value) {
    String protocol = value == null ? "" : value.trim().toLowerCase(Locale.ROOT);
    if (protocol.isEmpty()
        || protocol.equals("anthropic")
        || protocol.equals("messages")
        || protocol.equals("anthropic-messages")) {
      return "anthropic";
    }
    if (protocol.equals("openai-chat")
        || protocol.equals("openai-completions")
        || protocol.equals("chat-completions")
        || protocol.equals("openai")) {
      return "openai-chat";
    }
    if (protocol.equals("openai-responses") || protocol.equals("responses")) {
      return "openai-responses";
    }
    throw new ApiException(
        HttpStatus.BAD_REQUEST, "PROVIDER_PROTOCOL_UNSUPPORTED", "不支持的供应商协议: " + value);
  }

  private static ModelEntry normalizedModel(ModelEntry model) {
    String id = model.id() == null ? "" : model.id().trim();
    List<String> capabilities =
        model.capabilities() == null
            ? List.of()
            : model.capabilities().stream()
                .filter(capability -> capability != null && !capability.isBlank())
                .map(String::trim)
                .distinct()
                .toList();
    return new ModelEntry(
        id,
        blankTo(model.name(), id),
        model.providerId() == null ? "" : model.providerId().trim(),
        blankTo(model.provider(), ""),
        capabilities,
        model.enabled(),
        Math.max(0, model.contextWindow()),
        nonNegative(model.inputPrice()),
        nonNegative(model.outputPrice()));
  }

  private static ModelScope normalizedScope(ModelScope scope) {
    String name = blankTo(scope.scope(), "ALL");
    List<String> modelIds =
        scope.modelIds() == null
            ? List.of()
            : scope.modelIds().stream()
                .filter(id -> id != null && !id.isBlank())
                .map(String::trim)
                .distinct()
                .toList();
    String scopeDefault = scope.defaultModel() == null ? "" : scope.defaultModel().trim();
    return new ModelScope(name.equalsIgnoreCase("ALL") ? "ALL" : name, modelIds, scopeDefault);
  }

  private static String effectiveDefault(String candidate, List<ModelEntry> models, String fallback) {
    if (models.stream().anyMatch(model -> model.enabled() && model.id().equals(candidate))) {
      return candidate;
    }
    return models.stream()
        .filter(ModelEntry::enabled)
        .map(ModelEntry::id)
        .findFirst()
        .orElse(fallback);
  }

  private static BigDecimal nonNegative(BigDecimal value) {
    return value == null || value.signum() < 0 ? BigDecimal.ZERO : value;
  }

  private static UpdateChannel normalizedUpdate(UpdateChannel update) {
    return new UpdateChannel(
        blankTo(update.channel(), "stable"),
        update.version() == null ? "" : update.version().trim(),
        Math.max(0, Math.min(100, update.rolloutPercent())),
        update.mandatory(),
        update.paused(),
        update.publishedAt(),
        update.deadline(),
        update.notes() == null ? "" : update.notes(),
        update.releaseNotes() == null ? List.of() : update.releaseNotes(),
        update.target() == null ? "" : update.target().trim().toLowerCase(Locale.ROOT),
        update.supportedSystems() == null ? List.of() : update.supportedSystems(),
        update.allowDowngrade(),
        update.rollbackReason());
  }

  private static String overLimitAction(String value) {
    if (value == null || value.isBlank()) {
      return "WARN";
    }
    String normalized = value.trim().toUpperCase(Locale.ROOT);
    return switch (normalized) {
      case "WARN", "BLOCK", "DEGRADE" -> normalized;
      default -> "WARN";
    };
  }

  private static String blankTo(String value, String fallback) {
    return value == null || value.isBlank() ? fallback : value.trim();
  }
}
