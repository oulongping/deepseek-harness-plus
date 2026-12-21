/**
 * Run every contract spec registered by `GUARDED_PATCHES`.
 *
 * `post-merge` runs these specs for packages the upstream merge touched; this
 * gate runs the full set on every branch update, so an upstream refactor in a
 * shared dependency cannot break a private patch without its contract spec
 * running. A registered spec that disappeared from the tree fails instead of
 * letting Vitest exit zero with no selected file. Before running the specs the
 * gate also proves the current fork surface has no unguarded production patch,
 * so a new private change cannot wait for the next upstream merge to demand a
 * guard.
 *
 * Usage: pnpm enterprise guards
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  GUARDED_PATCHES,
  guardedSpecs,
  isManagedSurfacePath,
  isPrivateOwnedPath,
  unguardedProductionPackages,
  type BrandManifest,
} from './merge-policy.ts'

const root = resolve(import.meta.dirname, '../..')
const specs = guardedSpecs()
const missing = specs.filter(spec => !existsSync(join(root, spec)))
for (const spec of missing) process.stderr.write(`enterprise:guards: registered spec is gone: ${spec}\n`)
if (missing.length > 0) process.exit(1)

const surface = JSON.parse(
  readFileSync(join(import.meta.dirname, 'upstream-surface.json'), 'utf8'),
) as { readonly base: string }
const brandManifest = JSON.parse(
  readFileSync(join(import.meta.dirname, 'brand-files.json'), 'utf8'),
) as BrandManifest
const diff = spawnSync('git', ['diff', '--name-only', '--diff-filter=ACDMR', surface.base, '--', '.'], {
  cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
})
if (diff.error !== undefined) throw diff.error
if (diff.status !== 0) {
  process.stderr.write(`enterprise:guards: cannot diff against the recorded upstream base ${surface.base}: ${diff.stderr}\n`)
  process.exit(1)
}
const differing = diff.stdout.split('\n').filter(Boolean)
  .filter(path => !isPrivateOwnedPath(path) && !isManagedSurfacePath(path, brandManifest))
const unguarded = unguardedProductionPackages(differing)
for (const key of unguarded) {
  process.stderr.write(`enterprise:guards: fork-modified production package has no guard or exemption: ${key}\n`)
}
if (unguarded.length > 0) {
  process.stderr.write('enterprise:guards: add a GUARDED_PATCHES contract spec or a GUARD_EXEMPT_PACKAGES reason in enterprise/tools/merge-policy.ts\n')
  process.exit(1)
}

process.stdout.write(
  `enterprise:guards: running ${String(specs.length)} spec(s) for ${String(GUARDED_PATCHES.length)} guarded patch(es)\n`,
)
const result = spawnSync('node_modules/.bin/vitest', ['run', ...specs], { cwd: root, stdio: 'inherit' })
if (result.error !== undefined) throw result.error
process.exit(result.status ?? 1)
