package com.dsh.auth.enterprise;

import com.dsh.auth.security.Actor;
import com.dsh.auth.web.ApiException;
import io.micrometer.core.instrument.MeterRegistry;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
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

  private static final Logger LOG = LoggerFactory.getLogger(EnterpriseLlmGatewayController.class);
  private static final String PREFIX = "/api/enterprise/llm";
  private static final int MAX_REQUEST_BYTES = 64 * 1024 * 1024;
  private static final int MAX_CAPTURE_BYTES = 16 * 1024 * 1024;
  private static final int MAX_SSE_LINE_BYTES = 256 * 1024;
  private static final List<String> COMMON_HEADERS =
      List.of("content-type", "accept", "user-agent");
  private static final List<String> ANTHROPIC_HEADERS =
      List.of("anthropic-version", "anthropic-beta");
  private static final List<String> OPENAI_HEADERS =
      List.of("openai-beta", "openai-organization");

  private final EnterpriseService enterprise;
  private final ObjectMapper objectMapper;
  private final MeterRegistry meterRegistry;
  private final HttpClient httpClient =
      HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();

  /**
   * Creates the gateway.
   *
   * @param enterprise enterprise policy and credential lookup
   * @param objectMapper JSON mapper
   * @param meterRegistry metrics registry for request, token, and quota counters
   */
  public EnterpriseLlmGatewayController(
      EnterpriseService enterprise, ObjectMapper objectMapper, MeterRegistry meterRegistry) {
    this.enterprise = enterprise;
    this.objectMapper = objectMapper;
    this.meterRegistry = meterRegistry;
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
    enterprise.assertLicenseOperational();
    enterprise.assertClientAuthorized(userId);
    byte[] body = readBounded(request.getInputStream());
    String model = modelOf(body);
    EnterpriseService.QuotaDecision quota = enterprise.resolveQuota(userId, model);
    if (quota.outcome() == EnterpriseService.QuotaOutcome.BLOCK) {
      meterRegistry.counter("dsh.gateway.quota_blocked", "model", model).increment();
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
    String protocol = target.protocol() == null || target.protocol().isBlank()
        ? "anthropic"
        : target.protocol().trim().toLowerCase(Locale.ROOT);
    if (protocol.equals("openai-chat")) {
      body = withOpenAiChatStreamUsage(body);
    }
    String suffix = upstreamSuffix(protocol, endpoint, suffixOf(request));
    String query = request.getQueryString();
    URI upstream =
        URI.create(
            endpoint.replaceAll("/+$", "") + suffix + (query == null ? "" : "?" + query));
    HttpRequest.Builder builder =
        HttpRequest.newBuilder(upstream)
            .timeout(Duration.ofMinutes(10))
            .POST(HttpRequest.BodyPublishers.ofByteArray(body));
    for (String name : COMMON_HEADERS) {
      String value = request.getHeader(name);
      if (value != null) {
        builder.header(name, value);
      }
    }
    if (protocol.equals("anthropic")) {
      for (String name : ANTHROPIC_HEADERS) {
        String value = request.getHeader(name);
        if (value != null) {
          builder.header(name, value);
        }
      }
      builder.header("x-api-key", target.apiKey());
    } else if (protocol.equals("openai-chat") || protocol.equals("openai-responses")) {
      for (String name : OPENAI_HEADERS) {
        String value = request.getHeader(name);
        if (value != null) {
          builder.header(name, value);
        }
      }
      builder.header("Authorization", "Bearer " + target.apiKey());
    } else {
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "PROVIDER_PROTOCOL_UNSUPPORTED", "不支持的供应商协议: " + protocol);
    }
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
    int statusCode = upstreamResponse.statusCode();
    response.setStatus(statusCode);
    response.setHeader("x-dsh-quota-action", quota.outcome().name().toLowerCase(Locale.ROOT));
    if (!effectiveModel.equals(model)) {
      response.setHeader("x-dsh-quota-model", effectiveModel);
    }
    String contentType = upstreamResponse.headers().firstValue("content-type").orElse("");
    if (!contentType.isBlank()) {
      response.setContentType(contentType);
    }
    upstreamResponse.headers().firstValue("cache-control").ifPresent(value -> response.setHeader("cache-control", value));
    UsageCapture capture = new UsageCapture();
    boolean completed = false;
    meterRegistry.counter(
        "dsh.gateway.requests",
        "model", effectiveModel,
        "status", Integer.toString(statusCode)).increment();
    try (InputStream stream = upstreamResponse.body()) {
      if (statusCode >= 200 && statusCode < 300 && contentType.toLowerCase(Locale.ROOT).contains("text/event-stream")) {
        completed = relaySse(stream, response.getOutputStream(), capture);
      } else {
        completed = relayOther(stream, response.getOutputStream(), statusCode >= 200 && statusCode < 300, capture);
      }
    } finally {
      if (statusCode >= 200 && statusCode < 300
          && (completed || capture.inputTokens > 0 || capture.outputTokens > 0)) {
        try {
          enterprise.recordGatewayUsage(
              userId, effectiveModel, capture.inputTokens, capture.outputTokens, 1);
          if (capture.inputTokens > 0) {
            meterRegistry.counter("dsh.gateway.tokens", "model", effectiveModel, "direction", "input")
                .increment(capture.inputTokens);
          }
          if (capture.outputTokens > 0) {
            meterRegistry.counter("dsh.gateway.tokens", "model", effectiveModel, "direction", "output")
                .increment(capture.outputTokens);
          }
        } catch (RuntimeException failure) {
          LOG.error("gateway usage metering failed for user {} model {}", userId, effectiveModel, failure);
        }
      }
    }
    response.flushBuffer();
  }

  /**
   * Stream the upstream body to the client while extracting usage from Anthropic SSE events.
   *
   * @param stream upstream response body
   * @param output client response body
   * @param capture usage accumulator populated from event payloads
   * @return whether the upstream stream reached EOF
   * @throws IOException when either stream fails
   */
  private boolean relaySse(InputStream stream, java.io.OutputStream output, UsageCapture capture)
      throws IOException {
    byte[] buffer = new byte[8192];
    ByteArrayOutputStream line = new ByteArrayOutputStream();
    boolean lineOverflow = false;
    int read;
    while ((read = stream.read(buffer)) != -1) {
      output.write(buffer, 0, read);
      output.flush();
      for (int index = 0; index < read; index++) {
        byte value = buffer[index];
        if (value == '\n') {
          if (!lineOverflow) consumeSseLine(line.toString(StandardCharsets.UTF_8), capture);
          line.reset();
          lineOverflow = false;
        } else if (value != '\r') {
          if (line.size() < MAX_SSE_LINE_BYTES) {
            line.write(value);
          } else {
            lineOverflow = true;
          }
        }
      }
    }
    if (line.size() > 0 && !lineOverflow) {
      consumeSseLine(line.toString(StandardCharsets.UTF_8), capture);
    }
    output.flush();
    return true;
  }

  /** Parse one SSE line and merge usage fields from its JSON data payload. */
  private void consumeSseLine(String line, UsageCapture capture) {
    String trimmed = line.trim();
    if (!trimmed.startsWith("data:")) {
      return;
    }
    String data = trimmed.substring(5).trim();
    if (data.isEmpty() || data.equals("[DONE]")) {
      return;
    }
    try {
      capture.consume(objectMapper.readTree(data));
    } catch (IOException ignored) {
      // Provider keepalives and non-JSON comments are not usage events.
    }
  }

  /**
   * Forward a non-streaming response while optionally capturing a bounded JSON body for usage.
   *
   * @param stream upstream response body
   * @param output client response body
   * @param captureUsage whether a successful JSON body should be inspected
   * @param capture usage accumulator populated from the JSON body
   * @return whether the upstream stream reached EOF
   * @throws IOException when either stream fails
   */
  private boolean relayOther(
      InputStream stream, java.io.OutputStream output, boolean captureUsage, UsageCapture capture)
      throws IOException {
    byte[] buffer = new byte[8192];
    ByteArrayOutputStream captured = new ByteArrayOutputStream();
    boolean overflow = false;
    int read;
    while ((read = stream.read(buffer)) != -1) {
      output.write(buffer, 0, read);
      if (captureUsage && !overflow) {
        if (captured.size() + read <= MAX_CAPTURE_BYTES) {
          captured.write(buffer, 0, read);
        } else {
          overflow = true;
        }
      }
    }
    output.flush();
    if (captureUsage && !overflow && captured.size() > 0) {
      try {
        capture.consume(objectMapper.readTree(captured.toByteArray()));
      } catch (IOException ignored) {
        // A successful response that is not JSON carries no readable usage counters.
      }
    }
    return true;
  }

  /** Read a request body up to the gateway limit. */
  private static byte[] readBounded(InputStream input) throws IOException {
    ByteArrayOutputStream output = new ByteArrayOutputStream();
    byte[] buffer = new byte[8192];
    int total = 0;
    int read;
    while ((read = input.read(buffer)) != -1) {
      total += read;
      if (total > MAX_REQUEST_BYTES) {
        throw new ApiException(
            HttpStatus.PAYLOAD_TOO_LARGE, "GATEWAY_REQUEST_TOO_LARGE", "模型请求体过大");
      }
      output.write(buffer, 0, read);
    }
    return output.toByteArray();
  }

  /**
   * Rewrites an OpenAI Chat streaming request to request the final usage chunk so the gateway can
   * meter tokens when the client did not ask for usage explicitly.
   */
  private byte[] withOpenAiChatStreamUsage(byte[] body) {
    try {
      JsonNode root = objectMapper.readTree(body);
      if (!(root instanceof ObjectNode object) || !object.path("stream").asBoolean(false)) {
        return body;
      }
      JsonNode existing = object.get("stream_options");
      ObjectNode options;
      if (existing instanceof ObjectNode current) {
        options = current;
      } else {
        options = objectMapper.createObjectNode();
        object.set("stream_options", options);
      }
      if (options.path("include_usage").asBoolean(false)) {
        return body;
      }
      options.put("include_usage", true);
      return objectMapper.writeValueAsBytes(object);
    } catch (IOException failure) {
      return body;
    }
  }

  /** Map the client suffix to the provider's canonical endpoint path for its protocol. */
  private static String upstreamSuffix(String protocol, String endpoint, String suffix) {
    return switch (protocol) {
      case "openai-chat" -> openAiSuffix(endpoint, suffix, "/chat/completions", protocol);
      case "openai-responses" -> openAiSuffix(endpoint, suffix, "/responses", protocol);
      default -> suffix;
    };
  }

  private static String openAiSuffix(
      String endpoint, String suffix, String canonicalPath, String protocol) {
    String alternatePath = "/v1" + canonicalPath;
    if (!suffix.equals(canonicalPath) && !suffix.equals(alternatePath)) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST,
          "GATEWAY_PROTOCOL_PATH_MISMATCH",
          "当前供应商协议为 " + protocol + "，请使用 " + alternatePath);
    }
    String endpointPath = URI.create(endpoint).getPath();
    if (endpointPath == null) {
      endpointPath = "";
    }
    endpointPath = endpointPath.replaceAll("/+$", "");
    if (endpointPath.endsWith("/v1")) {
      return canonicalPath;
    }
    return suffix.startsWith("/v1/") ? alternatePath : canonicalPath;
  }

  /** Mutable usage totals captured from one upstream response. */
  private static final class UsageCapture {
    private long inputTokens;
    private long outputTokens;

    /** Merge usage fields from one message or event JSON object. */
    private void consume(JsonNode root) {
      if (root == null || !root.isObject()) {
        return;
      }
      merge(root.get("usage"));
      JsonNode message = root.get("message");
      if (message != null && message.isObject()) {
        merge(message.get("usage"));
      }
      JsonNode response = root.get("response");
      if (response != null && response.isObject()) {
        merge(response.get("usage"));
      }
    }

    private void merge(JsonNode usage) {
      if (usage == null || !usage.isObject()) {
        return;
      }
      long input = firstToken(usage, "input_tokens", "prompt_tokens");
      if (input >= 0) {
        inputTokens = Math.max(inputTokens, input);
      }
      long output = firstToken(usage, "output_tokens", "completion_tokens");
      if (output >= 0) {
        outputTokens = Math.max(outputTokens, output);
      }
    }

    private static long firstToken(JsonNode usage, String... names) {
      for (String name : names) {
        JsonNode node = usage.get(name);
        if (node != null && node.isNumber() && node.asLong() >= 0) {
          return node.asLong();
        }
      }
      return -1;
    }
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
