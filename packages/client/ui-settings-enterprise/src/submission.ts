/**
 * Host-side submission of an installed plugin package to the deployment's
 * management console. The package is packed from its installed directory, so
 * creation-mode output and imported bundles take the same path.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/submission
 */
import { existsSync } from 'node:fs'
import { readFile, readdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

/** Largest package this Host packs and uploads. */
export const MAX_SUBMISSION_BYTES = 20 * 1024 * 1024

/** Directories and files a plugin tarball never carries. */
const SKIPPED_ENTRIES = new Set(['node_modules', '.git', '.DS_Store', '.turbo', 'coverage'])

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
  const declaredTitle = manifest.dsh.bundle.title
  return {
    name,
    version,
    title: typeof declaredTitle === 'string' && declaredTitle.trim() !== '' ? declaredTitle.trim() : name,
    description,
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

/**
 * Pack one plugin directory as an npm-compatible gzipped tarball.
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
  if (!files.some(file => file.path === 'package/package.json')) {
    throw new PluginSubmissionError('invalid-package', '插件包缺少 package.json')
  }
  const blocks: Buffer[] = []
  for (const file of files) {
    blocks.push(tarHeader(file.path, file.data.length), file.data, padding(file.data.length))
  }
  blocks.push(Buffer.alloc(1024))
  return gzipSync(Buffer.concat(blocks))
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
