package com.dsh.auth.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.dsh.auth.config.AuthProperties;
import jakarta.servlet.FilterChain;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

class AdminSessionIsolationFilterTest {

  private AdminSessionIsolationFilter filter() {
    AuthProperties properties = mock(AuthProperties.class);
    when(properties.adminClientId()).thenReturn("dsh-admin");
    when(properties.adminClientRedirectUris())
        .thenReturn(List.of("http://localhost:5173/callback", "http://localhost:5173/"));
    when(properties.adminConsoleOrigins()).thenReturn(List.of("http://localhost:5173"));
    return new AdminSessionIsolationFilter("AUTH_SESSION", properties);
  }

  @Test
  void adminAuthorizationOnlySeesAdminSessionCookie() throws Exception {
    MockHttpServletRequest request = new MockHttpServletRequest("GET", "/oauth2/authorize");
    request.setParameter("client_id", "dsh-admin");
    request.setCookies(
        new Cookie("AUTH_SESSION", "normal-session"), new Cookie("ADMIN_SESSION", "admin-session"));
    MockHttpServletResponse response = new MockHttpServletResponse();
    AtomicReference<Cookie[]> seen = new AtomicReference<>();

    FilterChain chain =
        (req, res) -> {
          seen.set(((HttpServletRequest) req).getCookies());
          ((HttpServletResponse) res)
              .setHeader("Set-Cookie", "AUTH_SESSION=rotated-admin; Path=/; HttpOnly");
        };
    filter().doFilter(request, response, chain);

    assertThat(seen.get()).singleElement().satisfies(cookie -> {
      assertThat(cookie.getName()).isEqualTo("AUTH_SESSION");
      assertThat(cookie.getValue()).isEqualTo("admin-session");
    });
    assertThat(response.getHeader("Set-Cookie")).startsWith("ADMIN_SESSION=rotated-admin;");
  }

  @Test
  void userAuthorizationHidesAdminSessionCookie() throws Exception {
    MockHttpServletRequest request = new MockHttpServletRequest("GET", "/oauth2/authorize");
    request.setParameter("client_id", "dsh-web");
    request.setCookies(
        new Cookie("AUTH_SESSION", "normal-session"), new Cookie("ADMIN_SESSION", "admin-session"));
    MockHttpServletResponse response = new MockHttpServletResponse();
    AtomicReference<Cookie[]> seen = new AtomicReference<>();

    FilterChain chain =
        (req, res) -> seen.set(((HttpServletRequest) req).getCookies());
    filter().doFilter(request, response, chain);

    assertThat(seen.get()).singleElement()
        .satisfies(cookie -> assertThat(cookie.getValue()).isEqualTo("normal-session"));
  }

  @Test
  void adminLoginPathUsesAdminSession() throws Exception {
    MockHttpServletRequest request = new MockHttpServletRequest("GET", "/admin/login");
    request.setCookies(new Cookie("ADMIN_SESSION", "admin-session"));
    MockHttpServletResponse response = new MockHttpServletResponse();
    AtomicReference<Cookie[]> seen = new AtomicReference<>();

    FilterChain chain =
        (req, res) -> seen.set(((HttpServletRequest) req).getCookies());
    filter().doFilter(request, response, chain);

    assertThat(seen.get()).singleElement()
        .satisfies(cookie -> assertThat(cookie.getValue()).isEqualTo("admin-session"));
  }
}
