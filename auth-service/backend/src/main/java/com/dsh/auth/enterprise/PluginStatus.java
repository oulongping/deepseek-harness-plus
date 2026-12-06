package com.dsh.auth.enterprise;

/** Publication state of a catalog entry. */
public enum PluginStatus {
  /** Reviewed and installable by clients. */
  APPROVED,
  /** Awaiting administrator review. */
  REVIEW,
  /** Reviewed and not accepted for distribution. */
  REJECTED,
  /** Withheld from the public index. */
  DISABLED
}
