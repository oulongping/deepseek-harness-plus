package com.dsh.auth.security;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.transaction.annotation.Transactional;

/** Persistence for rotated refresh-token hashes used in replay detection. */
public interface RefreshTokenHistoryRepository extends JpaRepository<RefreshTokenHistory, String> {

  /**
   * Deletes history rows owned by one authorization.
   *
   * @param authorizationId authorization row id
   */
  @Transactional
  void deleteByAuthorizationId(String authorizationId);

  /**
   * Deletes history rows belonging to one account.
   *
   * @param principalName account UUID used as authorization principal
   */
  @Transactional
  void deleteByPrincipalName(String principalName);
}
