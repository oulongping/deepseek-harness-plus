/** Prepare Desktop resources and publish their versions after every preparation stage succeeds. */

import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { chmodSync, cpSync, createReadStream, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { parseArgs } from 'node:util'
import { downloadArtifact } from '@electron/get'
import extractZip from 'extract-zip'
import { readPrimaryRuntime } from '../../../packages/skill/tool-workspace-dependencies/src/index.ts'
import { isFocusPatchSupported, patchElectronDistribution } from '../packaging/electron-focus-patch/patch.ts'
import { desktopTargetPlatform, preparedElectronExecutable, resolveDesktopBuildTarget, resolveDesktopTargetBuildPaths } from './desktop-build-paths.mjs'
import { packagingStep } from './packaging-step.mjs'
import { preparePrimaryRuntime } from './prepare-primary-runtime.ts'
import { prepareDesktopCli } from './prepare-cli.ts'
import { prepareCommandLink } from './prepare-command-link.ts'

const BUILD_PATHS = resolveDesktopTargetBuildPaths()
const RUNTIME_ROOT = BUILD_PATHS.runtime
const ELECTRON_CHECKSUMS = join(BUILD_PATHS.downloads, 'electron-checksums')
const SHA256_PATTERN = /^[0-9a-f]{64}$/u

type DesktopTarget = ReturnType<typeof desktopTargetPlatform>

/**
 * Return the release archive name Electron publishes for one target.
 * @param version - Installed Electron package version, with or without a leading `v`.
 * @param platform - Target operating system.
 * @param arch - Target CPU architecture.
 * @returns Archive file name inside the Electron release directory.
 */
function electronArchiveName(version: string, platform: string, arch: string): string {
  return `electron-${version.startsWith('v') ? version : `v${version}`}-${platform}-${arch}.zip`
}

/**
 * Read the SHA-256 checksum recorded for an archive verified against Electron release metadata.
 * @param fileName - Electron archive file name.
 * @returns Lowercase hexadecimal digest, or undefined when no checksum is recorded.
 */
function readElectronChecksum(fileName: string): string | undefined {
  const path = join(ELECTRON_CHECKSUMS, `${fileName}.sha256`)
  let content: string
  try { content = readFileSync(path, 'utf8') } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
  const checksum = content.trim()
  if (!SHA256_PATTERN.test(checksum)) throw new Error(`desktop runtime: cached Electron checksum is not a SHA-256 digest: ${path}`)
  return checksum
}

/**
 * Record a verified archive checksum so later preparations validate the cached archive locally.
 * @param fileName - Electron archive file name.
 * @param checksum - Lowercase hexadecimal SHA-256 digest.
 */
function writeElectronChecksum(fileName: string, checksum: string): void {
  mkdirSync(ELECTRON_CHECKSUMS, { recursive: true })
  const temporary = join(ELECTRON_CHECKSUMS, `.${fileName}.${randomUUID()}`)
  try {
    writeFileSync(temporary, `${checksum}\n`)
    renameSync(temporary, join(ELECTRON_CHECKSUMS, `${fileName}.sha256`))
  } finally {
    rmSync(temporary, { force: true })
  }
}

/**
 * Compute a file's SHA-256 digest.
 * @param path - Existing archive path.
 * @returns Lowercase hexadecimal digest.
 */
async function sha256File(path: string): Promise<string> {
  const hasher = createHash('sha256')
  await pipeline(createReadStream(path), hasher)
  return hasher.digest('hex')
}

/** Extract the target Electron distribution and return its embedded Node version. */
async function prepareElectron({ platform, arch }: DesktopTarget): Promise<string> {
  const require = createRequire(import.meta.url)
  const { version } = require('electron/package.json') as { version: string }
  const fileName = electronArchiveName(version, platform, arch)
  const archive = await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'download:electron', async () => {
    const checksum = readElectronChecksum(fileName)
    // With a recorded checksum, @electron/get validates a cached archive locally instead of fetching SHASUMS256.txt.
    const path = await downloadArtifact({
      version, platform, arch, artifactName: 'electron', cacheRoot: BUILD_PATHS.downloads,
      ...(checksum === undefined ? {} : { checksums: { [fileName]: checksum } }),
    })
    if (checksum === undefined) writeElectronChecksum(fileName, await sha256File(path))
    return path
  })
  rmSync(BUILD_PATHS.electron, { recursive: true, force: true })
  await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'extract:electron', () => extractZip(archive, { dir: BUILD_PATHS.electron }))
  if (isFocusPatchSupported(platform, arch)) {
    await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'patch:electron-focus',
      async () => {
        patchElectronDistribution(BUILD_PATHS.electron, platform, arch)
        // The Node smoke loads the modified framework before electron-builder signs the final app.
        if (platform === 'darwin') {
          execFileSync('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', join(BUILD_PATHS.electron, 'Electron.app')], { stdio: 'pipe' })
        }
      })
  }
  const executable = preparedElectronExecutable(BUILD_PATHS.electron, platform)
  // A Windows host may not run the target CPU. The workspace Electron is the same release and embeds the same Node.
  const probe = platform === 'win32' ? require('electron') as string : executable
  return execFileSync(probe, ['-p', 'process.versions.node'], {
    encoding: 'utf8', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  }).trim()
}

function prepareCli({ platform, arch }: DesktopTarget): void {
  cpSync(join(import.meta.dirname, 'node-bin'), join(RUNTIME_ROOT, 'bin'), { recursive: true })
  chmodSync(join(RUNTIME_ROOT, 'bin', 'node'), 0o755)
  const cli = join(RUNTIME_ROOT, 'cli')
  prepareDesktopCli(cli, platform)
  if (platform === 'darwin') {
    const minimumVersion = execFileSync('/usr/libexec/PlistBuddy', [
      '-c', 'Print LSMinimumSystemVersion', join(BUILD_PATHS.electron, 'Electron.app', 'Contents', 'Info.plist'),
    ], { encoding: 'utf8' }).trim()
    prepareCommandLink(cli, arch, minimumVersion)
  }
  cpSync(join(import.meta.dirname, '..', 'lib', 'command-manager-entry.js'), join(cli, 'command-manager.js'))
  cpSync(join(import.meta.dirname, 'command-path.ps1'), join(cli, 'command-path.ps1'))
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { 'defer-primary-runtime-smoke': { type: 'boolean', default: false } } })
  const target = desktopTargetPlatform(resolveDesktopBuildTarget())
  rmSync(RUNTIME_ROOT, { recursive: true, force: true })
  mkdirSync(RUNTIME_ROOT, { recursive: true })
  const preparePrimary = () => packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'prepare:primary-runtime',
    () => preparePrimaryRuntime({ deferSmoke: values['defer-primary-runtime-smoke'] }))
  let nodeVersion: string
  if (target.platform === 'win32') {
    const [electron, primary] = await Promise.allSettled([prepareElectron(target), preparePrimary()])
    if (electron.status === 'rejected') throw electron.reason
    if (primary.status === 'rejected') throw primary.reason
    nodeVersion = electron.value
  } else {
    nodeVersion = await prepareElectron(target)
    await preparePrimary()
  }
  const { pnpm } = await readPrimaryRuntime(join(RUNTIME_ROOT, 'primary-runtime'))
  if (pnpm === undefined) throw new Error('desktop runtime: primary-runtime manifest has no pnpm version')
  await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'prepare:cli', async () => { prepareCli(target) })
  writeFileSync(join(RUNTIME_ROOT, 'versions.json'), `${JSON.stringify({
    schemaVersion: 1,
    node: nodeVersion,
    pnpm,
  }, undefined, 2)}\n`)
}

await main()
