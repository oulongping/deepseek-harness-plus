/**
 * Browser-side OpenID Connect client for the admin console.
 *
 * The console is a public client: it uses authorization code with PKCE and keeps no client
 * secret. Tokens live in sessionStorage for this tab only; a production hardening step would
 * move them behind a same-origin backend-for-frontend.
 */

import { ref } from 'vue'

const ISSUER = stripTrailingSlash(String(import.meta.env.VITE_OIDC_ISSUER ?? 'http://localhost:8080'))
const CLIENT_ID = String(import.meta.env.VITE_ADMIN_CLIENT_ID ?? 'dsh-admin')
const REDIRECT_URI = String(import.meta.env.VITE_REDIRECT_URI ?? `${window.location.origin}/callback`)
const SCOPE = 'openid profile admin'

const TOKEN_KEY = 'dsh.auth.tokens'
const PENDING_KEY = 'dsh.auth.pending'

/** Increments whenever the stored token set changes so reactive readers can refresh. */
export const tokenRevision = ref(0)

interface DiscoveryDocument {
  issuer: string
  authorization_endpoint: string
  token_endpoint: string
  end_session_endpoint?: string
}

interface PendingAuthorization {
  state: string
  nonce: string
  codeVerifier: string
  returnTo: string
}

export interface IdTokenClaims {
  sub?: string
  name?: string
  preferred_username?: string
  email?: string
  roles?: string[]
  [claim: string]: unknown
}

export interface TokenSet {
  accessToken: string
  refreshToken: string | null
  idToken: string | null
  expiresAt: number
  claims: IdTokenClaims
}

let discoveryPromise: Promise<DiscoveryDocument> | null = null
let refreshPromise: Promise<TokenSet | null> | null = null
let redirectingToLogin = false

/**
 * Reads and caches the issuer discovery document.
 *
 * @returns discovery metadata
 */
export function discover(): Promise<DiscoveryDocument> {
  if (!discoveryPromise) {
    discoveryPromise = loadDiscovery().catch((error: unknown) => {
      discoveryPromise = null
      throw error
    })
  }
  return discoveryPromise
}

async function loadDiscovery(): Promise<DiscoveryDocument> {
  let response: Response
  try {
    response = await fetch(`${ISSUER}/.well-known/openid-configuration`, {
      headers: { Accept: 'application/json' },
    })
  } catch {
    throw new Error('无法连接认证服务，请检查网络或服务地址')
  }
  if (!response.ok) {
    throw new Error(`无法读取认证服务发现文档（HTTP ${response.status}）`)
  }
  const document = (await response.json()) as DiscoveryDocument
  if (stripTrailingSlash(document.issuer) !== ISSUER) {
    throw new Error('认证服务发现文档的 issuer 与配置不一致')
  }
  return document
}

/**
 * Starts an authorization-code flow with PKCE and navigates to the issuer.
 *
 * @param returnTo same-origin path to open after sign-in
 */
export async function startLogin(returnTo = '/overview'): Promise<void> {
  const document = await discover()
  const pending: PendingAuthorization = {
    state: randomString(),
    nonce: randomString(),
    codeVerifier: randomString(48),
    returnTo: safeReturnTo(returnTo),
  }
  sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending))

  const url = new URL(document.authorization_endpoint)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('client_id', CLIENT_ID)
  url.searchParams.set('redirect_uri', REDIRECT_URI)
  url.searchParams.set('scope', SCOPE)
  url.searchParams.set('state', pending.state)
  url.searchParams.set('nonce', pending.nonce)
  url.searchParams.set('code_challenge', await s256(pending.codeVerifier))
  url.searchParams.set('code_challenge_method', 'S256')
  window.location.assign(url.toString())
}

/**
 * Completes the callback: validates state, exchanges the code, and stores the tokens.
 *
 * @param search the callback URL's query string, including the leading {@code ?}
 * @returns the same-origin path that requested sign-in
 */
export async function completeLogin(search: string): Promise<string> {
  const params = new URLSearchParams(search)
  const error = params.get('error')
  if (error) {
    throw new Error(params.get('error_description') ?? error)
  }
  const code = params.get('code')
  const state = params.get('state')
  if (!code || !state) {
    throw new Error('回调缺少授权码或 state')
  }

  const raw = sessionStorage.getItem(PENDING_KEY)
  if (!raw) {
    throw new Error('未找到本地登录上下文，请重新登录')
  }
  sessionStorage.removeItem(PENDING_KEY)
  const pending = JSON.parse(raw) as PendingAuthorization
  if (state !== pending.state) {
    throw new Error('state 校验失败，请重新登录')
  }

  const document = await discover()
  const tokens = await requestTokens(document.token_endpoint, {
    grant_type: 'authorization_code',
    code,
    redirect_uri: REDIRECT_URI,
    client_id: CLIENT_ID,
    code_verifier: pending.codeVerifier,
  })
  if (pending.nonce !== '' && tokens.claims.nonce !== pending.nonce) {
    throw new Error('登录校验失败，请重新登录')
  }
  writeTokens(tokens)
  return safeReturnTo(pending.returnTo)
}

/**
 * Returns a usable access token, refreshing shortly before expiry.
 *
 * @returns access token or {@code null} when the browser has no valid session
 */
export async function getAccessToken(): Promise<string | null> {
  const tokens = readTokens()
  if (!tokens) {
    return null
  }
  if (tokens.expiresAt - Date.now() > 60_000) {
    return tokens.accessToken
  }
  if (!tokens.refreshToken) {
    writeTokens(null)
    return null
  }
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const next = await refresh(tokens)
        writeTokens(next)
        return next
      } catch {
        writeTokens(null)
        return null
      } finally {
        refreshPromise = null
      }
    })()
  }
  const next = await refreshPromise
  return next?.accessToken ?? null
}

/**
 * Returns the current ID-token claims without exposing tokens.
 *
 * @returns claims, or {@code null} when signed out
 */
export function currentClaims(): IdTokenClaims | null {
  return readTokens()?.claims ?? null
}

/**
 * Clears local tokens and ends the issuer session when it supports RP-initiated logout.
 *
 * The issuer rejects an expired {@code id_token_hint}, so an available refresh token is rotated
 * once first; the refreshed ID token is the hint the end-session endpoint accepts.
 */
export async function logout(): Promise<void> {
  const current = readTokens()
  if (current?.refreshToken) {
    try {
      writeTokens(await refresh(current))
    } catch {
      // Keep the stored session; the issuer may still accept its current ID token.
    }
  }
  const tokens = readTokens()
  writeTokens(null)
  try {
    const document = await discover()
    if (tokens?.idToken && document.end_session_endpoint) {
      const url = new URL(document.end_session_endpoint)
      url.searchParams.set('id_token_hint', tokens.idToken)
      url.searchParams.set('post_logout_redirect_uri', `${window.location.origin}/`)
      window.location.assign(url.toString())
      return
    }
  } catch {
    // Fall through to the local home page when discovery or logout is unavailable.
  }
  window.location.assign('/')
}

/**
 * Discards the rejected session and navigates to the local login route, which starts a fresh
 * authorization flow once. Repeated calls while the navigation is pending are ignored.
 *
 * @param returnTo same-origin path to restore after sign-in
 */
export function redirectToLogin(returnTo?: string): void {
  // Parallel API calls can each observe the same expired session; one navigation wins so the
  // browser does not restart the page repeatedly while it is leaving.
  if (redirectingToLogin) return
  redirectingToLogin = true
  // The login route resumes the requested page whenever a token exists; a rejected token must
  // be discarded or the two routes would keep redirecting to each other.
  writeTokens(null)
  const target = safeReturnTo(returnTo ?? window.location.pathname + window.location.search)
  window.location.replace(`/login?returnTo=${encodeURIComponent(target)}`)
}

async function refresh(current: TokenSet): Promise<TokenSet> {
  const document = await discover()
  const next = await requestTokens(document.token_endpoint, {
    grant_type: 'refresh_token',
    refresh_token: current.refreshToken ?? '',
    client_id: CLIENT_ID,
  })
  if (!next.refreshToken) {
    next.refreshToken = current.refreshToken
  }
  if (!next.idToken) {
    next.claims = current.claims
  }
  return next
}

async function requestTokens(
  endpoint: string,
  params: Record<string, string>,
): Promise<TokenSet> {
  let response: Response
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params).toString(),
    })
  } catch {
    throw new Error('无法连接认证服务，请检查网络或服务地址')
  }
  if (!response.ok) {
    let detail = ''
    try {
      const failure = (await response.json()) as { error?: string; error_description?: string }
      detail = failure.error_description ?? failure.error ?? ''
    } catch {
      // Error bodies are optional; keep the status-only message.
    }
    throw new Error(`令牌请求失败（HTTP ${response.status}${detail ? `：${detail}` : ''}）`)
  }
  const payload = (await response.json()) as {
    access_token: string
    refresh_token?: string
    id_token?: string
    expires_in?: number
  }
  return {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token ?? null,
    idToken: payload.id_token ?? null,
    expiresAt: Date.now() + (payload.expires_in ?? 900) * 1000,
    claims: payload.id_token ? decodeJwtClaims(payload.id_token) : {},
  }
}

function readTokens(): TokenSet | null {
  const raw = sessionStorage.getItem(TOKEN_KEY)
  if (!raw) {
    return null
  }
  try {
    return JSON.parse(raw) as TokenSet
  } catch {
    sessionStorage.removeItem(TOKEN_KEY)
    return null
  }
}

function writeTokens(tokens: TokenSet | null): void {
  if (tokens) {
    sessionStorage.setItem(TOKEN_KEY, JSON.stringify(tokens))
  } else {
    sessionStorage.removeItem(TOKEN_KEY)
  }
  tokenRevision.value += 1
}

function decodeJwtClaims(token: string): IdTokenClaims {
  const segment = token.split('.')[1]
  if (!segment) {
    return {}
  }
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=')
  try {
    const json = new TextDecoder().decode(
      Uint8Array.from(atob(padded), (character) => character.charCodeAt(0)),
    )
    return JSON.parse(json) as IdTokenClaims
  } catch {
    return {}
  }
}

function randomString(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength)
  crypto.getRandomValues(bytes)
  return base64Url(bytes)
}

async function s256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return base64Url(new Uint8Array(digest))
}

function base64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) {
    binary += String.fromCharCode(byte)
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function safeReturnTo(value: string): string {
  return value.startsWith('/') && !value.startsWith('//') ? value : '/overview'
}

function stripTrailingSlash(value: string): string {
  return value.replace(/\/+$/, '')
}
