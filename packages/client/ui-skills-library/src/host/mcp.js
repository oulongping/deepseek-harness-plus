/**
 * MCP helpers for the skills library.
 *
 * The profile's MCP server rows are owned by the MCP manager and the
 * Connectors service. This module reads a snapshot of those rows through the
 * Connectors service and forwards add/remove/toggle operations to it so the
 * library does not duplicate the credential, OAuth, and profile-row rules.
 */
import { HttpError } from './net.js'
import { parseStandardMcpConfig } from './mcp-import.js'

/** Common starter templates. They are prefilled into the add form, never installed automatically. */
export const MCP_TEMPLATES = [
  {
    id: 'github',
    title: 'GitHub MCP',
    name: 'github',
    description: '搜索仓库、管理 Issue 与 Pull Request，读取代码上下文。',
    category: '开发工具',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-github'],
    envKeys: ['GITHUB_PERSONAL_ACCESS_TOKEN'],
  },
  {
    id: 'playwright',
    title: 'Playwright MCP',
    name: 'playwright',
    description: '用自然语言驱动浏览器，完成页面操作与自动化测试。',
    category: '浏览器自动化',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@playwright/mcp@latest'],
    envKeys: [],
  },
  {
    id: 'brave-search',
    title: 'Brave Search MCP',
    name: 'brave-search',
    description: '联网搜索与网页内容提取，获取实时信息。',
    category: '搜索',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-brave-search'],
    envKeys: ['BRAVE_API_KEY'],
  },
  {
    id: 'memory',
    title: 'Memory MCP',
    name: 'memory',
    description: '为对话提供持久化记忆，保存和检索关键信息。',
    category: '效率工具',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-memory'],
    envKeys: [],
  },
  {
    id: 'sequential-thinking',
    title: 'Sequential Thinking MCP',
    name: 'sequential-thinking',
    description: '把复杂问题拆成可检查的推理步骤，辅助分析。',
    category: '效率工具',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-sequential-thinking'],
    envKeys: [],
  },
]

const SERVER_NAME = /^[A-Za-z0-9_-]{1,32}$/
const MAX_DESCRIPTION = 2000

function asString(value) {
  return typeof value === 'string' ? value : ''
}

function messageOf(error) {
  return error && error.message ? error.message : String(error)
}

export function publicMcpCatalog() {
  return MCP_TEMPLATES.map((item) => ({
    id: item.id,
    title: item.title,
    name: item.name,
    description: item.description,
    category: item.category,
    transport: item.transport,
    url: asString(item.url),
    command: asString(item.command),
    args: Array.isArray(item.args) ? item.args.slice() : [],
    envKeys: Array.isArray(item.envKeys) ? item.envKeys.slice() : [],
  }))
}

function normalizeRows(input) {
  if (!Array.isArray(input)) return []
  const rows = []
  for (const row of input) {
    if (!row || typeof row !== 'object') continue
    const key = asString(row.key).trim()
    if (!key) continue
    rows.push({
      key,
      value: asString(row.value),
      secret: row.secret !== false,
    })
  }
  return rows
}

/**
 * Restrict a browser request to the fields of the Connectors ServerDraft that
 * this form edits. The Connectors service validates the semantic rules.
 */
export function normalizeDraft(input) {
  const value = input && typeof input === 'object' ? input : {}
  const transport = value.transport === 'stdio' ? 'stdio' : 'streamable-http'
  const auth = transport === 'streamable-http' && value.auth === 'token' ? 'token' : 'none'
  return {
    name: asString(value.name).trim(),
    description: asString(value.description).trim(),
    transport,
    url: transport === 'streamable-http' ? asString(value.url).trim() : '',
    headers: transport === 'streamable-http' ? normalizeRows(value.headers) : [],
    command: transport === 'stdio' ? asString(value.command).trim() : '',
    args: transport === 'stdio' && Array.isArray(value.args)
      ? value.args.map((item) => asString(item)).filter(Boolean)
      : [],
    env: transport === 'stdio' ? normalizeRows(value.env) : [],
    cwd: transport === 'stdio' ? asString(value.cwd).trim() : '',
    auth,
    token: auth === 'token' ? asString(value.token) : '',
    clientId: '',
    scope: '',
  }
}

function publicServer(view) {
  const raw = view && view.raw && typeof view.raw === 'object' ? view.raw : {}
  const transport = raw.transport === 'stdio' ? 'stdio' : 'streamable-http'
  const args = Array.isArray(raw.args) ? raw.args.map((item) => asString(item)).filter(Boolean) : []
  const target = transport === 'stdio'
    ? [asString(raw.command), ...args].filter(Boolean).join(' ')
    : asString(raw.url)
  const state = view && (view.state === 'on' || view.state === 'off') ? view.state : 'failed'
  return {
    id: asString(view && view.id),
    name: asString(view && view.name) || asString(view && view.id),
    description: asString(raw.description),
    transport,
    target,
    inherited: Boolean(view && view.inherited),
    state,
    error: state === 'failed' ? asString(view && view.error) : '',
  }
}

async function readFirst(connectors) {
  const controller = new AbortController()
  const iterator = connectors.watchServers(controller.signal)[Symbol.asyncIterator]()
  let timer
  try {
    const first = await Promise.race([
      iterator.next(),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          controller.abort()
          reject(new Error('读取 MCP 服务列表超时'))
        }, 5000)
      }),
    ])
    if (first.done) throw new Error('无法读取 MCP 服务列表')
    return first.value
  } finally {
    if (timer) clearTimeout(timer)
    controller.abort()
    try { await iterator.return?.() } catch { /* ignore */ }
  }
}

/**
 * Read the profile's MCP server rows with their stored configs for preset
 * composition and market submission.
 * @param ctx host context exposing the optional Connectors service
 * @returns server rows with name and sanitized config
 */
export async function connectorServerConfigs(ctx) {
  const connectors = typeof ctx.get === 'function' ? ctx.get('connectors') : undefined
  if (!connectors || typeof connectors.watchServers !== 'function') return []
  const list = await readFirst(connectors)
  if (!list || list.available !== true || !Array.isArray(list.servers)) return []
  return list.servers.map((view) => ({
    id: asString(view && view.id),
    name: asString(view && view.name) || asString(view && view.id),
    inherited: Boolean(view && view.inherited),
    raw: view && view.raw && typeof view.raw === 'object' ? view.raw : undefined,
  }))
}

export async function mcpListState(ctx) {
  const connectors = typeof ctx.get === 'function' ? ctx.get('connectors') : undefined
  if (!connectors || typeof connectors.watchServers !== 'function') {
    return {
      available: false,
      reason: '当前部署未启用 MCP 连接器，无法管理 MCP 服务。',
      revision: '',
      servers: [],
      catalog: publicMcpCatalog(),
    }
  }
  try {
    const list = await readFirst(connectors)
    if (!list || list.available !== true) {
      return {
        available: false,
        reason: '当前部署无法管理 MCP 服务',
        revision: '',
        servers: [],
        catalog: publicMcpCatalog(),
      }
    }
    return {
      available: true,
      revision: asString(list.revision),
      servers: Array.isArray(list.servers) ? list.servers.map(publicServer) : [],
      catalog: publicMcpCatalog(),
    }
  } catch (error) {
    return {
      available: false,
      reason: messageOf(error),
      revision: '',
      servers: [],
      catalog: publicMcpCatalog(),
    }
  }
}

function connector(ctx) {
  const connectors = typeof ctx.get === 'function' ? ctx.get('connectors') : undefined
  if (!connectors || typeof connectors.saveServer !== 'function') {
    throw new HttpError(400, '当前部署未启用 MCP 连接器，无法管理 MCP 服务')
  }
  return connectors
}

function revisionOf(body) {
  const revision = asString(body && body.revision)
  if (!revision) throw new HttpError(400, '缺少 MCP 列表版本，请先刷新')
  return revision
}

async function change(ctx, action) {
  try {
    await action()
  } catch (error) {
    if (error instanceof HttpError) throw error
    if (error && error.code === 'connectors/conflict') {
      throw new HttpError(409, 'MCP 服务列表已更新，请刷新后重试')
    }
    throw new HttpError(400, messageOf(error))
  }
  return mcpListState(ctx)
}

export async function saveMcpServer(ctx, body) {
  const connectors = connector(ctx)
  const revision = revisionOf(body)
  const draft = normalizeDraft(body && body.draft)
  if (!SERVER_NAME.test(draft.name)) {
    throw new HttpError(400, 'MCP 名称只能使用字母、数字、下划线和连字符，最多 32 个字符')
  }
  if (draft.description.length > MAX_DESCRIPTION) {
    throw new HttpError(400, `用途说明过长（上限 ${MAX_DESCRIPTION} 个字符）`)
  }
  if (draft.transport === 'stdio' && body.localConfirmed !== true) {
    throw new HttpError(400, '本地命令需要确认后才能添加')
  }
  return change(ctx, () => connectors.saveServer(draft, revision))
}

export async function removeMcpServer(ctx, body) {
  const connectors = connector(ctx)
  const revision = revisionOf(body)
  const id = asString(body && body.id)
  if (!id) throw new HttpError(404, '找不到这个 MCP 服务')
  return change(ctx, () => connectors.removeServer(id, revision))
}

export async function toggleMcpServer(ctx, body) {
  const connectors = connector(ctx)
  const revision = revisionOf(body)
  const id = asString(body && body.id)
  if (!id) throw new HttpError(404, '找不到这个 MCP 服务')
  if (body.enabled !== false) {
    const list = await mcpListState(ctx)
    const existing = Array.isArray(list.servers)
      ? list.servers.find((item) => item.id === id)
      : undefined
    if (existing && existing.transport === 'stdio' && body.localConfirmed !== true) {
      throw new HttpError(400, '本地命令需要确认后才能启用')
    }
  }
  return change(ctx, () => connectors.setServerEnabled(id, body.enabled !== false, revision))
}

export async function probeMcpServer(ctx, body) {
  const manager = typeof ctx.get === 'function' ? ctx.get('mcpManager') : undefined
  if (!manager || typeof manager.probe !== 'function') {
    throw new HttpError(400, 'MCP 管理器不可用')
  }
  const name = asString(body && body.name)
  if (!name) throw new HttpError(404, '找不到这个 MCP 服务')
  try {
    const result = await manager.probe(name, { timeoutMs: 30000 })
    return { result }
  } catch (error) {
    throw new HttpError(400, messageOf(error))
  }
}

/**
 * Probe an unsaved MCP server draft without saving or reserving a name.
 * @param ctx - host context exposing the optional MCP client host service.
 * @param body - request carrying the draft built by the add form.
 * @returns the probe outcome with advertised tool names.
 */
export async function probeMcpDraft(ctx, body) {
  const host = typeof ctx.get === 'function' ? ctx.get('mcpClientHost') : undefined
  if (!host || typeof host.probe !== 'function' || typeof host.validate !== 'function') {
    throw new HttpError(400, 'MCP 客户端不可用')
  }
  const draft = normalizeDraft(body && body.draft)
  if (!SERVER_NAME.test(draft.name)) {
    throw new HttpError(400, 'MCP 名称只能使用字母、数字、下划线和连字符，最多 32 个字符')
  }
  const toMap = (rows) => {
    const map = {}
    for (const row of Array.isArray(rows) ? rows : []) {
      if (!row || !row.key) continue
      map[row.key] = row.value
    }
    return map
  }
  let input
  if (draft.transport === 'stdio') {
    if (!draft.command) throw new HttpError(400, '请填写命令')
    input = {
      transport: 'stdio',
      serverName: draft.name,
      command: draft.command,
      args: draft.args,
      env: toMap(draft.env),
      cwd: draft.cwd,
      failOnStartupError: false,
      expandTemplates: false,
    }
  } else {
    let parsed = null
    try {
      const candidate = new URL(draft.url)
      if (candidate.protocol === 'http:' || candidate.protocol === 'https:') parsed = candidate
    } catch {
      parsed = null
    }
    if (!parsed) throw new HttpError(400, '请填写有效的 http(s) 服务地址')
    const headers = toMap(draft.headers)
    if (draft.auth === 'token' && draft.token) headers.Authorization = 'Bearer ' + draft.token
    input = {
      transport: 'streamable-http',
      serverName: draft.name,
      url: draft.url,
      headers,
      failOnStartupError: false,
      expandTemplates: false,
    }
  }
  let config
  try {
    config = host.validate(input, ['servers', draft.name])
  } catch (error) {
    throw new HttpError(400, messageOf(error))
  }
  try {
    const result = await host.probe(config, { timeoutMs: 30000 })
    return { result }
  } catch (error) {
    throw new HttpError(400, messageOf(error))
  }
}

function serverNameKey(name) {
  return asString(name).toUpperCase().replace(/[^A-Z0-9_]/g, '_')
}

function importTarget(config) {
  return config.transport === 'stdio'
    ? [config.command, ...config.args].filter(Boolean).join(' ')
    : config.url
}

function importEntryStatus(item, existing) {
  if (item.error) return { name: item.name, status: 'invalid', error: item.error }
  const serverKey = serverNameKey(item.name)
  if (existing.has(serverKey)) {
    return {
      name: item.name,
      transport: item.config.transport,
      target: importTarget(item.config),
      status: 'exists',
      error: `已存在同名 MCP 服务：${item.name}`,
    }
  }
  return {
    name: item.name,
    transport: item.config.transport,
    target: importTarget(item.config),
    status: 'ready',
    error: '',
  }
}

function parseImportItems(text) {
  try {
    return parseStandardMcpConfig(text)
  } catch (error) {
    throw new HttpError(400, messageOf(error))
  }
}

/**
 * Validate a pasted standard MCP configuration and mark each entry as ready, existing, or invalid.
 * @param ctx - Host context exposing the optional Connectors service.
 * @param body - Browser request carrying the pasted configuration text.
 * @returns The entry previews and whether ready entries include local commands.
 */
export async function previewMcpImport(ctx, body) {
  const text = asString(body && body.text)
  const items = parseImportItems(text)
  const state = await mcpListState(ctx)
  if (!state.available) throw new HttpError(400, state.reason || '当前部署无法管理 MCP 服务')
  const existing = new Set(state.servers.map((server) => serverNameKey(server.name)))
  const entries = items.map((item) => importEntryStatus(item, existing))
  return {
    ok: true,
    entries,
    needsLocalConfirm: entries.some((entry) => entry.status === 'ready' && entry.transport === 'stdio'),
  }
}

/**
 * Import every ready server from a standard MCP configuration through the Connectors service.
 * @param ctx - Host context exposing the optional Connectors service.
 * @param body - Browser request carrying the pasted configuration, list revision, and local-command confirmation.
 * @returns Imported, skipped, and failed names plus the latest MCP list state.
 */
export async function importMcpServers(ctx, body) {
  const connectors = connector(ctx)
  const revision = revisionOf(body)
  const text = asString(body && body.text)
  const items = parseImportItems(text)
  let state = await mcpListState(ctx)
  if (!state.available) throw new HttpError(400, state.reason || '当前部署无法管理 MCP 服务')
  if (state.revision !== revision) throw new HttpError(409, 'MCP 服务列表已更新，请刷新后重试')
  const existing = new Set(state.servers.map((server) => serverNameKey(server.name)))
  const skipped = []
  const ready = []
  for (const item of items) {
    const status = importEntryStatus(item, existing)
    if (status.status === 'ready') ready.push(item)
    else skipped.push({ name: status.name, error: status.error })
  }
  if (ready.some((item) => item.config.transport === 'stdio') && body.localConfirmed !== true) {
    throw new HttpError(400, '本地命令需要确认后才能导入')
  }
  const imported = []
  const failed = []
  for (const item of ready) {
    const draft = normalizeDraft(item.config)
    try {
      await connectors.saveServer(draft, state.revision)
      imported.push(item.name)
    } catch (error) {
      const conflict = error && error.code === 'connectors/conflict'
      failed.push({
        name: item.name,
        error: conflict ? 'MCP 服务列表已更新，请刷新后重试' : messageOf(error),
      })
    }
    const next = await mcpListState(ctx)
    if (next.available) state = next
  }
  return { ok: true, imported, skipped, failed, ...state }
}
