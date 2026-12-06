/**
 * Validated deployment choices of the private-deployment OIDC integration.
 * @module @deepseek-ai/dsh-enterprise-auth/src/config
 */
import Schema from '@deepseek-ai/schemastery'
import { credentialRef, type CredentialRef } from '@deepseek-ai/dsh-credentials'
import { EnterpriseAuthError } from './errors.ts'

/** Raw plugin configuration as the Loader supplies it. */
export interface Config {
  /** OIDC issuer identifier, for example `https://auth.example.com`. */
  readonly issuer: string
  /** OAuth client id registered for this DSH Host. */
  readonly clientId: string
  /** Confidential-client secret; omit for a public client that uses PKCE alone. */
  readonly clientSecret?: string
  /** Absolute callback URL registered with the issuer, for example `https://dsh-alice.example.com/auth/callback`. */
  readonly redirectUri: string
  /** Requested scopes; `openid` is required. */
  readonly scopes?: string[]
  /** Expected `dsh_instance` claim, normally `dsh:<instanceId>`. Required unless `sharedHost` is true. */
  readonly audience?: string
  /** Expected subject of the user bound to this Host. Required unless `sharedHost` is true. */
  readonly expectedSubject?: string
  /** Accept any verified subject and instance; only for a Host intentionally shared by a trusted team. */
  readonly sharedHost?: boolean
  /** Session cookie name; defaults to `__Host-dsh_session` over HTTPS and `dsh_session` over loopback HTTP. */
  readonly cookieName?: string
  /** Absolute browser-session lifetime in days. */
  readonly cookieMaxAgeDays?: number
  /** Lifetime of one pending authorization request in seconds. */
  readonly stateMaxAgeSeconds?: number
  /** Allowed clock skew when validating ID-token timestamps, in seconds. */
  readonly clockToleranceSeconds?: number
  /** Deadline of one discovery, JWKS, or token request in milliseconds. */
  readonly requestTimeoutMs?: number
  /** How long a discovery document stays cached, in milliseconds. */
  readonly discoveryMaxAgeMs?: number
  /** How long a JSON Web Key Set stays cached, in milliseconds. */
  readonly jwksMaxAgeMs?: number
  /** Permit plain HTTP for loopback development issuers and redirect URIs. */
  readonly allowLoopbackHttp?: boolean
  /** Credential reference that receives the current access token for the private LLM gateway. */
  readonly inferenceCredential?: string
  /** Absolute same-origin URL opened after local or federated logout; defaults to `/`. */
  readonly postLogoutRedirectUri?: string
}

/** Validated configuration with parsed URLs and normalized durations. */
export interface ResolvedConfig {
  /** Normalized issuer identifier used in discovery and `iss` checks. */
  readonly issuer: string
  /** OAuth client id. */
  readonly clientId: string
  /** Confidential-client secret, absent for a public client. */
  readonly clientSecret: string | undefined
  /** Normalized absolute callback URL. */
  readonly redirectUri: string
  /** Callback path registered on the Host web server. */
  readonly redirectPath: string
  /** Authority every session and pending sign-in is bound to. */
  readonly authority: string
  /** Whether the Host serves HTTPS for this deployment. */
  readonly secure: boolean
  /** Requested scopes. */
  readonly scopes: readonly string[]
  /** Expected `dsh_instance` claim, absent only for a shared Host. */
  readonly audience: string | undefined
  /** Expected subject, absent only for a shared Host. */
  readonly expectedSubject: string | undefined
  /** Whether any verified subject may use this Host. */
  readonly sharedHost: boolean
  /** Session cookie name. */
  readonly cookieName: string
  /** Absolute browser-session lifetime in milliseconds. */
  readonly cookieMaxAgeMs: number
  /** Pending authorization lifetime in milliseconds. */
  readonly stateMaxAgeMs: number
  /** Allowed clock skew in seconds. */
  readonly clockToleranceSeconds: number
  /** Deadline of one HTTP request in milliseconds. */
  readonly requestTimeoutMs: number
  /** Discovery cache lifetime in milliseconds. */
  readonly discoveryMaxAgeMs: number
  /** JWKS cache lifetime in milliseconds. */
  readonly jwksMaxAgeMs: number
  /** Whether plain HTTP is accepted on loopback. */
  readonly allowLoopbackHttp: boolean
  /** Credential reference receiving the current access token, when configured. */
  readonly inferenceCredential: CredentialRef | undefined
  /** Same-origin URL opened after logout. */
  readonly postLogoutRedirectUri: string
}

/** Configuration schema validated by the Loader and by `resolveConfig`. */
export const Config: Schema<Config> = Schema.object({
  issuer: Schema.string().required(),
  clientId: Schema.string().required(),
  clientSecret: Schema.string().role('secret'),
  redirectUri: Schema.string().required(),
  scopes: Schema.array(Schema.string()).default(['openid', 'profile', 'email']),
  audience: Schema.string(),
  expectedSubject: Schema.string(),
  sharedHost: Schema.boolean().default(false),
  cookieName: Schema.string(),
  cookieMaxAgeDays: Schema.number().min(1).max(365).default(7),
  stateMaxAgeSeconds: Schema.number().min(60).max(3600).default(600),
  clockToleranceSeconds: Schema.number().min(0).max(300).default(30),
  requestTimeoutMs: Schema.number().min(1_000).max(60_000).default(10_000),
  discoveryMaxAgeMs: Schema.number().min(1_000).max(3_600_000).default(600_000),
  jwksMaxAgeMs: Schema.number().min(1_000).max(3_600_000).default(600_000),
  allowLoopbackHttp: Schema.boolean().default(false),
  inferenceCredential: Schema.string(),
  postLogoutRedirectUri: Schema.string(),
})

/** Whether a hostname names the local machine. */
function isLoopbackHostname(hostname: string): boolean {
  const host = hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname
  return host === 'localhost' || host === '::1' || host === '0:0:0:0:0:0:0:1' || /^127\./u.test(host)
}

/**
 * Parse one absolute HTTP(S) URL, rejecting credentials, query, and fragment.
 * @param value - candidate URL.
 * @param field - configuration field named in the failure.
 * @param allowLoopbackHttp - whether plain HTTP is accepted on loopback.
 * @returns the parsed URL.
 */
export function deploymentUrl(value: string, field: string, allowLoopbackHttp: boolean): URL {
  let url: URL
  try {
    url = new URL(value)
  } catch (cause) {
    throw new EnterpriseAuthError(`enterprise-auth: ${field} must be an absolute HTTP(S) URL`, 'CONFIG_INVALID', { cause })
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new EnterpriseAuthError(`enterprise-auth: ${field} must use http or https`, 'CONFIG_INVALID')
  }
  if (url.username !== '' || url.password !== '' || url.search !== '' || url.hash !== '') {
    throw new EnterpriseAuthError(`enterprise-auth: ${field} must not carry credentials, query, or fragment`, 'CONFIG_INVALID')
  }
  if (url.protocol === 'http:' && !(allowLoopbackHttp && isLoopbackHostname(url.hostname))) {
    throw new EnterpriseAuthError(
      `enterprise-auth: ${field} must use https unless allowLoopbackHttp permits a loopback development URL`,
      'CONFIG_INVALID',
    )
  }
  return url
}

/**
 * Issuer identifier without a trailing slash; discovery appends its well-known path.
 * @param url - parsed issuer URL.
 * @returns the normalized issuer identifier.
 */
export function normalizeIssuer(url: URL): string {
  return `${url.origin}${url.pathname.replace(/\/+$/u, '')}`
}

/**
 * Parse and validate the raw plugin configuration.
 * @param config - raw plugin configuration.
 * @returns validated configuration with parsed URLs and durations.
 */
export function resolveConfig(config: Config): ResolvedConfig {
  const allowLoopbackHttp = config.allowLoopbackHttp ?? false
  const issuerUrl = deploymentUrl(config.issuer, 'issuer', allowLoopbackHttp)
  const issuer = normalizeIssuer(issuerUrl)
  const redirect = deploymentUrl(config.redirectUri, 'redirectUri', allowLoopbackHttp)
  if (redirect.pathname === '/' || redirect.pathname === '/auth/login' || redirect.pathname === '/auth/logout') {
    throw new EnterpriseAuthError(
      'enterprise-auth: redirectUri must name a dedicated callback path such as /auth/callback',
      'CONFIG_INVALID',
    )
  }
  const secure = redirect.protocol === 'https:'
  const cookieName = config.cookieName ?? (secure ? '__Host-dsh_session' : 'dsh_session')
  if (cookieName.startsWith('__Host-') && !secure) {
    throw new EnterpriseAuthError(
      'enterprise-auth: a __Host- cookie requires an HTTPS redirectUri',
      'CONFIG_INVALID',
    )
  }
  if (secure && !cookieName.startsWith('__Host-')) {
    throw new EnterpriseAuthError(
      'enterprise-auth: an HTTPS deployment must use a __Host- session cookie name',
      'CONFIG_INVALID',
    )
  }
  const scopes = [...new Set(config.scopes ?? ['openid', 'profile', 'email'])]
  if (!scopes.includes('openid')) {
    throw new EnterpriseAuthError('enterprise-auth: scopes must include openid', 'CONFIG_INVALID')
  }
  const sharedHost = config.sharedHost ?? false
  if (!sharedHost && (config.expectedSubject === undefined || config.expectedSubject.length === 0)) {
    throw new EnterpriseAuthError(
      'enterprise-auth: expectedSubject is required unless sharedHost is true',
      'CONFIG_INVALID',
    )
  }
  if (!sharedHost && (config.audience === undefined || config.audience.length === 0)) {
    throw new EnterpriseAuthError(
      'enterprise-auth: audience is required unless sharedHost is true',
      'CONFIG_INVALID',
    )
  }
  let inferenceCredential: CredentialRef | undefined
  if (config.inferenceCredential !== undefined) {
    try {
      inferenceCredential = credentialRef(config.inferenceCredential)
    } catch (cause) {
      throw new EnterpriseAuthError(
        'enterprise-auth: inferenceCredential must be a POSIX environment-variable name',
        'CONFIG_INVALID',
        { cause },
      )
    }
  }
  const postLogout = config.postLogoutRedirectUri === undefined
    ? '/'
    : deploymentUrl(config.postLogoutRedirectUri, 'postLogoutRedirectUri', allowLoopbackHttp).href
  if (config.postLogoutRedirectUri !== undefined && new URL(postLogout).origin !== redirect.origin) {
    throw new EnterpriseAuthError(
      'enterprise-auth: postLogoutRedirectUri must share the redirectUri origin',
      'CONFIG_INVALID',
    )
  }
  return {
    issuer,
    clientId: config.clientId,
    clientSecret: config.clientSecret,
    redirectUri: redirect.href,
    redirectPath: redirect.pathname,
    authority: redirect.origin,
    secure,
    scopes,
    audience: config.audience,
    expectedSubject: config.expectedSubject,
    sharedHost,
    cookieName,
    cookieMaxAgeMs: (config.cookieMaxAgeDays ?? 7) * 24 * 60 * 60 * 1000,
    stateMaxAgeMs: (config.stateMaxAgeSeconds ?? 600) * 1000,
    clockToleranceSeconds: config.clockToleranceSeconds ?? 30,
    requestTimeoutMs: config.requestTimeoutMs ?? 10_000,
    discoveryMaxAgeMs: config.discoveryMaxAgeMs ?? 600_000,
    jwksMaxAgeMs: config.jwksMaxAgeMs ?? 600_000,
    allowLoopbackHttp,
    inferenceCredential,
    postLogoutRedirectUri: postLogout,
  }
}
