package com.dsh.auth.federation;

import com.dsh.auth.config.FederationProperties;
import com.dsh.auth.config.FederationProperties.Ldap;
import java.io.IOException;
import java.util.Hashtable;
import java.util.Locale;
import java.util.Optional;
import javax.naming.Context;
import javax.naming.NamingException;
import javax.naming.directory.Attribute;
import javax.naming.directory.Attributes;
import javax.naming.directory.DirContext;
import javax.naming.directory.InitialDirContext;
import javax.naming.directory.SearchControls;
import javax.naming.directory.SearchResult;
import javax.naming.ldap.ExtendedResponse;
import javax.naming.ldap.InitialLdapContext;
import javax.naming.ldap.LdapContext;
import javax.naming.ldap.StartTlsRequest;
import javax.naming.ldap.StartTlsResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/** JNDI-backed LDAP/AD bind and search implementation. */
@Component
public class JndiLdapFederationClient implements LdapFederationClient {

  private static final Logger LOG = LoggerFactory.getLogger(JndiLdapFederationClient.class);

  private final Supplier<FederationProperties> properties;

  /**
   * Creates the client backed by database federation settings.
   *
   * @param settings federation settings provider
   */
  @Autowired
  public JndiLdapFederationClient(FederationSettingsService settings) {
    this(() -> settings.current());
  }

  /**
   * Creates the client with fixed settings.
   *
   * @param properties federation settings
   */
  public JndiLdapFederationClient(FederationProperties properties) {
    this(() -> properties);
  }

  private JndiLdapFederationClient(Supplier<FederationProperties> properties) {
    this.properties = properties;
  }

  @Override
  public Optional<LdapIdentity> authenticate(String username, String password) {
    Ldap ldap = properties.get().ldap();
    if (!ldap.enabled() || ldap.url().isBlank() || username == null || username.isBlank()
        || password == null || password.isEmpty()) {
      return Optional.empty();
    }
    String normalized = username.trim().toLowerCase(Locale.ROOT);
    try {
      if (!ldap.userDnPattern().isBlank()) {
        String dn = ldap.userDnPattern().replace("{0}", escapeDnValue(username.trim()));
        DirContext context = bind(ldap, dn, password);
        try {
          Attributes attributes = context.getAttributes(dn);
          return Optional.of(identity(normalized, dn, attributes, ldap));
        } finally {
          context.close();
        }
      }
      if (ldap.bindDn().isBlank() || ldap.baseDn().isBlank()) {
        return Optional.empty();
      }
      String filter = ldap.userFilter().replace("{0}", escapeFilterValue(username.trim()));
      SearchControls controls = new SearchControls();
      controls.setSearchScope(SearchControls.SUBTREE_SCOPE);
      controls.setCountLimit(1);
      java.util.List<String> requestedAttributes = new java.util.ArrayList<>();
      requestedAttributes.add(ldap.emailAttribute());
      requestedAttributes.add(ldap.displayNameAttribute());
      if (!ldap.departmentAttribute().isBlank()) {
        requestedAttributes.add(ldap.departmentAttribute());
      }
      controls.setReturningAttributes(requestedAttributes.toArray(String[]::new));
      DirContext service = bind(ldap, ldap.bindDn(), ldap.bindPassword());
      try {
        var results = service.search(ldap.baseDn(), filter, controls);
        if (!results.hasMore()) {
          return Optional.empty();
        }
        SearchResult result = results.next();
        String userDn = result.getNameInNamespace();
        Attributes attributes = result.getAttributes();
        DirContext user = bind(ldap, userDn, password);
        try {
          return Optional.of(identity(normalized, userDn, attributes, ldap));
        } finally {
          user.close();
        }
      } finally {
        service.close();
      }
    } catch (NamingException failure) {
      LOG.debug("LDAP authentication failed for user {}", normalized);
      return Optional.empty();
    }
  }

  private static DirContext bind(Ldap ldap, String principal, String credentials) throws NamingException {
    Hashtable<String, Object> environment = new Hashtable<>();
    environment.put(Context.INITIAL_CONTEXT_FACTORY, "com.sun.jndi.ldap.LdapCtxFactory");
    environment.put(Context.PROVIDER_URL, ldap.url());
    environment.put("com.sun.jndi.ldap.connect.timeout", "5000");
    environment.put("com.sun.jndi.ldap.read.timeout", "5000");
    if (ldap.useStartTls() && ldap.url().toLowerCase(Locale.ROOT).startsWith("ldap://")) {
      return bindWithStartTls(environment, principal, credentials);
    }
    environment.put(Context.SECURITY_AUTHENTICATION, "simple");
    environment.put(Context.SECURITY_PRINCIPAL, principal);
    environment.put(Context.SECURITY_CREDENTIALS, credentials);
    return new InitialDirContext(environment);
  }

  private static DirContext bindWithStartTls(
      Hashtable<String, Object> environment, String principal, String credentials)
      throws NamingException {
    LdapContext context = new InitialLdapContext(environment, null);
    try {
      ExtendedResponse response = context.extendedOperation(new StartTlsRequest());
      if (!(response instanceof StartTlsResponse startTls)) {
        throw new NamingException("LDAP server did not return a StartTLS response");
      }
      startTls.negotiate();
      context.addToEnvironment(Context.SECURITY_AUTHENTICATION, "simple");
      context.addToEnvironment(Context.SECURITY_PRINCIPAL, principal);
      context.addToEnvironment(Context.SECURITY_CREDENTIALS, credentials);
      context.reconnect(null);
      return context;
    } catch (IOException failure) {
      closeQuietly(context, failure);
      NamingException error =
          new NamingException("LDAP StartTLS negotiation failed: " + failure.getMessage());
      error.setRootCause(failure);
      throw error;
    } catch (NamingException | RuntimeException failure) {
      closeQuietly(context, failure);
      throw failure;
    }
  }

  private static void closeQuietly(LdapContext context, Exception failure) {
    try {
      context.close();
    } catch (NamingException closeFailure) {
      failure.addSuppressed(closeFailure);
    }
  }

  private static LdapIdentity identity(String username, String subject, Attributes attributes, Ldap ldap)
      throws NamingException {
    String displayName = attribute(attributes, ldap.displayNameAttribute());
    String email = attribute(attributes, ldap.emailAttribute());
    String department = ldap.departmentAttribute().isBlank() ? "" : attribute(attributes, ldap.departmentAttribute());
    return new LdapIdentity(
        username,
        displayName == null || displayName.isBlank() ? username : displayName,
        email == null ? "" : email,
        department == null ? "" : department,
        subject);
  }

  private static String attribute(Attributes attributes, String name) throws NamingException {
    Attribute attribute = attributes.get(name);
    if (attribute == null || attribute.size() == 0) {
      return "";
    }
    Object value = attribute.get();
    return value == null ? "" : value.toString().trim();
  }

  static String escapeFilterValue(String value) {
    StringBuilder escaped = new StringBuilder(value.length());
    for (int index = 0; index < value.length(); index++) {
      char ch = value.charAt(index);
      switch (ch) {
        case '\\' -> escaped.append("\\5c");
        case '*' -> escaped.append("\\2a");
        case '(' -> escaped.append("\\28");
        case ')' -> escaped.append("\\29");
        case '\0' -> escaped.append("\\00");
        default -> escaped.append(ch);
      }
    }
    return escaped.toString();
  }

  static String escapeDnValue(String value) {
    return value.replace("\\", "\\\\")
        .replace(",", "\\,")
        .replace("+", "\\+")
        .replace("\"", "\\\"")
        .replace("<", "\\<")
        .replace(">", "\\>")
        .replace(";", "\\;")
        .replace("=", "\\=");
  }
}
