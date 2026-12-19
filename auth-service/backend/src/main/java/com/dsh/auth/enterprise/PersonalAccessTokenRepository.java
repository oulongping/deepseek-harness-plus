package com.dsh.auth.enterprise;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Persistence for personal access tokens. */
public interface PersonalAccessTokenRepository extends JpaRepository<PersonalAccessToken, UUID> {

  /**
   * Finds one token by its stored hash.
   *
   * @param tokenHash SHA-256 hex digest of the presented token
   * @return the token row when present
   */
  Optional<PersonalAccessToken> findByTokenHash(String tokenHash);

  /**
   * Lists one account's tokens newest first.
   *
   * @param userId account UUID
   * @return token rows
   */
  List<PersonalAccessToken> findByUserIdOrderByCreatedAtDesc(UUID userId);

  /**
   * Lists every token newest first.
   *
   * @return token rows
   */
  List<PersonalAccessToken> findAllByOrderByCreatedAtDesc();
}
