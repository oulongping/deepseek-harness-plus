import crypto from 'node:crypto'
import path from 'node:path'
import { existsSync, readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { SkillStore, defaultDataDir } from './store.js'
import {
  normalizeSourceInput, sourceDuplicateKey, createSourceRecord, clearSourceCache,
  fetchSourceIndex, publicSource, publicDiscoverSkill,
} from './discover.js'
import { installFromUpload, installFromLink, installFromSourceEntry, buildSkillEntry } from './install.js'
import { parseSkillMarkdown } from './frontmatter.js'
import { createSkillProvider } from './provider.js'
import { HttpError } from './net.js'
import { localizeError, localizeResult } from './errors.js'
import {
  submitSkill, listSkillSubmissions, installedSkillReports, localCapabilityPackages, enabledMarketSkills,
  submitExpert as submitExpertSubmission, listExpertSubmissions, installedExpertReports,
  submitMcp as submitMcpSubmission, listMcpSubmissions, installedMcpReports, resolveSubmissionVersion,
  submissionVersion, compareSubmissionVersions,
} from './submission.js'
import { ExpertStore, ExpertRuntime } from './experts.js'
import { mcpListState, saveMcpServer, removeMcpServer, toggleMcpServer, probeMcpServer, probeMcpDraft, importMcpServers, previewMcpImport } from './mcp.js'
import { CatalogSourceStore, fetchCatalogIndex, publicExpertDiscoveryEntry } from './catalog-discovery.js'

export const name = 'skillsLibrary'
export const inject = ['webServer', 'skills']

const API = '/skills-library/api/'
const MAX_BODY_BYTES = 40 * 1024 * 1024

function withFrontmatterVersion(raw, version) {
  const text = raw.replace(/^\uFEFF/u, '').replace(/\r\n?/gu, '\n')
  const lines = text.split('\n')
  if (lines[0] !== '---') return raw
  const closing = lines.findIndex((line, index) => index > 0 && line.trim() === '---')
  if (closing < 0) return raw
  let replaced = false
  for (let index = 1; index < closing; index += 1) {
    if (/^version\s*:/.test(lines[index])) {
      lines[index] = `version: ${version}`
      replaced = true
      break
    }
  }
  if (!replaced) lines.splice(closing, 0, `version: ${version}`)
  return lines.join('\n')
}

function resolveProfilePackageFile(ctx, packageName, relative) {
  const profile = typeof ctx.get === 'function' ? ctx.get('profileContext') : ctx.profileContext
  if (!profile || typeof profile !== 'object') return undefined
  const anchors = [profile.installAnchor, profile.dir ? path.join(profile.dir, 'package.json') : undefined]
    .filter((item) => typeof item === 'string' && item !== '')
  for (const anchor of anchors) {
    let searchPaths
    try {
      searchPaths = createRequire(anchor).resolve.paths(packageName) || []
    } catch (error) {
      void error
      continue
    }
    for (const searchPath of searchPaths) {
      const candidate = path.join(searchPath, packageName, relative)
      if (existsSync(candidate)) return candidate
    }
  }
  return undefined
}

function readMarketExpertMeta(ctx, id) {
  const file = resolveProfilePackageFile(ctx, `@experts/${id}`, 'index.js')
  if (!file) return undefined
  let content
  try {
    content = readFileSync(file, 'utf8')
  } catch (error) {
    void error
    return undefined
  }
  const match = /\bconst META = (\{[^\n]*\})\s*(?:\n|$)/u.exec(content)
  if (!match) return undefined
  try {
    const parsed = JSON.parse(match[1])
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : undefined
  } catch (error) {
    void error
    return undefined
  }
}

function configuredSourceNorm(addresses, label) {
  const entries = []
  const seen = new Set()
  for (const raw of Array.isArray(addresses) ? addresses : []) {
    let norm
    try {
      norm = normalizeSourceInput(raw)
    } catch (err) {
      throw new Error(`${label}: ${err && err.message ? err.message : String(err)}`)
    }
    const key = sourceDuplicateKey(norm)
    if (seen.has(key)) continue
    seen.add(key)
    entries.push({ norm, key })
  }
  return entries
}

function configuredSourceId(namespace, key) {
  return 'cfg-' + crypto.createHash('sha1').update(`${namespace}|${key}`).digest('hex').slice(0, 12)
}

function syncSkillSources(store, addresses) {
  const wanted = configuredSourceNorm(addresses, 'skills-library.sources')
  const wantedKeys = new Set(wanted.map((entry) => entry.key))
  for (const source of [...store.state.sources]) {
    if (source.configured !== true) continue
    if (wantedKeys.has(sourceDuplicateKey(source))) continue
    store.removeSource(source.id)
    clearSourceCache(source.id)
  }
  for (const entry of wanted) {
    const existing = store.state.sources.find((source) => sourceDuplicateKey(source) === entry.key)
    if (existing) {
      if (existing.configured === true && existing.display !== entry.norm.display) {
        const previousDisplay = existing.display
        existing.display = entry.norm.display
        if (!existing.title || existing.title === previousDisplay) existing.title = entry.norm.display
        store.persist()
      }
      continue
    }
    const record = createSourceRecord(entry.norm)
    record.id = configuredSourceId('skill', entry.key)
    record.configured = true
    store.addSource(record)
  }
}

function syncCatalogSources(sourceStore, addresses, namespace, label) {
  const wanted = configuredSourceNorm(addresses, label)
  const wantedKeys = new Set(wanted.map((entry) => entry.key))
  for (const source of sourceStore.list()) {
    if (source.configured !== true) continue
    if (wantedKeys.has(sourceDuplicateKey(source))) continue
    sourceStore.remove(source.id)
  }
  for (const entry of wanted) {
    const existing = sourceStore.list().find((source) => sourceDuplicateKey(source) === entry.key)
    if (existing) {
      if (existing.configured === true && existing.display !== entry.norm.display) {
        const previousDisplay = existing.display
        sourceStore.update(existing.id, {
          display: entry.norm.display,
          ...(!existing.title || existing.title === previousDisplay ? { title: entry.norm.display } : {}),
        })
      }
      continue
    }
    const record = createSourceRecord(entry.norm)
    record.id = configuredSourceId(namespace, entry.key)
    record.configured = true
    sourceStore.add(record)
  }
}

function sendJson(res, status, body) {
  const text = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(text),
  })
  res.end(text)
}

async function readJson(req) {
  const chunks = []
  let total = 0
  for await (const chunk of req) {
    total += chunk.length
    if (total > MAX_BODY_BYTES) throw new HttpError(413, '请求内容过大')
    chunks.push(chunk)
  }
  if (!total) return {}
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object')
    return parsed
  } catch {
    throw new HttpError(400, '请求内容不是合法的 JSON 对象')
  }
}

function stringField(value) {
  return typeof value === 'string' ? value : ''
}

/**
 * Register the skills-library routes and preset integration.
 * @param {import('@deepseek-ai/cordis').Context} ctx Host plugin context.
 * @param {{ sources?: string[], expertSources?: string[], mcpSources?: string[] }} [config] Profile-configured discovery source addresses.
 */
export function apply(ctx, config = {}) {
  const dataDir = defaultDataDir()
  const store = new SkillStore(dataDir)
  const expertStore = new ExpertStore(dataDir)
  const expertSourceStore = new CatalogSourceStore(dataDir, 'experts')
  const mcpSourceStore = new CatalogSourceStore(dataDir, 'mcp')
  syncSkillSources(store, config.sources)
  syncCatalogSources(expertSourceStore, config.expertSources, 'expert', 'skills-library.expertSources')
  syncCatalogSources(mcpSourceStore, config.mcpSources, 'mcp', 'skills-library.mcpSources')
  const expertRuntime = new ExpertRuntime(ctx, expertStore, store)
  ctx.effect(() => () => expertRuntime.dispose(), 'skills-library: experts')
  void expertRuntime.ensureInitialized().catch(() => { /* retried by the experts API */ })
  if (typeof ctx.inject === 'function') {
    ctx.inject(['agentPresets', 'configEditor'], () => {
      void expertRuntime.ensureInitialized().catch(() => { /* the experts API reports failures */ })
    })
  }
  ctx.provide('skillsLibrary', {
    installedSkills: () => [
      ...installedSkillReports(store),
      ...installedExpertReports(expertStore),
      ...installedMcpReports(ctx),
    ],
    localCapabilityPackages: () => localCapabilityPackages(store, expertStore, ctx),
  })
  let providerControl = null
  const invalidate = () => {
    try { providerControl?.invalidate() } catch { /* registration may already be gone */ }
    // The Web `/` skill catalog is cached per conversation and only refreshes
    // on manager operations or a new conversation. Announce this catalog
    // change so an already-open conversation picks up the library's skills.
    try { ctx.emit?.('plugin-manager/changed', { reason: 'plugin' }) } catch { /* best effort */ }
  }
  store.onChange = invalidate

  ctx.effect(() => ctx.skills.registerProvider((control) => {
    providerControl = control
    return createSkillProvider(store)
  }), 'skills-library: skill provider')

  async function stateView(marketSkills) {
    const sessions = enterpriseSessions()
    const names = store.state.skills.map((record) => record.name)
    return {
      skills: store.skillsView(),
      sources: store.state.sources.map(publicSource),
      marketSkills: marketSkills === undefined ? await enabledMarketSkills(names, ctx) : marketSkills,
      enterprise: {
        available: sessions !== undefined,
        signedIn: sessions !== undefined && typeof sessions.latest === 'function' && sessions.latest() !== undefined,
      },
    }
  }

  function enterpriseSessions() {
    return typeof ctx.get === 'function' ? ctx.get('enterpriseSessions') : undefined
  }

  function requireSource(body) {
    const id = stringField(body && (body.id || body.sourceId))
    const source = id ? store.findSource(id) : undefined
    if (!source) throw new HttpError(404, '找不到这个发现源')
    return source
  }

  async function refreshSource(source, { refresh = false } = {}) {
    try {
      const data = await fetchSourceIndex(source, { refresh })
      if (data.title && data.title !== source.display) source.title = data.title
      else if (!source.title) source.title = source.display
      if (data.description) source.description = data.description
      source.error = ''
      store.persist()
      return { data, error: '' }
    } catch (err) {
      source.error = err && err.message ? err.message : String(err)
      store.persist()
      return { data: null, error: source.error }
    }
  }

  function syncSkills(source, data) {
    if (!data) return []
    return data.skills.map((entry) => publicDiscoverSkill(entry, store.getSkill(entry.name)))
  }

  function publicCatalogSources(sourceStore) {
    return sourceStore.list().map(publicSource)
  }

  function requireCatalogSource(sourceStore, body) {
    const id = stringField(body && (body.id || body.sourceId))
    const source = id ? sourceStore.find(id) : undefined
    if (!source) throw new HttpError(404, '找不到这个发现源')
    return source
  }

  async function refreshCatalogSource(sourceStore, source, namespace, refresh) {
    try {
      const data = await fetchCatalogIndex(source, namespace, { refresh: Boolean(refresh) })
      const patch = { error: '' }
      if (data.title) patch.title = data.title
      if (data.description) patch.description = data.description
      const updated = sourceStore.update(source.id, patch) || source
      return { source: updated, data, error: '' }
    } catch (err) {
      const message = err && err.message ? err.message : String(err)
      const updated = sourceStore.update(source.id, { error: message }) || source
      return { source: updated, data: null, error: message }
    }
  }

  function catalogDiscoveryEntries(namespace, sourceId, data) {
    if (!data) return []
    if (namespace === 'experts') {
      return data.entries.map((entry) => ({
        ...publicExpertDiscoveryEntry(entry),
        installed: expertRuntime.isDiscoveredInstalled(sourceId, entry.entryId),
      }))
    }
    return data.entries
  }

  async function addCatalogSource(sourceStore, namespace, body) {
    let norm
    try {
      norm = normalizeSourceInput(body.url, body.path, body.ref)
    } catch (err) {
      throw new HttpError(400, err && err.message ? err.message : '地址无效')
    }
    const key = sourceDuplicateKey(norm)
    if (sourceStore.list().some((source) => sourceDuplicateKey(source) === key)) {
      throw new HttpError(409, '已经添加过这个发现源')
    }
    const source = createSourceRecord(norm)
    sourceStore.add(source)
    const result = await refreshCatalogSource(sourceStore, source, namespace, false)
    return {
      ok: true,
      sources: publicCatalogSources(sourceStore),
      sourceId: source.id,
      source: publicSource(result.source),
      entries: catalogDiscoveryEntries(namespace, source.id, result.data),
      skipped: result.data ? result.data.skipped : 0,
      error: result.error || undefined,
    }
  }

  async function discoverCatalogSource(sourceStore, namespace, body) {
    const source = requireCatalogSource(sourceStore, body)
    const result = await refreshCatalogSource(sourceStore, source, namespace, body && body.refresh === true)
    return {
      ok: true,
      sources: publicCatalogSources(sourceStore),
      sourceId: source.id,
      source: publicSource(result.source),
      entries: catalogDiscoveryEntries(namespace, source.id, result.data),
      skipped: result.data ? result.data.skipped : 0,
      error: result.error || undefined,
    }
  }

  function removeCatalogSource(sourceStore, body) {
    const id = stringField(body && body.id)
    const source = sourceStore.find(id)
    if (source && source.configured === true) {
      throw new HttpError(400, '该发现源由配置文件提供，无法移除')
    }
    if (!sourceStore.remove(id)) throw new HttpError(404, '找不到这个发现源')
    return { ok: true, sources: publicCatalogSources(sourceStore) }
  }

  const handlers = {
    async state() {
      return { ok: true, ...(await stateView()) }
    },

    async upload(body) {
      try {
        const record = installFromUpload(store, body.files)
        return { ok: true, installed: record.name, ...(await stateView()) }
      } catch (err) {
        throw new HttpError(400, err && err.message ? err.message : '上传失败')
      }
    },

    async installLink(body) {
      try {
        const record = await installFromLink(store, body.url)
        return { ok: true, installed: record.name, ...(await stateView()) }
      } catch (err) {
        throw new HttpError(400, err && err.message ? err.message : '安装失败')
      }
    },

    async toggle(body) {
      const record = store.getSkill(stringField(body.name))
      if (!record) throw new HttpError(404, '找不到这个技能')
      store.setSkillEnabled(record.name, body.enabled !== false)
      return { ok: true, ...(await stateView()) }
    },

    async remove(body) {
      const name = stringField(body.name)
      if (!store.getSkill(name)) throw new HttpError(404, '找不到这个技能')
      const marketSkills = await enabledMarketSkills(store.state.skills.map((record) => record.name), ctx)
      const marketSkill = marketSkills.find((item) => item.name === name)
      if (!store.removeSkill(name)) throw new HttpError(404, '找不到这个技能')
      const remaining = marketSkills.filter((item) => item.name !== name)
      return {
        ok: true,
        ...(marketSkill === undefined ? {} : { marketSkill }),
        ...(await stateView(remaining)),
      }
    },

    async skill(body) {
      const record = store.getSkill(stringField(body.name))
      if (!record) throw new HttpError(404, '找不到这个技能')
      try {
        const content = await readFile(store.skillFile(record.name), 'utf8')
        return { ok: true, name: record.name, content }
      } catch {
        throw new HttpError(404, '无法读取这个技能的 SKILL.md')
      }
    },

    async skillUpdate(body) {
      const name = stringField(body && body.name)
      const record = store.getSkill(name)
      if (!record) throw new HttpError(404, '找不到这个技能')
      const content = stringField(body && body.content)
      if (!content.trim()) throw new HttpError(400, '技能文件必须是文本')
      let parsed
      try {
        parsed = parseSkillMarkdown(content)
      } catch (err) {
        throw new HttpError(400, err && err.message ? err.message : '技能文件无效')
      }
      if (parsed.name !== name) throw new HttpError(400, 'SKILL.md 中的技能名称不能修改')
      const listed = await listSkillSubmissions(store, name, {
        sessions: enterpriseSessions(),
        fetchImpl: (input, init) => fetch(input, init),
      })
      const version = resolveSubmissionVersion({
        requested: stringField(body && body.version),
        current: parsed.version || record.version,
        rows: listed.rows,
        auto: true,
      })
      const nextContent = withFrontmatterVersion(content, version)
      const entry = buildSkillEntry(parseSkillMarkdown(nextContent), { fallback: record })
      entry.version = version
      const updated = store.updateSkill(name, entry, nextContent)
      invalidate()
      return { ok: true, updated: updated && updated.name, ...(await stateView()) }
    },

    async submit(body) {
      const receipt = await submitSkill(store, stringField(body.name), {
        sessions: enterpriseSessions(),
        fetchImpl: (input, init) => fetch(input, init),
      })
      return { ok: true, submission: receipt, ...(await stateView()) }
    },

    async submissionStatus(body) {
      const result = await listSkillSubmissions(store, stringField(body.name), {
        sessions: enterpriseSessions(),
        fetchImpl: (input, init) => fetch(input, init),
      })
      return { ok: true, ...result }
    },

    async addSource(body) {
      let norm
      try {
        norm = normalizeSourceInput(body.url, body.path, body.ref)
      } catch (err) {
        throw new HttpError(400, err && err.message ? err.message : '地址无效')
      }
      const key = sourceDuplicateKey(norm)
      if (store.state.sources.some((source) => sourceDuplicateKey(source) === key)) {
        throw new HttpError(409, '已经添加过这个发现源')
      }
      const source = createSourceRecord(norm)
      store.addSource(source)
      const result = await refreshSource(source)
      return {
        ok: true,
        sourceId: source.id,
        source: publicSource(source),
        indexSkills: syncSkills(source, result.data),
        error: result.error || undefined,
        ...(await stateView()),
      }
    },

    async removeSource(body) {
      const id = stringField(body.id)
      const source = store.state.sources.find((item) => item.id === id)
      if (source && source.configured === true) {
        throw new HttpError(400, '该发现源由配置文件提供，无法移除')
      }
      if (!store.removeSource(id)) throw new HttpError(404, '找不到这个发现源')
      clearSourceCache(id)
      return { ok: true, ...(await stateView()) }
    },

    async discover(body) {
      const source = requireSource(body)
      const result = await refreshSource(source, { refresh: body.refresh === true })
      return {
        ok: true,
        sourceId: source.id,
        source: publicSource(source),
        indexSkills: syncSkills(source, result.data),
        error: result.error || undefined,
      }
    },

    async installDiscover(body) {
      const source = requireSource(body)
      const result = await refreshSource(source, { refresh: false })
      if (!result.data) throw new HttpError(502, result.error || '无法读取索引')
      const name = stringField(body.name)
      const entry = result.data.skills.find((item) => item.name === name)
      if (!entry) throw new HttpError(404, '索引中没有找到这个技能')
      try {
        const record = await installFromSourceEntry(store, source, entry)
        return { ok: true, installed: record.name, ...(await stateView()) }
      } catch (err) {
        throw new HttpError(400, err && err.message ? err.message : '安装失败')
      }
    },

    async expertsList() {
      return { ok: true, ...(await expertRuntime.listView()) }
    },

    async addExpert(body) {
      await expertRuntime.addCustom(body)
      invalidate()
      return { ok: true, ...(await expertRuntime.listView()) }
    },

    async updateExpert(body) {
      await expertRuntime.updateCustom(body)
      invalidate()
      return { ok: true, ...(await expertRuntime.listView()) }
    },

    async adoptExpert(body) {
      const id = stringField(body && body.id)
      const listed = await listExpertSubmissions(id, {
        sessions: enterpriseSessions(),
        fetchImpl: (input, init) => fetch(input, init),
      })
      if (!listed.signedIn || listed.rows.length === 0) {
        throw new HttpError(403, '只能修改自己上传到企业市场的内容')
      }
      const existing = expertStore.find(id)
      if (existing) return { ok: true, expert: existing }
      const meta = readMarketExpertMeta(ctx, id)
      if (!meta) throw new HttpError(404, '无法读取已安装的企业市场专家定义，请重新安装后再编辑')
      let version = '1.0.0'
      for (const row of listed.rows) {
        const candidate = submissionVersion(row.version)
        if (compareSubmissionVersions(candidate, version) > 0) version = candidate
      }
      const record = await expertRuntime.adoptMarket({ id, meta, version })
      invalidate()
      return { ok: true, expert: record }
    },

    async submitExpert(body) {
      const id = stringField(body && body.id)
      const record = expertStore.find(id)
      if (!record) throw new HttpError(404, '找不到这个专家')
      const { record: effective, team } = expertRuntime.mergedRecord(record)
      const mcpConfigs = await expertRuntime.connectorConfigs(effective)
      const receipt = await submitExpertSubmission(expertStore, id, {
        sessions: enterpriseSessions(),
        fetchImpl: (input, init) => fetch(input, init),
        skillStore: store,
        record: effective,
        teamRecords: team,
        mcpConfigs,
        ...(typeof body?.version === 'string' && body.version.trim() !== '' ? { version: body.version } : {}),
      })
      return { ok: true, submission: receipt }
    },

    async expertSubmissionStatus(body) {
      const result = await listExpertSubmissions(stringField(body && body.id), {
        sessions: enterpriseSessions(),
        fetchImpl: (input, init) => fetch(input, init),
      })
      return { ok: true, ...result }
    },

    async submitMcp(body) {
      const receipt = await submitMcpSubmission(ctx, stringField(body && body.name), {
        sessions: enterpriseSessions(),
        fetchImpl: (input, init) => fetch(input, init),
        ...(typeof body?.version === 'string' && body.version.trim() !== '' ? { version: body.version } : {}),
      })
      return { ok: true, submission: receipt }
    },

    async mcpSubmissionStatus(body) {
      const result = await listMcpSubmissions(stringField(body && body.name), {
        sessions: enterpriseSessions(),
        fetchImpl: (input, init) => fetch(input, init),
      })
      return { ok: true, ...result }
    },

    async removeExpert(body) {
      await expertRuntime.remove(stringField(body.id))
      invalidate()
      return { ok: true, ...(await expertRuntime.listView()) }
    },

    async mcpList() {
      return { ok: true, ...(await mcpListState(ctx)) }
    },

    async mcpSave(body) {
      return { ok: true, ...(await saveMcpServer(ctx, body)) }
    },

    async mcpRemove(body) {
      return { ok: true, ...(await removeMcpServer(ctx, body)) }
    },

    async mcpToggle(body) {
      return { ok: true, ...(await toggleMcpServer(ctx, body)) }
    },

    async mcpProbe(body) {
      return { ok: true, ...(await probeMcpServer(ctx, body)) }
    },

    async mcpTest(body) {
      return { ok: true, ...(await probeMcpDraft(ctx, body)) }
    },

    async mcpImport(body) {
      return body && body.preview === true
        ? previewMcpImport(ctx, body)
        : importMcpServers(ctx, body)
    },

    async expertSources() {
      return { ok: true, sources: publicCatalogSources(expertSourceStore) }
    },

    async addExpertSource(body) {
      return addCatalogSource(expertSourceStore, 'experts', body)
    },

    async removeExpertSource(body) {
      return removeCatalogSource(expertSourceStore, body)
    },

    async discoverExperts(body) {
      return discoverCatalogSource(expertSourceStore, 'experts', body)
    },

    async installDiscoverExpert(body) {
      const source = requireCatalogSource(expertSourceStore, body)
      const result = await refreshCatalogSource(expertSourceStore, source, 'experts', false)
      if (!result.data) throw new HttpError(502, result.error || '无法读取索引')
      const entryId = stringField(body && body.entryId)
      const entry = result.data.entries.find((item) => item.entryId === entryId)
      if (!entry) throw new HttpError(404, '专家索引中没有找到这个专家')
      try {
        await expertRuntime.installDiscovered(result.source, entry)
      } catch (err) {
        if (err instanceof HttpError) throw err
        throw new HttpError(400, err && err.message ? err.message : '安装失败')
      }
      invalidate()
      return { ok: true, ...(await expertRuntime.listView()) }
    },

    async mcpSources() {
      return { ok: true, sources: publicCatalogSources(mcpSourceStore) }
    },

    async addMcpSource(body) {
      return addCatalogSource(mcpSourceStore, 'mcp', body)
    },

    async removeMcpSource(body) {
      return removeCatalogSource(mcpSourceStore, body)
    },

    async discoverMcp(body) {
      return discoverCatalogSource(mcpSourceStore, 'mcp', body)
    },
  }

  const routes = [
    ['state', 'GET', 'state'],
    ['upload', 'POST', 'upload'],
    ['install-link', 'POST', 'installLink'],
    ['toggle', 'POST', 'toggle'],
    ['remove', 'POST', 'remove'],
    ['skill', 'POST', 'skill'],
    ['skill/update', 'POST', 'skillUpdate'],
    ['submit', 'POST', 'submit'],
    ['submission-status', 'POST', 'submissionStatus'],
    ['sources/add', 'POST', 'addSource'],
    ['sources/remove', 'POST', 'removeSource'],
    ['discover', 'POST', 'discover'],
    ['install-discover', 'POST', 'installDiscover'],
    ['experts/list', 'GET', 'expertsList'],
    ['experts/add', 'POST', 'addExpert'],
    ['experts/update', 'POST', 'updateExpert'],
    ['experts/adopt', 'POST', 'adoptExpert'],
    ['experts/submit', 'POST', 'submitExpert'],
    ['experts/submission-status', 'POST', 'expertSubmissionStatus'],
    ['experts/remove', 'POST', 'removeExpert'],
    ['mcp/list', 'GET', 'mcpList'],
    ['mcp/save', 'POST', 'mcpSave'],
    ['mcp/remove', 'POST', 'mcpRemove'],
    ['mcp/toggle', 'POST', 'mcpToggle'],
    ['mcp/probe', 'POST', 'mcpProbe'],
    ['mcp/test', 'POST', 'mcpTest'],
    ['mcp/import', 'POST', 'mcpImport'],
    ['mcp/submit', 'POST', 'submitMcp'],
    ['mcp/submission-status', 'POST', 'mcpSubmissionStatus'],
    ['experts/sources', 'GET', 'expertSources'],
    ['experts/sources/add', 'POST', 'addExpertSource'],
    ['experts/sources/remove', 'POST', 'removeExpertSource'],
    ['experts/discover', 'POST', 'discoverExperts'],
    ['experts/discover/install', 'POST', 'installDiscoverExpert'],
    ['mcp/sources', 'GET', 'mcpSources'],
    ['mcp/sources/add', 'POST', 'addMcpSource'],
    ['mcp/sources/remove', 'POST', 'removeMcpSource'],
    ['mcp/discover', 'POST', 'discoverMcp'],
  ]

  for (const [route, method, handlerKey] of routes) {
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact',
      path: API + route,
      handler: async (req, res) => {
        const lang = req.headers && req.headers['x-skills-library-lang'] === 'en' ? 'en' : 'zh'
        try {
          const actual = (req.method || 'GET').toUpperCase()
          if (actual !== method) {
            res.setHeader('allow', method)
            sendJson(res, 405, { ok: false, error: localizeError(`只支持 ${method} 请求`, lang) })
            return
          }
          const body = method === 'POST' ? await readJson(req) : {}
          const result = await handlers[handlerKey](body)
          sendJson(res, 200, localizeResult(result, lang))
        } catch (err) {
          const status = err instanceof HttpError ? err.status : 500
          const message = err && err.message ? err.message : '请求失败'
          if (status >= 500) {
            try { ctx.logger?.warn?.(`skills-library route ${route} failed: ${message}`) } catch { /* ignore */ }
          }
          sendJson(res, status, { ok: false, error: localizeError(message, lang) })
        }
      },
    }), `skills-library: route ${route}`)
  }
}
