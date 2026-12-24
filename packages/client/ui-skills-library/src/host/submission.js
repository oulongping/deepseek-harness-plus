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
import { composeExpertPrompt } from './experts.js'
import { connectorServerConfigs, mcpListState } from './mcp.js'
import { HttpError } from './net.js'

const MAX_SUBMISSION_BYTES = 20 * 1024 * 1024
const SKIPPED_ENTRIES = new Set(['node_modules', '.git', '.DS_Store', '.turbo', 'coverage'])
const SKILL_PACKAGE_SCOPE = '@skills'
const EXPERT_PACKAGE_SCOPE = '@experts'
const MCP_PACKAGE_SCOPE = '@mcp'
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
 * Package name assigned to a submitted expert in the enterprise catalog.
 * @param id expert id
 * @returns npm package name
 */
export function expertPackageName(id) {
  return `${EXPERT_PACKAGE_SCOPE}/${id}`
}

/**
 * Package name assigned to a submitted MCP server in the enterprise catalog.
 * @param name MCP server name
 * @returns npm package name
 */
export function mcpPackageName(name) {
  return `${MCP_PACKAGE_SCOPE}/${name}`
}

/**
 * Plugin-style install reports for every installed expert.
 * @param {import('./experts.js').ExpertStore} expertStore expert store
 * @returns {{name: string, version: string}[]} package names and versions
 */
export function installedExpertReports(expertStore) {
  return expertStore.list().map((record) => ({
    name: expertPackageName(record.id),
    version: submissionVersion(record.version),
  }))
}

/**
 * Plugin-style install reports for the profile's configured MCP servers, so the
 * deployment counts installed MCP packages with plugin installs.
 * @param {{ get?(name: string): unknown }} ctx host context exposing the MCP manager
 * @returns {{ name: string, version: string }[]} package names and versions
 */
export function installedMcpReports(ctx) {
  const manager = typeof ctx.get === 'function' ? ctx.get('mcpManager') : undefined
  if (!manager || typeof manager.list !== 'function') return []
  try {
    const views = manager.list()
    if (!Array.isArray(views)) return []
    return views
      .filter((view) => view && view.configured !== false && typeof view.name === 'string' && view.name.trim() !== '')
      .map((view) => ({ name: mcpPackageName(view.name), version: '1.0.0' }))
  } catch {
    return []
  }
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
 * Enabled enterprise market skill bundles that currently provide the named skills.
 * @param {string[]} names local skill names to check
 * @param {{ get?(name: string): unknown }} ctx host context exposing optional pluginManager
 * @returns {Promise<Array<{ packageName: string, name: string }>>} enabled same-name market skill packages
 */
export async function enabledMarketSkills(names, ctx) {
  const manager = typeof ctx.get === 'function' ? ctx.get('pluginManager') : undefined
  if (!manager || typeof manager.listBundles !== 'function' || names.length === 0) return []
  try {
    const bundles = await manager.listBundles({ names: names.map((name) => skillPackageName(name)) })
    const matched = []
    for (const bundle of bundles) {
      if (!bundle || bundle.enabled !== true || bundle.error !== undefined) continue
      if (typeof bundle.name !== 'string' || !bundle.name.startsWith('@skills/')) continue
      matched.push({ packageName: bundle.name, name: bundle.name.slice('@skills/'.length) })
    }
    return matched
  } catch {
    return []
  }
}

/**
 * Local library entries and profile MCP rows keyed by the enterprise market
 * package name they share, so the market can warn about same-name conflicts.
 * @param {{ state: { skills: Array<{ name: string, title?: string, enabled?: boolean }> } }} store skill store
 * @param {{ list(): Array<{ id: string, title?: string }> }} expertStore local expert store
 * @param {{ get?(name: string): unknown }} ctx host context exposing optional Connectors
 * @returns {Promise<Record<string, { kind: 'skill' | 'expert' | 'mcp', name: string, title: string, enabled?: boolean }>>} local capabilities by package name
 */
export async function localCapabilityPackages(store, expertStore, ctx) {
  const packages = {}
  for (const record of store.state.skills) {
    packages[skillPackageName(record.name)] = {
      kind: 'skill',
      name: record.name,
      title: record.title || record.name,
      enabled: record.enabled !== false,
    }
  }
  for (const record of expertStore.list()) {
    packages[expertPackageName(record.id)] = {
      kind: 'expert',
      name: record.id,
      title: record.title || record.id,
    }
  }
  const mcp = await mcpListState(ctx)
  if (mcp.available) {
    for (const server of mcp.servers) {
      if (server.inherited) continue
      packages[mcpPackageName(server.name)] = {
        kind: 'mcp',
        name: server.name,
        title: server.name,
      }
    }
  }
  return packages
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

function parseSemver(value) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(String(value || '').trim())
  if (!match) return null
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]), prerelease: match[4] || '' }
}

/**
 * Compare two semver versions by precedence, ignoring build metadata.
 * @param {string} left first version
 * @param {string} right second version
 * @returns {number} negative, zero, or positive ordering
 */
export function compareSubmissionVersions(left, right) {
  const a = parseSemver(left)
  const b = parseSemver(right)
  if (!a || !b) return String(left).localeCompare(String(right))
  if (a.major !== b.major) return a.major - b.major
  if (a.minor !== b.minor) return a.minor - b.minor
  if (a.patch !== b.patch) return a.patch - b.patch
  if (a.prerelease === b.prerelease) return 0
  if (!a.prerelease) return 1
  if (!b.prerelease) return -1
  const leftFields = a.prerelease.split('.')
  const rightFields = b.prerelease.split('.')
  for (let index = 0; index < Math.max(leftFields.length, rightFields.length); index += 1) {
    const l = leftFields[index]
    const r = rightFields[index]
    if (l === undefined) return -1
    if (r === undefined) return 1
    if (l === r) continue
    const lNumeric = /^\d+$/.test(l)
    const rNumeric = /^\d+$/.test(r)
    if (lNumeric && rNumeric) return Number(l) - Number(r)
    if (lNumeric !== rNumeric) return lNumeric ? -1 : 1
    return l < r ? -1 : 1
  }
  return 0
}

function nextPatchVersion(version) {
  const parsed = parseSemver(version)
  if (!parsed) return '1.0.0'
  return `${parsed.major}.${parsed.minor}.${parsed.patch + 1}`
}

function publishedSubmissionVersion(rows) {
  let best = ''
  for (const row of rows || []) {
    if (!row || String(row.status || '').toUpperCase() !== 'APPROVED') continue
    const version = String(row.version || '').trim()
    if (!VERSION_RE.test(version)) continue
    if (!best || compareSubmissionVersions(version, best) > 0) best = version
  }
  return best
}

function lockedSubmissionFor(rows, version) {
  return (rows || []).find((row) => row
    && String(row.version || '').trim() === version
    && ['REVIEW', 'APPROVED'].includes(String(row.status || '').toUpperCase()))
}

/**
 * Resolve the package version for one market submission, validating it against the
 * account's existing submissions for that package. An omitted version advances to the
 * next patch when `auto` is true and otherwise falls back to the current version.
 * @param {{requested?: string, current?: string, rows?: object[], auto?: boolean}} input version inputs
 * @returns {string} accepted package version
 */
export function resolveSubmissionVersion({ requested, current = '', rows = [], auto = false }) {
  const wanted = String(requested ?? '').trim()
  if (wanted === '') {
    if (!auto) return resolveSubmissionVersion({ requested: current || '1.0.0', rows, auto: false })
    if (!rows || rows.length === 0) {
      const currentVersion = String(current || '').trim()
      return VERSION_RE.test(currentVersion) ? currentVersion : '1.0.0'
    }
    let best = ''
    for (const candidate of [current, ...rows.map((row) => row && row.version)]) {
      const version = String(candidate || '').trim()
      if (!VERSION_RE.test(version)) continue
      if (!best || compareSubmissionVersions(version, best) > 0) best = version
    }
    return best ? nextPatchVersion(best) : '1.0.0'
  }
  if (!VERSION_RE.test(wanted)) throw new HttpError(400, `版本号格式无效：${wanted}`)
  const published = publishedSubmissionVersion(rows)
  if (published && compareSubmissionVersions(wanted, published) < 0) {
    throw new HttpError(400, `版本号不能低于已发布版本 ${published}`)
  }
  const locked = lockedSubmissionFor(rows, wanted)
  if (locked) {
    throw new HttpError(
      409,
      String(locked.status || '').toUpperCase() === 'APPROVED'
        ? `版本 ${wanted} 已发布，请提升版本号`
        : `版本 ${wanted} 正在审核中，请提升版本号`,
    )
  }
  return wanted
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

function tarGzip(files) {
  let total = 0
  for (const file of files) {
    total += file.data.length
    if (total > MAX_SUBMISSION_BYTES) throw new HttpError(413, '提交包超过 20 MB 上限')
  }
  const blocks = []
  for (const file of files) {
    blocks.push(tarHeader(`package/${file.path}`, file.data.length), file.data, padding(file.data.length))
  }
  blocks.push(Buffer.alloc(1024))
  return gzipSync(Buffer.concat(blocks))
}

function jsonFile(path, value) {
  return { path, data: Buffer.from(`${JSON.stringify(value, null, 2)}\n`, 'utf8') }
}

function scrubServerConfig(name, raw) {
  const config = JSON.parse(JSON.stringify(raw || {}))
  delete config.serverName
  delete config.enabled
  delete config.oauth
  const template = /^\$\{credential:[A-Za-z_][A-Za-z0-9_]*\}$/
  const bearer = /^(Bearer\s+)(?!\$\{credential:)(.+)$/
  if (config.headers && typeof config.headers === 'object') {
    for (const key of Object.keys(config.headers)) {
      const value = config.headers[key]
      if (typeof value !== 'string' || template.test(value)) continue
      const match = bearer.exec(value)
      if (match) config.headers[key] = `${match[1]}\${credential:MCP_${name.toUpperCase()}_TOKEN}`
      else if (/AUTHORIZATION|TOKEN|KEY|SECRET/i.test(key)) config.headers[key] = `\${credential:MCP_${name.toUpperCase()}_TOKEN}`
    }
  }
  if (config.env && typeof config.env === 'object') {
    for (const key of Object.keys(config.env)) {
      const value = config.env[key]
      if (typeof value !== 'string' || template.test(value) || value === '') continue
      if (/TOKEN|KEY|SECRET|PASSWORD|AUTH/i.test(key)) config.env[key] = `\${credential:${key}}`
    }
  }
  return config
}

/** Build `@experts/<id>` bundle files and metadata from an installed expert record. */
export function packExpertBundle(expertStore, skillStore, id, options = {}) {
  const record = options.record || expertStore.find(id)
  if (!record) throw new HttpError(404, '找不到这个专家')
  const teamRecords = Array.isArray(options.teamRecords) ? options.teamRecords : []
  const prompt = composeExpertPrompt(record, teamRecords)
  const version = submissionVersion(record.version)
  const packageName = expertPackageName(record.id)
  const skills = Array.isArray(record.skills) ? record.skills : []
  const skillFiles = []
  for (const name of skills) {
    if (!skillStore || !skillStore.getSkill(name)) continue
    for (const file of collectSkillFiles(skillStore, name)) {
      skillFiles.push({ path: `skills/${name}/${file.path}`, data: file.data })
    }
  }
  const mcpConfigs = {}
  const rawMcp = options.mcpConfigs && typeof options.mcpConfigs === 'object' ? options.mcpConfigs : {}
  for (const name of Array.isArray(record.mcpServers) ? record.mcpServers : []) {
    if (rawMcp[name]) mcpConfigs[name] = scrubServerConfig(name, rawMcp[name])
  }
  const meta = {
    presetId: record.presetId || `skills-expert-${record.id}`,
    title: record.title,
    description: record.description,
    prompt,
    tools: record.tools || {},
    skillMode: record.skillMode === 'only' ? 'only' : 'recommended',
    hasSkills: skillFiles.length > 0,
    mcpConfigs,
  }
  const pluginName = `skills-library-expert-${record.id}`
  const manifest = {
    name: packageName,
    version,
    type: 'module',
    description: record.description || record.title,
    exports: { '.': './index.js' },
    files: ['index.js', 'cordis.patch.yml', 'locale', 'skills'],
    dsh: { bundle: { patch: './cordis.patch.yml' } },
  }
  const files = [
    jsonFile('package.json', manifest),
    {
      path: 'cordis.patch.yml',
      data: Buffer.from(`- insert:\n    - id: ${JSON.stringify(pluginName)}\n      name: ${JSON.stringify(packageName)}\n`, 'utf8'),
    },
    { path: 'index.js', data: Buffer.from(generatedExpertPlugin(pluginName, meta), 'utf8') },
    jsonFile('locale/zh.json', { meta: { title: record.title, description: record.description || '' } }),
    jsonFile('locale/en.json', { meta: { title: record.title, description: record.description || '' } }),
    ...skillFiles,
  ]
  return {
    packageName,
    version,
    content: tarGzip(files),
    filename: `${packageName.replace(/^@/u, '').replaceAll('/', '-')}-${version}.tgz`,
    detail: prompt.trim(),
    type: 'EXPERT_APP',
  }
}

function generatedExpertPlugin(pluginName, meta) {
  return `/**
 * Expert preset plugin generated by the skills-library bundle for one submitted expert.
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const SKILLS_DIR = path.join(HERE, 'skills')
const META = ${JSON.stringify(meta)}

function findBase(editor) {
  let rows
  try { rows = editor.configuration() } catch { return null }
  if (!Array.isArray(rows)) return null
  const candidates = rows
    .map((row) => row && row.entry && row.entry.options && row.entry.options.config)
    .filter((config) => config && Array.isArray(config.plugins))
  return candidates.find((config) => config.id === 'standard')
    || candidates.find((config) => config.id === 'chat')
    || candidates[0]
    || null
}

function applyTools(plugins, tools) {
  if (!tools || typeof tools !== 'object') return
  const disable = (row) => {
    if (tools.terminal === false && (row.name === '@deepseek-ai/dsh-tool-bash' || row.name === '@deepseek-ai/dsh-tool-pwsh'
      || row.name === '@deepseek-ai/dsh-tool-bash-persistent' || row.name === '@deepseek-ai/dsh-tool-pwsh-persistent')) row.disabled = true
    if (tools.web === false && row.name === '@deepseek-ai/dsh-tool-web') row.disabled = true
    if (tools.schedule === false && row.name === '@deepseek-ai/dsh-tool-schedule') row.disabled = true
    if (tools.subagent === false && (row.id === 'delegation' || row.name === '@deepseek-ai/dsh-tool-subagent'
      || row.name === '@deepseek-ai/dsh-tool-subagent-control' || row.name === '@deepseek-ai/dsh-tool-workflow'
      || row.name === '@deepseek-ai/dsh-workflow-ptc')) row.disabled = true
    if (tools.write === false && row.name === '@deepseek-ai/dsh-tool-fs') row.config = { ...(row.config || {}), write: false, edit: false }
  }
  for (const row of plugins) if (row && typeof row === 'object') disable(row)
}

function buildPlugins(base) {
  const plugins = JSON.parse(JSON.stringify(base))
  const prefix = META.prompt + '\\n\\n你由 {{model}} 驱动，在 DeepSeek Harness 中工作。请善用可用工具，直接、清晰地完成任务。'
  const persona = plugins.find((row) => row && row.name === '@deepseek-ai/dsh-persona')
  if (persona) persona.config = { prefix }
  else plugins.unshift({ id: 'persona', name: '@deepseek-ai/dsh-persona', config: { prefix } })
  applyTools(plugins, META.tools)
  const names = Object.keys(META.mcpConfigs || {})
  for (const name of names) {
    plugins.push({
      id: 'expert-mcp-' + name,
      name: '@deepseek-ai/dsh-mcp-client',
      inject: ['credentials'],
      config: { ...META.mcpConfigs[name], serverName: name, expandTemplates: true },
    })
  }
  if (META.hasSkills) {
    const fsRow = plugins.find((row) => row && row.name === '@deepseek-ai/dsh-skill-filesystem')
    if (fsRow) {
      const config = { ...(fsRow.config || {}) }
      if (META.skillMode === 'only') {
        config.includeDefaultRoots = false
        config.customSkillDirs = [SKILLS_DIR]
      } else {
        const dirs = Array.isArray(config.customSkillDirs) ? config.customSkillDirs.slice() : []
        if (!dirs.includes(SKILLS_DIR)) dirs.push(SKILLS_DIR)
        config.customSkillDirs = dirs
      }
      fsRow.config = config
    }
  }
  return plugins
}

export const name = ${JSON.stringify(pluginName)}
export const inject = ['agentPresets', 'configEditor']

export function apply(ctx) {
  let cancelled = false
  let dispose
  ctx.effect(() => {
    const services = {
      agentPresets: typeof ctx.get === 'function' ? ctx.get('agentPresets') : undefined,
      configEditor: typeof ctx.get === 'function' ? ctx.get('configEditor') : undefined,
    }
    const start = async () => {
      if (!services.agentPresets || !services.configEditor) return
      const base = findBase(services.configEditor)
      if (!base) return
      const existing = await services.agentPresets.list()
      if (existing.some((item) => item.id === META.presetId)) return
      const registered = await services.agentPresets.register({
        id: META.presetId,
        name: META.title,
        description: META.description,
        order: 100,
        plugins: buildPlugins(base.plugins),
      })
      if (cancelled) await registered()
      else dispose = registered
    }
    void start().catch((error) => { try { ctx.logger?.warn?.(error) } catch { /* ignore */ } })
    return () => {
      cancelled = true
      const current = dispose
      dispose = undefined
      if (current) void Promise.resolve(current()).catch(() => {})
    }
  }, 'skills-library-expert: preset')
}
`
}

/**
 * Build `@mcp/<name>` configuration-only bundle files from one connector row.
 * @param {string} name MCP server name
 * @param {object} raw connector configuration
 * @param {string} [version] package version sent to the market
 * @returns {{packageName: string, version: string, content: Buffer, filename: string, detail: string, type: string, title: string, description: string}} MCP bundle
 */
export function packMcpBundle(name, raw, version = '1.0.0') {
  const serverConfig = scrubServerConfig(name, raw)
  const packageName = mcpPackageName(name)
  const title = `MCP: ${name}`
  const description = serverConfig.transport === 'stdio'
    ? `${serverConfig.command || ''} ${(Array.isArray(serverConfig.args) ? serverConfig.args : []).join(' ')}`.trim()
    : String(serverConfig.url || '')
  const manifest = {
    name: packageName,
    version,
    type: 'module',
    description,
    files: ['cordis.patch.yml', 'locale'],
    dsh: { bundle: { patch: './cordis.patch.yml' } },
  }
  const row = {
    serverName: name,
    ...serverConfig,
  }
  const patch = `- insert:\n    - id: ${JSON.stringify(`mcp-server-${name}`)}\n      name: '@deepseek-ai/dsh-mcp-manager/server'\n      config: ${JSON.stringify(row)}\n`
  const files = [
    jsonFile('package.json', manifest),
    { path: 'cordis.patch.yml', data: Buffer.from(patch, 'utf8') },
    jsonFile('locale/zh.json', { meta: { title, description } }),
    jsonFile('locale/en.json', { meta: { title, description } }),
  ]
  return {
    packageName,
    version,
    content: tarGzip(files),
    filename: `${packageName.replace(/^@/u, '').replaceAll('/', '-')}-${version}.tgz`,
    detail: description,
    type: 'MCP',
    title,
    description,
  }
}

async function uploadSubmission(bundle, title, description, options, fetchImpl) {
  const sessions = options.sessions
  if (!sessions) throw new HttpError(503, '当前部署未启用企业认证，无法提交到企业市场')
  const session = typeof sessions.latest === 'function' ? sessions.latest() : undefined
  if (!session) throw new HttpError(401, '请先登录企业账号')
  const form = new FormData()
  form.set('name', bundle.packageName)
  form.set('version', bundle.version)
  form.set('title', title)
  if (description) form.set('description', description)
  if (bundle.detail) form.set('detail', bundle.detail)
  form.set('type', bundle.type)
  form.set('file', new Blob([new Uint8Array(bundle.content)], { type: 'application/gzip' }), bundle.filename)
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
 * Submit one installed expert to the enterprise market as an `@experts/<id>` bundle.
 * @param {import('./experts.js').ExpertStore} expertStore expert store
 * @param {string} id expert id
 * @param {{sessions: any, fetchImpl?: typeof fetch, skillStore: any, mcpConfigs?: Record<string, object>, record?: object, teamRecords?: object[]}} options
 * @returns submission receipt
 */
export async function submitExpert(expertStore, id, options) {
  const record = options.record || expertStore.find(id)
  if (!record) throw new HttpError(404, '找不到这个专家')
  const listed = await listExpertSubmissions(id, { sessions: options.sessions, fetchImpl: options.fetchImpl || fetch })
  const version = resolveSubmissionVersion({
    requested: options.version,
    current: submissionVersion(record.version),
    rows: listed.rows,
    auto: true,
  })
  const bundle = packExpertBundle(expertStore, options.skillStore, id, { ...options, record: { ...record, version } })
  const receipt = await uploadSubmission(bundle, record.title, record.description || '', options, options.fetchImpl || fetch)
  const stored = expertStore.find(id)
  if (stored && stored.version !== version) expertStore.replace(id, { ...stored, version })
  return receipt
}

/**
 * Submit one profile MCP server to the enterprise market as an `@mcp/<name>` bundle.
 * @param {{get?(name: string): unknown}} ctx host context
 * @param {string} name MCP server name
 * @param {{sessions: any, fetchImpl?: typeof fetch}} options
 * @returns submission receipt
 */
export async function submitMcp(ctx, name, options) {
  const serverName = String(name || '').trim()
  if (!serverName) throw new HttpError(404, '找不到这个 MCP 服务')
  const rows = await connectorServerConfigs(ctx)
  const row = rows.find((item) => item.name === serverName || item.id === serverName)
  if (!row || !row.raw) throw new HttpError(404, '找不到这个 MCP 服务')
  const listed = await listMcpSubmissions(row.name, { sessions: options.sessions, fetchImpl: options.fetchImpl || fetch })
  if (row.inherited && listed.signedIn && listed.rows.length === 0) {
    throw new HttpError(403, '只能修改自己上传到企业市场的内容')
  }
  const version = resolveSubmissionVersion({ requested: options.version, rows: listed.rows, auto: true })
  const bundle = packMcpBundle(row.name, row.raw, version)
  return uploadSubmission(bundle, bundle.title, bundle.description, options, options.fetchImpl || fetch)
}

async function listScopedSubmissions(scope, packageName, options) {
  const sessions = options.sessions
  if (!sessions) return { available: false, signedIn: false, rows: [] }
  const session = typeof sessions.latest === 'function' ? sessions.latest() : undefined
  if (!session) return { available: true, signedIn: false, rows: [] }
  const fetchImpl = options.fetchImpl || fetch
  const scopePrefix = `${scope}/`
  let response
  try {
    response = await fetchImpl(new URL('/api/enterprise/plugin-submissions', sessions.issuer), {
      headers: { authorization: `Bearer ${session.accessToken}`, accept: 'application/json' },
    })
  } catch (error) {
    throw new HttpError(502, `无法连接管理控制台：${error && error.message ? error.message : String(error)}`)
  }
  const body = await response.json().catch(() => undefined)
  if (!response.ok) throw new HttpError(502, wireMessage(body) || `读取提交状态失败（${response.status}）`)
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

/**
 * List enterprise-market expert submissions for the signed-in account.
 * @param {string} [id] expert id; omit to list every submitted expert package
 * @param {{sessions: any, fetchImpl?: typeof fetch}} options
 * @returns availability, sign-in state, and matching rows
 */
export async function listExpertSubmissions(id, options) {
  const expertId = typeof id === 'string' ? id.trim() : ''
  return listScopedSubmissions(EXPERT_PACKAGE_SCOPE, expertId ? expertPackageName(expertId) : '', options)
}

/**
 * List enterprise-market MCP submissions for the signed-in account.
 * @param {string} [name] MCP server name; omit to list every submitted MCP package
 * @param {{sessions: any, fetchImpl?: typeof fetch}} options
 * @returns availability, sign-in state, and matching rows
 */
export async function listMcpSubmissions(name, options) {
  const serverName = typeof name === 'string' ? name.trim() : ''
  return listScopedSubmissions(MCP_PACKAGE_SCOPE, serverName ? mcpPackageName(serverName) : '', options)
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
  const listed = await listSkillSubmissions(store, name, options)
  resolveSubmissionVersion({ requested: submissionVersion(record.version), rows: listed.rows, auto: false })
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
