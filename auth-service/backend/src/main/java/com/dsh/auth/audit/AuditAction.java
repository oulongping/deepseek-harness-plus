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
  /** One individual account session was revoked. */
  SESSION_REVOKED,
  /** An account changed its own password. */
  PASSWORD_CHANGED,
  /** An administrator sent an invitation to set an account password. */
  USER_INVITED,
  /** TOTP second factor enabled for an account. */
  MFA_TOTP_ENABLED,
  /** TOTP second factor disabled for an account. */
  MFA_TOTP_DISABLED,
  /** A WebAuthn authenticator was registered for an account. */
  MFA_WEBAUTHN_REGISTERED,
  /** A WebAuthn authenticator was removed from an account. */
  MFA_WEBAUTHN_REMOVED,
  /** Enterprise policy or organization settings updated. */
  ENTERPRISE_CONFIG_UPDATED,
  FEDERATION_CONFIG_UPDATED,
  /** An administrator-defined role was created. */
  ROLE_CREATED,
  /** An administrator-defined role was updated. */
  ROLE_UPDATED,
  /** An administrator-defined role was deleted. */
  ROLE_DELETED,
  /** One upstream provider credential was stored or replaced. */
  PROVIDER_CREDENTIAL_UPDATED,
  /** One upstream provider credential was removed. */
  PROVIDER_CREDENTIAL_CLEARED,
  /** One or more accounts were moved to another department or team. */
  USER_ORG_UPDATED,
  /** One recorded update release was removed from update history. */
  UPDATE_RELEASE_DELETED,
  /** A desktop installer package was uploaded or replaced for a channel target. */
  DESKTOP_UPDATE_PACKAGE_UPLOADED,
  /** One uploaded desktop installer package was removed. */
  DESKTOP_UPDATE_PACKAGE_DELETED,
  /** An offline client installation record was removed. */
  CLIENT_DEVICE_DELETED,
  /** One client installation was revoked by an administrator. */
  CLIENT_DEVICE_REVOKED,
  /** One revoked client installation was admitted again. */
  CLIENT_DEVICE_RESTORED,
  /** One stored client diagnostics report was deleted. */
  CLIENT_DIAGNOSTIC_DELETED,
  /** A personal access token was issued. */
  TOKEN_CREATED,
  /** A personal access token was revoked. */
  TOKEN_REVOKED,
  /** Department created. */
  ORG_DEPARTMENT_CREATED,
  /** Department renamed. */
  ORG_DEPARTMENT_UPDATED,
  /** Department removed and its members detached. */
  ORG_DEPARTMENT_DELETED,
  /** Team created inside a department. */
  ORG_TEAM_CREATED,
  /** Team renamed. */
  ORG_TEAM_UPDATED,
  /** Team removed and its members detached. */
  ORG_TEAM_DELETED,
  /** Directory data accepted from the SCIM identity provider. */
  SCIM_DIRECTORY_SYNCED,
  /** Private-market catalog entry created. */
  PLUGIN_CATALOG_CREATED,
  /** Private-market catalog entry updated. */
  PLUGIN_CATALOG_UPDATED,
  /** Private-market catalog entry deleted. */
  PLUGIN_CATALOG_DELETED,
  /** A DSH client submitted a locally built or imported plugin package. */
  PLUGIN_SUBMITTED,
  /** An administrator uploaded or replaced one plugin package. */
  PLUGIN_ARTIFACT_UPLOADED,
  /** Per-account quota updated. */
  QUOTA_UPDATED,
  /** Audit records exported as CSV. */
  AUDIT_EXPORTED,
  /** Usage analysis exported as CSV. */
  USAGE_EXPORTED
}
