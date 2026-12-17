/**
 * Host-owned browser sessions and cookies for the private-deployment sign-in.
 * Sessions live in Host memory: a Host restart asks the user to sign in again,
 * which keeps refresh tokens out of the Harness home.
 * @module @deepseek-ai/dsh-enterprise-auth/src/session
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import type { ConnectionTrustRequest } from '@deepseek-ai/dsh-client-connection'
import type {
  EnterpriseSession, OidcClaims, OidcTokenSet, PendingSignIn, PersistedEnterpriseSession,
} from './types.ts'

/** Upper bound on remembered browser sessions for one Host. */
const MAX_SESSIONS = 32
/** Upper bound on concurrent unfinished sign-ins. */
const MAX_PENDING_SIGN_INS = 16
/** Random bytes behind one cookie or PKCE value. */
const TOKEN_BYTES = 32

/** Session-store construction options. */
export interface SessionStoreOptions {
  /** Session cookie name. */
  readonly cookieName: string
  /** Whether the listening deployment serves HTTPS and sets `Secure`. */
  readonly secure: boolean
  /** Authority every session and pending sign-in is bound to. */
  readonly authority: string
  /** Absolute browser-session lifetime in milliseconds. */
  readonly maxAgeMs: number
  /** Pending authorization lifetime in milliseconds. */
  readonly stateMaxAgeMs: number
  /** Clock used for expiry decisions; tests may replace it. */
  readonly now?: () => number
  /** Receives a Peer disposal failure that no session can report anymore. */
  readonly onPeerDisposeError?: (error: unknown) => void
  /** Called after a session is created, refreshed, or removed so the owner can persist the live set. */
  readonly onChange?: () => void
}

/**
 * Read one cookie value from Fetch or `node:http` request headers.
 * @param headers - request headers carrying the Cookie field.
 * @param name - cookie name to read.
 * @returns the cookie value, or undefined when absent.
 */
export function cookieValue(
  headers: ConnectionTrustRequest['headers'],
  name: string,
): string | undefined {
  const raw = headers instanceof Headers ? headers.get('cookie') ?? undefined : headers.cookie
  const header = typeof raw === 'string' ? raw : undefined
  if (header === undefined) return undefined
  for (const segment of header.split(';')) {
    const at = segment.indexOf('=')
    if (at === -1) continue
    if (segment.slice(0, at).trim() === name) return segment.slice(at + 1).trim()
  }
  return undefined
}

/**
 * Origin one set of request headers reaches, using the listener's protocol.
 * @param headers - request headers carrying the Host field.
 * @param secure - whether the listener serves HTTPS.
 * @returns the normalized origin, or undefined when the Host is absent or malformed.
 */
export function requestAuthority(
  headers: ConnectionTrustRequest['headers'],
  secure: boolean,
): string | undefined {
  const raw = headers instanceof Headers ? headers.get('host') ?? undefined : headers.host
  const host = typeof raw === 'string' ? raw : undefined
  if (host === undefined || host.length === 0) return undefined
  try {
    return new URL(`${secure ? 'https' : 'http'}://${host}`).origin
  } catch (_invalidHost) {
    return undefined
  }
}

/**
 * Compare a callback state with the value this Host issued.
 * @param actual - state the callback presented, when present.
 * @param expected - state this Host issued.
 * @returns whether both values are present and equal.
 */
export function stateMatches(actual: string | undefined, expected: string): boolean {
  if (actual === undefined) return false
  const left = Buffer.from(actual, 'utf8')
  const right = Buffer.from(expected, 'utf8')
  return left.byteLength === right.byteLength && timingSafeEqual(left, right)
}

/**
 * PKCE S256 challenge for one verifier.
 * @param verifier - PKCE verifier kept by the Host.
 * @returns the base64url-encoded SHA-256 challenge.
 */
export function codeChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url')
}

/** Randomized cookie-safe value. */
function randomToken(): string {
  return randomBytes(TOKEN_BYTES).toString('base64url')
}

/** Serialize one cookie with the fixed security attributes. */
function serializeCookie(name: string, value: string, maxAgeSeconds: number, secure: boolean): string {
  const expires = new Date(maxAgeSeconds <= 0 ? 0 : Date.now() + maxAgeSeconds * 1000).toUTCString()
  return `${name}=${value}; Max-Age=${String(maxAgeSeconds)}; Path=/; Expires=${expires}; HttpOnly; SameSite=Lax`
    + (secure ? '; Secure' : '')
}

/** In-memory browser sessions and pending authorization requests. */
export class SessionStore {
  private readonly sessions = new Map<string, EnterpriseSession>()
  private readonly pending = new Map<string, PendingSignIn>()
  private readonly now: () => number

  /**
   * @param options - cookie, authority, lifetime, and clock choices.
   */
  constructor(private readonly options: SessionStoreOptions) {
    this.now = options.now ?? (() => Date.now())
  }

  /** Session cookie name. */
  get cookieName(): string {
    return this.options.cookieName
  }

  /** Pending-sign-in cookie name; it shares the `__Host-` prefix when the session cookie uses one. */
  get pendingCookieName(): string {
    return `${this.options.cookieName}.state`
  }

  /**
   * Current time according to the store's clock.
   * @returns current time in milliseconds.
   */
  nowMs(): number {
    return this.now()
  }

  /**
   * Remember one started sign-in.
   * @param input - same-origin return path for the callback.
   * @returns the pending sign-in whose state the caller sends to the issuer.
   */
  createPending(input: { readonly returnTo: string }): PendingSignIn {
    const pending: PendingSignIn = {
      state: randomToken(),
      nonce: randomToken(),
      verifier: randomToken(),
      returnTo: input.returnTo,
      authority: this.options.authority,
      expiresAt: this.now() + this.options.stateMaxAgeMs,
    }
    this.prune()
    if (this.pending.size >= MAX_PENDING_SIGN_INS) {
      const oldest = [...this.pending.values()].sort((left, right) => left.expiresAt - right.expiresAt)[0]
      /* v8 ignore next 2 -- the pending map is non-empty at this bound. */
      if (oldest !== undefined) this.pending.delete(oldest.state)
    }
    this.pending.set(pending.state, pending)
    return pending
  }

  /**
   * Consume the pending sign-in a callback names.
   * @param state - state echoed by the authorization server.
   * @param authority - authority the callback arrived on.
   * @returns the pending sign-in, or undefined when it was not issued here, expired, or belongs to another authority.
   */
  takePending(state: string, authority: string | undefined): PendingSignIn | undefined {
    const pending = this.pending.get(state)
    if (pending === undefined) return undefined
    this.pending.delete(state)
    if (pending.expiresAt <= this.now() || pending.authority !== authority) return undefined
    return pending
  }

  /**
   * Create one authenticated session after a successful token exchange.
   * @param claims - verified user claims.
   * @param tokens - token set returned by the issuer.
   * @returns the stored session.
   */
  createSession(claims: OidcClaims, tokens: OidcTokenSet): EnterpriseSession {
    const now = this.now()
    const accessTokenExpiresAt = now + (tokens.expiresIn ?? 600) * 1000
    const refreshAt = tokens.refreshToken === undefined
      ? accessTokenExpiresAt
      : Math.max(now + 30_000, accessTokenExpiresAt - 60_000)
    const session: EnterpriseSession = {
      id: randomToken(),
      subject: claims.sub,
      email: claims.email,
      name: claims.name,
      authority: this.options.authority,
      issuedAt: now,
      expiresAt: tokens.refreshToken === undefined
        ? Math.min(now + this.options.maxAgeMs, accessTokenExpiresAt)
        : now + this.options.maxAgeMs,
      accessToken: tokens.accessToken,
      accessTokenExpiresAt,
      refreshToken: tokens.refreshToken,
      idToken: tokens.idToken,
      refreshAt,
      peer: undefined,
      refreshing: undefined,
    }
    this.prune()
    if (this.sessions.size >= MAX_SESSIONS) {
      const oldest = [...this.sessions.values()].sort((left, right) => left.issuedAt - right.issuedAt)[0]
      /* v8 ignore next 2 -- the session map is non-empty at this bound. */
      if (oldest !== undefined) this.remove(oldest.id)
    }
    this.sessions.set(session.id, session)
    this.options.onChange?.()
    return session
  }

  /**
   * Restore persisted sessions owned by this authority that are still live.
   * @param stored - sessions read from the durable credential record.
   * @returns how many sessions were restored.
   */
  restore(stored: readonly PersistedEnterpriseSession[]): number {
    const now = this.now()
    let restored = 0
    for (const item of stored) {
      if (item.authority !== this.options.authority) continue
      if (item.issuedAt > now || item.expiresAt <= now) continue
      if (item.expiresAt - item.issuedAt > this.options.maxAgeMs) continue
      if (item.refreshToken === undefined && item.accessTokenExpiresAt <= now) continue
      this.sessions.set(item.id, {
        id: item.id,
        subject: item.subject,
        email: item.email,
        name: item.name,
        authority: item.authority,
        issuedAt: item.issuedAt,
        expiresAt: item.expiresAt,
        accessToken: item.accessToken,
        accessTokenExpiresAt: item.accessTokenExpiresAt,
        refreshToken: item.refreshToken,
        idToken: item.idToken,
        refreshAt: item.refreshAt,
        peer: undefined,
        refreshing: undefined,
      })
      restored += 1
    }
    return restored
  }

  /**
   * Live sessions currently held by this Host.
   * @returns sessions whose absolute expiry is still in the future.
   */
  snapshot(): readonly EnterpriseSession[] {
    const now = this.now()
    return [...this.sessions.values()].filter(session => session.expiresAt > now)
  }

  /**
   * Most recently issued live session.
   * @returns the newest session, or undefined when no browser is signed in.
   */
  latest(): EnterpriseSession | undefined {
    this.prune()
    let newest: EnterpriseSession | undefined
    for (const session of this.sessions.values()) {
      if (newest === undefined || session.issuedAt > newest.issuedAt) newest = session
    }
    return newest
  }

  /**
   * Read the live session one request's cookie names.
   * @param request - request headers carrying Host and Cookie.
   * @returns the session, or undefined when absent, expired, or bound to another authority.
   */
  fromRequest(request: ConnectionTrustRequest): EnterpriseSession | undefined {
    const id = cookieValue(request.headers, this.options.cookieName)
    if (id === undefined) return undefined
    const session = this.sessions.get(id)
    if (session === undefined) return undefined
    if (session.expiresAt <= this.now()) {
      this.remove(session.id)
      return undefined
    }
    if (session.authority !== requestAuthority(request.headers, this.options.secure)) return undefined
    return session
  }

  /**
   * Update one session from a refreshed token set.
   * @param session - session whose tokens are replaced.
   * @param tokens - token set returned by the issuer.
   */
  applyTokens(session: EnterpriseSession, tokens: OidcTokenSet): void {
    const now = this.now()
    session.accessToken = tokens.accessToken
    session.accessTokenExpiresAt = now + (tokens.expiresIn ?? 600) * 1000
    session.refreshToken = tokens.refreshToken ?? session.refreshToken
    session.idToken = tokens.idToken ?? session.idToken
    session.refreshAt = session.refreshToken === undefined
      ? session.accessTokenExpiresAt
      : Math.max(now + 30_000, session.accessTokenExpiresAt - 60_000)
    this.options.onChange?.()
  }

  /**
   * Remove one session and dispose the Peer it created.
   * @param id - session id.
   * @returns the removed session, or undefined when it was already gone.
   */
  remove(id: string): EnterpriseSession | undefined {
    const session = this.sessions.get(id)
    if (session === undefined) return undefined
    this.sessions.delete(id)
    this.options.onChange?.()
    const peer = session.peer
    if (peer !== undefined) {
      void peer.dispose().catch((error: unknown) => { this.options.onPeerDisposeError?.(error) })
    }
    return session
  }

  /** Remove expired sessions and pending sign-ins. */
  prune(): void {
    const now = this.now()
    for (const [id, session] of this.sessions) {
      if (session.expiresAt <= now) this.remove(id)
    }
    for (const [state, pending] of this.pending) {
      if (pending.expiresAt <= now) this.pending.delete(state)
    }
  }

  /**
   * Session cookie for one live session.
   * @param session - session the cookie authenticates.
   * @returns the serialized Set-Cookie value.
   */
  sessionCookie(session: EnterpriseSession): string {
    const remaining = Math.max(0, Math.floor((session.expiresAt - this.now()) / 1000))
    return serializeCookie(this.options.cookieName, session.id, remaining, this.options.secure)
  }

  /**
   * Cookie that expires the browser's session immediately.
   * @returns the serialized Set-Cookie value.
   */
  clearSessionCookie(): string {
    return serializeCookie(this.options.cookieName, '', 0, this.options.secure)
  }

  /**
   * Cookie carrying one pending authorization state.
   * @param pending - pending sign-in the cookie binds to this browser.
   * @returns the serialized Set-Cookie value.
   */
  pendingCookie(pending: PendingSignIn): string {
    return serializeCookie(
      this.pendingCookieName,
      pending.state,
      Math.floor(this.options.stateMaxAgeMs / 1000),
      this.options.secure,
    )
  }

  /**
   * Cookie that expires the browser's pending authorization state immediately.
   * @returns the serialized Set-Cookie value.
   */
  clearPendingCookie(): string {
    return serializeCookie(this.pendingCookieName, '', 0, this.options.secure)
  }
}
