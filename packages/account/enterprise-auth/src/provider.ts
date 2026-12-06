/**
 * Connection authentication provider that maps one live Host session cookie to
 * an owner Peer. The provider never reads a token; the session store owns it.
 * @module @deepseek-ai/dsh-enterprise-auth/src/provider
 */
import type { AuthenticationProvider, ConnectionTrustRequest } from '@deepseek-ai/dsh-client-connection'
import type { PeerScope } from '@deepseek-ai/dsh-typert-protocol'
import type { SessionStore } from './session.ts'

/** Construction options for the enterprise authentication provider. */
export interface EnterpriseAuthenticationOptions {
  /** Host-owned session store. */
  readonly sessions: SessionStore
  /** Create one Peer on the Context that owns this plugin. */
  readonly createPeer: () => PeerScope
}

/**
 * Build the provider registered with `connection.authentication`.
 * @param options - session store and Peer factory.
 * @returns a provider that answers a live session cookie with that session's Peer.
 */
export function createAuthenticationProvider(options: EnterpriseAuthenticationOptions): AuthenticationProvider {
  return {
    authenticate(request: ConnectionTrustRequest): PeerScope | undefined {
      const session = options.sessions.fromRequest(request)
      if (session === undefined) return undefined
      if (session.peer === undefined || session.peer.signal.aborted) {
        session.peer = options.createPeer()
      }
      return session.peer
    },
  }
}
