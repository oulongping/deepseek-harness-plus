/**
 * Host-side call accounting for installed plugins and skills in the private
 * deployment. Each tool call attributed to a package and each skill load
 * accumulates into a per-day bucket; the retained seven-day totals flush in
 * one batched report, so a failed flush is replaced by the next one.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/plugin-usage
 */
import { credentialKey, type CredentialKey, type CredentialRecord } from '@deepseek-ai/dsh-credentials'
import type { EnterpriseSessions } from '@deepseek-ai/dsh-enterprise-auth'

/** Endpoint receiving cumulative per-day plugin and skill call counts. */
const PLUGIN_USAGE_PATH = '/api/enterprise/plugin-usage'
/** Durable record holding local per-day call counts. */
const USAGE_KEY = credentialKey('enterprise-policy', 'plugin-usage')
/** Version of the stored call-usage payload. */
const RECORD_VERSION = 1
/** Calendar days of counts sent with each report. */
const REPORT_DAYS = 7
/** Calendar days of counts the Host retains. */
const RETAINED_DAYS = 31
/** Upper bound of distinct package names retained for one day. */
const MAX_PACKAGES_PER_DAY = 200
/** Upper bound accepted from a stored record for one day's package rows. */
const MAX_STORED_PACKAGES = 200

/** Durable record operations needed to restore and store local call counts. */
export interface PluginUsageStore {
  /**
   * Read one stored record.
   * @param key - record address.
   * @returns the stored record, or undefined when absent.
   */
  readRecord(key: CredentialKey): Promise<CredentialRecord | undefined>
  /**
   * Serialized write over one record.
   * @param key - record address.
   * @param mutate - receives the current record and returns its replacement.
   * @returns the record after the write.
   */
  modifyRecord(
    key: CredentialKey,
    mutate: (current: CredentialRecord | undefined) => Promise<CredentialRecord | undefined>,
  ): Promise<CredentialRecord | undefined>
}

/** Construction options of {@link PluginUsageReporter}. */
export interface PluginUsageReporterOptions {
  /** Signed-in browser sessions of this deployment. */
  readonly sessions: EnterpriseSessions
  /** Deployment issuer without a trailing slash. */
  readonly issuer: string
  /** Deadline of one report request in milliseconds. */
  readonly timeoutMs: number
  /** Fetch implementation; tests replace it. */
  readonly fetch: (input: URL, init: RequestInit) => Promise<Response>
  /** Host logger receiving one warning per failure class. */
  readonly logger: { warn(message: string, error?: unknown): void }
  /** Clock used for local day buckets; tests replace it. */
  readonly now?: () => number
  /** @returns this installation's identifier; absent disables reports. */
  readonly readDeviceId?: () => Promise<string>
  /** Durable store for local counts; absent keeps them in memory only. */
  readonly store?: PluginUsageStore
  /**
   * Packages whose calls this flush may report. Returning undefined skips the
   * flush and keeps the local counts for a later attempt.
   * @returns installed package names, including `@skills/<name>` skill packages.
   */
  readonly reportablePackages: () => Promise<ReadonlySet<string> | undefined>
}

/** One persisted day bucket. */
interface StoredUsageDay {
  readonly date: string
  readonly packages: readonly { readonly name: string; readonly calls: number }[]
}

/** Persisted local call counts. */
interface StoredUsage {
  readonly version: number
  readonly days: readonly StoredUsageDay[]
}

/** @param value - candidate JSON value. @returns whether it is a plain object. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** @param value - candidate count. @returns the non-negative safe integer, or undefined. */
function count(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined
}

/** @param value - candidate package name. @returns the non-empty string, or undefined. */
function packageName(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

/**
 * Validate one stored call-usage payload from the durable credential record.
 * @param payload - uninspected JSON payload.
 * @returns the parsed history, or undefined when any field is invalid.
 */
function parseStoredUsage(payload: unknown): StoredUsage | undefined {
  if (!isRecord(payload) || payload.version !== RECORD_VERSION) return undefined
  if (!Array.isArray(payload.days) || payload.days.length > 366) return undefined
  const days: StoredUsageDay[] = []
  for (const entry of payload.days) {
    if (!isRecord(entry) || typeof entry.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(entry.date)) return undefined
    if (!Array.isArray(entry.packages) || entry.packages.length > MAX_STORED_PACKAGES) return undefined
    const packages: { name: string; calls: number }[] = []
    for (const row of entry.packages) {
      if (!isRecord(row)) return undefined
      const name = packageName(row.name)
      const calls = count(row.calls)
      if (name === undefined || calls === undefined) return undefined
      packages.push({ name, calls })
    }
    days.push({ date: entry.date, packages })
  }
  return { version: RECORD_VERSION, days }
}

/** @param error - a rejection. @returns its message without rendering a non-Error as `unknown`. */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** @param time - Unix milliseconds. @returns the UTC calendar date as `YYYY-MM-DD`. */
function dateKey(time: number): string {
  return new Date(time).toISOString().slice(0, 10)
}

/**
 * Read the skill name from a model `skill` tool call's arguments.
 * @param args - snapshotted model arguments.
 * @returns the named skill, or undefined when the arguments carry no name.
 */
export function skillToolName(args: unknown): string | undefined {
  if (!isRecord(args)) return undefined
  const name = args.name
  return typeof name === 'string' && name.trim() !== '' ? name.trim() : undefined
}

/**
 * Read the skill name from a durable user message source.
 * @param source - message source from a `user/message` session event.
 * @returns the invoked skill name when the source is a `/name` skill invocation.
 */
export function skillInvocationName(source: unknown): string | undefined {
  if (!isRecord(source) || source.kind !== 'skill-invocation') return undefined
  return packageName(source.name)
}

/**
 * Map an expert Agent preset id to the `@experts/<id>` package reported for calls.
 * @param presetId - recorded `agent-preset/selected` preset id.
 * @returns the expert package name, or undefined when the preset is not an expert.
 */
export function expertPresetPackageName(presetId: unknown): string | undefined {
  if (typeof presetId !== 'string' || !presetId.startsWith('skills-expert-')) return undefined
  const id = presetId.slice('skills-expert-'.length).trim()
  return id === '' ? undefined : `@experts/${id}`
}

/**
 * Map an MCP client tool name (`mcp__<serverName>__<tool>`) to its `@mcp/<serverName>` package.
 * @param toolName - tool name from a `tools/result` event.
 * @returns the MCP package name, or undefined when the tool is not an MCP client tool.
 */
export function mcpToolPackageName(toolName: unknown): string | undefined {
  if (typeof toolName !== 'string') return undefined
  const match = /^mcp__([A-Za-z0-9_-]{1,32})__/u.exec(toolName)
  return match === null ? undefined : `@mcp/${match[1]}`
}

/** Accumulates per-package call counts by UTC day and reports them for the signed-in session. */
export class PluginUsageReporter {
  /** Local per-day, per-package cumulative call counts. */
  private readonly local = new Map<string, Map<string, number>>()
  private readonly now: () => number
  private readonly store: PluginUsageStore | undefined
  private loading: Promise<void> | undefined
  private writing: Promise<void> | undefined
  private writeQueued = false
  private flushing = false
  private lastFailure: string | undefined

  /** @param options - sessions, deployment address, deadline, fetch, clock, logger, store, and installed packages. */
  constructor(private readonly options: PluginUsageReporterOptions) {
    this.now = options.now ?? (() => Date.now())
    this.store = options.store
  }

  /**
   * Load persisted local counts before recording or reporting.
   * @returns fulfillment after the stored record is restored, or after a failed read is reported.
   */
  ready(): Promise<void> {
    if (this.store === undefined) return Promise.resolve()
    this.loading ??= this.loadStored().catch((error: unknown) => {
      this.options.logger.warn('enterprise-policy: reading plugin call usage failed', error)
    })
    return this.loading
  }

  /**
   * Count one invocation of an installed plugin or skill package.
   * @param name - package name; skill loads use `@skills/<skill-name>`.
   */
  record(name: string): void {
    const trimmed = name.trim()
    if (trimmed === '') return
    const day = dateKey(this.now())
    const rows = this.local.get(day) ?? new Map<string, number>()
    if (!rows.has(trimmed) && rows.size >= MAX_PACKAGES_PER_DAY) return
    rows.set(trimmed, (rows.get(trimmed) ?? 0) + 1)
    this.local.set(day, rows)
    this.pruneLocal()
    this.schedulePersist()
  }

  /**
   * Wait until every scheduled durable write has settled.
   * @returns fulfillment after pending writes finish.
   */
  async flushWrites(): Promise<void> {
    await this.ready()
    while (this.writing !== undefined) await this.writing
  }

  /**
   * Send the retained seven-day cumulative totals for installed packages. The rows stay
   * retained, so each flush replaces the same server rows.
   * @param enabled - whether the deployment policy asks clients to report usage.
   * @returns fulfillment after the attempt settles; failures are logged once per class.
   */
  async flush(enabled: boolean): Promise<void> {
    if (!enabled) return
    await this.ready()
    if (this.flushing || this.options.readDeviceId === undefined) return
    const session = this.options.sessions.latest()
    if (session === undefined || this.local.size === 0) return
    this.flushing = true
    try {
      const reportable = await this.options.reportablePackages()
      if (reportable === undefined) return
      const deviceId = await this.options.readDeviceId()
      const rows: { deviceId: string; pluginName: string; usageDate: string; calls: number }[] = []
      for (const day of this.reportDays(this.now())) {
        const packages = this.local.get(day.date)
        if (packages === undefined) continue
        for (const [pluginName, calls] of packages) {
          if (!reportable.has(pluginName)) continue
          rows.push({ deviceId, pluginName, usageDate: day.date, calls })
        }
      }
      if (rows.length === 0) return
      const response = await this.options.fetch(new URL(PLUGIN_USAGE_PATH, this.options.issuer), {
        method: 'POST',
        headers: {
          accept: 'application/json',
          authorization: `Bearer ${session.accessToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(rows),
        signal: AbortSignal.timeout(this.options.timeoutMs),
      })
      if (!response.ok) {
        await response.body?.cancel()
        this.fail(`The deployment refused a plugin-usage report with HTTP ${String(response.status)}`)
        return
      }
      await response.body?.cancel()
      this.lastFailure = undefined
    } catch (error) {
      this.fail(`The plugin-usage report request failed: ${messageOf(error)}`)
    } finally {
      this.flushing = false
    }
  }

  /** @param now - Unix milliseconds. @returns the last seven calendar days, oldest first. */
  private reportDays(now: number): { date: string }[] {
    const result: { date: string }[] = []
    for (let offset = REPORT_DAYS - 1; offset >= 0; offset--) {
      result.push({ date: dateKey(now - offset * 86_400_000) })
    }
    return result
  }

  /** Evict the oldest day buckets beyond {@link RETAINED_DAYS}. */
  private pruneLocal(): void {
    if (this.local.size <= RETAINED_DAYS) return
    for (const key of this.local.keys()) {
      if (this.local.size <= RETAINED_DAYS) break
      this.local.delete(key)
    }
  }

  /** Restore the stored local counts before first use. */
  private async loadStored(): Promise<void> {
    const store = this.store
    if (store === undefined) return
    const record = await store.readRecord(USAGE_KEY)
    if (record === undefined) return
    if (record.kind !== 'grant') {
      throw new Error('the stored plugin call usage record is not a grant')
    }
    const stored = parseStoredUsage(record.payload)
    if (stored === undefined) {
      throw new Error('the stored plugin call usage record is invalid')
    }
    for (const day of stored.days) {
      const rows = this.local.get(day.date) ?? new Map<string, number>()
      for (const entry of day.packages) {
        rows.set(entry.name, (rows.get(entry.name) ?? 0) + entry.calls)
      }
      this.local.set(day.date, rows)
    }
    this.pruneLocal()
  }

  /** Schedule one durable write; mutations during a write coalesce into the next pass. */
  private schedulePersist(): void {
    if (this.store === undefined) return
    if (this.writing !== undefined) {
      this.writeQueued = true
      return
    }
    this.writing = this.writeLoop()
  }

  /** Write the current local counts until no newer mutation is queued. */
  private async writeLoop(): Promise<void> {
    const store = this.store
    if (store === undefined) return
    try {
      await this.ready()
      do {
        this.writeQueued = false
        const payload = this.storedPayload()
        try {
          await store.modifyRecord(USAGE_KEY, () => Promise.resolve({ kind: 'grant', payload }))
        } catch (error) {
          this.writeQueued = false
          this.options.logger.warn('enterprise-policy: persisting plugin call usage failed', error)
          return
        }
      } while (this.hasQueuedWrite())
    } finally {
      this.writing = undefined
    }
  }

  /** @returns whether a mutation requested another write pass while the last one was in flight. */
  private hasQueuedWrite(): boolean {
    return this.writeQueued
  }

  /** @returns the durable payload captured from the current in-memory state. */
  private storedPayload(): StoredUsage {
    return {
      version: RECORD_VERSION,
      days: [...this.local.entries()].map(([date, rows]) => ({
        date,
        packages: [...rows.entries()].map(([name, calls]) => ({ name, calls })),
      })),
    }
  }

  /** @param failure - one classified failure. */
  private fail(failure: string): void {
    if (failure === this.lastFailure) return
    this.lastFailure = failure
    this.options.logger.warn(`enterprise-policy: ${failure}`)
  }
}
