/**
 * Run every contract spec registered by `GUARDED_PATCHES`.
 *
 * `post-merge` runs these specs for packages the upstream merge touched; this
 * gate runs the full set on every branch update, so an upstream refactor in a
 * shared dependency cannot break a private patch without its contract spec
 * running. A registered spec that disappeared from the tree fails instead of
 * letting Vitest exit zero with no selected file.
 *
 * Usage: pnpm run enterprise:guards
 */
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { GUARDED_PATCHES, guardedSpecs } from './merge-policy.ts'

const root = resolve(import.meta.dirname, '../..')
const specs = guardedSpecs()
const missing = specs.filter(spec => !existsSync(join(root, spec)))
for (const spec of missing) process.stderr.write(`enterprise:guards: registered spec is gone: ${spec}\n`)
if (missing.length > 0) process.exit(1)

process.stdout.write(
  `enterprise:guards: running ${String(specs.length)} spec(s) for ${String(GUARDED_PATCHES.length)} guarded patch(es)\n`,
)
const result = spawnSync('node_modules/.bin/vitest', ['run', ...specs], { cwd: root, stdio: 'inherit' })
if (result.error !== undefined) throw result.error
process.exit(result.status ?? 1)
