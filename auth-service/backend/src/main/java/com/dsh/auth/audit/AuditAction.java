package com.dsh.auth.audit;

/** Auditable event kinds. */
public enum AuditAction {
  /** Successful interactive sign-in. */
  LOGIN_SUCCESS,
  /** Failed interactive sign-in. */
  LOGIN_FAILURE,
  /** Local sign-out. */
  LOGOUT,
  /** Account created. */
  USER_CREATED,
  /** Account profile or role updated. */
  USER_UPDATED,
  /** Account disabled. */
  USER_DISABLED,
  /** Account re-enabled. */
  USER_ENABLED,
  /** Account password replaced. */
  PASSWORD_RESET,
  /** Account deleted. */
  USER_DELETED,
  /** All persisted authorizations of an account removed. */
  SESSIONS_REVOKED
}
