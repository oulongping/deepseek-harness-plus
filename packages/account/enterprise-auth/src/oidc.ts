/**
 * Discovery, signing-key, and token-endpoint client for one private OIDC
 * issuer. Every request runs on the Host; browsers receive only an opaque
 * session cookie.
 * @module @deepseek-ai/dsh-enterprise-auth/src/oidc
 */
import { createPublicKey, verify as verifySignature, type JsonWebKey, type KeyObject } from 'node:crypto'
import { z } from 'zod'
import { deploymentUrl, normalizeIssuer, type ResolvedConfig } from './config.ts'
import { EnterpriseAuthError, type EnterpriseAuthErrorCode } from './errors.ts'
import type { OidcClaims, OidcDiscovery, OidcTokenSet } from './types.ts'

/** Signature algorithms this package can verify with Node's crypto module. */
const SUPPORTED_ALGORITHMS = new Set(['RS256', 'RS384', 'RS512', 'ES256', 'ES384', 'ES512'])
/** Bound on one encoded token; real ID tokens stay far below this. */
const MAX_TOKEN_LENGTH = 16 * 1024
/** Unpadded base64url as JOSE uses it. */
const BASE64URL = /^[A-Za-z0-9_-]+$/u
/** Prime curves Node reports for the supported ECDSA algorithms. */
const ECDSA_CURVES: Readonly<Record<string, string>> = Object.freeze({
  ES256: 'prime256v1',
  ES384: 'secp384r1',
  ES512: 'secp521r1',
})

const discoverySchema = z.object({
  issuer: z.string().min(1),
  authorization_endpoint: z.url(),
  token_endpoint: z.url(),
  jwks_uri: z.url(),
  userinfo_endpoint: z.url().optional(),
  revocation_endpoint: z.url().optional(),
  end_session_endpoint: z.url().optional(),
  id_token_signing_alg_values_supported: z.array(z.string()).optional(),
})

const tokenSchema = z.object({
  access_token: z.string().min(1),
  token_type: z.string().min(1).optional(),
  expires_in: z.number().int().positive().optional(),
  refresh_token: z.string().min(1).optional(),
  id_token: z.string().min(1).optional(),
  scope: z.string().optional(),
})

const headerSchema = z.object({
  alg: z.string().min(1),
  kid: z.string().min(1).optional(),
  typ: z.string().optional(),
})

const jwkSchema = z.object({
  kty: z.string().min(1),
  kid: z.string().min(1).optional(),
  use: z.string().optional(),
  alg: z.string().optional(),
  n: z.string().optional(),
  e: z.string().optional(),
  crv: z.string().optional(),
  x: z.string().optional(),
  y: z.string().optional(),
})

const jwksSchema = z.object({ keys: z.array(jwkSchema) })

/** Whether a decoded JSON value is a plain object. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Whether a decoded JSON value is an array of strings. */
function isStringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every(item => typeof item === 'string')
}

/** Read one optional string claim. */
function claimText(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key]
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

/** Read one optional integer claim. */
function claimInteger(record: Record<string, unknown>, key: string): number | undefined {
  const value = record[key]
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : undefined
}

/** Decode one JOSE segment as a plain JSON object. */
function decodeSegment(value: string): Record<string, unknown> | undefined {
  if (!BASE64URL.test(value)) return undefined
  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'))
    return isRecord(parsed) ? parsed : undefined
  } catch (_invalidJson) {
    // A malformed segment cannot describe a token this Host may accept.
    return undefined
  }
}

/** Decode one base64url signature. */
function decodeSignature(value: string): Buffer | undefined {
  return BASE64URL.test(value) ? Buffer.from(value, 'base64url') : undefined
}

/** Convert a validated JOSE payload into the claims this package reads. */
function claimsOf(value: Record<string, unknown>): OidcClaims {
  const sub = claimText(value, 'sub')
  if (sub === undefined) {
    throw new EnterpriseAuthError('enterprise-auth: token carries no subject', 'ID_TOKEN_INVALID')
  }
  const audValue = value.aud
  return {
    sub,
    iss: claimText(value, 'iss'),
    aud: typeof audValue === 'string' ? audValue : isStringArray(audValue) ? audValue : undefined,
    exp: claimInteger(value, 'exp'),
    iat: claimInteger(value, 'iat'),
    nonce: claimText(value, 'nonce'),
    email: claimText(value, 'email'),
    name: claimText(value, 'name'),
    dsh_instance: claimText(value, 'dsh_instance'),
  }
}

/** Whether an audience claim names one expected value. */
function audienceIncludes(aud: OidcClaims['aud'], expected: string): boolean {
  return typeof aud === 'string' ? aud === expected : aud?.includes(expected) === true
}

/** Whether one imported key can verify the declared algorithm. */
function keyMatches(key: KeyObject, algorithm: string): boolean {
  if (algorithm.startsWith('RS')) return key.asymmetricKeyType === 'rsa'
  const curve = ECDSA_CURVES[algorithm]
  return curve !== undefined
    && key.asymmetricKeyType === 'ec'
    && key.asymmetricKeyDetails?.namedCurve === curve
}

/** Verify one signature, accepting only the algorithms this package supports. */
function verifyWithKey(algorithm: string, data: Buffer, signature: Buffer, key: KeyObject): boolean {
  try {
    return algorithm.startsWith('RS')
      ? verifySignature(`RSA-SHA${algorithm.slice(2)}`, data, key, signature)
      : verifySignature(`SHA${algorithm.slice(2)}`, data, { key, dsaEncoding: 'ieee-p1363' }, signature)
  } catch (_unusableKey) {
    /* v8 ignore next 3 -- keyMatches already excludes a key Node cannot use with this algorithm. */
    return false
  }
}

/** Build the JSON Web Key Node imports from one validated JWKS entry. */
function jsonWebKeyOf(key: z.infer<typeof jwkSchema>): JsonWebKey {
  const jwk: JsonWebKey = { kty: key.kty }
  if (key.kid !== undefined) jwk.kid = key.kid
  if (key.use !== undefined) jwk.use = key.use
  if (key.alg !== undefined) jwk.alg = key.alg
  if (key.n !== undefined) jwk.n = key.n
  if (key.e !== undefined) jwk.e = key.e
  if (key.crv !== undefined) jwk.crv = key.crv
  if (key.x !== undefined) jwk.x = key.x
  if (key.y !== undefined) jwk.y = key.y
  return jwk
}

/** One issuer's discovery, signing keys, and token endpoints. */
export class OidcClient {
  private discovery: OidcDiscovery | undefined
  private discoveryAt = 0
  private discoveryPending: Promise<OidcDiscovery> | undefined
  private keys = new Map<string, KeyObject>()
  private keyList: KeyObject[] = []
  private keysAt = 0
  private keysPending: Promise<void> | undefined

  /**
   * @param config - validated deployment configuration.
   * @param now - clock used by cache and token checks; tests may replace it.
   */
  constructor(
    private readonly config: ResolvedConfig,
    private readonly now: () => number = () => Date.now(),
  ) {}

  /**
   * Read the issuer discovery document, cached for the configured lifetime.
   * @returns the validated discovery document.
   * @throws {EnterpriseAuthError} `DISCOVERY_FAILED` when the document is unavailable or names another issuer.
   */
  async discover(): Promise<OidcDiscovery> {
    const now = this.now()
    if (this.discovery !== undefined && now - this.discoveryAt < this.config.discoveryMaxAgeMs) {
      return this.discovery
    }
    if (this.discoveryPending !== undefined) return this.discoveryPending
    const pending = this.loadDiscovery().finally(() => { this.discoveryPending = undefined })
    this.discoveryPending = pending
    return pending
  }

  /**
   * Build the browser authorization URL for one started sign-in.
   * @param input - state, nonce, and PKCE challenge created by the caller.
   * @returns the absolute authorization URL.
   * @throws {EnterpriseAuthError} `DISCOVERY_FAILED` when discovery is unavailable.
   */
  async authorizationUrl(input: { readonly state: string; readonly nonce: string; readonly codeChallenge: string }): Promise<string> {
    const discovery = await this.discover()
    const url = new URL(discovery.authorizationEndpoint)
    url.searchParams.set('response_type', 'code')
    url.searchParams.set('client_id', this.config.clientId)
    url.searchParams.set('redirect_uri', this.config.redirectUri)
    url.searchParams.set('scope', this.config.scopes.join(' '))
    url.searchParams.set('state', input.state)
    url.searchParams.set('nonce', input.nonce)
    url.searchParams.set('code_challenge', input.codeChallenge)
    url.searchParams.set('code_challenge_method', 'S256')
    return url.href
  }

  /**
   * Exchange one authorization code with its PKCE verifier.
   * @param code - authorization code returned to the callback.
   * @param verifier - PKCE verifier kept by this Host.
   * @returns the validated token set.
   * @throws {EnterpriseAuthError} `TOKEN_EXCHANGE_FAILED` when the issuer rejects or misanswers the exchange.
   */
  async exchangeCode(code: string, verifier: string): Promise<OidcTokenSet> {
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: this.config.redirectUri,
      client_id: this.config.clientId,
      code_verifier: verifier,
    })
    return this.tokenRequest(body)
  }

  /**
   * Rotate one refresh token.
   * @param refreshToken - current refresh token.
   * @returns the validated token set.
   * @throws {EnterpriseAuthError} `TOKEN_EXCHANGE_FAILED` when the issuer rejects or misanswers the refresh.
   */
  async refresh(refreshToken: string): Promise<OidcTokenSet> {
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: this.config.clientId,
    })
    return this.tokenRequest(body)
  }

  /**
   * Verify one ID token and apply the deployment's nonce binding.
   * @param token - compact JWS returned by the issuer.
   * @param expected - nonce this Host sent with the authorization request.
   * @returns the verified claims.
   * @throws {EnterpriseAuthError} `ID_TOKEN_INVALID` when signature, issuer, audience, or lifetime is unacceptable.
   */
  async verifyIdToken(
    token: string,
    expected: { readonly nonce?: string },
  ): Promise<OidcClaims> {
    const payload = await this.verifyJwt(token)
    const claims = claimsOf(payload)
    const issuerUrl = claims.iss === undefined
      ? undefined
      : (() => {
        try { return new URL(claims.iss) } catch (_invalidIssuer) { return undefined }
      })()
    if (issuerUrl === undefined || normalizeIssuer(issuerUrl) !== this.config.issuer) {
      throw new EnterpriseAuthError('enterprise-auth: ID token issuer does not match', 'ID_TOKEN_INVALID')
    }
    if (!audienceIncludes(claims.aud, this.config.clientId)) {
      throw new EnterpriseAuthError('enterprise-auth: ID token audience does not name this client', 'ID_TOKEN_INVALID')
    }
    const nowSeconds = Math.floor(this.now() / 1000)
    if (claims.exp === undefined || claims.exp + this.config.clockToleranceSeconds < nowSeconds) {
      throw new EnterpriseAuthError('enterprise-auth: ID token is expired', 'ID_TOKEN_INVALID')
    }
    if (claims.iat !== undefined && claims.iat - this.config.clockToleranceSeconds > nowSeconds) {
      throw new EnterpriseAuthError('enterprise-auth: ID token was issued in the future', 'ID_TOKEN_INVALID')
    }
    if (expected.nonce !== undefined && claims.nonce !== expected.nonce) {
      throw new EnterpriseAuthError('enterprise-auth: ID token nonce does not match the sign-in', 'ID_TOKEN_INVALID')
    }
    this.assertBinding(claims)
    return claims
  }

  /**
   * Apply the Host's subject and instance binding to verified claims, including
   * claims read from UserInfo when the issuer returns no ID token.
   * @param claims - verified user claims.
   * @throws {EnterpriseAuthError} `SUBJECT_MISMATCH` or `INSTANCE_MISMATCH`.
   */
  assertBinding(claims: OidcClaims): void {
    if (!this.config.sharedHost && this.config.expectedSubject !== undefined
      && claims.sub !== this.config.expectedSubject) {
      throw new EnterpriseAuthError(
        'enterprise-auth: this account is not the user bound to this Host',
        'SUBJECT_MISMATCH',
      )
    }
    if (this.config.sharedHost || this.config.audience === undefined) return
    const instance = claims.dsh_instance
      ?? (audienceIncludes(claims.aud, this.config.audience) ? this.config.audience : undefined)
    if (instance !== this.config.audience) {
      throw new EnterpriseAuthError(
        'enterprise-auth: this token was issued for another DSH instance',
        'INSTANCE_MISMATCH',
      )
    }
  }

  /**
   * Read UserInfo claims for an access token, for issuers that omit an ID token.
   * @param accessToken - bearer token returned by the token endpoint.
   * @returns the claims; `sub` is required.
   * @throws {EnterpriseAuthError} `ID_TOKEN_INVALID` when UserInfo is unavailable or malformed.
   */
  async userInfo(accessToken: string): Promise<OidcClaims> {
    const discovery = await this.discover()
    if (discovery.userinfoEndpoint === undefined) {
      throw new EnterpriseAuthError('enterprise-auth: issuer provides neither an ID token nor UserInfo', 'ID_TOKEN_INVALID')
    }
    const response = await this.request(
      discovery.userinfoEndpoint,
      { headers: { accept: 'application/json', authorization: `Bearer ${accessToken}` } },
      'ID_TOKEN_INVALID',
    )
    if (!response.ok) {
      throw new EnterpriseAuthError('enterprise-auth: UserInfo request was rejected', 'ID_TOKEN_INVALID')
    }
    let value: unknown
    try {
      value = await response.json()
    } catch (cause) {
      throw new EnterpriseAuthError('enterprise-auth: UserInfo response is not JSON', 'ID_TOKEN_INVALID', { cause })
    }
    if (!isRecord(value)) {
      throw new EnterpriseAuthError('enterprise-auth: UserInfo response is not an object', 'ID_TOKEN_INVALID')
    }
    return claimsOf(value)
  }

  /**
   * Revoke one refresh token at the issuer, when it publishes a revocation endpoint.
   * @param token - token to revoke.
   * @returns after the best-effort request settles.
   */
  async revoke(token: string): Promise<void> {
    const discovery = await this.discover()
    if (discovery.revocationEndpoint === undefined) return
    const body = new URLSearchParams({ token, client_id: this.config.clientId })
    if (this.config.clientSecret !== undefined) body.set('client_secret', this.config.clientSecret)
    try {
      await this.request(discovery.revocationEndpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
        body,
      }, 'TOKEN_EXCHANGE_FAILED')
    } catch (_revocationFailed) {
      // Local sign-out must not depend on the issuer's revocation endpoint.
    }
  }

  /**
   * Build the browser URL that ends the issuer's own session.
   * @param input - ID token identifying the issuer session, and the registered post-logout destination.
   * @returns the absolute end-session URL, or undefined when the issuer publishes no logout endpoint.
   * @throws {EnterpriseAuthError} `DISCOVERY_FAILED` when discovery is unavailable.
   */
  async endSessionUrl(input: {
    readonly idTokenHint: string
    readonly postLogoutRedirectUri: string
  }): Promise<string | undefined> {
    const discovery = await this.discover()
    if (discovery.endSessionEndpoint === undefined) return undefined
    const url = new URL(discovery.endSessionEndpoint)
    url.searchParams.set('id_token_hint', input.idTokenHint)
    url.searchParams.set('post_logout_redirect_uri', input.postLogoutRedirectUri)
    return url.href
  }

  /** Load and validate one discovery document. */
  private async loadDiscovery(): Promise<OidcDiscovery> {
    const response = await this.request(
      `${this.config.issuer}/.well-known/openid-configuration`,
      { headers: { accept: 'application/json' } },
      'DISCOVERY_FAILED',
    )
    if (!response.ok) {
      throw new EnterpriseAuthError(
        `enterprise-auth: discovery returned HTTP ${String(response.status)}`,
        'DISCOVERY_FAILED',
      )
    }
    let value: unknown
    try {
      value = await response.json()
    } catch (cause) {
      throw new EnterpriseAuthError('enterprise-auth: discovery response is not JSON', 'DISCOVERY_FAILED', { cause })
    }
    const parsed = discoverySchema.safeParse(value)
    if (!parsed.success) {
      throw new EnterpriseAuthError('enterprise-auth: discovery response is invalid', 'DISCOVERY_FAILED', { cause: parsed.error })
    }
    const allowHttp = this.config.allowLoopbackHttp
    const issuerUrl = deploymentUrl(parsed.data.issuer, 'discovery issuer', allowHttp)
    if (normalizeIssuer(issuerUrl) !== this.config.issuer) {
      throw new EnterpriseAuthError('enterprise-auth: discovery names another issuer', 'DISCOVERY_FAILED')
    }
    const discovery: OidcDiscovery = {
      issuer: this.config.issuer,
      authorizationEndpoint: deploymentUrl(parsed.data.authorization_endpoint, 'authorization_endpoint', allowHttp).href,
      tokenEndpoint: deploymentUrl(parsed.data.token_endpoint, 'token_endpoint', allowHttp).href,
      jwksUri: deploymentUrl(parsed.data.jwks_uri, 'jwks_uri', allowHttp).href,
      userinfoEndpoint: parsed.data.userinfo_endpoint === undefined
        ? undefined
        : deploymentUrl(parsed.data.userinfo_endpoint, 'userinfo_endpoint', allowHttp).href,
      revocationEndpoint: parsed.data.revocation_endpoint === undefined
        ? undefined
        : deploymentUrl(parsed.data.revocation_endpoint, 'revocation_endpoint', allowHttp).href,
      endSessionEndpoint: parsed.data.end_session_endpoint === undefined
        ? undefined
        : deploymentUrl(parsed.data.end_session_endpoint, 'end_session_endpoint', allowHttp).href,
      signingAlgorithms: parsed.data.id_token_signing_alg_values_supported,
    }
    if (discovery.signingAlgorithms !== undefined
      && !discovery.signingAlgorithms.some(algorithm => SUPPORTED_ALGORITHMS.has(algorithm))) {
      throw new EnterpriseAuthError(
        'enterprise-auth: issuer advertises no signing algorithm this package supports',
        'DISCOVERY_FAILED',
      )
    }
    this.discovery = discovery
    this.discoveryAt = this.now()
    return discovery
  }

  /** POST one token request and validate its response. */
  private async tokenRequest(body: URLSearchParams): Promise<OidcTokenSet> {
    const discovery = await this.discover()
    if (this.config.clientSecret !== undefined) body.set('client_secret', this.config.clientSecret)
    const response = await this.request(discovery.tokenEndpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body,
    }, 'TOKEN_EXCHANGE_FAILED')
    if (!response.ok) {
      throw new EnterpriseAuthError(
        `enterprise-auth: token endpoint returned HTTP ${String(response.status)}`,
        'TOKEN_EXCHANGE_FAILED',
      )
    }
    let value: unknown
    try {
      value = await response.json()
    } catch (cause) {
      throw new EnterpriseAuthError('enterprise-auth: token response is not JSON', 'TOKEN_EXCHANGE_FAILED', { cause })
    }
    const parsed = tokenSchema.safeParse(value)
    if (!parsed.success) {
      throw new EnterpriseAuthError('enterprise-auth: token response is invalid', 'TOKEN_EXCHANGE_FAILED', { cause: parsed.error })
    }
    return {
      accessToken: parsed.data.access_token,
      refreshToken: parsed.data.refresh_token,
      idToken: parsed.data.id_token,
      tokenType: parsed.data.token_type ?? 'Bearer',
      expiresIn: parsed.data.expires_in,
      scope: parsed.data.scope,
    }
  }

  /** Fetch one URL with the deployment timeout and redirect policy. */
  private async request(
    url: string,
    init: RequestInit,
    code: EnterpriseAuthErrorCode,
  ): Promise<Response> {
    try {
      return await fetch(url, {
        ...init,
        redirect: 'error',
        signal: AbortSignal.timeout(this.config.requestTimeoutMs),
      })
    } catch (cause) {
      throw new EnterpriseAuthError(`enterprise-auth: request to ${new URL(url).origin} failed`, code, { cause })
    }
  }

  /** Verify one compact JWS against the cached key set, refreshing once for an unknown `kid`. */
  private async verifyJwt(token: string): Promise<Record<string, unknown>> {
    if (token.length > MAX_TOKEN_LENGTH) {
      throw new EnterpriseAuthError('enterprise-auth: ID token is too large', 'ID_TOKEN_INVALID')
    }
    const parts = token.split('.')
    if (parts.length !== 3) {
      throw new EnterpriseAuthError('enterprise-auth: ID token is not a compact JWS', 'ID_TOKEN_INVALID')
    }
    const [encodedHeader, encodedPayload, encodedSignature] = [
      parts[0] as string,
      parts[1] as string,
      parts[2] as string,
    ]
    const header = headerSchema.safeParse(decodeSegment(encodedHeader))
    if (!header.success || !SUPPORTED_ALGORITHMS.has(header.data.alg)) {
      throw new EnterpriseAuthError('enterprise-auth: ID token uses an unsupported algorithm', 'ID_TOKEN_INVALID')
    }
    const payload = decodeSegment(encodedPayload)
    const signature = decodeSignature(encodedSignature)
    if (payload === undefined || signature === undefined) {
      throw new EnterpriseAuthError('enterprise-auth: ID token is malformed', 'ID_TOKEN_INVALID')
    }
    await this.ensureKeys()
    let candidates = this.candidates(header.data.kid)
    if (candidates.length === 0) {
      await this.reloadKeys()
      candidates = this.candidates(header.data.kid)
    }
    const data = Buffer.from(`${encodedHeader}.${encodedPayload}`, 'utf8')
    for (const key of candidates) {
      if (keyMatches(key, header.data.alg) && verifyWithKey(header.data.alg, data, signature, key)) return payload
    }
    throw new EnterpriseAuthError('enterprise-auth: ID token signature is not valid', 'ID_TOKEN_INVALID')
  }

  /** Load keys before the first verification or after the cache expires. */
  private async ensureKeys(): Promise<void> {
    if (this.keyList.length > 0 && this.now() - this.keysAt < this.config.jwksMaxAgeMs) return
    await this.reloadKeys()
  }

  /** Reload the JSON Web Key Set, sharing one request across concurrent verifiers. */
  private reloadKeys(): Promise<void> {
    if (this.keysPending !== undefined) return this.keysPending
    const pending = this.loadKeys().finally(() => { this.keysPending = undefined })
    this.keysPending = pending
    return pending
  }

  /** Fetch and import every usable signing key. */
  private async loadKeys(): Promise<void> {
    const discovery = await this.discover()
    const response = await this.request(
      discovery.jwksUri,
      { headers: { accept: 'application/json' } },
      'JWKS_FAILED',
    )
    if (!response.ok) {
      throw new EnterpriseAuthError(`enterprise-auth: JWKS returned HTTP ${String(response.status)}`, 'JWKS_FAILED')
    }
    let value: unknown
    try {
      value = await response.json()
    } catch (cause) {
      throw new EnterpriseAuthError('enterprise-auth: JWKS response is not JSON', 'JWKS_FAILED', { cause })
    }
    const parsed = jwksSchema.safeParse(value)
    if (!parsed.success) {
      throw new EnterpriseAuthError('enterprise-auth: JWKS response is invalid', 'JWKS_FAILED', { cause: parsed.error })
    }
    const keys = new Map<string, KeyObject>()
    const list: KeyObject[] = []
    parsed.data.keys.forEach((candidate, index) => {
      if (candidate.use !== undefined && candidate.use !== 'sig') return
      if (candidate.kty !== 'RSA' && candidate.kty !== 'EC') return
      try {
        const key = createPublicKey({ key: jsonWebKeyOf(candidate), format: 'jwk' })
        keys.set(candidate.kid ?? `key-${String(index)}`, key)
        list.push(key)
      } catch (_invalidKey) {
        // A malformed key cannot verify a token; other keys in the set still can.
      }
    })
    if (list.length === 0) {
      throw new EnterpriseAuthError('enterprise-auth: JWKS contains no usable signing key', 'JWKS_FAILED')
    }
    this.keys = keys
    this.keyList = list
    this.keysAt = this.now()
  }

  /** Candidate keys for one token, selected by `kid` when the token names one. */
  private candidates(kid: string | undefined): readonly KeyObject[] {
    if (kid === undefined) return this.keyList
    const key = this.keys.get(kid)
    return key === undefined ? [] : [key]
  }
}
