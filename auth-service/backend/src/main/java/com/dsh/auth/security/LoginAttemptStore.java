package com.dsh.auth.security;

/** Backend storing per-name sign-in failure counters and temporary lockouts. */
public interface LoginAttemptStore {

  /**
   * Rejects a name that is currently locked out.
   *
   * @param username normalized account name
   */
  void assertNotLocked(String username);

  /**
   * Records one failed sign-in and locks the name once the threshold is reached.
   *
   * @param username normalized account name
   */
  void recordFailure(String username);

  /**
   * Clears failure state after a successful sign-in.
   *
   * @param username normalized account name
   */
  void recordSuccess(String username);
}
