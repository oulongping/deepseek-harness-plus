/**
 * Host-side reader of the private deployment's client policy. The wire
 * document is validated here; downstream code reads complete records only.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/policy
 */
import type { EnterpriseSessionView } from '@deepseek-ai/dsh-enterprise-auth'
import type {
  EnterpriseAccountUsage, EnterpriseAccountUsageDay, EnterpriseAccountUsageModel, EnterpriseClientPolicy,
  EnterpriseIdentity, EnterpriseModelProtocol, EnterprisePlugin, EnterprisePluginDistribution, EnterprisePolicyModel,
  EnterprisePolicySnapshot, EnterpriseQuota, EnterpriseRelease, EnterpriseToolPolicy, EnterpriseUpdate,
} from './types.ts'

/** Route of the deployment's signed-in client configuration. */
const CONFIG_PATH = '/api/enterprise/config'

/** Failure of one policy read, classified for the Host log. */
export class EnterprisePolicyError extends Error {
  /**
   * @param code - stable failure class.
   * @param message - diagnostic mentioning no token material.
   * @param options - optional cause chain.
   */
  constructor(
    readonly code: 'UPSTREAM_STATUS' | 'UPSTREAM_UNREACHABLE' | 'INVALID_RESPONSE' | 'CLIENT_UNAUTHORIZED',
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options)
    this.name = 'EnterprisePolicyError'
  }
}

/** Read the deployment policy for one signed-in session. */
export interface PolicyReaderOptions {
  /** Deployment issuer, without a trailing slash. */
  readonly issuer: string
  /** Deadline of one configuration request in milliseconds. */
  readonly timeoutMs: number
  /** Fetch implementation; tests replace it. */
  readonly fetch: (input: URL, init: RequestInit) => Promise<Response>
  /** @returns this installation's identifier for rollout evaluation, when available. */
  readonly readDeviceId?: () => Promise<string | undefined>
  /** Clock used for the snapshot timestamp; tests replace it. */
  readonly now?: () => number
}

/** One JSON object from an untrusted wire response. */
type WireObject = Record<string, unknown>

/** @param value - candidate wire value. @returns whether it is a JSON object. */
function isRecord(value: unknown): value is WireObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** @param value - candidate wire value. @returns the text, or undefined for every other JSON type. */
function text(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

/** @param value - candidate wire value. @returns the finite non-negative number, or undefined. */
function count(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined
}

/** @param value - candidate wire value. @returns its `YYYY-MM-DD` date, or null for every other value. */
function date(value: unknown): string | null {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(value) ? value : null
}

/** @param value - candidate wire value. @returns the string members of an array in order. */
function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : []
}

/** @param value - candidate wire value. @returns a supported distribution level, defaulting to optional. */
function distribution(value: unknown): EnterprisePluginDistribution {
  return value === 'REQUIRED' || value === 'RECOMMENDED' ? value : 'OPTIONAL'
}

/** Validate the distributed plugin catalog, dropping entries the installer cannot use. */
function plugins(value: unknown): EnterprisePlugin[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((entry) => {
    if (!isRecord(entry)) return []
    const name = text(entry.name)
    const spec = text(entry.spec)
    if (name === undefined || name.length === 0 || spec === undefined || spec.length === 0) return []
    const sha256 = text(entry.sha256) ?? ''
    const signature = text(entry.signature) ?? ''
    return [{
      name,
      title: text(entry.title) ?? name,
      description: text(entry.description) ?? '',
      author: text(entry.author) ?? '',
      version: text(entry.version) ?? '',
      spec,
      distribution: distribution(entry.distribution),
      installs: count(entry.installs) ?? 0,
      downloads: count(entry.downloads) ?? 0,
      calls: count(entry.calls) ?? 0,
      ...(sha256 === '' ? {} : { sha256 }),
      ...(signature === '' ? {} : { signature }),
    }]
  })
}

/** @param value - candidate wire value. @returns a known model protocol, defaulting to Anthropic. */
function modelProtocol(value: unknown): EnterpriseModelProtocol {
  return value === 'openai-chat' || value === 'openai-responses' ? value : 'anthropic'
}

/** Validate the model catalog, dropping entries no client can render. */
function models(value: unknown): EnterprisePolicyModel[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((entry) => {
    if (!isRecord(entry)) return []
    const id = text(entry.id)
    if (id === undefined || id.length === 0) return []
    return [{
      id,
      name: text(entry.name) ?? id,
      provider: text(entry.provider) ?? '',
      contextWindow: count(entry.contextWindow) ?? 0,
      capabilities: strings(entry.capabilities).filter(capability => capability.trim() !== ''),
      protocol: modelProtocol(entry.protocol),
    }]
  })
}

/** Validate the client policy section, defaulting absent fields. */
function clientPolicy(value: unknown): EnterpriseClientPolicy {
  const policy = isRecord(value) ? value : {}
  return {
    minVersion: text(policy.minVersion) ?? '',
    updateChannel: text(policy.updateChannel) ?? '',
    telemetryEnabled: policy.telemetryEnabled === true,
    allowedPlatforms: strings(policy.allowedPlatforms),
    allowExternalEndpoints: policy.allowExternalEndpoints === true,
    diagnosticsUpload: policy.diagnosticsUpload === true,
  }
}

/**
 * Split a legacy rollback summary written as `回滚到 <version> · <reason>`.
 * @param version - release version the note belongs to.
 * @param notes - stored short release note.
 * @returns display notes and the extracted rollback reason.
 */
function splitLegacyRollback(version: string, notes: string): { notes: string; rollbackReason: string } {
  const prefix = `回滚到 ${version} · `
  return notes.startsWith(prefix)
    ? { notes: '', rollbackReason: notes.slice(prefix.length).trim() }
    : { notes, rollbackReason: '' }
}

/** Validate the published release history, dropping entries no client can render. */
function updateHistory(value: unknown): EnterpriseRelease[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((entry) => {
    if (!isRecord(entry)) return []
    const version = text(entry.version)
    if (version === undefined || version.length === 0) return []
    const rawNotes = text(entry.notes) ?? ''
    const explicitReason = text(entry.rollbackReason)?.trim() ?? ''
    const legacy = explicitReason === '' ? splitLegacyRollback(version, rawNotes) : { notes: rawNotes, rollbackReason: '' }
    return [{
      channel: text(entry.channel) ?? '',
      version,
      publishedAt: date(entry.publishedAt),
      notes: legacy.notes,
      releaseNotes: strings(entry.releaseNotes).filter(note => note.trim() !== ''),
      rollbackReason: explicitReason === '' ? legacy.rollbackReason : explicitReason,
    }]
  })
}

/** @param value - candidate wire value. @returns Unix milliseconds, or null for every other value. */
function timestamp(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string') {
    const parsed = Date.parse(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

/** Validate the effective tool policy, defaulting to unrestricted when absent. */
function toolPolicy(value: unknown): EnterpriseToolPolicy {
  if (!isRecord(value)) return { allowed: [], denied: [] }
  return { allowed: strings(value.allowed), denied: strings(value.denied) }
}

/** Validate the published update, absent when the deployment publishes none. */
function update(value: unknown): EnterpriseUpdate | null {
  if (!isRecord(value) || typeof value.version !== 'string' || value.version.length === 0) return null
  const rawNotes = text(value.notes) ?? ''
  const allowDowngrade = value.allowDowngrade === true
  const explicitReason = text(value.rollbackReason)?.trim() ?? ''
  const legacy = allowDowngrade && explicitReason === ''
    ? splitLegacyRollback(value.version, rawNotes)
    : { notes: rawNotes, rollbackReason: '' }
  return {
    channel: text(value.channel) ?? '',
    version: value.version,
    rolloutPercent: count(value.rolloutPercent) ?? 0,
    mandatory: value.mandatory === true,
    paused: value.paused === true,
    publishedAt: date(value.publishedAt),
    deadline: date(value.deadline),
    notes: legacy.notes,
    releaseNotes: strings(value.releaseNotes).filter(entry => entry.trim() !== ''),
    eligible: value.eligible === true,
    allowDowngrade,
    rollbackReason: explicitReason === '' ? legacy.rollbackReason : explicitReason,
  }
}

/** Validate quota and usage counters. */
function quota(value: WireObject): EnterpriseQuota {
  return {
    monthlyTokens: count(value.monthlyTokens) ?? 0,
    monthlyCost: count(value.monthlyCost) ?? 0,
    usedTokens: count(value.usedTokens) ?? 0,
    usedCost: count(value.usedCost) ?? 0,
    overLimit: value.overLimit === true,
    overLimitAction: text(value.overLimitAction) ?? 'WARN',
    degradeModel: text(value.degradeModel) ?? '',
  }
}

/** Keep a private market index only when it names a fetchable HTTP(S) document. */
function pluginIndexUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length === 0) return null
  if (!URL.canParse(value)) return null
  const url = new URL(value)
  return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null
}

/** Validate the server-side account usage summary, absent when the deployment omits it. */
function accountUsage(value: unknown): EnterpriseAccountUsage | undefined {
  if (!isRecord(value)) return undefined
  const todayTokens = count(value.todayTokens)
  const monthTokens = count(value.monthTokens)
  const monthRequests = count(value.monthRequests)
  if (todayTokens === undefined || monthTokens === undefined || monthRequests === undefined) return undefined
  if (!Array.isArray(value.models) || !Array.isArray(value.days)) return undefined
  const models: EnterpriseAccountUsageModel[] = []
  for (const entry of value.models) {
    if (!isRecord(entry)) return undefined
    const model = text(entry.model)
    const tokens = count(entry.tokens)
    const requests = count(entry.requests)
    if (model === undefined || tokens === undefined || requests === undefined) return undefined
    models.push({ model, tokens, requests })
  }
  const days: EnterpriseAccountUsageDay[] = []
  for (const entry of value.days) {
    if (!isRecord(entry)) return undefined
    const dateValue = date(entry.date)
    const tokens = count(entry.tokens)
    const requests = count(entry.requests)
    if (dateValue === null || tokens === undefined || requests === undefined) return undefined
    days.push({ date: dateValue, tokens, requests })
  }
  return { todayTokens, monthTokens, monthRequests, models, days }
}

/**
 * Normalize the deployment's client configuration response.
 * @param value - parsed JSON response body.
 * @param identity - signed-in account the policy applies to.
 * @param fetchedAt - Unix milliseconds of the read.
 * @returns the complete policy snapshot.
 * @throws {EnterprisePolicyError} `INVALID_RESPONSE` when required fields are absent or mistyped.
 */
export function parseClientConfig(
  value: unknown,
  identity: Pick<EnterpriseIdentity, 'subject' | 'name' | 'email'>,
  fetchedAt: number,
): EnterprisePolicySnapshot {
  if (!isRecord(value) || typeof value.orgName !== 'string' || !Array.isArray(value.models)) {
    throw new EnterprisePolicyError('INVALID_RESPONSE', 'The deployment policy response is missing its organization or model catalog')
  }
  const account = accountUsage(value.accountUsage)
  const distributionKey = text(value.distributionPublicKey) ?? ''
  return {
    fetchedAt,
    policyVersion: text(value.policyVersion) ?? '',
    identity: {
      ...identity,
      department: text(value.department) ?? '',
      team: text(value.team) ?? '',
      roles: strings(value.roles),
      instance: text(value.dshInstance) ?? '',
    },
    organization: value.orgName,
    models: models(value.models),
    defaultModel: text(value.defaultModel) ?? '',
    reasoningEffort: text(value.reasoningEffort) ?? '',
    clientPolicy: clientPolicy(value.clientPolicy),
    update: update(value.updateChannel),
    quota: quota(value),
    allowCustomModels: value.allowCustomModels === true,
    pluginIndexUrl: pluginIndexUrl(value.pluginIndexUrl),
    plugins: plugins(value.plugins),
    lastSeenAt: timestamp(value.lastSeenAt),
    updateHistory: updateHistory(value.updateHistory),
    toolPolicy: toolPolicy(value.toolPolicy),
    deviceRevoked: value.deviceRevoked === true,
    ...(account === undefined ? {} : { accountUsage: account }),
    ...(distributionKey === '' ? {} : { distributionPublicKey: distributionKey }),
  }
}

/** Reads one deployment policy per call with the session's bearer token. */
export class PolicyReader {
  private readonly now: () => number

  /** @param options - deployment address, deadline, fetch, and clock. */
  constructor(private readonly options: PolicyReaderOptions) {
    this.now = options.now ?? (() => Date.now())
  }

  /**
   * Read the policy for one signed-in session.
   * @param session - current browser session whose token authorizes the read.
   * @returns the normalized policy snapshot.
   * @throws {EnterprisePolicyError} when the request fails, the deployment refuses it, or the body is invalid.
   */
  async read(session: EnterpriseSessionView): Promise<EnterprisePolicySnapshot> {
    const deviceId = await this.options.readDeviceId?.()
    let response: Response
    try {
      response = await this.options.fetch(new URL(CONFIG_PATH, this.options.issuer), {
        method: 'GET',
        headers: {
          accept: 'application/json',
          authorization: `Bearer ${session.accessToken}`,
          ...deviceId === undefined ? {} : { 'x-dsh-device-id': deviceId },
        },
        signal: AbortSignal.timeout(this.options.timeoutMs),
      })
    } catch (error) {
      throw new EnterprisePolicyError('UPSTREAM_UNREACHABLE', 'The deployment policy request failed', { cause: error })
    }
    if (!response.ok) {
      let failure: unknown
      try {
        failure = await response.json()
      } catch {
        failure = undefined
      }
      if (isRecord(failure) && text(failure.code) === 'CLIENT_UNAUTHORIZED') {
        throw new EnterprisePolicyError(
          'CLIENT_UNAUTHORIZED',
          text(failure.message) ?? 'The deployment account is not authorized to use the client',
        )
      }
      throw new EnterprisePolicyError('UPSTREAM_STATUS', `The deployment refused the policy request with HTTP ${String(response.status)}`)
    }
    let body: unknown
    try {
      body = await response.json()
    } catch (error) {
      throw new EnterprisePolicyError('INVALID_RESPONSE', 'The deployment policy response is not JSON', { cause: error })
    }
    return parseClientConfig(body, {
      subject: session.subject,
      name: session.name,
      email: session.email,
    }, this.now())
  }
}
