/**
 * Reapply this distribution's product name to the upstream files that carry it.
 *
 * Merging an upstream tag restores the upstream names in these files, so the
 * merge workflow ends here: resolve the merge, run this script, review its
 * report. `--check` reports the same work without writing, for a gate, and
 * also verifies that files listed under `rebrand` (except the declared `mixed`
 * files) still equal the upstream copy with branding applied; a hand edit
 * beyond branding would make the next `merge=brand` driver refuse the merge or
 * turn a protected file into unrecorded drift.
 *
 * `brand-files.json` is the recorded set of upstream files this distribution
 * renames; it is a manifest, not a discovery rule, because nearby upstream files
 * legitimately keep the upstream name (test fixtures, product-title fallbacks).
 *
 * Usage: pnpm exec tsx enterprise/tools/apply-brand.ts [--check]
 */
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  brandText,
  validateBrandManifest,
  type BrandManifest,
} from './merge-policy.ts'

const root = resolve(import.meta.dirname, '../..')

const manifest = JSON.parse(
  readFileSync(join(import.meta.dirname, 'brand-files.json'), 'utf8'),
) as BrandManifest
const gitattributes = readFileSync(join(root, '.gitattributes'), 'utf8')

const manifestErrors = validateBrandManifest(manifest, gitattributes)
for (const error of manifestErrors) process.stderr.write(`apply-brand: ${error}\n`)
if (manifestErrors.length > 0) process.exitCode = 1

const check = process.argv.includes('--check')
const pending: string[] = []
const missing: string[] = []
for (const path of manifest.rebrand) {
  let original: string
  try {
    original = readFileSync(join(root, path), 'utf8')
  } catch (error) {
    // A missing entry means the upstream file moved or was deleted, so the
    // operator decides whether the product name moved with it.
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    missing.push(path)
    continue
  }
  const branded = brandText(manifest, path, original)
  if (brandText(manifest, path, branded) !== branded) {
    process.stderr.write(`apply-brand: brand rules are not idempotent for ${path}\n`)
    process.exitCode = 1
    continue
  }
  if (branded === original) continue
  if (!check) writeFileSync(join(root, path), branded)
  pending.push(path)
}

const drift: string[] = []
const brandOnlyMixed: string[] = []
if (check) {
  const surface = JSON.parse(
    readFileSync(join(import.meta.dirname, 'upstream-surface.json'), 'utf8'),
  ) as { readonly base: string }
  const mixed = new Set(manifest.mixed ?? [])
  try {
    execFileSync('git', ['rev-parse', '--verify', `${surface.base}^{commit}`], { cwd: root, stdio: 'ignore' })
  } catch (error) {
    // A shallow clone without the recorded base tag cannot prove the merge files match.
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw error
    process.stderr.write(
      `apply-brand: cannot resolve recorded upstream base ${surface.base}; fetch upstream tags before checking\n`,
    )
    drift.push(`${surface.base}: unresolved upstream base`)
  }
  if (drift.length === 0) {
    for (const path of manifest.rebrand) {
      if (mixed.has(path)) continue
      let upstream: string
      try {
        upstream = execFileSync('git', ['show', `${surface.base}:${path}`], {
          cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
        })
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw error
        drift.push(`${path}: not present at recorded upstream base ${surface.base}`)
        continue
      }
      let fork: string
      try {
        fork = readFileSync(join(root, path), 'utf8')
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
        drift.push(`${path}: missing from the working tree`)
        continue
      }
      if (fork !== brandText(manifest, path, upstream)) {
        drift.push(`${path}: differs from ${surface.base} beyond branding`)
      }
    }
    for (const path of manifest.mixed ?? []) {
      let upstream: string
      try {
        upstream = execFileSync('git', ['show', `${surface.base}:${path}`], {
          cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
        })
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw error
        continue
      }
      let fork: string
      try {
        fork = readFileSync(join(root, path), 'utf8')
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
        continue
      }
      if (fork === brandText(manifest, path, upstream)) brandOnlyMixed.push(path)
    }
  }
}

for (const path of missing) process.stdout.write(`missing: ${path}\n`)
for (const path of drift) process.stdout.write(`drift: ${path}\n`)
for (const path of brandOnlyMixed) process.stdout.write(`mixed-brand-only: ${path}\n`)
for (const path of pending) process.stdout.write(`${check ? 'unbranded' : 'branded'}: ${path}\n`)
for (const path of manifest.review) process.stdout.write(`review after every upstream merge: ${path}\n`)
process.stdout.write(
  `apply-brand: ${String(pending.length)} file(s) ${check ? 'still carry an upstream name' : 're-branded'}, `
  + `${String(missing.length)} manifest entr${missing.length === 1 ? 'y' : 'ies'} missing, `
  + `${String(drift.length)} merge file(s) drifted, `
  + `${String(brandOnlyMixed.length)} mixed file(s) reproducible by brand rules alone, `
  + `${String(manifest.review.length)} file(s) to review\n`,
)
if (check && (pending.length > 0 || drift.length > 0 || missing.length > 0 || brandOnlyMixed.length > 0)) process.exitCode = 1
