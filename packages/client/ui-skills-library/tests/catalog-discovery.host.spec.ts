/** Discovery index parsing, source persistence, and fetch behavior. */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import {
  CatalogSourceStore, fetchCatalogIndex, parseCatalogIndex, publicExpertDiscoveryEntry,
  type CatalogSource, type ExpertDiscoveryEntry, type McpDiscoveryEntry,
} from '../src/host/catalog-discovery.js'
import { normalizeSourceInput } from '../src/host/discover.js'

const roots: string[] = []

afterEach(async () => {
  vi.unstubAllGlobals()
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
})

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-skills-discovery-'))
  roots.push(dir)
  return dir
}

it('keeps the explicit port in a JSON discovery source display', () => {
  const normalized = normalizeSourceInput('http://localhost:8765/experts/index.json')
  expect(normalized.url).toBe('http://localhost:8765/experts/index.json')
  expect(normalized.display).toBe('localhost:8765/experts/index.json')
})

function source(overrides: Partial<CatalogSource> = {}): CatalogSource {
  return {
    id: 'src-one',
    kind: 'json',
    url: 'https://example.com/experts.json',
    host: 'example.com',
    provider: '',
    owner: '',
    repo: '',
    path: '',
    ref: '',
    display: 'example.com/experts.json',
    autoDiscover: false,
    title: 'example',
    description: '',
    error: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

it('parses expert indexes, ignores invalid entries, and strips prompts from public views', () => {
  const data = parseCatalogIndex(JSON.stringify({
    title: '团队专家',
    description: '内部目录',
    experts: [
      {
        id: 'reviewer',
        title: '评审专家',
        description: '检查改动',
        prompt: '你是评审专家。',
        category: '开发工具',
        icon: 'shield-check',
        tint: 'success',
      },
      {
        title: '写作专家',
        prompt: '帮助写作。',
        category: '不存在的分类',
        icon: 'not-a-real-icon',
        tint: 'purple',
      },
      { title: '', prompt: '缺少标题' },
      { id: 'reviewer', title: '重复 ID', prompt: '重复条目' },
    ],
  }), 'experts')

  expect(data.title).toBe('团队专家')
  expect(data.description).toBe('内部目录')
  expect(data.skipped).toBe(2)
  const entries = data.entries as ExpertDiscoveryEntry[]
  expect(entries).toHaveLength(2)
  expect(entries[0]).toMatchObject({
    entryId: 'reviewer',
    title: '评审专家',
    description: '检查改动',
    prompt: '你是评审专家。',
    category: '开发工具',
    icon: 'shield-check',
    tint: 'success',
  })
  expect(entries[1]).toMatchObject({
    title: '写作专家',
    category: '办公协同',
    icon: 'user',
    tint: 'brand',
  })
  expect(entries[1]?.entryId).toMatch(/^expert-[0-9a-f]{10}$/)
  expect(publicExpertDiscoveryEntry(entries[0]!)).toMatchObject({ prompt: '你是评审专家。' })
})

it('accepts expert array indexes and reports explicit format errors', () => {
  const list = parseCatalogIndex(JSON.stringify([
    { title: '团队专家', prompt: '角色设定' },
  ]), 'experts')
  expect((list.entries as ExpertDiscoveryEntry[])).toHaveLength(1)
  expect(() => parseCatalogIndex('not json', 'experts')).toThrow('索引不是合法的 JSON')
  expect(() => parseCatalogIndex('{"skills":[]}', 'experts')).toThrow('索引格式无效：缺少 experts 数组')
  expect(() => parseCatalogIndex('null', 'experts')).toThrow('索引格式无效：应为包含 experts 数组的 JSON 对象')
})

it('normalizes MCP templates and requires unique servers with usable transports', () => {
  const data = parseCatalogIndex(JSON.stringify({
    title: '团队 MCP',
    servers: [
      {
        id: 'gh',
        name: 'github',
        title: 'GitHub',
        description: '读取仓库',
        category: '开发工具',
        transport: 'stdio',
        command: ' npx ',
        args: ['-y', 'pkg', ''],
        envKeys: ['TOKEN', 'bad key', '1BAD'],
      },
      { name: 'remote', transport: 'http', url: 'https://example.com/mcp' },
      { name: 'github', command: 'npx' },
      { name: 'broken', transport: 'stdio' },
      { name: 'badurl', transport: 'streamable-http', url: 'ftp://example.com/mcp' },
      { name: 'infer', command: 'uvx', args: ['server'] },
    ],
  }), 'mcp')

  expect(data.title).toBe('团队 MCP')
  expect(data.skipped).toBe(3)
  const entries = data.entries as McpDiscoveryEntry[]
  expect(entries).toHaveLength(3)
  expect(entries[0]).toMatchObject({
    id: 'gh',
    name: 'github',
    title: 'GitHub',
    description: '读取仓库',
    category: '开发工具',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', 'pkg'],
    envKeys: ['TOKEN'],
    url: '',
  })
  expect(entries[1]).toMatchObject({
    id: 'remote',
    name: 'remote',
    title: 'remote',
    transport: 'streamable-http',
    url: 'https://example.com/mcp',
    command: '',
    args: [],
    envKeys: [],
  })
  expect(entries[2]).toMatchObject({
    id: 'infer',
    name: 'infer',
    transport: 'stdio',
    command: 'uvx',
    args: ['server'],
  })
})

it('accepts MCP array indexes and reports explicit format errors', () => {
  const list = parseCatalogIndex('[{"name":"one","command":"npx"}]', 'mcp')
  expect((list.entries as McpDiscoveryEntry[])).toHaveLength(1)
  expect(() => parseCatalogIndex('{"experts":[]}', 'mcp')).toThrow('索引格式无效：缺少 servers 数组')
  expect(() => parseCatalogIndex('"oops"', 'mcp')).toThrow('索引格式无效：应为包含 servers 数组的 JSON 对象')
})

it('accepts standard mcpServers and VS Code servers object indexes', () => {
  const standard = parseCatalogIndex(JSON.stringify({
    mcpServers: {
      memory: {
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-memory'],
        env: { MEMORY_FILE_PATH: '/tmp/memory.json' },
      },
      remote: { type: 'http', url: 'https://example.com/mcp' },
      sse: { type: 'sse', url: 'https://example.com/sse' },
    },
  }), 'mcp')
  expect(standard.skipped).toBe(1)
  const entries = standard.entries as McpDiscoveryEntry[]
  expect(entries).toHaveLength(2)
  expect(entries[0]).toMatchObject({
    id: 'memory',
    name: 'memory',
    title: 'memory',
    category: '开发工具',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-memory'],
    envKeys: ['MEMORY_FILE_PATH'],
  })
  expect(entries[1]).toMatchObject({
    name: 'remote',
    transport: 'streamable-http',
    url: 'https://example.com/mcp',
  })

  const vscode = parseCatalogIndex(JSON.stringify({
    servers: { local: { type: 'stdio', command: 'uvx', args: ['server'] } },
  }), 'mcp')
  expect((vscode.entries as McpDiscoveryEntry[])[0]).toMatchObject({
    name: 'local',
    transport: 'stdio',
    command: 'uvx',
    args: ['server'],
  })
})

it('persists expert and MCP sources in separate files', async () => {
  const dir = await tempDir()
  const experts = new CatalogSourceStore(dir, 'experts')
  const mcp = new CatalogSourceStore(dir, 'mcp')
  expect(experts.list()).toHaveLength(0)
  expect(mcp.list()).toHaveLength(0)

  experts.add(source({ title: 'Experts' }))
  expect(experts.list()).toHaveLength(1)
  expect(mcp.list()).toHaveLength(0)

  const reloaded = new CatalogSourceStore(dir, 'experts')
  expect(reloaded.find('src-one')?.title).toBe('Experts')
  const updated = reloaded.update('src-one', { title: 'Renamed', error: 'boom' })
  expect(updated).toMatchObject({ title: 'Renamed', error: 'boom' })
  expect(new CatalogSourceStore(dir, 'experts').find('src-one')).toMatchObject({
    title: 'Renamed',
    error: 'boom',
  })
  expect(reloaded.remove('src-one')).toBe(true)
  expect(new CatalogSourceStore(dir, 'experts').list()).toHaveLength(0)
  expect(new CatalogSourceStore(dir, 'mcp').list()).toHaveLength(0)
})

it('fetches repository indexes from raw URLs and caches until refresh', async () => {
  const gitSource = source({
    id: 'src-git',
    kind: 'git',
    url: 'https://github.com/acme/experts',
    host: 'github.com',
    provider: 'github',
    owner: 'acme',
    repo: 'experts',
    path: 'index.json',
    display: 'github:acme/experts',
  })
  const fetchMock = vi.fn(async (_url: string) => new Response(JSON.stringify({
    experts: [{ title: 'Index expert', prompt: 'Index prompt' }],
  }), { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)

  const first = await fetchCatalogIndex(gitSource, 'experts', { refresh: true })
  expect((first.entries as ExpertDiscoveryEntry[])).toHaveLength(1)
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
    'https://raw.githubusercontent.com/acme/experts/main/index.json',
  )

  const cached = await fetchCatalogIndex(gitSource, 'experts')
  expect((cached.entries as ExpertDiscoveryEntry[])).toHaveLength(1)
  expect(fetchMock).toHaveBeenCalledTimes(1)

  await fetchCatalogIndex(gitSource, 'experts', { refresh: true })
  expect(fetchMock).toHaveBeenCalledTimes(2)
})
