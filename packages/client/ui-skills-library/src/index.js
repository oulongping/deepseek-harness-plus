import { readFile } from 'node:fs/promises'
import { SkillStore, defaultDataDir } from './host/store.js'
import {
  normalizeSourceInput, sourceDuplicateKey, createSourceRecord, clearSourceCache,
  fetchSourceIndex, publicSource, publicDiscoverSkill,
} from './host/discover.js'
import { installFromUpload, installFromLink, installFromSourceEntry } from './host/install.js'
import { createSkillProvider } from './host/provider.js'
import { HttpError } from './host/net.js'
import { localizeError, localizeResult } from './host/errors.js'
import { submitSkill, listSkillSubmissions, installedSkillReports } from './host/submission.js'

export const name = 'skillsLibrary'
export const inject = ['webServer', 'skills']

const API = '/skills-library/api/'
const MAX_BODY_BYTES = 40 * 1024 * 1024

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

export function apply(ctx) {
  const store = new SkillStore(defaultDataDir())
  ctx.provide('skillsLibrary', {
    installedSkills: () => installedSkillReports(store),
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

  function stateView() {
    const sessions = enterpriseSessions()
    return {
      skills: store.skillsView(),
      sources: store.state.sources.map(publicSource),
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

  const handlers = {
    async state() {
      return { ok: true, ...stateView() }
    },

    async upload(body) {
      try {
        const record = installFromUpload(store, body.files)
        return { ok: true, installed: record.name, ...stateView() }
      } catch (err) {
        throw new HttpError(400, err && err.message ? err.message : '上传失败')
      }
    },

    async installLink(body) {
      try {
        const record = await installFromLink(store, body.url)
        return { ok: true, installed: record.name, ...stateView() }
      } catch (err) {
        throw new HttpError(400, err && err.message ? err.message : '安装失败')
      }
    },

    async toggle(body) {
      const record = store.getSkill(stringField(body.name))
      if (!record) throw new HttpError(404, '找不到这个技能')
      store.setSkillEnabled(record.name, body.enabled !== false)
      return { ok: true, ...stateView() }
    },

    async remove(body) {
      if (!store.removeSkill(stringField(body.name))) throw new HttpError(404, '找不到这个技能')
      return { ok: true, ...stateView() }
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

    async submit(body) {
      const receipt = await submitSkill(store, stringField(body.name), {
        sessions: enterpriseSessions(),
        fetchImpl: (input, init) => fetch(input, init),
      })
      return { ok: true, submission: receipt, ...stateView() }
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
        ...stateView(),
      }
    },

    async removeSource(body) {
      const id = stringField(body.id)
      if (!store.removeSource(id)) throw new HttpError(404, '找不到这个发现源')
      clearSourceCache(id)
      return { ok: true, ...stateView() }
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
        return { ok: true, installed: record.name, ...stateView() }
      } catch (err) {
        throw new HttpError(400, err && err.message ? err.message : '安装失败')
      }
    },
  }

  const routes = [
    ['state', 'GET', 'state'],
    ['upload', 'POST', 'upload'],
    ['install-link', 'POST', 'installLink'],
    ['toggle', 'POST', 'toggle'],
    ['remove', 'POST', 'remove'],
    ['skill', 'POST', 'skill'],
    ['submit', 'POST', 'submit'],
    ['submission-status', 'POST', 'submissionStatus'],
    ['sources/add', 'POST', 'addSource'],
    ['sources/remove', 'POST', 'removeSource'],
    ['discover', 'POST', 'discover'],
    ['install-discover', 'POST', 'installDiscover'],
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
