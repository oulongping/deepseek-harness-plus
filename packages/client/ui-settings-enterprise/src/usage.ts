/**
 * Host-side usage accounting for the private deployment. Token counts from
 * settled assistant messages accumulate per model and flush in one batched
 * report; a failed flush keeps its records for the next attempt. Local history
 * and the last accepted report time persist in one credential record so a Host
 * restart keeps the device's usage view.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/usage
 */
import { credentialKey, type CredentialKey, type CredentialRecord } from '@deepseek-ai/dsh-credentials'
import type { EnterpriseSessions } from '@deepseek-ai/dsh-enterprise-auth'
import type { EnterpriseLocalUsage, EnterpriseUsageModel } from './types.ts'

/** Usage endpoint of the identity service. */
const USAGE_PATH = '/api/enterprise/usage'
/** Local-usage endpoint used for custom-model reconciliation. */
const LOCAL_USAGE_PATH = '/api/enterprise/local-usage'
/** Durable record holding local per-day usage and the last accepted report time. */
const USAGE_KEY = credentialKey('enterprise-policy', 'usage')
/** Version of the stored local usage payload. */
const RECORD_VERSION = 1
/** Largest number of model rows one Host keeps while reports are failing. */
const MAX_PENDING = 200
/** Calendar days of local usage the page shows. */
const LOCAL_DAYS = 7
/** Calendar days of local usage the Host retains. */
const RETAINED_DAYS = 31
/** Upper bound accepted from a stored usage record for one day's model rows. */
const MAX_STORED_MODELS = 200

/** One accumulated model usage row. */
export interface UsageRecord {
  /** Provider-owned model id. */
  readonly model: string
  /** Uncached input tokens. */
  readonly inputTokens: number
  /** Output tokens. */
  readonly outputTokens: number
  /** Number of settled model calls. */
  readonly requests: number
}

/** Token counters one assistant message reports. */
export interface UsageTokens {
  /** Uncached input tokens. */
  readonly inputTokens: number
  /** Output tokens. */
  readonly outputTokens: number
}

/** Durable record operations needed to restore and store local usage history. */
export interface UsageHistoryStore {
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

/** Construction options of {@link UsageReporter}. */
export interface UsageReporterOptions {
  /** Signed-in browser sessions of this deployment. */
  readonly sessions: EnterpriseSessions
  /** Deployment issuer without a trailing slash. */
  readonly issuer: string
  /** Deadline of one usage request in milliseconds. */
  readonly timeoutMs: number
  /** Fetch implementation; tests replace it. */
  readonly fetch: (input: URL, init: RequestInit) => Promise<Response>
  /** Host logger receiving one warning per failure class. */
  readonly logger: { warn(message: string, error?: unknown): void }
  /** Clock used for local usage buckets; tests replace it. */
  readonly now?: () => number
  /** @returns this installation's identifier for reconciliation; absent disables local reports. */
  readonly readDeviceId?: () => Promise<string>
  /** Durable store for local history and pending reports; absent keeps them in memory only. */
  readonly store?: UsageHistoryStore
}

/** @param error - a rejection. @returns its message without rendering a non-Error as `unknown`. */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** @param time - Unix milliseconds. @returns the UTC calendar date as `YYYY-MM-DD`. */
function dateKey(time: number): string {
  return new Date(time).toISOString().slice(0, 10)
}

/** One persisted day bucket. */
interface StoredUsageDay {
  readonly date: string
  readonly models: readonly { readonly model: string; readonly tokens: number; readonly requests: number }[]
}

/** Persisted local usage and pending report accumulator. */
interface StoredUsage {
  readonly version: number
  readonly lastReportedAt: number | null
  readonly days: readonly StoredUsageDay[]
  readonly pending: readonly UsageRecord[]
}

/** @param value - candidate JSON value. @returns whether it is a plain object. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** @param value - candidate count. @returns the non-negative safe integer, or undefined. */
function count(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined
}

/** @param value - candidate model identifier. @returns the non-empty string, or undefined. */
function modelName(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

/**
 * Validate one stored usage payload from the durable credential record.
 * @param payload - uninspected JSON payload.
 * @returns the parsed history, or undefined when any field is invalid.
 */
function parseStoredUsage(payload: unknown): StoredUsage | undefined {
  if (!isRecord(payload) || payload.version !== RECORD_VERSION) return undefined
  const lastReportedAt = payload.lastReportedAt === null ? null : count(payload.lastReportedAt)
  if (lastReportedAt === undefined) return undefined
  if (!Array.isArray(payload.days) || payload.days.length > 366) return undefined
  const days: StoredUsageDay[] = []
  for (const entry of payload.days) {
    if (!isRecord(entry) || typeof entry.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(entry.date)) return undefined
    if (!Array.isArray(entry.models) || entry.models.length > MAX_STORED_MODELS) return undefined
    const models: { model: string; tokens: number; requests: number }[] = []
    for (const row of entry.models) {
      if (!isRecord(row)) return undefined
      const model = modelName(row.model)
      const tokens = count(row.tokens)
      const requests = count(row.requests)
      if (model === undefined || tokens === undefined || requests === undefined) return undefined
      models.push({ model, tokens, requests })
    }
    days.push({ date: entry.date, models })
  }
  if (!Array.isArray(payload.pending) || payload.pending.length > MAX_PENDING) return undefined
  const pending: UsageRecord[] = []
  for (const entry of payload.pending) {
    if (!isRecord(entry)) return undefined
    const model = modelName(entry.model)
    const inputTokens = count(entry.inputTokens)
    const outputTokens = count(entry.outputTokens)
    const requests = count(entry.requests)
    if (model === undefined || inputTokens === undefined || outputTokens === undefined || requests === undefined) {
      return undefined
    }
    pending.push({ model, inputTokens, outputTokens, requests })
  }
  return { version: RECORD_VERSION, lastReportedAt, days, pending }
}

/** Accumulates per-model token usage and reports it for the signed-in session. */
export class UsageReporter {
  private readonly pending = new Map<string, { model: string; inputTokens: number; outputTokens: number; requests: number }>()
  /** Local per-day, per-model totals retained after reports leave {@link pending}. */
  private readonly local = new Map<string, Map<string, { tokens: number; requests: number }>>()
  private readonly now: () => number
  private readonly store: UsageHistoryStore | undefined
  private loading: Promise<void> | undefined
  private writing: Promise<void> | undefined
  private writeQueued = false
  private flushing = false
  private flushingLocal = false
  private lastFailure: string | undefined
  private lastReportedAt: number | undefined

  /** @param options - sessions, deployment address, deadline, fetch, clock, logger, and durable store. */
  constructor(private readonly options: UsageReporterOptions) {
    this.now = options.now ?? (() => Date.now())
    this.store = options.store
  }

  /**
   * Load persisted local history before serving a snapshot or writing.
   * @returns fulfillment after the stored record is restored, or after a failed read is reported.
   */
  ready(): Promise<void> {
    if (this.store === undefined) return Promise.resolve()
    this.loading ??= this.loadStored().catch((error: unknown) => {
      this.options.logger.warn('enterprise-policy: reading local usage history failed', error)
    })
    return this.loading
  }

  /**
   * Add one settled model call.
   * @param model - provider-owned model id.
   * @param tokens - input and output token counts of that call.
   */
  record(model: string, tokens: UsageTokens): void {
    const inputTokens = Math.max(0, Math.trunc(tokens.inputTokens))
    const outputTokens = Math.max(0, Math.trunc(tokens.outputTokens))
    if (inputTokens + outputTokens <= 0) return
    this.recordLocal(model, inputTokens + outputTokens)
    const row = this.pending.get(model)
    if (row === undefined) {
      if (this.pending.size < MAX_PENDING) {
        this.pending.set(model, { model, inputTokens, outputTokens, requests: 1 })
      }
    } else {
      row.inputTokens += inputTokens
      row.outputTokens += outputTokens
      row.requests += 1
    }
    this.schedulePersist()
  }

  /**
   * Wait until every scheduled local-history write has settled.
   * @returns fulfillment after pending writes finish.
   */
  async flushWrites(): Promise<void> {
    await this.ready()
    while (this.writing !== undefined) await this.writing
  }

  /**
   * Usage this installation observed locally, independent of report delivery.
   * @returns today's and this month's tokens, per-model totals, seven daily buckets, and the last accepted report time.
   */
  snapshot(): EnterpriseLocalUsage {
    const now = this.now()
    const today = dateKey(now)
    const month = today.slice(0, 7)
    const models = new Map<string, { tokens: number; requests: number }>()
    let monthTokens = 0
    for (const [day, rows] of this.local) {
      if (!day.startsWith(month)) continue
      for (const [model, row] of rows) {
        monthTokens += row.tokens
        const total = models.get(model) ?? { tokens: 0, requests: 0 }
        total.tokens += row.tokens
        total.requests += row.requests
        models.set(model, total)
      }
    }
    return {
      todayTokens: this.tokensOf(today),
      monthTokens,
      models: [...models.entries()]
        .map(([model, row]): EnterpriseUsageModel => ({ model, tokens: row.tokens, requests: row.requests }))
        .sort((left, right) => right.tokens - left.tokens),
      days: this.days(now),
      lastReportedAt: this.lastReportedAt ?? null,
    }
  }

  /**
   * Send every accumulated row for the signed-in account.
   * @param enabled - whether the deployment policy asks clients to report usage.
   * @returns fulfillment after the attempt settles; failures stay queued.
   */
  async flush(enabled: boolean): Promise<void> {
    if (!enabled) return
    await this.ready()
    if (this.flushing || this.pending.size === 0) return
    const session = this.options.sessions.latest()
    // Signed-out clients keep counting; the next flush after sign-in sends the rows.
    if (session === undefined) return
    const batch = [...this.pending.values()]
    this.pending.clear()
    this.flushing = true
    try {
      for (const [index, row] of batch.entries()) {
        const response = await this.options.fetch(new URL(USAGE_PATH, this.options.issuer), {
          method: 'POST',
          headers: {
            accept: 'application/json',
            authorization: `Bearer ${session.accessToken}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            model: row.model,
            inputTokens: row.inputTokens,
            outputTokens: row.outputTokens,
            requests: row.requests,
            cost: 0,
            source: 'dsh-host',
          }),
          signal: AbortSignal.timeout(this.options.timeoutMs),
        })
        if (!response.ok) {
          await response.body?.cancel()
          this.restore(batch.slice(index))
          this.fail(`The deployment refused a usage report with HTTP ${String(response.status)}`)
          return
        }
        await response.body?.cancel()
      }
      this.lastFailure = undefined
      this.lastReportedAt = this.now()
    } catch (error) {
      this.restore(batch)
      this.fail(`The usage report request failed: ${messageOf(error)}`)
    } finally {
      this.flushing = false
      this.schedulePersist()
    }
  }

  /** Add one settled call to the local calendar bucket, evicting retained days beyond the window. */
  private recordLocal(model: string, tokens: number): void {
    const day = dateKey(this.now())
    const rows = this.local.get(day) ?? new Map<string, { tokens: number; requests: number }>()
    const row = rows.get(model) ?? { tokens: 0, requests: 0 }
    row.tokens += tokens
    row.requests += 1
    rows.set(model, row)
    this.local.set(day, rows)
    this.pruneLocal()
  }

  /** Evict the oldest local day buckets beyond {@link RETAINED_DAYS}. */
  private pruneLocal(): void {
    if (this.local.size <= RETAINED_DAYS) return
    for (const key of this.local.keys()) {
      if (this.local.size <= RETAINED_DAYS) break
      this.local.delete(key)
    }
  }

  /** @param day - `YYYY-MM-DD` bucket. @returns tokens settled that day. */
  private tokensOf(day: string): number {
    const rows = this.local.get(day)
    if (rows === undefined) return 0
    let tokens = 0
    for (const row of rows.values()) tokens += row.tokens
    return tokens
  }

  /** @param now - Unix milliseconds. @returns the last seven calendar days, oldest first. */
  private days(now: number): { date: string; tokens: number }[] {
    const result: { date: string; tokens: number }[] = []
    for (let offset = LOCAL_DAYS - 1; offset >= 0; offset--) {
      const day = dateKey(now - offset * 86_400_000)
      result.push({ date: day, tokens: this.tokensOf(day) })
    }
    return result
  }

  /**
   * Send the retained seven-day local totals for custom-model reconciliation. The rows stay
   * retained, so the next flush replaces the same server rows.
   * @param enabled - whether the deployment policy asks clients to report usage.
   * @returns fulfillment after the attempt settles; failures are logged once per class.
   */
  async flushLocal(enabled: boolean): Promise<void> {
    if (!enabled) return
    await this.ready()
    if (this.flushingLocal || this.options.readDeviceId === undefined) return
    const session = this.options.sessions.latest()
    if (session === undefined || this.local.size === 0) return
    this.flushingLocal = true
    try {
      const deviceId = await this.options.readDeviceId()
      const rows: { deviceId: string; usageDate: string; model: string; tokens: number; requests: number }[] = []
      for (const day of this.days(this.now())) {
        const models = this.local.get(day.date)
        if (models === undefined) continue
        for (const [model, row] of models) {
          rows.push({ deviceId, usageDate: day.date, model, tokens: row.tokens, requests: row.requests })
        }
      }
      if (rows.length === 0) return
      const response = await this.options.fetch(new URL(LOCAL_USAGE_PATH, this.options.issuer), {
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
        this.fail(`The deployment refused a local-usage report with HTTP ${String(response.status)}`)
        return
      }
      await response.body?.cancel()
      this.lastFailure = undefined
    } catch (error) {
      this.fail(`The local-usage report request failed: ${messageOf(error)}`)
    } finally {
      this.flushingLocal = false
    }
  }

  /** Restore the stored local history and pending report rows before first use. */
  private async loadStored(): Promise<void> {
    const store = this.store
    if (store === undefined) return
    const record = await store.readRecord(USAGE_KEY)
    if (record === undefined) return
    if (record.kind !== 'grant') {
      throw new Error('the stored local usage record is not a grant')
    }
    const stored = parseStoredUsage(record.payload)
    if (stored === undefined) {
      throw new Error('the stored local usage record is invalid')
    }
    for (const day of stored.days) {
      const rows = this.local.get(day.date) ?? new Map<string, { tokens: number; requests: number }>()
      for (const entry of day.models) {
        const row = rows.get(entry.model) ?? { tokens: 0, requests: 0 }
        row.tokens += entry.tokens
        row.requests += entry.requests
        rows.set(entry.model, row)
      }
      this.local.set(day.date, rows)
    }
    this.pruneLocal()
    this.restorePending(stored.pending)
    if (stored.lastReportedAt !== null) {
      this.lastReportedAt = Math.max(this.lastReportedAt ?? 0, stored.lastReportedAt)
    }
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

  /** Write the current local history and pending rows until no newer mutation is queued. */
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
          this.options.logger.warn('enterprise-policy: persisting local usage history failed', error)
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
      lastReportedAt: this.lastReportedAt ?? null,
      days: [...this.local.entries()].map(([date, rows]) => ({
        date,
        models: [...rows.entries()].map(([model, row]) => ({
          model,
          tokens: row.tokens,
          requests: row.requests,
        })),
      })),
      pending: [...this.pending.values()].map(row => ({ ...row })),
    }
  }

  /** Merge restored pending rows into the accumulator, respecting the row cap. */
  private restorePending(rows: readonly UsageRecord[]): void {
    for (const row of rows) {
      const current = this.pending.get(row.model)
      if (current === undefined) {
        if (this.pending.size >= MAX_PENDING) continue
        this.pending.set(row.model, { ...row })
        continue
      }
      current.inputTokens += row.inputTokens
      current.outputTokens += row.outputTokens
      current.requests += row.requests
    }
  }

  /** Merge unsent rows back into the accumulator, respecting the row cap. */
  private restore(rows: readonly UsageRecord[]): void {
    this.restorePending(rows)
  }

  /** @param failure - one classified failure. */
  private fail(failure: string): void {
    if (failure === this.lastFailure) return
    this.lastFailure = failure
    this.options.logger.warn(`enterprise-policy: ${failure}`)
  }
}
