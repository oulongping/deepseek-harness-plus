package com.dsh.auth.enterprise;

import com.dsh.auth.audit.AuditEntryResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Request and response payloads of the enterprise console and client configuration API. */
public final class EnterpriseDtos {

  private EnterpriseDtos() {}

  /** Usage totals over the selected window. */
  public record UsageSummary(
      long inputTokens, long outputTokens, long tokens, long requests, BigDecimal cost) {}

  /** Usage grouped by model. */
  public record ModelUsage(
      String model, long inputTokens, long outputTokens, long tokens, long requests, BigDecimal cost) {}

  /** Usage grouped by department. */
  public record DepartmentUsage(
      String department, long tokens, long requests, BigDecimal cost, long members) {}

  /** Usage grouped by day. */
  public record DailyUsage(
      LocalDate date, long inputTokens, long outputTokens, long requests, BigDecimal cost) {}

  /** Admin usage dashboard. */
  public record UsageResponse(
      UsageSummary summary,
      List<ModelUsage> models,
      List<DepartmentUsage> departments,
      List<DailyUsage> days,
      int windowDays) {}

  /** Admin overview tiles. */
  public record OverviewResponse(
      long members,
      long activeMembers,
      long disabledMembers,
      long clients,
      long auditToday,
      long pendingReviews,
      UsageSummary usage,
      String indexUrl,
      List<AuditEntryResponse> recentAudit) {}

  /** One role and the permissions it grants. */
  public record RoleSummary(String role, long userCount, List<String> permissions) {}

  /** Role dashboard. */
  public record RolesResponse(List<RoleSummary> roles) {}

  /** One assignable permission and its display label. */
  public record PermissionDescriptor(String id, String label) {}

  /** One role definition, built-in or administrator-defined. */
  public record RoleDefinition(
      UUID id,
      String name,
      String description,
      boolean builtIn,
      String dataScope,
      List<String> permissions,
      long userCount) {}

  /** Role definitions and the permission catalog. */
  public record RoleDefinitionsResponse(
      List<RoleDefinition> roles, List<PermissionDescriptor> permissions) {}

  /** Create or replace request for one administrator-defined role. */
  public record RoleInput(
      String name, String description, String dataScope, List<String> permissions) {}

  /** One team inside a department. */
  public record TeamSummary(
      String team, long members, long activeMembers, long authorizedMembers) {}

  /** One department and its teams. */
  public record OrgUnit(
      String department,
      long members,
      long activeMembers,
      long authorizedMembers,
      List<TeamSummary> teams) {}

  /** Organization directory. */
  public record OrgResponse(List<OrgUnit> units, long totalMembers, long unassigned) {}

  /** One account in the organization directory. */
  public record OrgMember(
      UUID userId,
      String username,
      String displayName,
      String department,
      String team,
      String status,
      List<String> roles,
      String dshInstance,
      String hostUrl,
      Instant lastLoginAt,
      boolean clientAuthorized) {}

  /** Counts across every member visible to the signed-in administrator. */
  public record OrgMembersSummary(
      long total, long active, long disabled, long authorized, long unauthorized) {}

  /** One page of organization members with unfiltered directory totals. */
  public record OrgMembersResponse(
      List<OrgMember> items,
      long total,
      int page,
      int size,
      OrgMembersSummary summary) {}

  /** One administration search hit. */
  public record SearchHit(String id, String title, String subtitle, String route) {}

  /** Administration search results grouped by resource. */
  public record SearchResponse(
      List<SearchHit> users, List<SearchHit> clients, List<SearchHit> plugins) {}

  /** One usage row in the quota ledger. */
  public record QuotaLedgerRow(
      LocalDate date,
      UUID userId,
      String username,
      String displayName,
      String model,
      long inputTokens,
      long outputTokens,
      long tokens,
      int requests,
      BigDecimal cost) {}

  /** One month of per-account usage rows behind the quota dashboard. */
  public record QuotaLedgerResponse(
      String month,
      List<QuotaLedgerRow> rows,
      long totalTokens,
      BigDecimal totalCost) {}

  /** Deployment-owned identity endpoints shown read-only in the console. */
  public record IdentitySettings(
      String issuer,
      List<String> dshRedirectUris,
      List<String> adminRedirectUris,
      List<String> adminConsoleOrigins) {}

  /** One managed client installation. */
  public record ClientRow(
      UUID userId,
      String username,
      String displayName,
      String dshInstance,
      String hostUrl,
      String department,
      String team,
      String status,
      String version,
      Instant lastSeenAt,
      String deviceId,
      String deviceName,
      String platform,
      String arch,
      String policyVersion,
      String policyGroup,
      boolean policyUpToDate,
      boolean online,
      boolean compliant,
      List<String> complianceIssues,
      String updateStatus,
      boolean revoked) {}

  /** Update published for the signed-in client's channel. */
  public record ClientUpdate(
      String channel,
      String version,
      String target,
      int rolloutPercent,
      boolean mandatory,
      boolean paused,
      LocalDate publishedAt,
      LocalDate deadline,
      String notes,
      List<String> releaseNotes,
      boolean eligible,
      boolean allowDowngrade,
      String rollbackReason) {}

  /** Administrator-supplied reason recorded with a channel rollback. */
  public record RollbackRequest(String reason) {}

  /** One recorded update release. */
  public record UpdateReleaseRow(
      UUID id,
      String channel,
      String version,
      String target,
      List<String> supportedSystems,
      int rolloutPercent,
      boolean mandatory,
      boolean paused,
      LocalDate publishedAt,
      LocalDate deadline,
      String notes,
      List<String> releaseNotes,
      String rollbackReason,
      String createdBy,
      Instant createdAt) {}

  /** One department's progress inside the current release rollout. */
  public record UpdateBatch(
      String department, long target, long upgraded, String status) {}

  /** One pre-release check shown before publishing. */
  public record UpdateCheck(
      String id, String title, String detail, String status) {}

  /** Current release rollout progress and pre-release checks. */
  public record UpdateRolloutResponse(
      EnterpriseConfig.UpdateChannel update,
      List<UpdateBatch> batches,
      List<UpdateCheck> checks,
      long target,
      long upgraded) {}

  /** Reachability of one configured model provider. */
  public record ProviderHealth(
      String providerId,
      String name,
      String endpoint,
      boolean credentialConfigured,
      boolean authenticated,
      boolean reachable,
      Integer statusCode,
      long latencyMs,
      Instant checkedAt,
      String error) {}

  /** Write-only provider credential. */
  public record ProviderCredentialRequest(@NotBlank String apiKey) {}

  /** Whether one provider has a stored credential, with a masked hint and never the value. */
  public record ProviderCredentialStatus(
      String providerId, boolean configured, Instant updatedAt, String maskedKey) {}

  /** One grouped client row: an account's latest installation plus its installation history. */
  public record ClientGroup(
      String key, ClientRow primary, List<ClientRow> rows, int installationCount) {}

  /** One client version and how many latest installations run it. */
  public record ClientVersionSummary(String version, long total, long online) {}

  /** One platform target and version count across latest installations. */
  public record ClientTargetSummary(String target, String version, long count) {}

  /** Deployment-wide client counts used by overview and update dashboards. */
  public record ClientSummary(
      long installations,
      long offlineInstallations,
      long devices,
      long onlineDevices,
      long offlineDevices,
      long pendingUpdateDevices,
      long nonCompliantDevices,
      List<ClientVersionSummary> versions,
      List<ClientTargetSummary> targets) {}

  /** Filter values present across every client visible to the signed-in administrator. */
  public record ClientFacets(List<String> departments, List<String> versions) {}

  /** One page of grouped clients with unfiltered summary and filter facets. */
  public record ClientsResponse(
      List<ClientGroup> items,
      long total,
      int page,
      int size,
      ClientSummary summary,
      ClientFacets facets,
      EnterpriseConfig.ClientPolicy policy) {}

  /** Result of removing stale client installations. */
  public record DeviceCleanupResponse(long deleted) {}

  /** One account's quota and current usage. */
  public record QuotaRow(
      UUID userId,
      String username,
      String displayName,
      String department,
      long monthlyTokens,
      BigDecimal monthlyCost,
      long usedTokens,
      BigDecimal usedCost,
      BigDecimal tokenPercent,
      BigDecimal costPercent,
      String mainModel,
      String quotaSource) {}

  /** One department's quota and this month's aggregate usage. */
  public record OrgQuotaRow(
      String department,
      long monthlyTokens,
      BigDecimal monthlyCost,
      String overLimitAction,
      String degradeModel,
      long usedTokens,
      BigDecimal usedCost,
      BigDecimal tokenPercent,
      BigDecimal costPercent,
      long members,
      boolean configured,
      long nearLimitMembers,
      long overLimitMembers) {}

  /** Department quota update. */
  public record OrgQuotaUpdateRequest(
      @Min(0) long monthlyTokens,
      @NotNull @DecimalMin("0") @Digits(integer = 12, fraction = 2) BigDecimal monthlyCost,
      String overLimitAction,
      String degradeModel) {}

  /** Aggregates across every member quota visible to the signed-in administrator. */
  public record QuotaSummary(
      long members,
      long totalTokens,
      BigDecimal totalCost,
      long activeMembers,
      long personalCount,
      long overCount,
      long nearCount,
      BigDecimal totalCostLimit) {}

  /** One page of member quotas with unfiltered aggregates and department policies. */
  public record QuotaResponse(
      String month,
      List<QuotaRow> items,
      long total,
      int page,
      int size,
      QuotaSummary summary,
      EnterpriseConfig.QuotaDefaults defaults,
      List<OrgQuotaRow> organizations) {}

  /** Catalog entry representation. */
  public record PluginResponse(
      UUID id,
      String name,
      String title,
      String version,
      String spec,
      String registry,
      String description,
      String detail,
      String icon,
      String tags,
      String visibility,
      String distribution,
      String type,
      String status,
      int installs,
      long downloads,
      long calls,
      Instant createdAt,
      Instant updatedAt,
      String submittedBy,
      Instant submittedAt,
      Long artifactSize) {}

  /** One package with its newest status representative and every recorded version. */
  public record PluginGroupResponse(
      String name, String status, PluginResponse primary, List<PluginResponse> versions) {}

  /** Package counts per grouped status across the whole catalog. */
  public record PluginCounts(
      long ALL, long APPROVED, long REVIEW, long REJECTED, long DISABLED) {}

  /** One page of grouped plugin packages with catalog-wide counts. */
  public record PluginCatalogResponse(
      List<PluginGroupResponse> items,
      long total,
      int page,
      int size,
      PluginCounts counts) {}

  /** One plugin package submission recorded for the signed-in account. */
  public record PluginSubmissionRow(
      UUID id,
      String name,
      String version,
      String title,
      String status,
      Instant submittedAt,
      Instant updatedAt) {}

  /** One approved plugin package listed on the public homepage. */
  public record PublicPluginRow(
      UUID id,
      String name,
      String title,
      String version,
      String description,
      String detail,
      String icon,
      String tags,
      String visibility,
      String distribution,
      String type,
      int installs,
      long downloads,
      long calls,
      Instant updatedAt) {}

  /** One uploaded plugin package's bytes and download metadata. */
  public record PluginArtifactContent(
      String filename, String contentType, byte[] content, String sha256, String signature) {}

  /** Catalog create or replace request. */
  public record PluginRequest(
      @NotBlank String name,
      String title,
      @NotBlank String version,
      @NotBlank String spec,
      String registry,
      String description,
      String detail,
      String icon,
      String tags,
      String visibility,
      String distribution,
      String type,
      String status) {}

  /** Organization assignment request. */
  public record OrgUpdateRequest(String department, String team) {}

  /** Department or team name request. */
  public record OrgNameRequest(String name) {}

  /**
   * Batch organization-assignment request.
   *
   * @param userIds selected account UUIDs
   * @param department target department, or empty to clear
   * @param team target team, or empty to clear
   */
  public record BulkOrgUpdateRequest(
      @NotEmpty List<@NotNull UUID> userIds, String department, String team) {}

  /** Per-account quota request. */
  public record QuotaUpdateRequest(
      @Min(0) long monthlyTokens,
      @NotNull @DecimalMin("0") @Digits(integer = 12, fraction = 2) BigDecimal monthlyCost) {}

  /** One profile-installed plugin reported with a heartbeat. */
  public record InstalledPluginRequest(
      @NotBlank @Size(max = 200) String name, @Size(max = 80) String version) {}

  /** One client heartbeat. */
  public record HeartbeatRequest(
      @NotBlank String deviceId,
      String deviceName,
      String platform,
      String arch,
      String appVersion,
      String policyVersion,
      @Size(max = 200) List<@Valid InstalledPluginRequest> installedPlugins) {}

  /** Answer of one heartbeat. */
  public record HeartbeatResponse(String policyVersion, boolean policyUpToDate) {}

  /** Client usage report. */
  public record UsageReportRequest(
      @NotBlank String model,
      LocalDate usageDate,
      @Min(0) long inputTokens,
      @Min(0) long outputTokens,
      @Min(0) int requests,
      @NotNull @DecimalMin("0") BigDecimal cost,
      String source) {}

  /** One model total in the signed-in user's server-side usage summary. */
  public record ClientUsageModel(String model, long tokens, long requests) {}

  /** One day in the signed-in user's server-side usage summary. */
  public record ClientUsageDay(String date, long tokens, long requests) {}

  /** Server-side authoritative usage summary for the signed-in user. */
  public record ClientUsageSummary(
      long todayTokens,
      long monthTokens,
      long monthRequests,
      List<ClientUsageModel> models,
      List<ClientUsageDay> days) {}

  /** One approved enterprise plugin distributed to a signed-in client. */
  public record ClientPlugin(
      String name,
      String title,
      String description,
      String author,
      String version,
      String spec,
      String distribution,
      String sha256,
      String signature,
      int installs,
      long downloads,
      long calls) {}

  /** One published release as the signed-in client's update history shows it. */
  public record ClientRelease(
      String channel,
      String version,
      LocalDate publishedAt,
      String notes,
      List<String> releaseNotes,
      String rollbackReason) {}

  /** Signed-in client's effective configuration. */
  public record ClientConfigResponse(
      String orgName,
      List<ClientModel> models,
      String defaultModel,
      String reasoningEffort,
      EnterpriseConfig.ClientPolicy clientPolicy,
      ClientUpdate updateChannel,
      long monthlyTokens,
      BigDecimal monthlyCost,
      long usedTokens,
      BigDecimal usedCost,
      boolean overLimit,
      String overLimitAction,
      String degradeModel,
      boolean allowCustomModels,
      String pluginIndexUrl,
      String policyVersion,
      List<ClientPlugin> plugins,
      String department,
      String team,
      List<String> roles,
      String dshInstance,
      Instant lastSeenAt,
      boolean diagnosticsUpload,
      List<ClientRelease> updateHistory,
      ClientUsageSummary accountUsage,
      String distributionPublicKey,
      boolean deviceRevoked,
      ToolPolicy toolPolicy) {}

  /** Effective tool visibility for the signed-in client's organization scope. */
  public record ToolPolicy(List<String> allowed, List<String> denied) {}

  /** One sanitized diagnostics report uploaded by a signed-in client. */
  public record DiagnosticReportRequest(
      String deviceId,
      String deviceName,
      String platform,
      String arch,
      String appVersion,
      String kind,
      String message,
      String detail) {}

  /** One diagnostics report shown in the administration console. */
  public record DiagnosticRow(
      UUID id,
      UUID userId,
      String username,
      String displayName,
      String deviceId,
      String deviceName,
      String platform,
      String arch,
      String appVersion,
      String kind,
      String message,
      String detail,
      Instant createdAt) {}

  /** Request to create a personal access token for the signed-in account. */
  public record TokenRequest(String name, Instant expiresAt) {}

  /** Request to create a personal access token for a selected account. */
  public record AdminTokenRequest(UUID userId, String name, Instant expiresAt) {}

  /** One personal access token without its secret value. */
  public record TokenRow(
      UUID id,
      UUID userId,
      String username,
      String displayName,
      String name,
      String prefix,
      Instant createdAt,
      Instant expiresAt,
      Instant lastUsedAt,
      Instant revokedAt) {}

  /** A newly created personal access token; the secret is shown only in this response. */
  public record CreatedToken(TokenRow token, String value) {}

  /** Rendered deployment bundle for one account's dedicated Host. */
  public record ProvisionBundle(
      UUID userId,
      String username,
      String displayName,
      String dshInstance,
      String hostUrl,
      String expectedSubject,
      String issuer,
      String redirectUri,
      String pluginIndexUrl,
      String gatewayBaseUrl,
      String cordisPatch,
      String nginxSnippet,
      List<String> steps) {}

  /** One model the signed-in client may select, including its provider wire protocol. */
  public record ClientModel(
      String id,
      String name,
      String providerId,
      String provider,
      List<String> capabilities,
      boolean enabled,
      int contextWindow,
      BigDecimal inputPrice,
      BigDecimal outputPrice,
      String protocol) {}

  /** One locally recorded usage row the client reports for reconciliation. */
  public record LocalUsageRowRequest(
      String deviceId, LocalDate usageDate, String model, long tokens, int requests) {}

  /** One cumulative per-day call count for a plugin or skill package on one installation. */
  public record PluginCallUsageRowRequest(
      String deviceId, String pluginName, LocalDate usageDate, long calls) {}

  /** One reconciliation row comparing local and reported usage. */
  public record ReconciliationRow(
      String username,
      String displayName,
      String deviceNames,
      String model,
      long localTokens,
      long reportedTokens,
      BigDecimal diffPercent,
      Instant lastReportedAt,
      String status) {}

  /** Custom-model reconciliation dashboard. */
  public record ReconciliationResponse(
      List<ReconciliationRow> rows, int days, long mismatches) {}

  /** Result of one webhook delivery attempt. */
  public record WebhookTestResult(
      boolean delivered, Integer statusCode, long latencyMs, String error) {}

  /** Effective license status shown in the console. */
  public record LicenseStatus(
      String subject,
      String expiresAt,
      int seats,
      long usedSeats,
      String status,
      long daysRemaining,
      String source,
      boolean enforced) {}

  /** One uploaded desktop installer listed in the admin console. */
  public record DesktopUpdatePackageRow(
      UUID id,
      String channel,
      String version,
      String target,
      List<String> supportedSystems,
      String filename,
      long size,
      String sha512,
      String uploadedBy,
      Instant uploadedAt,
      String downloadUrl) {}

  /** One uploaded desktop installer with its version changelog listed on the public homepage. */
  public record PublicDesktopUpdatePackageRow(
      UUID id,
      String channel,
      String version,
      String target,
      List<String> supportedSystems,
      String filename,
      long size,
      String sha512,
      Instant uploadedAt,
      String downloadUrl,
      String notes,
      List<String> releaseNotes) {}

  /** One stored desktop installer ready to stream to a client or administrator. */
  public record DesktopUpdatePackageContent(String filename, String contentType, byte[] content) {}
}
