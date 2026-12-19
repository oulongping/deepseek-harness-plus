/**
 * Keeps the enterprise model gateway credential current. The provider sends its
 * `apiKeyEnv` value as the request credential, so this writes the signed-in session's
 * access token under that reference; signing out removes it.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/gateway-token
 */
import type { EnterpriseSessions } from '@deepseek-ai/dsh-enterprise-auth'
import { credentialRef, type CredentialRef } from '@deepseek-ai/dsh-credentials'

/** Credential reference the enterprise provider composition names in `apiKeyEnv`. */
export const GATEWAY_TOKEN_REF: CredentialRef = credentialRef('DSH_ENTERPRISE_GATEWAY_TOKEN')

/** The slice of the credential store this synchronizer writes. */
export interface GatewayCredentialWriter {
  /**
   * Store one credential reference.
   * @param ref - reference name.
   * @param value - secret value.
   */
  set(ref: CredentialRef, value: string): Promise<void>
  /**
   * Remove one credential reference.
   * @param ref - reference name.
   */
  unset(ref: CredentialRef): Promise<void>
}

/** Construction options of {@link GatewayTokenSync}. */
export interface GatewayTokenSyncOptions {
  /** Signed-in browser sessions of this deployment. */
  readonly sessions: EnterpriseSessions
  /** Credential store resolver, absent when the profile mounts none. */
  readonly credentials: () => GatewayCredentialWriter | undefined
  /** Host logger receiving one warning per failure class. */
  readonly logger: { warn(message: string, error?: unknown): void }
  /** Whether the current policy admits model calls; absent admits while a session exists. */
  readonly allowed?: () => boolean
}

/** @param error - a rejection. @returns its message without rendering a non-Error as `unknown`. */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Mirrors the session access token into the gateway credential reference. */
export class GatewayTokenSync {
  private last: string | undefined
  private lastFailure: string | undefined
  private disposed = false

  /** @param options - sessions, credential writer, and logger. */
  constructor(private readonly options: GatewayTokenSyncOptions) {}

  /**
   * Write the current access token, or clear the reference after sign-out.
   * Repeated calls with the same token perform no write.
   * @returns fulfillment after the attempt settles.
   */
  async sync(): Promise<void> {
    if (this.isDisposed()) return
    const credentials = this.options.credentials()
    if (credentials === undefined) return
    const sessionToken = this.options.sessions.latest()?.accessToken
    const token = sessionToken === undefined || (this.options.allowed?.() ?? true) ? sessionToken : undefined
    if (token === this.last) return
    try {
      if (token === undefined) await credentials.unset(GATEWAY_TOKEN_REF)
      else await credentials.set(GATEWAY_TOKEN_REF, token)
      this.last = token
      this.lastFailure = undefined
    } catch (error) {
      if (this.isDisposed()) return
      const failure = messageOf(error)
      if (failure === this.lastFailure) return
      this.lastFailure = failure
      this.options.logger.warn(
        `enterprise-policy: storing the gateway token failed: ${failure}`,
        error,
      )
    }
  }

  /** Stop applying later session changes. */
  dispose(): void {
    this.disposed = true
  }

  /** @returns whether this sync has been disposed. */
  private isDisposed(): boolean {
    return this.disposed
  }
}
