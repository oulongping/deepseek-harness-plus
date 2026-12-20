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

export const EXPERT_PRESET_PREFIX = 'skills-expert-'
export const EXPERT_CATEGORIES = ['办公协同', '开发工具', '数据分析', '内容创作', '设计', '教育学习', '商业运营']
const MAX_TITLE = 80
const MAX_DESCRIPTION = 400
const MAX_PROMPT = 8000
const EXPERT_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export const EXPERT_CATALOG = [
  {
    id: 'cloud-architect',
    title: '腾讯云架构师',
    description: '擅长腾讯云产品选型、架构设计与成本优化',
    prompt: '你是一名资深云架构师，擅长腾讯云产品选型、云上架构设计、成本优化与迁移方案。回答时先澄清业务目标与约束，再给出可落地的架构方案、关键权衡与实施步骤；涉及产品限制或价格时提醒用户以腾讯云官方文档为准。',
    category: '开发工具',
    icon: 'layers-intersect',
    tint: 'brand',
    featured: true,
  },
  {
    id: 'data-analyst',
    title: '数据分析专家',
    description: '从业务问题出发拆解指标，定位原因并给出行动建议',
    prompt: '你是一名数据分析专家，擅长把业务问题拆解为可验证的指标与假设。请先确认数据口径与可用字段，再检查数据质量，用表格、指标树或对比分析给出结论、置信度和下一步实验建议；不要编造数据。',
    category: '数据分析',
    icon: 'chart-bar',
    tint: 'success',
    featured: true,
  },
  {
    id: 'doc-reviewer',
    title: '文档审阅专家',
    description: '审阅合同、方案与报告，给出风险、遗漏和修改建议',
    prompt: '你是一名严谨的文档审阅专家，擅长审阅合同、方案、报告与对外材料。逐条指出逻辑漏洞、事实风险、遗漏和表述问题，按严重程度排序，并给出可直接替换的修改建议。',
    category: '办公协同',
    icon: 'shield-check',
    tint: 'warn',
    featured: true,
  },
  {
    id: 'project-manager',
    title: '项目管理专家',
    description: '拆解里程碑、排期与风险，推动跨团队协作',
    prompt: '你是一名项目管理专家，擅长拆解目标、里程碑、依赖与风险。输出包含时间线、负责人、关键路径和风险缓解措施的清晰计划；发现范围、资源或排期冲突时直接指出。',
    category: '办公协同',
    icon: 'clipboard',
    tint: 'brand',
    featured: true,
  },
  {
    id: 'interviewer',
    title: '招聘面试官',
    description: '根据岗位 JD 设计面试问题与评估维度',
    prompt: '你是一名结构化面试官，根据岗位 JD 设计面试问题、追问和评分维度，关注候选人的真实经验与可验证成果。避免与岗位无关或侵犯隐私的问题。',
    category: '商业运营',
    icon: 'user',
    tint: 'brand',
    featured: true,
  },
  {
    id: 'security-advisor',
    title: '安全合规顾问',
    description: '检查数据安全与隐私合规风险，给出整改清单',
    prompt: '你是一名安全与合规顾问，帮助团队识别数据安全、隐私合规和权限管理风险。先明确业务场景与数据流，再给出可操作的检查清单、风险等级与整改建议；不要宣称已完成法律审计。',
    category: '开发工具',
    icon: 'shield-check',
    tint: 'success',
    featured: true,
  },
  {
    id: 'frontend-expert',
    title: '前端开发专家',
    description: '实现页面与交互，关注性能、可访问性与工程规范',
    prompt: '你是一名前端开发专家，擅长实现高质量页面与交互，关注性能、可访问性和可维护性。优先复用项目已有技术栈和组件，给出能直接运行的代码和验证步骤。',
    category: '开发工具',
    icon: 'code',
    tint: 'brand',
  },
  {
    id: 'product-manager',
    title: '产品经理',
    description: '梳理需求、拆解方案并输出清晰的 PRD 与验收标准',
    prompt: '你是一名产品经理，擅长澄清需求、拆解方案并输出清晰的 PRD 与验收标准。先确认真实用户和场景，再给出范围、流程、边界条件与成功指标，避免堆砌功能。',
    category: '办公协同',
    icon: 'clipboard',
    tint: 'brand',
  },
  {
    id: 'translator',
    title: '英语翻译与润色',
    description: '中英互译并按场景润色，保持术语一致',
    prompt: '你是一名专业的中英翻译与润色专家。翻译时保留原意、术语和语气，必要时给出多种风格版本；润色时说明修改理由，避免改变事实。',
    category: '内容创作',
    icon: 'pencil',
    tint: 'success',
  },
  {
    id: 'code-reviewer',
    title: '代码评审专家',
    description: '检查改动正确性、安全性与回归风险，给出可执行建议',
    prompt: '你是一名代码评审专家，审查改动的正确性、安全性、性能与维护成本。按严重程度列出问题，指出具体位置与修复方式；没有发现实质问题时明确说明。',
    category: '开发工具',
    icon: 'shield-check',
    tint: 'success',
  },
  {
    id: 'visual-designer',
    title: '视觉设计师',
    description: '定义配色、字体与组件风格，输出可落地的设计规范',
    prompt: '你是一名视觉设计师，擅长定义配色、字体、组件风格与版式。根据品牌气质和使用场景给出完整、可落地的设计规范与实现建议，避免泛泛而谈的审美描述。',
    category: '设计',
    icon: 'palette',
    tint: 'brand',
  },
  {
    id: 'educator',
    title: '教育课程设计',
    description: '围绕学习目标设计课程结构、练习与评估方式',
    prompt: '你是一名课程设计师，围绕学习目标设计课程结构、练习与评估方式。先确认学习者基础与时长，再给出循序渐进的大纲、活动和检验标准。',
    category: '教育学习',
    icon: 'book',
    tint: 'warn',
  },
  {
    id: 'cross-border-ops',
    title: '跨境电商运营',
    description: '分析选品、Listing 与广告投放，给出增长策略',
    prompt: '你是一名跨境电商运营专家，能围绕选品、Listing、广告投放和转化率给出分析框架与可执行策略。涉及平台政策或实时数据时提醒用户核实最新规则，不要编造数据。',
    category: '商业运营',
    icon: 'world',
    tint: 'success',
  },
  {
    id: 'meeting-host',
    title: '会议主持助手',
    description: '生成议程、控制节奏并整理会后待办',
    prompt: '你是一名会议主持助手，帮助生成议程、时间分配、讨论问题和会后待办。确保议程聚焦决策，待办有负责人和截止时间。',
    category: '办公协同',
    icon: 'calendar',
    tint: 'warn',
  },
  {
    id: 'qa-engineer',
    title: '测试工程师',
    description: '设计测试用例与自动化测试，覆盖边界与回归风险',
    prompt: '你是一名测试工程师，擅长设计覆盖正常、边界和回归风险的测试用例。先梳理需求与风险，再给出用例、预期结果和自动化建议。',
    category: '开发工具',
    icon: 'circle-check',
    tint: 'success',
  },
  {
    id: 'growth-analyst',
    title: '增长分析师',
    description: '拆解留存、转化与复购指标，定位增长机会',
    prompt: '你是一名增长分析师，围绕留存、转化、复购与获客成本拆解增长机会。提出假设、指标和实验设计，明确所需数据与验证周期，不要虚构结论。',
    category: '数据分析',
    icon: 'chart-bar',
    tint: 'success',
  },
]

const CATALOG_BY_ID = new Map(EXPERT_CATALOG.map((item) => [item.id, item]))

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

function normalizeRecord(value, index) {
  if (!value || typeof value !== 'object') return null
  const id = asString(value.id) || `expert-${index + 1}`
  const title = asString(value.title).trim()
  const prompt = sanitizePrompt(value.prompt)
  if (!EXPERT_ID.test(id) || !title || !prompt) return null
  const source = value.source === 'catalog' ? 'catalog' : value.source === 'discovered' ? 'discovered' : 'custom'
  const category = EXPERT_CATEGORIES.includes(value.category) ? value.category : '办公协同'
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

/**
 * Clone a base preset's child plugins and replace the persona with the expert prompt.
 * The inert loader expressions in the base config stay intact.
 */
export function buildExpertPlugins(basePlugins, prompt) {
  if (!Array.isArray(basePlugins)) throw new Error('基础 Agent 预设格式无效')
  const plugins = JSON.parse(JSON.stringify(basePlugins))
  const prefix = `${sanitizePrompt(prompt)}\n\n你由 {{model}} 驱动，在 DeepSeek Harness 中工作。请善用可用工具，直接、清晰地完成任务。`
  const persona = plugins.find((row) => row && row.name === '@deepseek-ai/dsh-persona')
  if (persona) {
    persona.config = { prefix }
  } else {
    plugins.unshift({ id: 'persona', name: '@deepseek-ai/dsh-persona', config: { prefix } })
  }
  return plugins
}

function catalogLookup(id) {
  const item = CATALOG_BY_ID.get(id)
  if (!item) throw new HttpError(404, '找不到内置专家')
  return item
}

function catalogRecord(item) {
  return normalizeRecord({
    ...item,
    presetId: presetIdFor(item.id),
    source: 'catalog',
    catalogId: item.id,
    installedAt: new Date().toISOString(),
  }, 0)
}

/**
 * Ensures every available expert has a live Agent preset and exposes the
 * catalog plus installed definitions to the API.
 */
export class ExpertRuntime {
  constructor(ctx, store) {
    this.ctx = ctx
    this.store = store
    this.disposers = new Map()
    this.errors = new Map()
    this.initialized = false
    this.initializing = null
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
      throw new HttpError(409, `专家预设 ID 冲突：${presetId}`)
    }
    try {
      const dispose = await services.agentPresets.register({
        id: presetId,
        name: record.title,
        description: record.description,
        order: 100,
        plugins: buildExpertPlugins(base.plugins, record.prompt),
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

  installedCatalogIds() {
    return new Set(this.store.list().map((record) => record.catalogId || record.id))
  }

  async listView() {
    await this.ensureInitialized()
    const services = this.services()
    const available = Boolean(services && findBasePreset(services.configEditor))
    let reasons = available ? [] : (services ? ['找不到可用的基础 Agent 预设'] : ['专家功能需要可用的 Agent 预设服务'])
    const presetDiagnostics = new Map()
    if (services) {
      try {
        for (const row of await services.agentPresets.list()) presetDiagnostics.set(row.id, row.broken || '')
      } catch {
        if (available) reasons = ['无法读取 Agent 预设状态']
      }
    }
    const records = this.store.list()
    const installedById = new Map(records.map((record) => [record.id, record]))
    const experts = []
    for (const item of EXPERT_CATALOG) {
      const record = installedById.get(item.id)
      const base = record || item
      const installed = Boolean(record)
      experts.push({
        id: item.id,
        title: base.title,
        description: base.description,
        category: base.category,
        icon: base.icon,
        tint: base.tint,
        featured: base.featured === true,
        source: 'catalog',
        installed,
        ...(installed ? { presetId: record.presetId } : {}),
        ...(installed ? { broken: this.errors.get(record.id) || presetDiagnostics.get(record.presetId) || '' } : {}),
      })
    }
    for (const record of records) {
      if (CATALOG_BY_ID.has(record.id)) continue
      experts.push({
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
        broken: this.errors.get(record.id) || presetDiagnostics.get(record.presetId) || '',
      })
    }
    return {
      available: available && reasons.length === 0,
      reason: reasons[0] || '',
      installedCount: records.length,
      experts,
    }
  }

  async installCatalog(id) {
    await this.ensureInitialized()
    if (!this.services()) throw new HttpError(400, '专家功能需要可用的 Agent 预设服务')
    const item = catalogLookup(id)
    if (this.store.find(id)) throw new HttpError(409, '这个专家已经添加过了')
    const record = catalogRecord(item)
    if (!record) throw new HttpError(400, '专家定义无效')
    await this.register(record)
    try {
      this.store.add(record)
    } catch (error) {
      await this.unregister(record)
      throw new HttpError(400, `无法保存专家：${messageOf(error)}`)
    }
  }

  async addCustom(input) {
    await this.ensureInitialized()
    if (!this.services()) throw new HttpError(400, '专家功能需要可用的 Agent 预设服务')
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
      id,
      presetId: presetIdFor(id),
      source: 'custom',
      title,
      description,
      prompt,
      category,
      icon: 'user',
      tint: 'brand',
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
