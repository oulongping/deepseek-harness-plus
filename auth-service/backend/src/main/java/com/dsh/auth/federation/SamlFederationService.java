package com.dsh.auth.federation;

import com.dsh.auth.config.AuthProperties;
import com.dsh.auth.config.FederationProperties.Saml;
import com.dsh.auth.federation.FederationDtos.TestResult;
import com.dsh.auth.web.ApiException;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.StringReader;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.PublicKey;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;
import java.util.zip.Deflater;
import javax.xml.XMLConstants;
import javax.xml.crypto.dsig.Reference;
import javax.xml.crypto.dsig.SignedInfo;
import javax.xml.crypto.dsig.Transform;
import javax.xml.crypto.dsig.XMLSignature;
import javax.xml.crypto.dsig.XMLSignatureFactory;
import javax.xml.crypto.dsig.dom.DOMValidateContext;
import javax.xml.parsers.DocumentBuilderFactory;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;

/** SP-initiated SAML 2.0 HTTP-Redirect login with signed assertion verification. */
@Service
public class SamlFederationService {

  private static final Logger log = LoggerFactory.getLogger(SamlFederationService.class);
  private static final String SAMLP = "urn:oasis:names:tc:SAML:2.0:protocol";
  private static final String SAML = "urn:oasis:names:tc:SAML:2.0:assertion";
  private static final String DS = "http://www.w3.org/2000/09/xmldsig#";
  private static final String STATUS_SUCCESS = "urn:oasis:names:tc:SAML:2.0:status:Success";
  private static final String BINDING_POST = "urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST";
  private static final String BINDING_REDIRECT = "urn:oasis:names:tc:SAML:2.0:bindings:HTTP-Redirect";
  private static final String REQUEST_ID = "dsh.saml.request_id";
  private static final String RELAY_STATE = "dsh.saml.relay_state";
  private static final long CLOCK_SKEW_SECONDS = 120;
  private static final Set<String> ALLOWED_SIGNATURE_ALGORITHMS =
      Set.of(
          "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256",
          "http://www.w3.org/2001/04/xmldsig-more#rsa-sha384",
          "http://www.w3.org/2001/04/xmldsig-more#rsa-sha512",
          "http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha256",
          "http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha384",
          "http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha512");
  private static final Set<String> ALLOWED_DIGEST_ALGORITHMS =
      Set.of(
          "http://www.w3.org/2001/04/xmlenc#sha256",
          "http://www.w3.org/2001/04/xmldsig-more#sha384",
          "http://www.w3.org/2001/04/xmlenc#sha512");
  private static final Set<String> ALLOWED_TRANSFORMS =
      Set.of(
          "http://www.w3.org/2000/09/xmldsig#enveloped-signature",
          "http://www.w3.org/2001/10/xml-exc-c14n#",
          "http://www.w3.org/2001/10/xml-exc-c14n#WithComments",
          "http://www.w3.org/TR/2001/REC-xml-c14n-20010315",
          "http://www.w3.org/TR/2001/REC-xml-c14n-20010315#WithComments");
  private static final Pattern USERNAME_STRIP = Pattern.compile("[^a-z0-9._-]");

  private final FederationSettingsService settings;
  private final AuthProperties authProperties;
  private final SecureRandom random = new SecureRandom();
  private final HttpClient httpClient =
      HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
  private final Map<String, CachedMetadata> metadataCache = new ConcurrentHashMap<>();

  /**
   * Creates the service.
   *
   * @param settings federation settings provider
   * @param authProperties issuer configuration used for SP entity id and ACS URL
   */
  public SamlFederationService(FederationSettingsService settings, AuthProperties authProperties) {
    this.settings = settings;
    this.authProperties = authProperties;
  }

  /** One cached metadata resolution. */
  private record CachedMetadata(String idpEntityId, String ssoUrl, String certificate, long fetchedAt) {}

  /** Resolved SAML provider values used for one request. */
  private record Resolved(
      String idpEntityId,
      String ssoUrl,
      PublicKey publicKey,
      String spEntityId,
      String acsUrl,
      Saml config) {}

  /** Result of starting a SAML login. */
  public record LoginRedirect(String url) {}

  /** Identity extracted from a verified SAML assertion. */
  public record SamlIdentity(
      String subject, String username, String displayName, String email, String department) {}

  /**
   * Reports whether SAML sign-in is enabled and has enough configuration to start.
   *
   * @return true when the SAML button should be offered
   */
  public boolean enabled() {
    Saml saml = settings.current().saml();
    return saml.enabled()
        && (!saml.ssoUrl().isBlank() || !saml.metadataUrl().isBlank())
        && (!saml.certificate().isBlank() || !saml.metadataUrl().isBlank());
  }

  /** @return display label of the configured SAML provider */
  public String displayName() {
    return settings.current().saml().displayName();
  }

  /**
   * Returns the SAML 2.0 Service Provider metadata for configuring the identity provider.
   *
   * @return EntityDescriptor XML
   */
  public String spMetadata() {
    String issuer = trimSlash(authProperties.issuer());
    String entityId = issuer + "/saml";
    String acs = issuer + "/login/saml/acs";
    return "<?xml version=\"1.0\" encoding=\"UTF-8\"?>"
        + "<md:EntityDescriptor xmlns:md=\"urn:oasis:names:tc:SAML:2.0:metadata\" entityID=\""
        + escapeXml(entityId)
        + "\"><md:SPSSODescriptor AuthnRequestsSigned=\"false\" WantAssertionsSigned=\"true\""
        + " protocolSupportEnumeration=\"urn:oasis:names:tc:SAML:2.0:protocol\">"
        + "<md:NameIDFormat>urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress</md:NameIDFormat>"
        + "<md:AssertionConsumerService Binding=\"urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST\""
        + " Location=\""
        + escapeXml(acs)
        + "\" index=\"0\" isDefault=\"true\"/></md:SPSSODescriptor></md:EntityDescriptor>";
  }

  /**
   * Validates that the SAML provider metadata and certificate resolve for a login.
   *
   * @return connection test outcome
   */
  public TestResult testConfiguration() {
    try {
      Resolved resolved = resolve();
      return new TestResult(true, "SAML 配置可用，SP Entity ID：" + resolved.spEntityId());
    } catch (ApiException failure) {
      return new TestResult(false, failure.getMessage());
    }
  }

  /**
   * Builds the HTTP-Redirect SAML AuthnRequest URL and stores request state in the session.
   *
   * @param session HTTP session
   * @return redirect URL to the IdP
   */
  public LoginRedirect start(jakarta.servlet.http.HttpSession session) {
    Resolved resolved = resolve();
    String requestId = "_" + randomHex(16);
    String relayState = randomHex(16);
    String issueInstant = Instant.now().truncatedTo(ChronoUnit.SECONDS).toString();
    String xml =
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>"
            + "<samlp:AuthnRequest xmlns:samlp=\""
            + SAMLP
            + "\" xmlns:saml=\""
            + SAML
            + "\" ID=\""
            + requestId
            + "\" Version=\"2.0\" IssueInstant=\""
            + issueInstant
            + "\" Destination=\""
            + escapeXml(resolved.ssoUrl())
            + "\" ProtocolBinding=\""
            + BINDING_POST
            + "\" AssertionConsumerServiceURL=\""
            + escapeXml(resolved.acsUrl())
            + "\"><saml:Issuer>"
            + escapeXml(resolved.spEntityId())
            + "</saml:Issuer><samlp:NameIDPolicy Format=\"urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress\" AllowCreate=\"true\"/></samlp:AuthnRequest>";
    String encoded = encodeRedirect(xml);
    session.setAttribute(REQUEST_ID, requestId);
    session.setAttribute(RELAY_STATE, relayState);
    String separator = resolved.ssoUrl().contains("?") ? "&" : "?";
    return new LoginRedirect(
        resolved.ssoUrl()
            + separator
            + "SAMLRequest="
            + encoded
            + "&RelayState="
            + URLEncoder.encode(relayState, StandardCharsets.UTF_8));
  }

  /**
   * Verifies a SAMLResponse posted to the ACS endpoint and extracts the identity.
   *
   * @param samlResponse Base64 SAMLResponse value
   * @param relayState RelayState echoed by the IdP
   * @param session HTTP session holding the request state
   * @return verified identity
   */
  public SamlIdentity complete(String samlResponse, String relayState, jakarta.servlet.http.HttpSession session) {
    Object expectedRelay = session.getAttribute(RELAY_STATE);
    Object expectedRequest = session.getAttribute(REQUEST_ID);
    session.removeAttribute(RELAY_STATE);
    session.removeAttribute(REQUEST_ID);
    if (!(expectedRelay instanceof String relay) || !(expectedRequest instanceof String requestId)
        || relayState == null || !relay.equals(relayState)) {
      throw samlError("SAML 登录状态无效");
    }
    Resolved resolved = resolve();
    Document document = parse(decodedXml(samlResponse));
    Element response = document.getDocumentElement();
    if (response == null || !"Response".equals(localName(response)) || !SAMLP.equals(response.getNamespaceURI())) {
      throw samlError("SAML 响应格式无效");
    }
    verifyStatus(response);
    String destination = response.getAttribute("Destination");
    if (!destination.isBlank() && !normalizeUrl(destination).equals(normalizeUrl(resolved.acsUrl()))) {
      throw samlError("SAML 响应目标地址不匹配");
    }
    Element assertion = verifyAndLocateAssertion(response, resolved.publicKey());
    verifyAssertion(assertion, resolved, requestId);
    return extractIdentity(assertion, resolved.config());
  }

  private Resolved resolve() {
    Saml config = settings.current().saml();
    String idpEntityId = config.idpEntityId();
    String ssoUrl = config.ssoUrl();
    String certificate = config.certificate();
    if (!config.metadataUrl().isBlank()) {
      try {
        CachedMetadata metadata = metadata(config.metadataUrl());
        if (idpEntityId.isBlank()) {
          idpEntityId = metadata.idpEntityId();
        }
        if (ssoUrl.isBlank()) {
          ssoUrl = metadata.ssoUrl();
        }
        if (certificate.isBlank()) {
          certificate = metadata.certificate();
        }
      } catch (RuntimeException failure) {
        log.warn("SAML metadata resolution failed for {}", config.metadataUrl(), failure);
        if (ssoUrl.isBlank() || certificate.isBlank()) {
          throw samlError("SAML 元数据不可用");
        }
      }
    }
    if (ssoUrl.isBlank() || certificate.isBlank()) {
      throw samlError("SAML 配置不完整");
    }
    PublicKey key = FederationSettingsService.parseCertificate(certificate);
    String issuer = trimSlash(authProperties.issuer());
    return new Resolved(idpEntityId, ssoUrl, key, issuer + "/saml", issuer + "/login/saml/acs", config);
  }

  private CachedMetadata metadata(String url) {
    CachedMetadata cached = metadataCache.get(url);
    long now = System.currentTimeMillis();
    if (cached != null && now - cached.fetchedAt() < Duration.ofMinutes(5).toMillis()) {
      return cached;
    }
    try {
      HttpRequest request =
          HttpRequest.newBuilder(URI.create(url))
              .timeout(Duration.ofSeconds(5))
              .header("accept", "application/xml, text/xml")
              .GET()
              .build();
      HttpResponse<String> response =
          httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
      if (response.statusCode() < 200 || response.statusCode() >= 300) {
        throw samlError("SAML 元数据请求失败");
      }
      Document document = parse(response.body());
      Element descriptor = document.getDocumentElement();
      if (descriptor == null || !"EntityDescriptor".equals(localName(descriptor))) {
        throw samlError("SAML 元数据格式无效");
      }
      String entityId = descriptor.getAttribute("entityID");
      String sso = "";
      for (Element ssoElement : descendants(descriptor, SAMLP, "SingleSignOnService")) {
        String binding = ssoElement.getAttribute("Binding");
        if (BINDING_REDIRECT.equals(binding) || BINDING_POST.equals(binding)) {
          String location = ssoElement.getAttribute("Location");
          if (!location.isBlank()) {
            sso = location;
            if (BINDING_REDIRECT.equals(binding)) {
              break;
            }
          }
        }
      }
      String certificate = "";
      for (Element keyDescriptor : descendants(descriptor, DS, "KeyDescriptor")) {
        String use = keyDescriptor.getAttribute("use");
        if (use.isBlank() || "signing".equals(use)) {
          for (Element certElement : descendants(keyDescriptor, DS, "X509Certificate")) {
            String text = certElement.getTextContent();
            if (text != null && !text.isBlank()) {
              certificate = text.trim();
              break;
            }
          }
        }
        if (!certificate.isBlank()) {
          break;
        }
      }
      if (entityId.isBlank() || sso.isBlank() || certificate.isBlank()) {
        throw samlError("SAML 元数据缺少必要字段");
      }
      CachedMetadata resolved = new CachedMetadata(entityId, sso, certificate, now);
      metadataCache.put(url, resolved);
      return resolved;
    } catch (ApiException failure) {
      throw failure;
    } catch (Exception failure) {
      throw samlError("SAML 元数据不可用");
    }
  }

  private void verifyStatus(Element response) {
    Element status = firstChild(response, SAMLP, "Status");
    Element code = status == null ? null : firstChild(status, SAMLP, "StatusCode");
    if (code == null || !STATUS_SUCCESS.equals(code.getAttribute("Value"))) {
      throw samlError("SAML 身份提供方返回失败状态");
    }
  }

  private Element verifyAndLocateAssertion(Element response, PublicKey key) {
    List<Element> assertions = descendants(response, SAML, "Assertion");
    if (assertions.size() != 1) {
      throw samlError("SAML 响应必须包含一个断言");
    }
    Element assertion = assertions.get(0);
    Element responseSignature = firstChild(response, DS, "Signature");
    Element assertionSignature = firstChild(assertion, DS, "Signature");
    if (responseSignature != null) {
      verifySignature(response, responseSignature, key);
      return assertion;
    }
    if (assertionSignature != null) {
      verifySignature(assertion, assertionSignature, key);
      return assertion;
    }
    throw samlError("SAML 响应缺少签名");
  }

  private void verifySignature(Element signed, Element signatureElement, PublicKey key) {
    try {
      XMLSignatureFactory factory = XMLSignatureFactory.getInstance("DOM");
      DOMValidateContext context = new DOMValidateContext(key, signatureElement);
      context.setProperty("org.jcp.xml.dsig.secureValidation", Boolean.TRUE);
      registerIdAttributes(signed, context);
      XMLSignature signature = factory.unmarshalXMLSignature(context);
      SignedInfo signedInfo = signature.getSignedInfo();
      if (signedInfo == null
          || signedInfo.getSignatureMethod() == null
          || !ALLOWED_SIGNATURE_ALGORITHMS.contains(signedInfo.getSignatureMethod().getAlgorithm())) {
        throw samlError("SAML 签名算法不受支持");
      }
      String signedId = signed.getAttribute("ID");
      List<Reference> references = signedInfo.getReferences();
      if (references == null || references.isEmpty()) {
        throw samlError("SAML 签名缺少引用");
      }
      for (Reference reference : references) {
        String uri = reference.getURI();
        if (uri == null || (!uri.isEmpty() && !uri.equals("#" + signedId))) {
          throw samlError("SAML 签名引用无效");
        }
        if (reference.getDigestMethod() == null
            || !ALLOWED_DIGEST_ALGORITHMS.contains(reference.getDigestMethod().getAlgorithm())) {
          throw samlError("SAML 摘要算法不受支持");
        }
        List<Transform> transforms = reference.getTransforms();
        if (transforms != null) {
          for (Transform transform : transforms) {
            if (!ALLOWED_TRANSFORMS.contains(transform.getAlgorithm())) {
              throw samlError("SAML 签名转换不受支持");
            }
          }
        }
      }
      if (!signature.validate(context)) {
        throw samlError("SAML 签名验证失败");
      }
    } catch (ApiException failure) {
      throw failure;
    } catch (Exception failure) {
      throw new ApiException(
          HttpStatus.UNAUTHORIZED, "SAML_SIGNATURE_INVALID", "SAML 签名验证失败");
    }
  }

  private static void registerIdAttributes(Element element, DOMValidateContext context) {
    if (element.hasAttribute("ID")) {
      context.setIdAttributeNS(element, null, "ID");
    }
    if (element.hasAttribute("Id")) {
      context.setIdAttributeNS(element, null, "Id");
    }
    NodeList children = element.getChildNodes();
    for (int index = 0; index < children.getLength(); index++) {
      Node child = children.item(index);
      if (child instanceof Element nested) {
        registerIdAttributes(nested, context);
      }
    }
  }

  private void verifyAssertion(Element assertion, Resolved resolved, String requestId) {
    String issuer = text(firstChild(assertion, SAML, "Issuer"));
    if (!resolved.idpEntityId().isBlank() && !resolved.idpEntityId().equals(issuer)) {
      throw samlError("SAML 断言签发方不匹配");
    }
    Instant now = Instant.now();
    Element conditions = firstChild(assertion, SAML, "Conditions");
    if (conditions == null) {
      throw samlError("SAML 断言缺少 Conditions");
    }
    Instant notBefore = parseInstant(conditions.getAttribute("NotBefore"));
    Instant notOnOrAfter = parseInstant(conditions.getAttribute("NotOnOrAfter"));
    if (notOnOrAfter == null || now.isAfter(notOnOrAfter.plusSeconds(CLOCK_SKEW_SECONDS))) {
      throw samlError("SAML 断言已过期");
    }
    if (notBefore != null && now.isBefore(notBefore.minusSeconds(CLOCK_SKEW_SECONDS))) {
      throw samlError("SAML 断言尚未生效");
    }
    boolean audienceMatched = false;
    for (Element audience : descendants(conditions, SAML, "Audience")) {
      if (resolved.spEntityId().equals(text(audience))) {
        audienceMatched = true;
        break;
      }
    }
    if (!audienceMatched) {
      throw samlError("SAML 断言受众不匹配");
    }
    Element subject = firstChild(assertion, SAML, "Subject");
    Element nameId = subject == null ? null : firstChild(subject, SAML, "NameID");
    if (nameId == null || text(nameId).isBlank()) {
      throw samlError("SAML 断言缺少主体");
    }
    List<Element> confirmations = subject == null ? List.of() : descendants(subject, SAML, "SubjectConfirmationData");
    Element confirmation = confirmations.isEmpty() ? null : confirmations.get(0);
    if (confirmation == null) {
      throw samlError("SAML 断言缺少主体确认数据");
    }
    String recipient = confirmation.getAttribute("Recipient");
    if (!recipient.isBlank() && !normalizeUrl(recipient).equals(normalizeUrl(resolved.acsUrl()))) {
      throw samlError("SAML 断言接收方不匹配");
    }
    String inResponseTo = confirmation.getAttribute("InResponseTo");
    if (!inResponseTo.isBlank() && !inResponseTo.equals(requestId)) {
      throw samlError("SAML 断言响应请求不匹配");
    }
    Instant confirmationExpiry = parseInstant(confirmation.getAttribute("NotOnOrAfter"));
    if (confirmationExpiry == null
        || now.isAfter(confirmationExpiry.plusSeconds(CLOCK_SKEW_SECONDS))) {
      throw samlError("SAML 主体确认已过期");
    }
  }

  private SamlIdentity extractIdentity(Element assertion, Saml config) {
    Map<String, String> attributes = new LinkedHashMap<>();
    for (Element statement : descendants(assertion, SAML, "AttributeStatement")) {
      for (Element attribute : children(statement, SAML, "Attribute")) {
        String name = attribute.getAttribute("Name");
        String friendly = attribute.getAttribute("FriendlyName");
        String value = "";
        for (Element valueElement : children(attribute, SAML, "AttributeValue")) {
          value = text(valueElement);
          if (!value.isBlank()) {
            break;
          }
        }
        if (!name.isBlank()) {
          attributes.putIfAbsent(name, value);
        }
        if (!friendly.isBlank()) {
          attributes.putIfAbsent(friendly, value);
        }
      }
    }
    Element subject = firstChild(assertion, SAML, "Subject");
    Element nameIdElement = subject == null ? null : firstChild(subject, SAML, "NameID");
    String nameId = nameIdElement == null ? "" : text(nameIdElement);
    String email = attribute(attributes, config.emailAttribute());
    if (email.isBlank() && nameId.contains("@")) {
      email = nameId;
    }
    String displayName = attribute(attributes, config.displayNameAttribute());
    if (displayName.isBlank()) {
      displayName = !email.isBlank() ? email : nameId;
    }
    String department = attribute(attributes, config.departmentAttribute());
    String username = normalizeUsername(!email.isBlank() ? email : nameId);
    if (username.isBlank()) {
      username = normalizeUsername(nameId);
    }
    if (username.isBlank()) {
      username = "saml-" + randomHex(6);
    }
    return new SamlIdentity(nameId, username, displayName, email, department);
  }

  private static String attribute(Map<String, String> attributes, String name) {
    if (name == null || name.isBlank()) {
      return "";
    }
    for (Map.Entry<String, String> entry : attributes.entrySet()) {
      if (entry.getKey().equalsIgnoreCase(name) && entry.getValue() != null && !entry.getValue().isBlank()) {
        return entry.getValue().trim();
      }
    }
    return "";
  }

  private static String normalizeUsername(String value) {
    if (value == null) {
      return "";
    }
    String local = value.trim().toLowerCase(Locale.ROOT);
    int at = local.indexOf('@');
    if (at > 0) {
      local = local.substring(0, at);
    }
    return USERNAME_STRIP.matcher(local).replaceAll("");
  }

  private static String decodedXml(String samlResponse) {
    if (samlResponse == null || samlResponse.isBlank()) {
      throw samlError("SAML 响应为空");
    }
    try {
      byte[] decoded = Base64.getMimeDecoder().decode(samlResponse.trim());
      return new String(decoded, StandardCharsets.UTF_8);
    } catch (IllegalArgumentException failure) {
      throw samlError("SAML 响应编码无效");
    }
  }

  private static Document parse(String xml) {
    try {
      DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
      factory.setNamespaceAware(true);
      factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
      factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
      factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
      factory.setFeature("http://apache.org/xml/features/nonvalidating/load-external-dtd", false);
      factory.setXIncludeAware(false);
      factory.setExpandEntityReferences(false);
      factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
      factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "");
      return factory.newDocumentBuilder().parse(new InputSource(new StringReader(xml)));
    } catch (Exception failure) {
      throw samlError("SAML XML 无法解析");
    }
  }

  private static String encodeRedirect(String xml) {
    try {
      byte[] input = xml.getBytes(StandardCharsets.UTF_8);
      Deflater deflater = new Deflater(Deflater.DEFAULT_COMPRESSION, true);
      deflater.setInput(input);
      deflater.finish();
      ByteArrayOutputStream output = new ByteArrayOutputStream();
      byte[] buffer = new byte[1024];
      while (!deflater.finished()) {
        int count = deflater.deflate(buffer);
        output.write(buffer, 0, count);
      }
      deflater.end();
      return URLEncoder.encode(
          Base64.getEncoder().encodeToString(output.toByteArray()), StandardCharsets.UTF_8);
    } catch (Exception failure) {
      throw samlError("SAML 请求编码失败");
    }
  }

  private static Instant parseInstant(String value) {
    if (value == null || value.isBlank()) {
      return null;
    }
    try {
      return Instant.parse(value.trim());
    } catch (RuntimeException failure) {
      return null;
    }
  }

  private static String trimSlash(String value) {
    return value.endsWith("/") ? value.substring(0, value.length() - 1) : value;
  }

  private static String normalizeUrl(String value) {
    return value == null ? "" : trimSlash(value.trim());
  }

  private static String escapeXml(String value) {
    return value
        .replace("&", "&amp;")
        .replace("\"", "&quot;")
        .replace("<", "&lt;")
        .replace(">", "&gt;");
  }

  private String randomHex(int bytes) {
    byte[] value = new byte[bytes];
    random.nextBytes(value);
    return HexFormat.of().formatHex(value);
  }

  private static ApiException samlError(String message) {
    return new ApiException(HttpStatus.UNAUTHORIZED, "SAML_LOGIN_FAILED", message);
  }

  private static String localName(Element element) {
    String local = element.getLocalName();
    return local == null ? element.getNodeName() : local;
  }

  private static String text(Element element) {
    return element == null || element.getTextContent() == null ? "" : element.getTextContent().trim();
  }

  private static Element firstChild(Element parent, String namespace, String name) {
    List<Element> found = children(parent, namespace, name);
    return found.isEmpty() ? null : found.get(0);
  }

  private static List<Element> children(Element parent, String namespace, String name) {
    List<Element> result = new ArrayList<>();
    if (parent == null) {
      return result;
    }
    NodeList nodes = parent.getChildNodes();
    for (int index = 0; index < nodes.getLength(); index++) {
      Node node = nodes.item(index);
      if (node instanceof Element element
          && name.equals(localName(element))
          && (namespace == null || namespace.equals(element.getNamespaceURI()))) {
        result.add(element);
      }
    }
    return result;
  }

  private static List<Element> descendants(Element parent, String namespace, String name) {
    List<Element> result = new ArrayList<>();
    collectDescendants(parent, namespace, name, result);
    return result;
  }

  private static void collectDescendants(
      Element parent, String namespace, String name, List<Element> result) {
    if (parent == null) {
      return;
    }
    NodeList nodes = parent.getChildNodes();
    for (int index = 0; index < nodes.getLength(); index++) {
      Node node = nodes.item(index);
      if (node instanceof Element element) {
        if (name.equals(localName(element))
            && (namespace == null || namespace.equals(element.getNamespaceURI()))) {
          result.add(element);
        }
        collectDescendants(element, namespace, name, result);
      }
    }
  }
}
