/** Host-owned sessions, cookies, and pending sign-ins. */
import { Context } from '@deepseek-ai/cordis'
import { Peer } from '@deepseek-ai/dsh-client-connection'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SessionStore, cookieValue, requestAuthority, stateMatches } from '../src/session.ts'
import type { OidcClaims, OidcTokenSet } from '../src/types.ts'

const roots: Context[] = []
afterEach(async () => { for (const ctx of roots.splice(0)) await ctx.fiber.dispose() })

/** One store with a controllable clock. */
function store(): { sessions: SessionStore; advance: (ms: number) => void } {
  const clock = { now: 1_000_000 }
  const sessions = new SessionStore({
    cookieName: 'dsh_session',
    secure: false,
    authority: 'http://dsh.local',
    maxAgeMs: 60_000,
    stateMaxAgeMs: 10_000,
    now: () => clock.now,
  })
  return { sessions, advance: (ms) => { clock.now += ms } }
}

/** Claims of the signed-in test user. */
const claims: OidcClaims = {
  sub: 'user-1',
  iss: 'http://issuer.local',
  aud: 'dsh-web',
  exp: 2_000_000,
  iat: 1_000_000,
  nonce: 'nonce-1',
  email: 'alice@example.com',
  name: 'Alice',
  dsh_instance: 'dsh:alice',
}

/** One token set with a rotating refresh token. */
function tokens(accessToken = 'access-1', refreshToken: string | undefined = 'refresh-1'): OidcTokenSet {
  return { accessToken, refreshToken, idToken: undefined, tokenType: 'Bearer', expiresIn: 60, scope: undefined }
}

describe('SessionStore', () => {
  it('consumes a pending sign-in once and expires it', () => {
    const { sessions, advance } = store()
    const pending = sessions.createPending({ returnTo: '/workspace' })
    expect(pending.state).toMatch(/^[A-Za-z0-9_-]{43}$/u)
    expect(sessions.takePending(pending.state, 'http://dsh.local')).toEqual(pending)
    expect(sessions.takePending(pending.state, 'http://dsh.local')).toBeUndefined()
    const expired = sessions.createPending({ returnTo: '/' })
    advance(10_001)
    expect(sessions.takePending(expired.state, 'http://dsh.local')).toBeUndefined()
    const other = sessions.createPending({ returnTo: '/' })
    expect(sessions.takePending(other.state, 'http://other.local')).toBeUndefined()
  })

  it('creates a session cookie that authenticates only its own authority', () => {
    const { sessions } = store()
    const session = sessions.createSession(claims, tokens())
    const cookie = sessions.sessionCookie(session).split(';', 1)[0]
    expect(cookie).toBeDefined()
    expect(sessions.fromRequest({ headers: { host: 'dsh.local', cookie } })).toBe(session)
    expect(sessions.fromRequest({ headers: { host: 'other.local', cookie } })).toBeUndefined()
    expect(sessions.fromRequest({ headers: { host: 'dsh.local' } })).toBeUndefined()
  })

  it('expires a session and disposes its Peer', async () => {
    const { sessions, advance } = store()
    const ctx = new Context()
    roots.push(ctx)
    const session = sessions.createSession(claims, tokens())
    const peer = new Peer(ctx, { principal: { kind: 'owner' } })
    session.peer = peer
    advance(60_001)
    const cookie = sessions.sessionCookie(session).split(';', 1)[0]
    expect(sessions.fromRequest({ headers: { host: 'dsh.local', cookie } })).toBeUndefined()
    await vi.waitFor(() => { expect(peer.signal.aborted).toBe(true) })
  })

  it('removes a session and disposes its Peer', async () => {
    const { sessions } = store()
    const ctx = new Context()
    roots.push(ctx)
    const session = sessions.createSession(claims, tokens())
    const peer = new Peer(ctx, { principal: { kind: 'owner' } })
    session.peer = peer
    expect(sessions.remove(session.id)).toBe(session)
    expect(sessions.remove(session.id)).toBeUndefined()
    await vi.waitFor(() => { expect(peer.signal.aborted).toBe(true) })
  })

  it('applies refreshed tokens and keeps a missing refresh token', () => {
    const { sessions, advance } = store()
    const session = sessions.createSession(claims, { ...tokens(), idToken: 'id-1' })
    advance(30_000)
    sessions.applyTokens(session, { ...tokens('access-2'), refreshToken: undefined })
    expect(session.accessToken).toBe('access-2')
    expect(session.refreshToken).toBe('refresh-1')
    expect(session.idToken).toBe('id-1')
    expect(session.refreshAt).toBeGreaterThan(sessions.nowMs())
    sessions.applyTokens(session, { ...tokens('access-3'), idToken: 'id-2' })
    expect(session.idToken).toBe('id-2')
  })

  it('serializes cookie clearing and pending cookies', () => {
    const { sessions } = store()
    expect(sessions.clearSessionCookie()).toContain('Max-Age=0')
    expect(sessions.clearPendingCookie()).toContain('dsh_session.state=')
    const pending = sessions.createPending({ returnTo: '/' })
    expect(sessions.pendingCookie(pending)).toContain(`dsh_session.state=${pending.state}`)
  })

  it('reads Fetch and malformed cookie headers', () => {
    expect(cookieValue(new Headers({ cookie: 'a=1; dsh_session=session-1' }), 'dsh_session')).toBe('session-1')
    expect(cookieValue({ cookie: 'malformed; dsh_session=session-2' }, 'dsh_session')).toBe('session-2')
    expect(cookieValue({ cookie: 'malformed; dsh_session=' }, 'dsh_session')).toBe('')
    expect(cookieValue({ cookie: 'dsh_session=session-3' }, 'other')).toBeUndefined()
    expect(cookieValue({}, 'dsh_session')).toBeUndefined()
    expect(cookieValue({ cookie: ['a=1'] }, 'dsh_session')).toBeUndefined()
  })

  it('derives request authorities from Fetch and node headers', () => {
    expect(requestAuthority(new Headers({ host: 'dsh.local:3080' }), false)).toBe('http://dsh.local:3080')
    expect(requestAuthority({ host: 'dsh.local' }, true)).toBe('https://dsh.local')
    expect(requestAuthority({}, false)).toBeUndefined()
    expect(requestAuthority({ host: '' }, false)).toBeUndefined()
    expect(requestAuthority({ host: '[invalid' }, false)).toBeUndefined()
    expect(requestAuthority({ host: ['dsh.local'] }, false)).toBeUndefined()
  })

  it('compares states without accepting absent or different values', () => {
    expect(stateMatches(undefined, 'state')).toBe(false)
    expect(stateMatches('state', 'other')).toBe(false)
    expect(stateMatches('state', 'state')).toBe(true)
  })

  it('restores only live sessions for its own authority', () => {
    const target = store()
    const base = {
      id: 'session-1',
      subject: 'user-1',
      authority: 'http://dsh.local',
      issuedAt: 999_000,
      expiresAt: 1_050_000,
      accessToken: 'access-1',
      accessTokenExpiresAt: 1_050_000,
      refreshToken: 'refresh-1',
      refreshAt: 1_049_000,
    }
    expect(target.sessions.restore([
      base,
      { ...base, id: 'foreign', authority: 'http://other.local' },
      { ...base, id: 'expired', expiresAt: 999_999 },
      { ...base, id: 'overlong', expiresAt: 1_061_000 },
    ])).toBe(1)
    expect(target.sessions.snapshot().map(session => session.id)).toEqual(['session-1'])
  })

  it('notifies session changes for persistence', () => {
    let changes = 0
    const sessions = new SessionStore({
      cookieName: 'dsh_session',
      secure: false,
      authority: 'http://dsh.local',
      maxAgeMs: 60_000,
      stateMaxAgeMs: 10_000,
      now: () => 1_000_000,
      onChange: () => { changes += 1 },
    })
    const session = sessions.createSession(claims, tokens())
    sessions.applyTokens(session, tokens('access-2'))
    sessions.remove(session.id)
    expect(changes).toBe(3)
  })

  it('evicts the oldest pending sign-in at the concurrency bound', () => {
    const { sessions } = store()
    const first = sessions.createPending({ returnTo: '/' })
    for (let index = 0; index < 16; index += 1) sessions.createPending({ returnTo: '/' })
    expect(sessions.takePending(first.state, 'http://dsh.local')).toBeUndefined()
  })

  it('evicts the oldest session at the session bound', () => {
    const { sessions, advance } = store()
    const first = sessions.createSession(claims, tokens())
    for (let index = 0; index < 32; index += 1) {
      advance(1)
      sessions.createSession(claims, tokens())
    }
    expect(sessions.remove(first.id)).toBeUndefined()
  })

  it('prunes expired pending requests', () => {
    const { sessions, advance } = store()
    const pending = sessions.createPending({ returnTo: '/' })
    advance(10_001)
    sessions.prune()
    expect(sessions.takePending(pending.state, 'http://dsh.local')).toBeUndefined()
  })

  it('reports a Peer disposal failure without failing removal', async () => {
    const failures: unknown[] = []
    const ctx = new Context()
    roots.push(ctx)
    const sessions = new SessionStore({
      cookieName: 'dsh_session',
      secure: false,
      authority: 'http://dsh.local',
      maxAgeMs: 60_000,
      stateMaxAgeMs: 10_000,
      onPeerDisposeError: (error) => { failures.push(error) },
    })
    const session = sessions.createSession(claims, tokens())
    const peer = new Peer(ctx, { principal: { kind: 'owner' } })
    vi.spyOn(peer, 'dispose').mockRejectedValue(new Error('peer teardown failed'))
    session.peer = peer
    expect(sessions.remove(session.id)).toBe(session)
    await vi.waitFor(() => { expect(failures).toHaveLength(1) })
  })

  it('uses Secure attributes on an HTTPS store and handles token sets without lifetimes', () => {
    const sessions = new SessionStore({
      cookieName: '__Host-dsh_session',
      secure: true,
      authority: 'https://dsh.local',
      maxAgeMs: 60_000,
      stateMaxAgeMs: 10_000,
    })
    const session = sessions.createSession(claims, {
      accessToken: 'access',
      refreshToken: undefined,
      idToken: undefined,
      tokenType: 'Bearer',
      expiresIn: undefined,
      scope: undefined,
    })
    expect(sessions.sessionCookie(session)).toContain('; Secure')
    expect(sessions.pendingCookie(sessions.createPending({ returnTo: '/' }))).toContain('; Secure')
    expect(session.refreshAt).toBe(session.accessTokenExpiresAt)
    sessions.applyTokens(session, {
      accessToken: 'access-2',
      refreshToken: undefined,
      idToken: undefined,
      tokenType: 'Bearer',
      expiresIn: undefined,
      scope: undefined,
    })
    expect(session.refreshAt).toBe(session.accessTokenExpiresAt)
  })

  it('ignores an unknown session cookie', () => {
    const { sessions } = store()
    expect(sessions.fromRequest({
      headers: { host: 'dsh.local', cookie: 'dsh_session=unknown' },
    })).toBeUndefined()
  })

  it('exposes its cookie names and prunes an expired session', () => {
    const { sessions, advance } = store()
    expect(sessions.cookieName).toBe('dsh_session')
    expect(sessions.pendingCookieName).toBe('dsh_session.state')
    expect(cookieValue(new Headers(), 'dsh_session')).toBeUndefined()
    expect(requestAuthority(new Headers(), false)).toBeUndefined()
    const session = sessions.createSession(claims, tokens())
    advance(60_001)
    sessions.prune()
    expect(sessions.remove(session.id)).toBeUndefined()
  })
})
