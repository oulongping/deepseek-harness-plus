/**
 * Host-side usage accounting for the private deployment. Token counts from
 * settled assistant messages accumulate per model and flush in one batched
 * report; a failed flush keeps its records for the next attempt.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/usage
 */
import type { EnterpriseSessions } from '@deepseek-ai/dsh-enterprise-auth'
import type { EnterpriseLocalUsage, EnterpriseUsageModel } from './types.ts'

/** Usage endpoint of the identity service. */
const USAGE_PATH = '/api/enterprise/usage'
/** Local-usage endpoint used for custom-model reconciliation. */
const LOCAL_USAGE_PATH = '/api/enterprise/local-usage'
/** Largest number of model rows one Host keeps while reports are failing. */
const MAX_PENDING = 200
/** Calendar days of local usage the page shows. */
const LOCAL_DAYS = 7
/** Calendar days of local usage the Host retains. */
const RETAINED_DAYS = 31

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
}

/** @param error - a rejection. @returns its message without rendering a non-Error as `unknown`. */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** @param time - Unix milliseconds. @returns the UTC calendar date as `YYYY-MM-DD`. */
function dateKey(time: number): string {
  return new Date(time).toISOString().slice(0, 10)
}

/** Accumulates per-model token usage and reports it for the signed-in session. */
export class UsageReporter {
  private readonly pending = new Map<string, { model: string; inputTokens: number; outputTokens: number; requests: number }>()
  /** Local per-day, per-model totals retained after reports leave {@link pending}. */
  private readonly local = new Map<string, Map<string, { tokens: number; requests: number }>>()
  private readonly now: () => number
  private flushing = false
  private flushingLocal = false
  private lastFailure: string | undefined
  private lastReportedAt: number | undefined

  /** @param options - sessions, deployment address, deadline, fetch, clock, and logger. */
  constructor(private readonly options: UsageReporterOptions) {
    this.now = options.now ?? (() => Date.now())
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
      if (this.pending.size >= MAX_PENDING) return
      this.pending.set(model, { model, inputTokens, outputTokens, requests: 1 })
      return
    }
    row.inputTokens += inputTokens
    row.outputTokens += outputTokens
    row.requests += 1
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
    if (!enabled || this.flushing || this.pending.size === 0) return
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
    if (!enabled || this.flushingLocal || this.options.readDeviceId === undefined) return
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

  /** Merge unsent rows back into the accumulator, respecting the row cap. */
  private restore(rows: readonly UsageRecord[]): void {    for (const row of rows) {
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

  /** @param failure - one classified failure. */
  private fail(failure: string): void {
    if (failure === this.lastFailure) return
    this.lastFailure = failure
    this.options.logger.warn(`enterprise-policy: ${failure}`)
  }
}
