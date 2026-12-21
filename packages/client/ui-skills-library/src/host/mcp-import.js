/**
 * Parse standard MCP client configuration into Connectors server drafts.
 *
 * Accepts the `mcpServers` object used by Claude Desktop and Cursor and the
 * `servers` object used by VS Code. Every entry becomes either a validated
 * stdio or Streamable HTTP configuration or an entry-level error.
 */

const SERVER_NAME = /^[A-Za-z0-9_-]{1,32}$/
const MAX_SERVERS = 50
const PLACEHOLDER = /\$\{[^}]*\}/u
const RESERVED_KEY = '__jsExpr'

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function serverKey(name) {
  return String(name || '').toUpperCase().replace(/[^A-Z0-9_]/g, '_')
}

function placeholderError(value) {
  if (typeof value !== 'string') return ''
  const match = PLACEHOLDER.exec(value)
  return match ? `MCP 配置包含变量占位符，请替换为实际值：${match[0]}` : ''
}

function readPairRows(value) {
  if (value === undefined) return { rows: [] }
  if (!isPlainObject(value)) return { error: 'MCP 环境变量或请求头必须是字符串键值对' }
  const rows = []
  for (const [rawKey, rawValue] of Object.entries(value)) {
    const key = rawKey.trim()
    if (!key) return { error: 'MCP 环境变量或请求头名称不能为空' }
    if (key === RESERVED_KEY) return { error: `MCP 环境变量或请求头名称不被支持：${key}` }
    if (typeof rawValue !== 'string') return { error: 'MCP 环境变量或请求头必须是字符串键值对' }
    const placeholder = placeholderError(rawValue)
    if (placeholder) return { error: placeholder }
    if (rawValue.trim() === '') return { error: `MCP 环境变量或请求头的值不能为空：${key}` }
    rows.push({ key, value: rawValue, secret: true })
  }
  return { rows }
}

function readArgs(value) {
  if (value === undefined) return { args: [] }
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    return { error: 'MCP 参数必须是字符串数组' }
  }
  for (const item of value) {
    const placeholder = placeholderError(item)
    if (placeholder) return { error: placeholder }
  }
  return { args: value.slice() }
}

function declaredTransport(raw) {
  const rawValue = typeof raw.transport === 'string'
    ? raw.transport
    : typeof raw.type === 'string' ? raw.type : ''
  const value = rawValue.trim().toLowerCase()
  if (!value) return { value: '', transport: '' }
  if (value === 'stdio') return { value, transport: 'stdio' }
  if (value === 'http' || value === 'streamable-http' || value === 'remote') {
    return { value, transport: 'streamable-http' }
  }
  return { value, transport: '', unsupported: true }
}

function parseServer(name, raw) {
  if (!SERVER_NAME.test(name)) return { error: 'MCP 名称只能使用字母、数字、下划线和连字符，最多 32 个字符' }
  if (!isPlainObject(raw)) return { error: 'MCP 服务配置应为 JSON 对象' }
  const declared = declaredTransport(raw)
  if (declared.unsupported) return { error: `不支持该 MCP 连接方式：${declared.value}` }
  let transport = declared.transport
  if (!transport) {
    if (typeof raw.command === 'string' && raw.command.trim()) transport = 'stdio'
    else if (typeof raw.url === 'string' && raw.url.trim()) transport = 'streamable-http'
    else return { error: 'MCP 服务配置缺少命令或服务地址' }
  }
  if (transport === 'stdio') {
    const command = typeof raw.command === 'string' ? raw.command.trim() : ''
    if (!command) return { error: 'MCP 服务配置缺少命令' }
    const commandPlaceholder = placeholderError(command)
    if (commandPlaceholder) return { error: commandPlaceholder }
    const argsResult = readArgs(raw.args)
    if (argsResult.error) return { error: argsResult.error }
    if (raw.cwd !== undefined && typeof raw.cwd !== 'string') return { error: 'MCP 工作目录必须是字符串' }
    const cwd = typeof raw.cwd === 'string' ? raw.cwd.trim() : ''
    const cwdPlaceholder = placeholderError(cwd)
    if (cwdPlaceholder) return { error: cwdPlaceholder }
    const envResult = readPairRows(raw.env)
    if (envResult.error) return { error: envResult.error }
    return {
      name,
      transport: 'stdio',
      command,
      args: argsResult.args,
      env: envResult.rows,
      headers: [],
      url: '',
      cwd,
    }
  }
  const urlText = typeof raw.url === 'string' ? raw.url.trim() : ''
  if (!urlText) return { error: 'MCP 服务配置缺少服务地址' }
  const urlPlaceholder = placeholderError(urlText)
  if (urlPlaceholder) return { error: urlPlaceholder }
  let url = ''
  try {
    const parsed = new URL(urlText)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') url = parsed.href
  } catch {
    url = ''
  }
  if (!url) return { error: 'MCP 服务地址必须是 http(s) URL' }
  const headersResult = readPairRows(raw.headers)
  if (headersResult.error) return { error: headersResult.error }
  return {
    name,
    transport: 'streamable-http',
    command: '',
    args: [],
    env: [],
    headers: headersResult.rows,
    url,
    cwd: '',
  }
}

/**
 * Parse one `mcpServers` or `servers` JSON document into entry outcomes.
 * @param {string} text - Pasted standard MCP configuration JSON.
 * @returns {Array<{ name: string, error?: string, config?: Record<string, unknown> }>} Entry outcomes in document order.
 */
export function parseStandardMcpConfig(text) {
  let parsed
  try {
    parsed = JSON.parse(typeof text === 'string' ? text : String(text ?? ''))
  } catch {
    throw new Error('MCP 配置不是合法的 JSON')
  }
  if (!isPlainObject(parsed)) throw new Error('MCP 配置应为包含 mcpServers 对象的 JSON')
  const map = isPlainObject(parsed.mcpServers)
    ? parsed.mcpServers
    : isPlainObject(parsed.servers) ? parsed.servers : null
  if (!map) throw new Error('MCP 配置应为包含 mcpServers 对象的 JSON')
  const pairs = Object.entries(map)
  if (pairs.length > MAX_SERVERS) throw new Error('一次最多导入 50 个 MCP 服务')
  const items = []
  const seen = new Set()
  for (const [rawName, rawValue] of pairs) {
    const name = rawName.trim()
    const parsedEntry = parseServer(name, rawValue)
    if (parsedEntry.error) {
      items.push({ name, error: parsedEntry.error })
      continue
    }
    const key = serverKey(name)
    if (seen.has(key)) {
      items.push({ name, error: `MCP 服务名称冲突：${name}` })
      continue
    }
    seen.add(key)
    items.push({ name, config: parsedEntry })
  }
  return items
}
