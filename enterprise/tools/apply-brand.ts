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

/** One replacement rule serialized in the brand manifest. */
interface BrandRule {
  /** Regular-expression source. */
  readonly source: string
  /** Regular-expression flags. */
  readonly flags: string
  /** Replacement text. */
  readonly replacement: string
}

/** Recorded upstream files this distribution renames, and the ones a person must review. */
interface BrandManifest {
  /** Branding rules shared by `apply-brand.ts` and `merge-brand.mjs`. */
  readonly rules: {
    /** Replacements every listed file receives after its own rules. */
    readonly common: readonly BrandRule[]
    /** File-specific rules applied before the common rules. */
    readonly files: Readonly<Record<string, readonly BrandRule[]>>
  }
  /** Files the rules reproduce exactly. */
  readonly rebrand: readonly string[]
  /** Files whose fork change is only branding, so `merge=brand` may take upstream's copy. */
  readonly merge: readonly string[]
  /** Files that also carry the upstream name where this distribution keeps it. */
  readonly review: readonly string[]
}

const manifest = JSON.parse(
  readFileSync(join(import.meta.dirname, 'brand-files.json'), 'utf8'),
) as BrandManifest

/**
 * @param rules - serialized replacement rules.
 * @param text - file content.
 * @returns the content with each rule applied in order.
 */
function applyRules(rules: readonly BrandRule[], text: string): string {
  let result = text
  for (const rule of rules) result = result.replace(new RegExp(rule.source, rule.flags), rule.replacement)
  return result
}

/**
 * @param path - repository-relative file path.
 * @param text - file content.
 * @returns the content with every product name this path carries replaced.
 */
function brand(path: string, text: string): string {
  return applyRules([...manifest.rules.files[path] ?? [], ...manifest.rules.common], text)
}

/**
 * @param path - repository-relative file path.
 * @returns whether a protected-tree rule keeps this distribution's copy instead of `merge=brand`.
 */
function isProtectedPath(path: string): boolean {
  return path === 'pnpm-lock.yaml'
    || path.startsWith('snapshots/')
    || path.startsWith('apps/desktop/tests/expected/')
    || path.startsWith('apps/web/tests/expected/')
    || path.endsWith('.i18n.yaml')
}

const rebrandEntries = new Set(manifest.rebrand)
const gitattributes = readFileSync(join(root, '.gitattributes'), 'utf8').split(/\r?\n/u)
const manifestErrors: string[] = []
for (const path of manifest.merge) {
  if (!rebrandEntries.has(path)) manifestErrors.push(`merge entry is not listed in rebrand: ${path}`)
  if (!gitattributes.includes(`${path} merge=brand`)) {
    manifestErrors.push(`.gitattributes is missing "merge=brand" for ${path}`)
  }
  if (isProtectedPath(path)) manifestErrors.push(`merge entry is inside a protected merge=ours tree: ${path}`)
}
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
  const branded = brand(path, original)
  if (brand(path, branded) !== branded) {
    manifestErrors.push(`brand rules are not idempotent for ${path}`)
    continue
  }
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
