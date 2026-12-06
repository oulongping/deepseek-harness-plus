package com.dsh.auth.enterprise;

import com.dsh.auth.security.Actor;
import com.dsh.auth.web.ApiException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Server-side model gateway. Signed-in clients send Messages-protocol requests with their
 * enterprise access token in {@code x-api-key}; this gateway checks the model against the
 * account's scope and forwards the request with the provider credential the console stored.
 * The upstream credential never reaches a client.
 */
@RestController
public class EnterpriseLlmGatewayController {

  private static final String PREFIX = "/api/enterprise/llm";
  private static final List<String> FORWARDED_HEADERS =
      List.of("content-type", "accept", "anthropic-version", "anthropic-beta", "user-agent");

  private final EnterpriseService enterprise;
  private final ObjectMapper objectMapper;
  private final HttpClient httpClient =
      HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();

  /**
   * Creates the gateway.
   *
   * @param enterprise enterprise policy and credential lookup
   * @param objectMapper JSON mapper
   */
  public EnterpriseLlmGatewayController(EnterpriseService enterprise, ObjectMapper objectMapper) {
    this.enterprise = enterprise;
    this.objectMapper = objectMapper;
  }

  /**
   * Forwards one model request to the provider that owns the requested model.
   *
   * @param authentication validated enterprise access token
   * @param request client request
   * @param response client response, streamed from the provider
   * @throws IOException when the response cannot be written
   */
  @RequestMapping(PREFIX + "/**")
  public void proxy(
      JwtAuthenticationToken authentication,
      HttpServletRequest request,
      HttpServletResponse response)
      throws IOException {
    UUID userId = Actor.from(authentication).id();
    String method = request.getMethod();
    if (!method.equals("POST")) {
      throw new ApiException(
          HttpStatus.METHOD_NOT_ALLOWED, "GATEWAY_METHOD_UNSUPPORTED", "不支持的网关请求方法");
    }
    byte[] body = request.getInputStream().readAllBytes();
    String model = modelOf(body);
    EnterpriseService.QuotaDecision quota = enterprise.resolveQuota(userId, model);
    if (quota.outcome() == EnterpriseService.QuotaOutcome.BLOCK) {
      throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "QUOTA_EXHAUSTED", quota.message());
    }
    String effectiveModel = quota.model();
    if (!effectiveModel.equals(model)) {
      body = withModel(body, effectiveModel);
    }
    EnterpriseService.GatewayTarget target = enterprise.resolveGatewayTarget(userId, effectiveModel);
    String endpoint = target.endpoint() == null ? "" : target.endpoint().trim();
    if (!endpoint.startsWith("http://") && !endpoint.startsWith("https://")) {
      throw new ApiException(
          HttpStatus.BAD_GATEWAY, "PROVIDER_ENDPOINT_INVALID", "供应商地址无效");
    }
    String suffix = suffixOf(request);
    String query = request.getQueryString();
    URI upstream =
        URI.create(
            endpoint.replaceAll("/+$", "") + suffix + (query == null ? "" : "?" + query));
    HttpRequest.Builder builder =
        HttpRequest.newBuilder(upstream)
            .timeout(Duration.ofMinutes(10))
            .POST(HttpRequest.BodyPublishers.ofByteArray(body));
    for (String name : FORWARDED_HEADERS) {
      String value = request.getHeader(name);
      if (value != null) {
        builder.header(name, value);
      }
    }
    builder.header("x-api-key", target.apiKey());
    HttpResponse<InputStream> upstreamResponse;
    try {
      upstreamResponse = httpClient.send(builder.build(), HttpResponse.BodyHandlers.ofInputStream());
    } catch (InterruptedException interrupted) {
      Thread.currentThread().interrupt();
      throw new ApiException(
          HttpStatus.BAD_GATEWAY, "PROVIDER_UNREACHABLE", "供应商请求被中断");
    } catch (IOException failure) {
      throw new ApiException(
          HttpStatus.BAD_GATEWAY, "PROVIDER_UNREACHABLE", "供应商不可达");
    }
    response.setStatus(upstreamResponse.statusCode());
    response.setHeader("x-dsh-quota-action", quota.outcome().name().toLowerCase());
    if (!effectiveModel.equals(model)) {
      response.setHeader("x-dsh-quota-model", effectiveModel);
    }
    upstreamResponse.headers().firstValue("content-type").ifPresent(response::setContentType);
    upstreamResponse.headers().firstValue("cache-control").ifPresent(value -> response.setHeader("cache-control", value));
    try (InputStream stream = upstreamResponse.body()) {
      stream.transferTo(response.getOutputStream());
    }
    response.flushBuffer();
  }

  /**
   * Replace the request body's model with the deployment's fallback model.
   *
   * @param body - validated JSON request body
   * @param model - authorized fallback model id
   * @return the rewritten request body
   */
  private byte[] withModel(byte[] body, String model) {
    try {
      JsonNode root = objectMapper.readTree(body);
      if (!(root instanceof com.fasterxml.jackson.databind.node.ObjectNode object)) {
        throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_REQUEST_BODY", "请求体不是有效 JSON 对象");
      }
      object.put("model", model);
      return objectMapper.writeValueAsBytes(object);
    } catch (IOException failure) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_REQUEST_BODY", "请求体不是有效 JSON");
    }
  }

  private String modelOf(byte[] body) {
    if (body.length == 0) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "MODEL_REQUIRED", "请求缺少模型");
    }
    try {
      JsonNode root = objectMapper.readTree(body);
      JsonNode model = root == null ? null : root.get("model");
      if (model == null || !model.isTextual() || model.asText().isBlank()) {
        throw new ApiException(HttpStatus.BAD_REQUEST, "MODEL_REQUIRED", "请求缺少模型");
      }
      return model.asText();
    } catch (IOException failure) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_REQUEST_BODY", "请求体不是有效 JSON");
    }
  }

  private static String suffixOf(HttpServletRequest request) {
    String uri = request.getRequestURI();
    String suffix = uri.length() <= PREFIX.length() ? "/" : uri.substring(PREFIX.length());
    return suffix.startsWith("/") ? suffix : "/" + suffix;
  }
}
