/**
 * Verify that `.gitattributes`, `brand-files.json`, and the shared protected
 * rules describe the same merge policy, and that this clone configures the two
 * merge drivers they name.
 *
 * A conflict resolution that drops a `.gitattributes` line silently degrades
 * every later upstream merge to a text merge; this gate fails before that can
 * reach a merge. The driver check reports missing clone-local configuration
 * that `postinstall` normally writes through `setup-git.mjs`.
 *
 * Usage: pnpm exec tsx enterprise/tools/verify-merge-policy.ts
 */
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  MERGE_DRIVERS,
  validateBrandManifest,
  validateGeneratedRegionPolicy,
  validateProtectedPolicy,
  type BrandManifest,
} from './merge-policy.ts'

const root = resolve(import.meta.dirname, '../..')
const manifest = JSON.parse(
  readFileSync(join(import.meta.dirname, 'brand-files.json'), 'utf8'),
) as BrandManifest
const gitattributes = readFileSync(join(root, '.gitattributes'), 'utf8')

const errors = [
  ...validateProtectedPolicy(gitattributes),
  ...validateBrandManifest(manifest, gitattributes),
  ...validateGeneratedRegionPolicy(gitattributes),
]

const probe = spawnSync('git', ['rev-parse', '--git-dir'], { cwd: root, stdio: 'ignore' })
if (probe.status === 0) {
  for (const [key, value] of MERGE_DRIVERS) {
    const current = spawnSync('git', ['config', '--local', '--get', key], { cwd: root, encoding: 'utf8' })
    if (current.status !== 0 || current.stdout.trim() !== value) {
      errors.push(`merge driver ${key} is not configured; run \`node enterprise/tools/setup-git.mjs\``)
    }
  }
}

for (const error of errors) process.stderr.write(`verify-merge-policy: ${error}\n`)
process.stdout.write(
  `verify-merge-policy: ${String(manifest.merge.length)} brand merge file(s), `
  + `${String(manifest.review.length)} review file(s), ${String(errors.length)} violation(s)\n`,
)
if (errors.length > 0) process.exitCode = 1
