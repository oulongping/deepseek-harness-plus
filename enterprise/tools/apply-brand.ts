/**
 * Reapply this distribution's product name to the upstream files that carry it.
 *
 * Merging an upstream tag restores the upstream names in these files, so the
 * merge workflow ends here: resolve the merge, run this script, review its
 * report. `--check` reports the same work without writing, for a gate.
 *
 * `brand-files.json` is the recorded set of upstream files this distribution
 * renames; it is a manifest, not a discovery rule, because nearby upstream files
 * legitimately keep the upstream name (test fixtures, product-title fallbacks).
 *
 * Usage: pnpm exec tsx enterprise/tools/apply-brand.ts [--check]
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '../..')

/** One replacement applied to a listed file, in order. */
type Replacement = readonly [pattern: RegExp, text: string]

/** Files whose product name appears in a form the common replacements cannot derive. */
const FILE_REPLACEMENTS: Readonly<Record<string, readonly Replacement[]>> = {
  'apps/web/index.html': [
    [/"DSH"/gu, '"DSH Plus"'],
    [/<title>DSH Local Build<\/title>/gu, '<title>DeepSeek Harness Plus</title>'],
  ],
  'apps/web/vite.config.ts': [
    [/'DSH Local Build'/gu, "'DeepSeek Harness Plus'"],
    [/<title>DSH Local Build<\/title>/gu, '<title>DeepSeek Harness Plus</title>'],
  ],
}

/** Replacements every listed file receives after its own entries. */
const COMMON_REPLACEMENTS: readonly Replacement[] = [
  // The local development title keeps "Local Build" so a checkout stays recognizable.
  [/DSH Local Build/gu, 'DeepSeek Harness Plus Local Build'],
  // The lookahead keeps the rewrite idempotent on already-branded files.
  [/DeepSeek Harness(?! Plus)/gu, 'DeepSeek Harness Plus'],
]

/** Recorded upstream files this distribution renames, and the ones a person must review. */
interface BrandManifest {
  /** Files the common replacements reproduce exactly. */
  readonly rebrand: readonly string[]
  /** Files that also carry the upstream name where this distribution keeps it. */
  readonly review: readonly string[]
}

const manifest = JSON.parse(
  readFileSync(join(import.meta.dirname, 'brand-files.json'), 'utf8'),
) as BrandManifest

/**
 * @param path - repository-relative file path.
 * @param text - file content.
 * @returns the content with every product name this path carries replaced.
 */
function brand(path: string, text: string): string {
  let result = text
  for (const [pattern, replacement] of [...FILE_REPLACEMENTS[path] ?? [], ...COMMON_REPLACEMENTS]) {
    result = result.replace(pattern, replacement)
  }
  return result
}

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
  const branded = brand(path, original)
  if (branded === original) continue
  if (!check) writeFileSync(join(root, path), branded)
  pending.push(path)
}

for (const path of missing) process.stdout.write(`missing: ${path}\n`)
for (const path of pending) process.stdout.write(`${check ? 'unbranded' : 'branded'}: ${path}\n`)
for (const path of manifest.review) process.stdout.write(`review after every upstream merge: ${path}\n`)
process.stdout.write(
  `apply-brand: ${String(pending.length)} file(s) ${check ? 'still carry an upstream name' : 're-branded'}, `
  + `${String(missing.length)} manifest entr${missing.length === 1 ? 'y' : 'ies'} missing, `
  + `${String(manifest.review.length)} file(s) to review\n`,
)
if (check && pending.length > 0) process.exitCode = 1
