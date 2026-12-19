package com.dsh.auth.mfa;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Persistence for short-lived WebAuthn challenges. */
public interface MfaChallengeRepository extends JpaRepository<MfaChallenge, UUID> {

  /**
   * Finds a challenge by id and kind.
   *
   * @param id challenge id
   * @param kind flow kind
   * @return challenge when present
   */
  Optional<MfaChallenge> findByIdAndKind(UUID id, String kind);

  /**
   * Removes expired challenges.
   *
   * @param cutoff expiry cutoff
   */
  void deleteByExpiresAtBefore(Instant cutoff);
}
