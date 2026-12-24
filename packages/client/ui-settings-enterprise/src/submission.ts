/**
 * Host-side submission of an installed plugin package to the deployment's
 * management console. The package is packed from its installed directory, so
 * creation-mode output and imported bundles take the same path.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/submission
 */
import { existsSync, readFileSync } from 'node:fs'
import { readFile, readdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import type { PluginSubmissionRecord } from './types.ts'

/** Largest package this Host packs and uploads. */
export const MAX_SUBMISSION_BYTES = 20 * 1024 * 1024

/** Directories and files a plugin tarball never carries. */
const SKIPPED_ENTRIES = new Set(['node_modules', '.git', '.DS_Store', '.turbo', 'coverage'])

/** Largest detail document text a submission sends to the management console. */
const MAX_SUBMISSION_DETAIL_CHARS = 100_000

/** README names tried in order where a source cannot list a directory. */
const README_NAMES: readonly string[] = ['README.md', 'readme.md', 'Readme.md', 'README.markdown', 'README']

const README_PATTERN = /^readme(?:\.md|\.markdown)?$/iu

/** One installed bundle fact the submitter needs. */
export interface SubmissionBundle {
  /** npm package name. */
  readonly name: string
  /** Whether the profile declares the package. */
  readonly installed: boolean
  /** Where the package comes from; only profile-installed bundles are submitted. */
  readonly availability: 'installation' | 'profile' | 'missing'
  /** Whether the profile may remove it. */
  readonly removable: boolean
}

/** The slice of the Host plugin manager this package reads. */
export interface SubmissionBundleManager {
  /** @returns every shipped, installed, and discoverable bundle. */
  listBundles(): Promise<readonly SubmissionBundle[]>
}

/** Profile locations used to resolve a package directory. */
export interface SubmissionProfile {
  /** Profile package directory owning `package.json`. */
  readonly dir: string
  /** Absolute path of a file inside the dsh package, used first for resolution. */
  readonly installAnchor: string
}

/** Signed-in deployment session authorizing the upload. */
export interface SubmissionSession {
  /** Bearer token for the deployment API. */
  readonly accessToken: string
}

/** Construction options of {@link submitInstalledPlugin}. */
export interface SubmissionOptions {
  /** Host plugin manager, absent when this profile mounts none. */
  readonly manager: SubmissionBundleManager | undefined
  /** Profile locations, absent outside a profile launch. */
  readonly profile: SubmissionProfile | undefined
  /** Signed-in deployment session, absent before sign-in. */
  readonly session: SubmissionSession | undefined
  /** Deployment issuer without a trailing slash. */
  readonly issuer: string
  /** Fetch implementation; tests replace it. */
  readonly fetch: (input: URL, init: RequestInit) => Promise<Response>
}

/** Package metadata read from the installed directory. */
export interface SubmissionMetadata {
  /** Package name. */
  readonly name: string
  /** Package version. */
  readonly version: string
  /** Display title, defaulting to the package name. */
  readonly title: string
  /** Package description, empty when absent. */
  readonly description: string
  /** Detail Markdown document the client detail page shows, empty when absent. */
  readonly detail: string
}

/** Construction options of {@link listPluginSubmissions}. */
export interface SubmissionListOptions {
  /** Signed-in deployment session authorizing the read. */
  readonly session: SubmissionSession
  /** Deployment issuer without a trailing slash. */
  readonly issuer: string
  /** Fetch implementation; tests replace it. */
  readonly fetch: (input: URL, init: RequestInit) => Promise<Response>
}

/** What the management console reports after accepting a submission. */
export interface SubmissionReceipt {
  /** Catalog entry identifier. */
  readonly id: string
  /** Package name. */
  readonly name: string
  /** Package version. */
  readonly version: string
  /** Publication state, normally `REVIEW`. */
  readonly status: string
}

/** Stable failure classes the browser action can present. */
export type SubmissionFailure =
  | 'invalid-name'
  | 'plugin-manager-unavailable'
  | 'profile-unavailable'
  | 'signed-out'
  | 'not-submittable'
  | 'invalid-package'
  | 'too-large'
  | 'rejected'
  | 'invalid-response'

/** A submission failure with a stable class and a message safe to display. */
export class PluginSubmissionError extends Error {
  /**
   * @param code - stable failure class.
   * @param message - actionable diagnostic.
   */
  constructor(readonly code: SubmissionFailure, message: string) {
    super(message)
    this.name = 'PluginSubmissionError'
  }
}

/** @param value - candidate wire value. @returns whether it is a JSON object. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** @param value - candidate wire value. @returns its message text, when any. */
function wireMessage(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined
  const message = value.message ?? value.error
  return typeof message === 'string' && message !== '' ? message : undefined
}

/**
 * Resolve one installed package's directory the way the profile loader does.
 * @param name - package name.
 * @param profile - profile locations.
 * @returns the package directory, or undefined when it cannot be resolved.
 */
export function resolveSubmissionPackageDir(
  name: string,
  profile: SubmissionProfile,
): string | undefined {
  for (const anchor of [profile.installAnchor, join(profile.dir, 'package.json')]) {
    for (const searchPath of createRequire(anchor).resolve.paths(name) ?? []) {
      const candidate = join(searchPath, name)
      if (existsSync(join(candidate, 'package.json'))) return candidate
    }
  }
  return undefined
}

/** @param value - candidate display field. @returns the trimmed text, or undefined when absent or blank. */
function displayText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed === '' ? undefined : trimmed
}

/**
 * Validate a locale `meta.detail` value as a Markdown path inside the package.
 * @param value - declared `meta.detail` value.
 * @returns the relative path, or undefined when absent or not a safe Markdown path.
 */
function detailPath(value: unknown): string | undefined {
  const path = displayText(value)
  if (path === undefined) return undefined
  if (path.includes('\\') || /^[A-Za-z][A-Za-z\d+.-]*:/u.test(path)) return undefined
  if (path.split('/').some(segment => segment === '' || segment === '.' || segment === '..')) return undefined
  return /\.(?:md|markdown)$/iu.test(path) ? path : undefined
}

/**
 * Read one locale JSON file's `meta` display fields.
 * @param file - locale JSON file path.
 * @returns its title, description, and detail path, or undefined when the file cannot be read as metadata.
 */
async function readLocaleMeta(
  file: string,
): Promise<{ title?: string; description?: string; detail?: string } | undefined> {
  let parsed: unknown
  try {
    parsed = JSON.parse(await readFile(file, 'utf8'))
  } catch (error) {
    // A malformed locale file leaves the package metadata fallback in place.
    void error
    return undefined
  }
  if (!isRecord(parsed) || !isRecord(parsed.meta)) return undefined
  const title = displayText(parsed.meta.title)
  const description = displayText(parsed.meta.description)
  const detail = detailPath(parsed.meta.detail)
  return {
    ...title === undefined ? {} : { title },
    ...description === undefined ? {} : { description },
    ...detail === undefined ? {} : { detail },
  }
}

/**
 * Read the localized display fields the client plugin manager shows for a package.
 * @param directory - installed package directory.
 * @returns the preferred locale's fields, with Chinese before English before other locales.
 */
async function readLocaleDisplay(
  directory: string,
): Promise<{ title?: string; description?: string; detail?: string }> {
  let names: string[]
  try {
    names = await readdir(join(directory, 'locale'))
  } catch (error) {
    // A package without a locale directory reports its manifest text instead.
    void error
    return {}
  }
  const byLanguage = new Map<string, { title?: string; description?: string; detail?: string }>()
  for (const name of names.sort()) {
    if (!name.endsWith('.json')) continue
    const meta = await readLocaleMeta(join(directory, 'locale', name))
    if (meta !== undefined) byLanguage.set(name.slice(0, -'.json'.length).toLowerCase(), meta)
  }
  const ordered: { title?: string; description?: string; detail?: string }[] = []
  for (const language of ['zh', 'en']) {
    const meta = byLanguage.get(language)
    if (meta !== undefined) ordered.push(meta)
  }
  for (const [language, meta] of byLanguage) {
    if (language !== 'zh' && language !== 'en') ordered.push(meta)
  }
  const title = ordered.map(meta => meta.title).find(value => value !== undefined)
  const description = ordered.map(meta => meta.description).find(value => value !== undefined)
  const detail = ordered.map(meta => meta.detail).find(value => value !== undefined)
  return {
    ...title === undefined ? {} : { title },
    ...description === undefined ? {} : { description },
    ...detail === undefined ? {} : { detail },
  }
}

/** @param text - raw Markdown file text. @returns the document without BOM, front matter, or outer blank lines. */
function markdownText(text: string): string {
  return text
    .replace(/^\uFEFF/u, '')
    .replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/u, '')
    .trim()
}

/**
 * Read one Markdown file, or undefined when it cannot be read.
 * @param file - absolute file path.
 * @returns the document text, or undefined.
 */
async function readDetailFile(file: string): Promise<string | undefined> {
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    // An unreadable or missing detail file leaves the submission without a detail document.
    void error
    return undefined
  }
  const markdown = markdownText(text)
  return markdown === '' ? undefined : markdown
}

/**
 * Read the detail document the client plugin detail page shows: the locale `meta.detail` Markdown file, otherwise the
 * package README.
 * @param directory - installed package directory.
 * @param detail - validated `meta.detail` path, when a locale declares one.
 * @returns the Markdown document, empty when the package has none.
 */
async function readSubmissionDetail(directory: string, detail: string | undefined): Promise<string> {
  if (detail !== undefined) {
    const declared = await readDetailFile(join(directory, ...detail.split('/')))
    if (declared !== undefined) return declared.slice(0, MAX_SUBMISSION_DETAIL_CHARS)
  }
  let names: string[]
  try {
    names = await readdir(directory)
  } catch (error) {
    // A package directory that cannot be listed has no README detail document.
    void error
    return ''
  }
  const rank = (name: string): number => {
    const index = README_NAMES.indexOf(name)
    return index === -1 ? README_NAMES.length : index
  }
  const readme = names
    .filter(name => README_PATTERN.test(name))
    .sort((left, right) => rank(left) - rank(right) || (left < right ? -1 : 1))[0]
  if (readme === undefined) return ''
  const markdown = await readDetailFile(join(directory, readme))
  return markdown === undefined ? '' : markdown.slice(0, MAX_SUBMISSION_DETAIL_CHARS)
}

/**
 * Read the package metadata a submission reports to the management console.
 * @param directory - installed package directory.
 * @returns the package name, version, title, and description.
 */
export async function readSubmissionMetadata(directory: string): Promise<SubmissionMetadata> {
  let manifest: unknown
  try {
    manifest = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'))
  } catch (error) {
    throw new PluginSubmissionError('invalid-package', `无法读取插件 package.json：${String(error)}`)
  }
  if (!isRecord(manifest)) {
    throw new PluginSubmissionError('invalid-package', '插件 package.json 不是对象')
  }
  const name = typeof manifest.name === 'string' ? manifest.name.trim() : ''
  const version = typeof manifest.version === 'string' ? manifest.version.trim() : ''
  const description = typeof manifest.description === 'string' ? manifest.description.trim() : ''
  if (name === '' || version === '') {
    throw new PluginSubmissionError('invalid-package', '插件缺少 name 或 version')
  }
  if (!isRecord(manifest.dsh) || !isRecord(manifest.dsh.bundle)) {
    throw new PluginSubmissionError('invalid-package', '该包没有声明 dsh.bundle')
  }
  const declaredTitle = displayText(manifest.dsh.bundle.title)
  const locale = await readLocaleDisplay(directory)
  return {
    name,
    version,
    title: locale.title ?? declaredTitle ?? name,
    description: locale.description ?? description,
    detail: await readSubmissionDetail(directory, locale.detail),
  }
}

/** @param name - tar entry name. @param size - file size. @returns one ustar header block. */
function tarHeader(name: string, size: number): Buffer {
  if (Buffer.byteLength(name) > 100) {
    throw new PluginSubmissionError('invalid-package', `插件文件路径过长：${name}`)
  }
  const header = Buffer.alloc(512)
  header.write(name, 0, 100, 'utf8')
  header.write('0000644\0', 100, 8)
  header.write('0000000\0', 108, 8)
  header.write('0000000\0', 116, 8)
  header.write(`${size.toString(8).padStart(11, '0')}\0`, 124, 12)
  header.write('00000000000\0', 136, 12)
  header.write('        ', 148, 8)
  header.write('0', 156, 1)
  header.write('ustar\0', 257, 6)
  header.write('00', 263, 2)
  let checksum = 0
  for (const byte of header) checksum += byte
  header.write(`${checksum.toString(8).padStart(6, '0')}\0 `, 148, 8)
  return header
}

/** @param root - package directory. @returns every positive padding to 512 bytes. */
function padding(size: number): Buffer {
  const remainder = size % 512
  return remainder === 0 ? Buffer.alloc(0) : Buffer.alloc(512 - remainder)
}

/** Manifest dependency sections whose workspace ranges must resolve outside the workspace. */
const PUBLISHED_DEPENDENCY_FIELDS = ['dependencies', 'optionalDependencies', 'peerDependencies'] as const

/**
 * Convert one workspace protocol range to the registry-facing range `pnpm pack` publishes.
 * @param range - dependency range from a workspace manifest.
 * @param version - installed version of the referenced package.
 * @returns the published range.
 */
function publishedWorkspaceRange(range: string, version: string): string {
  if (range === 'workspace:*') return version
  if (range === 'workspace:^') return `^${version}`
  if (range === 'workspace:~') return `~${version}`
  return range.slice('workspace:'.length)
}

/**
 * Read one package's installed version through the resolution paths of the package being packed.
 * @param name - dependency package name.
 * @param directory - installed package directory owning `package.json`.
 * @returns the installed version, or undefined when no manifest can be read for it.
 */
function installedPackageVersion(name: string, directory: string): string | undefined {
  for (const searchPath of createRequire(join(directory, 'package.json')).resolve.paths(name) ?? []) {
    const manifest = join(searchPath, name, 'package.json')
    if (!existsSync(manifest)) continue
    try {
      const parsed: unknown = JSON.parse(readFileSync(manifest, 'utf8'))
      if (isRecord(parsed) && typeof parsed.version === 'string' && parsed.version.trim() !== '') {
        return parsed.version.trim()
      }
    } catch (error) {
      // An unreadable dependency manifest leaves the range unresolved and reported below.
      void error
    }
  }
  return undefined
}

/**
 * Rewrite the workspace protocol ranges of a packed manifest to the installed versions of the
 * referenced packages, because pnpm cannot resolve `workspace:` outside the workspace that produced
 * the package. A range whose installed version cannot be read refuses the submission instead of
 * producing a package no client installs.
 * @param source - packed `package.json` bytes.
 * @param directory - installed package directory.
 * @returns the rewritten manifest bytes, or the source when no installable dependency uses workspace ranges.
 */
function publishedManifest(source: Buffer, directory: string): Buffer {
  let manifest: unknown
  try {
    manifest = JSON.parse(source.toString('utf8'))
  } catch (error) {
    // An unparsable manifest is rejected by metadata reading and stays untouched otherwise.
    void error
    return source
  }
  if (!isRecord(manifest)) return source
  let rewritten = false
  for (const field of PUBLISHED_DEPENDENCY_FIELDS) {
    const section = manifest[field]
    if (!isRecord(section)) continue
    for (const [name, range] of Object.entries(section)) {
      if (typeof range !== 'string' || !range.startsWith('workspace:')) continue
      const version = installedPackageVersion(name, directory)
      if (version === undefined) {
        throw new PluginSubmissionError(
          'invalid-package', `插件依赖 ${name} 使用 workspace 协议，但找不到它的安装版本：${range}`)
      }
      const published = publishedWorkspaceRange(range, version)
      if (published === '') {
        throw new PluginSubmissionError('invalid-package', `插件依赖 ${name} 的 workspace 协议缺少范围：${range}`)
      }
      section[name] = published
      rewritten = true
    }
  }
  return rewritten ? Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8') : source
}

/**
 * Pack one plugin directory as an npm-compatible gzipped tarball, rewriting workspace protocol
 * dependency ranges in the packed manifest to the installed package versions.
 * @param directory - installed package directory.
 * @returns the `.tgz` bytes.
 */
export async function packPluginDirectory(directory: string): Promise<Buffer> {
  const files: Array<{ path: string; data: Buffer }> = []
  let total = 0
  const walk = async (current: string, prefix: string): Promise<void> => {
    const entries = await readdir(current, { withFileTypes: true })
    for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
      if (SKIPPED_ENTRIES.has(entry.name) || entry.name.endsWith('.tsbuildinfo')) continue
      const absolute = join(current, entry.name)
      const relative = prefix === '' ? entry.name : `${prefix}/${entry.name}`
      if (entry.isDirectory()) {
        await walk(absolute, relative)
        continue
      }
      if (!entry.isFile()) continue
      const data = await readFile(absolute)
      total += data.length
      if (total > MAX_SUBMISSION_BYTES) {
        throw new PluginSubmissionError('too-large', '插件包超过 20 MB')
      }
      files.push({ path: `package/${relative}`, data })
    }
  }
  await walk(directory, '')
  const manifest = files.find(file => file.path === 'package/package.json')
  if (manifest === undefined) {
    throw new PluginSubmissionError('invalid-package', '插件包缺少 package.json')
  }
  manifest.data = publishedManifest(manifest.data, directory)
  const blocks: Buffer[] = []
  for (const file of files) {
    blocks.push(tarHeader(file.path, file.data.length), file.data, padding(file.data.length))
  }
  blocks.push(Buffer.alloc(1024))
  return gzipSync(Buffer.concat(blocks))
}

/**
 * Read the plugin submissions the signed-in account sent to the management console.
 * @param options - signed-in session, deployment issuer, and fetch.
 * @returns submissions newest first, with malformed rows dropped.
 */
export async function listPluginSubmissions(
  options: SubmissionListOptions,
): Promise<readonly PluginSubmissionRecord[]> {
  let response: Response
  try {
    response = await options.fetch(new URL('/api/enterprise/plugin-submissions', options.issuer), {
      method: 'GET',
      headers: { authorization: `Bearer ${options.session.accessToken}`, accept: 'application/json' },
    })
  } catch (error) {
    throw new PluginSubmissionError('rejected', `无法连接管理控制台：${String(error)}`)
  }
  const body: unknown = await response.json().catch(() => undefined)
  if (!response.ok) {
    throw new PluginSubmissionError('rejected', wireMessage(body) ?? `读取提交状态失败（${String(response.status)}）`)
  }
  if (!Array.isArray(body)) {
    throw new PluginSubmissionError('invalid-response', '管理控制台返回了无效结果')
  }
  return body.flatMap((row): PluginSubmissionRecord[] => {
    if (!isRecord(row)) return []
    const name = typeof row.name === 'string' ? row.name : ''
    const version = typeof row.version === 'string' ? row.version : ''
    const status = typeof row.status === 'string' ? row.status : ''
    if (name === '' || version === '' || status === '') return []
    return [{
      id: typeof row.id === 'string' ? row.id : `${name}@${version}`,
      name,
      version,
      title: typeof row.title === 'string' ? row.title : name,
      status,
      submittedAt: typeof row.submittedAt === 'string' ? row.submittedAt : null,
      updatedAt: typeof row.updatedAt === 'string' ? row.updatedAt : null,
    }]
  })
}

/**
 * Pack one installed third-party bundle and submit it for administrator review.
 * @param name - installed package name.
 * @param options - profile, plugin manager, session, issuer, and fetch.
 * @returns the accepted submission receipt.
 */
export async function submitInstalledPlugin(
  name: string,
  options: SubmissionOptions,
): Promise<SubmissionReceipt> {
  const packageName = name.trim()
  if (packageName === '') throw new PluginSubmissionError('invalid-name', '插件包名为空')
  const { manager, profile, session } = options
  if (manager === undefined) {
    throw new PluginSubmissionError('plugin-manager-unavailable', '当前 profile 未启用插件管理器')
  }
  if (profile === undefined) {
    throw new PluginSubmissionError('profile-unavailable', '当前启动方式没有 profile 目录')
  }
  if (session === undefined) {
    throw new PluginSubmissionError('signed-out', '请先登录企业账号')
  }
  const bundle = (await manager.listBundles()).find(candidate => candidate.name === packageName)
  if (bundle === undefined || !bundle.installed || bundle.availability !== 'profile' || !bundle.removable) {
    throw new PluginSubmissionError('not-submittable', '只能提交已安装的第三方插件')
  }
  const directory = resolveSubmissionPackageDir(packageName, profile)
  if (directory === undefined) {
    throw new PluginSubmissionError('not-submittable', '找不到插件安装目录')
  }
  const metadata = await readSubmissionMetadata(directory)
  if (metadata.name !== packageName) {
    throw new PluginSubmissionError('invalid-package', '插件包名与安装名称不一致')
  }
  const content = await packPluginDirectory(directory)
  const form = new FormData()
  form.set('name', metadata.name)
  form.set('version', metadata.version)
  form.set('title', metadata.title)
  if (metadata.description !== '') form.set('description', metadata.description)
  if (metadata.detail !== '') form.set('detail', metadata.detail)
  form.set('file', new Blob([new Uint8Array(content)], { type: 'application/gzip' }),
    `${metadata.name.replace(/^@/u, '').replaceAll('/', '-')}-${metadata.version}.tgz`)
  let response: Response
  try {
    response = await options.fetch(new URL('/api/enterprise/plugin-submissions', options.issuer), {
      method: 'POST',
      headers: { authorization: `Bearer ${session.accessToken}`, accept: 'application/json' },
      body: form,
    })
  } catch (error) {
    throw new PluginSubmissionError('rejected', `无法连接管理控制台：${String(error)}`)
  }
  const body: unknown = await response.json().catch(() => undefined)
  if (!response.ok) {
    throw new PluginSubmissionError('rejected', wireMessage(body) ?? `提交失败（${String(response.status)}）`)
  }
  if (!isRecord(body) || typeof body.id !== 'string' || typeof body.status !== 'string') {
    throw new PluginSubmissionError('invalid-response', '管理控制台返回了无效结果')
  }
  return {
    id: body.id,
    name: typeof body.name === 'string' ? body.name : metadata.name,
    version: typeof body.version === 'string' ? body.version : metadata.version,
    status: body.status,
  }
}
