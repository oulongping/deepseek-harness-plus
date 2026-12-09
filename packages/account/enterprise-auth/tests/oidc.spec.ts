/** Discovery, token exchange, and ID-token verification against a local issuer. */
import { afterEach, describe, expect, it } from 'vitest'
import { Config, resolveConfig, type ResolvedConfig } from '../src/config.ts'
import { OidcClient } from '../src/oidc.ts'
import { MockIssuer } from './support/oidc-issuer.ts'

const issuers: MockIssuer[] = []
afterEach(async () => { for (const issuer of issuers.splice(0)) await issuer.close() })

/** Overrides one client needs when it must accept another subject or instance. */
interface ClientOverrides {
  readonly expectedSubject?: string
  readonly audience?: string
}

/** Resolved configuration for one issuer. */
function configOf(issuer: MockIssuer, overrides: Partial<ClientOverrides> = {}): ResolvedConfig {
  return resolveConfig(Config({
    issuer: issuer.origin,
    clientId: 'dsh-client',
    clientSecret: 'secret',
    redirectUri: 'http://127.0.0.1:3080/auth/callback',
    allowLoopbackHttp: true,
    cookieName: 'dsh_session',
    expectedSubject: overrides.expectedSubject ?? 'user-1',
    audience: overrides.audience ?? 'dsh:instance-1',
  }))
}

/** Start one issuer and return its client. */
async function clientFor(overrides: ClientOverrides = {}): Promise<{ issuer: MockIssuer; client: OidcClient; config: ResolvedConfig }> {
  const issuer = await MockIssuer.start()
  issuers.push(issuer)
  const config = configOf(issuer, overrides)
  return { issuer, client: new OidcClient(config), config }
}

/** Base64url JSON used to build malformed compact tokens. */
function encoded(value: unknown): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url')
}

/** Current time in seconds for claim construction. */
function nowSeconds(): number {
  return Math.floor(Date.now() / 1000)
}

describe('OidcClient', () => {
  it('reads discovery and builds an authorization URL with PKCE', async () => {
    const { issuer, client, config } = await clientFor()
    const discovery = await client.discover()
    expect(discovery.authorizationEndpoint).toBe(`${issuer.origin}/authorize`)
    expect(discovery.tokenEndpoint).toBe(`${issuer.origin}/token`)
    const url = new URL(await client.authorizationUrl({ state: 'state-1', nonce: 'nonce-1', codeChallenge: 'challenge-1' }))
    expect(url.pathname).toBe('/authorize')
    expect(url.searchParams.get('response_type')).toBe('code')
    expect(url.searchParams.get('client_id')).toBe('dsh-client')
    expect(url.searchParams.get('redirect_uri')).toBe(config.redirectUri)
    expect(url.searchParams.get('state')).toBe('state-1')
    expect(url.searchParams.get('nonce')).toBe('nonce-1')
    expect(url.searchParams.get('code_challenge')).toBe('challenge-1')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
  })

  it('exchanges a code and verifies the bound ID token', async () => {
    const { issuer, client } = await clientFor()
    issuer.claims = { sub: 'user-1', nonce: 'nonce-1', dsh_instance: 'dsh:instance-1', email: 'alice@example.com' }
    const tokens = await client.exchangeCode('good-code', 'verifier-1')
    expect(tokens.accessToken).toBe('access-1')
    expect(tokens.refreshToken).toBe('refresh-1')
    const claims = await client.verifyIdToken(tokens.idToken ?? '', { nonce: 'nonce-1' })
    expect(claims).toMatchObject({ sub: 'user-1', email: 'alice@example.com', dsh_instance: 'dsh:instance-1' })
  })

  it('rejects a nonce, subject, instance, audience, and expiry mismatch', async () => {
    const { issuer, client } = await clientFor()
    issuer.claims = { sub: 'user-1', nonce: 'nonce-1', dsh_instance: 'dsh:instance-1' }
    const tokens = await client.exchangeCode('good-code', 'verifier-1')
    const token = tokens.idToken ?? ''
    await expect(client.verifyIdToken(token, { nonce: 'other' })).rejects.toMatchObject({ code: 'ID_TOKEN_INVALID' })
    issuer.claims = { sub: 'user-2', nonce: 'nonce-1', dsh_instance: 'dsh:instance-1' }
    await expect(client.verifyIdToken(issuer.idToken(), { nonce: 'nonce-1' })).rejects.toMatchObject({ code: 'SUBJECT_MISMATCH' })
    issuer.claims = { sub: 'user-1', nonce: 'nonce-1', dsh_instance: 'dsh:other' }
    await expect(client.verifyIdToken(issuer.idToken(), { nonce: 'nonce-1' })).rejects.toMatchObject({ code: 'INSTANCE_MISMATCH' })
    issuer.claims = { sub: 'user-1', nonce: 'nonce-1', aud: 'other-client', dsh_instance: 'dsh:instance-1' }
    await expect(client.verifyIdToken(issuer.idToken(), { nonce: 'nonce-1' })).rejects.toMatchObject({ code: 'ID_TOKEN_INVALID' })
    issuer.claims = { sub: 'user-1', nonce: 'nonce-1', exp: 1, dsh_instance: 'dsh:instance-1' }
    await expect(client.verifyIdToken(issuer.idToken(), { nonce: 'nonce-1' })).rejects.toMatchObject({ code: 'ID_TOKEN_INVALID' })
  })

  it('falls back to UserInfo when the token response carries no ID token', async () => {
    const { issuer, client } = await clientFor()
    issuer.includeIdToken = false
    issuer.claims = { sub: 'user-1', email: 'alice@example.com', dsh_instance: 'dsh:instance-1' }
    const tokens = await client.exchangeCode('good-code', 'verifier-1')
    expect(tokens.idToken).toBeUndefined()
    const claims = await client.userInfo(tokens.accessToken)
    expect(claims).toMatchObject({ sub: 'user-1', email: 'alice@example.com' })
    client.assertBinding(claims)
    expect(issuer.userInfoRequests).toBe(1)
  })

  it('refreshes, revokes, and reports an unavailable issuer', async () => {
    const { issuer, client } = await clientFor()
    const refreshed = await client.refresh('refresh-1')
    expect(refreshed.accessToken).toBe('access-1')
    await expect(client.revoke('refresh-1')).resolves.toBeUndefined()
    await issuer.close()
    issuers.splice(issuers.indexOf(issuer), 1)
    await expect(client.discover()).resolves.toBeDefined()
    const unavailable = new OidcClient(resolveConfig(Config({
      issuer: 'http://127.0.0.1:1',
      clientId: 'dsh-client',
      redirectUri: 'http://127.0.0.1:3080/auth/callback',
      allowLoopbackHttp: true,
      cookieName: 'dsh_session',
      expectedSubject: 'user-1',
      audience: 'dsh:instance-1',
      requestTimeoutMs: 1000,
    })))
    await expect(unavailable.discover()).rejects.toMatchObject({ code: 'DISCOVERY_FAILED' })
  })

  it('supports an ES256 issuer', async () => {
    const issuer = await MockIssuer.start({ algorithm: 'ES256' })
    issuers.push(issuer)
    const client = new OidcClient(configOf(issuer))
    issuer.claims = { sub: 'user-1', nonce: 'nonce-1', dsh_instance: 'dsh:instance-1' }
    const tokens = await client.exchangeCode('good-code', 'verifier-1')
    await expect(client.verifyIdToken(tokens.idToken ?? '', { nonce: 'nonce-1' }))
      .resolves.toMatchObject({ sub: 'user-1' })
  })

  it('imports a signing key without kid or use', async () => {
    const { issuer, client } = await clientFor()
    const { kid: _kid, use: _use, ...bare } = issuer.jwk
    issuer.jwksBody = { keys: [bare] }
    issuer.omitKid = true
    issuer.claims = { sub: 'user-1', dsh_instance: 'dsh:instance-1' }
    await expect(client.verifyIdToken(issuer.idToken(), {})).resolves.toMatchObject({ sub: 'user-1' })
  })

  it('caches discovery and shares an in-flight request', async () => {
    const { issuer, client } = await clientFor()
    issuer.discoveryBody = discoveryBody(issuer, { end_session_endpoint: `${issuer.origin}/end` })
    const [first, second] = await Promise.all([client.discover(), client.discover()])
    expect(first).toBe(second)
    expect(first.endSessionEndpoint).toBe(`${issuer.origin}/end`)
    await expect(client.discover()).resolves.toBe(first)
  })

  it('builds the issuer end-session URL and reports an issuer without one', async () => {
    const enabled = await clientFor()
    enabled.issuer.discoveryBody = discoveryBody(enabled.issuer, {
      end_session_endpoint: `${enabled.issuer.origin}/logout`,
    })
    const url = new URL(String(await enabled.client.endSessionUrl({
      idTokenHint: 'header.payload.signature',
      postLogoutRedirectUri: 'http://127.0.0.1:3080/',
    })))
    expect(url.origin).toBe(enabled.issuer.origin)
    expect(url.pathname).toBe('/logout')
    expect(url.searchParams.get('id_token_hint')).toBe('header.payload.signature')
    expect(url.searchParams.get('post_logout_redirect_uri')).toBe('http://127.0.0.1:3080/')

    const absent = await clientFor()
    await expect(absent.client.endSessionUrl({
      idTokenHint: 'header.payload.signature',
      postLogoutRedirectUri: 'http://127.0.0.1:3080/',
    })).resolves.toBeUndefined()
  })

  it('rejects malformed, oversized, and unknown-key tokens', async () => {
    const { issuer, client } = await clientFor()
    await expect(client.verifyIdToken('x'.repeat(17_000), {})).rejects.toMatchObject({ code: 'ID_TOKEN_INVALID' })
    await expect(client.verifyIdToken('a.b', {})).rejects.toMatchObject({ code: 'ID_TOKEN_INVALID' })
    await expect(client.verifyIdToken(`${encoded({ alg: 'none' })}.${encoded({ sub: 'u' })}.sig`, {}))
      .rejects.toMatchObject({ code: 'ID_TOKEN_INVALID' })
    await expect(client.verifyIdToken(`!!!.${encoded({ sub: 'u' })}.sig`, {}))
      .rejects.toMatchObject({ code: 'ID_TOKEN_INVALID' })
    await expect(client.verifyIdToken(`${encoded({ alg: 'RS256' })}.!!!.sig`, {}))
      .rejects.toMatchObject({ code: 'ID_TOKEN_INVALID' })
    await expect(client.verifyIdToken(`${encoded({ alg: 'RS256' })}.W10.sig`, {}))
      .rejects.toMatchObject({ code: 'ID_TOKEN_INVALID' })
    await expect(client.verifyIdToken(`${encoded({ alg: 'RS256' })}.bm90LWpzb24.sig`, {}))
      .rejects.toMatchObject({ code: 'ID_TOKEN_INVALID' })
    await expect(client.verifyIdToken(`${encoded({ alg: 'RS256' })}.${encoded({ sub: 'u' })}.!!!`, {}))
      .rejects.toMatchObject({ code: 'ID_TOKEN_INVALID' })
    const valid = issuer.idToken()
    await expect(client.verifyIdToken(`${valid.slice(0, -4)}AAAA`, {})).rejects.toMatchObject({ code: 'ID_TOKEN_INVALID' })
    issuer.kid = 'unknown-key'
    const unknown = issuer.idToken()
    await expect(Promise.all([
      client.verifyIdToken(unknown, {}),
      client.verifyIdToken(unknown, {}),
    ])).rejects.toMatchObject({ code: 'ID_TOKEN_INVALID' })
    issuer.kid = 'test-key'
    issuer.omitKid = true
    issuer.claims = { sub: 'user-1', dsh_instance: 'dsh:instance-1' }
    await expect(client.verifyIdToken(issuer.idToken(), {})).resolves.toMatchObject({ sub: 'user-1' })
    issuer.omitKid = false
  })

  it('rejects missing or foreign claims and accepts audience-array bindings', async () => {
    const { issuer, client } = await clientFor()
    const now = nowSeconds()
    const claims = {
      iss: issuer.origin,
      aud: 'dsh-client',
      sub: 'user-1',
      iat: now,
      exp: now + 3600,
      dsh_instance: 'dsh:instance-1',
    }
    issuer.omitSub = true
    await expect(client.verifyIdToken(issuer.idToken(), {})).rejects.toMatchObject({ code: 'ID_TOKEN_INVALID' })
    issuer.omitSub = false
    await expect(client.verifyIdToken(issuer.idTokenWithClaims({ ...claims, iss: 'not a url' }), {}))
      .rejects.toMatchObject({ code: 'ID_TOKEN_INVALID' })
    await expect(client.verifyIdToken(issuer.idTokenWithClaims({ ...claims, iss: 'https://other.example' }), {}))
      .rejects.toMatchObject({ code: 'ID_TOKEN_INVALID' })
    await expect(client.verifyIdToken(issuer.idTokenWithClaims({ ...claims, iat: now + 3600 }), {}))
      .rejects.toMatchObject({ code: 'ID_TOKEN_INVALID' })
    await expect(client.verifyIdToken(issuer.idTokenWithClaims({ ...claims, exp: 'later' }), {}))
      .rejects.toMatchObject({ code: 'ID_TOKEN_INVALID' })
    await expect(client.verifyIdToken(issuer.idTokenWithClaims({ ...claims, aud: [1] }), {}))
      .rejects.toMatchObject({ code: 'ID_TOKEN_INVALID' })
    await expect(client.verifyIdToken(issuer.idTokenWithClaims({ ...claims, iss: undefined }), {}))
      .rejects.toMatchObject({ code: 'ID_TOKEN_INVALID' })
    await expect(client.verifyIdToken(issuer.idTokenWithClaims({
      ...claims,
      aud: ['dsh-client'],
      dsh_instance: undefined,
    }), {})).rejects.toMatchObject({ code: 'INSTANCE_MISMATCH' })
    await expect(client.verifyIdToken(issuer.idTokenWithClaims({ ...claims, aud: ['dsh-client'] }), {}))
      .resolves.toMatchObject({ sub: 'user-1' })
    await expect(client.verifyIdToken(issuer.idTokenWithClaims({
      ...claims,
      aud: ['dsh-client', 'dsh:instance-1'],
      dsh_instance: undefined,
    }), {})).resolves.toMatchObject({ sub: 'user-1' })
  })

  it('accepts a shared host without subject or instance binding', async () => {
    const issuer = await MockIssuer.start()
    issuers.push(issuer)
    const config = resolveConfig(Config({
      issuer: issuer.origin,
      clientId: 'dsh-client',
      redirectUri: 'http://127.0.0.1:3080/auth/callback',
      allowLoopbackHttp: true,
      cookieName: 'dsh_session',
      sharedHost: true,
    }))
    const client = new OidcClient(config)
    expect(() => { client.assertBinding({
      sub: 'another-user',
      iss: undefined,
      aud: undefined,
      exp: undefined,
      iat: undefined,
      nonce: undefined,
      email: undefined,
      name: undefined,
      dsh_instance: undefined,
    }) }).not.toThrow()
  })

  it('reports discovery failures', async () => {
    const cases: Array<[string, (issuer: MockIssuer) => void]> = [
      ['HTTP status', (issuer) => { issuer.discoveryStatus = 500 }],
      ['non-JSON body', (issuer) => { issuer.discoveryRaw = 'not json' }],
      ['invalid document', (issuer) => { issuer.discoveryBody = {} }],
      ['another issuer', (issuer) => { issuer.discoveryBody = discoveryBody(issuer, { issuer: 'https://other.example' }) }],
      ['unsupported algorithm', (issuer) => {
        issuer.discoveryBody = discoveryBody(issuer, { id_token_signing_alg_values_supported: ['HS256'] })
      }],
    ]
    for (const [, mutate] of cases) {
      const issuer = await MockIssuer.start()
      issuers.push(issuer)
      mutate(issuer)
      await expect(new OidcClient(configOf(issuer)).discover()).rejects.toMatchObject({ code: 'DISCOVERY_FAILED' })
    }
  })

  it('reports token endpoint failures and defaults the token type', async () => {
    const cases: Array<(issuer: MockIssuer) => void> = [
      (issuer) => { issuer.tokenStatus = 400 },
      (issuer) => { issuer.tokenRaw = 'not json' },
      (issuer) => { issuer.tokenBody = {} },
      (issuer) => { issuer.tokenBody = { access_token: '' } },
    ]
    for (const mutate of cases) {
      const issuer = await MockIssuer.start()
      issuers.push(issuer)
      mutate(issuer)
      await expect(new OidcClient(configOf(issuer)).exchangeCode('good-code', 'verifier'))
        .rejects.toMatchObject({ code: 'TOKEN_EXCHANGE_FAILED' })
    }
    const issuer = await MockIssuer.start()
    issuers.push(issuer)
    issuer.tokenBody = { access_token: 'access', refresh_token: 'refresh' }
    const tokens = await new OidcClient(configOf(issuer)).exchangeCode('good-code', 'verifier')
    expect(tokens.tokenType).toBe('Bearer')
    const publicClient = new OidcClient(resolveConfig(Config({
      issuer: issuer.origin,
      clientId: 'dsh-client',
      redirectUri: 'http://127.0.0.1:3080/auth/callback',
      allowLoopbackHttp: true,
      cookieName: 'dsh_session',
      expectedSubject: 'user-1',
      audience: 'dsh:instance-1',
    })))
    await expect(publicClient.exchangeCode('good-code', 'verifier')).resolves.toMatchObject({ accessToken: 'access' })
  })

  it('reports JWKS failures and skips unusable keys', async () => {
    const cases: Array<(issuer: MockIssuer) => void> = [
      (issuer) => { issuer.jwksStatus = 500 },
      (issuer) => { issuer.jwksRaw = 'not json' },
      (issuer) => { issuer.jwksBody = {} },
      (issuer) => { issuer.jwksBody = { keys: [] } },
      (issuer) => { issuer.jwksBody = { keys: [{ kty: 'oct' }] } },
      (issuer) => { issuer.jwksBody = { keys: [{ kty: 'OKP' }] } },
      (issuer) => { issuer.jwksBody = { keys: [{ kty: 'RSA', use: 'enc', kid: 'x' }] } },
      (issuer) => { issuer.jwksBody = { keys: [{ kty: 'EC', kid: 'bad', crv: 'P-256', x: '!!!', y: '!!!' }] } },
    ]
    for (const mutate of cases) {
      const issuer = await MockIssuer.start()
      issuers.push(issuer)
      mutate(issuer)
      await expect(new OidcClient(configOf(issuer)).verifyIdToken(issuer.idToken(), {}))
        .rejects.toMatchObject({ code: 'JWKS_FAILED' })
    }
  })

  it('reports UserInfo failures', async () => {
    const cases: Array<(issuer: MockIssuer) => void> = [
      (issuer) => { issuer.discoveryBody = discoveryBody(issuer, { userinfo_endpoint: undefined }) },
      (issuer) => { issuer.userInfoStatus = 401 },
      (issuer) => { issuer.userInfoRaw = 'not json' },
      (issuer) => { issuer.userInfoBody = [] },
      (issuer) => { issuer.userInfoBody = { email: 'alice@example.com' } },
      (issuer) => { issuer.discoveryBody = discoveryBody(issuer, { userinfo_endpoint: 'http://127.0.0.1:1/userinfo' }) },
    ]
    for (const mutate of cases) {
      const issuer = await MockIssuer.start()
      issuers.push(issuer)
      mutate(issuer)
      await expect(new OidcClient(configOf(issuer)).userInfo('access'))
        .rejects.toMatchObject({ code: 'ID_TOKEN_INVALID' })
    }
  })

  it('tolerates absent or failing revocation endpoints', async () => {
    const absent = await MockIssuer.start()
    issuers.push(absent)
    absent.discoveryBody = discoveryBody(absent, { revocation_endpoint: undefined })
    await expect(new OidcClient(configOf(absent)).revoke('refresh')).resolves.toBeUndefined()

    const failing = await MockIssuer.start()
    issuers.push(failing)
    failing.revocationFails = true
    await expect(new OidcClient(configOf(failing)).revoke('refresh')).resolves.toBeUndefined()

    const rejected = await MockIssuer.start()
    issuers.push(rejected)
    rejected.revocationStatus = 500
    await expect(new OidcClient(configOf(rejected)).revoke('refresh')).resolves.toBeUndefined()

    const publicClient = new OidcClient(resolveConfig(Config({
      issuer: rejected.origin,
      clientId: 'dsh-client',
      redirectUri: 'http://127.0.0.1:3080/auth/callback',
      allowLoopbackHttp: true,
      cookieName: 'dsh_session',
      expectedSubject: 'user-1',
      audience: 'dsh:instance-1',
    })))
    await expect(publicClient.revoke('refresh')).resolves.toBeUndefined()
  })
})

/** Complete discovery document for one mock issuer. */
function discoveryBody(issuer: MockIssuer, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    issuer: issuer.origin,
    authorization_endpoint: `${issuer.origin}/authorize`,
    token_endpoint: `${issuer.origin}/token`,
    jwks_uri: `${issuer.origin}/jwks`,
    userinfo_endpoint: `${issuer.origin}/userinfo`,
    revocation_endpoint: `${issuer.origin}/revoke`,
    id_token_signing_alg_values_supported: ['RS256'],
    ...overrides,
  }
}
