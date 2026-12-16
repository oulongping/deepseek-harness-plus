/**
 * Report every upstream-owned path this distribution still changes.
 *
 * The recorded set is the review surface of a private fork: after merging an
 * upstream tag, an unrecorded path means the fork reached further into upstream
 * code than before, and a stale entry means it no longer does. Either way the
 * operator updates the record deliberately instead of discovering the drift at
 * the next merge conflict.
 *
 * Usage:
 *   pnpm exec tsx enterprise/tools/verify-upstream-surface.ts [--base <ref>] [--cached] [--write]
 *
 * Without `--base` the baseline is the newest reachable `dsh-v*` tag, which is
 * the upstream release the branch last merged. `--cached` compares the index
 * against that baseline instead of `HEAD`, so a pre-commit hook can demand the
 * record in the same commit as the fork change that moves it; a merge in
 * progress skips that check because the index still carries upstream's own
 * changes until the merge commit exists.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '../..')
const RECORD = join(import.meta.dirname, 'upstream-surface.json')

/** Upstream-owned trees whose changes are the fork's merge surface. */
const UPSTREAM_TREES = ['packages', 'apps', 'scripts', 'snapshots', 'vendor', 'docs', 'website', 'native', 'python', 'benchmarks'] as const

/**
 * Private packages that live inside an upstream tree. Every file under one is
 * this distribution's own, so the record keeps the directory instead of its
 * files.
 */
const PRIVATE_ROOTS = [
  'apps/desktop-private-auth/',
  'apps/web-private-bundle/',
  'packages/account/enterprise-auth/',
  'packages/client/ui-settings-docs/',
  'packages/client/ui-settings-enterprise/',
] as const

/**
 * Trees the fork owns wholesale through `.gitattributes` (`merge=ours`): a merge
 * keeps this distribution's copy and the generator re-runs, so the record keeps
 * the directory instead of its files.
 */
const GENERATED_ZONES = [
  'apps/desktop/tests/expected/',
  'apps/web/tests/expected/',
  'packages/extensions/cordis-client-runner/src/client/api-catalog.ts',
  'packages/extensions/cordis-client-runner/src/client/slot-catalog.ts',
  'packages/extensions/cordis-host-runner/src/api-catalog.ts',
  'snapshots/',
] as const

/** Recorded merge surface: a file path, or a directory prefix ending in `/`. */
interface Surface {
  /** Upstream release the record was taken against. */
  readonly base: string
  /** Recorded paths, sorted. */
  readonly entries: readonly string[]
  /** Why the fork changes an entry, where the path does not say it. */
  readonly reasons: Readonly<Record<string, string>>
}

/**
 * @param args - command-line arguments after the script path.
 * @param name - option name to read.
 * @returns the option's value, or undefined when absent.
 */
function option(args: readonly string[], name: string): string | undefined {
  const index = args.indexOf(name)
  return index === -1 ? undefined : args[index + 1]
}

/**
 * @param args - git arguments.
 * @returns non-empty standard output lines.
 */
function git(...args: readonly string[]): string[] {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim().split('\n').filter(Boolean)
}

/**
 * @param ref - upstream revision.
 * @returns root-level files present in that revision, including symlinks.
 */
function rootFilesAt(ref: string): string[] {
  return git('ls-tree', ref).flatMap((line) => {
    const tab = line.indexOf('\t')
    if (tab === -1) return []
    const meta = line.slice(0, tab).split(' ')
    const name = line.slice(tab + 1)
    return meta[1] === 'blob' || meta[1] === 'commit' ? [name] : []
  })
}

/**
 * @param path - repository-relative path.
 * @param entries - recorded paths and directory prefixes.
 * @returns whether an entry covers the path.
 */
function covered(path: string, entries: readonly string[]): boolean {
  return entries.some(entry => entry.endsWith('/') ? path.startsWith(entry) : path === entry)
}

const args = process.argv.slice(2)
const base = option(args, '--base') ?? git('describe', '--tags', '--abbrev=0', '--match', 'dsh-v*', 'HEAD')[0]
if (base === undefined) throw new Error('verify-upstream-surface: no reachable dsh-v* tag names the upstream baseline; pass --base')

const cached = args.includes('--cached')
if (cached) {
  const [mergeHead] = git('rev-parse', '--git-path', 'MERGE_HEAD')
  if (mergeHead !== undefined && existsSync(resolve(root, mergeHead))) {
    process.stdout.write('verify-upstream-surface: skipped while a merge is in progress\n')
    process.exit(0)
  }
}

const changed = git(
  'diff', '--name-only', '--diff-filter=ACDMR',
  ...(cached ? ['--cached', base] : [`${base}..HEAD`]),
  '--',
  ...UPSTREAM_TREES.map(tree => `${tree}/`), ...rootFilesAt(base),
)

/**
 * @returns the recorded surface, or an empty one before the first `--write`.
 */
function readSurface(): Surface {
  try {
    return JSON.parse(readFileSync(RECORD, 'utf8')) as Surface
  } catch (error) {
    // The first run records the surface; a missing file is not a policy failure.
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    return { base, entries: [], reasons: {} }
  }
}

const surface = readSurface()

if (args.includes('--write')) {
  const zones = [...PRIVATE_ROOTS, ...GENERATED_ZONES]
  const entries = [
    ...zones.filter(prefix => changed.some(path => path.startsWith(prefix))),
    ...changed.filter(path => !zones.some(prefix => path.startsWith(prefix))),
  ].sort()
  const next: Surface = { base, entries, reasons: surface.reasons }
  writeFileSync(RECORD, `${JSON.stringify(next, null, 2)}\n`)
  process.stdout.write(`verify-upstream-surface: recorded ${String(entries.length)} entr${entries.length === 1 ? 'y' : 'ies'} against ${base}\n`)
  process.exit(0)
}

const unrecorded = changed.filter(path => !covered(path, surface.entries))
const stale = surface.entries.filter((entry) => {
  const prefix = entry.replace(/\/$/u, '')
  return !changed.some(path => path === prefix || path.startsWith(`${prefix}/`))
})

for (const path of unrecorded) process.stdout.write(`new upstream change: ${path}\n`)
for (const entry of stale) process.stdout.write(`no longer changed: ${entry}\n`)
process.stdout.write(
  `verify-upstream-surface: ${String(changed.length)} changed upstream path(s) against ${base}, `
  + `${String(unrecorded.length)} unrecorded, ${String(stale.length)} stale (recorded against ${surface.base})\n`,
)
if (unrecorded.length > 0 || stale.length > 0 || base !== surface.base) {
  process.stdout.write('verify-upstream-surface: review the list, then re-run with --write\n')
  process.exitCode = 1
}
