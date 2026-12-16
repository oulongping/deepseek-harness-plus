/**
 * Align every release-family package manifest with the root release version.
 *
 * Upstream bumps every package manifest under `packages/<group>/<pkg>` and
 * `apps/<app>` in its release commit, while the fork's private packages under
 * those same trees keep the previous version. The release family refuses to
 * pack members that disagree, so a merged tag has to bring the private
 * manifests along before desktop packaging can run.
 *
 * Usage:
 *   pnpm exec tsx enterprise/tools/sync-private-versions.ts [--check]
 *
 * Without `--check` the mismatched manifests are rewritten; `--check` reports
 * them and exits non-zero for the post-merge drift gate.
 */
import { globSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '../..')
const PATTERNS = ['packages/*/*/package.json', 'apps/*/package.json'] as const

/** Root release version every family member must share. */
const rootVersion = (JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string }).version

const manifests = globSync([...PATTERNS], { cwd: root }).map(path => path.split('\\').join('/')).sort()
const mismatched: string[] = []

for (const path of manifests) {
  const text = readFileSync(join(root, path), 'utf8')
  const version = (JSON.parse(text) as { version?: string }).version
  if (version === rootVersion) continue
  mismatched.push(`${path}: ${version ?? '(missing)'} -> ${rootVersion}`)
  if (process.argv.includes('--check')) continue
  const updated = text.replace(/^(\s*"version":\s*")[^"]+(")/mu, `$1${rootVersion}$2`)
  if (updated === text) throw new Error(`${path}: could not rewrite the top-level version field`)
  writeFileSync(join(root, path), updated)
}

if (process.argv.includes('--check')) {
  for (const line of mismatched) process.stdout.write(`family version drift: ${line}\n`)
  process.stdout.write(
    `sync-private-versions: ${String(manifests.length)} family manifest(s) checked against ${rootVersion}, `
    + `${String(mismatched.length)} mismatch(es)\n`,
  )
  if (mismatched.length > 0) process.exitCode = 1
} else {
  for (const line of mismatched) process.stdout.write(`aligned ${line}\n`)
  process.stdout.write(
    `sync-private-versions: aligned ${String(mismatched.length)} of ${String(manifests.length)} `
    + `family manifest(s) to ${rootVersion}\n`,
  )
}
