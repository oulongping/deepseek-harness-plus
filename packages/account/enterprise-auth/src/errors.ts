/**
 * Stable failure classes of the private-deployment sign-in. Messages name the
 * failing stage and never include a token, code, or client secret.
 * @module @deepseek-ai/dsh-enterprise-auth/src/errors
 */
import { HarnessError } from '@deepseek-ai/dsh-error'

/** Failure classes reported by this package. */
export type EnterpriseAuthErrorCode =
  /** A configuration value cannot serve the requested deployment. */
  | 'CONFIG_INVALID'
  /** The issuer discovery document is unavailable or does not match its issuer. */
  | 'DISCOVERY_FAILED'
  /** The issuer's JSON Web Key Set is unavailable or contains no usable key. */
  | 'JWKS_FAILED'
  /** The authorization-code or refresh-token exchange failed. */
  | 'TOKEN_EXCHANGE_FAILED'
  /** The returned ID token or UserInfo response is not acceptable. */
  | 'ID_TOKEN_INVALID'
  /** The browser returned a state this Host did not issue. */
  | 'SIGN_IN_STATE_INVALID'
  /** The stored session is expired or bound to another authority. */
  | 'SESSION_INVALID'
  /** The authenticated subject is not the user bound to this Host. */
  | 'SUBJECT_MISMATCH'
  /** The token was issued for another DSH instance. */
  | 'INSTANCE_MISMATCH'
  /** A refresh attempt failed permanently; the session must be removed. */
  | 'REFRESH_FAILED'

/** A private-deployment sign-in failure whose message never carries a credential. */
export class EnterpriseAuthError extends HarnessError {
  declare readonly code: EnterpriseAuthErrorCode

  /**
   * @param message - what failed and what to change.
   * @param code - stable failure class.
   * @param options - underlying failure.
   */
  constructor(message: string, code: EnterpriseAuthErrorCode, options?: ErrorOptions) {
    super(message, code, options)
    // Diagnostics quote this name across a bundler's class renaming.
    this.name = 'EnterpriseAuthError'
  }
}
