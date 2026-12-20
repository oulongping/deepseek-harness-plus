/** Device presence and policy acknowledgement the Host reports to the deployment. */
import { describe, expect, it } from 'vitest'
import type { CredentialRecord } from '@deepseek-ai/dsh-credentials'
import type { EnterpriseSessionView, EnterpriseSessions } from '@deepseek-ai/dsh-enterprise-auth'
import {
  DeviceIdentity, type DeviceEnvironment, type DeviceRecordStore, HeartbeatReporter, collectInstalledReports,
  hostDeviceEnvironment, installedPluginReports, mergeInstalledReports,
} from '../src/heartbeat.ts'

const ISSUER = 'https://auth.example.com'
const SESSION: EnterpriseSessionView = {
  subject: 'user-1', name: 'Alice', email: undefined, accessToken: 'token-1', expiresAt: 1,
}
const ENVIRONMENT: DeviceEnvironment = {
  deviceName: 'studio', platform: 'macOS', arch: 'arm64', appVersion: '0.2.3',
}

/** Sessions service returning one fixed session. */
function sessions(latest: EnterpriseSessionView | undefined): EnterpriseSessions {
  return { issuer: ISSUER, latest: () => latest }
}

/** Fetch stub recording heartbeat bodies and answering one mutable status. */
function stubFetch(status = 200): {
  fetch: (input: URL, init: RequestInit) => Promise<Response>
  reports: { url: string; authorization: string; body: Record<string, unknown> }[]
  status: { value: number }
} {
  const reports: { url: string; authorization: string; body: Record<string, unknown> }[] = []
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

describe('HeartbeatReporter', () => {
  it('reports the installation and the policy version it applied', async () => {
    const stub = stubFetch()
    const reporter = new HeartbeatReporter({
      sessions: sessions(SESSION), issuer: ISSUER, timeoutMs: 1000, fetch: stub.fetch, logger: { warn: () => {} },
      identity: { id: async () => 'device-1' }, environment: ENVIRONMENT, policyVersion: () => 'policy-a',
      installedPlugins: async () => [{ name: '@local/startup-animation', version: '1.0.2' }],
    })
    await reporter.flush()
    expect(stub.reports).toEqual([{
      url: `${ISSUER}/api/enterprise/heartbeat`,
      authorization: 'Bearer token-1',
      body: {
        deviceId: 'device-1', deviceName: 'studio', platform: 'macOS', arch: 'arm64',
        appVersion: '0.2.3', policyVersion: 'policy-a',
        installedPlugins: [{ name: '@local/startup-animation', version: '1.0.2' }],
      },
    }])
  })

  it('skips signed-out clients and omits a policy version that was never read', async () => {
    const signedOut = stubFetch()
    const reporter = new HeartbeatReporter({
      sessions: sessions(undefined), issuer: ISSUER, timeoutMs: 1000, fetch: signedOut.fetch,
      logger: { warn: () => {} }, identity: { id: async () => 'device-1' },
      environment: ENVIRONMENT, policyVersion: () => 'policy-a', installedPlugins: async () => [],
    })
    await reporter.flush()
    expect(signedOut.reports).toHaveLength(0)

    const stub = stubFetch()
    const unread = new HeartbeatReporter({
      sessions: sessions(SESSION), issuer: ISSUER, timeoutMs: 1000, fetch: stub.fetch,
      logger: { warn: () => {} }, identity: { id: async () => 'device-1' },
      environment: ENVIRONMENT, policyVersion: () => undefined, installedPlugins: async () => [],
    })
    await unread.flush()
    expect(stub.reports[0]?.body).not.toHaveProperty('policyVersion')
  })

  it('omits the installed plugin list when the Host cannot read it', async () => {
    const unavailable = stubFetch()
    const reporter = new HeartbeatReporter({
      sessions: sessions(SESSION), issuer: ISSUER, timeoutMs: 1000, fetch: unavailable.fetch,
      logger: { warn: () => {} }, identity: { id: async () => 'device-1' },
      environment: ENVIRONMENT, policyVersion: () => 'policy-a', installedPlugins: async () => undefined,
    })
    await reporter.flush()
    expect(unavailable.reports[0]?.body).not.toHaveProperty('installedPlugins')

    const stub = stubFetch()
    const warnings: string[] = []
    const failing = new HeartbeatReporter({
      sessions: sessions(SESSION), issuer: ISSUER, timeoutMs: 1000, fetch: stub.fetch,
      logger: { warn: (message) => { warnings.push(message) } }, identity: { id: async () => 'device-1' },
      environment: ENVIRONMENT, policyVersion: () => 'policy-a',
      installedPlugins: async () => { throw new Error('manager down') },
    })
    await failing.flush()
    expect(stub.reports).toHaveLength(1)
    expect(stub.reports[0]?.body).not.toHaveProperty('installedPlugins')
    expect(warnings).toEqual(['enterprise-policy: Reading installed plugins failed: manager down'])
  })

  it('reports one warning per failure class and recovers after a refusal', async () => {
    const stub = stubFetch(500)
    const warnings: string[] = []
    const reporter = new HeartbeatReporter({
      sessions: sessions(SESSION), issuer: ISSUER, timeoutMs: 1000, fetch: stub.fetch,
      logger: { warn: (message) => { warnings.push(message) } }, identity: { id: async () => 'device-1' },
      environment: ENVIRONMENT, policyVersion: () => 'policy-a', installedPlugins: async () => [],
    })
    await reporter.flush()
    await reporter.flush()
    expect(warnings).toHaveLength(1)
    stub.status.value = 200
    await reporter.flush()
    expect(stub.reports).toHaveLength(3)
    expect(warnings).toHaveLength(1)
  })

  it('reports the running platform and architecture', () => {
    const environment = hostDeviceEnvironment('1.2.3')
    expect(environment.appVersion).toBe('1.2.3')
    expect(environment.deviceName.length).toBeGreaterThan(0)
    expect(environment.platform).toMatch(/^(macOS|Windows|Linux)$/u)
    expect(environment.arch.length).toBeGreaterThan(0)
  })
})

describe('installedPluginReports', () => {
  it('keeps installed profile bundles and drops shipped, missing, and uninstalled ones', () => {
    expect(installedPluginReports([
      { name: '@local/startup-animation', installed: true, availability: 'profile', version: '1.0.2' },
      { name: 'dsh-shipped', installed: true, availability: 'installation', version: '0.9.0' },
      { name: '@acme/catalog', installed: false, availability: 'missing' },
      { name: '@acme/local', installed: true, availability: 'profile' },
    ])).toEqual([
      { name: '@local/startup-animation', version: '1.0.2' },
      { name: '@acme/local', version: '' },
    ])
  })
})

describe('mergeInstalledReports', () => {
  it('adds installed skill packages once and keeps an already reported plugin package', () => {
    expect(mergeInstalledReports(
      [{ name: '@acme/demo', version: '1.0.0' }],
      [
        { name: '@skills/market-skill', version: '2.1.0' },
        { name: '@acme/demo', version: '9.9.9' },
        { name: '', version: '1.0.0' },
      ],
    )).toEqual([
      { name: '@acme/demo', version: '1.0.0' },
      { name: '@skills/market-skill', version: '2.1.0' },
    ])
  })
})

describe('collectInstalledReports', () => {
  const logger = { warn: () => {} }

  it('reports library skills even when the Host has no plugin manager', async () => {
    expect(await collectInstalledReports({
      skills: { installedSkills: () => [{ name: '@skills/alpha', version: '1.0.0' }] },
      logger,
    })).toEqual([{ name: '@skills/alpha', version: '1.0.0' }])
  })

  it('merges manager bundles with skills and omits the field when a source fails or none exists', async () => {
    const manager = {
      listBundles: async () => [
        { name: '@acme/kb', installed: true, availability: 'profile' as const, version: '1.2.0' },
        { name: 'shipped', installed: true, availability: 'installation' as const },
      ],
    }
    expect(await collectInstalledReports({
      manager,
      skills: { installedSkills: () => [{ name: '@skills/alpha', version: '1.0.0' }] },
      logger,
    })).toEqual([
      { name: '@acme/kb', version: '1.2.0' },
      { name: '@skills/alpha', version: '1.0.0' },
    ])
    expect(await collectInstalledReports({ logger })).toBeUndefined()
    const warnings: string[] = []
    expect(await collectInstalledReports({
      manager: { listBundles: async () => { throw new Error('manager down') } },
      skills: { installedSkills: () => [{ name: '@skills/alpha', version: '1.0.0' }] },
      logger: { warn: (message) => { warnings.push(message) } },
    })).toBeUndefined()
    expect(warnings).toEqual(['enterprise-policy: Reading installed plugins failed'])
  })
})

describe('DeviceIdentity', () => {
  /** In-memory record store implementing the write path the identity uses. */
  function store(): DeviceRecordStore & { stored: CredentialRecord | undefined } {
    const state: { stored: CredentialRecord | undefined } = { stored: undefined }
    return {
      get stored() { return state.stored },
      async modifyRecord(_key, mutate) {
        const next = await mutate(state.stored)
        if (next !== undefined) state.stored = next
        return state.stored
      },
    }
  }

  it('keeps one generated id across reporter instances', async () => {
    const records = store()
    const first = await new DeviceIdentity(records).id()
    expect(first).toMatch(/^[0-9a-f-]{36}$/u)
    expect(await new DeviceIdentity(records).id()).toBe(first)
  })

  it('keeps one id per process without a credential store', async () => {
    const identity = new DeviceIdentity(undefined)
    expect(await identity.id()).toBe(await identity.id())
  })
})
