package com.dsh.auth.enterprise;

import com.dsh.auth.audit.AuditAction;
import com.dsh.auth.audit.AuditOutcome;
import com.dsh.auth.audit.AuditService;
import com.dsh.auth.enterprise.EnterpriseDtos.AdminTokenRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.BulkOrgUpdateRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.ClientsResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.CreatedToken;
import com.dsh.auth.enterprise.EnterpriseDtos.DesktopUpdatePackageRow;
import com.dsh.auth.enterprise.EnterpriseDtos.DiagnosticRow;
import com.dsh.auth.enterprise.EnterpriseDtos.ProvisionBundle;
import com.dsh.auth.enterprise.EnterpriseDtos.TokenRow;
import com.dsh.auth.enterprise.EnterpriseDtos.IdentitySettings;
import com.dsh.auth.enterprise.EnterpriseDtos.OrgNameRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.OrgResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.OrgQuotaRow;
import com.dsh.auth.enterprise.EnterpriseDtos.OrgQuotaUpdateRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.OrgUpdateRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.OverviewResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.PluginArtifactContent;
import com.dsh.auth.enterprise.EnterpriseDtos.PluginRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.PluginResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.ProviderCredentialRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.ProviderCredentialStatus;
import com.dsh.auth.enterprise.EnterpriseDtos.ProviderHealth;
import com.dsh.auth.enterprise.EnterpriseDtos.QuotaResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.QuotaRow;
import com.dsh.auth.enterprise.EnterpriseDtos.QuotaLedgerResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.QuotaUpdateRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.ReconciliationResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.LicenseStatus;
import com.dsh.auth.enterprise.EnterpriseDtos.RoleDefinition;
import com.dsh.auth.enterprise.EnterpriseDtos.RoleDefinitionsResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.RoleInput;
import com.dsh.auth.enterprise.EnterpriseDtos.RolesResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.SearchResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.UpdateReleaseRow;
import com.dsh.auth.enterprise.EnterpriseDtos.UpdateRolloutResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.UsageResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.WebhookTestResult;
import com.dsh.auth.federation.FederationDtos.FederationView;
import com.dsh.auth.federation.FederationDtos.TestRequest;
import com.dsh.auth.federation.FederationDtos.TestResult;
import com.dsh.auth.federation.FederationDtos.UpdateRequest;
import com.dsh.auth.federation.FederationSettingsService;
import com.dsh.auth.federation.SamlFederationService;
import com.dsh.auth.security.Actor;
import jakarta.validation.Valid;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** Enterprise administration console API. Every route requires the {@code ROLE_ADMIN} authority. */
@RestController
@RequestMapping("/api/admin/enterprise")
public class EnterpriseAdminController {

  private final EnterpriseService enterprise;
  private final ScimService scim;
  private final EnterpriseRoleService roles;
  private final AuditService audit;
  private final PersonalAccessTokenService tokens;
  private final FederationSettingsService federation;
  private final SamlFederationService samlFederation;

  /**
   * Creates the controller.
   *
   * @param enterprise enterprise service
   * @param scim SCIM integration service
   * @param roles role and permission service
   * @param audit audit writer used to record exports
   * @param tokens personal access token service
   * @param federation federation settings service
   * @param samlFederation SAML federation service
   */
  public EnterpriseAdminController(
      EnterpriseService enterprise,
      ScimService scim,
      EnterpriseRoleService roles,
      AuditService audit,
      PersonalAccessTokenService tokens,
      FederationSettingsService federation,
      SamlFederationService samlFederation) {
    this.enterprise = enterprise;
    this.scim = scim;
    this.roles = roles;
    this.audit = audit;
    this.tokens = tokens;
    this.federation = federation;
    this.samlFederation = samlFederation;
  }

  /**
   * Returns the current enterprise policy.
   *
   * @return normalized policy
   */
  @GetMapping("/config")
  public EnterpriseConfig config() {
    return enterprise.config();
  }

  /**
   * Replaces the enterprise policy.
   *
   * @param authentication validated bearer token
   * @param config new policy
   * @return saved policy
   */
  @PutMapping("/config")
  public EnterpriseConfig saveConfig(
      JwtAuthenticationToken authentication, @RequestBody EnterpriseConfig config) {
    return enterprise.saveConfig(Actor.from(authentication).name(), config);
  }

  /**
   * Returns identity federation settings with secrets masked.
   *
   * @return OIDC, LDAP, and SAML settings
   */
  @GetMapping("/federation")
  public FederationView federation() {
    return federation.view();
  }

  /**
   * Tests connectivity for one configured identity provider.
   *
   * @param request provider to test: oidc, ldap, or saml
   * @return test outcome
   */
  @PostMapping("/federation/test")
  public TestResult testFederation(@RequestBody TestRequest request) {
    String provider =
        request == null || request.provider() == null
            ? ""
            : request.provider().trim().toLowerCase(java.util.Locale.ROOT);
    return switch (provider) {
      case "oidc" -> federation.testOidc();
      case "ldap" -> federation.testLdap();
      case "saml" -> samlFederation.testConfiguration();
      default ->
          throw new com.dsh.auth.web.ApiException(
              HttpStatus.BAD_REQUEST, "FEDERATION_PROVIDER_UNKNOWN", "不支持的联邦类型");
    };
  }

  /**
   * Saves identity federation settings.
   *
   * @param authentication validated bearer token
   * @param request updated federation settings
   * @return saved settings with secrets masked
   */
  @PutMapping("/federation")
  public FederationView saveFederation(
      JwtAuthenticationToken authentication, @RequestBody UpdateRequest request) {
    return federation.save(request, Actor.from(authentication).name());
  }

  /**
   * Returns deployment-owned identity endpoints for read-only display.
   *
   * @return issuer, registered callbacks, and allowed console origins
   */
  @GetMapping("/identity")
  public IdentitySettings identitySettings() {
    return enterprise.identitySettings();
  }

  /**
   * Returns overview tiles.
   *
   * @return overview data
   */
  @GetMapping("/overview")
  public OverviewResponse overview() {
    return enterprise.overview();
  }

  /**
   * Searches accounts, clients, and private-market plugins.
   *
   * @param query text matched against names, addresses, devices, and tags
   * @return matching hits grouped by resource
   */
  @GetMapping("/search")
  public SearchResponse search(@RequestParam(defaultValue = "") String query) {
    return enterprise.search(query);
  }

  /**
   * Returns usage aggregates.
   *
   * @param days number of days to include
   * @return usage data
   */
  @GetMapping("/usage")
  public UsageResponse usage(@RequestParam(defaultValue = "30") int days) {
    return enterprise.usage(days);
  }

  /**
   * Compares custom-model usage recorded on clients with the reports the deployment received.
   *
   * @param days number of days to include
   * @return reconciliation rows and the mismatch count
   */
  @GetMapping("/usage/reconciliation")
  public ReconciliationResponse reconciliation(@RequestParam(defaultValue = "7") int days) {
    return enterprise.reconciliation(days);
  }

  /**
   * Exports usage totals, daily rows, models, and departments as UTF-8 CSV.
   *
   * @param days number of days to include
   * @return CSV attachment
   */
  @GetMapping("/usage/export")
  public ResponseEntity<byte[]> exportUsage(
      JwtAuthenticationToken authentication,
      @RequestParam(defaultValue = "30") int days) {
    audit.record(
        Actor.from(authentication).name(),
        AuditAction.USAGE_EXPORTED,
        "USAGE",
        null,
        AuditOutcome.SUCCESS,
        "days=" + days);
    return ResponseEntity.ok()
        .header(
            HttpHeaders.CONTENT_DISPOSITION,
            ContentDisposition.attachment().filename("usage.csv").build().toString())
        .contentType(new MediaType("text", "csv", StandardCharsets.UTF_8))
        .body(enterprise.usageCsv(days).getBytes(StandardCharsets.UTF_8));
  }

  /**
   * Returns role summaries.
   *
   * @return role data
   */
  @GetMapping("/roles")
  public RolesResponse roles() {
    return enterprise.roles();
  }

  /**
   * Lists built-in and administrator-defined roles with the permission catalog.
   *
   * @return role definitions
   */
  @GetMapping("/roles/definitions")
  public RoleDefinitionsResponse roleDefinitions() {
    return roles.definitions();
  }

  /**
   * Creates one administrator-defined role.
   *
   * @param authentication validated bearer token
   * @param input role fields
   * @return the created definition
   */
  @PostMapping("/roles")
  @ResponseStatus(HttpStatus.CREATED)
  public RoleDefinition createRole(
      JwtAuthenticationToken authentication, @RequestBody RoleInput input) {
    return roles.create(Actor.from(authentication).name(), input);
  }

  /**
   * Replaces one administrator-defined role.
   *
   * @param authentication validated bearer token
   * @param id role UUID
   * @param input role fields
   * @return the updated definition
   */
  @PutMapping("/roles/{id}")
  public RoleDefinition updateRole(
      JwtAuthenticationToken authentication,
      @PathVariable UUID id,
      @RequestBody RoleInput input) {
    return roles.update(Actor.from(authentication).name(), id, input);
  }

  /**
   * Deletes one administrator-defined role and removes it from every account.
   *
   * @param authentication validated bearer token
   * @param id role UUID
   */
  @DeleteMapping("/roles/{id}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void deleteRole(JwtAuthenticationToken authentication, @PathVariable UUID id) {
    roles.delete(Actor.from(authentication).name(), id);
  }

  /**
   * Returns the organization directory.
   *
   * @return organization data
   */
  @GetMapping("/org")
  public OrgResponse org() {
    return enterprise.org();
  }

  /**
   * Lists organization members with their assignments.
   *
   * @param query text matched against member, instance, and organization fields
   * @param status optional account status filter
   * @param authorization optional client-authorization filter
   * @param department optional department filter
   * @param team optional team filter
   * @param page zero-based page index
   * @param size page size
   * @return one page of members with unfiltered directory totals
   */
  @GetMapping("/org/members")
  public EnterpriseDtos.OrgMembersResponse orgMembers(
      @RequestParam(defaultValue = "") String query,
      @RequestParam(defaultValue = "") String status,
      @RequestParam(defaultValue = "") String authorization,
      @RequestParam(defaultValue = "") String department,
      @RequestParam(defaultValue = "") String team,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size) {
    return enterprise.orgMembers(query, status, authorization, department, team, page, size);
  }

  /**
   * Returns SCIM integration state without the token.
   *
   * @return SCIM endpoint, token creation time, and last accepted sync
   */
  @GetMapping("/scim")
  public ScimService.ScimStatus scimStatus() {
    return scim.status();
  }

  /**
   * Generates a new SCIM bearer token; the previous token stops working immediately.
   *
   * @param authentication validated bearer token
   * @return the new token and the resulting state
   */
  @PostMapping("/scim/token")
  public ScimService.RotatedToken rotateScimToken(JwtAuthenticationToken authentication) {
    return scim.rotate(Actor.from(authentication).name());
  }

  /**
   * Assigns an account to a department and team.
   *
   * @param authentication validated bearer token
   * @param id account UUID
   * @param request assignment
   */
  @PatchMapping("/users/{id}/org")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void updateOrg(
      JwtAuthenticationToken authentication,
      @PathVariable UUID id,
      @RequestBody OrgUpdateRequest request) {
    enterprise.updateOrg(Actor.from(authentication).name(), id, request);
  }

  /**
   * Assigns a batch of accounts to one department and team.
   *
   * @param authentication validated bearer token
   * @param request selected accounts and target assignment
   */
  @PatchMapping("/users/org")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void updateOrgBulk(
      JwtAuthenticationToken authentication, @Valid @RequestBody BulkOrgUpdateRequest request) {
    enterprise.updateOrgBulk(Actor.from(authentication).name(), request);
  }

  /**
   * Creates a department.
   *
   * @param authentication validated bearer token
   * @param request department name
   */
  @PostMapping("/org/departments")
  @ResponseStatus(HttpStatus.CREATED)
  public void createDepartment(
      JwtAuthenticationToken authentication, @RequestBody OrgNameRequest request) {
    enterprise.createDepartment(Actor.from(authentication).name(), request);
  }

  /**
   * Renames a department and repoints its members.
   *
   * @param authentication validated bearer token
   * @param department current department name
   * @param request replacement name
   */
  @PatchMapping("/org/departments/{department}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void renameDepartment(
      JwtAuthenticationToken authentication,
      @PathVariable String department,
      @RequestBody OrgNameRequest request) {
    enterprise.renameDepartment(Actor.from(authentication).name(), department, request);
  }

  /**
   * Removes a department and detaches its members.
   *
   * @param authentication validated bearer token
   * @param department department name
   */
  @DeleteMapping("/org/departments/{department}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void deleteDepartment(
      JwtAuthenticationToken authentication, @PathVariable String department) {
    enterprise.deleteDepartment(Actor.from(authentication).name(), department);
  }

  /**
   * Creates a team inside a department.
   *
   * @param authentication validated bearer token
   * @param department department name
   * @param request team name
   */
  @PostMapping("/org/departments/{department}/teams")
  @ResponseStatus(HttpStatus.CREATED)
  public void createTeam(
      JwtAuthenticationToken authentication,
      @PathVariable String department,
      @RequestBody OrgNameRequest request) {
    enterprise.createTeam(Actor.from(authentication).name(), department, request);
  }

  /**
   * Renames a team and repoints its members.
   *
   * @param authentication validated bearer token
   * @param department department name
   * @param team current team name
   * @param request replacement name
   */
  @PatchMapping("/org/departments/{department}/teams/{team}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void renameTeam(
      JwtAuthenticationToken authentication,
      @PathVariable String department,
      @PathVariable String team,
      @RequestBody OrgNameRequest request) {
    enterprise.renameTeam(Actor.from(authentication).name(), department, team, request);
  }

  /**
   * Removes a team and detaches its members.
   *
   * @param authentication validated bearer token
   * @param department department name
   * @param team team name
   */
  @DeleteMapping("/org/departments/{department}/teams/{team}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void deleteTeam(
      JwtAuthenticationToken authentication,
      @PathVariable String department,
      @PathVariable String team) {
    enterprise.deleteTeam(Actor.from(authentication).name(), department, team);
  }

  /**
   * Lists managed clients, grouped by account or as individual installations.
   *
   * @param query text matched against member, device, instance, and organization fields
   * @param department optional department filter
   * @param status optional online or compliance status filter
   * @param version optional client version filter
   * @param groupBy {@code user} for account groups or {@code installation} for flat rows
   * @param page zero-based page index
   * @param size page size
   * @return one page of client groups with summary and filter facets
   */
  @GetMapping("/clients")
  public ClientsResponse clients(
      @RequestParam(defaultValue = "") String query,
      @RequestParam(defaultValue = "") String department,
      @RequestParam(defaultValue = "") String status,
      @RequestParam(defaultValue = "") String version,
      @RequestParam(defaultValue = "user") String groupBy,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size) {
    return enterprise.clients(query, department, status, version, groupBy, page, size);
  }

  /**
   * Returns deployment-wide client counts for overview and update dashboards.
   *
   * @return client summary
   */
  @GetMapping("/clients/summary")
  public EnterpriseDtos.ClientSummary clientSummary() {
    return enterprise.clientSummary();
  }

  /**
   * Lists every installation recorded for one account.
   *
   * @param userId account UUID
   * @return installations newest heartbeat first
   */
  @GetMapping("/clients/{userId}/history")
  public List<EnterpriseDtos.ClientRow> clientHistory(@PathVariable UUID userId) {
    return enterprise.clientHistory(userId);
  }

  /**
   * Removes offline installations older than the retention window.
   *
   * @param authentication validated bearer token
   * @param days offline retention days
   * @return number of removed records
   */
  @DeleteMapping("/clients/devices")
  public EnterpriseDtos.DeviceCleanupResponse cleanupClientDevices(
      JwtAuthenticationToken authentication,
      @RequestParam(defaultValue = "30") int days) {
    return enterprise.cleanupClientDevices(Actor.from(authentication).name(), days);
  }

  /**
   * Removes one offline installation of one account.
   *
   * @param authentication validated bearer token
   * @param userId account UUID
   * @param deviceId installation identifier
   */
  @DeleteMapping("/clients/{userId}/devices/{deviceId}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void deleteClientDevice(
      JwtAuthenticationToken authentication,
      @PathVariable UUID userId,
      @PathVariable String deviceId) {
    enterprise.deleteClientDevice(Actor.from(authentication).name(), userId, deviceId);
  }

  /**
   * Renders the deployment bundle for one account's dedicated Host.
   *
   * @param userId account UUID
   * @return rendered cordis patch, ingress snippet, and operator steps
   */
  @GetMapping("/instances/{userId}/provision")
  public ProvisionBundle provisionBundle(@PathVariable UUID userId) {
    return enterprise.provisionBundle(userId);
  }

  /**
   * Revokes one client installation so its policy reads report the device as revoked.
   *
   * @param authentication validated bearer token
   * @param userId account UUID
   * @param deviceId installation identifier
   */
  @PostMapping("/clients/{userId}/devices/{deviceId}/revoke")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void revokeClientDevice(
      JwtAuthenticationToken authentication,
      @PathVariable UUID userId,
      @PathVariable String deviceId) {
    enterprise.setDeviceRevoked(Actor.from(authentication).name(), userId, deviceId, true);
  }

  /**
   * Admits a previously revoked client installation again.
   *
   * @param authentication validated bearer token
   * @param userId account UUID
   * @param deviceId installation identifier
   */
  @DeleteMapping("/clients/{userId}/devices/{deviceId}/revoke")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void restoreClientDevice(
      JwtAuthenticationToken authentication,
      @PathVariable UUID userId,
      @PathVariable String deviceId) {
    enterprise.setDeviceRevoked(Actor.from(authentication).name(), userId, deviceId, false);
  }

  /**
   * Lists uploaded client diagnostics newest first.
   *
   * @param query account or device text filter, empty for all
   * @param page zero-based page index
   * @param size page size
   * @return one page of diagnostics reports
   */
  @GetMapping("/diagnostics")
  public com.dsh.auth.web.PageResponse<DiagnosticRow> diagnostics(
      @RequestParam(defaultValue = "") String query,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "50") int size) {
    return enterprise.diagnostics(query, page, size);
  }

  /**
   * Deletes one stored client diagnostics report.
   *
   * @param authentication validated bearer token
   * @param id report UUID
   */
  @DeleteMapping("/diagnostics/{id}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void deleteDiagnostic(
      JwtAuthenticationToken authentication, @PathVariable UUID id) {
    enterprise.deleteDiagnostic(id);
    audit.record(
        Actor.from(authentication).name(),
        AuditAction.CLIENT_DIAGNOSTIC_DELETED,
        "CLIENT_DIAGNOSTIC",
        id.toString(),
        AuditOutcome.SUCCESS,
        null);
  }

  /**
   * Lists personal access tokens, optionally filtered to one account.
   *
   * @param userId optional account UUID filter
   * @return token metadata without secret values
   */
  @GetMapping("/tokens")
  public List<TokenRow> listTokens(@RequestParam(required = false) UUID userId) {
    return tokens.listAll(userId);
  }

  /**
   * Issues one personal access token for a selected account. The secret is returned once.
   *
   * @param authentication validated bearer token
   * @param request account, label, and optional expiry
   * @return token metadata and plaintext value
   */
  @PostMapping("/tokens")
  @ResponseStatus(HttpStatus.CREATED)
  public CreatedToken createToken(
      JwtAuthenticationToken authentication, @RequestBody AdminTokenRequest request) {
    CreatedToken created = tokens.create(request.userId(), request.name(), request.expiresAt());
    audit.record(
        Actor.from(authentication).name(),
        AuditAction.TOKEN_CREATED,
        "PERSONAL_ACCESS_TOKEN",
        created.token().id().toString(),
        AuditOutcome.SUCCESS,
        "user=" + created.token().username() + ", name=" + created.token().name());
    return created;
  }

  /**
   * Revokes one personal access token.
   *
   * @param authentication validated bearer token
   * @param id token row UUID
   */
  @DeleteMapping("/tokens/{id}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void revokeToken(JwtAuthenticationToken authentication, @PathVariable UUID id) {
    TokenRow revoked = tokens.revoke(id, null);
    audit.record(
        Actor.from(authentication).name(),
        AuditAction.TOKEN_REVOKED,
        "PERSONAL_ACCESS_TOKEN",
        id.toString(),
        AuditOutcome.SUCCESS,
        "user=" + revoked.username() + ", name=" + revoked.name());
  }

  /**
   * Lists quotas and current-month usage.
   *
   * @param query text matched against member, department, and main model fields
   * @param department optional department filter
   * @param status optional quota status filter
   * @param sort ordering key: {@code usage}, {@code cost}, {@code risk}, or {@code name}
   * @param page zero-based page index
   * @param size page size
   * @return one page of quotas with unfiltered aggregates and department policies
   */
  @GetMapping("/quotas")
  public QuotaResponse quotas(
      @RequestParam(defaultValue = "") String query,
      @RequestParam(defaultValue = "") String department,
      @RequestParam(defaultValue = "") String status,
      @RequestParam(defaultValue = "usage") String sort,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size) {
    return enterprise.quotas(query, department, status, sort, page, size);
  }

  /**
   * Lists one month of per-account usage rows behind the quota dashboard.
   *
   * @param month `YYYY-MM`, defaulting to the current month when absent
   * @return ledger rows and month totals
   */
  @GetMapping("/quotas/ledger")
  public QuotaLedgerResponse quotaLedger(@RequestParam(defaultValue = "") String month) {
    return enterprise.quotaLedger(month);
  }

  /**
   * Exports one month of quota ledger rows as UTF-8 CSV.
   *
   * @param authentication validated bearer token
   * @param month `YYYY-MM`, defaulting to the current month when absent
   * @return CSV attachment
   */
  @GetMapping("/quotas/ledger/export")
  public ResponseEntity<byte[]> exportQuotaLedger(
      JwtAuthenticationToken authentication,
      @RequestParam(defaultValue = "") String month) {
    audit.record(
        Actor.from(authentication).name(),
        AuditAction.USAGE_EXPORTED,
        "QUOTA_LEDGER",
        month,
        AuditOutcome.SUCCESS,
        "month=" + month);
    return ResponseEntity.ok()
        .header(
            HttpHeaders.CONTENT_DISPOSITION,
            ContentDisposition.attachment().filename("quota-ledger.csv").build().toString())
        .contentType(new MediaType("text", "csv", StandardCharsets.UTF_8))
        .body(enterprise.quotaLedgerCsv(month).getBytes(StandardCharsets.UTF_8));
  }

  /**
   * Replaces one account's quota.
   *
   * @param authentication validated bearer token
   * @param userId account UUID
   * @param request new allowance
   * @return the updated row
   */
  @PutMapping("/quotas/{userId}")
  public QuotaRow updateQuota(
      JwtAuthenticationToken authentication,
      @PathVariable UUID userId,
      @Valid @RequestBody QuotaUpdateRequest request) {
    return enterprise.updateQuota(Actor.from(authentication).name(), userId, request);
  }

  /**
   * Lists department quotas with current-month usage.
   *
   * @return department quota rows
   */
  @GetMapping("/quotas/orgs")
  public List<OrgQuotaRow> orgQuotas() {
    return enterprise.orgQuotas();
  }

  /**
   * Replaces one department's quota and over-limit action.
   *
   * @param authentication validated bearer token
   * @param department department name
   * @param request new allowance
   * @return the updated department row
   */
  @PutMapping("/quotas/orgs/{department}")
  public OrgQuotaRow updateOrgQuota(
      JwtAuthenticationToken authentication,
      @PathVariable String department,
      @Valid @RequestBody OrgQuotaUpdateRequest request) {
    return enterprise.updateOrgQuota(Actor.from(authentication).name(), department, request);
  }

  /**
   * Returns published releases newest first.
   *
   * @return update history
   */
  @GetMapping("/updates/history")
  public List<UpdateReleaseRow> updateHistory() {
    return enterprise.updateHistory();
  }

  /**
   * Returns current rollout progress by department and pre-release checks.
   *
   * @return rollout data
   */
  @GetMapping("/updates/rollout")
  public UpdateRolloutResponse updateRollout(
      @RequestParam(required = false) String target) {
    return enterprise.updateRollout(target);
  }

  /**
   * Records a release and makes it current for its channel.
   *
   * @param authentication validated bearer token
   * @param request release values
   * @return the recorded release
   */
  @PostMapping("/updates/publish")
  @ResponseStatus(HttpStatus.CREATED)
  public UpdateReleaseRow publishUpdate(
      JwtAuthenticationToken authentication,
      @RequestBody EnterpriseConfig.UpdateChannel request) {
    return enterprise.publishUpdate(Actor.from(authentication).name(), request);
  }

  /**
   * Rolls one channel back to a recorded release at full rollout.
   *
   * @param authentication validated bearer token
   * @param id recorded release UUID
   * @return the release recorded for the rollback
   */
  @PostMapping("/updates/{id}/rollback")
  public UpdateReleaseRow rollbackUpdate(
      JwtAuthenticationToken authentication,
      @PathVariable UUID id,
      @RequestBody(required = false) EnterpriseDtos.RollbackRequest request) {
    return enterprise.rollbackUpdate(
        Actor.from(authentication).name(), id, request == null ? null : request.reason());
  }

  /**
   * Deletes one recorded release from update history.
   *
   * @param authentication validated bearer token
   * @param id recorded release UUID
   */
  @DeleteMapping("/updates/{id}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void deleteUpdate(JwtAuthenticationToken authentication, @PathVariable UUID id) {
    enterprise.deleteUpdateRelease(Actor.from(authentication).name(), id);
  }

  /**
   * Lists uploaded desktop installer packages newest first.
   *
   * @return uploaded installer rows
   */
  @GetMapping("/updates/packages")
  public List<DesktopUpdatePackageRow> desktopUpdatePackages() {
    return enterprise.desktopUpdatePackages();
  }

  /**
   * Uploads or replaces one desktop installer for a channel, version, and platform target.
   *
   * @param authentication validated bearer token
   * @param file installer binary
   * @param channel update channel
   * @param version release version
   * @param target platform target such as {@code win-x64}
   * @return the stored installer row
   * @throws IOException when the uploaded package cannot be read
   */
  @PostMapping(value = "/updates/packages", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  @ResponseStatus(HttpStatus.CREATED)
  public DesktopUpdatePackageRow uploadDesktopUpdatePackage(
      JwtAuthenticationToken authentication,
      @RequestParam("file") MultipartFile file,
      @RequestParam String channel,
      @RequestParam String version,
      @RequestParam String target)
      throws IOException {
    return enterprise.uploadDesktopUpdatePackage(
        Actor.from(authentication).name(),
        channel,
        version,
        target,
        file.getOriginalFilename(),
        file.getContentType(),
        file.getBytes());
  }

  /**
   * Deletes one uploaded desktop installer.
   *
   * @param authentication validated bearer token
   * @param id installer UUID
   */
  @DeleteMapping("/updates/packages/{id}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void deleteDesktopUpdatePackage(
      JwtAuthenticationToken authentication, @PathVariable UUID id) {
    enterprise.deleteDesktopUpdatePackage(Actor.from(authentication).name(), id);
  }

  /**
   * Lists provider credential status with a masked hint instead of the stored value.
   *
   * @return one status per configured provider
   */
  @GetMapping("/providers/credentials")
  public List<ProviderCredentialStatus> providerCredentials() {
    return enterprise.providerCredentialStatuses();
  }

  /**
   * Probes every configured provider without sending its credential.
   *
   * @return reachability and latency of each provider
   */
  @GetMapping("/providers/health")
  public List<ProviderHealth> providerHealth() {
    return enterprise.providerHealth();
  }

  /**
   * Delivers a test event to the configured notification webhook.
   *
   * @return delivery result
   */
  @PostMapping("/webhook/test")
  public WebhookTestResult testWebhook() {
    return enterprise.testWebhook();
  }

  /**
   * Returns the license state computed from the configured subject, expiry, and seats.
   *
   * @return license status
   */
  @GetMapping("/license")
  public LicenseStatus licenseStatus() {
    return enterprise.licenseStatus();
  }

  /**
   * Stores one provider's upstream credential.
   *
   * @param authentication validated bearer token
   * @param providerId provider id
   * @param request write-only credential
   * @return the updated status
   */
  @PutMapping("/providers/{providerId}/credential")
  public ProviderCredentialStatus setProviderCredential(
      JwtAuthenticationToken authentication,
      @PathVariable String providerId,
      @Valid @RequestBody ProviderCredentialRequest request) {
    return enterprise.setProviderCredential(
        Actor.from(authentication).name(), providerId, request.apiKey());
  }

  /**
   * Removes one provider's stored credential.
   *
   * @param authentication validated bearer token
   * @param providerId provider id
   */
  @DeleteMapping("/providers/{providerId}/credential")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void clearProviderCredential(
      JwtAuthenticationToken authentication, @PathVariable String providerId) {
    enterprise.clearProviderCredential(Actor.from(authentication).name(), providerId);
  }

  /**
   * Lists catalog entries grouped by package name.
   *
   * @param query text matched against package name, title, description, and tags
   * @param status optional grouped status filter
   * @param type optional package type filter
   * @param page zero-based page index
   * @param size page size
   * @return one page of plugin groups with catalog-wide status counts
   */
  @GetMapping("/plugins")
  public EnterpriseDtos.PluginCatalogResponse plugins(
      @RequestParam(defaultValue = "") String query,
      @RequestParam(defaultValue = "") String status,
      @RequestParam(defaultValue = "") String type,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size) {
    return enterprise.plugins(query, status, type, page, size);
  }

  /**
   * Creates a catalog entry.
   *
   * @param authentication validated bearer token
   * @param request entry fields
   * @return created entry
   */
  @PostMapping("/plugins")
  @ResponseStatus(HttpStatus.CREATED)
  public PluginResponse createPlugin(
      JwtAuthenticationToken authentication, @Valid @RequestBody PluginRequest request) {
    return enterprise.createPlugin(Actor.from(authentication).name(), request);
  }

  /**
   * Replaces a catalog entry.
   *
   * @param authentication validated bearer token
   * @param id entry UUID
   * @param request entry fields
   * @return updated entry
   */
  @PutMapping("/plugins/{id}")
  public PluginResponse updatePlugin(
      JwtAuthenticationToken authentication,
      @PathVariable UUID id,
      @Valid @RequestBody PluginRequest request) {
    return enterprise.updatePlugin(Actor.from(authentication).name(), id, request);
  }

  /**
   * Deletes a catalog entry.
   *
   * @param authentication validated bearer token
   * @param id entry UUID
   */
  @DeleteMapping("/plugins/{id}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void deletePlugin(JwtAuthenticationToken authentication, @PathVariable UUID id) {
    enterprise.deletePlugin(Actor.from(authentication).name(), id);
  }

  /**
   * Uploads or replaces one plugin package for an existing catalog entry.
   *
   * @param authentication validated bearer token
   * @param id catalog entry UUID
   * @param file gzipped npm package
   * @return the catalog entry returned to review
   * @throws IOException when the uploaded package cannot be read
   */
  @PostMapping(value = "/plugins/{id}/artifact", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  public PluginResponse uploadPluginArtifact(
      JwtAuthenticationToken authentication,
      @PathVariable UUID id,
      @RequestParam("file") MultipartFile file)
      throws IOException {
    return enterprise.uploadPluginArtifact(
        Actor.from(authentication).name(),
        id,
        file.getOriginalFilename(),
        file.getContentType(),
        file.getBytes());
  }

  /**
   * Downloads one uploaded package so an administrator can review it before approval.
   *
   * @param id catalog entry UUID
   * @return the uploaded gzipped package
   */
  @GetMapping("/plugins/{id}/artifact")
  public ResponseEntity<byte[]> pluginArtifact(@PathVariable UUID id) {
    PluginArtifactContent artifact = enterprise.pluginArtifact(id, false);
    return ResponseEntity.ok()
        .contentType(MediaType.parseMediaType(artifact.contentType()))
        .header(
            HttpHeaders.CONTENT_DISPOSITION,
            ContentDisposition.attachment().filename(artifact.filename()).build().toString())
        .body(artifact.content());
  }
}
