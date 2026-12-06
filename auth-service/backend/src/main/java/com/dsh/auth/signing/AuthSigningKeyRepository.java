package com.dsh.auth.signing;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

/** Persisted token-signing keys. */
public interface AuthSigningKeyRepository extends JpaRepository<AuthSigningKey, String> {

  /**
   * Most recently stored signing key.
   *
   * @return the newest key row, or empty before the first key is stored
   */
  Optional<AuthSigningKey> findFirstByOrderByCreatedAtDesc();
}
