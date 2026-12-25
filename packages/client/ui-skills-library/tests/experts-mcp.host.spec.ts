/** Expert preset registration and MCP helper behavior for the skills library. */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import {
  ExpertRuntime, ExpertStore, buildExpertPlugins, composeExpertPrompt,
  type ExpertBasePlugin, type ExpertRecord,
} from '../src/host/experts.js'
import {
  compareSubmissionVersions, enabledMarketSkills, installedMcpReports, localCapabilityPackages, packMcpBundle, packExpertBundle,
  resolveSubmissionVersion, submitMcp, submitExpert,
} from '../src/host/submission.js'
import {
  mcpListState, normalizeDraft, publicMcpCatalog, saveMcpServer, toggleMcpServer,
} from '../src/host/mcp.js'

const roots: string[] = []

afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
})

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-skills-experts-'))
  roots.push(dir)
  return dir
}

const basePlugins: ExpertBasePlugin[] = [
  { id: 'persona', name: '@deepseek-ai/dsh-persona', config: { prefix: 'Base agent.', complete: true } },
  { id: 'tool-fs', name: '@deepseek-ai/dsh-tool-fs' },
  { id: 'tool-skill', name: '@deepseek-ai/dsh-tool-skill' },
]

function fakeServices() {
  const definitions = new Map<string, {
    id: string
    name?: string
    description?: string
    broken?: string
    plugins: ExpertBasePlugin[]
  }>()
  const presets = {
    async list() {
      return [...definitions.values()].map(item => ({
        id: item.id,
        ...(item.name === undefined ? {} : { name: item.name }),
        ...(item.description === undefined ? {} : { description: item.description }),
        ...(item.broken === undefined ? {} : { broken: item.broken }),
      }))
    },
    async register(definition: { id: string; name?: string; plugins: ExpertBasePlugin[] }) {
      definitions.set(definition.id, definition)
      return async () => { definitions.delete(definition.id) }
    },
  }
  const configEditor = {
    configuration() {
      return [{
        entry: {
          options: {
            name: '@deepseek-ai/dsh-agent-preset',
            config: { id: 'standard', plugins: basePlugins },
          },
        },
        inherited: {},
        override: {},
        inserted: false,
      }]
    },
  }
  return {
    definitions,
    ctx: {
      get(name: string) {
        if (name === 'agentPresets') return presets
        if (name === 'configEditor') return configEditor
        return undefined
      },
    },
  }
}

it('clones the standard plugins and replaces only the persona prompt', () => {
  const plugins = buildExpertPlugins(basePlugins, '你是一名代码评审专家。{{model}}')
  expect(plugins).toHaveLength(basePlugins.length)
  const persona = plugins.find(item => item.name === '@deepseek-ai/dsh-persona')
  const prefix = String(persona?.config?.prefix)
  expect(prefix).toContain('你是一名代码评审专家。{ {model}}')
  expect(prefix).toContain('{{model}}')
  expect(prefix).toContain('DeepSeek Harness')
  expect(prefix).not.toContain('Base agent.')
  expect(persona?.config?.complete).toBeUndefined()
  expect(basePlugins[0]?.config?.prefix).toBe('Base agent.')
  expect(plugins.find(item => item.name === '@deepseek-ai/dsh-tool-fs')).toBeDefined()
})

it('persists installed experts beside the skill library state', async () => {
  const dir = await tempDir()
  const store = new ExpertStore(dir)
  const record: ExpertRecord = {
    id: 'custom-one',
    presetId: 'skills-expert-custom-one',
    source: 'custom',
    catalogId: '',
    title: 'Custom One',
    description: '',
    prompt: 'You are custom.',
    category: '开发工具',
    icon: 'user',
    tint: 'brand',
    featured: false,
    installedAt: new Date().toISOString(),
  }
  store.add(record)
  const reloaded = new ExpertStore(dir)
  expect(reloaded.list()).toHaveLength(1)
  expect(reloaded.find('custom-one')?.title).toBe('Custom One')
  expect(reloaded.remove('custom-one')).toBe(true)
  expect(new ExpertStore(dir).list()).toHaveLength(0)
})

it('adopts an own market expert as an editable local record without replacing its external preset', async () => {
  const dir = await tempDir()
  const { ctx, definitions } = fakeServices()
  const marketPreset = { id: 'skills-expert-market-one', name: 'Market One', plugins: basePlugins }
  definitions.set(marketPreset.id, marketPreset)
  const store = new ExpertStore(dir)
  const runtime = new ExpertRuntime(ctx, store)
  const record = await runtime.adoptMarket({
    id: 'market-one',
    version: '1.2.0',
    meta: {
      presetId: 'skills-expert-market-one',
      title: 'Market One',
      description: 'From market',
      prompt: 'You are a market expert.',
      tools: { terminal: false },
      skillMode: 'only',
      mcpConfigs: { memory: { transport: 'stdio', command: 'npx' } },
    },
  })
  expect(record).toMatchObject({
    id: 'market-one', title: 'Market One', version: '1.2.0', externalPreset: true, source: 'custom', mcpServers: ['memory'], skillMode: 'only',
  })
  expect(definitions.get(marketPreset.id)).toBe(marketPreset)
  expect(definitions.get(marketPreset.id)?.plugins).toBe(basePlugins)
  const view = await runtime.listView()
  expect(view.experts.filter(item => item.id === 'market-one')).toHaveLength(1)
  expect(view.experts.find(item => item.id === 'market-one')?.source).toBe('custom')
  await runtime.updateCustom({ id: 'market-one', title: 'Renamed', description: 'From market', prompt: 'Updated prompt' })
  expect(store.find('market-one')?.title).toBe('Renamed')
  expect(store.find('market-one')?.externalPreset).toBe(true)
})

it('registers custom experts as Agent presets', async () => {
  const dir = await tempDir()
  const { ctx, definitions } = fakeServices()
  const runtime = new ExpertRuntime(ctx, new ExpertStore(dir))
  const initial = await runtime.listView()
  expect(initial.available).toBe(true)
  expect(initial.experts).toHaveLength(0)

  await runtime.addCustom({
    title: 'Test Expert',
    description: 'For tests',
    prompt: 'You are a test expert.',
    category: '开发工具',
  })
  expect(definitions.has('skills-expert-test-expert')).toBe(true)
  expect(definitions.get('skills-expert-test-expert')?.plugins).toHaveLength(basePlugins.length)
  const withCustom = await runtime.listView()
  expect(withCustom.installedCount).toBe(1)
  expect(withCustom.experts.find(item => item.source === 'custom')?.title).toBe('Test Expert')
  expect(withCustom.experts[0]?.prompt).toBe('You are a test expert.')

  await runtime.remove('test-expert')
  expect(definitions.has('skills-expert-test-expert')).toBe(false)
  await runtime.dispose()
})

it('composes expert skills, tools, MCP servers and team prompts into the preset', () => {
  const fullBase: ExpertBasePlugin[] = [
    { id: 'persona', name: '@deepseek-ai/dsh-persona', config: { prefix: 'Base.' } },
    { id: 'tool-fs', name: '@deepseek-ai/dsh-tool-fs' },
    { id: 'tool-bash', name: '@deepseek-ai/dsh-tool-bash' },
    { id: 'tool-web', name: '@deepseek-ai/dsh-tool-web' },
    { id: 'tool-schedule', name: '@deepseek-ai/dsh-tool-schedule' },
    { id: 'delegation', name: 'cordis:group' },
    { id: 'skill-filesystem', name: '@deepseek-ai/dsh-skill-filesystem', config: { customSkillDirs: ['/base'] } },
    { id: 'tool-skill', name: '@deepseek-ai/dsh-tool-skill' },
  ]
  const member = {
    id: 'member-one', presetId: 'skills-expert-member-one', source: 'custom', catalogId: '',
    title: '成员一', description: '成员一简介', prompt: '成员一的人设。', category: '开发工具',
    icon: 'user', tint: 'brand', featured: false, installedAt: new Date().toISOString(),
  } as ExpertRecord
  const record = {
    id: 'owner', presetId: 'skills-expert-owner', source: 'custom', catalogId: '',
    title: '负责人', description: '简介', prompt: '负责人的人设。', category: '开发工具',
    icon: 'user', tint: 'brand', featured: false, installedAt: new Date().toISOString(),
    skills: ['alpha'], skillMode: 'only', mcpServers: ['github'],
    tools: { terminal: false, web: false, subagent: false, schedule: false, write: false },
    knowledge: [{ title: '背景', content: '项目背景说明' }],
    starters: [{ title: '开始', prompt: '开始工作' }],
    team: ['member-one'],
  } as ExpertRecord
  expect(composeExpertPrompt(record, [member])).toContain('成员一的人设')
  const plugins = buildExpertPlugins(fullBase, record, {
    skillRoot: '/expert/skills',
    excludedSkillNames: ['beta'],
    mcpConfigs: { github: { transport: 'stdio', command: 'npx', enabled: false } },
    teamRecords: [member],
  })
  const persona = plugins.find(item => item.name === '@deepseek-ai/dsh-persona')
  expect(String(persona?.config?.prefix)).toContain('项目背景说明')
  expect(String(persona?.config?.prefix)).toContain('/alpha')
  expect(plugins.find(item => item.name === '@deepseek-ai/dsh-tool-bash')?.disabled).toBe(true)
  expect(plugins.find(item => item.name === '@deepseek-ai/dsh-tool-web')?.disabled).toBe(true)
  expect(plugins.find(item => item.id === 'delegation')?.disabled).toBe(true)
  const fsRow = plugins.find(item => item.name === '@deepseek-ai/dsh-skill-filesystem')
  expect(fsRow?.config).toMatchObject({ includeDefaultRoots: false, customSkillDirs: ['/expert/skills'] })
  expect(plugins.find(item => item.name === '@deepseek-ai/dsh-tool-fs')?.config).toMatchObject({ write: false, edit: false })
  expect(plugins.find(item => item.name === '@deepseek-ai/dsh-tool-skill')?.config).toMatchObject({ excludedSkills: ['beta'] })
  const mcp = plugins.find(item => item.name === '@deepseek-ai/dsh-mcp-client')
  expect(mcp?.config).toMatchObject({ serverName: 'github', transport: 'stdio', expandTemplates: true })
  expect(mcp?.config).not.toHaveProperty('enabled')
})

it('packs and submits an expert bundle as EXPERT_APP', async () => {
  const dir = await tempDir()
  const store = new ExpertStore(dir)
  const record = {
    id: 'market-expert', presetId: 'skills-expert-market-expert', source: 'custom', catalogId: '',
    title: '市场专家', description: '简介', prompt: '你是市场专家。', category: '开发工具',
    icon: 'user', tint: 'brand', featured: false, installedAt: new Date().toISOString(),
    skills: [], skillMode: 'recommended', mcpServers: ['docs'],
    tools: { terminal: true, web: false, subagent: true, schedule: true, write: true },
    permission: 'read-only', model: { provider: 'deepseek', model: 'deepseek-chat' },
    starters: [{ title: '开始', prompt: '开始吧' }], knowledge: [], team: [],
    version: '2.0.0', author: 'tester', tags: ['demo'],
  } as ExpertRecord
  store.add(record)
  const bundle = packExpertBundle(store, undefined, 'market-expert', {
    record,
    mcpConfigs: { docs: { transport: 'streamable-http', url: 'https://docs.example/mcp', headers: { Authorization: 'Bearer secret-token' } } },
  })
  expect(bundle.packageName).toBe('@experts/market-expert')
  expect(bundle.version).toBe('2.0.0')
  expect(bundle.type).toBe('EXPERT_APP')
  expect(bundle.content[0]).toBe(0x1f)
  let form: FormData | undefined
  const fetchImpl = async (_url: URL, init?: RequestInit) => {
    if (init?.method !== 'POST') return new Response(JSON.stringify([]), { status: 200 })
    form = init?.body as FormData
    return new Response(JSON.stringify({ id: 'sub-1', name: '@experts/market-expert', version: '2.0.0', status: 'REVIEW' }), { status: 201 })
  }
  const receipt = await submitExpert(store, 'market-expert', {
    sessions: { issuer: 'http://issuer.test', latest: () => ({ accessToken: 'token' }) },
    fetchImpl,
    record,
    mcpConfigs: { docs: { transport: 'streamable-http', url: 'https://docs.example/mcp', headers: { Authorization: 'Bearer secret-token' } } },
  })
  expect(receipt).toMatchObject({ name: '@experts/market-expert', status: 'REVIEW' })
  expect(form?.get('type')).toBe('EXPERT_APP')
  expect(form?.get('name')).toBe('@experts/market-expert')
})

it('packs and submits an MCP server bundle as MCP', async () => {
  const bundle = packMcpBundle('docs', {
    serverName: 'docs',
    transport: 'streamable-http',
    url: 'https://docs.example/mcp',
    headers: { Authorization: 'Bearer secret-token' },
    enabled: true,
  })
  expect(bundle.packageName).toBe('@mcp/docs')
  expect(bundle.type).toBe('MCP')
  const connectors = {
    async* watchServers() {
      yield {
        available: true,
        revision: 'r1',
        servers: [{
          id: 'mcp-server-docs',
          name: 'docs',
          state: 'on',
          inherited: false,
          raw: { serverName: 'docs', transport: 'streamable-http', url: 'https://docs.example/mcp', headers: { Authorization: 'Bearer raw-token' } },
        }],
      }
    },
  }
  const ctx = { get: (name: string) => (name === 'connectors' ? connectors : undefined) }
  let form: FormData | undefined
  const fetchImpl = async (_url: URL, init?: RequestInit) => {
    if (init?.method !== 'POST') return new Response(JSON.stringify([]), { status: 200 })
    form = init?.body as FormData
    return new Response(JSON.stringify({ id: 'sub-2', name: '@mcp/docs', version: '1.0.0', status: 'REVIEW' }), { status: 201 })
  }
  const receipt = await submitMcp(ctx, 'docs', {
    sessions: { issuer: 'http://issuer.test', latest: () => ({ accessToken: 'token' }) },
    fetchImpl,
  })
  expect(receipt).toMatchObject({ name: '@mcp/docs', status: 'REVIEW' })
  expect(form?.get('type')).toBe('MCP')
})

it('validates and auto-increments market versions against existing submissions', () => {
  const rows = [
    { name: '@experts/demo', version: '1.0.0', status: 'APPROVED' },
    { name: '@experts/demo', version: '2.0.0', status: 'REVIEW' },
  ]
  expect(resolveSubmissionVersion({ rows, auto: true })).toBe('2.0.1')
  expect(resolveSubmissionVersion({ requested: '2.1.0', rows })).toBe('2.1.0')
  expect(() => resolveSubmissionVersion({ requested: '0.9.0', rows })).toThrow('版本号不能低于已发布版本 1.0.0')
  expect(() => resolveSubmissionVersion({ requested: '1.0.0', rows })).toThrow('已发布')
  expect(() => resolveSubmissionVersion({ requested: '2.0.0', rows })).toThrow('正在审核中')
  expect(() => resolveSubmissionVersion({ requested: 'v1', rows })).toThrow('版本号格式无效')
  expect(compareSubmissionVersions('2.0.0', '1.9.9')).toBeGreaterThan(0)
  expect(compareSubmissionVersions('2.0.0', '2.0.0-rc.1')).toBeGreaterThan(0)
})

it('submits an unversioned expert with the next version above its published submission', async () => {
  const dir = await tempDir()
  const store = new ExpertStore(dir)
  const record = {
    id: 'versioned-expert', presetId: 'skills-expert-versioned-expert', source: 'custom', catalogId: '',
    title: '版本专家', description: '', prompt: '你是版本专家。', category: '开发工具',
    icon: 'user', tint: 'brand', featured: false, installedAt: new Date().toISOString(),
    skills: [], skillMode: 'recommended', mcpServers: [], tools: {}, permission: '', model: null,
    starters: [], knowledge: [], team: [], version: '1.0.0', author: '', tags: [],
  } as ExpertRecord
  store.add(record)
  let posted: FormData | undefined
  const fetchImpl = async (_url: URL, init?: RequestInit) => {
    if (init?.method !== 'POST') {
      return new Response(JSON.stringify([
        { id: 'sub-0', name: '@experts/versioned-expert', version: '1.0.0', status: 'APPROVED' },
      ]), { status: 200 })
    }
    posted = init.body as FormData
    const rawVersion = posted.get('version')
    const version = typeof rawVersion === 'string' ? rawVersion : ''
    return new Response(JSON.stringify({
      id: 'sub-1', name: '@experts/versioned-expert', version, status: 'REVIEW',
    }), { status: 201 })
  }
  const receipt = await submitExpert(store, 'versioned-expert', {
    sessions: { issuer: 'http://issuer.test', latest: () => ({ accessToken: 'token' }) },
    fetchImpl,
  })
  expect(posted?.get('version')).toBe('1.0.1')
  expect(receipt.version).toBe('1.0.1')
  expect(store.find('versioned-expert')?.version).toBe('1.0.1')
})

it('rejects an MCP submission below its published version and submits an explicit version', async () => {
  const connectors = {
    async* watchServers() {
      yield {
        available: true,
        revision: 'r1',
        servers: [{
          id: 'mcp-server-docs',
          name: 'docs',
          state: 'on',
          inherited: false,
          raw: { serverName: 'docs', transport: 'streamable-http', url: 'https://docs.example/mcp', headers: {} },
        }],
      }
    },
  }
  const ctx = { get: (name: string) => (name === 'connectors' ? connectors : undefined) }
  const published = [{ id: 'sub-0', name: '@mcp/docs', version: '1.0.0', status: 'APPROVED' }]
  let posted = false
  const fetchImpl = async (_url: URL, init?: RequestInit) => {
    if (init?.method !== 'POST') return new Response(JSON.stringify(published), { status: 200 })
    posted = true
    const form = init.body as FormData
    const rawVersion = form.get('version')
    const version = typeof rawVersion === 'string' ? rawVersion : ''
    return new Response(JSON.stringify({
      id: 'sub-1', name: '@mcp/docs', version, status: 'REVIEW',
    }), { status: 201 })
  }
  const sessions = { issuer: 'http://issuer.test', latest: () => ({ accessToken: 'token' }) }
  await expect(submitMcp(ctx, 'docs', { sessions, fetchImpl, version: '0.5.0' }))
    .rejects.toThrow('版本号不能低于已发布版本 1.0.0')
  expect(posted).toBe(false)
  const receipt = await submitMcp(ctx, 'docs', { sessions, fetchImpl, version: '1.2.0' })
  expect(receipt.version).toBe('1.2.0')
  expect(packMcpBundle('docs', { serverName: 'docs', transport: 'streamable-http', url: 'https://docs.example/mcp' }, '3.2.1').version)
    .toBe('3.2.1')
})

it('rejects updating an inherited MCP server submitted by another account', async () => {
  const connectors = {
    async* watchServers() {
      yield {
        available: true,
        revision: 'r1',
        servers: [{
          id: 'mcp-server-docs',
          name: 'docs',
          state: 'on',
          inherited: true,
          raw: { serverName: 'docs', transport: 'streamable-http', url: 'https://docs.example/mcp', headers: {} },
        }],
      }
    },
  }
  const ctx = { get: (name: string) => (name === 'connectors' ? connectors : undefined) }
  let posted = false
  const fetchImpl = async (_url: URL, init?: RequestInit) => {
    if (init?.method !== 'POST') return new Response(JSON.stringify([]), { status: 200 })
    posted = true
    return new Response(JSON.stringify({ id: 'sub-1', name: '@mcp/docs', version: '1.0.0', status: 'REVIEW' }), { status: 201 })
  }
  const sessions = { issuer: 'http://issuer.test', latest: () => ({ accessToken: 'token' }) }
  await expect(submitMcp(ctx, 'docs', { sessions, fetchImpl }))
    .rejects.toThrow('只能修改自己上传到企业市场的内容')
  expect(posted).toBe(false)
})

it('lists presets registered by installed expert packages as market experts', async () => {
  const dir = await tempDir()
  const { ctx, definitions } = fakeServices()
  definitions.set('skills-expert-market-one', {
    id: 'skills-expert-market-one',
    name: 'Market One',
    description: 'From enterprise market',
    broken: '',
    plugins: basePlugins,
  })
  const runtime = new ExpertRuntime(ctx, new ExpertStore(dir))
  const view = await runtime.listView()
  expect(view.installedCount).toBe(1)
  expect(view.experts).toContainEqual(expect.objectContaining({
    id: 'market-one',
    title: 'Market One',
    description: 'From enterprise market',
    source: 'market',
    presetId: 'skills-expert-market-one',
    installed: true,
  }))
})

it('reports configured MCP servers as @mcp packages', () => {
  const ctx = {
    get: (name: string) => (name === 'mcpManager'
      ? { list: () => [{ name: 'memory', configured: true }, { name: 'gone', configured: false }] }
      : undefined),
  }
  expect(installedMcpReports(ctx)).toEqual([{ name: '@mcp/memory', version: '1.0.0' }])
  expect(installedMcpReports({ get: () => undefined })).toEqual([])
})

it('reports experts unavailable without the Agent preset services', async () => {
  const dir = await tempDir()
  const runtime = new ExpertRuntime({ get: () => undefined }, new ExpertStore(dir))
  const view = await runtime.listView()
  expect(view.available).toBe(false)
  expect(view.experts).toHaveLength(0)
})

it('has unique valid MCP template names', () => {
  const catalog = publicMcpCatalog()
  expect(new Set(catalog.map(item => item.id)).size).toBe(catalog.length)
  for (const item of catalog) {
    expect(item.name).toMatch(/^[A-Za-z0-9_-]{1,32}$/)
    expect(item.title.length).toBeGreaterThan(0)
  }
})

it('normalizes MCP drafts for the Connectors service', () => {
  const stdio = normalizeDraft({
    name: ' local ',
    description: ' 搜索仓库与 Issue ',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', 'pkg', ''],
    env: [{ key: ' TOKEN ', value: ' secret ' }, { key: '', value: 'x' }],
    url: 'https://ignored.example/mcp',
    headers: [{ key: 'X-Test', value: '1' }],
    auth: 'token',
    token: 'ignored',
  })
  expect(stdio).toMatchObject({
    name: 'local',
    description: '搜索仓库与 Issue',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', 'pkg'],
    env: [{ key: 'TOKEN', value: ' secret ', secret: true }],
    url: '',
    headers: [],
    auth: 'none',
    token: '',
  })

  const http = normalizeDraft({
    name: 'remote',
    transport: 'streamable-http',
    url: ' https://example.com/mcp ',
    headers: [{ key: 'Authorization', value: 'Bearer x' }],
    auth: 'token',
    token: ' tok ',
    command: 'ignored',
    env: [{ key: 'A', value: 'b' }],
  })
  expect(http).toMatchObject({
    description: '',
    transport: 'streamable-http',
    url: 'https://example.com/mcp',
    headers: [{ key: 'Authorization', value: 'Bearer x', secret: true }],
    auth: 'token',
    token: ' tok ',
    command: '',
    env: [],
  })
})

it('maps custom MCP rows and requires confirmation for local commands', async () => {
  const calls: Array<{ draft: ReturnType<typeof normalizeDraft>; revision: string }> = []
  const toggles: Array<{ id: string; enabled: boolean; revision: string }> = []
  const connectors = {
    async* watchServers(_signal: AbortSignal) {
      yield {
        available: true,
        revision: 'rev-1',
        servers: [
          {
            id: 'mcp-server-test',
            name: 'test',
            state: 'on',
            inherited: false,
            raw: { transport: 'stdio', command: 'npx', args: ['-y', 'pkg'] },
          },
          {
            id: 'mcp-server-broken',
            name: 'broken',
            state: 'failed',
            error: 'boom',
            inherited: true,
            raw: { transport: 'streamable-http', url: 'https://example.com/mcp' },
          },
        ],
      }
    },
    async saveServer(draft: ReturnType<typeof normalizeDraft>, revision: string) {
      calls.push({ draft, revision })
    },
    async setServerEnabled(id: string, enabled: boolean, revision: string) {
      toggles.push({ id, enabled, revision })
    },
  }
  const ctx = {
    get(name: string) {
      return name === 'connectors' ? connectors : undefined
    },
  }

  const unavailable = await mcpListState({ get: () => undefined })
  expect(unavailable.available).toBe(false)
  expect(unavailable.catalog.length).toBeGreaterThan(0)

  const state = await mcpListState(ctx)
  expect(state.available).toBe(true)
  expect(state.revision).toBe('rev-1')
  expect(state.servers).toHaveLength(2)
  expect(state.servers[0]).toMatchObject({
    id: 'mcp-server-test',
    name: 'test',
    description: '',
    transport: 'stdio',
    target: 'npx -y pkg',
    state: 'on',
    error: '',
  })
  expect(state.servers[1]).toMatchObject({
    transport: 'streamable-http',
    target: 'https://example.com/mcp',
    state: 'failed',
    error: 'boom',
    inherited: true,
  })

  await expect(saveMcpServer(ctx, {
    revision: 'rev-1',
    draft: { transport: 'stdio', name: 'local', command: 'npx', args: ['-y', 'pkg'] },
    localConfirmed: false,
  })).rejects.toThrow('本地命令')

  await saveMcpServer(ctx, {
    revision: 'rev-1',
    draft: {
      transport: 'stdio',
      name: 'local',
      description: '本地代码索引',
      command: 'npx',
      args: ['-y', 'pkg'],
      env: [{ key: 'TOKEN', value: 'value' }],
    },
    localConfirmed: true,
  })
  expect(calls).toHaveLength(1)
  expect(calls[0]?.revision).toBe('rev-1')
  expect(calls[0]?.draft).toMatchObject({
    transport: 'stdio',
    name: 'local',
    description: '本地代码索引',
    command: 'npx',
    env: [{ key: 'TOKEN', value: 'value', secret: true }],
  })

  await expect(saveMcpServer(ctx, {
    revision: 'rev-1',
    draft: {
      transport: 'streamable-http',
      name: 'remote',
      url: 'https://example.com/mcp',
      description: 'x'.repeat(2001),
    },
  })).rejects.toThrow('用途说明过长')

  await expect(toggleMcpServer(ctx, {
    id: 'mcp-server-test',
    enabled: true,
    revision: 'rev-1',
  })).rejects.toThrow('本地命令')
  await toggleMcpServer(ctx, {
    id: 'mcp-server-test',
    enabled: true,
    revision: 'rev-1',
    localConfirmed: true,
  })
  expect(toggles).toEqual([{ id: 'mcp-server-test', enabled: true, revision: 'rev-1' }])
})

it('reports enabled enterprise market skill bundles that provide same-name skills', async () => {
  const calls: unknown[] = []
  const manager = {
    async listBundles(options: unknown) {
      calls.push(options)
      return [
        { name: '@skills/alpha', enabled: true, installed: true, error: undefined },
        { name: '@skills/beta', enabled: false, installed: true, error: undefined },
        { name: '@skills/gamma', enabled: true, installed: true, error: { code: 'load-failed' } },
        { name: '@deepseek-ai/not-a-skill', enabled: true, installed: true, error: undefined },
      ]
    },
  }
  const ctx = { get: (name: string) => name === 'pluginManager' ? manager : undefined }
  expect(await enabledMarketSkills(['alpha', 'beta', 'gamma'], ctx)).toEqual([
    { packageName: '@skills/alpha', name: 'alpha' },
  ])
  expect(calls).toEqual([{ names: ['@skills/alpha', '@skills/beta', '@skills/gamma'] }])
  expect(await enabledMarketSkills(['alpha'], { get: () => undefined })).toEqual([])
})

it('maps local capabilities to enterprise market package names without inherited MCP rows', async () => {
  const store = {
    state: {
      skills: [
        { name: 'alpha', title: 'Alpha', enabled: true },
        { name: 'beta', title: '', enabled: false },
      ],
    },
  }
  const expertStore = { list: () => [{ id: 'mentor', title: 'Mentor' }] }
  const connectors = {
    async* watchServers(_signal: AbortSignal) {
      yield {
        available: true,
        revision: 'rev-1',
        servers: [
          { id: 'mcp-server-memory', name: 'memory', state: 'on', inherited: false, raw: { transport: 'stdio', command: 'npx', args: [] } },
          { id: 'mcp-server-market', name: 'market', state: 'on', inherited: true, raw: { transport: 'stdio', command: 'npx', args: [] } },
        ],
      }
    },
  }
  const ctx = { get: (name: string) => name === 'connectors' ? connectors : undefined }
  expect(await localCapabilityPackages(store, expertStore, ctx)).toEqual({
    '@skills/alpha': { kind: 'skill', name: 'alpha', title: 'Alpha', enabled: true },
    '@skills/beta': { kind: 'skill', name: 'beta', title: 'beta', enabled: false },
    '@experts/mentor': { kind: 'expert', name: 'mentor', title: 'Mentor' },
    '@mcp/memory': { kind: 'mcp', name: 'memory', title: 'memory' },
  })
})

it('registers a discovered expert and persists its source identity', async () => {
  const dir = await tempDir()
  const { ctx, definitions } = fakeServices()
  const store = new ExpertStore(dir)
  const runtime = new ExpertRuntime(ctx, store)
  const source = { id: 'src-team', title: '团队专家目录', display: 'example.com/experts.json' }
  const entry = {
    entryId: 'team-reviewer',
    title: '团队评审专家',
    description: '检查团队改动的正确性与风险。',
    prompt: '你是一名团队评审专家，按严重程度列出问题。',
    category: '开发工具',
    icon: 'shield-check',
    tint: 'success',
  }

  expect(runtime.isDiscoveredInstalled(source.id, entry.entryId)).toBe(false)
  await runtime.installDiscovered(source, entry)
  expect(runtime.isDiscoveredInstalled(source.id, entry.entryId)).toBe(true)
  expect(definitions.has('skills-expert-discovered-team-reviewer')).toBe(true)

  const view = await runtime.listView()
  expect(view.experts.find(item => item.id === 'discovered-team-reviewer')).toMatchObject({
    source: 'discovered',
    sourceLabel: '团队专家目录',
    installed: true,
    presetId: 'skills-expert-discovered-team-reviewer',
  })

  const saved = new ExpertStore(dir).list().find(item => item.id === 'discovered-team-reviewer')
  expect(saved).toMatchObject({
    source: 'discovered',
    sourceLabel: '团队专家目录',
    discoverySourceId: 'src-team',
    discoveryEntryId: 'team-reviewer',
  })

  await expect(runtime.installDiscovered(source, entry)).rejects.toThrow('这个专家已经添加过了')
  await runtime.remove('discovered-team-reviewer')
  expect(runtime.isDiscoveredInstalled(source.id, entry.entryId)).toBe(false)
  expect(definitions.has('skills-expert-discovered-team-reviewer')).toBe(false)
})
