package com.dsh.auth.mfa;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Persistence for registered WebAuthn credentials. */
public interface WebAuthnCredentialRepository extends JpaRepository<WebAuthnCredential, UUID> {

  /**
   * Lists one account's credentials oldest first.
   *
   * @param userId account UUID
   * @return credentials
   */
  List<WebAuthnCredential> findByUserIdOrderByCreatedAtAsc(UUID userId);

  /**
   * Finds a credential by its WebAuthn credential id.
   *
   * @param credentialId base64url credential id
   * @return credential when present
   */
  Optional<WebAuthnCredential> findByCredentialId(String credentialId);

  /**
   * Counts one account's credentials.
   *
   * @param userId account UUID
   * @return credential count
   */
  long countByUserId(UUID userId);
}
