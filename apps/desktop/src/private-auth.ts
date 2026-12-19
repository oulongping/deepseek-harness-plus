/** Private OIDC sign-in declared by the Desktop profile or its bundled composition. */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

/** Installation-owned bundle that carries the Desktop private sign-in composition. */
export const DESKTOP_PRIVATE_AUTH_BUNDLE = '@deepseek-ai/dsh-desktop-private-auth'

/** Origin whose enterprise-auth callback authenticates the Desktop Host. */
export interface DesktopPrivateAuth {
  /** Host origin, for example `http://localhost:3090`. */
  readonly origin: string
  /**
   * Origin of the configured OpenID Connect issuer, when its value parses. Signing out loads the issuer's
   * end-session URL through the session cookie jar, and that URL lives on this origin rather than the Host's.
   */
  readonly issuer?: string
}

/** What one Loader patch says about private sign-in. */
export type DesktopPrivateAuthInspection =
  | { readonly kind: 'absent' }
  | { readonly kind: 'disabled' }
  | { readonly kind: 'configured'; readonly origin: string; readonly issuer?: string }

/** Cookie fields needed to build one Host request header. */
export interface PrivateAuthCookie {
  readonly name: string
  readonly value: string
}

/** Entry markers of a patch file: a top-level YAML sequence of Loader patches. */
function patchEntries(text: string): string[] {
  return text.split(/\n(?=- )/u)
}

/**
 * Locate the bundled private sign-in patch inside the Desktop runtime.
 * @param runtimeDsh - materialized dsh runtime directory from the Desktop release.
 * @returns absolute path of the bundle patch; it may be absent in an official build.
 */
export function desktopPrivateAuthBundlePatch(runtimeDsh: string): string {
  return join(runtimeDsh, 'node_modules', '@deepseek-ai', 'dsh-desktop-private-auth', 'cordis.patch.yml')
}

/**
 * Read one patch text's enterprise-auth decision.
 * @param text - Loader patch YAML text.
 * @returns the configured origin, an explicit disable, or no enterprise-auth entry.
 */
export function inspectDesktopPrivateAuthPatch(text: string): DesktopPrivateAuthInspection {
  for (const entry of patchEntries(text)) {
    if (!/name:\s*['"]?@deepseek-ai\/dsh-enterprise-auth['"]?\s*(?:#.*)?$/mu.test(entry)) continue
    if (/^\s*disabled:\s*true\s*(?:#.*)?$/mu.test(entry)) return { kind: 'disabled' }
    const redirect = /redirectUri:\s*['"]?([^'"\s#]+)['"]?\s*(?:#.*)?$/mu.exec(entry)?.[1]
    if (redirect === undefined) continue
    const url = new URL(redirect)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error('desktop private auth: redirectUri must use http or https')
    }
    if (url.port === '') throw new Error('desktop private auth: redirectUri must name a fixed port')
    const issuer = issuerOrigin(entry)
    return issuer === undefined
      ? { kind: 'configured', origin: url.origin }
      : { kind: 'configured', origin: url.origin, issuer }
  }
  return { kind: 'absent' }
}

/**
 * Read the entry's issuer origin.
 * @param entry - the Loader patch entry that configures enterprise-auth.
 * @returns the issuer's origin, or undefined when the value is absent or not an http(s) URL.
 */
function issuerOrigin(entry: string): string | undefined {
  const issuer = /issuer:\s*['"]?([^'"\s#]+)['"]?\s*(?:#.*)?$/mu.exec(entry)?.[1]
  if (issuer === undefined) return undefined
  try {
    const url = new URL(issuer)
    // Certificate and scheme validation belongs to enterprise-auth on the Host; the shell only needs the origin.
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : undefined
  } catch (_unparsableIssuer) {
    return undefined
  }
}

/** Read one patch file, treating an absent path as no patch layer. */
async function readPatchFile(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    // ENOTDIR covers a packaged path whose parent entry is a file, which no bundle patch can occupy.
    if (code === 'ENOENT' || code === 'ENOTDIR') return undefined
    throw error
  }
}

/**
 * Resolve private sign-in from the user profile first, then the bundled composition.
 * A profile entry, including an explicit disable, owns the decision; otherwise the
 * installation-owned bundle supplies the shipped defaults.
 * @param profileDir - Desktop profile directory owning `cordis.patch.yml`.
 * @param bundlePatch - path of the bundled private sign-in patch, when shipped.
 * @returns configured Host origin, or undefined when official sign-in stays in force.
 */
export async function readDesktopPrivateAuth(
  profileDir: string,
  bundlePatch?: string,
): Promise<DesktopPrivateAuth | undefined> {
  const profile = await readPatchFile(join(profileDir, 'cordis.patch.yml'))
  if (profile !== undefined) {
    const inspection = inspectDesktopPrivateAuthPatch(profile)
    if (inspection.kind === 'configured') return configured(inspection)
    if (inspection.kind === 'disabled') return undefined
  }
  if (bundlePatch === undefined) return undefined
  const bundled = await readPatchFile(bundlePatch)
  if (bundled === undefined) return undefined
  const inspection = inspectDesktopPrivateAuthPatch(bundled)
  return inspection.kind === 'configured' ? configured(inspection) : undefined
}

/**
 * Carry an inspection's origins into the shell's private-auth record.
 * @param inspection - a configured patch inspection.
 * @returns the Host origin plus the issuer origin when the patch named one.
 */
function configured(inspection: { readonly origin: string; readonly issuer?: string }): DesktopPrivateAuth {
  return inspection.issuer === undefined
    ? { origin: inspection.origin }
    : { origin: inspection.origin, issuer: inspection.issuer }
}

/**
 * Build one Cookie header from the Electron cookie jar entries that apply to the Host origin.
 * @param cookies - cookie jar entries read for the Host origin.
 * @returns the header value, or undefined when the jar holds no usable cookie.
 */
export function privateAuthCookieHeader(cookies: readonly PrivateAuthCookie[]): string | undefined {
  const parts = cookies.filter(cookie => cookie.value !== '').map(cookie => `${cookie.name}=${cookie.value}`)
  return parts.length === 0 ? undefined : parts.join('; ')
}

/** Result of checking one private-auth cookie against the Host current-user route. */
export type PrivateAuthSessionProbe = 'live' | 'unauthenticated' | 'unavailable'

/**
 * Ask the Host whether one Cookie header carries a live private-auth session,
 * distinguishing an explicit rejection from a Host that cannot answer.
 * @param origin - Host origin whose `/auth/me` route answers the question.
 * @param cookie - Cookie header built from the Electron cookie jar or forwarded credentials.
 * @param send - HTTP client for the Host request.
 * @returns `live` when accepted, `unauthenticated` on an explicit 401, or `unavailable` when the Host cannot answer.
 */
export async function probePrivateAuthSession(
  origin: string,
  cookie: string,
  send: (input: string, init: RequestInit) => Promise<Response> = fetch,
): Promise<PrivateAuthSessionProbe> {
  try {
    const response = await send(new URL('/auth/me', origin).href, {
      headers: { cookie },
      redirect: 'error',
      signal: AbortSignal.timeout(5_000),
    })
    await response.body?.cancel()
    if (response.ok) return 'live'
    return response.status === 401 ? 'unauthenticated' : 'unavailable'
  } catch (_unreachableOrRejected) {
    // A Host that has not bound its fixed port yet cannot answer; neither sign-in nor fallback is proven.
    return 'unavailable'
  }
}

/**
 * Ask the Host whether one Cookie header carries a live private-auth session.
 * @param origin - Host origin whose `/auth/me` route answers the question.
 * @param cookie - Cookie header built from the Electron cookie jar.
 * @param send - HTTP client for the Host request.
 * @returns true only for a live session bound to this Host.
 */
export async function validatePrivateAuthSession(
  origin: string,
  cookie: string,
  send: (input: string, init: RequestInit) => Promise<Response> = fetch,
): Promise<boolean> {
  return await probePrivateAuthSession(origin, cookie, send) === 'live'
}

/**
 * Decide whether the active Host cookie should fall back to the Desktop credential.
 * Only an explicit unauthenticated answer replaces an enterprise cookie, so a Host
 * that is merely unreachable keeps its current credentials.
 * @param origin - Host origin whose `/auth/me` route answers the question.
 * @param currentCookie - Cookie header currently forwarded to the Host.
 * @param desktopCookie - Desktop-private credential that admits the local workspace.
 * @param send - HTTP client for the Host request.
 * @returns true when the Host explicitly rejects a non-desktop cookie.
 */
export async function shouldFallbackPrivateAuthSession(
  origin: string,
  currentCookie: string,
  desktopCookie: string,
  send: (input: string, init: RequestInit) => Promise<Response> = fetch,
): Promise<boolean> {
  if (currentCookie === desktopCookie) return false
  return await probePrivateAuthSession(origin, currentCookie, send) === 'unauthenticated'
}

/**
 * Retry the current-user check while a restored Host session becomes visible after launch.
 * @param origin - Host origin whose `/auth/me` route answers the question.
 * @param cookie - Cookie header built from the Electron cookie jar.
 * @param send - HTTP client for the Host request.
 * @param attempts - maximum checks before giving up.
 * @param delayMs - wait between failed checks.
 * @returns true once the Host accepts the cookie within the attempts.
 */
export async function waitForPrivateAuthSession(
  origin: string,
  cookie: string,
  send: (input: string, init: RequestInit) => Promise<Response> = fetch,
  attempts = 5,
  delayMs = 200,
): Promise<boolean> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (await validatePrivateAuthSession(origin, cookie, send)) return true
    if (attempt + 1 < attempts) await new Promise(resolve => setTimeout(resolve, delayMs))
  }
  return false
}

/** Shell clients used while ending a deployment sign-in session. */
export interface DesktopPrivateAuthSignOutOptions {
  /** Configured Host origin and optional issuer origin. */
  readonly auth: DesktopPrivateAuth
  /** Host origin currently serving the workspace; absent when the Host is stopped. */
  readonly hostUrl: string | undefined
  /** Cookie header forwarded to the Host for the logout request. */
  readonly hostCookie: string | undefined
  /** HTTP client for the Host logout request. */
  readonly send: (input: string, init: RequestInit) => Promise<Response>
  /** Session-bound client carrying the issuer's browser cookie jar. */
  readonly sendInSession: (input: string, init: RequestInit) => Promise<Response>
  /** Read deployment cookies applicable to one origin. */
  readonly cookiesFor: (origin: string) => Promise<readonly PrivateAuthCookie[]>
  /** Remove one deployment cookie from the shell's cookie jar. */
  readonly removeCookie: (origin: string, name: string) => Promise<void>
  /** Report a non-fatal sign-out failure. */
  readonly warn: (message: string, error: unknown) => void
}

/**
 * End the Host and issuer deployment sessions and clear the deployment cookies.
 * The Desktop credential stays in place so the workspace remains admitted until sign-in restarts.
 * @param options - Origin, Host credentials, and shell cookie clients.
 * @returns completion after the logout request, issuer end-session, and cookie cleanup attempts finish.
 */
export async function signOutDesktopPrivateAuth(options: DesktopPrivateAuthSignOutOptions): Promise<void> {
  const { auth, hostUrl, hostCookie, warn } = options
  if (hostUrl !== undefined) {
    try {
      const response = await options.send(new URL('/auth/logout', hostUrl).href, {
        method: 'POST',
        headers: hostCookie === undefined ? {} : { cookie: hostCookie },
        redirect: 'manual',
      })
      await response.body?.cancel()
      const location = response.headers.get('location')
      // The Host answers with the issuer's end-session URL when the deployment can end its own
      // session too; load it through this session's cookie jar before clearing the cookies. That URL
      // lives on the issuer's origin, not the Host's, and leaving the issuer's browser session alive
      // would let the next /auth/login sign the same person straight back in.
      if (location !== null) {
        const endSession = new URL(location, hostUrl)
        const endsDeploymentSession = endSession.origin === auth.origin
          || (auth.issuer !== undefined && endSession.origin === auth.issuer)
        if (endsDeploymentSession && (endSession.protocol === 'http:' || endSession.protocol === 'https:')) {
          try {
            // Electron's session fetch rejects a Redirect was cancelled error under `manual`, and the
            // issuer answers this URL with a redirect to the registered post-logout URL, so follow it:
            // the end-session response itself carries the cookie that ends the issuer's browser session.
            const ended = await options.sendInSession(endSession.href, { redirect: 'follow' })
            await ended.body?.cancel()
          } catch (error) {
            // The local cookie clear below still signs this Desktop shell out.
            warn('desktop private auth: ending the issuer session failed', error)
          }
        }
      }
    } catch (error) {
      // The local cookie clear below still ends the deployment session when the Host is unreachable.
      warn('desktop private auth: sign-out request failed', error)
    }
  }
  // End only the deployment session. The Desktop credential keeps the workspace admitted,
  // so the sidebar shows its signed-out state instead of opening sign-in.
  const cookies = await options.cookiesFor(auth.origin)
  await Promise.all(cookies.map(cookie =>
    options.removeCookie(auth.origin, cookie.name).catch((error: unknown) => {
      warn('desktop private auth: clearing a session cookie failed', error)
    })))
}
