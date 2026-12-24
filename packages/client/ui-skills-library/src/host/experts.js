/**
 * Expert definitions owned by the skills library.
 *
 * An installed expert is registered as a DSH Agent preset. The preset clones
 * the running standard composition (so the expert keeps the normal tools and
 * skills) and replaces only its persona prompt. The definitions live in
 * experts.json beside the skill library state; removing the plugin removes
 * the registered presets and the stored definitions remain for reinstallation.
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { HttpError } from './net.js'
import { connectorServerConfigs } from './mcp.js'

export const EXPERT_PRESET_PREFIX = 'skills-expert-'
export const EXPERT_CATEGORIES = ['办公协同', '开发工具', '数据分析', '内容创作', '设计', '教育学习', '商业运营']
const MAX_TITLE = 80
const MAX_DESCRIPTION = 400
const MAX_PROMPT = 8000
const MAX_SKILLS = 20
const MAX_MCP_SERVERS = 20
const MAX_STARTERS = 8
const MAX_STARTER_TITLE = 80
const MAX_STARTER_PROMPT = 1000
const MAX_KNOWLEDGE_ITEMS = 8
const MAX_KNOWLEDGE_CHARS = 4000
const MAX_TEAM = 8
const EXPERT_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const SKILL_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const MCP_NAME = /^[A-Za-z0-9_-]{1,32}$/
const PERMISSION_PRESETS = new Set(['', 'read-only', 'workspace-write', 'danger-full-access'])
const VERSION_RE = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/

function checkVersionInput(input) {
  if (!input || typeof input !== 'object') return
  const raw = typeof input.version === 'string' ? input.version.trim() : ''
  if (raw !== '' && !VERSION_RE.test(raw)) throw new HttpError(400, `版本号格式无效：${raw}`)
}


function asString(value) {
  return typeof value === 'string' ? value : ''
}

function sanitizePrompt(value) {
  return asString(value)
    .replace(/\{\{/g, '{ {')
    .replace(/\u0000/g, '')
    .trim()
}

function slug(value) {
  const base = asString(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
  return base || 'expert'
}

function presetIdFor(id) {
  return id.startsWith(EXPERT_PRESET_PREFIX) ? id : EXPERT_PRESET_PREFIX + id
}

function uniqueNames(value, pattern, limit, fallback = []) {
  const list = Array.isArray(value) ? value : fallback
  const seen = new Set()
  const out = []
  for (const item of list) {
    const name = asString(item).trim()
    if (!pattern.test(name) || seen.has(name)) continue
    seen.add(name)
    out.push(name)
    if (out.length >= limit) break
  }
  return out
}

function normalizeStarters(value) {
  if (!Array.isArray(value)) return []
  const out = []
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue
    const title = asString(entry.title).trim().slice(0, MAX_STARTER_TITLE)
    const prompt = asString(entry.prompt).trim().slice(0, MAX_STARTER_PROMPT)
    if (!title || !prompt) continue
    out.push({ title, prompt })
    if (out.length >= MAX_STARTERS) break
  }
  return out
}

function normalizeKnowledge(value) {
  if (!Array.isArray(value)) return []
  const out = []
  for (const entry of value) {
    const raw = typeof entry === 'string' ? { title: '知识', content: entry } : entry
    if (!raw || typeof raw !== 'object') continue
    const title = (asString(raw.title).trim() || '知识').slice(0, MAX_TITLE)
    const content = asString(raw.content).trim().slice(0, MAX_KNOWLEDGE_CHARS)
    if (!content) continue
    out.push({ title, content })
    if (out.length >= MAX_KNOWLEDGE_ITEMS) break
  }
  return out
}

function normalizeModel(value) {
  if (!value || typeof value !== 'object') return null
  const provider = asString(value.provider).trim().slice(0, 80)
  const model = asString(value.model).trim().slice(0, 120)
  if (!provider && !model) return null
  const reasoningEffort = asString(value.reasoningEffort).trim().slice(0, 40)
  return {
    provider,
    model,
    ...(reasoningEffort ? { reasoningEffort } : {}),
  }
}

function normalizeTools(value) {
  const tools = value && typeof value === 'object' ? value : {}
  return {
    terminal: tools.terminal !== false,
    web: tools.web !== false,
    subagent: tools.subagent !== false,
    schedule: tools.schedule !== false,
    write: tools.write !== false,
  }
}

function normalizeRecord(value, index) {
  if (!value || typeof value !== 'object') return null
  const id = asString(value.id) || `expert-${index + 1}`
  const title = asString(value.title).trim()
  const prompt = sanitizePrompt(value.prompt)
  if (!EXPERT_ID.test(id) || !title || !prompt) return null
  const source = value.source === 'catalog' ? 'catalog' : value.source === 'discovered' ? 'discovered' : 'custom'
  const category = EXPERT_CATEGORIES.includes(value.category) ? value.category : '办公协同'
  const permission = asString(value.permission).trim()
  const team = uniqueNames(value.team, EXPERT_ID, MAX_TEAM).filter((member) => member !== id)
  const tags = Array.isArray(value.tags)
    ? value.tags.map((tag) => asString(tag).trim()).filter(Boolean).slice(0, 12)
    : []
  return {
    id,
    presetId: asString(value.presetId) && asString(value.presetId).startsWith(EXPERT_PRESET_PREFIX)
      ? asString(value.presetId)
      : presetIdFor(id),
    source,
    catalogId: source === 'catalog' ? (asString(value.catalogId) || id) : '',
    sourceLabel: source === 'discovered' ? asString(value.sourceLabel).trim().slice(0, 120) : '',
    discoverySourceId: source === 'discovered' ? asString(value.discoverySourceId).trim().slice(0, 80) : '',
    discoveryEntryId: source === 'discovered' ? asString(value.discoveryEntryId).trim().slice(0, 80) : '',
    title: title.slice(0, MAX_TITLE),
    description: asString(value.description).trim().slice(0, MAX_DESCRIPTION),
    prompt: prompt.slice(0, MAX_PROMPT),
    category,
    icon: asString(value.icon) || 'user',
    tint: ['brand', 'success', 'warn', 'error', 'idle'].includes(value.tint) ? value.tint : 'brand',
    featured: value.featured === true,
    skills: uniqueNames(value.skills, SKILL_NAME, MAX_SKILLS),
    skillMode: value.skillMode === 'only' ? 'only' : 'recommended',
    mcpServers: uniqueNames(value.mcpServers, MCP_NAME, MAX_MCP_SERVERS),
    tools: normalizeTools(value.tools),
    permission: PERMISSION_PRESETS.has(permission) ? permission : '',
    model: normalizeModel(value.model),
    starters: normalizeStarters(value.starters),
    knowledge: normalizeKnowledge(value.knowledge),
    team,
    version: asString(value.version).trim().slice(0, 40) || '1.0.0',
    author: asString(value.author).trim().slice(0, 80),
    tags,
    externalPreset: value.externalPreset === true,
    installedAt: asString(value.installedAt) || new Date().toISOString(),
  }
}

/**
 * Persist installed expert records in experts.json beside the skill state.
 */
export class ExpertStore {
  constructor(dataDir) {
    this.dataDir = dataDir
    this.stateFile = path.join(dataDir, 'experts.json')
    this.state = { experts: [] }
    this.load()
  }

  load() {
    let parsed
    try {
      parsed = JSON.parse(fs.readFileSync(this.stateFile, 'utf8'))
    } catch {
      parsed = null
    }
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.experts)) {
      const seen = new Set()
      const records = []
      parsed.experts.forEach((value, index) => {
        const record = normalizeRecord(value, index)
        if (!record || seen.has(record.id)) return
        seen.add(record.id)
        records.push(record)
      })
      this.state.experts = records
    }
  }

  persist() {
    fs.mkdirSync(this.dataDir, { recursive: true })
    const temp = `${this.stateFile}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`
    fs.writeFileSync(temp, JSON.stringify(this.state, null, 2), 'utf8')
    fs.renameSync(temp, this.stateFile)
  }

  list() {
    return this.state.experts.slice()
  }

  find(id) {
    return this.state.experts.find((record) => record.id === id)
  }

  add(record) {
    this.state.experts.push(record)
    this.persist()
    return record
  }

  replace(id, record) {
    const index = this.state.experts.findIndex((item) => item.id === id)
    if (index < 0) return false
    this.state.experts[index] = record
    this.persist()
    return true
  }

  remove(id) {
    const index = this.state.experts.findIndex((record) => record.id === id)
    if (index < 0) return false
    this.state.experts.splice(index, 1)
    this.persist()
    return true
  }
}

function messageOf(error) {
  return error && error.message ? error.message : String(error)
}

/**
 * The declared preset row to clone. Standard keeps the full tool surface;
 * chat is only a fallback for deployments that rename or remove standard.
 */
function findBasePreset(editor) {
  let rows
  try {
    rows = editor.configuration()
  } catch {
    return null
  }
  if (!Array.isArray(rows)) return null
  const candidates = rows
    .map((row) => row && row.entry && row.entry.options && row.entry.options.config)
    .filter((config) => config && Array.isArray(config.plugins))
  return candidates.find((config) => config.id === 'standard')
    || candidates.find((config) => config.id === 'chat')
    || candidates[0]
    || null
}

export function composeExpertPrompt(record, teamRecords = []) {
  const parts = [sanitizePrompt(record.prompt)]
  const team = Array.isArray(teamRecords) ? teamRecords : []
  if (team.length > 0) {
    parts.push('你领导的专家团队包括以下成员，遇到对应领域的问题时可以借鉴他们的专长：')
    for (const member of team) {
      parts.push(`【${member.title}】${asString(member.description) || asString(member.prompt).slice(0, 200)}`)
      parts.push(sanitizePrompt(member.prompt))
    }
  }
  const skills = Array.isArray(record.skills) ? record.skills : []
  if (skills.length > 0) {
    parts.push(`本专家推荐的技能：${skills.map((name) => '/' + name).join('、')}。遇到相关任务时先加载并遵循对应技能。`)
  }
  const knowledge = Array.isArray(record.knowledge) ? record.knowledge : []
  if (knowledge.length > 0) {
    parts.push('补充知识：')
    for (const item of knowledge) {
      parts.push(`【${asString(item.title) || '知识'}】\n${asString(item.content)}`)
    }
  }
  return parts.join('\n\n')
}

function disableRows(plugins, predicate) {
  for (const row of plugins) {
    if (!row || typeof row !== 'object') continue
    if (predicate(row)) row.disabled = true
  }
}

function applyExpertTools(plugins, tools) {
  if (!tools || typeof tools !== 'object') return
  if (tools.terminal === false) {
    disableRows(plugins, (row) => row.name === '@deepseek-ai/dsh-tool-bash' || row.name === '@deepseek-ai/dsh-tool-pwsh'
      || row.name === '@deepseek-ai/dsh-tool-bash-persistent' || row.name === '@deepseek-ai/dsh-tool-pwsh-persistent')
  }
  if (tools.web === false) disableRows(plugins, (row) => row.name === '@deepseek-ai/dsh-tool-web')
  if (tools.schedule === false) disableRows(plugins, (row) => row.name === '@deepseek-ai/dsh-tool-schedule')
  if (tools.subagent === false) {
    disableRows(plugins, (row) => row.id === 'delegation' || row.name === '@deepseek-ai/dsh-tool-subagent'
      || row.name === '@deepseek-ai/dsh-tool-subagent-control' || row.name === '@deepseek-ai/dsh-tool-workflow'
      || row.name === '@deepseek-ai/dsh-workflow-ptc')
  }
  if (tools.write === false) {
    const fsRow = plugins.find((row) => row && row.name === '@deepseek-ai/dsh-tool-fs')
    if (fsRow) fsRow.config = { ...(fsRow.config || {}), write: false, edit: false }
  }
}

function applyExpertSkills(plugins, record, options) {
  const skills = Array.isArray(record.skills) ? record.skills : []
  const mode = record.skillMode === 'only' ? 'only' : 'recommended'
  const skillRoot = asString(options.skillRoot)
  if (skills.length === 0) return
  const fsRow = plugins.find((row) => row && row.name === '@deepseek-ai/dsh-skill-filesystem')
  if (fsRow && skillRoot) {
    const config = { ...(fsRow.config || {}) }
    if (mode === 'only') {
      config.includeDefaultRoots = false
      config.customSkillDirs = [skillRoot]
    } else {
      const dirs = Array.isArray(config.customSkillDirs) ? config.customSkillDirs.slice() : []
      if (!dirs.includes(skillRoot)) dirs.push(skillRoot)
      config.customSkillDirs = dirs
    }
    fsRow.config = config
  }
  if (mode === 'only') {
    const excludedSkillNames = Array.isArray(options.excludedSkillNames) ? options.excludedSkillNames : []
    if (excludedSkillNames.length > 0) {
      const toolSkill = plugins.find((row) => row && row.name === '@deepseek-ai/dsh-tool-skill')
      if (toolSkill) {
        const config = { ...(toolSkill.config || {}) }
        const existing = Array.isArray(config.excludedSkills) ? config.excludedSkills.slice() : []
        const merged = Array.from(new Set([...existing, ...excludedSkillNames]))
        config.excludedSkills = merged
        toolSkill.config = config
      }
    }
  }
}

function applyExpertMcp(plugins, record, options) {
  const names = Array.isArray(record.mcpServers) ? record.mcpServers : []
  const configs = options.mcpConfigs && typeof options.mcpConfigs === 'object' ? options.mcpConfigs : {}
  for (const name of names) {
    const raw = configs[name]
    if (!raw || typeof raw !== 'object') continue
    const config = { ...raw, serverName: name, expandTemplates: true }
    delete config.enabled
    delete config.oauth
    plugins.push({
      id: `expert-mcp-${name}`,
      name: '@deepseek-ai/dsh-mcp-client',
      inject: ['credentials'],
      config,
    })
  }
}

/**
 * Clone a base preset's child plugins and adapt the composition for one expert.
 * A plain prompt keeps the legacy persona-only behavior; a full expert record
 * also adds bound skills, MCP servers, tool limits, team prompts and knowledge.
 * @param basePlugins base preset child plugins
 * @param expertOrPrompt expert prompt string or expert record
 * @param options skill root and MCP server configs supplied by the runtime
 * @returns cloned child plugin rows
 */
export function buildExpertPlugins(basePlugins, expertOrPrompt, options = {}) {
  if (!Array.isArray(basePlugins)) throw new Error('基础 Agent 预设格式无效')
  const record = typeof expertOrPrompt === 'string' ? { prompt: expertOrPrompt } : (expertOrPrompt || {})
  const teamRecords = Array.isArray(options.teamRecords) ? options.teamRecords : []
  const plugins = JSON.parse(JSON.stringify(basePlugins))
  const prefix = `${composeExpertPrompt(record, teamRecords)}\n\n你由 {{model}} 驱动，在 DeepSeek Harness 中工作。请善用可用工具，直接、清晰地完成任务。`
  const persona = plugins.find((row) => row && row.name === '@deepseek-ai/dsh-persona')
  if (persona) {
    persona.config = { prefix }
  } else {
    plugins.unshift({ id: 'persona', name: '@deepseek-ai/dsh-persona', config: { prefix } })
  }
  applyExpertTools(plugins, record.tools)
  applyExpertSkills(plugins, record, options)
  applyExpertMcp(plugins, record, options)
  return plugins
}

/** Resolve the expert's bound skill directory and excluded-skill list for its preset. */
function prepareExpertSkills(dataDir, presetId, record, skillStore) {
  const skills = Array.isArray(record.skills) ? record.skills : []
  const root = path.join(dataDir, 'expert-skills', presetId)
  try { fs.rmSync(root, { recursive: true, force: true }) } catch { /* best effort */ }
  if (!skillStore || skills.length === 0) return { skillRoot: '', excludedSkillNames: [] }
  const existing = skills.filter((name) => skillStore.getSkill(name) && fs.existsSync(skillStore.skillDir(name)))
  if (existing.length === 0) return { skillRoot: '', excludedSkillNames: [] }
  fs.mkdirSync(root, { recursive: true })
  for (const name of existing) {
    try {
      fs.symlinkSync(skillStore.skillDir(name), path.join(root, name), 'dir')
    } catch { /* one unavailable skill does not hide the rest */ }
  }
  const excludedSkillNames = record.skillMode === 'only'
    ? skillStore.state.skills.map((item) => item.name).filter((name) => !skills.includes(name))
    : []
  return { skillRoot: root, excludedSkillNames }
}

function publicExpertExtras(record) {
  return {
    skills: Array.isArray(record.skills) ? record.skills.slice() : [],
    skillMode: record.skillMode === 'only' ? 'only' : 'recommended',
    mcpServers: Array.isArray(record.mcpServers) ? record.mcpServers.slice() : [],
    tools: normalizeTools(record.tools),
    permission: PERMISSION_PRESETS.has(asString(record.permission)) ? asString(record.permission) : '',
    model: normalizeModel(record.model),
    starters: normalizeStarters(record.starters),
    knowledge: normalizeKnowledge(record.knowledge),
    team: Array.isArray(record.team) ? record.team.slice() : [],
    version: asString(record.version) || '1.0.0',
    author: asString(record.author),
    tags: Array.isArray(record.tags) ? record.tags.slice() : [],
  }
}

/**
 * Ensures every installed expert has a live Agent preset and exposes the
 * installed definitions to the API.
 */
export class ExpertRuntime {
  constructor(ctx, store, skillStore = undefined) {
    this.ctx = ctx
    this.store = store
    this.skillStore = skillStore
    this.disposers = new Map()
    this.errors = new Map()
    this.initialized = false
    this.initializing = null
  }

  teamRecords(record) {
    const team = Array.isArray(record.team) ? record.team : []
    return team.map((id) => this.store.find(id)).filter((member) => member && member.id !== record.id)
  }

  mergedRecord(record) {
    const team = this.teamRecords(record)
    if (team.length === 0) return { record, team }
    const skills = Array.from(new Set([
      ...(Array.isArray(record.skills) ? record.skills : []),
      ...team.flatMap((member) => Array.isArray(member.skills) ? member.skills : []),
    ]))
    const mcpServers = Array.from(new Set([
      ...(Array.isArray(record.mcpServers) ? record.mcpServers : []),
      ...team.flatMap((member) => Array.isArray(member.mcpServers) ? member.mcpServers : []),
    ]))
    return {
      record: {
        ...record,
        skills,
        mcpServers,
        knowledge: [
          ...(Array.isArray(record.knowledge) ? record.knowledge : []),
          ...team.flatMap((member) => Array.isArray(member.knowledge) ? member.knowledge : []),
        ],
      },
      team,
    }
  }

  async connectorConfigs(record) {
    const names = Array.isArray(record.mcpServers) ? record.mcpServers : []
    if (names.length === 0) return {}
    try {
      const rows = await connectorServerConfigs(this.ctx)
      const byName = new Map(rows.map((row) => [row.name, row.raw]))
      const configs = {}
      for (const name of names) {
        const raw = byName.get(name)
        if (raw && typeof raw === 'object') configs[name] = raw
      }
      return configs
    } catch {
      return {}
    }
  }

  services() {
    const get = typeof this.ctx.get === 'function' ? (name) => this.ctx.get(name) : () => undefined
    const agentPresets = get('agentPresets')
    const configEditor = get('configEditor')
    return agentPresets && configEditor ? { agentPresets, configEditor } : null
  }

  async ensureInitialized() {
    if (this.initialized) return
    if (this.initializing) {
      await this.initializing
      return
    }
    this.initializing = this.initialize()
    try {
      await this.initializing
    } finally {
      this.initializing = null
    }
  }

  async initialize() {
    const services = this.services()
    if (!services) return
    const base = findBasePreset(services.configEditor)
    if (!base) return
    for (const record of this.store.list()) {
      try {
        await this.register(record)
      } catch (error) {
        this.errors.set(record.id, messageOf(error))
      }
    }
    this.initialized = true
  }

  async register(record) {
    const services = this.services()
    if (!services) throw new HttpError(400, '专家功能需要可用的 Agent 预设服务')
    const base = findBasePreset(services.configEditor)
    if (!base) throw new HttpError(400, '找不到可用的基础 Agent 预设')
    const presetId = record.presetId || presetIdFor(record.id)
    if (this.disposers.has(presetId)) return presetId
    const existing = await services.agentPresets.list()
    if (existing.some((item) => item.id === presetId)) {
      if (record.externalPreset) return presetId
      throw new HttpError(409, `专家预设 ID 冲突：${presetId}`)
    }
    try {
      const { record: effective, team } = this.mergedRecord(record)
      const skillOptions = prepareExpertSkills(this.store.dataDir, presetId, effective, this.skillStore)
      const mcpConfigs = await this.connectorConfigs(effective)
      const dispose = await services.agentPresets.register({
        id: presetId,
        name: record.title,
        description: record.description,
        order: 100,
        plugins: buildExpertPlugins(base.plugins, effective, {
          ...skillOptions,
          mcpConfigs,
          teamRecords: team,
        }),
      })
      this.disposers.set(presetId, dispose)
      this.errors.delete(record.id)
      return presetId
    } catch (error) {
      throw new HttpError(400, `无法注册专家预设：${messageOf(error)}`)
    }
  }

  async unregister(record) {
    const presetId = record.presetId || presetIdFor(record.id)
    const dispose = this.disposers.get(presetId)
    try { fs.rmSync(path.join(this.store.dataDir, 'expert-skills', presetId), { recursive: true, force: true }) } catch { /* best effort */ }
    if (!dispose) {
      this.errors.delete(record.id)
      return
    }
    this.disposers.delete(presetId)
    try {
      await dispose()
    } catch {
      this.errors.set(record.id, '无法移除专家预设')
    }
    this.errors.delete(record.id)
  }

  async dispose() {
    if (this.initializing) {
      try { await this.initializing } catch { /* ignore */ }
    }
    for (const [presetId, dispose] of [...this.disposers.entries()]) {
      this.disposers.delete(presetId)
      try { await dispose() } catch { /* plugin teardown is best-effort */ }
    }
  }

  async listView() {
    await this.ensureInitialized()
    const services = this.services()
    const available = Boolean(services && findBasePreset(services.configEditor))
    let reasons = available ? [] : (services ? ['找不到可用的基础 Agent 预设'] : ['专家功能需要可用的 Agent 预设服务'])
    const presetDiagnostics = new Map()
    const presetRows = []
    if (services) {
      try {
        for (const row of await services.agentPresets.list()) {
          presetDiagnostics.set(row.id, row.broken || '')
          presetRows.push(row)
        }
      } catch {
        if (available) reasons = ['无法读取 Agent 预设状态']
      }
    }
    const records = this.store.list()
    const experts = records.map((record) => ({
      id: record.id,
      title: record.title,
      description: record.description,
      category: record.category,
      icon: record.icon,
      tint: record.tint,
      featured: false,
      source: record.source,
      sourceLabel: record.source === 'discovered' ? record.sourceLabel : '',
      installed: true,
      presetId: record.presetId,
      prompt: record.prompt,
      broken: this.errors.get(record.id) || presetDiagnostics.get(record.presetId) || '',
      ...publicExpertExtras(record),
    }))
    const localPresetIds = new Set(records.map((record) => record.presetId))
    for (const row of presetRows) {
      if (typeof row.id !== 'string' || !row.id.startsWith(EXPERT_PRESET_PREFIX)) continue
      if (localPresetIds.has(row.id)) continue
      const id = row.id.slice(EXPERT_PRESET_PREFIX.length)
      if (!id) continue
      experts.push({
        id,
        title: asString(row.name) || id,
        description: asString(row.description),
        category: '',
        icon: 'user',
        tint: 'brand',
        featured: false,
        source: 'market',
        sourceLabel: '',
        installed: true,
        presetId: row.id,
        broken: row.broken || '',
        ...publicExpertExtras({}),
      })
    }
    return {
      available: available && reasons.length === 0,
      reason: reasons[0] || '',
      installedCount: experts.length,
      experts,
    }
  }

  async addCustom(input) {
    await this.ensureInitialized()
    if (!this.services()) throw new HttpError(400, '专家功能需要可用的 Agent 预设服务')
    checkVersionInput(input)
    const title = asString(input && input.title).trim()
    const description = asString(input && input.description).trim()
    const prompt = sanitizePrompt(input && input.prompt)
    const category = EXPERT_CATEGORIES.includes(input && input.category) ? input.category : '办公协同'
    if (!title) throw new HttpError(400, '请填写专家名称')
    if (!prompt) throw new HttpError(400, '请填写专家角色设定')
    if (title.length > MAX_TITLE) throw new HttpError(400, '专家名称过长')
    if (description.length > MAX_DESCRIPTION) throw new HttpError(400, '专家简介过长')
    if (prompt.length > MAX_PROMPT) throw new HttpError(400, '专家角色设定过长')
    const base = slug(title)
    const used = new Set(this.store.list().map((record) => record.id))
    let id = base
    let suffix = 2
    while (used.has(id)) {
      id = `${base}-${suffix}`
      suffix += 1
    }
    if (!EXPERT_ID.test(id)) id = `expert-${Date.now().toString(36)}`
    const record = normalizeRecord({
      ...(input && typeof input === 'object' ? input : {}),
      id,
      presetId: presetIdFor(id),
      source: 'custom',
      title,
      description,
      prompt,
      category,
      icon: asString(input && input.icon) || 'user',
      tint: asString(input && input.tint) || 'brand',
      featured: false,
      installedAt: new Date().toISOString(),
    }, 0)
    if (!record) throw new HttpError(400, '专家定义无效')
    await this.register(record)
    try {
      this.store.add(record)
    } catch (error) {
      await this.unregister(record)
      throw new HttpError(400, `无法保存专家：${messageOf(error)}`)
    }
  }

  async updateCustom(input) {
    await this.ensureInitialized()
    if (!this.services()) throw new HttpError(400, '专家功能需要可用的 Agent 预设服务')
    checkVersionInput(input)
    const id = asString(input && input.id).trim()
    const existing = this.store.find(id)
    if (!existing) throw new HttpError(404, '找不到这个专家')
    const title = asString(input && input.title).trim()
    const description = asString(input && input.description).trim()
    const prompt = sanitizePrompt(input && input.prompt)
    if (!title) throw new HttpError(400, '请填写专家名称')
    if (!prompt) throw new HttpError(400, '请填写专家角色设定')
    if (title.length > MAX_TITLE) throw new HttpError(400, '专家名称过长')
    if (description.length > MAX_DESCRIPTION) throw new HttpError(400, '专家简介过长')
    if (prompt.length > MAX_PROMPT) throw new HttpError(400, '专家角色设定过长')
    const record = normalizeRecord({
      ...existing,
      ...(input && typeof input === 'object' ? input : {}),
      id: existing.id,
      presetId: existing.presetId,
      source: existing.source,
      installedAt: existing.installedAt,
      title,
      description,
      prompt,
      category: EXPERT_CATEGORIES.includes(input && input.category) ? input.category : existing.category,
      externalPreset: existing.externalPreset === true,
    }, 0)
    if (!record) throw new HttpError(400, '专家定义无效')
    const presetId = record.presetId || presetIdFor(record.id)
    if (this.disposers.has(presetId)) {
      await this.unregister(existing)
      try {
        await this.register(record)
      } catch (error) {
        await this.register(existing).catch(() => { /* previous preset may be broken */ })
        throw error
      }
    } else if (!record.externalPreset) {
      await this.register(record)
    }
    this.store.replace(existing.id, record)
  }

  /**
   * Turn an installed enterprise-market expert into an editable local record.
   * The installed market package keeps providing the live preset until the user installs
   * the updated package, so the local record stores the same preset id and skips re-registering it.
   * @param input target expert id, parsed package metadata, and current submitted version
   * @returns the stored local expert record
   */
  async adoptMarket(input) {
    await this.ensureInitialized()
    if (!this.services()) throw new HttpError(400, '专家功能需要可用的 Agent 预设服务')
    checkVersionInput(input)
    const id = asString(input && input.id).trim()
    if (!EXPERT_ID.test(id)) throw new HttpError(400, '专家定义无效')
    const existing = this.store.find(id)
    if (existing) return existing
    const meta = input && input.meta && typeof input.meta === 'object' ? input.meta : {}
    const mcpNames = meta.mcpConfigs && typeof meta.mcpConfigs === 'object' ? Object.keys(meta.mcpConfigs) : []
    const record = normalizeRecord({
      id,
      presetId: asString(meta.presetId) || presetIdFor(id),
      source: 'custom',
      externalPreset: true,
      title: asString(meta.title).trim(),
      description: asString(meta.description),
      prompt: asString(meta.prompt),
      category: '办公协同',
      icon: 'user',
      tint: 'brand',
      tools: meta.tools,
      skillMode: meta.skillMode,
      mcpServers: mcpNames,
      version: asString(input && input.version) || '1.0.0',
      installedAt: new Date().toISOString(),
    }, 0)
    if (!record) throw new HttpError(400, '专家定义无效')
    await this.register(record)
    try {
      this.store.add(record)
    } catch (error) {
      await this.unregister(record)
      throw new HttpError(400, `无法保存专家：${messageOf(error)}`)
    }
    return record
  }

  isDiscoveredInstalled(sourceId, entryId) {
    return this.store.list().some((record) => (
      record.source === 'discovered'
      && record.discoverySourceId === sourceId
      && record.discoveryEntryId === entryId
    ))
  }

  async installDiscovered(source, entry) {
    await this.ensureInitialized()
    if (!this.services()) throw new HttpError(400, '专家功能需要可用的 Agent 预设服务')
    const sourceId = asString(source && source.id).trim()
    const entryId = asString(entry && entry.entryId).trim()
    if (!sourceId || !entryId) throw new HttpError(400, '专家定义无效')
    if (this.isDiscoveredInstalled(sourceId, entryId)) throw new HttpError(409, '这个专家已经添加过了')
    const base = slug(`discovered-${entryId}`).slice(0, 64)
    const used = new Set(this.store.list().map((record) => record.id))
    let id = base
    let suffix = 2
    while (used.has(id)) {
      id = `${base}-${suffix}`
      suffix += 1
    }
    if (!EXPERT_ID.test(id)) id = `discovered-${Date.now().toString(36)}`
    const record = normalizeRecord({
      ...(entry && typeof entry === 'object' ? entry : {}),
      id,
      presetId: presetIdFor(id),
      source: 'discovered',
      sourceLabel: asString(source.title).trim() || asString(source.display).trim(),
      discoverySourceId: sourceId,
      discoveryEntryId: entryId,
      title: asString(entry.title).trim(),
      description: asString(entry.description).trim(),
      prompt: asString(entry.prompt),
      category: entry.category,
      icon: entry.icon,
      tint: entry.tint,
      featured: false,
      installedAt: new Date().toISOString(),
    }, 0)
    if (!record) throw new HttpError(400, '专家定义无效')
    await this.register(record)
    try {
      this.store.add(record)
    } catch (error) {
      await this.unregister(record)
      throw new HttpError(400, `无法保存专家：${messageOf(error)}`)
    }
  }

  async remove(id) {
    await this.ensureInitialized()
    const record = this.store.find(id)
    if (!record) throw new HttpError(404, '找不到这个专家')
    await this.unregister(record)
    this.store.remove(id)
  }
}
