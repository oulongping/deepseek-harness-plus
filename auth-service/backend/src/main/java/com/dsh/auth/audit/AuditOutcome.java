package com.dsh.auth.audit;

/** Result of an audited operation. */
public enum AuditOutcome {
  /** The operation completed. */
  SUCCESS,
  /** The operation was rejected. */
  FAILURE
}
