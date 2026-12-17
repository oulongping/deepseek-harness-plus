/**
 * Browser-facing OIDC login, callback, logout, and session refresh routes.
 * Exact routes own their responses; two request listeners redirect an
 * unauthenticated page and refresh an expiring token before dispatch.
 * @module @deepseek-ai/dsh-enterprise-auth/src/routes
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-host-webserver'
import { EnterpriseAuthError } from './errors.ts'
import type { OidcClient } from './oidc.ts'
import type { ResolvedConfig } from './config.ts'
import { codeChallenge, cookieValue, requestAuthority, stateMatches } from './session.ts'
import type { SessionStore } from './session.ts'
import type { EnterpriseSession, OidcClaims, OidcTokenSet, SessionRefreshOutcome } from './types.ts'

/** Dependencies one route registration needs. */
export interface RouteOptions {
  /** Plugin Context owning the registrations and logger. */
  readonly ctx: Context
  /** Validated deployment configuration. */
  readonly config: ResolvedConfig
  /** Issuer client that owns discovery and token exchange. */
  readonly oidc: OidcClient
  /** Host-owned browser sessions. */
  readonly sessions: SessionStore
  /** Persist the session's current access token for the private LLM gateway. */
  readonly storeInference: (session: EnterpriseSession) => Promise<void>
  /** Remove the stored inference token when the owner signs out. */
  readonly clearInference: () => Promise<void>
  /** Wait for queued session writes to settle before answering a state-changing request. */
  readonly persist: () => Promise<void>
}

/** Login route; also the destination of the unauthenticated page redirect. */
const LOGIN_PATH = '/auth/login'
/** Local sign-out route. */
const LOGOUT_PATH = '/auth/logout'
/** Current-user JSON route for the Web client. */
const ME_PATH = '/auth/me'

/** Write one plain-text response, optionally setting cookies. */
function text(res: ServerResponse, status: number, body: string, cookies?: readonly string[]): void {
  const headers: Record<string, string | string[]> = {
    'cache-control': 'no-store',
    'content-type': 'text/plain; charset=utf-8',
    'referrer-policy': 'no-referrer',
  }
  if (cookies !== undefined && cookies.length > 0) headers['set-cookie'] = [...cookies]
  res.writeHead(status, headers)
  res.end(body)
}

/** Write one JSON response, optionally setting cookies. */
function json(res: ServerResponse, status: number, value: unknown, cookies?: readonly string[]): void {
  const headers: Record<string, string | string[]> = {
    'cache-control': 'no-store',
    'content-type': 'application/json; charset=utf-8',
    'referrer-policy': 'no-referrer',
  }
  if (cookies !== undefined && cookies.length > 0) headers['set-cookie'] = [...cookies]
  res.writeHead(status, headers)
  res.end(JSON.stringify(value))
}

/** Redirect the browser after applying any cookie changes. */
function redirect(res: ServerResponse, location: string, cookies?: readonly string[]): void {
  const headers: Record<string, string | string[]> = {
    'cache-control': 'no-store',
    'location': location,
    'referrer-policy': 'no-referrer',
  }
  if (cookies !== undefined && cookies.length > 0) headers['set-cookie'] = [...cookies]
  res.writeHead(302, headers)
  res.end()
}

/** Whether the caller accepts a JSON answer carrying the browser destination instead of a redirect. */
function acceptsJson(req: IncomingMessage): boolean {
  const accept = req.headers.accept
  return typeof accept === 'string' && accept.includes('application/json')
}

/** Same-origin path a post-login redirect may open, never another authority or auth endpoint. */
function safeReturnTo(value: string | null, authority: string): string {
  if (value === null || value.length === 0 || value.includes('\\')) return '/'
  try {
    const url = new URL(value, authority)
    if (url.origin !== authority || url.pathname.startsWith('//') || url.pathname.startsWith('/auth/')) return '/'
    return `${url.pathname}${url.search}${url.hash}`
  } catch (_invalidReturnTo) {
    // An unparsable return path cannot be a safe same-origin destination.
    return '/'
  }
}

/** Log the failure class only; issuer payloads and tokens never enter logs. */
function report(options: RouteOptions, stage: string, error: unknown): void {
  const code = error instanceof EnterpriseAuthError ? error.code : 'UNEXPECTED'
  options.ctx.logger.warn(`enterprise-auth: ${stage} failed (${code})`)
  if (!(error instanceof EnterpriseAuthError)) options.ctx.logger.warn(error)
}

/** Start one browser sign-in or return an already signed-in browser to its destination. */
async function handleLogin(options: RouteOptions, req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'GET') {
    text(res, 405, 'Use GET to start sign-in.\n')
    return
  }
  const url = new URL(req.url ?? '/', options.config.authority)
  const returnTo = safeReturnTo(url.searchParams.get('returnTo'), options.config.authority)
  const existing = options.sessions.fromRequest({ headers: req.headers })
  if (existing !== undefined && url.searchParams.get('force') !== '1') {
    // An explicit sign-in request must leave with a token the deployment accepts; a
    // restored cookie can outlive an issuer key rotation or an expired access token.
    const [outcome] = await Promise.all([
      refreshSession(options, existing),
      refreshDueSessions(options),
    ])
    if (outcome !== 'expired') {
      redirect(res, returnTo)
      return
    }
  }
  const pending = options.sessions.createPending({ returnTo })
  try {
    const location = await options.oidc.authorizationUrl({
      state: pending.state,
      nonce: pending.nonce,
      codeChallenge: codeChallenge(pending.verifier),
    })
    redirect(res, location, [options.sessions.pendingCookie(pending)])
  } catch (error) {
    report(options, 'login', error)
    text(res, 503, 'Sign-in is temporarily unavailable. Retry in a moment.\n')
  }
}

/** Exchange one authorization code, bind the identity, and mint the browser session. */
async function handleCallback(options: RouteOptions, req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'GET') {
    text(res, 405, 'Use GET for the authorization callback.\n')
    return
  }
  const url = new URL(req.url ?? '/', options.config.authority)
  if (url.searchParams.getAll('error').length > 0) {
    text(res, 400, 'Sign-in was not completed. Return to the application and retry.\n', [options.sessions.clearPendingCookie()])
    return
  }
  const codes = url.searchParams.getAll('code')
  const states = url.searchParams.getAll('state')
  // getAll returns dense strings; the length check below rejects every other count.
  const code = codes[0] as string
  const state = states[0] as string
  if (codes.length !== 1 || states.length !== 1) {
    text(res, 400, 'Sign-in callback is malformed.\n', [options.sessions.clearPendingCookie()])
    return
  }
  if (!stateMatches(cookieValue(req.headers, options.sessions.pendingCookieName), state)) {
    text(res, 400, 'Sign-in state is invalid or expired.\n', [options.sessions.clearPendingCookie()])
    return
  }
  const authority = requestAuthority(req.headers, options.config.secure)
  const pending = options.sessions.takePending(state, authority)
  if (pending === undefined) {
    text(res, 400, 'Sign-in state is invalid or expired.\n', [options.sessions.clearPendingCookie()])
    return
  }
  let tokens: OidcTokenSet
  try {
    tokens = await options.oidc.exchangeCode(code, pending.verifier)
  } catch (error) {
    report(options, 'callback', error)
    text(res, 502, 'Sign-in could not be completed with the identity provider.\n', [options.sessions.clearPendingCookie()])
    return
  }
  let claims: OidcClaims
  try {
    if (tokens.idToken === undefined) {
      claims = await options.oidc.userInfo(tokens.accessToken)
      options.oidc.assertBinding(claims)
    } else {
      claims = await options.oidc.verifyIdToken(tokens.idToken, { nonce: pending.nonce })
    }
  } catch (error) {
    const status = error instanceof EnterpriseAuthError
      && (error.code === 'SUBJECT_MISMATCH' || error.code === 'INSTANCE_MISMATCH')
      ? 403
      : 400
    report(options, 'callback identity', error)
    text(res, status, 'Sign-in could not be completed for this account.\n', [options.sessions.clearPendingCookie()])
    return
  }
  const session = options.sessions.createSession(claims, tokens)
  try {
    await options.storeInference(session)
  } catch (error) {
    // A missing gateway token fails model requests later; the signed-in page still opens.
    options.ctx.logger.warn('enterprise-auth: storing the inference credential failed', error)
  }
  await options.persist()
  redirect(res, pending.returnTo, [
    options.sessions.sessionCookie(session),
    options.sessions.clearPendingCookie(),
  ])
}

/** Remove the local session and, when the issuer supports it, the issuer's own session. */
async function handleLogout(options: RouteOptions, req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    text(res, 405, 'Use POST to sign out.\n')
    return
  }
  const origin = req.headers.origin
  const site = req.headers['sec-fetch-site']
  if ((typeof origin === 'string' && origin.length > 0 && origin !== options.config.authority)
    || site === 'cross-site') {
    text(res, 403, 'Cross-origin sign-out is refused.\n')
    return
  }
  const requestSession = options.sessions.fromRequest({ headers: req.headers })
  const sessions = new Map(options.sessions.snapshot().map(session => [session.id, session]))
  if (requestSession !== undefined) sessions.set(requestSession.id, requestSession)
  let location = options.config.postLogoutRedirectUri
  await Promise.all([...sessions.values()].map(async (session) => {
    if (session.refreshToken === undefined) return
    try {
      await options.oidc.revoke(session.refreshToken)
    } catch (error) {
      // Local sign-out must not depend on the issuer's revocation endpoint.
      report(options, 'logout revocation', error)
    }
  }))
  for (const session of sessions.values()) options.sessions.remove(session.id)
  try {
    await options.clearInference()
  } catch (error) {
    options.ctx.logger.warn('enterprise-auth: clearing the inference credential failed', error)
  }
  await options.persist()
  const ended = requestSession?.idToken !== undefined
    ? requestSession
    : [...sessions.values()].find(session => session.idToken !== undefined)
  if (ended?.idToken !== undefined) {
    try {
      const endSession = await options.oidc.endSessionUrl({
        idTokenHint: ended.idToken,
        postLogoutRedirectUri: new URL(options.config.postLogoutRedirectUri, options.config.authority).href,
      })
      if (endSession !== undefined) location = endSession
    } catch (error) {
      // Leaving this Host still succeeds; an unreachable issuer keeps its own session.
      report(options, 'logout', error)
    }
  }
  const cookies = [options.sessions.clearSessionCookie(), options.sessions.clearPendingCookie()]
  if (acceptsJson(req)) {
    // A fetch that handles redirects manually cannot read the Location header, so the
    // destination travels in the body and the caller navigates to it itself.
    json(res, 200, { location }, cookies)
    return
  }
  redirect(res, location, cookies)
}

/** Report the current user without returning any token. */
function handleMe(options: RouteOptions, req: IncomingMessage, res: ServerResponse): void {
  if (req.method !== 'GET') {
    text(res, 405, 'Use GET for the current-user route.\n')
    return
  }
  const session = options.sessions.fromRequest({ headers: req.headers })
  if (session === undefined) {
    json(res, 401, { error: 'unauthenticated' })
    return
  }
  json(res, 200, {
    sub: session.subject,
    email: session.email,
    name: session.name,
    expiresAt: session.expiresAt,
  })
}

/** Refresh one session, sharing the attempt across concurrent requests. */
async function refreshSession(options: RouteOptions, session: EnterpriseSession): Promise<SessionRefreshOutcome> {
  if (session.refreshing !== undefined) return session.refreshing
  const pending = (async (): Promise<SessionRefreshOutcome> => {
    /* v8 ignore next 4 -- fromRequest removes an expired session before this listener runs. */
    if (session.expiresAt <= options.sessions.nowMs()) {
      options.sessions.remove(session.id)
      return 'expired'
    }
    /* v8 ignore next 3 -- a session without a refresh token expires with its access token. */
    if (session.refreshToken === undefined) {
      options.sessions.remove(session.id)
      return 'expired'
    }
    try {
      const tokens = await options.oidc.refresh(session.refreshToken)
      options.sessions.applyTokens(session, tokens)
      if (tokens.idToken !== undefined) {
        try {
          const claims = await options.oidc.verifyIdToken(tokens.idToken, {})
          if (claims.sub !== session.subject) {
            options.sessions.remove(session.id)
            return 'expired'
          }
        } catch (error) {
          const terminal = error instanceof EnterpriseAuthError
            && (error.code === 'ID_TOKEN_INVALID'
              || error.code === 'SUBJECT_MISMATCH'
              || error.code === 'INSTANCE_MISMATCH')
          if (terminal) {
            report(options, 'refresh identity', error)
            options.sessions.remove(session.id)
            return 'expired'
          }
          options.ctx.logger.warn('enterprise-auth: refreshed ID token is not verifiable yet', error)
        }
      }
      try {
        await options.storeInference(session)
      } catch (error) {
        options.ctx.logger.warn('enterprise-auth: storing the refreshed inference credential failed', error)
      }
      return 'refreshed'
    } catch (error) {
      if (error instanceof EnterpriseAuthError && error.code === 'TOKEN_EXCHANGE_FAILED') {
        report(options, 'refresh', error)
        options.sessions.remove(session.id)
        return 'expired'
      }
      report(options, 'refresh', error)
      // A transient issuer failure retries later instead of signing the user out.
      session.refreshAt = options.sessions.nowMs() + 30_000
      return 'failed'
    }
  })().then(async (outcome) => {
    await options.persist()
    return outcome
  }).finally(() => { session.refreshing = undefined })
  session.refreshing = pending
  return pending
}

/** Refresh every live session whose access token is due for renewal. */
async function refreshDueSessions(options: RouteOptions): Promise<void> {
  const now = options.sessions.nowMs()
  const due = options.sessions.snapshot().filter(session => session.refreshAt <= now)
  await Promise.all(due.map(session => refreshSession(options, session)))
}

/** Whether one request targets an auth endpoint that must not trigger a refresh. */
function isAuthEndpoint(options: RouteOptions, rawUrl: string | undefined): boolean {
  const path = new URL(rawUrl ?? '/', options.config.authority).pathname
  return path === LOGIN_PATH || path === LOGOUT_PATH || path === ME_PATH || path === options.config.redirectPath
}

/** Refresh expiring tokens before any ordinary request is dispatched. */
async function refreshListener(
  options: RouteOptions,
  req: IncomingMessage,
  _res: ServerResponse,
  next: () => Promise<void>,
): Promise<void> {
  if (req.method === 'OPTIONS' || isAuthEndpoint(options, req.url)) {
    await next()
    return
  }
  await refreshDueSessions(options)
  await next()
}

/** Send a browser without a session to the issuer instead of a bare 401 at the page root. */
async function redirectListener(
  options: RouteOptions,
  req: IncomingMessage,
  res: ServerResponse,
  next: () => Promise<void>,
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    await next()
    return
  }
  const url = new URL(req.url ?? '/', options.config.authority)
  if (url.pathname !== '/' && url.pathname !== '/index.html') {
    await next()
    return
  }
  if (options.sessions.fromRequest({ headers: req.headers }) !== undefined) {
    await next()
    return
  }
  const returnTo = `${url.pathname}${url.search}`
  redirect(res, `${LOGIN_PATH}?returnTo=${encodeURIComponent(returnTo)}`)
}

/**
 * Register the four auth routes and the two request listeners on the Host web server.
 * @param options - configuration, issuer client, sessions, and inference hooks.
 */
export function registerRoutes(options: RouteOptions): void {
  const { ctx, config } = options
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: LOGIN_PATH,
    auth: 'anonymous',
    handler: async (req, res) => { await handleLogin(options, req, res) },
  }), 'enterprise-auth: login route')
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: config.redirectPath,
    auth: 'anonymous',
    handler: async (req, res) => { await handleCallback(options, req, res) },
  }), 'enterprise-auth: callback route')
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: LOGOUT_PATH,
    auth: 'anonymous',
    handler: async (req, res) => { await handleLogout(options, req, res) },
  }), 'enterprise-auth: logout route')
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: ME_PATH,
    auth: 'anonymous',
    handler: (req, res) => { handleMe(options, req, res) },
  }), 'enterprise-auth: current-user route')
  ctx.on('webserver/request', (req, res, next) => refreshListener(options, req, res, next))
  ctx.on('webserver/request', (req, res, next) => redirectListener(options, req, res, next))
}
