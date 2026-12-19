package com.dsh.auth.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Outbound SMTP settings used for invitation and password-reset mail.
 *
 * @param host SMTP host; empty disables mail delivery
 * @param port SMTP port
 * @param username SMTP username, empty when unauthenticated
 * @param password SMTP password
 * @param from sender address
 * @param startTls whether STARTTLS is required
 * @param ssl whether implicit TLS is used
 */
@ConfigurationProperties(prefix = "auth.mail")
public record MailProperties(
    String host,
    int port,
    String username,
    String password,
    String from,
    boolean startTls,
    boolean ssl) {

  /** Applies defaults and trims optional values. */
  public MailProperties {
    host = host == null ? "" : host.trim();
    port = port <= 0 ? 587 : port;
    username = username == null ? "" : username.trim();
    password = password == null ? "" : password;
    from = from == null || from.isBlank() ? "no-reply@localhost" : from.trim();
  }

  /**
   * Returns whether an SMTP host is configured.
   *
   * @return true when mail delivery is available
   */
  public boolean configured() {
    return !host.isBlank();
  }
}
