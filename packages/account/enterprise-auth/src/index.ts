/**
 * Private-deployment sign-in for a single-user DSH Host: an OIDC authorization
 * code flow with PKCE replaces the launch-token and pairing providers, and each
 * verified browser session becomes the Host owner Peer.
 * @module @deepseek-ai/dsh-enterprise-auth
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-connection'
import type {} from '@deepseek-ai/dsh-credentials'
import type {} from '@deepseek-ai/dsh-host-webserver'
import { Config, resolveConfig } from './config.ts'
import { OidcClient } from './oidc.ts'
import { createAuthenticationProvider } from './provider.ts'
import { registerRoutes } from './routes.ts'
import { SessionStore } from './session.ts'
import type { EnterpriseSession, EnterpriseSessions } from './types.ts'

export { Config }
export type { EnterpriseSessionView, EnterpriseSessions } from './types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Live browser sessions of this private deployment, for Host tooling that acts for the signed-in user. */
    enterpriseSessions: EnterpriseSessions
  }
}

/** Stable plugin name. */
export const name = 'enterprise-auth'
/** Services owning request admission, the web listener, and Peer creation. */
export const inject = ['connection', 'connection.authentication', 'webServer']

/**
 * Register the OIDC provider, auth routes, and session pruning.
 * @param ctx - plugin Context owning every registration.
 * @param config - validated deployment choices.
 */
export function apply(ctx: Context, config: Config): void {
  const resolved = resolveConfig(Config(config))
  const sessions = new SessionStore({
    cookieName: resolved.cookieName,
    secure: resolved.secure,
    authority: resolved.authority,
    maxAgeMs: resolved.cookieMaxAgeMs,
    stateMaxAgeMs: resolved.stateMaxAgeMs,
    onPeerDisposeError: (error) => {
      ctx.logger.warn('enterprise-auth: disposing a signed-out Peer failed', error)
    },
  })
  const oidc = new OidcClient(resolved)
  const credentials = ctx.get('credentials')
  // The last session that wrote the gateway credential owns its removal.
  let inferenceOwner: string | undefined
  const storeInference = async (session: EnterpriseSession): Promise<void> => {
    if (credentials === undefined || resolved.inferenceCredential === undefined) return
    await credentials.set(resolved.inferenceCredential, session.accessToken)
    inferenceOwner = session.id
  }
  const clearInference = async (session: EnterpriseSession): Promise<void> => {
    if (credentials === undefined || resolved.inferenceCredential === undefined
      || inferenceOwner !== session.id) return
    await credentials.unset(resolved.inferenceCredential)
    inferenceOwner = undefined
  }
  ctx.connection.authentication.register(createAuthenticationProvider({
    sessions,
    createPeer: () => ctx.connection.createPeer({ principal: { kind: 'owner' } }),
  }))
  ctx.provide('enterpriseSessions', {
    issuer: resolved.issuer,
    latest: () => {
      const session = sessions.latest()
      return session === undefined
        ? undefined
        : {
          subject: session.subject,
          name: session.name,
          email: session.email,
          accessToken: session.accessToken,
          expiresAt: session.accessTokenExpiresAt,
        }
    },
  } satisfies EnterpriseSessions)
  registerRoutes({
    ctx,
    config: resolved,
    oidc,
    sessions,
    storeInference,
    clearInference,
  })
  ctx.effect(() => {
    const timer = setInterval(() => { sessions.prune() }, 60_000)
    timer.unref()
    return () => { clearInterval(timer) }
  }, 'enterprise-auth: session pruning')
  ctx.logger.info(`enterprise-auth: OIDC sign-in enabled for ${resolved.authority}`)
  if (resolved.sharedHost) {
    ctx.logger.warn('enterprise-auth: sharedHost is enabled; every verified account receives owner access')
  }
}
