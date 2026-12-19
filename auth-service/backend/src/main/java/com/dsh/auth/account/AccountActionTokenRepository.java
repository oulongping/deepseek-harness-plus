package com.dsh.auth.account;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Persistence for single-use invitation and password-reset tokens. */
public interface AccountActionTokenRepository extends JpaRepository<AccountActionToken, UUID> {

  /**
   * Finds one token by its stored digest.
   *
   * @param tokenHash SHA-256 hex digest of the presented token
   * @return the token row when present
   */
  Optional<AccountActionToken> findByTokenHash(String tokenHash);
}
