/** Desktop profile initialization and native recovery. */

import {
  existsSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  realpathSync,
  closeSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
  writeSync,
} from 'node:fs'
import { join } from 'node:path'
import {
  DESKTOP_HOST_PACKAGE,
  desktopCorePackageOverrides,
  verifyDesktopCorePackageSet,
} from './core-package-set.ts'
import type { DesktopPaths } from './paths.ts'
import type { DesktopRelease } from './release.ts'
import { readDesktopRuntime } from './runtime-tree.ts'
import { initProfile, readProfileManifest, writeProfileBundles, removeLinkProjections, sanitizeProfile } from '@deepseek-ai/dsh-app-boot'
import { PROFILE_TEMPLATES, type ProfileTemplate } from '@deepseek-ai/dsh-official-bundles'
import { DESKTOP_PRIVATE_AUTH_BUNDLE, inspectDesktopPrivateAuthPatch } from './private-auth.ts'

const PROJECT_NAME = '@deepseek-ai/dsh-desktop-runtime'
const DSH_PACKAGE = '@deepseek-ai/dsh'
const CORE_BUILD_PACKAGE = '@deepseek-ai/dsh-subprocess-local'
const WEB_PROFILE = PROFILE_TEMPLATES.web as ProfileTemplate
/** Installation-owned bundle that lets the plugin manager toggle the enterprise skills library. */
const SKILLS_LIBRARY_BUNDLE = '@deepseek-ai/dsh-client-ui-skills-library'
/** Installation-owned startup animation shown by every new and upgraded Desktop profile. */
const STARTUP_ANIMATION_BUNDLE = '@local/startup-animation'
/** Installation-owned Desktop composition: Web, Desktop Host, built-in plugins, and private sign-in. */
const DESKTOP_BUNDLES = [
  ...WEB_PROFILE.bundles, DESKTOP_HOST_PACKAGE, SKILLS_LIBRARY_BUNDLE, STARTUP_ANIMATION_BUNDLE, DESKTOP_PRIVATE_AUTH_BUNDLE,
] as const
const WORKSPACE_SETTINGS = 'nodeLinker: hoisted\nautoInstallPeers: false\n'
function writeJson(path: string, value: unknown): void {
  writeFileSync(path, `${JSON.stringify(value, undefined, 2)}\n`, { mode: 0o600 })
}

function workspaceFile(overrides: Readonly<Record<string, string>> = {}): string {
  const entries = Object.entries(overrides).sort(([left], [right]) => left.localeCompare(right))
  const overrideSection = entries.length === 0
    ? ''
    : `overrides:\n${entries.map(([name, spec]) => `  ${JSON.stringify(name)}: ${JSON.stringify(spec)}`).join('\n')}\n`
  if (entries.length === 0) return `packages:\n  - .\n\n${WORKSPACE_SETTINGS}`
  const coreBuildSpec = overrides[CORE_BUILD_PACKAGE]
  const coreBuildKey = coreBuildSpec === undefined
    ? CORE_BUILD_PACKAGE
    : `${CORE_BUILD_PACKAGE}@${coreBuildSpec.replace('file:./', 'file:')}`
  return `packages:\n  - .\n\n${overrideSection}${WORKSPACE_SETTINGS}allowBuilds:\n  node-pty: true\n  koffi: false\n  fs-ext: true\n  ${JSON.stringify(coreBuildKey)}: true\n  '@google/genai': false\n  protobufjs: false\n  node-addon-require-builtin: false\n`
}

function migrateProfileSettings(projectDir: string): void {
  const path = join(projectDir, 'pnpm-workspace.yaml')
  if (!existsSync(path)) return
  const legacy = `packages:\n  - .\n\n${WORKSPACE_SETTINGS}strictDepBuilds: true\nallowBuilds:\n  node-pty: true\n  koffi: true\n  fs-ext: true\n  "${CORE_BUILD_PACKAGE}": true\n  '@google/genai': false\n  protobufjs: false\n  node-addon-require-builtin: false\n`
  if (readFileSync(path, 'utf8').replaceAll('\r\n', '\n') === legacy) {
    writeFileSync(path, workspaceFile())
  }
}

/** Initializes the Desktop profile and disables third-party bundles during recovery. */
export class DesktopProjectManager {
  /**
   * @param paths - Electron-owned package state and reserved desktop profile paths.
   * @param runtime - location of the bundled application runtime.
   */
  constructor(
    readonly paths: DesktopPaths,
    readonly runtime: { readonly dsh: string },
  ) {}

  /**
   * Back up the profile patch and disable third-party bundles without loading application resources.
   * The caller must stop the Host first.
   * @returns Backup path after the locked profile write, or undefined if the patch was absent.
   */
  async disableAllPlugins(): Promise<string | undefined> {
    return this.withLock(() => sanitizeProfile('dsh', this.paths.profile, DESKTOP_BUNDLES))
  }

  /**
   * Load application metadata and prepare the external plugin profile without installing packages.
   */
  async applyRelease(): Promise<void> {
    await this.withLock(() => {
      // Validation only: an unreadable or mismatched runtime descriptor stops preparation before the Host starts.
      readDesktopRuntime(this.runtime.dsh)
      migrateProfileSettings(this.paths.profile)
      createPluginProfile(this.paths.profile)
      removeLinkProjections(this.paths.profile)
    })
  }

  private async withLock<T>(operation: () => T | Promise<T>): Promise<T> {
    mkdirSync(this.paths.profile, { recursive: true, mode: 0o700 })
    const lockPath = join(realpathSync(this.paths.profile), 'lock')
    let descriptor: number
    try {
      descriptor = openSync(lockPath, 'wx', 0o600)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
        const lock = lstatSync(lockPath)
        if (lock.isSymbolicLink() || !lock.isFile()) {
          throw new Error('desktop project: profile lock is not a regular file')
        }
        const owner = Number.parseInt(readFileSync(lockPath, 'utf8').trim(), 10)
        let active = !Number.isSafeInteger(owner) || owner <= 0
        if (!active) {
          try {
            process.kill(owner, 0)
            active = true
          } catch (signalError) {
            active = (signalError as NodeJS.ErrnoException).code !== 'ESRCH'
          }
        }
        if (active) throw new Error('desktop project: another profile operation is active')
        unlinkSync(lockPath)
        descriptor = openSync(lockPath, 'wx', 0o600)
      } else {
        throw error
      }
    }
    try {
      writeSync(descriptor, `${String(process.pid)}\n`)
      fsyncSync(descriptor)
      return await operation()
    } finally {
      closeSync(descriptor)
      unlinkSync(lockPath)
    }
  }
}

/** Create build-only project metadata for materializing the signed runtime. */
export function createRuntimeProjectMetadata(projectDir: string, release: DesktopRelease): void {
  mkdirSync(projectDir, { recursive: true, mode: 0o700 })
  const packageSet = verifyDesktopCorePackageSet(projectDir, release.version)
  const manifest = {
    name: PROJECT_NAME,
    private: true,
    version: '0.0.0',
    dependencies: desktopCorePackageOverrides(packageSet),
    dsh: { profile: { bundles: [...DESKTOP_BUNDLES] } },
  }
  writeJson(join(projectDir, 'package.json'), manifest)
  writeFileSync(
    join(projectDir, 'pnpm-workspace.yaml'),
    workspaceFile(desktopCorePackageOverrides(packageSet)),
    { mode: 0o600 },
  )
}

/**
 * Create metadata for the unpackaged development project that links the current workspace.
 * @param projectDir - Disposable development profile directory.
 * @param release - Release identity shared by the linked CLI package and Electron shell.
 */
export function createDevelopmentProjectMetadata(projectDir: string, release: DesktopRelease): void {
  mkdirSync(projectDir, { recursive: true, mode: 0o700 })
  const manifest = {
    name: PROJECT_NAME,
    private: true,
    version: '0.0.0',
    dependencies: {
      [DSH_PACKAGE]: release.version,
      [DESKTOP_HOST_PACKAGE]: release.version,
    },
    dsh: { profile: { bundles: [...DESKTOP_BUNDLES] } },
  }
  writeJson(join(projectDir, 'package.json'), manifest)
  writeFileSync(join(projectDir, 'pnpm-workspace.yaml'), workspaceFile(), { mode: 0o600 })
}

/**
 * Rewrite one existing profile manifest's bundle list; a missing profile is left to initialization.
 * @param projectDir - profile directory.
 * @param update - mutates the validated bundle list and returns whether it changed.
 */
function updateProfileBundles(projectDir: string, update: (bundles: string[]) => boolean): void {
  const manifestPath = join(projectDir, 'package.json')
  if (!existsSync(manifestPath)) return
  const value: unknown = JSON.parse(readFileSync(manifestPath, 'utf8'))
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('desktop project: profile manifest is not an object')
  }
  const dsh = 'dsh' in value ? value.dsh : undefined
  const profile = typeof dsh === 'object' && dsh !== null && 'profile' in dsh ? dsh.profile : undefined
  const bundles = typeof profile === 'object' && profile !== null && 'bundles' in profile ? profile.bundles : undefined
  if (!Array.isArray(bundles) || !bundles.every((bundle): bundle is string => typeof bundle === 'string')) {
    throw new Error('desktop project: profile bundles are invalid')
  }
  if (update(bundles)) writeJson(manifestPath, value)
}

/** Add one installation-owned bundle before private sign-in in a profile created by an earlier release. */
function ensureInstallationBundle(projectDir: string, bundle: string): void {
  updateProfileBundles(projectDir, (bundles) => {
    if (bundles.includes(bundle)) return false
    const privateAuthIndex = bundles.indexOf(DESKTOP_PRIVATE_AUTH_BUNDLE)
    if (privateAuthIndex === -1) bundles.push(bundle)
    else bundles.splice(privateAuthIndex, 0, bundle)
    return true
  })
}

/** Add the installation-owned private sign-in bundle to a profile created by an earlier release. */
function ensurePrivateAuthBundle(projectDir: string): void {
  updateProfileBundles(projectDir, (bundles) => {
    if (bundles.includes(DESKTOP_PRIVATE_AUTH_BUNDLE)) return false
    // A profile that already configures enterprise-auth directly keeps its user patch.
    const patchPath = join(projectDir, 'cordis.patch.yml')
    if (existsSync(patchPath) && inspectDesktopPrivateAuthPatch(readFileSync(patchPath, 'utf8')).kind !== 'absent') return false
    bundles.push(DESKTOP_PRIVATE_AUTH_BUNDLE)
    return true
  })
}

/** Options for creating the Desktop plugin profile. */
export interface PluginProfileOptions {
  /** Include the installation-owned private sign-in composition; defaults to true. */
  readonly privateAuth?: boolean
}

/** Initialize the Desktop profile and retain installation bundles in existing compositions. */
export function createPluginProfile(projectDir: string, options: PluginProfileOptions = {}): void {
  const initialBundles = options.privateAuth === false
    ? [...WEB_PROFILE.bundles, DESKTOP_HOST_PACKAGE]
    : DESKTOP_BUNDLES
  initProfile(projectDir, initialBundles)
  const manifest = readProfileManifest('dsh', projectDir)
  const bundles = manifest.dsh?.profile?.bundles ?? []
  if (!bundles.includes(DESKTOP_HOST_PACKAGE)) {
    const hostIndex = bundles.findLastIndex(name => WEB_PROFILE.bundles.includes(name)) + 1
    writeProfileBundles(projectDir, manifest, [
      ...bundles.slice(0, hostIndex), DESKTOP_HOST_PACKAGE, ...bundles.slice(hostIndex),
    ])
  }
  if (options.privateAuth !== false) {
    ensureInstallationBundle(projectDir, SKILLS_LIBRARY_BUNDLE)
    ensureInstallationBundle(projectDir, STARTUP_ANIMATION_BUNDLE)
    ensurePrivateAuthBundle(projectDir)
  }
}
