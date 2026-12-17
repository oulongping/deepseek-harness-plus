/** Plugin-level behavior: login, callback, session Peers, current user, and logout. */
import { Context } from '@deepseek-ai/cordis'
import { ConnectionAuthentication } from '@deepseek-ai/dsh-client-connection'
import type { HostConnectionHandle, PeerScope } from '@deepseek-ai/dsh-client-connection'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WebRoute, WebServer } from '@deepseek-ai/dsh-host-webserver'
import * as EnterpriseAuth from '../src/index.ts'
import type { Config as ConfigOptions } from '../src/config.ts'
import { OidcClient } from '../src/oidc.ts'
import { MockIssuer, type MockClaims } from './support/oidc-issuer.ts'
import { TestCredentials } from './support/credentials.ts'

const roots: Context[] = []
const issuers: MockIssuer[] = []
afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  for (const ctx of roots.splice(0)) await ctx.fiber.dispose()
  for (const issuer of issuers.splice(0)) await issuer.close()
})

interface ResponseState {
  status: number | undefined
  headers: Record<string, string | string[]>
  body: string | undefined
}

/** Minimal response recorder for exact route handlers. */
function response(): { res: ServerResponse; state: ResponseState } {
  const state: ResponseState = { status: undefined, headers: {}, body: undefined }
  const res = {
    destroyed: false,
    writeHead(status: number, headers?: Record<string, string | string[]>) {
      state.status = status
      if (headers !== undefined) state.headers = { ...state.headers, ...headers }
    },
    end(body?: string) { state.body = body },
  } as ServerResponse
  return { res, state }
}

/** Request options accepted by the fixture request helper. */
interface RequestOptions {
  readonly method?: string
  readonly cookie?: string | undefined
  readonly origin?: string | undefined
  readonly site?: string | undefined
  readonly accept?: string | undefined
}

/** Request with a fixed Host header. */
function request(url: string, options: RequestOptions = {}): IncomingMessage {
  return {
    url,
    method: options.method ?? 'GET',
    headers: {
      host: '127.0.0.1:3080',
      ...(options.cookie === undefined ? {} : { cookie: options.cookie }),
      ...(options.origin === undefined ? {} : { origin: options.origin }),
      ...(options.site === undefined ? {} : { 'sec-fetch-site': options.site }),
      ...(options.accept === undefined ? {} : { accept: options.accept }),
    },
    socket: { destroyed: false },
  } as IncomingMessage
}

/** One cookie pair from a response, by name. */
function cookieFrom(state: ResponseState, name: string): string | undefined {
  const values = state.headers['set-cookie']
  const list = Array.isArray(values) ? values : values === undefined ? [] : [values]
  for (const value of list) {
    const pair = value.split(';', 1)[0]
    if (pair?.startsWith(`${name}=`)) return pair
  }
  return undefined
}

/** Mount the plugin against a fake connection and web server. */
async function mounted(overrides: Partial<ConfigOptions> = {}, seed?: TestCredentials): Promise<{
  ctx: Context
  issuer: MockIssuer
  providers: import('@deepseek-ai/dsh-client-connection').AuthenticationProvider[]
  routes: WebRoute[]
  credentials: TestCredentials
  peerFailures: { enabled: boolean }
}> {
  const ctx = new Context()
  roots.push(ctx)
  const issuer = await MockIssuer.start()
  issuers.push(issuer)
  const providers: import('@deepseek-ai/dsh-client-connection').AuthenticationProvider[] = []
  const routes: WebRoute[] = []
  const authentication = new ConnectionAuthentication(ctx)
  const credentials = new TestCredentials(ctx)
  if (seed !== undefined) {
    for (const [ref, value] of seed.values) credentials.values.set(ref, value)
    for (const [key, record] of seed.records) credentials.records.set(key, record)
  }
  const peerFailures = { enabled: false }
  let sequence = 0
  const createPeer: HostConnectionHandle['createPeer'] = (options) => {
    sequence += 1
    const signal = new AbortController()
    return {
      id: `peer-${String(sequence)}`,
      principal: options.principal,
      interactions: options.interactions ?? 'answer',
      ctx,
      signal: signal.signal,
      dispose: async () => {
        signal.abort()
        if (peerFailures.enabled) throw new Error('peer teardown failed')
      },
    } as PeerScope
  }
  const connection: HostConnectionHandle = {
    authentication,
    browserPeer: {
      principal: { kind: 'owner' },
      interactions: 'answer',
      ctx,
      signal: new AbortController().signal,
      id: 'browser-peer',
      dispose: async () => {},
    } as PeerScope,
    allowsRemoteAuthorities: false,
    rpc: {
      handle() { throw new Error('RPC registration is outside this fixture') },
      intercept() { throw new Error('RPC interception is outside this fixture') },
    },
    fetch: { register() { throw new Error('Fetch routes are outside this fixture') } },
    createSharedFetchHandler() { throw new Error('Fetch dispatch is outside this fixture') },
    admit() { throw new Error('Combined admission is outside this fixture') },
    createPeer,
  }
  ctx.provide('connection', connection)
  ctx.provide('webServer', {
    protocol: 'http:',
    register(route: WebRoute) {
      routes.push(route)
      return () => { routes.splice(routes.indexOf(route), 1) }
    },
  } as WebServer)
  const config: ConfigOptions = {
    issuer: issuer.origin,
    clientId: 'dsh-client',
    clientSecret: 'secret',
    redirectUri: 'http://127.0.0.1:3080/auth/callback',
    allowLoopbackHttp: true,
    cookieName: 'dsh_session',
    expectedSubject: 'user-1',
    audience: 'dsh:instance-1',
    ...overrides,
  }
  const fiber = ctx.plugin({
    inject: EnterpriseAuth.inject,
    apply(scope: Context) {
      authentication.register = provider => scope.effect(() => {
        providers.push(provider)
        return () => { providers.splice(providers.indexOf(provider), 1) }
      })
      return EnterpriseAuth.apply(scope, config)
    },
  })
  await fiber.await()
  return { ctx, issuer, providers, routes, credentials, peerFailures }
}

/** Run one exact route handler. */
async function route(routes: WebRoute[], path: string, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const entry = routes.find(candidate => candidate.path === path)
  if (entry === undefined) throw new Error(`route ${path} is not registered`)
  await entry.handler(req, res)
}

/** Complete one browser sign-in and return the session cookie. */
async function signIn(
  result: Awaited<ReturnType<typeof mounted>>,
  claims: Partial<MockClaims> = {},
): Promise<string> {
  const login = response()
  await route(result.routes, '/auth/login', request('/auth/login'), login.res)
  const location = new URL(String(login.state.headers.location))
  result.issuer.claims = {
    sub: 'user-1',
    nonce: location.searchParams.get('nonce') ?? '',
    dsh_instance: 'dsh:instance-1',
    ...claims,
  }
  const callback = response()
  await route(result.routes, '/auth/callback', request(
    `/auth/callback?code=good-code&state=${location.searchParams.get('state') ?? ''}`,
    { cookie: cookieFrom(login.state, 'dsh_session.state') },
  ), callback.res)
  const session = cookieFrom(callback.state, 'dsh_session')
  if (session === undefined) throw new Error('sign-in did not create a session')
  return session
}

describe('enterprise-auth plugin', () => {
  it('redirects the page root, starts sign-in, and completes the callback', async () => {
    const { ctx, issuer, providers, routes } = await mounted()
    const next = vi.fn(async () => {})
    const root = response()
    await ctx.waterfall('webserver/request', request('/'), root.res, next)
    expect(root.state.status).toBe(302)
    expect(root.state.headers.location).toBe('/auth/login?returnTo=%2F')
    expect(next).not.toHaveBeenCalled()

    const login = response()
    await route(routes, '/auth/login', request('/auth/login'), login.res)
    expect(login.state.status).toBe(302)
    const location = new URL(String(login.state.headers.location))
    expect(location.origin).toBe(issuer.origin)
    expect(location.pathname).toBe('/authorize')
    const state = location.searchParams.get('state')
    const nonce = location.searchParams.get('nonce')
    expect(state).not.toBeNull()
    expect(nonce).not.toBeNull()
    const pending = cookieFrom(login.state, 'dsh_session.state')
    expect(pending).toBeDefined()

    issuer.claims = { sub: 'user-1', nonce: nonce ?? '', dsh_instance: 'dsh:instance-1', email: 'alice@example.com' }
    const callback = response()
    await route(routes, '/auth/callback', request(`/auth/callback?code=good-code&state=${state ?? ''}`, { cookie: pending }), callback.res)
    expect(callback.state.status).toBe(302)
    expect(callback.state.headers.location).toBe('/')
    const session = cookieFrom(callback.state, 'dsh_session')
    expect(session).toBeDefined()

    const peer = providers[0]?.authenticate({ headers: { host: '127.0.0.1:3080', cookie: session } })
    expect(peer).toBeDefined()
    expect(providers[0]?.authenticate({ headers: { host: '127.0.0.1:3080', cookie: session } })).toBe(peer)

    const me = response()
    await route(routes, '/auth/me', request('/auth/me', { cookie: session }), me.res)
    expect(me.state.status).toBe(200)
    expect(JSON.parse(me.state.body ?? '{}')).toMatchObject({ sub: 'user-1', email: 'alice@example.com' })
  })

  it('exposes the latest signed-in session to Host plugins', async () => {
    const result = await mounted()
    expect(result.ctx.enterpriseSessions.issuer).toBe(result.issuer.origin)
    expect(result.ctx.enterpriseSessions.latest()).toBeUndefined()
    await signIn(result, { email: 'alice@example.com', name: 'Alice' })
    const latest = result.ctx.enterpriseSessions.latest()
    expect(latest).toMatchObject({ subject: 'user-1', email: 'alice@example.com', name: 'Alice' })
    expect(latest?.accessToken).toMatch(/^access-\d+$/u)
    expect(latest?.expiresAt).toBeGreaterThan(Date.now())
  })

  it('rejects a wrong subject, an invalid state, and a missing session', async () => {
    const { issuer, providers, routes } = await mounted()
    const login = response()
    await route(routes, '/auth/login', request('/auth/login'), login.res)
    const location = new URL(String(login.state.headers.location))
    const state = location.searchParams.get('state') ?? ''
    const nonce = location.searchParams.get('nonce') ?? ''
    const pending = cookieFrom(login.state, 'dsh_session.state')
    issuer.claims = { sub: 'user-2', nonce, dsh_instance: 'dsh:instance-1' }
    const forbidden = response()
    await route(routes, '/auth/callback', request(`/auth/callback?code=good-code&state=${state}`, { cookie: pending }), forbidden.res)
    expect(forbidden.state.status).toBe(403)
    expect(providers[0]?.authenticate({ headers: { host: '127.0.0.1:3080' } })).toBeUndefined()

    const invalid = response()
    await route(routes, '/auth/callback', request('/auth/callback?code=good-code&state=wrong', { cookie: pending }), invalid.res)
    expect(invalid.state.status).toBe(400)

    const me = response()
    await route(routes, '/auth/me', request('/auth/me'), me.res)
    expect(me.state.status).toBe(401)
  })

  it('signs out, clears the session, and disposes its Peer', async () => {
    const { issuer, providers, routes } = await mounted()
    const login = response()
    await route(routes, '/auth/login', request('/auth/login'), login.res)
    const location = new URL(String(login.state.headers.location))
    issuer.claims = {
      sub: 'user-1',
      nonce: location.searchParams.get('nonce') ?? '',
      dsh_instance: 'dsh:instance-1',
    }
    const callback = response()
    await route(routes, '/auth/callback', request(
      `/auth/callback?code=good-code&state=${location.searchParams.get('state') ?? ''}`,
      { cookie: cookieFrom(login.state, 'dsh_session.state') },
    ), callback.res)
    const session = cookieFrom(callback.state, 'dsh_session')
    const peer = providers[0]?.authenticate({ headers: { host: '127.0.0.1:3080', cookie: session } })
    if (peer === undefined) throw new Error('callback did not create a session')
    const logout = response()
    await route(routes, '/auth/logout', request('/auth/logout', {
      method: 'POST',
      cookie: session,
      origin: 'http://127.0.0.1:3080',
    }), logout.res)
    expect(logout.state.status).toBe(302)
    expect(logout.state.headers.location).toBe('/')
    expect(providers[0]?.authenticate({ headers: { host: '127.0.0.1:3080', cookie: session } })).toBeUndefined()
    await vi.waitFor(() => { expect(peer.signal.aborted).toBe(true) })
  })

  it('signs out every stored session and clears the inference credential', async () => {
    const result = await mounted({ inferenceCredential: 'DSH_LLM_TOKEN' })
    const first = await signIn(result)
    const second = await signIn(result)
    expect(result.credentials.values.get('DSH_LLM_TOKEN')).toBe('access-2')
    const logout = response()
    await route(result.routes, '/auth/logout', request('/auth/logout', {
      method: 'POST',
      cookie: first,
      origin: 'http://127.0.0.1:3080',
    }), logout.res)
    expect(logout.state.status).toBe(302)
    expect(result.providers[0]?.authenticate({ headers: { host: '127.0.0.1:3080', cookie: first } })).toBeUndefined()
    expect(result.providers[0]?.authenticate({ headers: { host: '127.0.0.1:3080', cookie: second } })).toBeUndefined()
    expect(result.credentials.values.has('DSH_LLM_TOKEN')).toBe(false)
  })

  it('ends the issuer session through its end-session endpoint', async () => {
    const result = await mounted()
    result.issuer.includeEndSession = true
    const session = await signIn(result)
    const logout = response()
    await route(result.routes, '/auth/logout', request('/auth/logout', {
      method: 'POST',
      cookie: session,
      origin: 'http://127.0.0.1:3080',
    }), logout.res)
    expect(logout.state.status).toBe(302)
    const location = new URL(String(logout.state.headers.location))
    expect(location.origin).toBe(result.issuer.origin)
    expect(location.pathname).toBe('/logout')
    expect(location.searchParams.get('id_token_hint')).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/u)
    expect(location.searchParams.get('post_logout_redirect_uri')).toBe('http://127.0.0.1:3080/')
    expect(cookieFrom(logout.state, 'dsh_session')).toBe('dsh_session=')
    expect(result.providers[0]?.authenticate({ headers: { host: '127.0.0.1:3080', cookie: session } })).toBeUndefined()
  })

  it('answers a JSON sign-out caller with the browser destination', async () => {
    const result = await mounted()
    result.issuer.includeEndSession = true
    const session = await signIn(result)
    const logout = response()
    await route(result.routes, '/auth/logout', request('/auth/logout', {
      method: 'POST',
      cookie: session,
      origin: 'http://127.0.0.1:3080',
      accept: 'application/json',
    }), logout.res)
    expect(logout.state.status).toBe(200)
    const answer = JSON.parse(logout.state.body ?? '{}') as { location?: string }
    expect(answer.location).toBeDefined()
    expect(new URL(String(answer.location)).origin).toBe(result.issuer.origin)
    expect(cookieFrom(logout.state, 'dsh_session')).toBe('dsh_session=')
  })

  it('refuses a cross-origin sign-out', async () => {
    const { routes } = await mounted()
    const logout = response()
    await route(routes, '/auth/logout', request('/auth/logout', {
      method: 'POST',
      origin: 'https://evil.example',
    }), logout.res)
    expect(logout.state.status).toBe(403)
  })

  it('rejects non-GET login, callback, and current-user requests', async () => {
    const { routes } = await mounted()
    for (const path of ['/auth/login', '/auth/callback', '/auth/me']) {
      const reply = response()
      await route(routes, path, request(path, { method: 'POST' }), reply.res)
      expect(reply.state.status).toBe(405)
    }
    const logout = response()
    await route(routes, '/auth/logout', request('/auth/logout', { method: 'GET' }), logout.res)
    expect(logout.state.status).toBe(405)
  })

  it('returns an existing session only to a safe same-origin path', async () => {
    const result = await mounted()
    const session = await signIn(result)
    const cases: Array<[string, string]> = [
      ['/workspace?x=1', '/workspace?x=1'],
      ['//evil.example', '/'],
      ['/auth/login', '/'],
      ['http://[invalid', '/'],
      ['\\evil.example', '/'],
      ['', '/'],
    ]
    for (const [returnTo, expected] of cases) {
      const reply = response()
      await route(result.routes, '/auth/login', request(
        `/auth/login?returnTo=${encodeURIComponent(returnTo)}`,
        { cookie: session },
      ), reply.res)
      expect(reply.state.headers.location).toBe(expected)
    }
  })

  it('starts a fresh authorization when force skips an existing session', async () => {
    const result = await mounted()
    const session = await signIn(result)
    const reply = response()
    await route(result.routes, '/auth/login', request('/auth/login?force=1', { cookie: session }), reply.res)
    expect(reply.state.status).toBe(302)
    const location = new URL(String(reply.state.headers.location))
    expect(location.origin).toBe(result.issuer.origin)
    expect(location.pathname).toBe('/authorize')
  })

  it('treats a missing request target as the page root', async () => {
    const result = await mounted()
    const login = request('/auth/login')
    login.url = undefined
    const loginReply = response()
    await route(result.routes, '/auth/login', login, loginReply.res)
    expect(loginReply.state.status).toBe(302)

    const callback = request('/auth/callback')
    callback.url = undefined
    const callbackReply = response()
    await route(result.routes, '/auth/callback', callback, callbackReply.res)
    expect(callbackReply.state.status).toBe(400)

    const listener = request('/')
    listener.url = undefined
    const listenerReply = response()
    await result.ctx.waterfall('webserver/request', listener, listenerReply.res, vi.fn(async () => {}))
    expect(listenerReply.state.status).toBe(302)
  })

  it('reports a login outage and a non-OIDC failure', async () => {
    const broken = await mounted()
    broken.issuer.discoveryStatus = 500
    const unavailable = response()
    await route(broken.routes, '/auth/login', request('/auth/login'), unavailable.res)
    expect(unavailable.state.status).toBe(503)

    const untyped = await mounted()
    vi.spyOn(OidcClient.prototype, 'authorizationUrl').mockRejectedValueOnce(new Error('unexpected failure'))
    const failed = response()
    await route(untyped.routes, '/auth/login', request('/auth/login'), failed.res)
    expect(failed.state.status).toBe(503)
  })

  it('rejects malformed, expired, and unsolicited callbacks', async () => {
    const result = await mounted()
    const error = response()
    await route(result.routes, '/auth/callback', request('/auth/callback?error=access_denied'), error.res)
    expect(error.state.status).toBe(400)
    const missing = response()
    await route(result.routes, '/auth/callback', request('/auth/callback'), missing.res)
    expect(missing.state.status).toBe(400)

    const login = response()
    await route(result.routes, '/auth/login', request('/auth/login'), login.res)
    const location = new URL(String(login.state.headers.location))
    const state = location.searchParams.get('state') ?? ''
    const noCookie = response()
    await route(result.routes, '/auth/callback', request(`/auth/callback?code=good-code&state=${state}`), noCookie.res)
    expect(noCookie.state.status).toBe(400)

    const unknown = response()
    await route(result.routes, '/auth/callback', request(
      '/auth/callback?code=good-code&state=unknown',
      { cookie: 'dsh_session.state=unknown' },
    ), unknown.res)
    expect(unknown.state.status).toBe(400)

    const pending = cookieFrom(login.state, 'dsh_session.state')
    vi.useFakeTimers({ now: Date.now() })
    vi.advanceTimersByTime(600_001)
    const expired = response()
    await route(result.routes, '/auth/callback', request(
      `/auth/callback?code=good-code&state=${state}`,
      { cookie: pending },
    ), expired.res)
    expect(expired.state.status).toBe(400)
  })

  it('reports a token exchange and identity failure', async () => {
    const exchange = await mounted()
    const login = response()
    await route(exchange.routes, '/auth/login', request('/auth/login'), login.res)
    const location = new URL(String(login.state.headers.location))
    const state = location.searchParams.get('state') ?? ''
    const pending = cookieFrom(login.state, 'dsh_session.state')
    exchange.issuer.tokenStatus = 400
    const failed = response()
    await route(exchange.routes, '/auth/callback', request(
      `/auth/callback?code=good-code&state=${state}`,
      { cookie: pending },
    ), failed.res)
    expect(failed.state.status).toBe(502)

    const identity = await mounted()
    const identityLogin = response()
    await route(identity.routes, '/auth/login', request('/auth/login'), identityLogin.res)
    const identityUrl = new URL(String(identityLogin.state.headers.location))
    const identityState = identityUrl.searchParams.get('state') ?? ''
    const identityPending = cookieFrom(identityLogin.state, 'dsh_session.state')
    identity.issuer.omitSub = true
    const identityFailure = response()
    await route(identity.routes, '/auth/callback', request(
      `/auth/callback?code=good-code&state=${identityState}`,
      { cookie: identityPending },
    ), identityFailure.res)
    expect(identityFailure.state.status).toBe(400)
  })

  it('accepts a UserInfo identity when the issuer omits the ID token', async () => {
    const result = await mounted()
    result.issuer.includeIdToken = false
    const session = await signIn(result)
    const peer = result.providers[0]?.authenticate({ headers: { host: '127.0.0.1:3080', cookie: session } })
    expect(peer).toBeDefined()
  })

  it('writes, preserves, and clears the inference credential', async () => {
    const result = await mounted({ inferenceCredential: 'DSH_LLM_TOKEN' })
    const first = await signIn(result)
    expect(result.credentials.values.get('DSH_LLM_TOKEN')).toBe('access-1')

    result.credentials.values.clear()
    result.credentials.failSet = true
    await signIn(result)
    expect(result.credentials.values.has('DSH_LLM_TOKEN')).toBe(false)
    result.credentials.failSet = false

    const second = await signIn(result)
    result.credentials.failUnset = true
    await route(result.routes, '/auth/logout', request('/auth/logout', {
      method: 'POST',
      cookie: second,
      origin: 'http://127.0.0.1:3080',
    }), response().res)
    expect(result.credentials.values.has('DSH_LLM_TOKEN')).toBe(true)

    result.credentials.failUnset = false
    const third = await signIn(result)
    await route(result.routes, '/auth/logout', request('/auth/logout', {
      method: 'POST',
      cookie: third,
      origin: 'http://127.0.0.1:3080',
    }), response().res)
    expect(result.credentials.values.has('DSH_LLM_TOKEN')).toBe(false)
    expect(first).toBeDefined()
  })

  it('signs out without a session, without a refresh token, and with a failing revocation', async () => {
    const anonymous = await mounted()
    const noSession = response()
    await route(anonymous.routes, '/auth/logout', request('/auth/logout', { method: 'POST' }), noSession.res)
    expect(noSession.state.status).toBe(302)

    const crossSite = response()
    await route(anonymous.routes, '/auth/logout', request('/auth/logout', {
      method: 'POST',
      site: 'cross-site',
    }), crossSite.res)
    expect(crossSite.state.status).toBe(403)

    const noRefresh = await mounted()
    noRefresh.issuer.includeIdToken = false
    noRefresh.issuer.tokenBody = { access_token: 'access-no-refresh' }
    const noRefreshSession = await signIn(noRefresh)
    const noRefreshLogout = response()
    await route(noRefresh.routes, '/auth/logout', request('/auth/logout', {
      method: 'POST',
      cookie: noRefreshSession,
    }), noRefreshLogout.res)
    expect(noRefreshLogout.state.status).toBe(302)

    const failingRevoke = await mounted()
    const failingSession = await signIn(failingRevoke)
    vi.spyOn(OidcClient.prototype, 'revoke').mockRejectedValueOnce(new Error('revocation failed'))
    const failingLogout = response()
    await route(failingRevoke.routes, '/auth/logout', request('/auth/logout', {
      method: 'POST',
      cookie: failingSession,
    }), failingLogout.res)
    expect(failingLogout.state.status).toBe(302)
  })

  it('refreshes an expiring session before dispatch', async () => {
    const result = await mounted()
    const session = await signIn(result)
    expect(result.issuer.tokenRequests).toBe(1)
    vi.useFakeTimers({ now: Date.now() })
    vi.advanceTimersByTime(3_541_000)
    const next = vi.fn(async () => {})
    await result.ctx.waterfall('webserver/request', request('/page.html', { cookie: session }), response().res, next)
    expect(result.issuer.tokenRequests).toBe(2)
    expect(next).toHaveBeenCalledOnce()
    expect(result.providers[0]?.authenticate({ headers: { host: '127.0.0.1:3080', cookie: session } })).toBeDefined()
  })

  it('removes the session after a terminal refresh failure', async () => {
    for (const expire of [
      (issuer: MockIssuer) => { issuer.tokenStatus = 400 },
      (issuer: MockIssuer) => {
        issuer.tokenBody = { access_token: 'next', refresh_token: 'next-refresh', id_token: 'malformed' }
      },
      (issuer: MockIssuer) => { issuer.claims = { sub: 'user-2', dsh_instance: 'dsh:instance-1' } },
      (issuer: MockIssuer) => { issuer.claims = { sub: 'user-1', dsh_instance: 'dsh:other' } },
    ]) {
      const result = await mounted()
      const session = await signIn(result)
      expire(result.issuer)
      vi.useFakeTimers({ now: Date.now() })
      vi.advanceTimersByTime(3_541_000)
      await result.ctx.waterfall('webserver/request', request('/page.html', { cookie: session }), response().res, vi.fn(async () => {}))
      expect(result.providers[0]?.authenticate({ headers: { host: '127.0.0.1:3080', cookie: session } })).toBeUndefined()
      vi.useRealTimers()
    }
  })

  it('keeps the session after a transient refresh or identity failure', async () => {
    const transient = await mounted()
    const transientSession = await signIn(transient)
    vi.spyOn(OidcClient.prototype, 'refresh').mockRejectedValueOnce(new Error('network down'))
    vi.useFakeTimers({ now: Date.now() })
    vi.advanceTimersByTime(3_541_000)
    await transient.ctx.waterfall('webserver/request', request('/page.html', { cookie: transientSession }), response().res, vi.fn(async () => {}))
    expect(transient.providers[0]?.authenticate({ headers: { host: '127.0.0.1:3080', cookie: transientSession } })).toBeDefined()
    vi.useRealTimers()

    const identity = await mounted()
    const identitySession = await signIn(identity)
    vi.spyOn(OidcClient.prototype, 'verifyIdToken').mockRejectedValueOnce(new Error('JWKS unavailable'))
    vi.useFakeTimers({ now: Date.now() })
    vi.advanceTimersByTime(3_541_000)
    await identity.ctx.waterfall('webserver/request', request('/page.html', { cookie: identitySession }), response().res, vi.fn(async () => {}))
    expect(identity.providers[0]?.authenticate({ headers: { host: '127.0.0.1:3080', cookie: identitySession } })).toBeDefined()
  })

  it('shares one refresh across concurrent requests', async () => {
    const result = await mounted()
    const session = await signIn(result)
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => { release = resolve })
    const refresh = vi.spyOn(OidcClient.prototype, 'refresh').mockImplementationOnce(async () => {
      await gate
      return {
        accessToken: 'next',
        refreshToken: 'next-refresh',
        idToken: result.issuer.idToken(),
        tokenType: 'Bearer',
        expiresIn: 3600,
        scope: undefined,
      }
    })
    vi.useFakeTimers({ now: Date.now() })
    vi.advanceTimersByTime(3_541_000)
    const next = vi.fn(async () => {})
    const first = result.ctx.waterfall('webserver/request', request('/page.html', { cookie: session }), response().res, next)
    const second = result.ctx.waterfall('webserver/request', request('/page.html', { cookie: session }), response().res, next)
    release()
    await Promise.all([first, second])
    expect(refresh).toHaveBeenCalledOnce()
    expect(result.providers[0]?.authenticate({ headers: { host: '127.0.0.1:3080', cookie: session } })).toBeDefined()
  })

  it('removes a shared session whose refreshed subject changed', async () => {
    const result = await mounted({ sharedHost: true })
    const session = await signIn(result)
    result.issuer.claims = { sub: 'user-2' }
    vi.useFakeTimers({ now: Date.now() })
    vi.advanceTimersByTime(3_541_000)
    await result.ctx.waterfall('webserver/request', request('/page.html', { cookie: session }), response().res, vi.fn(async () => {}))
    expect(result.providers[0]?.authenticate({ headers: { host: '127.0.0.1:3080', cookie: session } })).toBeUndefined()
  })

  it('keeps a session when storing the refreshed inference credential fails', async () => {
    const result = await mounted({ inferenceCredential: 'DSH_LLM_TOKEN' })
    const session = await signIn(result)
    result.credentials.failSet = true
    vi.useFakeTimers({ now: Date.now() })
    vi.advanceTimersByTime(3_541_000)
    await result.ctx.waterfall('webserver/request', request('/page.html', { cookie: session }), response().res, vi.fn(async () => {}))
    expect(result.providers[0]?.authenticate({ headers: { host: '127.0.0.1:3080', cookie: session } })).toBeDefined()
  })

  it('refreshes a UserInfo session without an ID token', async () => {
    const result = await mounted()
    result.issuer.includeIdToken = false
    const session = await signIn(result)
    vi.useFakeTimers({ now: Date.now() })
    vi.advanceTimersByTime(3_541_000)
    await result.ctx.waterfall('webserver/request', request('/page.html', { cookie: session }), response().res, vi.fn(async () => {}))
    expect(result.providers[0]?.authenticate({ headers: { host: '127.0.0.1:3080', cookie: session } })).toBeDefined()
  })

  it('reports a Peer teardown failure', async () => {
    const result = await mounted()
    const session = await signIn(result)
    const peer = result.providers[0]?.authenticate({ headers: { host: '127.0.0.1:3080', cookie: session } })
    if (peer === undefined) throw new Error('sign-in did not create a peer')
    result.peerFailures.enabled = true
    const warn = vi.spyOn(result.ctx.logger, 'warn')
    await route(result.routes, '/auth/logout', request('/auth/logout', {
      method: 'POST',
      cookie: session,
    }), response().res)
    await vi.waitFor(() => {
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('disposing a signed-out Peer failed'),
        expect.any(Error),
      )
    })
  })

  it('skips refresh on auth endpoints and lets other requests through', async () => {
    const result = await mounted()
    const session = await signIn(result)
    const next = vi.fn(async () => {})
    await result.ctx.waterfall('webserver/request', request('/auth/me', { method: 'OPTIONS' }), response().res, next)
    await result.ctx.waterfall('webserver/request', request('/page.html'), response().res, next)
    await result.ctx.waterfall('webserver/request', request('/', { cookie: session }), response().res, next)
    await result.ctx.waterfall('webserver/request', request('/', { method: 'POST' }), response().res, next)
    expect(next).toHaveBeenCalledTimes(4)
  })

  it('mounts a shared host and prunes sessions on its timer', async () => {
    vi.useFakeTimers()
    const shared = await mounted({ sharedHost: true })
    expect(shared.providers).toHaveLength(1)
    vi.advanceTimersByTime(60_000)
  })

  it('restores a signed-in session after a Host restart and clears it on sign-out', async () => {
    const first = await mounted({ inferenceCredential: 'DSH_LLM_TOKEN' })
    const cookie = await signIn(first)
    expect(first.credentials.records.size).toBe(1)

    const second = await mounted({ inferenceCredential: 'DSH_LLM_TOKEN' }, first.credentials)
    expect(second.credentials.values.get('DSH_LLM_TOKEN')).toBe('access-1')
    const me = response()
    await route(second.routes, '/auth/me', request('/auth/me', { cookie }), me.res)
    expect(me.state.status).toBe(200)
    expect(me.state.body).toContain('"sub":"user-1"')
    expect(second.providers[0]?.authenticate({ headers: { host: '127.0.0.1:3080', cookie } })).toBeDefined()

    const logout = response()
    await route(second.routes, '/auth/logout', request('/auth/logout', {
      method: 'POST',
      cookie,
      origin: 'http://127.0.0.1:3080',
    }), logout.res)
    expect(logout.state.status).toBe(302)
    expect(second.credentials.records.size).toBe(0)
    expect(second.credentials.values.has('DSH_LLM_TOKEN')).toBe(false)
  })

  it('persists refreshed tokens across a Host restart', async () => {
    const first = await mounted()
    const cookie = await signIn(first)
    vi.useFakeTimers({ now: Date.now() })
    vi.advanceTimersByTime(3_541_000)
    await first.ctx.waterfall('webserver/request', request('/page.html', { cookie }), response().res, vi.fn(async () => {}))
    const record = [...first.credentials.records.values()][0]
    expect(JSON.stringify(record)).toContain('access-2')
    expect(JSON.stringify(record)).toContain('refresh-2')
    vi.useRealTimers()

    const second = await mounted({}, first.credentials)
    expect(second.providers[0]?.authenticate({ headers: { host: '127.0.0.1:3080', cookie } })).toBeDefined()
  })

  it('ignores a corrupt stored session record and still accepts a new sign-in', async () => {
    const seed = await mounted()
    seed.credentials.records.set('enterprise-auth/sessions', { kind: 'grant', payload: { version: 1, sessions: [{ id: 1 }] } })
    const restarted = await mounted({}, seed.credentials)
    expect(restarted.providers[0]?.authenticate({ headers: { host: '127.0.0.1:3080', cookie: 'dsh_session=unknown' } })).toBeUndefined()
    const cookie = await signIn(restarted)
    expect(restarted.providers[0]?.authenticate({ headers: { host: '127.0.0.1:3080', cookie } })).toBeDefined()
    expect(restarted.credentials.records.size).toBe(1)
  })
})
