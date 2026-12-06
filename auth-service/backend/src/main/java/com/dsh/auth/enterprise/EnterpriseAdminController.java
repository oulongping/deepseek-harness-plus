package com.dsh.auth.enterprise;

import com.dsh.auth.enterprise.EnterpriseDtos.ClientsResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.OrgResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.OrgQuotaRow;
import com.dsh.auth.enterprise.EnterpriseDtos.OrgQuotaUpdateRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.OrgUpdateRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.OverviewResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.PluginRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.PluginResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.ProviderCredentialRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.ProviderCredentialStatus;
import com.dsh.auth.enterprise.EnterpriseDtos.ProviderHealth;
import com.dsh.auth.enterprise.EnterpriseDtos.QuotaResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.QuotaRow;
import com.dsh.auth.enterprise.EnterpriseDtos.QuotaUpdateRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.ReconciliationResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.LicenseStatus;
import com.dsh.auth.enterprise.EnterpriseDtos.RoleDefinition;
import com.dsh.auth.enterprise.EnterpriseDtos.RoleDefinitionsResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.RoleInput;
import com.dsh.auth.enterprise.EnterpriseDtos.RolesResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.UpdateReleaseRow;
import com.dsh.auth.enterprise.EnterpriseDtos.UpdateRolloutResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.UsageResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.WebhookTestResult;
import com.dsh.auth.security.Actor;
import jakarta.validation.Valid;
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

/** Enterprise administration console API. Every route requires the {@code ROLE_ADMIN} authority. */
@RestController
@RequestMapping("/api/admin/enterprise")
public class EnterpriseAdminController {

  private final EnterpriseService enterprise;
  private final ScimService scim;
  private final EnterpriseRoleService roles;

  /**
   * Creates the controller.
   *
   * @param enterprise enterprise service
   * @param scim SCIM integration service
   * @param roles role and permission service
   */
  public EnterpriseAdminController(
      EnterpriseService enterprise, ScimService scim, EnterpriseRoleService roles) {
    this.enterprise = enterprise;
    this.scim = scim;
    this.roles = roles;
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
   * Returns overview tiles.
   *
   * @return overview data
   */
  @GetMapping("/overview")
  public OverviewResponse overview() {
    return enterprise.overview();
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
      @RequestParam(defaultValue = "30") int days) {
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
   * @return member rows
   */
  @GetMapping("/org/members")
  public List<EnterpriseDtos.OrgMember> orgMembers() {
    return enterprise.orgMembers();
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
   * Lists managed clients.
   *
   * @return clients and rollout policy
   */
  @GetMapping("/clients")
  public ClientsResponse clients() {
    return enterprise.clients();
  }

  /**
   * Lists quotas and current-month usage.
   *
   * @return quota data
   */
  @GetMapping("/quotas")
  public QuotaResponse quotas() {
    return enterprise.quotas();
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
    return enterprise.quotas().organizations();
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
  public UpdateRolloutResponse updateRollout() {
    return enterprise.updateRollout();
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
      JwtAuthenticationToken authentication, @PathVariable UUID id) {
    return enterprise.rollbackUpdate(Actor.from(authentication).name(), id);
  }

  /**
   * Lists provider credential status without exposing values.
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
   * Lists catalog entries.
   *
   * @return catalog entries
   */
  @GetMapping("/plugins")
  public List<PluginResponse> plugins() {
    return enterprise.plugins();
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
}
