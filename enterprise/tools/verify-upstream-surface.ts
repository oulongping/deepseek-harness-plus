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
 * an upstream branch tip without a tag records its ref so the next comparison
 * still measures the fork against the revision it merged. The commit is resolved
 * from the ref at check time rather than stored as a literal hash, which keeps
 * repository-reference gates satisfied and follows a moved release branch.
 *
 * Usage:
 *   pnpm exec tsx enterprise/tools/verify-upstream-surface.ts [--base <ref>] [--cached] [--write] [--upstream <ref>]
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
 * changes until the merge commit exists.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  PRIVATE_ROOTS,
  PRIVATE_TREES,
  isManagedSurfacePath,
  surfaceDrift,
  surfaceEntriesFor,
  unregisteredPrivateRoots,
  type BrandManifest,
} from './merge-policy.ts'

const root = resolve(import.meta.dirname, '../..')
const RECORD = join(import.meta.dirname, 'upstream-surface.json')
const BRAND_MANIFEST = JSON.parse(
  readFileSync(join(import.meta.dirname, 'brand-files.json'), 'utf8'),
) as BrandManifest

/** Recorded merge surface: a file path, or a directory prefix ending in `/`. */
interface Surface {
  /** Upstream revision the record was taken against: a release tag, or the ref of an untagged upstream branch tip. */
  readonly base: string
  /** Merged upstream ref, present once a merge recorded it. */
  readonly upstream?: { readonly ref: string }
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
 * @returns its exact release tag when one points at the ref, otherwise the ref itself.
 */
function baseForUpstreamRef(ref: string): string {
  return tryGit('describe', '--tags', '--exact-match', '--match', 'dsh-v*', resolveCommit(ref)) ?? ref
}

/**
 * @param ref - upstream revision.
 * @returns top-level directories present in that revision, excluding private trees.
 */
function upstreamTreesAt(ref: string): string[] {
  return git('ls-tree', '-d', '--name-only', ref)
    .map(tree => `${tree}/`)
    .filter(tree => !(PRIVATE_TREES as readonly string[]).includes(tree))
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
  base = baseForUpstreamRef(upstreamArg)
} else if (surface !== undefined && !surface.base.startsWith('dsh-v')) {
  base = surface.base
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

const pathspecs = [...upstreamTreesAt(base), ...rootFilesAt(base)]
const changed = (cached
  ? git('diff', '--name-only', '--diff-filter=ACDMR', '--cached', base, '--', ...pathspecs)
  : [...new Set([
      ...git('diff', '--name-only', '--diff-filter=ACDMR', base, '--', ...pathspecs),
      ...git('ls-files', '--others', '--exclude-standard', '--', ...pathspecs),
    ])]).filter(path => !isManagedSurfacePath(path, BRAND_MANIFEST))

if (args.includes('--write')) {
  const entries = surfaceEntriesFor(changed)
  let upstream: Surface['upstream']
  if (upstreamArg !== undefined) {
    upstream = { ref: upstreamArg }
  } else if (surface !== undefined && surface.base === base) {
    upstream = surface.upstream
  }
  const next: Surface = {
    base,
    ...(upstream === undefined ? {} : { upstream }),
    entries,
    reasons: surface?.reasons ?? {},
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
process.stdout.write(
  `verify-upstream-surface: ${String(changed.length)} changed upstream path(s) against ${base}, `
  + `${String(unrecorded.length)} unrecorded, ${String(stale.length)} stale`
  + `${surface === undefined ? ' (no record yet)' : ` (recorded against ${surface.base})`}\n`,
)
if (unrecorded.length > 0 || stale.length > 0 || surface === undefined || base !== surface.base) {
  process.stdout.write('verify-upstream-surface: review the list, then re-run with --write\n')
  process.exitCode = 1
}
