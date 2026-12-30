/** The deployment policy reader and the plugin-index synchronization it drives. */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { EnterpriseSessionView, EnterpriseSessions } from '@deepseek-ai/dsh-enterprise-auth'
import { EnterprisePolicyError, PolicyReader, parseClientConfig } from '../src/policy.ts'
import { EnterprisePolicySync } from '../src/enterprise-policy.ts'
import { createPolicyCache } from '../src/policy-cache.ts'

const ISSUER = 'https://auth.example.com'
const SESSION: EnterpriseSessionView = {
  subject: 'user-1', name: 'Alice', email: 'alice@example.com', accessToken: 'token-1', expiresAt: 1,
}
const INDEX = `${ISSUER}/api/enterprise/plugin-market/index.json`

/** One deployment response with the fields the page renders. */
function deployment(pluginIndexUrl: string | null = INDEX): Record<string, unknown> {
  return {
    orgName: 'Nebula',
    policyVersion: 'policy-a',
    department: '研发中心',
    team: '平台组',
    roles: ['USER', 'AUDITOR'],
    dshInstance: 'dsh:instance-local',
    lastSeenAt: '2023-11-14T22:13:20.000Z',
    models: [
      { id: 'deepseek-v4.1', name: 'DeepSeek-V4.1', provider: 'DeepSeek', enabled: true, contextWindow: 128000, capabilities: ['推理', '工具'] },
      { id: 'qwen2.5-72b', name: 'Qwen2.5-72B', provider: 'Local', enabled: true, contextWindow: 32768, protocol: 'openai-chat' },
    ],
    defaultModel: 'deepseek-v4.1',
    reasoningEffort: 'high',
    clientPolicy: {
      minVersion: '0.2.3', updateChannel: 'stable', telemetryEnabled: true,
      allowedPlatforms: ['macOS', 'Windows'], allowExternalEndpoints: false, diagnosticsUpload: true,
    },
    updateChannel: {
      channel: 'stable', version: '0.2.4', rolloutPercent: 50, mandatory: true, paused: false,
      publishedAt: '2026-12-05', deadline: '2026-12-08', notes: 'Fixes',
      releaseNotes: ['Fix memory growth', 'Offline plugin import'], eligible: true, allowDowngrade: false,
    },
    monthlyTokens: 1000,
    monthlyCost: 10,
    usedTokens: 250,
    usedCost: 1.5,
    overLimit: false,
    overLimitAction: 'WARN',
    degradeModel: '',
    allowCustomModels: true,
    pluginIndexUrl,
    updateHistory: [
      { channel: 'stable', version: '0.2.3', publishedAt: '2026-12-04', notes: '常规更新', releaseNotes: ['Plugin market fix'] },
      { channel: 'beta', version: '0.2.2', publishedAt: 'bad', notes: 7, releaseNotes: ['Ignored', 3] },
      { channel: 'stable' },
    ],
    plugins: [
      {
        name: '@acme/guard', title: '数据导出守卫', description: '阻断敏感外发', author: 'Alice',
        version: '0.9.1', spec: '@acme/guard@0.9.1', distribution: 'REQUIRED',
      },
      { name: '@acme/kb', version: '1.0.0', spec: '@acme/kb@1.0.0' },
      { name: 'broken' },
    ],
  }
}

/** Fetch stub returning one JSON body and remembering its requests. */
function stubFetch(body: unknown, init: ResponseInit = { status: 200 }): {
  fetch: (input: URL, init: RequestInit) => Promise<Response>
  requests: { url: string; headers: Record<string, string> }[]
} {
  const requests: { url: string; headers: Record<string, string> }[] = []
  return {
    requests,
    fetch: async (input, request) => {
      requests.push({ url: input.href, headers: { ...(request.headers as Record<string, string>) } })
      return new Response(typeof body === 'string' ? body : JSON.stringify(body), init)
    },
  }
}

/** Sessions service returning one fixed session. */
function sessions(latest: EnterpriseSessionView | undefined): EnterpriseSessions {
  return { issuer: ISSUER, latest: () => latest }
}

/** In-memory plugin market recording every replacement. */
class TestMarket {
  indexes: string[]
  writes: string[][] = []

  constructor(initial: string[]) {
    this.indexes = initial
  }

  listIndexes(): { url: string }[] {
    return this.indexes.map(url => ({ url }))
  }

  async setIndexes(urls: string[]): Promise<void> {
    this.writes.push(urls)
    this.indexes = urls
  }
}

describe('parseClientConfig', () => {
  it('reads the effective tool policy and device revocation flag', () => {
    const snapshot = parseClientConfig(
      {
        ...deployment(),
        toolPolicy: { allowed: ['read_file'], denied: ['bash'] },
        deviceRevoked: true,
      },
      { subject: 'user-1', name: 'Alice', email: undefined },
      42,
    )
    expect(snapshot.toolPolicy).toEqual({ allowed: ['read_file'], denied: ['bash'] })
    expect(snapshot.deviceRevoked).toBe(true)
  })

  it('keeps explicit and legacy rollback reasons separate from release notes', () => {
    const body = deployment()
    body.updateChannel = {
      ...(body.updateChannel as Record<string, unknown>),
      version: '0.2.3', notes: '旧版本说明', allowDowngrade: true, rollbackReason: '回滚原因',
    }
    body.updateHistory = [
      { channel: 'stable', version: '0.2.3', publishedAt: '2026-12-04', notes: '旧版本说明', releaseNotes: ['Fix'], rollbackReason: '回滚原因' },
      { channel: 'stable', version: '0.2.2', publishedAt: '2026-12-03', notes: '回滚到 0.2.2 · 历史原因', releaseNotes: ['Old fix'] },
    ]
    const snapshot = parseClientConfig(body, SESSION, 1)
    expect(snapshot.update).toMatchObject({ notes: '旧版本说明', rollbackReason: '回滚原因', allowDowngrade: true })
    expect(snapshot.updateHistory).toEqual([
      { channel: 'stable', version: '0.2.3', publishedAt: '2026-12-04', notes: '旧版本说明', releaseNotes: ['Fix'], rollbackReason: '回滚原因' },
      { channel: 'stable', version: '0.2.2', publishedAt: '2026-12-03', notes: '', releaseNotes: ['Old fix'], rollbackReason: '历史原因' },
    ])
    body.updateChannel = {
      ...(body.updateChannel as Record<string, unknown>),
      notes: '回滚到 0.2.3 · 旧原因', rollbackReason: undefined,
    }
    const legacy = parseClientConfig(body, SESSION, 1)
    expect(legacy.update).toMatchObject({ notes: '', rollbackReason: '旧原因', allowDowngrade: true })
  })

  it('defaults absent tool policy and revocation fields', () => {
    const snapshot = parseClientConfig(deployment(), { subject: 'user-1', name: 'Alice', email: undefined }, 42)
    expect(snapshot.toolPolicy).toEqual({ allowed: [], denied: [] })
    expect(snapshot.deviceRevoked).toBe(false)
  })

  it('normalizes the deployment response and keeps the signed-in identity', () => {
    const snapshot = parseClientConfig(deployment(), { subject: 'user-1', name: 'Alice', email: undefined }, 42)
    expect(snapshot).toMatchObject({
      fetchedAt: 42,
      policyVersion: 'policy-a',
      identity: {
        subject: 'user-1', name: 'Alice', email: undefined,
        department: '研发中心', team: '平台组', roles: ['USER', 'AUDITOR'], instance: 'dsh:instance-local',
      },
      organization: 'Nebula',
      defaultModel: 'deepseek-v4.1',
      reasoningEffort: 'high',
      clientPolicy: {
        minVersion: '0.2.3', telemetryEnabled: true,
        allowedPlatforms: ['macOS', 'Windows'], allowExternalEndpoints: false, diagnosticsUpload: true,
      },
      update: {
        version: '0.2.4', rolloutPercent: 50, mandatory: true, paused: false,
        publishedAt: '2026-12-05', deadline: '2026-12-08', eligible: true, allowDowngrade: false,
        releaseNotes: ['Fix memory growth', 'Offline plugin import'],
      },
      quota: { monthlyTokens: 1000, usedTokens: 250, usedCost: 1.5, overLimit: false, overLimitAction: 'WARN' },
      allowCustomModels: true,
      pluginIndexUrl: INDEX,
      lastSeenAt: 1_700_000_000_000,
      updateHistory: [
        {
          channel: 'stable', version: '0.2.3', publishedAt: '2026-12-04', notes: '常规更新',
          releaseNotes: ['Plugin market fix'],
        },
        { channel: 'beta', version: '0.2.2', publishedAt: null, notes: '', releaseNotes: ['Ignored'] },
      ],
      plugins: [
        {
          name: '@acme/guard', title: '数据导出守卫', description: '阻断敏感外发', author: 'Alice', version: '0.9.1',
          spec: '@acme/guard@0.9.1', distribution: 'REQUIRED', installs: 0, downloads: 0, calls: 0,
        },
        {
          name: '@acme/kb', title: '@acme/kb', description: '', author: '', version: '1.0.0', spec: '@acme/kb@1.0.0',
          distribution: 'OPTIONAL', installs: 0, downloads: 0, calls: 0,
        },
      ],
    })
    expect(snapshot.models).toHaveLength(2)
    expect(snapshot.models[0]?.capabilities).toEqual(['推理', '工具'])
    expect(snapshot.models[0]?.protocol).toBe('anthropic')
    expect(snapshot.models[1]?.protocol).toBe('openai-chat')
  })

  it('parses account usage, distribution key, and signed plugin metadata', () => {
    const body = deployment()
    body.accountUsage = {
      todayTokens: 120,
      monthTokens: 450,
      monthRequests: 3,
      models: [{ model: 'deepseek-v4.1', tokens: 450, requests: 3 }],
      days: [{ date: '2026-12-18', tokens: 120, requests: 1 }],
    }
    body.distributionPublicKey = 'cHVibGlj'
    body.plugins = [{
      name: '@acme/demo', title: 'Demo', description: '', version: '1.0.0',
      spec: 'https://auth.example.com/api/enterprise/plugin-artifacts/1/package.tgz',
      distribution: 'REQUIRED', sha256: 'abc123', signature: 'c2ln', installs: 12, downloads: 78, calls: 345,
    }]
    const snapshot = parseClientConfig(body, SESSION, 1)
    expect(snapshot.accountUsage).toEqual({
      todayTokens: 120, monthTokens: 450, monthRequests: 3,
      models: [{ model: 'deepseek-v4.1', tokens: 450, requests: 3 }],
      days: [{ date: '2026-12-18', tokens: 120, requests: 1 }],
    })
    expect(snapshot.distributionPublicKey).toBe('cHVibGlj')
    expect(snapshot.plugins[0]).toMatchObject({ sha256: 'abc123', signature: 'c2ln', installs: 12, downloads: 78, calls: 345 })
  })

  it('accepts a numeric heartbeat timestamp and ignores an unparsable one', () => {
    const numeric = deployment()
    numeric.lastSeenAt = 42
    expect(parseClientConfig(numeric, SESSION, 1).lastSeenAt).toBe(42)
    const invalid = deployment()
    invalid.lastSeenAt = 'not-a-date'
    expect(parseClientConfig(invalid, SESSION, 1).lastSeenAt).toBeNull()
  })

  it('rejects a response without an organization or model catalog', () => {
    expect(() => parseClientConfig({}, SESSION, 1)).toThrow(EnterprisePolicyError)
    expect(() => parseClientConfig(null, SESSION, 1)).toThrow(EnterprisePolicyError)
    expect(() => parseClientConfig({ orgName: 'Nebula' }, SESSION, 1)).toThrow(EnterprisePolicyError)
  })

  it('drops an index address that is not fetchable HTTP(S)', () => {
    expect(parseClientConfig(deployment('file:///etc/passwd'), SESSION, 1).pluginIndexUrl).toBeNull()
    expect(parseClientConfig(deployment(''), SESSION, 1).pluginIndexUrl).toBeNull()
  })

  it('defaults an absent plugin catalog and drops unusable entries', () => {
    const absent = deployment()
    delete absent.plugins
    expect(parseClientConfig(absent, SESSION, 1).plugins).toEqual([])

    const mixed = deployment()
    mixed.plugins = [
      'not-a-record',
      { name: '@acme/no-spec' },
      { name: '@acme/minimal', spec: '@acme/minimal@1.0.0' },
    ]
    expect(parseClientConfig(mixed, SESSION, 1).plugins).toEqual([{
      name: '@acme/minimal', title: '@acme/minimal', description: '', author: '', version: '',
      spec: '@acme/minimal@1.0.0', distribution: 'OPTIONAL', installs: 0, downloads: 0, calls: 0,
    }])
  })
})

describe('PolicyReader', () => {
  it('reads the deployment config with the session bearer token', async () => {
    const stub = stubFetch(deployment())
    const reader = new PolicyReader({ issuer: ISSUER, timeoutMs: 1000, fetch: stub.fetch, now: () => 7 })
    const snapshot = await reader.read(SESSION)
    expect(stub.requests).toEqual([{
      url: `${ISSUER}/api/enterprise/config`,
      headers: { accept: 'application/json', authorization: 'Bearer token-1' },
    }])
    expect(snapshot.fetchedAt).toBe(7)
    expect(snapshot.organization).toBe('Nebula')
  })

  it('reports the installation identifier for rollout evaluation', async () => {
    const stub = stubFetch(deployment())
    const reader = new PolicyReader({
      issuer: ISSUER, timeoutMs: 1000, fetch: stub.fetch, readDeviceId: async () => 'device-1',
    })
    await reader.read(SESSION)
    expect(stub.requests[0]?.headers['x-dsh-device-id']).toBe('device-1')
  })

  it('classifies a refused request and a non-JSON body', async () => {
    const refused = new PolicyReader({ issuer: ISSUER, timeoutMs: 1000, fetch: stubFetch({}, { status: 401 }).fetch })
    await expect(refused.read(SESSION)).rejects.toMatchObject({ code: 'UPSTREAM_STATUS' })
    const invalid = new PolicyReader({ issuer: ISSUER, timeoutMs: 1000, fetch: stubFetch('not json').fetch })
    await expect(invalid.read(SESSION)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })

  it('classifies the deployment CLIENT_UNAUTHORIZED ApiError body', async () => {
    const denied = new PolicyReader({
      issuer: ISSUER,
      timeoutMs: 1000,
      fetch: stubFetch(
        { code: 'CLIENT_UNAUTHORIZED', message: '当前账号未获客户端使用授权', fieldErrors: {}, timestamp: '2026-12-19T00:00:00Z' },
        { status: 403 },
      ).fetch,
    })
    await expect(denied.read(SESSION)).rejects.toMatchObject({
      code: 'CLIENT_UNAUTHORIZED',
      message: '当前账号未获客户端使用授权',
    })
  })
})

describe('EnterprisePolicySync', () => {
  it('keeps the user indexes and appends the enterprise index once', async () => {
    const market = new TestMarket(['https://user.example.com/index.json'])
    const warnings: string[] = []
    let body = deployment()
    const sync = new EnterprisePolicySync({
      sessions: sessions(SESSION),
      reader: new PolicyReader({ issuer: ISSUER, timeoutMs: 1000, fetch: async () => new Response(JSON.stringify(body)) }),
      market,
      publishPluginIndex: true,
      logger: { warn: (message) => { warnings.push(message) } },
    })
    await sync.refresh()
    expect(market.indexes).toEqual(['https://user.example.com/index.json', INDEX])
    expect(market.writes).toHaveLength(1)
    expect(sync.current()?.organization).toBe('Nebula')
    await sync.refresh()
    expect(market.writes).toHaveLength(1)
    body = deployment('https://auth.example.com/api/enterprise/plugin-market/v2/index.json')
    await sync.refresh()
    expect(market.indexes).toEqual(['https://user.example.com/index.json', 'https://auth.example.com/api/enterprise/plugin-market/v2/index.json'])
    expect(warnings).toHaveLength(0)
  })

  it('reports one warning per failing read and keeps the previous snapshot', async () => {
    const market = new TestMarket([])
    const warnings: string[] = []
    let healthy = true
    const sync = new EnterprisePolicySync({
      sessions: sessions(SESSION),
      reader: new PolicyReader({
        issuer: ISSUER, timeoutMs: 1000,
        fetch: async () => new Response(healthy ? JSON.stringify(deployment()) : 'oops', { status: healthy ? 200 : 500 }),
      }),
      market,
      publishPluginIndex: true,
      logger: { warn: (message) => { warnings.push(message) } },
    })
    await sync.refresh()
    healthy = false
    await sync.refresh()
    await sync.refresh()
    expect(warnings).toHaveLength(1)
    expect(sync.current()?.organization).toBe('Nebula')
  })

  it('does not read before a browser signs in', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify(deployment())))
    const reader = new PolicyReader({ issuer: ISSUER, timeoutMs: 1000, fetch })
    const sync = new EnterprisePolicySync({
      sessions: sessions(undefined), reader, market: undefined, publishPluginIndex: true, logger: { warn: () => {} },
    })
    await sync.refresh()
    expect(fetch).not.toHaveBeenCalled()
    expect(sync.current()).toBeUndefined()
  })

  it('shares one read between concurrent refreshes', async () => {
    const pending = Promise.withResolvers<Response>()
    let calls = 0
    const sync = new EnterprisePolicySync({
      sessions: sessions(SESSION),
      reader: new PolicyReader({
        issuer: ISSUER, timeoutMs: 1000,
        fetch: async () => { calls += 1; return pending.promise },
      }),
      market: undefined,
      publishPluginIndex: true,
      logger: { warn: () => {} },
    })
    const first = sync.refresh()
    const second = sync.refresh()
    pending.resolve(new Response(JSON.stringify(deployment())))
    await Promise.all([first, second])
    expect(calls).toBe(1)
  })

  it('persists a snapshot per subject for offline startup', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'dsh-policy-cache-'))
    try {
      const cache = createPolicyCache(join(directory, 'cache.json'))
      const snapshot = parseClientConfig(deployment(), SESSION, 42)
      await cache.save(snapshot)
      expect(await cache.load('user-1')).toEqual(snapshot)
      expect(await cache.load('user-2')).toBeUndefined()
      await cache.clear()
      expect(await cache.load('user-1')).toBeUndefined()
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('restores a cached snapshot before the first live read', () => {
    const snapshot = parseClientConfig(deployment(), SESSION, 42)
    const sync = new EnterprisePolicySync({
      sessions: sessions(SESSION),
      reader: new PolicyReader({ issuer: ISSUER, timeoutMs: 1000, fetch: async () => new Response('{}') }),
      market: undefined,
      publishPluginIndex: true,
      logger: { warn: () => {} },
    })
    sync.restore(snapshot)
    expect(sync.current()).toEqual(snapshot)
  })
})
