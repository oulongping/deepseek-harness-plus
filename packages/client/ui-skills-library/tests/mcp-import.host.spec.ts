/** Standard `mcpServers` JSON parsing and preview/import behavior. */
import { expect, it } from 'vitest'
import { parseStandardMcpConfig } from '../src/host/mcp-import.js'
import { importMcpServers, previewMcpImport } from '../src/host/mcp.js'

function configText(servers: Record<string, unknown>, key = 'mcpServers'): string {
  return JSON.stringify({ [key]: servers })
}

function createConnector(initial: Array<{ name: string; transport: 'stdio' | 'streamable-http' }> = []) {
  let revision = 'rev-1'
  let saves = 0
  const drafts: Array<Record<string, unknown>> = []
  const servers: Array<Record<string, unknown>> = initial.map(item => ({
    id: 'mcp-server-' + item.name,
    name: item.name,
    state: 'on',
    inherited: false,
    raw: item.transport === 'stdio'
      ? { transport: 'stdio', command: 'npx', args: ['-y', item.name] }
      : { transport: 'streamable-http', url: 'https://example.com/mcp' },
  }))
  const connectors = {
    async* watchServers(_signal: AbortSignal) {
      yield { available: true, revision, servers: servers.slice() }
    },
    async saveServer(draft: Record<string, unknown>, expectedRevision: string) {
      if (expectedRevision !== revision) {
        const error = new Error('conflict') as Error & { code?: string }
        error.code = 'connectors/conflict'
        throw error
      }
      drafts.push(draft)
      saves += 1
      revision = `rev-${saves + 1}`
      servers.push({
        id: 'mcp-server-' + String(draft.name),
        name: String(draft.name),
        state: 'on',
        inherited: false,
        raw: draft.transport === 'stdio'
          ? { transport: 'stdio', command: draft.command, args: draft.args }
          : { transport: 'streamable-http', url: draft.url },
      })
    },
  }
  return { connectors, drafts }
}

it('parses standard mcpServers and VS Code servers objects into drafts', () => {
  const items = parseStandardMcpConfig(configText({
    memory: {
      command: ' npx ',
      args: ['-y', '@modelcontextprotocol/server-memory'],
      cwd: ' /tmp/work ',
      env: { MEMORY_FILE_PATH: '/tmp/memory.json' },
    },
    remote: {
      type: 'http',
      url: 'https://example.com/mcp',
      headers: { Authorization: 'Bearer secret', 'X-Trace': '1' },
    },
  }))
  expect(items[0]).toMatchObject({
    name: 'memory',
    config: {
      transport: 'stdio',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-memory'],
      cwd: '/tmp/work',
      env: [{ key: 'MEMORY_FILE_PATH', value: '/tmp/memory.json', secret: true }],
      headers: [],
    },
  })
  expect(items[1]).toMatchObject({
    name: 'remote',
    config: {
      transport: 'streamable-http',
      url: 'https://example.com/mcp',
      headers: [
        { key: 'Authorization', value: 'Bearer secret', secret: true },
        { key: 'X-Trace', value: '1', secret: true },
      ],
    },
  })

  const vscode = parseStandardMcpConfig(configText({
    local: { type: 'stdio', command: 'uvx', args: ['memory'] },
  }, 'servers'))
  expect(vscode[0]).toMatchObject({
    name: 'local',
    config: { transport: 'stdio', command: 'uvx', args: ['memory'], env: [] },
  })
})

it('reports structural errors and entry-level problems', () => {
  expect(() => parseStandardMcpConfig('not json')).toThrow('MCP 配置不是合法的 JSON')
  expect(() => parseStandardMcpConfig('[]')).toThrow('MCP 配置应为包含 mcpServers 对象的 JSON')
  expect(() => parseStandardMcpConfig('{"experts":[]}')).toThrow('MCP 配置应为包含 mcpServers 对象的 JSON')
  expect(() => parseStandardMcpConfig(JSON.stringify({
    mcpServers: Object.fromEntries(Array.from({ length: 51 }, (_, index) => [
      `server-${index}`, { command: 'npx' },
    ])),
  }))).toThrow('一次最多导入 50 个 MCP 服务')

  const items = parseStandardMcpConfig(configText({
    'bad name!': { command: 'npx' },
    missing: {},
    sse: { type: 'sse', url: 'https://example.com/sse' },
    badargs: { command: 'npx', args: ['ok', 2] },
    placeholder: { command: 'npx', env: { TOKEN: '${env:TOKEN}' } },
    empty: { command: 'npx', env: { TOKEN: '  ' } },
    reserved: { command: 'npx', env: { __jsExpr: 'x' } },
    badurl: { type: 'streamable-http', url: 'ftp://example.com/mcp' },
    nonstring: { command: 'npx', env: { TOKEN: 1 } },
    'dup-name': { command: 'npx' },
    dup_name: { command: 'npx' },
  }))
  const errors = Object.fromEntries(items.map(item => [item.name, 'error' in item ? item.error : '']))
  expect(errors['bad name!']).toContain('名称只能使用字母、数字、下划线和连字符')
  expect(errors.missing).toContain('缺少命令或服务地址')
  expect(errors.sse).toContain('不支持该 MCP 连接方式：sse')
  expect(errors.badargs).toContain('参数必须是字符串数组')
  expect(errors.placeholder).toContain('变量占位符')
  expect(errors.empty).toContain('值不能为空：TOKEN')
  expect(errors.reserved).toContain('名称不被支持：__jsExpr')
  expect(errors.badurl).toContain('http(s) URL')
  expect(errors.nonstring).toContain('字符串键值对')
  expect(errors.dup_name).toContain('名称冲突')
  expect(errors['dup-name']).toBe('')
})

it('previews and imports ready servers with current revision and local confirmation', async () => {
  const { connectors, drafts } = createConnector([{ name: 'existing', transport: 'stdio' }])
  const ctx = { get: (name: string) => name === 'connectors' ? connectors : undefined }
  const text = configText({
    memory: {
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-memory'],
      env: { MEMORY_FILE_PATH: '/tmp/memory.json' },
    },
    existing: { command: 'npx' },
    broken: { type: 'ws', url: 'ws://example.com/mcp' },
  })

  const preview = await previewMcpImport(ctx, { text })
  expect(preview.needsLocalConfirm).toBe(true)
  expect(preview.entries).toMatchObject([
    { name: 'memory', status: 'ready', transport: 'stdio', target: 'npx -y @modelcontextprotocol/server-memory', error: '' },
    { name: 'existing', status: 'exists', error: '已存在同名 MCP 服务：existing' },
    { name: 'broken', status: 'invalid', error: '不支持该 MCP 连接方式：ws' },
  ])

  await expect(importMcpServers(ctx, { text, revision: 'rev-1' })).rejects.toThrow('本地命令需要确认后才能导入')
  expect(drafts).toHaveLength(0)

  const result = await importMcpServers(ctx, { text, revision: 'rev-1', localConfirmed: true })
  expect(result.imported).toEqual(['memory'])
  expect(result.failed).toEqual([])
  expect(result.skipped).toMatchObject([
    { name: 'existing', error: '已存在同名 MCP 服务：existing' },
    { name: 'broken', error: '不支持该 MCP 连接方式：ws' },
  ])
  expect(drafts).toHaveLength(1)
  expect(drafts[0]).toMatchObject({
    name: 'memory',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-memory'],
    env: [{ key: 'MEMORY_FILE_PATH', value: '/tmp/memory.json', secret: true }],
    auth: 'none',
  })
  expect(result.servers.map(server => server.name)).toContain('memory')

  await expect(importMcpServers(ctx, { text, revision: 'rev-1', localConfirmed: true }))
    .rejects.toThrow('MCP 服务列表已更新，请刷新后重试')
})

it('imports HTTP servers without local confirmation and stores header values as secrets', async () => {
  const { connectors, drafts } = createConnector()
  const ctx = { get: (name: string) => name === 'connectors' ? connectors : undefined }
  const text = configText({
    remote: {
      type: 'streamable-http',
      url: 'https://example.com/mcp',
      headers: { Authorization: 'Bearer secret' },
    },
  })
  const preview = await previewMcpImport(ctx, { text })
  expect(preview.needsLocalConfirm).toBe(false)
  expect(preview.entries[0]).toMatchObject({ name: 'remote', status: 'ready', transport: 'streamable-http' })

  const result = await importMcpServers(ctx, { text, revision: 'rev-1' })
  expect(result.imported).toEqual(['remote'])
  expect(drafts[0]).toMatchObject({
    name: 'remote',
    transport: 'streamable-http',
    url: 'https://example.com/mcp',
    headers: [{ key: 'Authorization', value: 'Bearer secret', secret: true }],
    auth: 'none',
  })
})
