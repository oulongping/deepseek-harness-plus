/**
 * Render the deployment rows of both private bundles from `auth-service/.env`.
 *
 * The issuer, client credentials, callback URLs, session lifetime, and the
 * instance binding reach three processes: the account service, the Web Host,
 * and the packaged Desktop client. The account service reads `.env` through
 * Compose, but both DSH bundles need literal YAML, so `.env` is the single
 * source and this script owns the marked block in each patch file. `--check`
 * reports a stale block without writing, for a gate.
 *
 * Usage: pnpm enterprise:deploy [--check]
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseEnv } from 'node:util'

const root = resolve(import.meta.dirname, '../..')
const ENV_FILE = 'auth-service/.env'
const BEGIN = '# BEGIN generated deployment rows'
const END = '# END generated deployment rows'

/** `.env` names every deployment row is derived from. */
const REQUIRED = [
  'AUTH_ISSUER',
  'DSH_OIDC_CLIENT_ID',
  'DSH_OIDC_CLIENT_SECRET',
  'DSH_WEB_URL',
  'DSH_DESKTOP_URL',
  'DSH_INSTANCE',
  'DSH_EXPECTED_SUBJECT',
  'ADMIN_CONSOLE_URL',
] as const

/** Which bundle a block is rendered for. */
type TargetKind = 'web' | 'desktop'

/** How generated rows bind a Host to an account. */
type Binding =
  | { readonly sharedHost: true }
  | { readonly sharedHost: false; readonly instance: string; readonly subject: string }

/** Deployment values resolved from `.env`. */
interface Deployment {
  /** Issuer origin, without a trailing slash. */
  readonly issuer: string
  /** OAuth client id registered for the confidential Web Host. */
  readonly clientId: string
  /** Confidential-client secret for the Web Host. */
  readonly clientSecret: string
  /** OAuth client id registered for the public Desktop client using PKCE. */
  readonly desktopClientId: string
  /** Account binding of every generated Host. */
  readonly binding: Binding
  /** Web Host callback, derived from `DSH_WEB_URL`. */
  readonly webRedirectUri: string
  /** Desktop Host callback, derived from `DSH_DESKTOP_URL`. */
  readonly desktopRedirectUri: string
  /** Admin console origin, from `ADMIN_CONSOLE_URL`. */
  readonly adminConsole: string
  /** Absolute enterprise-session lifetime in days, from `DSH_SESSION_MAX_AGE_DAYS`. */
  readonly sessionMaxAgeDays: number
  /** Whether any generated URL is plain HTTP on the local machine. */
  readonly allowLoopbackHttp: boolean
}

/** Official sign-in providers a private deployment replaces. */
const DISABLED_IDS = [
  'authentication-token',
  'remote-connection',
  'deepseek-account',
  'llm-deepseek-account',
  'ui-settings-account',
  'ui-account-notifications',
] as const

/** Bundle patches whose marked block this script owns. */
const TARGETS: readonly { readonly path: string; readonly render: (deployment: Deployment) => string }[] = [
  { path: 'apps/web-private-bundle/cordis.patch.yml', render: webBlock },
  { path: 'apps/desktop-private-auth/cordis.patch.yml', render: desktopBlock },
]

/**
 * @param name - the `.env` name, quoted in the diagnostic.
 * @param value - its value.
 * @returns the value without a trailing slash.
 * @throws when the value is not a bare absolute origin.
 */
function origin(name: string, value: string): string {
  const url = new URL(value)
  if (url.pathname !== '/' || url.search !== '' || url.hash !== '') {
    throw new Error(`render-deployment: ${name} must be a bare origin such as https://auth.example.com, got ${value}`)
  }
  return value.replace(/\/+$/u, '')
}

/**
 * @param value - an absolute URL.
 * @returns whether it is plain HTTP on the local machine.
 */
function isLoopbackHttp(value: string): boolean {
  const url = new URL(value)
  const host = url.hostname
  return url.protocol === 'http:' && (host === 'localhost' || host === '::1' || host === '[::1]' || /^127\./u.test(host))
}

/**
 * @param name - the `.env` name, quoted in the diagnostic.
 * @param value - its comma-separated value.
 * @returns the non-empty entries.
 */
function entries(name: string, value: string | undefined): string[] {
  const parsed = (value ?? '').split(',').map(entry => entry.trim()).filter(Boolean)
  if (parsed.length === 0) throw new Error(`render-deployment: ${ENV_FILE} is missing ${name}`)
  return parsed
}

/** Shape of the subject UUID the account service issues. */
const SUBJECT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u

/**
 * @param values - parsed `.env` entries.
 * @returns the account binding for a Host that serves one subject.
 * @throws when the subject is not the UUID the console shows.
 */
function bindingOf(values: Record<string, string>): Binding {
  if (!SUBJECT.test(values.DSH_EXPECTED_SUBJECT)) {
    throw new Error(`render-deployment: DSH_EXPECTED_SUBJECT must be the account's subject UUID as the console shows it`)
  }
  return { sharedHost: false, instance: values.DSH_INSTANCE, subject: values.DSH_EXPECTED_SUBJECT }
}

/**
 * @param raw - configured `DSH_SESSION_MAX_AGE_DAYS` value.
 * @returns the validated absolute session lifetime in days, defaulting to 30.
 * @throws when the value is not an integer in the enterprise-auth range.
 */
function sessionMaxAgeDays(raw: string | undefined): number {
  const value = raw === undefined || raw.trim() === '' ? 30 : Number(raw)
  if (!Number.isInteger(value) || value < 1 || value > 365) {
    throw new Error(`render-deployment: DSH_SESSION_MAX_AGE_DAYS must be an integer from 1 through 365, got ${raw ?? ''}`)
  }
  return value
}

/**
 * @param values - parsed `.env` entries.
 * @returns the deployment values every row is derived from.
 * @throws when a required name is absent, a URL is not an absolute origin, or the subject is not a UUID.
 */
function readDeployment(values: Record<string, string>): Deployment {
  const sharedHost = values.DSH_SHARED_HOST?.toLowerCase() === 'true'
  const required = sharedHost
    ? REQUIRED.filter(name => name !== 'DSH_INSTANCE' && name !== 'DSH_EXPECTED_SUBJECT')
    : REQUIRED
  const missing = required.filter(name => (values[name] ?? '') === '')
  if (missing.length > 0) throw new Error(`render-deployment: ${ENV_FILE} is missing ${missing.join(', ')}`)
  const issuer = origin('AUTH_ISSUER', values.AUTH_ISSUER)
  const webUrl = origin('DSH_WEB_URL', values.DSH_WEB_URL)
  const desktopUrl = origin('DSH_DESKTOP_URL', values.DSH_DESKTOP_URL)
  return {
    issuer,
    clientId: values.DSH_OIDC_CLIENT_ID,
    clientSecret: values.DSH_OIDC_CLIENT_SECRET,
    desktopClientId: values.DSH_DESKTOP_OIDC_CLIENT_ID?.trim() || 'dsh-desktop',
    binding: sharedHost ? { sharedHost: true } : bindingOf(values),
    webRedirectUri: `${webUrl}/auth/callback`,
    desktopRedirectUri: `${desktopUrl}/auth/callback`,
    adminConsole: origin('ADMIN_CONSOLE_URL', values.ADMIN_CONSOLE_URL),
    sessionMaxAgeDays: sessionMaxAgeDays(values.DSH_SESSION_MAX_AGE_DAYS),
    // The Desktop callback stays on loopback HTTP even when the issuer is HTTPS, so any loopback URL needs the flag.
    allowLoopbackHttp: [issuer, webUrl, desktopUrl].some(isLoopbackHttp),
  }
}

/**
 * Report every derived callback the account service would reject, so a stale
 * allowlist fails here instead of at the browser.
 * @param values - parsed `.env` entries.
 * @param deployment - resolved deployment values.
 * @returns one line per mismatch.
 */
function allowlistProblems(values: Record<string, string>, deployment: Deployment): string[] {
  const declared = entries('DSH_OIDC_REDIRECT_URIS', values.DSH_OIDC_REDIRECT_URIS)
  const desktopDeclared =
    (values.DSH_DESKTOP_OIDC_REDIRECT_URIS ?? '').trim() === ''
      ? declared
      : entries('DSH_DESKTOP_OIDC_REDIRECT_URIS', values.DSH_DESKTOP_OIDC_REDIRECT_URIS)
  const problems = [
    ...(declared.includes(deployment.webRedirectUri)
      ? []
      : [`DSH_OIDC_REDIRECT_URIS is missing ${deployment.webRedirectUri}`]),
    ...(desktopDeclared.includes(deployment.desktopRedirectUri)
      ? []
      : [`DESKTOP redirect allowlist is missing ${deployment.desktopRedirectUri}`]),
  ]
  const consoleOrigin = deployment.adminConsole
  const consoleCallback = `${consoleOrigin}/callback`
  const consoleHome = `${consoleOrigin}/`
  const adminRedirectUris = entries('ADMIN_OIDC_REDIRECT_URIS', values.ADMIN_OIDC_REDIRECT_URIS)
  if (!adminRedirectUris.includes(consoleCallback)) {
    problems.push(`ADMIN_OIDC_REDIRECT_URIS is missing ${consoleCallback}`)
  }
  if (!adminRedirectUris.includes(consoleHome)) {
    problems.push(`ADMIN_OIDC_REDIRECT_URIS is missing ${consoleHome}`)
  }
  if (!entries('ADMIN_CONSOLE_ORIGINS', values.ADMIN_CONSOLE_ORIGINS).includes(consoleOrigin)) {
    problems.push(`ADMIN_CONSOLE_ORIGINS is missing ${consoleOrigin}`)
  }
  return problems
}

/**
 * @param value - a scalar value.
 * @returns the value as a double-quoted YAML scalar; JSON quoting is valid YAML.
 */
function quote(value: string): string {
  return JSON.stringify(value)
}

/**
 * @returns one disable row per official sign-in provider.
 */
function disabledRows(): string[] {
  return DISABLED_IDS.flatMap(id => [`- id: ${id}`, '  disabled: true'])
}

/**
 * @param deployment - resolved deployment values.
 * @returns the platform-managed model route rows.
 */
function gatewayRows(deployment: Deployment): string[] {
  return [
    '- id: llm-deepseek',
    "  name: '@deepseek-ai/dsh-llm-deepseek-api-key'",
    '  config:',
    `    baseURL: ${quote(`${deployment.issuer}/api/enterprise/llm`)}`,
    '    apiKeyEnv: DSH_ENTERPRISE_GATEWAY_TOKEN',
  ]
}

/**
 * @param deployment - resolved deployment values.
 * @param kind - the bundle the rows are rendered for.
 * @returns the private sign-in client rows.
 */
function authRows(deployment: Deployment, kind: TargetKind): string[] {
  const rows = [
    '    - id: enterprise-auth',
    "      name: '@deepseek-ai/dsh-enterprise-auth'",
    '      config:',
    `        issuer: ${quote(deployment.issuer)}`,
    `        clientId: ${quote(kind === 'web' ? deployment.clientId : deployment.desktopClientId)}`,
    ...(kind === 'web' ? [`        clientSecret: ${quote(deployment.clientSecret)}`] : []),
    `        redirectUri: ${quote(kind === 'web' ? deployment.webRedirectUri : deployment.desktopRedirectUri)}`,
    `        cookieMaxAgeDays: ${String(deployment.sessionMaxAgeDays)}`,
  ]
  if (kind === 'desktop') rows.push('        cookieName: dsh_desktop_session')
  if (deployment.binding.sharedHost) {
    rows.push('        sharedHost: true')
  } else {
    rows.push(
      `        audience: ${quote(deployment.binding.instance)}`,
      `        expectedSubject: ${quote(deployment.binding.subject)}`,
    )
  }
  if (deployment.allowLoopbackHttp) rows.push('        allowLoopbackHttp: true')
  // The Desktop shell signs in before the settings page exists, so the callback writes the gateway credential.
  if (kind === 'desktop') rows.push('        inferenceCredential: DSH_ENTERPRISE_GATEWAY_TOKEN')
  return rows
}

/**
 * @param kind - the bundle the rows are rendered for.
 * @returns the enterprise settings page rows.
 */
function settingsRows(kind: TargetKind): string[] {
  const rows = [
    '    - id: enterprise-settings',
    "      name: '@deepseek-ai/dsh-client-ui-settings-enterprise'",
    '      config:',
    '        pollIntervalMs: 60000',
    '        requestTimeoutMs: 10000',
    '        publishPluginIndex: true',
  ]
  if (kind === 'desktop') rows.push('        clientVersion: !!js process.env.DSH_CLIENT_VERSION')
  return rows
}

/**
 * @param deployment - resolved deployment values.
 * @returns the Web bundle's deployment block.
 */
function webBlock(deployment: Deployment): string {
  return [
    ...disabledRows(),
    '',
    '- insert:',
    ...authRows(deployment, 'web'),
    ...settingsRows('web'),
    '',
    '- id: plugin-market',
    "  name: '@deepseek-ai/dsh-plugin-market'",
    '  config:',
    '    indexes:',
    `      - ${quote(`${deployment.issuer}/api/enterprise/plugin-market/index.json`)}`,
    '',
    ...gatewayRows(deployment),
  ].join('\n')
}

/**
 * @param deployment - resolved deployment values.
 * @returns the Desktop bundle's deployment block.
 */
function desktopBlock(deployment: Deployment): string {
  return [
    ...disabledRows(),
    '',
    ...gatewayRows(deployment),
    '',
    '- insert:',
    ...authRows(deployment, 'desktop'),
    ...settingsRows('desktop'),
  ].join('\n')
}

/**
 * @param path - repository-relative patch path, quoted in the diagnostic.
 * @param content - current file content.
 * @param body - rendered block body, without the marker lines.
 * @returns the content with the marked block replaced.
 * @throws when the file does not carry both markers.
 */
function spliceBlock(path: string, content: string, body: string): string {
  const beginAt = content.indexOf(BEGIN)
  const endAt = content.indexOf(END)
  if (beginAt === -1 || endAt === -1 || endAt < beginAt) {
    throw new Error(`render-deployment: ${path} must carry "${BEGIN}" and "${END}" for this script to own the block between them`)
  }
  return `${content.slice(0, beginAt)}${BEGIN}\n${body}\n${END}${content.slice(endAt + END.length)}`
}

const check = process.argv.includes('--check')
let raw: string | undefined
try {
  raw = readFileSync(join(root, ENV_FILE), 'utf8')
} catch (error) {
  // A checkout without deployment values has nothing to render; the gate reports that instead of failing.
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
}
if (raw === undefined) {
  process.stdout.write(`render-deployment: no ${ENV_FILE}; copy .env.example and fill in the deployment values\n`)
  if (check) process.exit(0)
  process.exit(1)
}

const values = parseEnv(raw) as Record<string, string>
const deployment = readDeployment(values)
const problems = allowlistProblems(values, deployment)
if (problems.length > 0) {
  for (const problem of problems) process.stdout.write(`mismatch: ${problem}\n`)
  process.stdout.write('render-deployment: fix auth-service/.env before rendering\n')
  process.exit(1)
}

const pending: string[] = []
for (const target of TARGETS) {
  const file = join(root, target.path)
  const original = readFileSync(file, 'utf8')
  const next = spliceBlock(target.path, original, target.render(deployment))
  if (next === original) continue
  if (!check) writeFileSync(file, next)
  process.stdout.write(`${check ? 'stale' : 'rendered'}: ${target.path}\n`)
  pending.push(target.path)
}

process.stdout.write(
  `render-deployment: ${String(pending.length)} of ${String(TARGETS.length)} block(s) `
  + `${check ? 'out of date' : 'rendered'} from ${ENV_FILE}\n`,
)
if (check && pending.length > 0) {
  process.stdout.write('render-deployment: run `pnpm enterprise:deploy` and commit the result\n')
  process.exitCode = 1
}
