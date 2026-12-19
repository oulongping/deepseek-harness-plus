package com.dsh.auth.security;

import jakarta.persistence.LockModeType;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Persistence for per-name sign-in failure counters and lockouts. */
public interface LoginAttemptRepository extends JpaRepository<LoginAttempt, String> {

  /**
   * Loads one failure row under a write lock so concurrent failures update it serially.
   *
   * @param username normalized account key
   * @return locked row when present
   */
  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select attempt from LoginAttempt attempt where attempt.username = :username")
  Optional<LoginAttempt> findByUsernameForUpdate(@Param("username") String username);
}
