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
  SESSIONS_REVOKED,
  /** Enterprise policy or organization settings updated. */
  ENTERPRISE_CONFIG_UPDATED,
  /** Directory data accepted from the SCIM identity provider. */
  SCIM_DIRECTORY_SYNCED,
  /** Private-market catalog entry created. */
  PLUGIN_CATALOG_CREATED,
  /** Private-market catalog entry updated. */
  PLUGIN_CATALOG_UPDATED,
  /** Private-market catalog entry deleted. */
  PLUGIN_CATALOG_DELETED,
  /** Per-account quota updated. */
  QUOTA_UPDATED
}
