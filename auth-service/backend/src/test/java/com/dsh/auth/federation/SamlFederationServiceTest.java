package com.dsh.auth.federation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.dsh.auth.config.AuthProperties;
import com.dsh.auth.config.FederationProperties;
import com.dsh.auth.config.FederationProperties.Ldap;
import com.dsh.auth.config.FederationProperties.Oidc;
import com.dsh.auth.config.FederationProperties.Saml;
import com.dsh.auth.web.ApiException;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.PrivateKey;
import java.security.spec.PKCS8EncodedKeySpec;
import java.time.Instant;
import java.util.Base64;
import javax.xml.crypto.dsig.CanonicalizationMethod;
import javax.xml.crypto.dsig.DigestMethod;
import javax.xml.crypto.dsig.Reference;
import javax.xml.crypto.dsig.SignedInfo;
import javax.xml.crypto.dsig.Transform;
import javax.xml.crypto.dsig.XMLSignature;
import javax.xml.crypto.dsig.XMLSignatureFactory;
import javax.xml.crypto.dsig.dom.DOMSignContext;
import javax.xml.crypto.dsig.keyinfo.KeyInfoFactory;
import javax.xml.crypto.dsig.spec.C14NMethodParameterSpec;
import javax.xml.crypto.dsig.spec.TransformParameterSpec;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.transform.TransformerFactory;
import javax.xml.transform.dom.DOMSource;
import javax.xml.transform.stream.StreamResult;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

/** Verifies SAML AuthnRequest creation and signed assertion consumption. */
class SamlFederationServiceTest {

  private static final String ISSUER = "https://auth.example.com";
  private static final String ACS = ISSUER + "/login/saml/acs";
  private static final String SP_ENTITY = ISSUER + "/saml";
  private static final String IDP_ENTITY = "https://idp.example.com";

  @Test
  void completesSignedAssertionAndExtractsIdentity() throws Exception {
    SamlFederationService service = service();
    MockHttpSession session = new MockHttpSession();
    SamlFederationService.LoginRedirect redirect = service.start(session);
    assertThat(redirect.url()).startsWith("https://idp.example.com/sso?SAMLRequest=");
    String relayState = redirect.url().replaceAll(".*RelayState=([^&]+).*", "$1");
    String requestId = (String) session.getAttribute("dsh.saml.request_id");
    String response = signedResponse(requestId, false);
    SamlFederationService.SamlIdentity identity =
        service.complete(response, relayState, session);
    assertThat(identity.username()).isEqualTo("alice");
    assertThat(identity.email()).isEqualTo("alice@example.com");
    assertThat(identity.displayName()).isEqualTo("Alice");
    assertThat(identity.department()).isEqualTo("Engineering");
  }

  @Test
  void rejectsUnsignedAndTamperedResponses() throws Exception {
    SamlFederationService service = service();
    MockHttpSession session = new MockHttpSession();
    SamlFederationService.LoginRedirect redirect = service.start(session);
    String relayState = redirect.url().replaceAll(".*RelayState=([^&]+).*", "$1");
    String requestId = (String) session.getAttribute("dsh.saml.request_id");

    String unsigned = Base64.getEncoder().encodeToString(
        responseXml(requestId, false).getBytes(StandardCharsets.UTF_8));
    assertThatThrownBy(() -> service.complete(unsigned, relayState, session))
        .isInstanceOf(ApiException.class);

    MockHttpSession second = new MockHttpSession();
    SamlFederationService.LoginRedirect secondRedirect = service.start(second);
    String secondRelay = secondRedirect.url().replaceAll(".*RelayState=([^&]+).*", "$1");
    String secondRequestId = (String) second.getAttribute("dsh.saml.request_id");
    String signed = signedResponse(secondRequestId, false);
    String tamperedXml = new String(Base64.getDecoder().decode(signed), StandardCharsets.UTF_8)
        .replace("Alice", "Mallory");
    String tampered = Base64.getEncoder().encodeToString(tamperedXml.getBytes(StandardCharsets.UTF_8));
    assertThatThrownBy(() -> service.complete(tampered, secondRelay, second))
        .isInstanceOf(ApiException.class);
  }

  @Test
  void rejectsMismatchedRelayState() throws Exception {
    SamlFederationService service = service();
    MockHttpSession session = new MockHttpSession();
    SamlFederationService.LoginRedirect redirect = service.start(session);
    String requestId = (String) session.getAttribute("dsh.saml.request_id");
    assertThatThrownBy(() -> service.complete(signedResponse(requestId, false), "other", session))
        .isInstanceOf(ApiException.class);
  }

  private static SamlFederationService service() throws Exception {
    FederationSettingsService settings = mock(FederationSettingsService.class);
    AuthProperties auth = mock(AuthProperties.class);
    when(auth.issuer()).thenReturn(ISSUER);
    String certificate = resource("saml-test-cert.pem");
    FederationProperties properties =
        new FederationProperties(
            Oidc.disabled(),
            Ldap.disabled(),
            new Saml(
                true,
                IDP_ENTITY,
                "https://idp.example.com/sso",
                certificate,
                "",
                "SAML",
                true,
                "email",
                "displayName",
                "department"));
    when(settings.current()).thenReturn(properties);
    return new SamlFederationService(settings, auth);
  }

  private static String signedResponse(String requestId, boolean signResponse) throws Exception {
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setNamespaceAware(true);
    Document document =
        factory
            .newDocumentBuilder()
            .parse(new ByteArrayInputStream(responseXml(requestId, false).getBytes(StandardCharsets.UTF_8)));
    Element assertion = null;
    NodeList nodes = document.getElementsByTagNameNS("urn:oasis:names:tc:SAML:2.0:assertion", "Assertion");
    if (nodes.getLength() > 0) {
      assertion = (Element) nodes.item(0);
    }
    XMLSignatureFactory signatureFactory = XMLSignatureFactory.getInstance("DOM");
    Reference reference =
        signatureFactory.newReference(
            "#_assert",
            signatureFactory.newDigestMethod(DigestMethod.SHA256, null),
            java.util.List.of(
                signatureFactory.newTransform(
                    Transform.ENVELOPED, (TransformParameterSpec) null),
                signatureFactory.newTransform(
                    CanonicalizationMethod.EXCLUSIVE, (TransformParameterSpec) null)),
            null,
            null);
    SignedInfo signedInfo =
        signatureFactory.newSignedInfo(
            signatureFactory.newCanonicalizationMethod(
                CanonicalizationMethod.EXCLUSIVE, (C14NMethodParameterSpec) null),
            signatureFactory.newSignatureMethod(
                "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256", null),
            java.util.List.of(reference));
    XMLSignature signature = signatureFactory.newXMLSignature(signedInfo, null);
    assertion.setIdAttributeNS(null, "ID", true);
    DOMSignContext context = new DOMSignContext(privateKey(), assertion);
    context.setDefaultNamespacePrefix("ds");
    context.setIdAttributeNS(assertion, null, "ID");
    signature.sign(context);
    StringWriter writer = new StringWriter();
    TransformerFactory.newInstance().newTransformer().transform(new DOMSource(document), new StreamResult(writer));
    return Base64.getEncoder().encodeToString(writer.toString().getBytes(StandardCharsets.UTF_8));
  }

  private static String responseXml(String requestId, boolean includeSignature) {
    Instant now = Instant.now();
    String notBefore = now.minusSeconds(60).toString();
    String notOnOrAfter = now.plusSeconds(300).toString();
    return "<?xml version=\"1.0\" encoding=\"UTF-8\"?>"
        + "<samlp:Response xmlns:samlp=\"urn:oasis:names:tc:SAML:2.0:protocol\""
        + " xmlns:saml=\"urn:oasis:names:tc:SAML:2.0:assertion\""
        + " ID=\"_resp\" Version=\"2.0\" IssueInstant=\""
        + now
        + "\" Destination=\""
        + ACS
        + "\"><saml:Issuer>"
        + IDP_ENTITY
        + "</saml:Issuer><samlp:Status><samlp:StatusCode Value=\"urn:oasis:names:tc:SAML:2.0:status:Success\"/></samlp:Status>"
        + "<saml:Assertion ID=\"_assert\" Version=\"2.0\" IssueInstant=\""
        + now
        + "\"><saml:Issuer>"
        + IDP_ENTITY
        + "</saml:Issuer><saml:Subject><saml:NameID Format=\"urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress\">alice@example.com</saml:NameID>"
        + "<saml:SubjectConfirmation Method=\"urn:oasis:names:tc:SAML:2.0:cm:bearer\">"
        + "<saml:SubjectConfirmationData NotOnOrAfter=\""
        + notOnOrAfter
        + "\" Recipient=\""
        + ACS
        + "\" InResponseTo=\""
        + requestId
        + "\"/></saml:SubjectConfirmation></saml:Subject>"
        + "<saml:Conditions NotBefore=\""
        + notBefore
        + "\" NotOnOrAfter=\""
        + notOnOrAfter
        + "\"><saml:AudienceRestriction><saml:Audience>"
        + SP_ENTITY
        + "</saml:Audience></saml:AudienceRestriction></saml:Conditions>"
        + "<saml:AttributeStatement>"
        + "<saml:Attribute Name=\"email\"><saml:AttributeValue>alice@example.com</saml:AttributeValue></saml:Attribute>"
        + "<saml:Attribute Name=\"displayName\"><saml:AttributeValue>Alice</saml:AttributeValue></saml:Attribute>"
        + "<saml:Attribute Name=\"department\"><saml:AttributeValue>Engineering</saml:AttributeValue></saml:Attribute>"
        + "</saml:AttributeStatement></saml:Assertion></samlp:Response>";
  }

  private static String resource(String name) throws Exception {
    try (InputStream stream = SamlFederationServiceTest.class.getClassLoader().getResourceAsStream(name)) {
      if (stream == null) {
        throw new IllegalStateException("missing test resource " + name);
      }
      return new String(stream.readAllBytes(), StandardCharsets.UTF_8);
    }
  }

  private static PrivateKey privateKey() throws Exception {
    String pem =
        resource("saml-test-key.pem")
            .replaceAll("-----BEGIN [A-Z ]+-----", "")
            .replaceAll("-----END [A-Z ]+-----", "")
            .replaceAll("\\s", "");
    byte[] der = Base64.getDecoder().decode(pem);
    return KeyFactory.getInstance("RSA").generatePrivate(new PKCS8EncodedKeySpec(der));
  }
}
