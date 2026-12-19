package com.dsh.auth.security;

import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Removes every persisted authorization and consent of one account. */
@Service
public class AuthorizationRevocationService {

  private final JdbcTemplate jdbcTemplate;

  /**
   * Creates the service.
   *
   * @param jdbcTemplate configured JDBC access
   */
  public AuthorizationRevocationService(JdbcTemplate jdbcTemplate) {
    this.jdbcTemplate = jdbcTemplate;
  }

  /**
   * Deletes refresh-token-bearing authorizations and consent rows for an account.
   *
   * <p>Already-issued access tokens remain valid until their short lifetime ends because they are
   * signed JWTs; the session filter blocks new authorization requests from a disabled account.
   *
   * @param accountId account UUID used as the authorization principal name
   */
  @Transactional
  public void revokeAllForUser(UUID accountId) {
    jdbcTemplate.update(
        "DELETE FROM oauth2_refresh_token_history WHERE principal_name = ?", accountId.toString());
    jdbcTemplate.update(
        "DELETE FROM oauth2_authorization WHERE principal_name = ?", accountId.toString());
    jdbcTemplate.update(
        "DELETE FROM oauth2_authorization_consent WHERE principal_name = ?", accountId.toString());
  }
}
