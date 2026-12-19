package com.dsh.auth.security;

import java.sql.Timestamp;
import io.micrometer.core.instrument.MeterRegistry;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Lists and revokes individual OAuth2 authorizations (browser and desktop sessions) of an account. */
@Service
public class SessionAdminService {

  private final JdbcTemplate jdbcTemplate;
  private final MeterRegistry meterRegistry;

  /**
   * Creates the service.
   *
   * @param jdbcTemplate configured JDBC access
   * @param meterRegistry metric registry
   */
  public SessionAdminService(JdbcTemplate jdbcTemplate, MeterRegistry meterRegistry) {
    this.jdbcTemplate = jdbcTemplate;
    this.meterRegistry = meterRegistry;
  }

  /** One persisted OAuth2 authorization shown as an account session. */
  public record SessionRow(
      String id,
      String clientId,
      String grantType,
      String scopes,
      Instant issuedAt,
      Instant accessTokenExpiresAt,
      Instant refreshTokenExpiresAt,
      boolean active) {}

  /**
   * Lists one account's persisted authorizations, newest first.
   *
   * @param userId account UUID used as the authorization principal name
   * @return session rows
   */
  @Transactional(readOnly = true)
  public List<SessionRow> list(UUID userId) {
    Instant now = Instant.now();
    return jdbcTemplate.query(
        """
        SELECT id, registered_client_id, authorization_grant_type, authorized_scopes,
               access_token_issued_at, access_token_expires_at,
               refresh_token_issued_at, refresh_token_expires_at
        FROM oauth2_authorization
        WHERE principal_name = ?
        ORDER BY COALESCE(refresh_token_issued_at, access_token_issued_at) DESC
        """,
        (rs, rowNum) -> {
          Instant issuedAt =
              firstNonNull(
                  instant(rs.getTimestamp("refresh_token_issued_at")),
                  instant(rs.getTimestamp("access_token_issued_at")));
          Instant accessExpiry = instant(rs.getTimestamp("access_token_expires_at"));
          Instant refreshExpiry = instant(rs.getTimestamp("refresh_token_expires_at"));
          boolean active =
              (accessExpiry != null && accessExpiry.isAfter(now))
                  || (refreshExpiry != null && refreshExpiry.isAfter(now));
          return new SessionRow(
              rs.getString("id"),
              rs.getString("registered_client_id"),
              rs.getString("authorization_grant_type"),
              rs.getString("authorized_scopes"),
              issuedAt,
              accessExpiry,
              refreshExpiry,
              active);
        },
        userId.toString());
  }

  /**
   * Revokes one persisted authorization and its refresh-token history.
   *
   * @param userId account owning the authorization
   * @param sessionId authorization row id
   * @return whether an authorization row was removed
   */
  @Transactional
  public boolean revoke(UUID userId, String sessionId) {
    int removed =
        jdbcTemplate.update(
            "DELETE FROM oauth2_authorization WHERE id = ? AND principal_name = ?",
            sessionId,
            userId.toString());
    if (removed == 0) {
      return false;
    }
    jdbcTemplate.update(
        "DELETE FROM oauth2_refresh_token_history WHERE authorization_id = ?", sessionId);
    meterRegistry.counter("dsh_auth_sessions_revoked_total").increment();
    return true;
  }

  private static Instant instant(Timestamp value) {
    return value == null ? null : value.toInstant();
  }

  private static Instant firstNonNull(Instant left, Instant right) {
    return left != null ? left : right;
  }
}
