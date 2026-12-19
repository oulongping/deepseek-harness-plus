/**
 * Git merge driver for upstream files whose fork change is only distribution branding.
 *
 * Git invokes `node enterprise/tools/merge-brand.mjs %O %A %B %L %P`.
 * The driver takes upstream's version and reapplies the branding rules from
 * `brand-files.json`. It refuses the merge (exits non-zero, leaving a conflict)
 * when this clone's copy no longer equals the branded base, because that means
 * the file gained a change beyond branding and must be resolved by hand.
 *
 * Registered by `enterprise/tools/setup-git.mjs` as `merge.brand.driver`.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const [basePath, oursPath, theirsPath] = process.argv.slice(2)
const filePath = process.argv[6]

if (basePath === undefined || oursPath === undefined || theirsPath === undefined || filePath === undefined) {
  process.stderr.write('merge-brand: expected %O %A %B %L %P\n')
  process.exit(2)
}

const manifest = JSON.parse(readFileSync(resolve(import.meta.dirname, 'brand-files.json'), 'utf8'))

/**
 * @param {string} path - repository-relative path of the merged file.
 * @param {string} text - file content to transform.
 * @returns {string} the content with the distribution's branding applied.
 */
function brand(path, text) {
  let result = text
  const skipCommon = manifest.rules?.skipCommon?.includes(path) === true
  const rules = [
    ...(manifest.rules?.files?.[path] ?? []),
    ...(skipCommon ? [] : (manifest.rules?.common ?? [])),
  ]
  for (const rule of rules) {
    result = result.replace(new RegExp(rule.source, rule.flags), rule.replacement)
  }
  return result
}

const base = readFileSync(basePath, 'utf8')
const ours = readFileSync(oursPath, 'utf8')
const theirs = readFileSync(theirsPath, 'utf8')

if (ours !== brand(filePath, base)) {
  process.stderr.write(
    `merge-brand: ${filePath} has changes beyond branding since the merge base; resolve this conflict by hand\n`,
  )
  process.exit(1)
}

writeFileSync(oursPath, brand(filePath, theirs))
