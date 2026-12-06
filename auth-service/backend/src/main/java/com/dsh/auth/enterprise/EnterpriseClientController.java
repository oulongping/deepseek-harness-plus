package com.dsh.auth.enterprise;

import com.dsh.auth.enterprise.EnterpriseDtos.ClientConfigResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.HeartbeatRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.HeartbeatResponse;
import com.dsh.auth.enterprise.EnterpriseDtos.LocalUsageRowRequest;
import com.dsh.auth.enterprise.EnterpriseDtos.UsageReportRequest;
import com.dsh.auth.security.Actor;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Configuration and usage endpoints consumed by authenticated DSH clients. */
@RestController
@RequestMapping("/api/enterprise")
public class EnterpriseClientController {

  private final EnterpriseService enterprise;

  /**
   * Creates the controller.
   *
   * @param enterprise enterprise service
   */
  public EnterpriseClientController(EnterpriseService enterprise) {
    this.enterprise = enterprise;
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
    return enterprise.clientConfig(Actor.from(authentication).id(), deviceId);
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
   * Publishes the private plugin-market index. The endpoint is readable without a token so the
   * DSH plugin-market service can fetch it from the Host.
   *
   * @return index document
   */
  @GetMapping("/plugin-market/index.json")
  public Map<String, Object> pluginIndex() {
    return enterprise.pluginIndex();
  }
}
