package com.dsh.auth.enterprise;

import com.dsh.auth.enterprise.EnterpriseDtos.ClientConfigResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.CreatedToken;
import com.dsh.auth.enterprise.EnterpriseDtos.DesktopUpdatePackageContent;
import com.dsh.auth.enterprise.EnterpriseDtos.DiagnosticReportRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.DiagnosticRow;
import com.dsh.auth.enterprise.EnterpriseDtos.HeartbeatRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.TokenRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.TokenRow;
import com.dsh.auth.enterprise.EnterpriseDtos.HeartbeatResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.LocalUsageRowRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.ClientUsageSummary;
import com.dsh.auth.enterprise.EnterpriseDtos.PluginArtifactContent;
import com.dsh.auth.enterprise.EnterpriseDtos.PluginCallUsageRowRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.PluginResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.PluginSubmissionRow;
import com.dsh.auth.enterprise.EnterpriseDtos.PublicDesktopUpdatePackageRow;
import com.dsh.auth.enterprise.EnterpriseDtos.PublicPluginRow;
import com.dsh.auth.enterprise.EnterpriseDtos.UsageReportRequest;
import com.dsh.auth.security.Actor;
import com.dsh.auth.web.ApiException;
import jakarta.validation.Valid;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** Configuration and usage endpoints consumed by authenticated DSH clients. */
@RestController
@RequestMapping("/api/enterprise")
public class EnterpriseClientController {

  private final EnterpriseService enterprise;
  private final PersonalAccessTokenService tokens;

  /**
   * Creates the controller.
   *
   * @param enterprise enterprise service
   * @param tokens personal access token service
   */
  public EnterpriseClientController(
      EnterpriseService enterprise, PersonalAccessTokenService tokens) {
    this.enterprise = enterprise;
    this.tokens = tokens;
  }

  /**
   * Lists the signed-in account's personal access tokens.
   *
   * @param authentication validated bearer token
   * @return token metadata without secret values
   */
  @GetMapping("/tokens")
  public List<TokenRow> listTokens(JwtAuthenticationToken authentication) {
    return tokens.list(Actor.from(authentication).id());
  }

  /**
   * Issues one personal access token for the signed-in account. The secret is returned once.
   *
   * @param authentication validated bearer token
   * @param request token label and optional expiry
   * @return token metadata and plaintext value
   */
  @PostMapping("/tokens")
  @ResponseStatus(HttpStatus.CREATED)
  public CreatedToken createToken(
      JwtAuthenticationToken authentication, @RequestBody TokenRequest request) {
    return tokens.create(Actor.from(authentication).id(), request.name(), request.expiresAt());
  }

  /**
   * Revokes one of the signed-in account's personal access tokens.
   *
   * @param authentication validated bearer token
   * @param id token row UUID
   */
  @DeleteMapping("/tokens/{id}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void revokeToken(
      JwtAuthenticationToken authentication, @PathVariable UUID id) {
    tokens.revoke(id, Actor.from(authentication).id());
  }

  /**
   * Stores one sanitized diagnostics report uploaded by the signed-in client.
   *
   * @param authentication validated bearer token
   * @param request diagnostics payload
   * @return the stored report
   */
  @PostMapping("/diagnostics")
  @ResponseStatus(HttpStatus.CREATED)
  public DiagnosticRow reportDiagnostic(
      JwtAuthenticationToken authentication,
      @RequestBody DiagnosticReportRequest request) {
    return enterprise.reportDiagnostic(Actor.from(authentication).id(), request);
  }

  /**
   * Returns the signed-in client's effective policy and quota.
   *
   * @param authentication validated bearer token
   * @param deviceId installation identifier used to evaluate the update rollout
   * @return client configuration
   */
  @GetMapping("/config")
  public ClientConfigResponse config(
      JwtAuthenticationToken authentication,
      @RequestHeader(value = "x-dsh-device-id", required = false) String deviceId) {
    UUID userId = Actor.from(authentication).id();
    enterprise.assertLicenseOperational();
    enterprise.assertClientAuthorized(userId);
    return enterprise.clientConfig(userId, deviceId);
  }

  /**
   * Records one client heartbeat and acknowledges the current policy version.
   *
   * @param authentication validated bearer token
   * @param request device identity and acknowledged policy version
   * @return the current policy version and whether the client is up to date
   */
  @PostMapping("/heartbeat")
  public HeartbeatResponse heartbeat(
      JwtAuthenticationToken authentication, @Valid @RequestBody HeartbeatRequest request) {
    return enterprise.heartbeat(Actor.from(authentication).id(), request);
  }

  /**
   * Records one usage report.
   *
   * @param authentication validated bearer token
   * @param request usage fields
   */
  @PostMapping("/usage")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void reportUsage(
      JwtAuthenticationToken authentication, @Valid @RequestBody UsageReportRequest request) {
    enterprise.reportUsage(Actor.from(authentication).id(), request);
  }

  /**
   * Records the local per-model counts one installation observed for reconciliation.
   *
   * @param authentication validated bearer token
   * @param rows local counts per device, day, and model
   */
  @PostMapping("/local-usage")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void reportLocalUsage(
      JwtAuthenticationToken authentication, @RequestBody List<LocalUsageRowRequest> rows) {
    enterprise.reportLocalUsage(Actor.from(authentication).id(), rows);
  }

  /**
   * Records the cumulative per-day calls one installation observed for plugin and skill packages.
   *
   * @param authentication validated bearer token
   * @param rows cumulative call counts per device, package, and day
   */
  @PostMapping("/plugin-usage")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void reportPluginCalls(
      JwtAuthenticationToken authentication, @RequestBody List<PluginCallUsageRowRequest> rows) {
    enterprise.reportPluginCalls(Actor.from(authentication).id(), rows);
  }

  /**
   * Publishes the private plugin-market index. The endpoint is readable without a token so the
   * DSH plugin-market service can fetch it from the Host.
   *
   * @return index document
   */
  @GetMapping("/plugin-market/index.json")
  public Map<String, Object> pluginIndex() {
    return enterprise.pluginIndex();
  }

  /**
   * Returns the signed-in user's server-side usage summary for the last few days and this month.
   *
   * @param authentication validated bearer token
   * @param days number of daily buckets to include (1-31)
   * @return authoritative per-day, per-model, and monthly totals
   */
  @GetMapping("/usage/summary")
  public ClientUsageSummary usageSummary(
      JwtAuthenticationToken authentication, @RequestParam(defaultValue = "7") int days) {
    return enterprise.clientUsageSummary(Actor.from(authentication).id(), days);
  }

  /**
   * Publishes the Ed25519 public key clients pin to verify update feeds and plugin artifacts.
   *
   * @return signing algorithm and Base64 public key
   */
  @GetMapping("/distribution/public-key")
  public Map<String, String> distributionPublicKey() {
    return enterprise.distributionPublicKey();
  }

  /**
   * Lists the plugin packages the signed-in account submitted to the enterprise market.
   *
   * @param authentication validated bearer token
   * @return submissions and their review status, newest first
   */
  @GetMapping("/plugin-submissions")
  public List<PluginSubmissionRow> pluginSubmissions(JwtAuthenticationToken authentication) {
    return enterprise.pluginSubmissions(Actor.from(authentication).name());
  }

  /**
   * Accepts one plugin package a signed-in DSH client built or imported locally.
   *
   * @param authentication validated bearer token
   * @param file gzipped npm package
   * @param name package name declared by the package
   * @param title display title
   * @param version package version
   * @param description package description
   * @param detail detail Markdown document shown on the client detail page
   * @param type catalog entry category; defaults to PLUGIN
   * @return the pending catalog entry
   * @throws IOException when the uploaded package cannot be read
   */
  @PostMapping(value = "/plugin-submissions", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  @ResponseStatus(HttpStatus.CREATED)
  public PluginResponse submitPlugin(
      JwtAuthenticationToken authentication,
      @RequestParam("file") MultipartFile file,
      @RequestParam String name,
      @RequestParam(required = false) String title,
      @RequestParam(required = false) String version,
      @RequestParam(required = false) String description,
      @RequestParam(required = false) String detail,
      @RequestParam(required = false) String type)
      throws IOException {
    byte[] content = file.getBytes();
    if (content.length < 2 || (content[0] & 0xff) != 0x1f || (content[1] & 0xff) != 0x8b) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "PLUGIN_ARTIFACT_INVALID", "插件包必须是 .tgz 文件");
    }
    return enterprise.submitPlugin(
        Actor.from(authentication).name(),
        name,
        title,
        version,
        description,
        detail,
        type,
        file.getOriginalFilename(),
        file.getContentType(),
        content);
  }

  /**
   * Serves one approved plugin package for installation through the client policy. The endpoint is
   * public like the plugin index; pending submissions stay hidden.
   *
   * @param id catalog entry UUID
   * @return the gzipped package
   */
  @GetMapping({"/plugin-artifacts/{id}", "/plugin-artifacts/{id}/package.tgz"})
  public ResponseEntity<byte[]> pluginArtifact(@PathVariable UUID id) {
    PluginArtifactContent artifact = enterprise.pluginArtifact(id, true);
    return ResponseEntity.ok()
        .contentType(MediaType.parseMediaType(artifact.contentType()))
        .header(
            HttpHeaders.CONTENT_DISPOSITION,
            ContentDisposition.attachment().filename(artifact.filename()).build().toString())
        .header("X-DSH-Sha256", artifact.sha256())
        .header("X-DSH-Signature", artifact.signature())
        .body(artifact.content());
  }

  /**
   * Serves electron-updater metadata for one platform target and channel file. Public so the
   * packaged desktop updater can query the feed without a browser session.
   *
   * @param target platform target such as {@code win-x64}
   * @param file channel metadata filename such as {@code stable.yml}
   * @return YAML feed document
   */
  @GetMapping("/updates/feed/{target}/{file}")
  public ResponseEntity<String> desktopUpdateFeed(
      @PathVariable String target, @PathVariable String file) {
    String yaml = enterprise.desktopUpdateFeed(target, file);
    return ResponseEntity.ok()
        .contentType(MediaType.parseMediaType("text/yaml;charset=UTF-8"))
        .header(HttpHeaders.CACHE_CONTROL, "no-store")
        .body(yaml);
  }

  /**
   * Lists approved enterprise plugins for the public homepage.
   *
   * @return one row per approved plugin package
   */
  @GetMapping("/plugins")
  public List<PublicPluginRow> publicPlugins() {
    return enterprise.publicPlugins();
  }

  /**
   * Lists uploaded desktop installers for the public homepage.
   *
   * @return installer rows newest first
   */
  @GetMapping("/updates/packages")
  public List<PublicDesktopUpdatePackageRow> desktopUpdatePackages() {
    return enterprise.publicDesktopUpdatePackages();
  }

  /**
   * Serves one uploaded desktop installer for the packaged updater. Public like the feed metadata
   * because electron-updater downloads the file without a bearer token.
   *
   * @param id installer UUID
   * @return installer bytes
   */
  @GetMapping("/updates/packages/{id}/download")
  public ResponseEntity<byte[]> desktopUpdatePackage(@PathVariable UUID id) {
    DesktopUpdatePackageContent artifact = enterprise.desktopUpdatePackage(id);
    return ResponseEntity.ok()
        .contentType(MediaType.parseMediaType(artifact.contentType()))
        .header(
            HttpHeaders.CONTENT_DISPOSITION,
            ContentDisposition.attachment().filename(artifact.filename()).build().toString())
        .body(artifact.content());
  }
}
