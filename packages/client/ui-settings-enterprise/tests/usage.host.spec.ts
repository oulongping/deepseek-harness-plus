/** Usage accumulation and the deployment report it flushes. */
import { describe, expect, it } from 'vitest'
import { credentialKey, type CredentialKey, type CredentialRecord } from '@deepseek-ai/dsh-credentials'
import type { EnterpriseSessionView, EnterpriseSessions } from '@deepseek-ai/dsh-enterprise-auth'
import { UsageReporter, type UsageHistoryStore } from '../src/usage.ts'

/** In-memory credential store for one usage record. */
class MemoryUsageStore implements UsageHistoryStore {
  private readonly records = new Map<CredentialKey, CredentialRecord>()

  seed(key: CredentialKey, record: CredentialRecord): void {
    this.records.set(key, record)
  }

  async readRecord(key: CredentialKey): Promise<CredentialRecord | undefined> {
    return this.records.get(key)
  }

  async modifyRecord(
    key: CredentialKey,
    mutate: (current: CredentialRecord | undefined) => Promise<CredentialRecord | undefined>,
  ): Promise<CredentialRecord | undefined> {
    const next = await mutate(this.records.get(key))
    if (next !== undefined) this.records.set(key, next)
    return next
  }
}

const ISSUER = 'https://auth.example.com'
const SESSION: EnterpriseSessionView = {
  subject: 'user-1', name: 'Alice', email: undefined, accessToken: 'token-1', expiresAt: 1,
}

/** Sessions service returning one fixed session. */
function sessions(latest: EnterpriseSessionView | undefined): EnterpriseSessions {
  return { issuer: ISSUER, latest: () => latest }
}

/** Fetch stub recording JSON reports and answering one mutable status. */
function stubFetch(status = 204): {
  fetch: (input: URL, init: RequestInit) => Promise<Response>
  reports: { url: string; authorization: string; body: unknown }[]
  status: { value: number }
} {
  const reports: { url: string; authorization: string; body: unknown }[] = []
  const current = { value: status }
  return {
    reports,
    status: current,
    fetch: async (input, init) => {
      reports.push({
        url: input.href,
        authorization: (init.headers as Record<string, string>).authorization ?? '',
        body: typeof init.body === 'string' ? JSON.parse(init.body) as Record<string, unknown> : {},
      })
      return new Response(null, { status: current.value })
    },
  }
}

describe('UsageReporter', () => {
  it('batches settled calls per model and reports them with the session token', async () => {
    const stub = stubFetch()
    const reporter = new UsageReporter({
      sessions: sessions(SESSION), issuer: ISSUER, timeoutMs: 1000, fetch: stub.fetch, logger: { warn: () => {} },
    })
    reporter.record('model-a', { inputTokens: 10, outputTokens: 2 })
    reporter.record('model-a', { inputTokens: 5, outputTokens: 3 })
    reporter.record('model-b', { inputTokens: 1, outputTokens: 1 })
    await reporter.flush(true)
    expect(stub.reports).toHaveLength(2)
    expect(stub.reports[0]).toMatchObject({
      url: `${ISSUER}/api/enterprise/usage`,
      authorization: 'Bearer token-1',
      body: { model: 'model-a', inputTokens: 15, outputTokens: 5, requests: 2, cost: 0, source: 'dsh-host' },
    })
    expect(stub.reports[1]?.body).toMatchObject({ model: 'model-b', requests: 1 })
    await reporter.flush(true)
    expect(stub.reports).toHaveLength(2)
  })

  it('keeps rows while telemetry is disabled or nobody is signed in', async () => {
    const stub = stubFetch()
    const current: { session: EnterpriseSessionView | undefined } = { session: undefined }
    const reporter = new UsageReporter({
      sessions: { issuer: ISSUER, latest: () => current.session }, issuer: ISSUER, timeoutMs: 1000, fetch: stub.fetch,
      logger: { warn: () => {} },
    })
    reporter.record('model-a', { inputTokens: 4, outputTokens: 1 })
    await reporter.flush(false)
    expect(stub.reports).toHaveLength(0)
    await reporter.flush(true)
    expect(stub.reports).toHaveLength(0)
    current.session = SESSION
    await reporter.flush(true)
    expect(stub.reports).toHaveLength(1)
  })

  it('retains unsent rows after a refusal and reports one warning', async () => {
    const stub = stubFetch(500)
    const warnings: string[] = []
    const reporter = new UsageReporter({
      sessions: sessions(SESSION), issuer: ISSUER, timeoutMs: 1000, fetch: stub.fetch,
      logger: { warn: (message) => { warnings.push(message) } },
    })
    reporter.record('model-a', { inputTokens: 4, outputTokens: 1 })
    await reporter.flush(true)
    await reporter.flush(true)
    expect(stub.reports).toHaveLength(2)
    expect(warnings).toHaveLength(1)
    stub.status.value = 204
    await reporter.flush(true)
    expect(stub.reports).toHaveLength(3)
    expect(stub.reports[2]?.body).toMatchObject({ model: 'model-a', inputTokens: 4, outputTokens: 1, requests: 1 })
  })

  it('ignores calls that reported no tokens', async () => {
    const stub = stubFetch()
    const reporter = new UsageReporter({
      sessions: sessions(SESSION), issuer: ISSUER, timeoutMs: 1000, fetch: stub.fetch, logger: { warn: () => {} },
    })
    reporter.record('model-a', { inputTokens: 0, outputTokens: 0 })
    await reporter.flush(true)
    expect(stub.reports).toHaveLength(0)
  })

  it('summarizes local usage by day and model independent of report delivery', async () => {
    const clock = { value: Date.UTC(2026, 11, 6, 9) }
    const stub = stubFetch(500)
    const reporter = new UsageReporter({
      sessions: sessions(SESSION), issuer: ISSUER, timeoutMs: 1000, fetch: stub.fetch,
      logger: { warn: () => {} }, now: () => clock.value,
    })
    clock.value = Date.UTC(2026, 11, 4, 9)
    reporter.record('model-b', { inputTokens: 10, outputTokens: 0 })
    clock.value = Date.UTC(2026, 11, 5, 9)
    reporter.record('model-a', { inputTokens: 20, outputTokens: 5 })
    reporter.record('model-b', { inputTokens: 3, outputTokens: 1 })
    clock.value = Date.UTC(2026, 11, 6, 9)
    reporter.record('model-a', { inputTokens: 6, outputTokens: 2 })

    const snapshot = reporter.snapshot()
    expect(snapshot.todayTokens).toBe(8)
    expect(snapshot.monthTokens).toBe(47)
    expect(snapshot.models).toEqual([
      { model: 'model-a', tokens: 33, requests: 2 },
      { model: 'model-b', tokens: 14, requests: 2 },
    ])
    expect(snapshot.days).toHaveLength(7)
    expect(snapshot.days.at(-1)).toEqual({ date: '2026-12-06', tokens: 8 })
    expect(snapshot.days.at(-3)).toEqual({ date: '2026-12-04', tokens: 10 })
    expect(snapshot.days[0]).toEqual({ date: '2026-11-30', tokens: 0 })
    expect(snapshot.lastReportedAt).toBeNull()

    stub.status.value = 204
    await reporter.flush(true)
    expect(reporter.snapshot().lastReportedAt).toBe(clock.value)
  })

  it('retains only the recent local calendar window', () => {
    const clock = { value: Date.UTC(2026, 0, 1, 9) }
    const reporter = new UsageReporter({
      sessions: sessions(SESSION), issuer: ISSUER, timeoutMs: 1000, fetch: stubFetch().fetch,
      logger: { warn: () => {} }, now: () => clock.value,
    })
    for (let day = 0; day < 40; day++) {
      clock.value = Date.UTC(2026, 0, 1 + day, 9)
      reporter.record('model-a', { inputTokens: 1, outputTokens: 0 })
    }
    expect(reporter.snapshot().todayTokens).toBe(1)
    expect(reporter.snapshot().monthTokens).toBe(9)
  })

  it('reports retained local totals for reconciliation with the installation id', async () => {
    const clock = { value: Date.UTC(2026, 11, 6, 9) }
    const stub = stubFetch()
    const reporter = new UsageReporter({
      sessions: sessions(SESSION), issuer: ISSUER, timeoutMs: 1000, fetch: stub.fetch,
      logger: { warn: () => {} }, now: () => clock.value, readDeviceId: async () => 'device-1',
    })
    reporter.record('custom/model', { inputTokens: 10, outputTokens: 5 })
    await reporter.flushLocal(true)
    expect(stub.reports).toHaveLength(1)
    expect(stub.reports[0]?.url).toBe(`${ISSUER}/api/enterprise/local-usage`)
    expect(stub.reports[0]?.body).toEqual([
      { deviceId: 'device-1', usageDate: '2026-12-06', model: 'custom/model', tokens: 15, requests: 1 },
    ])
  })

  it('skips local reports while disabled, signed out, unaddressed, or outside the window', async () => {
    const clock = { value: Date.UTC(2026, 11, 6, 9) }
    const stub = stubFetch()
    const current: { session: EnterpriseSessionView | undefined } = { session: undefined }
    const reporter = new UsageReporter({
      sessions: { issuer: ISSUER, latest: () => current.session }, issuer: ISSUER, timeoutMs: 1000,
      fetch: stub.fetch, logger: { warn: () => {} }, now: () => clock.value, readDeviceId: async () => 'device-1',
    })
    reporter.record('custom/model', { inputTokens: 1, outputTokens: 0 })
    await reporter.flushLocal(false)
    await reporter.flushLocal(true)
    current.session = SESSION
    clock.value = Date.UTC(2026, 11, 20, 9)
    await reporter.flushLocal(true)
    expect(stub.reports).toHaveLength(0)

    const unaddressed = new UsageReporter({
      sessions: sessions(SESSION), issuer: ISSUER, timeoutMs: 1000, fetch: stub.fetch,
      logger: { warn: () => {} }, now: () => clock.value,
    })
    unaddressed.record('custom/model', { inputTokens: 1, outputTokens: 0 })
    await unaddressed.flushLocal(true)
    expect(stub.reports).toHaveLength(0)
  })

  it('logs one warning per local-report failure', async () => {
    const stub = stubFetch(500)
    const warnings: string[] = []
    const reporter = new UsageReporter({
      sessions: sessions(SESSION), issuer: ISSUER, timeoutMs: 1000, fetch: stub.fetch,
      logger: { warn: (message) => { warnings.push(message) } },
      readDeviceId: async () => 'device-1',
    })
    reporter.record('custom/model', { inputTokens: 1, outputTokens: 0 })
    await reporter.flushLocal(true)
    await reporter.flushLocal(true)
    expect(stub.reports).toHaveLength(2)
    expect(warnings).toHaveLength(1)
  })

  it('persists local history, pending reports, and the last report time across restarts', async () => {
    const clock = { value: Date.UTC(2026, 11, 4, 9) }
    const store = new MemoryUsageStore()
    const first = new UsageReporter({
      sessions: sessions(SESSION), issuer: ISSUER, timeoutMs: 1000, fetch: stubFetch(500).fetch,
      logger: { warn: () => {} }, now: () => clock.value, store,
    })
    await first.ready()
    first.record('model-b', { inputTokens: 10, outputTokens: 0 })
    clock.value = Date.UTC(2026, 11, 5, 9)
    first.record('model-a', { inputTokens: 20, outputTokens: 5 })
    first.record('model-b', { inputTokens: 3, outputTokens: 1 })
    clock.value = Date.UTC(2026, 11, 6, 9)
    first.record('model-a', { inputTokens: 6, outputTokens: 2 })
    await first.flush(true)
    await first.flushWrites()
    const before = first.snapshot()
    expect(before.lastReportedAt).toBeNull()

    const secondStub = stubFetch(204)
    const second = new UsageReporter({
      sessions: sessions(SESSION), issuer: ISSUER, timeoutMs: 1000, fetch: secondStub.fetch,
      logger: { warn: () => {} }, now: () => clock.value, store,
    })
    await second.ready()
    expect(second.snapshot()).toEqual(before)
    await second.flush(true)
    await second.flushWrites()
    expect(secondStub.reports).toHaveLength(2)
    expect(secondStub.reports[0]?.body).toMatchObject({
      model: 'model-b', inputTokens: 13, outputTokens: 1, requests: 2,
    })
    expect(secondStub.reports[1]?.body).toMatchObject({
      model: 'model-a', inputTokens: 26, outputTokens: 7, requests: 2,
    })
    const after = second.snapshot()
    expect(after.lastReportedAt).toBe(clock.value)

    const third = new UsageReporter({
      sessions: sessions(SESSION), issuer: ISSUER, timeoutMs: 1000, fetch: stubFetch().fetch,
      logger: { warn: () => {} }, now: () => clock.value, store,
    })
    await third.ready()
    expect(third.snapshot()).toEqual(after)
  })

  it('merges calls recorded before stored history finishes loading', async () => {
    const clock = { value: Date.UTC(2026, 11, 6, 9) }
    const store = new MemoryUsageStore()
    const seed = new UsageReporter({
      sessions: sessions(SESSION), issuer: ISSUER, timeoutMs: 1000, fetch: stubFetch().fetch,
      logger: { warn: () => {} }, now: () => clock.value, store,
    })
    await seed.ready()
    seed.record('model-a', { inputTokens: 5, outputTokens: 5 })
    await seed.flushWrites()

    const restarted = new UsageReporter({
      sessions: sessions(SESSION), issuer: ISSUER, timeoutMs: 1000, fetch: stubFetch().fetch,
      logger: { warn: () => {} }, now: () => clock.value, store,
    })
    restarted.record('model-a', { inputTokens: 2, outputTokens: 2 })
    await restarted.ready()
    expect(restarted.snapshot().todayTokens).toBe(14)
    await restarted.flushWrites()

    const third = new UsageReporter({
      sessions: sessions(SESSION), issuer: ISSUER, timeoutMs: 1000, fetch: stubFetch().fetch,
      logger: { warn: () => {} }, now: () => clock.value, store,
    })
    await third.ready()
    expect(third.snapshot().todayTokens).toBe(14)
  })

  it('warns and ignores an invalid stored usage record', async () => {
    const store = new MemoryUsageStore()
    store.seed(credentialKey('enterprise-policy', 'usage'), {
      kind: 'grant',
      payload: { version: 1, lastReportedAt: null, days: 'invalid', pending: [] },
    })
    const warnings: string[] = []
    const reporter = new UsageReporter({
      sessions: sessions(SESSION), issuer: ISSUER, timeoutMs: 1000, fetch: stubFetch().fetch,
      logger: { warn: (message) => { warnings.push(message) } }, store,
    })
    await reporter.ready()
    expect(reporter.snapshot().monthTokens).toBe(0)
    expect(warnings).toEqual(['enterprise-policy: reading local usage history failed'])
  })
})
