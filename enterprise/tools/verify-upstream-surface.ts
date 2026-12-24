/**
 * Report every upstream-owned path this distribution still changes.
 *
 * The recorded set is the hand-patch review surface of a private fork: after
 * merging an upstream tag, an unrecorded path means the fork reached further
 * into upstream code than before, and a stale entry means it no longer does.
 * Brand-managed files and protected generated trees have their own manifests
 * and gates, so the record excludes them to keep the review signal focused.
 * Either way the operator updates the record deliberately instead of
 * discovering the drift at the next merge conflict.
 *
 * Recording an upstream merge keeps both the baseline revision (`base`) and the
 * merged upstream ref (`upstream`). A release tag stays the readable baseline;
 * an upstream branch tip without a tag pins the resolved commit in
 * `upstream.commit` and uses it as `base`, so a moving release branch cannot
 * change the comparison after the merge. The machine record is excluded from
 * the repository-reference gate that otherwise rejects commit hashes in
 * maintained prose.
 *
 * Usage:
 *   pnpm exec tsx enterprise/tools/verify-upstream-surface.ts [--base <ref>] [--cached] [--write] [--upstream <ref>] [--hot] [--hot-commits <n>]
 *
 * Without `--base` the baseline is the recorded `base` when it is not a release
 * tag, otherwise the newest reachable `dsh-v*` tag, which is the upstream release
 * the branch last merged. `--upstream <ref>` records the merged upstream ref and
 * commit and derives `base` from it unless `--base` overrides it. Without
 * `--cached` the comparison covers the working tree and untracked files, so a
 * reconcile run records the files it just regenerated before they are committed.
 * `--cached` compares the index against that baseline, so a pre-commit hook can
 * demand the record in the same commit as the fork change that moves it; a merge
 * in progress skips that check because the index still carries upstream's own
 * changes until the merge commit exists. `--hot` prints the fork-changed
 * upstream files and package groups with the most upstream commits in the last
 * 300 non-merge commits at the baseline (`--hot-commits <n>` changes the
 * window), without failing, to prioritize conflict-surface reduction.
 * `--write` rejects newly added file entries that have no reason recorded in
 * `upstream-surface.json`.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  PRIVATE_ROOTS,
  PRIVATE_TREES,
  PRIVATE_ZONES,
  isManagedSurfacePath,
  isPrivateOwnedPath,
  newSurfaceEntriesWithoutReasons,
  packageIsGuarded,
  productionPackageKey,
  surfaceDrift,
  surfaceEntriesFor,
  unregisteredPrivateRoots,
  unregisteredPrivateTrees,
  type BrandManifest,
} from './merge-policy.ts'

const root = resolve(import.meta.dirname, '../..')
const RECORD = join(import.meta.dirname, 'upstream-surface.json')
const BRAND_MANIFEST = JSON.parse(
  readFileSync(join(import.meta.dirname, 'brand-files.json'), 'utf8'),
) as BrandManifest

/** Recorded merge surface: a file path, or a directory prefix ending in `/`. */
interface Surface {
  /** Upstream revision the record was taken against: a release tag, or the resolved commit of an untagged upstream branch tip. */
  readonly base: string
  /** Merged upstream ref, present once a merge recorded it; untagged refs also pin the resolved commit. */
  readonly upstream?: { readonly ref: string, readonly commit?: string }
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
 * @returns trimmed standard output lines.
 */
function git(...args: readonly string[]): string[] {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim().split('\n').filter(Boolean)
}

/**
 * @param args - git arguments.
 * @returns trimmed standard output, or undefined when git exits non-zero.
 */
function tryGit(...args: readonly string[]): string | undefined {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
  } catch (error) {
    // A missing ref or tag is a normal answer for resolution probes.
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw error
    return undefined
  }
}

/**
 * @param ref - revision to resolve.
 * @returns the commit id the revision names.
 * @throws when the revision does not resolve to a commit.
 */
function resolveCommit(ref: string): string {
  const commit = tryGit('rev-parse', '--verify', `${ref}^{commit}`)
  if (commit === undefined) throw new Error(`verify-upstream-surface: cannot resolve ${ref} to a commit`)
  return commit
}

/**
 * @param commit - upstream commit id.
 * @returns its exact `dsh-v*` release tag when one points at it, otherwise the commit id.
 */
function canonicalBase(commit: string): string {
  return tryGit('describe', '--tags', '--exact-match', '--match', 'dsh-v*', commit) ?? commit
}

/**
 * @param ref - upstream release tag or branch ref.
 * @returns the immutable baseline and recorded upstream reference for a merge.
 */
function upstreamRecordFor(ref: string): { readonly base: string, readonly upstream: { readonly ref: string, readonly commit?: string } } {
  const commit = resolveCommit(ref)
  const tag = tryGit('describe', '--tags', '--exact-match', '--match', 'dsh-v*', commit)
  return tag === undefined
    ? { base: commit, upstream: { ref, commit } }
    : { base: tag, upstream: { ref } }
}

/**
 * @param ref - upstream revision.
 * @returns top-level directory names present in that revision.
 */
function topLevelTreesAt(ref: string): Set<string> {
  return new Set(git('ls-tree', '-d', '--name-only', ref))
}

/**
 * @returns workspace package directories tracked in the index.
 */
function packageDirsAtIndex(): string[] {
  return git('ls-files', 'packages/*/*/package.json', 'apps/*/package.json')
    .filter(path => /^(?:packages\/[^/]+\/[^/]+\/package\.json|apps\/[^/]+\/package\.json)$/u.test(path))
    .map(path => path.replace(/\/package\.json$/u, ''))
}

/**
 * @param ref - upstream revision.
 * @returns workspace package directories present at that revision.
 */
function packageDirsAt(ref: string): string[] {
  return git('ls-tree', '-r', '--name-only', ref, '--', 'packages', 'apps')
    .filter(path => /^(?:packages\/[^/]+\/[^/]+\/package\.json|apps\/[^/]+\/package\.json)$/u.test(path))
    .map(path => path.replace(/\/package\.json$/u, ''))
}

/**
 * @returns the recorded surface, or undefined before the first `--write`.
 */
function readSurface(): Surface | undefined {
  try {
    return JSON.parse(readFileSync(RECORD, 'utf8')) as Surface
  } catch (error) {
    // The first run records the surface; a missing file is not a policy failure.
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    return undefined
  }
}

const args = process.argv.slice(2)
const surface = readSurface()
const explicitBase = option(args, '--base')
const upstreamArg = option(args, '--upstream')

let base: string
if (explicitBase !== undefined) {
  base = canonicalBase(resolveCommit(explicitBase))
} else if (upstreamArg !== undefined) {
  base = upstreamRecordFor(upstreamArg).base
} else if (surface !== undefined && !surface.base.startsWith('dsh-v')) {
  base = surface.upstream?.commit ?? surface.base
} else {
  const [newestTag] = git('describe', '--tags', '--abbrev=0', '--match', 'dsh-v*', 'HEAD')
  if (newestTag === undefined) throw new Error('verify-upstream-surface: no reachable dsh-v* tag names the upstream baseline; pass --base')
  base = newestTag
}

const cached = args.includes('--cached')
if (cached) {
  const [mergeHead] = git('rev-parse', '--git-path', 'MERGE_HEAD')
  if (mergeHead !== undefined && existsSync(resolve(root, mergeHead))) {
    process.stdout.write('verify-upstream-surface: skipped while a merge is in progress\n')
    process.exit(0)
  }
}

const unregistered = unregisteredPrivateRoots(packageDirsAtIndex(), new Set(packageDirsAt(base)), PRIVATE_ROOTS)
if (unregistered.length > 0) {
  for (const dir of unregistered) {
    process.stderr.write(`unregistered private package root: ${dir} — add it to PRIVATE_ROOTS in enterprise/tools/merge-policy.ts\n`)
  }
  process.exit(1)
}

const allChanged = cached
  ? git('diff', '--name-only', '--diff-filter=ACDMR', '--cached', base, '--', '.')
  : [...new Set([
      ...git('diff', '--name-only', '--diff-filter=ACDMR', base, '--', '.'),
      ...git('ls-files', '--others', '--exclude-standard'),
    ])]

const unregisteredTrees = unregisteredPrivateTrees(allChanged, topLevelTreesAt(base), PRIVATE_TREES)
if (unregisteredTrees.length > 0) {
  for (const dir of unregisteredTrees) {
    process.stderr.write(`unregistered private tree: ${dir} — add it to PRIVATE_TREES in enterprise/tools/merge-policy.ts\n`)
  }
  process.exit(1)
}

const changed = allChanged
  .filter(path => !(PRIVATE_TREES as readonly string[]).some(prefix => path.startsWith(prefix)))
  .filter(path => !isManagedSurfacePath(path, BRAND_MANIFEST))

if (args.includes('--hot')) {
  const limitOption = option(args, '--hot-commits')
  if (limitOption !== undefined && !/^\d+$/u.test(limitOption)) {
    process.stderr.write('verify-upstream-surface: --hot-commits requires a positive integer\n')
    process.exit(2)
  }
  const commitLimit = limitOption === undefined ? 300 : Number(limitOption)
  const handPaths = changed.filter(path => !isPrivateOwnedPath(path)
    && !(PRIVATE_ZONES as readonly string[]).some(prefix => path.startsWith(prefix)))
  const churn = new Map<string, number>()
  for (const path of git('log', '--no-merges', `-n${String(commitLimit)}`, '--format=', '--name-only', base)) {
    churn.set(path, (churn.get(path) ?? 0) + 1)
  }
  const delta = new Map<string, { readonly added: number, readonly removed: number }>()
  for (const line of git('diff', '--numstat', base, '--', '.')) {
    const [added, removed, path] = line.split('\t')
    if (path === undefined) continue
    delta.set(path, {
      added: added !== undefined && /^\d+$/u.test(added) ? Number(added) : 0,
      removed: removed !== undefined && /^\d+$/u.test(removed) ? Number(removed) : 0,
    })
  }
  const kindOf = (path: string): string => {
    if (path.endsWith('package.json')) return 'manifest'
    if (path.endsWith('.md')) return 'doc'
    if (path.includes('/tests/') || path.includes('.spec.') || path.includes('.e2e.')) return 'test'
    if (path.includes('/src/') || path.includes('/scripts/')) return 'source'
    return 'config'
  }
  const guardOf = (path: string): string => {
    const key = productionPackageKey(path)
    if (key === undefined) return '-'
    return packageIsGuarded(key) ? 'guarded' : 'UNGUARDED'
  }
  const ranked = handPaths
    .map(path => ({ path, commits: churn.get(path) ?? 0, delta: delta.get(path) ?? { added: 0, removed: 0 } }))
    .filter(entry => entry.commits > 0)
    .sort((left, right) => right.commits - left.commits
      || (right.delta.added + right.delta.removed) - (left.delta.added + left.delta.removed)
      || left.path.localeCompare(right.path))
  process.stdout.write(
    `verify-upstream-surface: conflict hot spots (last ${String(commitLimit)} non-merge upstream commits at ${base}):\n`,
  )
  if (ranked.length === 0) {
    process.stdout.write('  none — no fork-changed upstream file appeared in this window\n')
  } else {
    process.stdout.write('  commits  forkΔ   kind      guard      path\n')
    for (const entry of ranked.slice(0, 30)) {
      const forkDelta = `+${String(entry.delta.added)}-${String(entry.delta.removed)}`
      process.stdout.write(
        `  ${String(entry.commits).padStart(7)}  ${forkDelta.padEnd(7)} ${kindOf(entry.path).padEnd(9)} `
        + `${guardOf(entry.path).padEnd(10)} ${entry.path}\n`,
      )
    }
  }
  const groupKey = (path: string): string => {
    const parts = path.split('/')
    if (parts[0] === 'packages' && parts.length >= 3) return `${parts[0]}/${parts[1]}/${parts[2]}`
    if (parts[0] === 'apps' && parts.length >= 2) return `${parts[0]}/${parts[1]}`
    return parts[0] ?? path
  }
  const groups = new Map<string, { commits: number, files: number, unguarded: number }>()
  for (const path of handPaths) {
    const key = groupKey(path)
    const entry = groups.get(key) ?? { commits: 0, files: 0, unguarded: 0 }
    entry.commits += churn.get(path) ?? 0
    entry.files += 1
    if (guardOf(path) === 'UNGUARDED') entry.unguarded += 1
    groups.set(key, entry)
  }
  const rankedGroups = [...groups]
    .filter(([, entry]) => entry.commits > 0)
    .sort((left, right) => right[1].commits - left[1].commits
      || right[1].files - left[1].files || left[0].localeCompare(right[0]))
  process.stdout.write('\n  packages and apps with the most upstream churn among their hand-patched files:\n')
  process.stdout.write('  commits  files  unguarded  group\n')
  if (rankedGroups.length === 0) process.stdout.write('  none\n')
  for (const [key, entry] of rankedGroups.slice(0, 15)) {
    process.stdout.write(
      `  ${String(entry.commits).padStart(7)}  ${String(entry.files).padStart(5)}  ${String(entry.unguarded).padStart(9)}  ${key}\n`,
    )
  }
  process.exit(0)
}

if (args.includes('--write')) {
  const entries = surfaceEntriesFor(changed)
  const reasons = surface?.reasons ?? {}
  const unreasoned = surface === undefined ? [] : newSurfaceEntriesWithoutReasons(surface.entries, entries, reasons)
  if (unreasoned.length > 0) {
    for (const entry of unreasoned) {
      process.stderr.write(
        `new surface entry has no reason: ${entry} — add it under "reasons" in enterprise/tools/upstream-surface.json, then rerun --write\n`,
      )
    }
    process.exit(1)
  }
  let upstream: Surface['upstream']
  if (upstreamArg !== undefined) {
    upstream = upstreamRecordFor(upstreamArg).upstream
  } else if (surface !== undefined && surface.base === base) {
    upstream = surface.upstream
  }
  const next: Surface = {
    base,
    ...(upstream === undefined ? {} : { upstream }),
    entries,
    reasons,
  }
  writeFileSync(RECORD, `${JSON.stringify(next, null, 2)}\n`)
  process.stdout.write(
    `verify-upstream-surface: recorded ${String(entries.length)} entr${entries.length === 1 ? 'y' : 'ies'} `
    + `against ${base}${upstream === undefined ? '' : ` (upstream ${upstream.ref})`}\n`,
  )
  process.exit(0)
}

const recorded = surface?.entries ?? []
const { unrecorded, stale } = surfaceDrift(changed, recorded)

for (const path of unrecorded) process.stdout.write(`new upstream change: ${path}\n`)
for (const entry of stale) process.stdout.write(`no longer changed: ${entry}\n`)
const reasonless = recorded.filter(entry => surface?.reasons[entry] === undefined && !entry.endsWith('/') && !entry.endsWith('-'))
if (reasonless.length > 0) {
  process.stdout.write(
    `verify-upstream-surface: ${String(reasonless.length)} recorded file entr${reasonless.length === 1 ? 'y has' : 'ies have'} `
    + 'no reason in upstream-surface.json\n',
  )
}
process.stdout.write(
  `verify-upstream-surface: ${String(changed.length)} changed upstream path(s) against ${base}, `
  + `${String(unrecorded.length)} unrecorded, ${String(stale.length)} stale`
  + `${surface === undefined ? ' (no record yet)' : ` (recorded against ${surface.base})`}\n`,
)
if (unrecorded.length > 0 || stale.length > 0 || surface === undefined || base !== surface.base) {
  process.stdout.write('verify-upstream-surface: review the list, then re-run with --write\n')
  process.exitCode = 1
}
