package com.dsh.auth.security;

import com.dsh.auth.config.AuthProperties;
import jakarta.servlet.Filter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletRequest;
import jakarta.servlet.ServletResponse;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpServletResponseWrapper;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.List;

/**
 * Keeps the administration console's browser session under {@code ADMIN_SESSION} while ordinary
 * DSH logins use the configured session cookie. Admin requests only see the admin cookie and
 * non-admin requests only see the ordinary cookie, so signing in as both an administrator and a
 * regular user in one browser no longer overwrites the other session.
 */
public class AdminSessionIsolationFilter implements Filter {

  /** Cookie name used for administration-console sessions. */
  public static final String ADMIN_COOKIE = "ADMIN_SESSION";

  private final String sessionCookieName;
  private final AuthProperties properties;

  /**
   * Creates the filter.
   *
   * @param sessionCookieName configured session cookie name for regular logins
   * @param properties deployment settings naming the admin client and origins
   */
  public AdminSessionIsolationFilter(String sessionCookieName, AuthProperties properties) {
    this.sessionCookieName = sessionCookieName;
    this.properties = properties;
  }

  @Override
  public void doFilter(ServletRequest request, ServletResponse response, FilterChain chain)
      throws IOException, ServletException {
    if (!(request instanceof HttpServletRequest httpRequest)
        || !(response instanceof HttpServletResponse httpResponse)) {
      chain.doFilter(request, response);
      return;
    }
    boolean admin = isAdminRequest(httpRequest);
    HttpServletRequest wrappedRequest =
        new SessionCookieRequest(httpRequest, sessionCookieName, admin);
    HttpServletResponse wrappedResponse =
        new SessionCookieResponse(httpResponse, sessionCookieName, admin);
    chain.doFilter(wrappedRequest, wrappedResponse);
  }

  private boolean isAdminRequest(HttpServletRequest request) {
    String uri = request.getRequestURI();
    if (uri.startsWith("/admin/") || uri.equals("/admin") || uri.startsWith("/api/admin/")) {
      return true;
    }
    if (uri.startsWith("/oauth2/authorize") || uri.startsWith("/oauth2/par")) {
      return properties.adminClientId().equals(request.getParameter("client_id"));
    }
    if (uri.startsWith("/connect/logout") || uri.startsWith("/oauth2/logout")) {
      String redirect = request.getParameter("post_logout_redirect_uri");
      if (redirect != null && !redirect.isBlank()) {
        String normalized = stripSlash(redirect.trim());
        for (String allowed : properties.adminClientRedirectUris()) {
          if (allowed != null && stripSlash(allowed.trim()).equals(normalized)) {
            return true;
          }
        }
        for (String origin : properties.adminConsoleOrigins()) {
          if (origin != null && stripSlash(origin.trim()).equals(normalized)) {
            return true;
          }
        }
      }
    }
    return false;
  }

  private static String stripSlash(String value) {
    return value.endsWith("/") ? value.substring(0, value.length() - 1) : value;
  }

  private static boolean isSessionCookie(String name, String sessionCookieName) {
    return sessionCookieName.equals(name) || "JSESSIONID".equals(name);
  }

  private static final class SessionCookieRequest extends HttpServletRequestWrapper {

    private final String sessionCookieName;
    private final boolean admin;

    private SessionCookieRequest(HttpServletRequest request, String sessionCookieName, boolean admin) {
      super(request);
      this.sessionCookieName = sessionCookieName;
      this.admin = admin;
    }

    @Override
    public Cookie[] getCookies() {
      Cookie[] original = super.getCookies();
      if (original == null) {
        return null;
      }
      List<Cookie> cookies = new ArrayList<>();
      for (Cookie cookie : original) {
        if (admin) {
          if (ADMIN_COOKIE.equals(cookie.getName())) {
            Cookie renamed = new Cookie(sessionCookieName, cookie.getValue());
            renamed.setPath(cookie.getPath());
            renamed.setDomain(cookie.getDomain());
            renamed.setSecure(cookie.getSecure());
            renamed.setHttpOnly(cookie.isHttpOnly());
            renamed.setMaxAge(cookie.getMaxAge());
            cookies.add(renamed);
          } else if (!isSessionCookie(cookie.getName(), sessionCookieName)) {
            cookies.add(cookie);
          }
        } else if (!ADMIN_COOKIE.equals(cookie.getName())) {
          cookies.add(cookie);
        }
      }
      return cookies.toArray(Cookie[]::new);
    }

    @Override
    public String getHeader(String name) {
      if ("Cookie".equalsIgnoreCase(name)) {
        String rewritten = rewriteCookieHeader(super.getHeader(name));
        if (rewritten != null) {
          return rewritten;
        }
      }
      return super.getHeader(name);
    }

    @Override
    public Enumeration<String> getHeaders(String name) {
      if ("Cookie".equalsIgnoreCase(name)) {
        List<String> values = Collections.list(super.getHeaders(name));
        List<String> rewritten = new ArrayList<>(values.size());
        for (String value : values) {
          String next = rewriteCookieHeader(value);
          if (next != null && !next.isBlank()) {
            rewritten.add(next);
          }
        }
        return Collections.enumeration(rewritten);
      }
      return super.getHeaders(name);
    }

    private String rewriteCookieHeader(String header) {
      if (header == null || header.isBlank()) {
        return header;
      }
      List<String> parts = new ArrayList<>();
      for (String segment : header.split(";")) {
        String trimmed = segment.trim();
        if (trimmed.isEmpty()) {
          continue;
        }
        int equals = trimmed.indexOf('=');
        String name = equals < 0 ? trimmed : trimmed.substring(0, equals).trim();
        String value = equals < 0 ? "" : trimmed.substring(equals + 1).trim();
        if (admin) {
          if (ADMIN_COOKIE.equals(name)) {
            parts.add(sessionCookieName + "=" + value);
          } else if (!isSessionCookie(name, sessionCookieName)) {
            parts.add(trimmed);
          }
        } else if (!ADMIN_COOKIE.equals(name)) {
          parts.add(trimmed);
        }
      }
      return String.join("; ", parts);
    }
  }

  private static final class SessionCookieResponse extends HttpServletResponseWrapper {

    private final String sessionCookieName;
    private final boolean admin;

    private SessionCookieResponse(
        HttpServletResponse response, String sessionCookieName, boolean admin) {
      super(response);
      this.sessionCookieName = sessionCookieName;
      this.admin = admin;
    }

    @Override
    public void addCookie(Cookie cookie) {
      if (admin && isSessionCookie(cookie.getName(), sessionCookieName)) {
        Cookie renamed = new Cookie(ADMIN_COOKIE, cookie.getValue());
        renamed.setPath(cookie.getPath());
        renamed.setDomain(cookie.getDomain());
        renamed.setSecure(cookie.getSecure());
        renamed.setHttpOnly(cookie.isHttpOnly());
        renamed.setMaxAge(cookie.getMaxAge());
        super.addCookie(renamed);
        return;
      }
      if (!admin && ADMIN_COOKIE.equals(cookie.getName())) {
        return;
      }
      super.addCookie(cookie);
    }

    @Override
    public void setHeader(String name, String value) {
      String rewritten = rewriteSetCookie(name, value);
      if (rewritten != null) {
        super.setHeader(name, rewritten);
      }
    }

    @Override
    public void addHeader(String name, String value) {
      String rewritten = rewriteSetCookie(name, value);
      if (rewritten != null) {
        super.addHeader(name, rewritten);
      }
    }

    private String rewriteSetCookie(String name, String value) {
      if (!"Set-Cookie".equalsIgnoreCase(name) || value == null) {
        return value;
      }
      if (admin) {
        if (value.startsWith(sessionCookieName + "=") || value.startsWith("JSESSIONID=")) {
          int equals = value.indexOf('=');
          return ADMIN_COOKIE + value.substring(equals);
        }
      } else if (value.startsWith(ADMIN_COOKIE + "=")) {
        return null;
      }
      return value;
    }
  }
}
