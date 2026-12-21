/** Plugin and skill call accounting: per-day totals, installed-package filtering, persistence, and skill extraction. */
import { describe, expect, it } from 'vitest'
import type { CredentialKey, CredentialRecord } from '@deepseek-ai/dsh-credentials'
import type { EnterpriseSessionView, EnterpriseSessions } from '@deepseek-ai/dsh-enterprise-auth'
import {
  expertPresetPackageName, mcpToolPackageName, PluginUsageReporter, skillInvocationName, skillToolName,
  type PluginUsageStore,
} from '../src/plugin-usage.ts'

/** In-memory credential store for one usage record. */
class MemoryUsageStore implements PluginUsageStore {
  readonly records = new Map<CredentialKey, CredentialRecord>()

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

/** One reported call-usage row. */
interface UsageRow {
  deviceId: string
  pluginName: string
  usageDate: string
  calls: number
}

/** Fetch stub recording JSON reports and answering one mutable status. */
function stubFetch(status = 204): {
  fetch: (input: URL, init: RequestInit) => Promise<Response>
  reports: { url: string; authorization: string; body: UsageRow[] }[]
  status: { value: number }
} {
  const reports: { url: string; authorization: string; body: UsageRow[] }[] = []
  const current = { value: status }
  return {
    reports,
    status: current,
    fetch: async (input, init) => {
      reports.push({
        url: input.href,
        authorization: (init.headers as Record<string, string>).authorization ?? '',
        body: JSON.parse(init.body as string) as UsageRow[],
      })
      return new Response(null, { status: current.value })
    },
  }
}

const installed = new Set(['@acme/kb', '@skills/alpha'])

describe('PluginUsageReporter', () => {
  it('reports cumulative daily totals for installed packages only', async () => {
    const stub = stubFetch()
    const reporter = new PluginUsageReporter({
      sessions: sessions(SESSION), issuer: ISSUER, timeoutMs: 1000, fetch: stub.fetch, logger: { warn: () => {} },
      now: () => Date.UTC(2026, 11, 20, 8), readDeviceId: async () => 'device-1',
      reportablePackages: async () => installed,
    })
    reporter.record('@acme/kb')
    reporter.record('@acme/kb')
    reporter.record('@skills/alpha')
    reporter.record('@deepseek-ai/dsh-shipped-tool')
    await reporter.flush(true)
    expect(stub.reports).toHaveLength(1)
    expect(stub.reports[0]).toMatchObject({
      url: `${ISSUER}/api/enterprise/plugin-usage`,
      authorization: 'Bearer token-1',
    })
    expect(stub.reports[0]?.body).toEqual([
      { deviceId: 'device-1', pluginName: '@acme/kb', usageDate: '2026-12-20', calls: 2 },
      { deviceId: 'device-1', pluginName: '@skills/alpha', usageDate: '2026-12-20', calls: 1 },
    ])
  })

  it('skips reporting while disabled, signed out, or without installed packages', async () => {
    const stub = stubFetch()
    const current: { session: EnterpriseSessionView | undefined } = { session: undefined }
    let packages: ReadonlySet<string> | undefined = undefined
    const reporter = new PluginUsageReporter({
      sessions: { issuer: ISSUER, latest: () => current.session }, issuer: ISSUER, timeoutMs: 1000, fetch: stub.fetch,
      logger: { warn: () => {} }, readDeviceId: async () => 'device-1',
      reportablePackages: async () => packages,
    })
    reporter.record('@acme/kb')
    await reporter.flush(false)
    expect(stub.reports).toHaveLength(0)
    await reporter.flush(true)
    expect(stub.reports).toHaveLength(0)
    current.session = SESSION
    await reporter.flush(true)
    expect(stub.reports).toHaveLength(0)
    packages = installed
    await reporter.flush(true)
    expect(stub.reports).toHaveLength(1)
  })

  it('keeps local totals across restarts and logs one warning per failure class', async () => {
    const stub = stubFetch(500)
    const store = new MemoryUsageStore()
    const warnings: string[] = []
    const first = new PluginUsageReporter({
      sessions: sessions(SESSION), issuer: ISSUER, timeoutMs: 1000, fetch: stub.fetch,
      logger: { warn: (message) => { warnings.push(message) } }, now: () => Date.UTC(2026, 11, 20, 8),
      readDeviceId: async () => 'device-1', reportablePackages: async () => installed, store,
    })
    first.record('@acme/kb')
    await first.flushWrites()
    await first.flush(true)
    expect(warnings).toHaveLength(1)

    stub.status.value = 204
    const second = new PluginUsageReporter({
      sessions: sessions(SESSION), issuer: ISSUER, timeoutMs: 1000, fetch: stub.fetch,
      logger: { warn: (message) => { warnings.push(message) } }, now: () => Date.UTC(2026, 11, 20, 8),
      readDeviceId: async () => 'device-1', reportablePackages: async () => installed, store,
    })
    await second.ready()
    second.record('@acme/kb')
    await second.flush(true)
    expect(stub.reports.at(-1)?.body).toEqual([
      { deviceId: 'device-1', pluginName: '@acme/kb', usageDate: '2026-12-20', calls: 2 },
    ])
  })

  it('extracts skill names from skill tool arguments and user message sources', () => {
    expect(skillToolName({ name: 'alpha' })).toBe('alpha')
    expect(skillToolName({ name: '  alpha  ' })).toBe('alpha')
    expect(skillToolName({})).toBeUndefined()
    expect(skillToolName(null)).toBeUndefined()
    expect(skillInvocationName({ kind: 'skill-invocation', name: 'beta', form: 'instructions' })).toBe('beta')
    expect(skillInvocationName({ kind: 'user' })).toBeUndefined()
    expect(skillInvocationName('x')).toBeUndefined()
    expect(expertPresetPackageName('skills-expert-weekly-report')).toBe('@experts/weekly-report')
    expect(expertPresetPackageName('standard')).toBeUndefined()
    expect(expertPresetPackageName('skills-expert-')).toBeUndefined()
    expect(mcpToolPackageName('mcp__memory__remember')).toBe('@mcp/memory')
    expect(mcpToolPackageName('skill')).toBeUndefined()
  })
})
