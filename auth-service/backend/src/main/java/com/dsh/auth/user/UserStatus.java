package com.dsh.auth.user;

/** Account lifecycle state. A disabled account cannot sign in and its refresh tokens are revoked. */
public enum UserStatus {
  /** The account may sign in. */
  ACTIVE,
  /** The account cannot sign in. */
  DISABLED
}
