/**
 * JSON index discovery for the expert and MCP tabs.
 *
 * Expert and MCP discovery sources live in their own JSON files and cache,
 * separate from the skill library's discovery state and behavior.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fetchText } from './net.js'
import { EXPERT_CATEGORIES } from './experts.js'

const CACHE_TTL_MS = 5 * 60 * 1000
const MAX_INDEX_ENTRIES = 1000
const MAX_TITLE = 80
const MAX_DESCRIPTION = 400
const MAX_PROMPT = 8000
const EXPERT_ICON_NAMES = new Set([
  'upload', 'link', 'search', 'plus', 'download', 'package', 'book', 'chart-bar', 'video', 'code',
  'palette', 'calendar', 'table', 'check', 'x', 'refresh', 'trash', 'folder', 'clock', 'star',
  'world', 'dots', 'chevron-down', 'clipboard', 'shield-check', 'send', 'message', 'filter',
  'circle-check', 'alert-triangle', 'info-circle', 'bolt', 'pencil', 'brain', 'file',
  'layers-intersect', 'arrow-up', 'chevron-right', 'user', 'plug',
])
const TINTS = new Set(['brand', 'success', 'warn', 'error', 'idle'])
const ENTRY_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/
const MCP_NAME = /^[A-Za-z0-9_-]{1,32}$/
const ENV_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/

/** In-memory index cache, keyed by namespace and source id. */
const cache = new Map()

function cacheKey(namespace, sourceId) {
  return `${namespace}:${sourceId}`
}

function clip(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function slugPart(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-+/g, '-')
}

function stableEntryId(value, prefix) {
  const ascii = slugPart(value)
  if (ascii) return ascii.slice(0, 64)
  const hash = crypto.createHash('sha1').update(String(value || '')).digest('hex').slice(0, 10)
  return `${prefix}-${hash}`
}

function explicitEntryId(value) {
  const raw = typeof value === 'string' ? value.trim() : ''
  return ENTRY_ID.test(raw) ? raw : ''
}

function listField(parsed, field) {
  if (Array.isArray(parsed)) return parsed
  if (!parsed || typeof parsed !== 'object') {
    throw new Error(`索引格式无效：应为包含 ${field} 数组的 JSON 对象`)
  }
  if (!Array.isArray(parsed[field])) throw new Error(`索引格式无效：缺少 ${field} 数组`)
  return parsed[field]
}

function parseExpertEntries(parsed) {
  const list = listField(parsed, 'experts')
  const root = Array.isArray(parsed) ? {} : parsed
  const entries = []
  const seen = new Set()
  let skipped = 0

  for (const raw of list.slice(0, MAX_INDEX_ENTRIES)) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      skipped += 1
      continue
    }
    const title = clip(raw.title, MAX_TITLE) || clip(raw.name, MAX_TITLE)
    const prompt = clip(raw.prompt, MAX_PROMPT) || clip(raw.instructions, MAX_PROMPT)
    if (!title || !prompt) {
      skipped += 1
      continue
    }
    const entryId = explicitEntryId(raw.id) || stableEntryId(title, 'expert')
    if (!entryId || seen.has(entryId)) {
      skipped += 1
      continue
    }
    seen.add(entryId)
    entries.push({
      entryId,
      title,
      description: clip(raw.description, MAX_DESCRIPTION) || clip(raw.summary, MAX_DESCRIPTION),
      prompt,
      category: EXPERT_CATEGORIES.includes(raw.category) ? raw.category : '办公协同',
      icon: EXPERT_ICON_NAMES.has(raw.icon) ? raw.icon : 'user',
      tint: TINTS.has(raw.tint) ? raw.tint : 'brand',
      skills: raw.skills,
      skillMode: raw.skillMode,
      mcpServers: raw.mcpServers,
      tools: raw.tools,
      permission: raw.permission,
      model: raw.model,
      starters: raw.starters,
      knowledge: raw.knowledge,
      team: raw.team,
      version: raw.version,
      author: raw.author,
      tags: raw.tags,
    })
  }

  return {
    title: clip(root.title, 120),
    description: clip(root.description, MAX_DESCRIPTION),
    entries,
    skipped,
  }
}

function mcpEntryList(parsed) {
  if (Array.isArray(parsed)) return parsed
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('索引格式无效：应为包含 servers 数组的 JSON 对象')
  }
  if (Array.isArray(parsed.servers)) return parsed.servers
  const map = parsed.mcpServers !== undefined && parsed.mcpServers !== null
    ? parsed.mcpServers
    : parsed.servers
  if (map && typeof map === 'object' && !Array.isArray(map)) {
    return Object.entries(map).map(([name, raw]) => {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw
      return { ...raw, name: typeof raw.name === 'string' && raw.name ? raw.name : name }
    })
  }
  throw new Error('索引格式无效：缺少 servers 数组')
}

function parseMcpEntries(parsed) {
  const list = mcpEntryList(parsed)
  const root = Array.isArray(parsed) ? {} : parsed
  const entries = []
  const seen = new Set()
  const seenNames = new Set()
  let skipped = 0

  for (const raw of list.slice(0, MAX_INDEX_ENTRIES)) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      skipped += 1
      continue
    }
    let name = clip(raw.name, 32)
    if (!MCP_NAME.test(name)) name = clip(raw.id, 32)
    if (!MCP_NAME.test(name)) {
      skipped += 1
      continue
    }
    const entryId = explicitEntryId(raw.id) || name
    if (!entryId || seen.has(entryId) || seenNames.has(name)) {
      skipped += 1
      continue
    }

    const declared = clip(raw.transport !== undefined ? raw.transport : raw.type, 40).toLowerCase()
    let transport = ''
    if (declared) {
      const normalized = declared === 'http' || declared === 'remote' ? 'streamable-http' : declared
      transport = normalized === 'stdio' || normalized === 'streamable-http' ? normalized : ''
    } else if (typeof raw.command === 'string' && raw.command.trim()) {
      transport = 'stdio'
    } else if (typeof raw.url === 'string' && raw.url.trim()) {
      transport = 'streamable-http'
    }
    if (!transport) {
      skipped += 1
      continue
    }

    let url = ''
    let command = ''
    let args = []
    let envKeys = []
    if (transport === 'stdio') {
      command = clip(raw.command, 300)
      if (!command) {
        skipped += 1
        continue
      }
      args = Array.isArray(raw.args)
        ? raw.args.map((value) => clip(value, 500)).filter(Boolean).slice(0, 50)
        : []
      envKeys = Array.isArray(raw.envKeys)
        ? raw.envKeys.map((value) => clip(value, 120)).filter((value) => ENV_KEY.test(value)).slice(0, 20)
        : raw.env && typeof raw.env === 'object' && !Array.isArray(raw.env)
          ? Object.keys(raw.env).map((value) => clip(value, 120)).filter((value) => ENV_KEY.test(value)).slice(0, 20)
          : []
    } else {
      const candidate = clip(raw.url, 2048)
      if (candidate) {
        try {
          const parsedUrl = new URL(candidate)
          if (parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:') url = parsedUrl.href
        } catch { /* invalid URL is skipped below */ }
      }
      if (!url) {
        skipped += 1
        continue
      }
    }

    seen.add(entryId)
    seenNames.add(name)
    entries.push({
      id: entryId,
      name,
      title: clip(raw.title, 120) || name,
      description: clip(raw.description, MAX_DESCRIPTION) || clip(raw.summary, MAX_DESCRIPTION),
      category: clip(raw.category, 40) || '开发工具',
      transport,
      url,
      command,
      args,
      envKeys,
    })
  }

  return {
    title: clip(root.title, 120),
    description: clip(root.description, MAX_DESCRIPTION),
    entries,
    skipped,
  }
}

/**
 * Parse an expert or MCP JSON index. Experts accept a top-level array or an
 * `experts` array. MCP accepts a top-level array, a `servers` array, or the
 * standard `mcpServers` / `servers` object map used by MCP clients.
 */
export function parseCatalogIndex(text, namespace) {
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('索引不是合法的 JSON')
  }
  return namespace === 'experts' ? parseExpertEntries(parsed) : parseMcpEntries(parsed)
}

/** Remove the cached index for one source. */
export function clearCatalogCache(namespace, sourceId) {
  cache.delete(cacheKey(namespace, sourceId))
}

function encodePath(value) {
  return String(value || '').split('/').filter(Boolean).map(encodeURIComponent).join('/')
}

function sourceIndexUrls(source) {
  if (source.kind === 'json') return [source.url]
  const pathPart = encodePath(source.path || 'index.json')
  const refs = source.ref ? [source.ref] : ['main', 'master']
  return refs.map((ref) => {
    const refPath = String(ref).split('/').map(encodeURIComponent).join('/')
    if (source.provider === 'github') {
      return `https://raw.githubusercontent.com/${source.owner}/${source.repo}/${refPath}/${pathPart}`
    }
    return `https://gitlab.com/${source.owner}/${source.repo}/-/raw/${refPath}/${pathPart}`
  })
}

/**
 * Fetch and parse the index for a source. Git sources read `index.json` (or
 * the configured path) from the default branch; JSON sources use their URL.
 */
export async function fetchCatalogIndex(source, namespace, { refresh = false } = {}) {
  const key = cacheKey(namespace, source.id)
  if (!refresh) {
    const cached = cache.get(key)
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.data
  }

  const urls = sourceIndexUrls(source)
  let lastError = null
  for (const url of urls) {
    try {
      const text = await fetchText(url, { maxBytes: 2 * 1024 * 1024, timeoutMs: 15000 })
      const data = { ...parseCatalogIndex(text, namespace), url }
      cache.set(key, { at: Date.now(), data })
      return data
    } catch (error) {
      lastError = error
    }
  }

  const detail = lastError && lastError.message ? lastError.message : String(lastError || '未知错误')
  const tried = urls.length > 1 ? `（已尝试 ${urls.length} 个地址）` : ''
  throw new Error(`无法读取此索引：${detail}${tried}`)
}

/** Expose discovery entry fields including capabilities so the browser can show full details. */
export function publicExpertDiscoveryEntry(entry) {
  return {
    entryId: entry.entryId,
    title: entry.title,
    description: entry.description,
    prompt: typeof entry.prompt === 'string' ? entry.prompt : '',
    category: entry.category,
    icon: entry.icon,
    tint: entry.tint,
    ...(entry.skills === undefined ? {} : { skills: entry.skills }),
    ...(entry.skillMode === undefined ? {} : { skillMode: entry.skillMode }),
    ...(entry.mcpServers === undefined ? {} : { mcpServers: entry.mcpServers }),
    ...(entry.tools === undefined ? {} : { tools: entry.tools }),
    ...(entry.permission === undefined ? {} : { permission: entry.permission }),
    ...(entry.model === undefined ? {} : { model: entry.model }),
    ...(entry.starters === undefined ? {} : { starters: entry.starters }),
    ...(entry.knowledge === undefined ? {} : { knowledge: entry.knowledge }),
    ...(entry.team === undefined ? {} : { team: entry.team }),
    ...(entry.version === undefined ? {} : { version: entry.version }),
    ...(entry.author === undefined ? {} : { author: entry.author }),
    ...(entry.tags === undefined ? {} : { tags: entry.tags }),
  }
}

/**
 * Persist discovery sources for one catalog namespace. Files are named
 * `experts-sources.json` and `mcp-sources.json` and stay separate from the
 * skill state in `state.json`.
 */
export class CatalogSourceStore {
  constructor(dataDir, namespace) {
    this.dataDir = dataDir
    this.namespace = namespace
    this.stateFile = path.join(dataDir, `${namespace}-sources.json`)
    this.sources = []
    this.load()
  }

  load() {
    let parsed
    try {
      parsed = JSON.parse(fs.readFileSync(this.stateFile, 'utf8'))
    } catch {
      parsed = null
    }
    const list = parsed && typeof parsed === 'object' && Array.isArray(parsed.sources)
      ? parsed.sources
      : []
    const seen = new Set()
    const sources = []
    for (const value of list.slice(0, 200)) {
      if (!value || typeof value !== 'object') continue
      const id = typeof value.id === 'string' ? value.id.trim() : ''
      if (!id || seen.has(id)) continue
      seen.add(id)
      sources.push({
        id,
        kind: value.kind === 'git' ? 'git' : 'json',
        url: typeof value.url === 'string' ? value.url : '',
        host: typeof value.host === 'string' ? value.host : '',
        provider: value.provider === 'github' || value.provider === 'gitlab' ? value.provider : '',
        owner: typeof value.owner === 'string' ? value.owner : '',
        repo: typeof value.repo === 'string' ? value.repo : '',
        path: typeof value.path === 'string' ? value.path : '',
        ref: typeof value.ref === 'string' ? value.ref : '',
        display: typeof value.display === 'string' ? value.display : '',
        autoDiscover: value.autoDiscover === true,
        title: typeof value.title === 'string' ? value.title : '',
        description: typeof value.description === 'string' ? value.description : '',
        error: typeof value.error === 'string' ? value.error : '',
        createdAt: typeof value.createdAt === 'string' ? value.createdAt : '',
        configured: value.configured === true,
      })
    }
    this.sources = sources
  }

  persist() {
    fs.mkdirSync(this.dataDir, { recursive: true })
    const temp = `${this.stateFile}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`
    fs.writeFileSync(temp, JSON.stringify({ sources: this.sources }, null, 2), 'utf8')
    fs.renameSync(temp, this.stateFile)
  }

  list() {
    return this.sources.slice()
  }

  find(id) {
    return this.sources.find((source) => source.id === id)
  }

  add(source) {
    this.sources.push(source)
    this.persist()
    return source
  }

  update(id, patch) {
    const source = this.find(id)
    if (!source) return null
    if (patch && typeof patch === 'object') Object.assign(source, patch)
    this.persist()
    return source
  }

  remove(id) {
    const index = this.sources.findIndex((source) => source.id === id)
    if (index < 0) return false
    this.sources.splice(index, 1)
    this.persist()
    clearCatalogCache(this.namespace, id)
    return true
  }
}
