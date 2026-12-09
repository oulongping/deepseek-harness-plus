/** Mock OIDC issuer used by the enterprise-auth suites. */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { once } from 'node:events'
import { generateKeyPairSync, sign, type JsonWebKey, type KeyObject } from 'node:crypto'

/** Claims one mock issuer signs into every ID token. */
export interface MockClaims {
  readonly sub?: string
  readonly iss?: string
  readonly aud?: string | readonly string[]
  readonly nonce?: string
  readonly dsh_instance?: string
  readonly email?: string
  readonly name?: string
  readonly exp?: number
  readonly iat?: number
}

/** Signature algorithm one mock issuer uses. */
export type MockAlgorithm = 'RS256' | 'ES256'

/** One local issuer with discovery, JWKS, token, UserInfo, and revocation endpoints. */
export class MockIssuer {
  private readonly server: Server
  private readonly privateKey: KeyObject
  readonly algorithm: MockAlgorithm
  readonly jwk: JsonWebKey
  origin: string
  kid = 'test-key'
  omitKid = false
  claims: MockClaims = { sub: 'user-1' }
  includeIdToken = true
  includeEndSession = false
  omitSub = false
  revokedRefreshToken = 'revoked-refresh'
  discoveryStatus = 200
  discoveryRaw: string | undefined
  discoveryBody: unknown
  jwksStatus = 200
  jwksRaw: string | undefined
  jwksBody: unknown
  tokenStatus = 200
  tokenRaw: string | undefined
  tokenBody: unknown
  userInfoStatus = 200
  userInfoRaw: string | undefined
  userInfoBody: unknown
  revocationStatus = 200
  revocationFails = false
  tokenRequests = 0
  userInfoRequests = 0

  private constructor(server: Server, privateKey: KeyObject, jwk: JsonWebKey, algorithm: MockAlgorithm) {
    this.server = server
    this.privateKey = privateKey
    this.jwk = jwk
    this.algorithm = algorithm
    this.origin = ''
  }

  /**
   * Start one issuer on a loopback port.
   * @param options - signature algorithm the issuer advertises and uses.
   * @returns the running issuer.
   */
  static async start(options: { readonly algorithm?: MockAlgorithm } = {}): Promise<MockIssuer> {
    const algorithm = options.algorithm ?? 'RS256'
    const pair = algorithm === 'ES256'
      ? generateKeyPairSync('ec', { namedCurve: 'P-256' })
      : generateKeyPairSync('rsa', { modulusLength: 2048 })
    const jwk = pair.publicKey.export({ format: 'jwk' })
    jwk.kid = 'test-key'
    jwk.use = 'sig'
    jwk.alg = algorithm
    const server = createServer()
    const issuer = new MockIssuer(server, pair.privateKey, jwk, algorithm)
    server.on('request', (request, response) => { void issuer.handle(request, response) })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    if (address === null || typeof address === 'string') throw new Error('mock issuer did not bind a port')
    issuer.origin = `http://127.0.0.1:${String(address.port)}`
    return issuer
  }

  /**
   * Sign one ID token for the current claims.
   * @param overrides - claims replacing the issuer's current claims.
   * @returns the compact JWS.
   */
  idToken(overrides: MockClaims = {}): string {
    const now = Math.floor(Date.now() / 1000)
    const claims = { ...this.claims, ...overrides }
    return this.idTokenWithClaims({
      iss: claims.iss ?? this.origin,
      aud: claims.aud ?? 'dsh-client',
      ...(this.omitSub ? {} : { sub: claims.sub ?? 'user-1' }),
      iat: claims.iat ?? now,
      exp: claims.exp ?? now + 3600,
      ...(claims.nonce === undefined ? {} : { nonce: claims.nonce }),
      ...(claims.dsh_instance === undefined ? {} : { dsh_instance: claims.dsh_instance }),
      ...(claims.email === undefined ? {} : { email: claims.email }),
      ...(claims.name === undefined ? {} : { name: claims.name }),
    })
  }

  /**
   * Sign a caller-supplied payload, used to exercise malformed claim sets.
   * @param claims - complete payload to sign.
   * @returns the compact JWS.
   */
  idTokenWithClaims(claims: Record<string, unknown>): string {
    const header = Buffer.from(JSON.stringify({
      alg: this.algorithm,
      typ: 'JWT',
      ...(this.omitKid ? {} : { kid: this.kid }),
    }), 'utf8').toString('base64url')
    const payload = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url')
    const data = Buffer.from(`${header}.${payload}`, 'utf8')
    const signature = this.algorithm === 'ES256'
      ? sign('SHA256', data, { key: this.privateKey, dsaEncoding: 'ieee-p1363' })
      : sign('RSA-SHA256', data, this.privateKey)
    return `${header}.${payload}.${signature.toString('base64url')}`
  }

  /** Stop the issuer and release its port. */
  async close(): Promise<void> {
    this.server.close()
    await once(this.server, 'close')
  }

  /** Answer one protocol request. */
  private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = new URL(request.url ?? '/', this.origin)
    if (url.pathname === '/.well-known/openid-configuration') {
      this.respond(response, this.discoveryStatus, this.discoveryRaw, this.discoveryBody ?? {
        issuer: this.origin,
        authorization_endpoint: `${this.origin}/authorize`,
        token_endpoint: `${this.origin}/token`,
        jwks_uri: `${this.origin}/jwks`,
        userinfo_endpoint: `${this.origin}/userinfo`,
        revocation_endpoint: `${this.origin}/revoke`,
        ...(this.includeEndSession ? { end_session_endpoint: `${this.origin}/logout` } : {}),
        id_token_signing_alg_values_supported: [this.algorithm],
      })
      return
    }
    if (url.pathname === '/jwks') {
      this.respond(response, this.jwksStatus, this.jwksRaw, this.jwksBody ?? { keys: [this.jwk] })
      return
    }
    if (url.pathname === '/token' && request.method === 'POST') {
      this.tokenRequests += 1
      const body = await readBody(request)
      const form = new URLSearchParams(body)
      if (form.get('grant_type') === 'authorization_code' && form.get('code') !== 'good-code') {
        this.respond(response, 400, undefined, { error: 'invalid_grant' })
        return
      }
      if (form.get('grant_type') === 'refresh_token' && form.get('refresh_token') === this.revokedRefreshToken) {
        this.respond(response, 400, undefined, { error: 'invalid_grant' })
        return
      }
      const suffix = String(this.tokenRequests)
      this.respond(response, this.tokenStatus, this.tokenRaw, this.tokenBody ?? {
        access_token: `access-${suffix}`,
        token_type: 'Bearer',
        expires_in: 3600,
        refresh_token: `refresh-${suffix}`,
        ...(this.includeIdToken ? { id_token: this.idToken() } : {}),
      })
      return
    }
    if (url.pathname === '/userinfo') {
      this.userInfoRequests += 1
      const claims = this.claims
      this.respond(response, this.userInfoStatus, this.userInfoRaw, this.userInfoBody ?? {
        sub: claims.sub ?? 'user-1',
        email: claims.email,
        name: claims.name,
        dsh_instance: claims.dsh_instance,
      })
      return
    }
    if (url.pathname === '/revoke') {
      if (this.revocationFails) {
        response.destroy()
        return
      }
      this.respond(response, this.revocationStatus, undefined, {})
      return
    }
    response.writeHead(404)
    response.end()
  }

  /** Write one response, preferring a raw body when the test supplies one. */
  private respond(response: ServerResponse, status: number, raw: string | undefined, value: unknown): void {
    if (raw !== undefined) {
      response.writeHead(status, { 'content-type': 'text/plain' })
      response.end(raw)
      return
    }
    response.writeHead(status, { 'content-type': 'application/json' })
    response.end(JSON.stringify(value))
  }
}

/** Read a complete request body as UTF-8. */
async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Uint8Array[] = []
  for await (const chunk of request) {
    if (typeof chunk === 'string') chunks.push(Buffer.from(chunk))
    else if (chunk instanceof Uint8Array) chunks.push(chunk)
    else throw new TypeError('mock issuer received an unexpected request chunk')
  }
  return Buffer.concat(chunks).toString('utf8')
}
