package com.dsh.auth.federation;

import com.dsh.auth.audit.AuditAction;
import com.dsh.auth.audit.AuditOutcome;
import com.dsh.auth.audit.AuditService;
import com.dsh.auth.config.FederationProperties;
import com.dsh.auth.config.FederationProperties.Ldap;
import com.dsh.auth.config.FederationProperties.Oidc;
import com.dsh.auth.config.FederationProperties.Saml;
import com.dsh.auth.federation.FederationDtos.FederationView;
import com.dsh.auth.federation.FederationDtos.LdapUpdate;
import com.dsh.auth.federation.FederationDtos.LdapView;
import com.dsh.auth.federation.FederationDtos.OidcUpdate;
import com.dsh.auth.federation.FederationDtos.OidcView;
import com.dsh.auth.federation.FederationDtos.SamlUpdate;
import com.dsh.auth.federation.FederationDtos.SamlView;
import com.dsh.auth.federation.FederationDtos.TestResult;
import com.dsh.auth.federation.FederationDtos.UpdateRequest;
import com.dsh.auth.web.ApiException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.JsonNode;
import java.io.ByteArrayInputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.cert.CertificateFactory;
import java.time.Duration;
import java.time.Instant;
import java.util.Hashtable;
import java.util.Base64;
import java.util.List;
import javax.naming.Context;
import javax.naming.NamingException;
import javax.naming.directory.DirContext;
import javax.naming.directory.InitialDirContext;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Resolves federation settings from the database override or environment defaults and saves changes. */
@Service
public class FederationSettingsService {

  private static final Logger log = LoggerFactory.getLogger(FederationSettingsService.class);
  private static final int ROW_ID = 1;

  private final FederationSettingRepository repository;
  private final FederationProperties environment;
  private final ObjectMapper objectMapper;
  private final AuditService audit;

  /**
   * Creates the service.
   *
   * @param repository settings override persistence
   * @param environment environment-bound defaults
   * @param objectMapper JSON mapper
   * @param audit audit writer
   */
  public FederationSettingsService(
      FederationSettingRepository repository,
      FederationProperties environment,
      ObjectMapper objectMapper,
      AuditService audit) {
    this.repository = repository;
    this.environment = environment;
    this.objectMapper = objectMapper;
    this.audit = audit;
  }

  /**
   * Returns the effective federation settings, preferring the stored override.
   *
   * @return effective OIDC, LDAP, and SAML settings
   */
  public FederationProperties current() {
    return repository
        .findById(ROW_ID)
        .map(
            row -> {
              try {
                return objectMapper.readValue(row.getPayload(), FederationProperties.class);
              } catch (Exception failure) {
                log.warn("stored federation settings are unreadable; using environment defaults", failure);
                return environment;
              }
            })
        .orElse(environment);
  }

  /**
   * Returns the current settings with secrets masked.
   *
   * @return administration view
   */
  @Transactional(readOnly = true)
  public FederationView view() {
    FederationProperties current = current();
    Oidc oidc = current.oidc();
    Ldap ldap = current.ldap();
    Saml saml = current.saml();
    return new FederationView(
        new OidcView(
            oidc.enabled(),
            oidc.issuer(),
            oidc.clientId(),
            !oidc.clientSecret().isBlank(),
            oidc.scopes(),
            oidc.displayName(),
            oidc.provisionUsers()),
        new LdapView(
            ldap.enabled(),
            ldap.url(),
            ldap.baseDn(),
            ldap.userFilter(),
            ldap.userDnPattern(),
            ldap.bindDn(),
            !ldap.bindPassword().isBlank(),
            ldap.emailAttribute(),
            ldap.displayNameAttribute(),
            ldap.departmentAttribute(),
            ldap.provisionUsers(),
            ldap.useStartTls()),
        new SamlView(
            saml.enabled(),
            saml.idpEntityId(),
            saml.ssoUrl(),
            saml.certificate(),
            saml.metadataUrl(),
            saml.displayName(),
            saml.provisionUsers(),
            saml.emailAttribute(),
            saml.displayNameAttribute(),
            saml.departmentAttribute()));
  }

  /**
   * Saves federation overrides. Null fields keep their stored values; blank secrets keep the stored
   * secret.
   *
   * @param request update payload
   * @param actor administrator performing the change
   * @return saved settings with secrets masked
   */
  @Transactional
  public FederationView save(UpdateRequest request, String actor) {
    FederationProperties current = current();
    Oidc oidc = mergeOidc(current.oidc(), request == null ? null : request.oidc());
    Ldap ldap = mergeLdap(current.ldap(), request == null ? null : request.ldap());
    Saml saml = mergeSaml(current.saml(), request == null ? null : request.saml());
    validate(oidc, ldap, saml);
    FederationProperties merged = new FederationProperties(oidc, ldap, saml);
    FederationSetting row = repository.findById(ROW_ID).orElseGet(FederationSetting::new);
    row.setId(ROW_ID);
    try {
      row.setPayload(objectMapper.writeValueAsString(merged));
    } catch (Exception failure) {
      throw new IllegalStateException("failed to serialize federation settings", failure);
    }
    row.setUpdatedAt(Instant.now());
    repository.save(row);
    audit.record(
        actor,
        AuditAction.FEDERATION_CONFIG_UPDATED,
        "FEDERATION",
        "settings",
        AuditOutcome.SUCCESS,
        "oidc=" + oidc.enabled() + ",ldap=" + ldap.enabled() + ",saml=" + saml.enabled());
    return view();
  }

  private static Oidc mergeOidc(Oidc current, OidcUpdate update) {
    if (update == null) {
      return current;
    }
    return new Oidc(
        update.enabled() == null ? current.enabled() : update.enabled(),
        text(update.issuer(), current.issuer()),
        text(update.clientId(), current.clientId()),
        secret(update.clientSecret(), current.clientSecret()),
        update.scopes() == null || update.scopes().isEmpty() ? current.scopes() : List.copyOf(update.scopes()),
        text(update.displayName(), current.displayName()),
        update.provisionUsers() == null ? current.provisionUsers() : update.provisionUsers());
  }

  private static Ldap mergeLdap(Ldap current, LdapUpdate update) {
    if (update == null) {
      return current;
    }
    return new Ldap(
        update.enabled() == null ? current.enabled() : update.enabled(),
        text(update.url(), current.url()),
        text(update.baseDn(), current.baseDn()),
        text(update.userFilter(), current.userFilter()),
        text(update.userDnPattern(), current.userDnPattern()),
        text(update.bindDn(), current.bindDn()),
        secret(update.bindPassword(), current.bindPassword()),
        text(update.emailAttribute(), current.emailAttribute()),
        text(update.displayNameAttribute(), current.displayNameAttribute()),
        text(update.departmentAttribute(), current.departmentAttribute()),
        update.provisionUsers() == null ? current.provisionUsers() : update.provisionUsers(),
        update.useStartTls() == null ? current.useStartTls() : update.useStartTls());
  }

  private static Saml mergeSaml(Saml current, SamlUpdate update) {
    if (update == null) {
      return current;
    }
    return new Saml(
        update.enabled() == null ? current.enabled() : update.enabled(),
        text(update.idpEntityId(), current.idpEntityId()),
        text(update.ssoUrl(), current.ssoUrl()),
        text(update.certificate(), current.certificate()),
        text(update.metadataUrl(), current.metadataUrl()),
        text(update.displayName(), current.displayName()),
        update.provisionUsers() == null ? current.provisionUsers() : update.provisionUsers(),
        text(update.emailAttribute(), current.emailAttribute()),
        text(update.displayNameAttribute(), current.displayNameAttribute()),
        text(update.departmentAttribute(), current.departmentAttribute()));
  }

  private static String text(String value, String fallback) {
    return value == null ? fallback : value.trim();
  }

  private static String secret(String value, String fallback) {
    return value == null || value.isBlank() ? fallback : value;
  }

  private static void validate(Oidc oidc, Ldap ldap, Saml saml) {
    if (oidc.enabled() && (oidc.issuer().isBlank() || oidc.clientId().isBlank())) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "FEDERATION_OIDC_INCOMPLETE", "启用 OIDC 需要填写 Issuer 与 Client ID");
    }
    if (ldap.enabled() && (ldap.url().isBlank() || (ldap.userDnPattern().isBlank()
        && (ldap.bindDn().isBlank() || ldap.baseDn().isBlank())))) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST,
          "FEDERATION_LDAP_INCOMPLETE",
          "启用 LDAP 需要填写地址，以及用户 DN 模板或绑定 DN 与 Base DN");
    }
    if (saml.enabled()) {
      boolean hasMetadata = !saml.metadataUrl().isBlank();
      if (!hasMetadata && (saml.ssoUrl().isBlank() || saml.certificate().isBlank())) {
        throw new ApiException(
            HttpStatus.BAD_REQUEST,
            "FEDERATION_SAML_INCOMPLETE",
            "启用 SAML 需要填写 Metadata 地址，或同时填写 SSO 地址与签名证书");
      }
      if (!saml.certificate().isBlank()) {
        parseCertificate(saml.certificate());
      }
    }
  }

  /**
   * Checks that the configured OIDC issuer serves a complete discovery document.
   *
   * @return connection test outcome
   */
  public TestResult testOidc() {
    Oidc oidc = current().oidc();
    if (oidc.issuer().isBlank()) {
      return new TestResult(false, "尚未填写 Issuer");
    }
    try {
      String issuer = oidc.issuer().endsWith("/") ? oidc.issuer().substring(0, oidc.issuer().length() - 1) : oidc.issuer();
      HttpRequest request =
          HttpRequest.newBuilder(URI.create(issuer + "/.well-known/openid-configuration"))
              .timeout(Duration.ofSeconds(5))
              .GET()
              .build();
      HttpResponse<String> response =
          HttpClient.newBuilder()
              .connectTimeout(Duration.ofSeconds(3))
              .build()
              .send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
      if (response.statusCode() < 200 || response.statusCode() >= 300) {
        return new TestResult(false, "OIDC 发现文档返回 HTTP " + response.statusCode());
      }
      JsonNode root = objectMapper.readTree(response.body());
      boolean complete =
          !root.path("authorization_endpoint").asText("").isBlank()
              && !root.path("token_endpoint").asText("").isBlank()
              && !root.path("jwks_uri").asText("").isBlank();
      return complete
          ? new TestResult(true, "OIDC 发现文档可访问")
          : new TestResult(false, "OIDC 发现文档缺少必要字段");
    } catch (Exception failure) {
      return new TestResult(false, "OIDC 发现文档不可访问");
    }
  }

  /**
   * Checks that the configured LDAP endpoint accepts a bind with the stored bind account.
   *
   * @return connection test outcome
   */
  public TestResult testLdap() {
    Ldap ldap = current().ldap();
    if (ldap.url().isBlank()) {
      return new TestResult(false, "尚未填写服务地址");
    }
    Hashtable<String, String> environment = new Hashtable<>();
    environment.put(Context.INITIAL_CONTEXT_FACTORY, "com.sun.jndi.ldap.LdapCtxFactory");
    environment.put(Context.PROVIDER_URL, ldap.url());
    environment.put("com.sun.jndi.ldap.connect.timeout", "3000");
    environment.put("com.sun.jndi.ldap.read.timeout", "5000");
    if (!ldap.bindDn().isBlank()) {
      environment.put(Context.SECURITY_AUTHENTICATION, "simple");
      environment.put(Context.SECURITY_PRINCIPAL, ldap.bindDn());
      environment.put(Context.SECURITY_CREDENTIALS, ldap.bindPassword());
    }
    try {
      DirContext context = new InitialDirContext(environment);
      context.close();
      return new TestResult(
          true, ldap.bindDn().isBlank() ? "LDAP 连接成功（匿名）" : "LDAP 绑定成功");
    } catch (NamingException failure) {
      return new TestResult(false, "LDAP 连接失败");
    }
  }

  /**
   * Parses a PEM or Base64 DER X.509 certificate into its public key.
   *
   * @param certificate PEM or Base64 DER certificate text
   * @return certificate public key
   */
  public static java.security.PublicKey parseCertificate(String certificate) {
    try {
      String body =
          certificate
              .replaceAll("-----BEGIN [A-Z ]+-----", "")
              .replaceAll("-----END [A-Z ]+-----", "")
              .replaceAll("\\s", "");
      byte[] der = Base64.getDecoder().decode(body);
      CertificateFactory factory = CertificateFactory.getInstance("X.509");
      var parsed = factory.generateCertificate(new ByteArrayInputStream(der));
      return parsed.getPublicKey();
    } catch (Exception failure) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "FEDERATION_SAML_CERTIFICATE_INVALID", "SAML 签名证书无法解析");
    }
  }
}
