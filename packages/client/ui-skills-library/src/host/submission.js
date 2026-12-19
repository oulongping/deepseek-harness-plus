/**
 * Submission of an installed skill to the enterprise market.
 *
 * The management console accepts plugin package tarballs, so an installed
 * skill is wrapped in a minimal DSH plugin bundle. The bundle carries the
 * original skill files under `skill/` and registers a skill provider that
 * serves them, which lets any client install the approved package through the
 * existing enterprise market flow.
 */
import fs from 'node:fs'
import path from 'node:path'
import { gzipSync } from 'node:zlib'
import { parseSkillMarkdown } from './frontmatter.js'
import { HttpError } from './net.js'

const MAX_SUBMISSION_BYTES = 20 * 1024 * 1024
const SKIPPED_ENTRIES = new Set(['node_modules', '.git', '.DS_Store', '.turbo', 'coverage'])
const SKILL_PACKAGE_SCOPE = '@skills'
const VERSION_RE = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/

/**
 * Package name assigned to a submitted skill in the enterprise catalog.
 * @param {string} name skill name
 * @returns {string} npm package name
 */
export function skillPackageName(name) {
  return `${SKILL_PACKAGE_SCOPE}/${name}`
}

/**
 * Plugin-style install reports for every skill currently installed in the
 * library, so the deployment can count skill installs with plugin installs.
 *
 * @param {{ state: { skills: Array<{ name: string, version?: string }> } }} store skill store
 * @returns {{ name: string, version: string }[]} package names and versions
 */
export function installedSkillReports(store) {
  return store.state.skills.map((skill) => ({
    name: skillPackageName(skill.name),
    version: submissionVersion(skill.version),
  }))
}

/**
 * Version sent to the management console; a missing or non-semver skill
 * version falls back to 1.0.0 so the generated package remains installable.
 * @param {string} value recorded skill version
 * @returns {string} package version
 */
export function submissionVersion(value) {
  const raw = String(value || '').trim()
  return VERSION_RE.test(raw) ? raw : '1.0.0'
}

function tarHeader(name, size) {
  let entryName = name
  let prefix = ''
  if (Buffer.byteLength(entryName) > 100) {
    for (let index = entryName.lastIndexOf('/'); index > 0; index = entryName.lastIndexOf('/', index - 1)) {
      const candidatePrefix = entryName.slice(0, index)
      const candidateName = entryName.slice(index + 1)
      if (Buffer.byteLength(candidatePrefix) <= 155 && Buffer.byteLength(candidateName) <= 100) {
        prefix = candidatePrefix
        entryName = candidateName
        break
      }
    }
  }
  if (Buffer.byteLength(entryName) > 100 || Buffer.byteLength(prefix) > 155) {
    throw new HttpError(400, `文件路径过长：${name}`)
  }
  const header = Buffer.alloc(512)
  header.write(entryName, 0, 100, 'utf8')
  header.write('0000644\0', 100, 8)
  header.write('0000000\0', 108, 8)
  header.write('0000000\0', 116, 8)
  header.write(`${size.toString(8).padStart(11, '0')}\0`, 124, 12)
  header.write('00000000000\0', 136, 12)
  header.write('        ', 148, 8)
  header.write('0', 156, 1)
  header.write('ustar\0', 257, 6)
  header.write('00', 263, 2)
  if (prefix) header.write(prefix, 345, 155, 'utf8')
  let checksum = 0
  for (const byte of header) checksum += byte
  header.write(`${checksum.toString(8).padStart(6, '0')}\0 `, 148, 8)
  return header
}

function padding(size) {
  const remainder = size % 512
  return remainder === 0 ? Buffer.alloc(0) : Buffer.alloc(512 - remainder)
}

/** @param {import('./store.js').SkillStore} store @param {string} name @returns {{path: string, data: Buffer}[]} */
function collectSkillFiles(store, name) {
  const root = store.skillDir(name)
  const files = []
  let total = 0
  const walk = (dir, prefix) => {
    let entries
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      throw new HttpError(404, '找不到这个技能')
    }
    entries.sort((left, right) => left.name.localeCompare(right.name))
    for (const entry of entries) {
      if (SKIPPED_ENTRIES.has(entry.name) || entry.name.endsWith('.tsbuildinfo')) continue
      const absolute = path.join(dir, entry.name)
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name
      if (entry.isDirectory()) {
        walk(absolute, relative)
        continue
      }
      if (!entry.isFile()) continue
      let data
      try {
        data = fs.readFileSync(absolute)
      } catch {
        throw new HttpError(400, `无法读取技能文件：${relative}`)
      }
      total += data.length
      if (total > MAX_SUBMISSION_BYTES) throw new HttpError(413, '技能包超过 20 MB 上限')
      files.push({ path: relative, data })
    }
  }
  walk(root, '')
  if (!files.some((file) => file.path === 'SKILL.md')) throw new HttpError(400, '技能包缺少 SKILL.md')
  return files
}

function frontmatterBody(raw) {
  const text = String(raw || '').replace(/^\uFEFF/u, '').replace(/\r\n?/gu, '\n')
  if (!text.startsWith('---\n')) return text
  const end = text.indexOf('\n---', 4)
  if (end < 0) return text
  let rest = text.slice(end + 4)
  if (rest.startsWith('\n')) rest = rest.slice(1)
  return rest
}

function generatedPlugin(meta, skillName) {
  const providerName = `enterprise-skill-${skillName}`
  return `/**
 * Skill provider generated by the skills-library bundle for one submitted skill.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const SKILL_DIR = path.join(HERE, 'skill')
const SKILL_FILE = path.join(SKILL_DIR, 'SKILL.md')
const META = ${JSON.stringify(meta)}
const PROVIDER = ${JSON.stringify(providerName)}

function bodyOf(raw) {
  const text = String(raw || '').replace(/^\\uFEFF/u, '').replace(/\\r\\n?/gu, '\\n')
  if (!text.startsWith('---\\n')) return text
  const end = text.indexOf('\\n---', 4)
  if (end < 0) return text
  let rest = text.slice(end + 4)
  if (rest.startsWith('\\n')) rest = rest.slice(1)
  return rest
}

function candidate() {
  return {
    name: META.name,
    description: META.description,
    ...(META.whenToUse ? { whenToUse: META.whenToUse } : {}),
    invocation: META.invocation,
    source: 'bundled',
    provider: PROVIDER,
    path: SKILL_FILE,
    resourceBase: { kind: 'directory', path: SKILL_DIR },
    rank: 600,
    locator: { name: META.name },
  }
}

export const name = ${JSON.stringify(`skills-library-skill-${skillName}`)}
export const inject = ['skills']

export function apply(ctx) {
  ctx.effect(() => ctx.skills.registerProvider(() => ({
    name: PROVIDER,
    async list() {
      return [candidate()]
    },
    async get() {
      let raw
      try {
        raw = await fs.promises.readFile(SKILL_FILE, 'utf8')
      } catch {
        return undefined
      }
      return {
        name: META.name,
        description: META.description,
        ...(META.whenToUse ? { whenToUse: META.whenToUse } : {}),
        invocation: META.invocation,
        source: 'bundled',
        provider: PROVIDER,
        path: SKILL_FILE,
        resourceBase: { kind: 'directory', path: SKILL_DIR },
        content: bodyOf(raw),
        ...(META.metadata ? { metadata: META.metadata } : {}),
      }
    },
  })), 'skills-library-skill: skill provider')
}
`
}

/**
 * Pack one installed skill as a DSH plugin bundle tarball.
 * @param {import('./store.js').SkillStore} store skill store
 * @param {object} record installed skill record
 * @returns {{packageName: string, version: string, content: Buffer, filename: string, detail: string}}
 */
export function packSkillBundle(store, record) {
  const files = collectSkillFiles(store, record.name)
  const skillFile = files.find((file) => file.path === 'SKILL.md')
  let parsed
  try {
    parsed = parseSkillMarkdown(skillFile.data.toString('utf8'))
  } catch (error) {
    throw new HttpError(400, error && error.message ? error.message : '无法读取技能文件')
  }
  if (parsed.name !== record.name) throw new HttpError(400, 'SKILL.md 中的技能名称已变化，请重新安装后再提交')
  const version = submissionVersion(record.version)
  const packageName = skillPackageName(record.name)
  const title = record.title || parsed.title || record.name
  const description = record.description || parsed.description || ''
  const meta = {
    name: parsed.name,
    description: parsed.description,
    ...(parsed.whenToUse ? { whenToUse: parsed.whenToUse } : {}),
    invocation: parsed.invocation,
    ...(parsed.metadata && Object.keys(parsed.metadata).length > 0 ? { metadata: parsed.metadata } : {}),
  }
  const manifest = {
    name: packageName,
    version,
    type: 'module',
    description,
    exports: { '.': './index.js' },
    files: ['index.js', 'cordis.patch.yml', 'skill', 'locale'],
    dsh: { bundle: { patch: './cordis.patch.yml' } },
  }
  const bundleFiles = [
    { path: 'package.json', data: Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8') },
    {
      path: 'cordis.patch.yml',
      data: Buffer.from(`- insert:\n    - id: ${JSON.stringify(`skills-library-skill-${record.name}`)}\n      name: ${JSON.stringify(packageName)}\n`, 'utf8'),
    },
    { path: 'index.js', data: Buffer.from(generatedPlugin(meta, record.name), 'utf8') },
    {
      path: 'locale/zh.json',
      data: Buffer.from(`${JSON.stringify({ meta: { title, description } }, null, 2)}\n`, 'utf8'),
    },
    {
      path: 'locale/en.json',
      data: Buffer.from(`${JSON.stringify({ meta: { title, description } }, null, 2)}\n`, 'utf8'),
    },
    ...files.map((file) => ({ path: `skill/${file.path}`, data: file.data })),
  ]
  let total = 0
  for (const file of bundleFiles) {
    total += file.data.length
    if (total > MAX_SUBMISSION_BYTES) throw new HttpError(413, '技能包超过 20 MB 上限')
  }
  const blocks = []
  for (const file of bundleFiles) {
    blocks.push(tarHeader(`package/${file.path}`, file.data.length), file.data, padding(file.data.length))
  }
  blocks.push(Buffer.alloc(1024))
  const content = gzipSync(Buffer.concat(blocks))
  return {
    packageName,
    version,
    content,
    filename: `${packageName.replace(/^@/u, '').replaceAll('/', '-')}-${version}.tgz`,
    detail: frontmatterBody(skillFile.data.toString('utf8')).trim(),
  }
}

function wireMessage(body) {
  if (!body || typeof body !== 'object') return ''
  if (typeof body.message === 'string') return body.message
  if (typeof body.error === 'string') return body.error
  return ''
}

/**
 * Submit one installed skill to the deployment's enterprise market.
 * @param {import('./store.js').SkillStore} store skill store
 * @param {string} name skill name
 * @param {{sessions: any, fetchImpl?: typeof fetch}} options signed-in session source and fetch
 * @returns {Promise<{id: string, name: string, version: string, status: string}>} submission receipt
 */
export async function submitSkill(store, name, options) {
  const record = store.getSkill(name)
  if (!record) throw new HttpError(404, '找不到这个技能')
  const sessions = options.sessions
  if (!sessions) throw new HttpError(503, '当前部署未启用企业认证，无法提交到企业市场')
  const session = typeof sessions.latest === 'function' ? sessions.latest() : undefined
  if (!session) throw new HttpError(401, '请先登录企业账号')
  const bundle = packSkillBundle(store, record)
  const form = new FormData()
  form.set('name', bundle.packageName)
  form.set('version', bundle.version)
  form.set('title', record.title || record.name)
  if (record.description) form.set('description', record.description)
  if (bundle.detail) form.set('detail', bundle.detail)
  form.set('type', 'SKILL')
  form.set('file', new Blob([new Uint8Array(bundle.content)], { type: 'application/gzip' }), bundle.filename)
  const fetchImpl = options.fetchImpl || fetch
  let response
  try {
    response = await fetchImpl(new URL('/api/enterprise/plugin-submissions', sessions.issuer), {
      method: 'POST',
      headers: { authorization: `Bearer ${session.accessToken}`, accept: 'application/json' },
      body: form,
    })
  } catch (error) {
    throw new HttpError(502, `无法连接管理控制台：${error && error.message ? error.message : String(error)}`)
  }
  const body = await response.json().catch(() => undefined)
  if (!response.ok) {
    const message = wireMessage(body) || `提交失败（${response.status}）`
    throw new HttpError(response.status >= 400 && response.status < 500 ? response.status : 502, message)
  }
  if (!body || typeof body.id !== 'string' || typeof body.status !== 'string') {
    throw new HttpError(502, '管理控制台返回了无效结果')
  }
  return {
    id: body.id,
    name: typeof body.name === 'string' ? body.name : bundle.packageName,
    version: typeof body.version === 'string' ? body.version : bundle.version,
    status: body.status,
  }
}

/**
 * Read enterprise-market skill submissions for the signed-in account.
 * @param {import('./store.js').SkillStore} store skill store
 * @param {string} [name] skill name; omit to list every submitted skill package
 * @param {{sessions: any, fetchImpl?: typeof fetch}} options signed-in session source and fetch
 * @returns {Promise<{available: boolean, signedIn: boolean, rows: object[]}>}
 */
export async function listSkillSubmissions(store, name, options) {
  const skillName = typeof name === 'string' ? name.trim() : ''
  if (skillName && !store.getSkill(skillName)) throw new HttpError(404, '找不到这个技能')
  const sessions = options.sessions
  if (!sessions) return { available: false, signedIn: false, rows: [] }
  const session = typeof sessions.latest === 'function' ? sessions.latest() : undefined
  if (!session) return { available: true, signedIn: false, rows: [] }
  const fetchImpl = options.fetchImpl || fetch
  const packageName = skillName ? skillPackageName(skillName) : ''
  const scopePrefix = `${SKILL_PACKAGE_SCOPE}/`
  let response
  try {
    response = await fetchImpl(new URL('/api/enterprise/plugin-submissions', sessions.issuer), {
      headers: { authorization: `Bearer ${session.accessToken}`, accept: 'application/json' },
    })
  } catch (error) {
    throw new HttpError(502, `无法连接管理控制台：${error && error.message ? error.message : String(error)}`)
  }
  const body = await response.json().catch(() => undefined)
  if (!response.ok) {
    throw new HttpError(502, wireMessage(body) || `读取提交状态失败（${response.status}）`)
  }
  if (!Array.isArray(body)) throw new HttpError(502, '管理控制台返回了无效结果')
  const rows = body
    .filter((row) => row && (
      packageName === ''
        ? typeof row.name === 'string' && row.name.startsWith(scopePrefix)
        : row.name === packageName
    ))
    .map((row) => ({
      id: typeof row.id === 'string' ? row.id : '',
      name: typeof row.name === 'string' ? row.name : packageName,
      version: typeof row.version === 'string' ? row.version : '',
      title: typeof row.title === 'string' ? row.title : '',
      status: typeof row.status === 'string' ? row.status : '',
      submittedAt: typeof row.submittedAt === 'string' ? row.submittedAt : null,
      updatedAt: typeof row.updatedAt === 'string' ? row.updatedAt : null,
    }))
  return { available: true, signedIn: true, rows }
}
