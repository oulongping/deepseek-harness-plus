package com.dsh.auth.mfa;

/** Raised when a WebAuthn assertion, registration, or TOTP code fails verification. */
public class MfaVerificationException extends RuntimeException {

  /**
   * Creates a verification failure.
   *
   * @param message operator-facing reason
   */
  public MfaVerificationException(String message) {
    super(message);
  }

  /**
   * Creates a verification failure with a cause.
   *
   * @param message operator-facing reason
   * @param cause underlying failure
   */
  public MfaVerificationException(String message, Throwable cause) {
    super(message, cause);
  }
}
