package com.dsh.auth.mfa;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Persistence for per-account TOTP enrollments. */
public interface UserTotpRepository extends JpaRepository<UserTotp, UUID> {

  /**
   * Finds one account enrollment.
   *
   * @param userId account UUID
   * @return enrollment when present
   */
  Optional<UserTotp> findById(UUID userId);
}
