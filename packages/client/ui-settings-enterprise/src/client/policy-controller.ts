/**
 * Browser state of the enterprise settings page: one read of the Host policy
 * route, with the last successful snapshot kept across a failed refresh.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/client/policy-controller
 */
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type {
  EnterpriseCompliance, EnterpriseDevice, EnterpriseLocalUsage, EnterprisePluginState, EnterprisePolicySnapshot,
  EnterprisePolicyResponse,
} from '../types.ts'

/** Visible state of the enterprise settings page. */
export interface EnterprisePolicyState {
  /** `idle` before the first read, `loading` without a snapshot, `ready` with one, `unavailable` when none could be read. */
  status: 'idle' | 'loading' | 'ready' | 'unavailable'
  /** Latest successful snapshot. */
  policy: EnterprisePolicySnapshot | undefined
  /** Whether this installation meets the latest policy's client requirements. */
  compliance: EnterpriseCompliance | undefined
  /** This installation's identity and machine facts, absent before the first read. */
  device?: EnterpriseDevice
  /** Installation state of each distributed plugin in this profile. */
  pluginStates: readonly EnterprisePluginState[]
  /** Usage this installation observed locally. */
  localUsage: EnterpriseLocalUsage | undefined
  /** Whether the latest read failed; the previous snapshot stays visible. */
  failed: boolean
  /** Whether a read is in flight. */
  refreshing: boolean
  /** Whether the deployment refused this account's client authorization. */
  authorizationDenied: boolean
}

/** Construction options of {@link EnterprisePolicyController}. */
export interface EnterprisePolicyControllerOptions {
  /** @returns the document base URL carrying the deployment prefix. */
  readonly base: () => string
  /** Fetch implementation; tests replace it. */
  readonly fetch: (input: URL, init: RequestInit) => Promise<Response>
}

/** @param value - candidate JSON response. @returns whether it is a JSON object. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** @param value - candidate model record. @returns whether the record carries the fields the page renders. */
function isModel(value: unknown): boolean {
  return isRecord(value)
    && typeof value.id === 'string'
    && typeof value.name === 'string'
    && typeof value.provider === 'string'
    && typeof value.contextWindow === 'number'
    && Array.isArray(value.capabilities) && value.capabilities.every(capability => typeof capability === 'string')
}

/** @param value - candidate plugin record. @returns whether the record carries the fields the page renders. */
function isPlugin(value: unknown): boolean {
  return isRecord(value)
    && typeof value.name === 'string'
    && typeof value.title === 'string'
    && typeof value.description === 'string'
    && typeof value.version === 'string'
    && typeof value.spec === 'string'
    && (value.distribution === 'REQUIRED' || value.distribution === 'RECOMMENDED' || value.distribution === 'OPTIONAL')
    && (value.installs === undefined || typeof value.installs === 'number')
    && (value.downloads === undefined || typeof value.downloads === 'number')
    && (value.calls === undefined || typeof value.calls === 'number')
}

/** @param value - candidate release. @returns whether the record carries the fields the history renders. */
function isRelease(value: unknown): boolean {
  return isRecord(value)
    && typeof value.channel === 'string'
    && typeof value.version === 'string'
    && (value.publishedAt === null || typeof value.publishedAt === 'string')
    && typeof value.notes === 'string'
    && Array.isArray(value.releaseNotes) && value.releaseNotes.every(note => typeof note === 'string')
    && (value.rollbackReason === undefined || typeof value.rollbackReason === 'string')
}

/** @param value - candidate plugin state. @returns whether the record carries the fields the page renders. */
function isPluginState(value: unknown): value is EnterprisePluginState {
  return isRecord(value)
    && typeof value.name === 'string'
    && typeof value.installed === 'boolean'
    && typeof value.enabled === 'boolean'
    && typeof value.version === 'string'
}

/** @param value - candidate local usage. @returns whether it carries the fields the page renders. */
function isLocalUsage(value: unknown): value is EnterpriseLocalUsage {
  return isRecord(value)
    && typeof value.todayTokens === 'number'
    && typeof value.monthTokens === 'number'
    && Array.isArray(value.models) && value.models.every(model => isRecord(model)
      && typeof model.model === 'string'
      && typeof model.tokens === 'number'
      && typeof model.requests === 'number')
    && Array.isArray(value.days) && value.days.every(day => isRecord(day)
      && typeof day.date === 'string'
      && typeof day.tokens === 'number')
    && (value.lastReportedAt === null || typeof value.lastReportedAt === 'number')
}

/** @param value - candidate snapshot. @returns whether it carries the fields the page renders with their wire types. */
function isSnapshot(value: unknown): value is EnterprisePolicySnapshot {
  if (!isRecord(value)) return false
  const identity = value.identity
  const policy = value.clientPolicy
  const quota = value.quota
  const update = value.update
  return typeof value.fetchedAt === 'number'
    && isRecord(identity) && typeof identity.subject === 'string'
    && typeof identity.department === 'string'
    && typeof identity.team === 'string'
    && Array.isArray(identity.roles) && identity.roles.every(role => typeof role === 'string')
    && typeof identity.instance === 'string'
    && typeof value.organization === 'string'
    && Array.isArray(value.models) && value.models.every(isModel)
    && typeof value.defaultModel === 'string'
    && typeof value.reasoningEffort === 'string'
    && isRecord(policy)
    && typeof policy.minVersion === 'string'
    && typeof policy.updateChannel === 'string'
    && typeof policy.telemetryEnabled === 'boolean'
    && Array.isArray(policy.allowedPlatforms) && policy.allowedPlatforms.every(platform => typeof platform === 'string')
    && typeof policy.allowExternalEndpoints === 'boolean'
    && typeof policy.diagnosticsUpload === 'boolean'
    && (update === null || (isRecord(update)
      && typeof update.channel === 'string'
      && typeof update.version === 'string'
      && typeof update.rolloutPercent === 'number'
      && typeof update.mandatory === 'boolean'
      && typeof update.paused === 'boolean'
      && (update.publishedAt === null || typeof update.publishedAt === 'string')
      && (update.deadline === null || typeof update.deadline === 'string')
      && typeof update.notes === 'string'
      && Array.isArray(update.releaseNotes) && update.releaseNotes.every(note => typeof note === 'string')
      && typeof update.eligible === 'boolean'
      && typeof update.allowDowngrade === 'boolean'
      && (update.rollbackReason === undefined || typeof update.rollbackReason === 'string')))
    && isRecord(quota)
    && typeof quota.monthlyTokens === 'number'
    && typeof quota.monthlyCost === 'number'
    && typeof quota.usedTokens === 'number'
    && typeof quota.usedCost === 'number'
    && typeof quota.overLimit === 'boolean'
    && typeof quota.overLimitAction === 'string'
    && typeof quota.degradeModel === 'string'
    && typeof value.allowCustomModels === 'boolean'
    && (value.pluginIndexUrl === null || typeof value.pluginIndexUrl === 'string')
    && Array.isArray(value.plugins) && value.plugins.every(isPlugin)
    && (value.lastSeenAt === null || typeof value.lastSeenAt === 'number')
    && Array.isArray(value.updateHistory) && value.updateHistory.every(isRelease)
    && (value.toolPolicy === undefined || (isRecord(value.toolPolicy)
      && Array.isArray(value.toolPolicy.allowed) && value.toolPolicy.allowed.every(item => typeof item === 'string')
      && Array.isArray(value.toolPolicy.denied) && value.toolPolicy.denied.every(item => typeof item === 'string')))
    && (value.deviceRevoked === undefined || typeof value.deviceRevoked === 'boolean')
}

/** @param value - candidate compliance record. @returns whether it carries the fields the page renders. */
function isCompliance(value: unknown): value is EnterpriseCompliance {
  if (!isRecord(value)) return false
  return typeof value.compliant === 'boolean'
    && Array.isArray(value.issues)
    && value.issues.every(issue => issue === 'version' || issue === 'platform' || issue === 'update')
    && typeof value.platform === 'string'
    && typeof value.version === 'string'
    && typeof value.minVersion === 'string'
}

/** @param value - candidate device record. @returns whether it carries the fields the page renders. */
function isDevice(value: unknown): value is EnterpriseDevice {
  return isRecord(value)
    && typeof value.id === 'string'
    && typeof value.name === 'string'
    && typeof value.platform === 'string'
    && typeof value.arch === 'string'
    && (value.revoked === undefined || typeof value.revoked === 'boolean')
}

/** @param value - candidate response body. @returns the accepted answer, or undefined when it is not one. */
function readAnswer(value: unknown): EnterprisePolicyResponse | undefined {
  if (!isRecord(value)) return undefined
  // Also accept the deployment's standard ApiError body when an upstream 403 reaches the browser.
  if (value.code === 'CLIENT_UNAUTHORIZED') {
    return { status: 'unavailable', code: 'CLIENT_UNAUTHORIZED' }
  }
  if (value.status === 'unavailable') {
    return {
      status: 'unavailable',
      ...value.code === 'CLIENT_UNAUTHORIZED' ? { code: 'CLIENT_UNAUTHORIZED' as const } : {},
    }
  }
  if (value.status !== 'ready' || !isSnapshot(value.policy) || !isCompliance(value.compliance)
    || !isDevice(value.device) || !Array.isArray(value.pluginStates) || !value.pluginStates.every(isPluginState)
    || !isLocalUsage(value.localUsage)) return undefined
  return {
    status: 'ready', policy: value.policy, compliance: value.compliance, device: value.device,
    pluginStates: value.pluginStates, localUsage: value.localUsage,
  }
}

/** Owns the browser's read of the Host enterprise policy route. */
export class EnterprisePolicyController {
  /** Observable visible state for the settings page. */
  readonly state: SnapshotStore<EnterprisePolicyState> = createSnapshotStore<EnterprisePolicyState>({
    status: 'idle', policy: undefined, compliance: undefined, pluginStates: [], localUsage: undefined,
    failed: false, refreshing: false, authorizationDenied: false,
  })
  private abort: AbortController | undefined
  private revision = 0
  private disposed = false

  /** @param options - document base URL and fetch implementation. */
  constructor(private readonly options: EnterprisePolicyControllerOptions) {}

  /**
   * Read the policy route. A previous snapshot stays visible while the read
   * runs and after it fails.
   * @param refresh - request a fresh upstream read instead of the Host cache.
   * @returns fulfillment after the attempt settles; the outcome is visible in {@link state}.
   */
  async load(refresh: boolean = false): Promise<void> {
    if (this.disposed) return
    this.abort?.abort()
    const controller = new AbortController()
    this.abort = controller
    const revision = ++this.revision
    const previous = this.state.getSnapshot()
    this.state.update((state) => {
      // Keep a settled signed-out state visible while a retry runs so sign-in affordances
      // and the model gate do not flicker between loading and unavailable.
      state.status = previous.policy !== undefined
        ? 'ready'
        : previous.status === 'unavailable' ? 'unavailable' : 'loading'
      state.refreshing = true
      state.failed = false
    })
    let answer: EnterprisePolicyResponse | undefined
    try {
      const url = new URL('api/enterprise/policy', this.options.base())
      if (refresh) url.searchParams.set('refresh', '1')
      const response = await this.options.fetch(url, {
        credentials: 'same-origin',
        headers: { accept: 'application/json' },
        signal: controller.signal,
      })
      const body: unknown = await response.json().catch(() => undefined)
      answer = readAnswer(body)
      if (!response.ok && answer?.status === 'ready') answer = undefined
    } catch {
      // An aborted read is superseded by the next one; its state belongs to that revision.
      if (controller.signal.aborted) return
      answer = undefined
    }
    if (revision !== this.revision) return
    this.state.update((state) => {
      state.refreshing = false
      state.failed = answer === undefined
      const unauthorized = answer?.status === 'unavailable' && answer.code === 'CLIENT_UNAUTHORIZED'
      if (unauthorized) {
        state.status = 'unavailable'
        state.policy = undefined
        state.compliance = undefined
        state.authorizationDenied = true
      } else if (answer?.status === 'ready') {
        state.status = 'ready'
        state.policy = answer.policy
        state.compliance = answer.compliance
        state.device = answer.device
        state.pluginStates = answer.pluginStates
        state.localUsage = answer.localUsage
        state.authorizationDenied = false
      } else if (state.policy === undefined) {
        state.status = 'unavailable'
      }
    })
  }

  /** Forget the signed-in snapshot after the deployment session ends. */
  reset(): void {
    this.revision++
    this.abort?.abort()
    this.abort = undefined
    this.state.update((state) => {
      state.status = 'idle'
      state.policy = undefined
      state.compliance = undefined
      delete state.device
      state.pluginStates = []
      state.localUsage = undefined
      state.failed = false
      state.refreshing = false
      state.authorizationDenied = false
    })
  }

  /** Abort the in-flight read and ignore its result. */
  dispose(): void {
    this.disposed = true
    this.abort?.abort()
    this.revision++
  }
}
