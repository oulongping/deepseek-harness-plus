package com.dsh.auth.mfa;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Persistence for hashed MFA recovery codes. */
public interface MfaRecoveryCodeRepository extends JpaRepository<MfaRecoveryCode, UUID> {

  /**
   * Lists one account's recovery codes.
   *
   * @param userId account UUID
   * @return recovery codes
   */
  List<MfaRecoveryCode> findByUserId(UUID userId);

  /**
   * Finds an unused recovery code matching a hash.
   *
   * @param userId account UUID
   * @param codeHash code hash
   * @return matching unused row
   */
  Optional<MfaRecoveryCode> findByUserIdAndCodeHashAndUsedAtIsNull(UUID userId, String codeHash);

  /**
   * Counts unused recovery codes.
   *
   * @param userId account UUID
   * @return remaining count
   */
  long countByUserIdAndUsedAtIsNull(UUID userId);
}
