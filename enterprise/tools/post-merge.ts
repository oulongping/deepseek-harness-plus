/**
 * Report what an upstream merge changed inside the trees this distribution keeps
 * through `merge=ours`, then ask the drift gates whether the records still match.
 *
 * A protected tree never reports a conflict: git silently keeps this
 * distribution's copy of a file upstream also changed. Under `snapshots/`,
 * `tests/expected/`, or a generated document that silence hides an upstream
 * change instead of showing it, which is worse than a conflict. This tool turns
 * the silence into a review list and names the regeneration command for each
 * entry. Protected-tree drift keeps the check failing until the operator
 * confirms the review with `--accept-protected`, which commits a record under
 * `enterprise/merge-reviews/` so CI and other clones can audit the review.
 *
 * The report compares the merged result with the upstream parent (`HEAD^2`), not
 * with the pre-merge commit: a path upstream changed and the merge left as
 * upstream's copy needs no review, while a path the merge silently kept local
 * differs from the upstream parent and does.
 *
 * The remaining silence is semantic: this distribution edits the internals of
 * upstream packages, so an upstream refactor can merge cleanly and still drop a
 * policy the fork enforces. When the merge touches one of those packages, their
 * contract specs decide that question instead of a reviewer's memory. Every
 * production package the fork changed must carry a guard or an explicit
 * exemption, so an upstream refactor cannot reach an unguarded private patch;
 * the report checks both the packages upstream touched in this merge and the
 * packages that currently differ from upstream. Recorded-session scenarios
 * registered on a guarded patch replay with those specs, and the report runs the
 * repository-reference gate the docs checks use. A locally kept manifest whose
 * only upstream change is `version` is verified automatically once the merged
 * copy carries the upstream value.
 *
 * The merge drivers `.gitattributes` names are clone-local git configuration;
 * a clone without them would resolve protected files with a text merge, so this
 * report fails until `setup-git.mjs` has configured both.
 *
 * Reports only. Regeneration stays a deliberate step, because rewriting tracked
 * files from a merge hook would dirty a tree that may still be under resolution.
 *
 * Usage:
 *   pnpm enterprise post-merge [--merge <ref>] [--base <ref>] [--accept-protected] [--keep <path>=<reason>] [--skip-deploy-check] [--hook]
 *
 * `--merge` names the merge commit to report on. Without it the report uses
 * `HEAD` when it is a merge commit and otherwise the most recent first-parent
 * merge, so the report can be re-run after the reconciled artifacts land in a
 * follow-up commit. Without `--base` the baseline is that merge's first parent;
 * `ORIG_HEAD` does not serve that purpose: it survives the merge and would
 * report an older one. `--accept-protected` writes the committed review record
 * for that merge commit; it is ignored when any other gate fails. Manual-review
 * groups with a mechanical refresh command (`reviewMode: 'regenerate'`) record
 * whether each held path changed from the pre-merge copy; a path that still
 * matches it needs an explicit `--keep <path>=<reason>` because it was not
 * regenerated. Upstream-added protected files enter the record only when they
 * carry the upstream product name; the rest stay informational.
 * `--skip-deploy-check` omits the deployment-row gate that needs
 * `auth-service/.env`, for CI clones without deployment secrets. `--hook`
 * skips the report when `pnpm enterprise merge` owns the pending merge, because
 * reconciliation runs the report itself after the merge commit exists.
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { pnpmInvocation } from '../../scripts/pnpm-invocation.ts'
import {
  GUARDED_PATCHES,
  MERGE_DRIVERS,
  PROTECTED_GROUPS,
  guardedSnapshots,
  guardedSpecs,
  isManagedSurfacePath,
  isPrivateOwnedPath,
  isProtectedPath,
  matchesProtectedPattern,
  mergeReviewMatches,
  mergeReviewPath,
  packageIsGuarded,
  parseMergeReview,
  productionPackageKey,
  protectedGroupFor,
  serializeMergeReview,
  tsconfigUpstreamDriftErrors,
  unguardedProductionPackages,
  versionOnlyManifestResolution,
  type BrandManifest,
  type MergeReviewRecord,
  type ProtectedDisposition,
} from './merge-policy.ts'

const root = resolve(import.meta.dirname, '../..')
const TSX = 'node_modules/.bin/tsx'

/** Brand-only files whose fork change the merge=brand driver reproduces, so they need no contract spec. */
const BRAND_MANIFEST = JSON.parse(
  readFileSync(join(import.meta.dirname, 'brand-files.json'), 'utf8'),
) as BrandManifest
const BRAND_ONLY_PATHS = new Set(BRAND_MANIFEST.merge)
const BRAND_KNOWN_PATHS = new Set([
  ...BRAND_MANIFEST.rebrand,
  ...BRAND_MANIFEST.merge,
  ...BRAND_MANIFEST.review,
  ...(BRAND_MANIFEST.mixed ?? []),
  ...(BRAND_MANIFEST.keepUpstreamName ?? []),
])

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
 * @param args - command-line arguments after the script path.
 * @param name - repeatable option name to read.
 * @returns every value supplied for that option, in order.
 */
function optionValues(args: readonly string[], name: string): string[] {
  const values: string[] = []
  for (let index = 0; index < args.length; index++) {
    if (args[index] !== name) continue
    const value = args[index + 1]
    if (value !== undefined) values.push(value)
    index++
  }
  return values
}

/**
 * @param args - git arguments.
 * @returns non-empty standard output lines, or an empty list when git exits non-zero.
 */
function gitOrEmpty(...args: readonly string[]): string[] {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim().split('\n').filter(Boolean)
  } catch (error) {
    // A missing ref is a normal answer here, not a failure: ORIG_HEAD is absent
    // outside `git merge` and `HEAD^1` outside a merge commit.
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw error
    return []
  }
}

/**
 * @param bin - repository-relative executable path.
 * @param binArgs - its arguments.
 * @returns whether it exited zero, with its output forwarded.
 */
function run(bin: string, binArgs: readonly string[]): boolean {
  try {
    process.stdout.write(execFileSync(bin, binArgs, {
      cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    }))
    return true
  } catch (error) {
    const failed = error as { readonly stdout?: string, readonly stderr?: string }
    process.stdout.write(failed.stdout ?? '')
    process.stderr.write(failed.stderr ?? '')
    return false
  }
}

/**
 * @param script - repository-relative tool path.
 * @param args - tool arguments.
 * @returns whether the tool exited zero.
 */
function gate(script: string, args: readonly string[]): boolean {
  return run(TSX, [script, ...args])
}

/**
 * @param ref - commit-ish to read.
 * @param path - repository-relative file path.
 * @returns file content at the commit, or undefined when the path is absent there.
 */
function gitFileAt(ref: string, path: string): string | undefined {
  try {
    return execFileSync('git', ['show', `${ref}:${path}`], { cwd: root, encoding: 'utf8' })
  } catch (error) {
    // A path absent from a merge stage cannot be a version-only manifest change.
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw error
    return undefined
  }
}

/**
 * @param path - repository-relative path.
 * @returns whether upstream only changed this manifest's version and the merged copy carries it.
 */
function versionOnlyResolvedManifest(path: string): boolean {
  if (path !== 'package.json' && !path.endsWith('/package.json')) return false
  let merged: string
  try {
    merged = readFileSync(join(root, path), 'utf8')
  } catch (error) {
    // A manifest absent from the merged working tree stays in the manual review list.
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
  return versionOnlyManifestResolution(gitFileAt(mergeBase, path), gitFileAt(upstream, path), merged)
}

/**
 * @returns driver configuration errors; empty when this clone has both drivers.
 */
function driverConfigErrors(): string[] {
  return MERGE_DRIVERS
    .filter(([key, value]) => gitOrEmpty('config', '--local', '--get', key)[0] !== value)
    .map(([key]) => `merge driver ${key} is not configured; run \`node enterprise/tools/setup-git.mjs\` before merging`)
}

/**
 * @param ref - commit-ish named on the command line or defaulted to HEAD.
 * @returns the ref itself when it is a merge commit, otherwise the latest first-parent merge commit.
 */
function resolveMergeRef(ref: string): string | undefined {
  const [line = ''] = gitOrEmpty('rev-list', '--parents', '-n', '1', ref)
  if (line.split(' ').length >= 3) return ref
  return gitOrEmpty('rev-list', '--first-parent', '--merges', '-n', '1', ref)[0]
}

/**
 * @param commit - upstream commit id.
 * @returns its exact `dsh-v*` release tag when one points at it, otherwise the commit id.
 */
function upstreamRefFor(commit: string): string {
  try {
    return execFileSync('git', ['describe', '--tags', '--exact-match', '--match', 'dsh-v*', commit], {
      cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch (error) {
    // An upstream branch tip without a release tag records its commit id instead.
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw error
    return commit
  }
}

const args = process.argv.slice(2)
const explicitBase = option(args, '--base')
const explicitMerge = option(args, '--merge')
const acceptProtected = args.includes('--accept-protected')
const skipDeployCheck = args.includes('--skip-deploy-check')
const hookInvocation = args.includes('--hook')
const keepReasons = new Map<string, string>()
for (const raw of optionValues(args, '--keep')) {
  const separator = raw.indexOf('=')
  if (separator <= 0 || raw.slice(separator + 1).trim() === '') {
    process.stderr.write('enterprise:post-merge: --keep requires <path>=<reason>\n')
    process.exit(2)
  }
  keepReasons.set(raw.slice(0, separator), raw.slice(separator + 1).trim())
}
if (hookInvocation && explicitMerge === undefined) {
  const statePath = resolve(root, gitOrEmpty('rev-parse', '--git-path', 'ENTERPRISE_MERGE_STATE')[0] ?? '.git/ENTERPRISE_MERGE_STATE')
  if (existsSync(statePath)) {
    process.stdout.write('enterprise:post-merge: skipped while `pnpm enterprise merge` owns this merge; reconciliation runs the report after commit\n')
    process.exit(0)
  }
}
const requestedRef = explicitMerge ?? 'HEAD'
const mergeRef = explicitMerge === undefined ? (resolveMergeRef(requestedRef) ?? requestedRef) : requestedRef
if (explicitMerge === undefined && mergeRef !== requestedRef) {
  process.stdout.write(`enterprise:post-merge: HEAD is not a merge commit; reporting on ${mergeRef}\n`)
}

const [headLine = ''] = gitOrEmpty('rev-list', '--parents', '-n', '1', mergeRef)
const [, ...parents] = headLine.split(' ')

if (parents.length < 2) {
  process.stderr.write(`enterprise:post-merge: ${mergeRef} is not a merge commit; pass --merge <merge-commit>\n`)
  process.exit(2)
}

const mergeCommit = gitOrEmpty('rev-parse', mergeRef)[0]
const preMerge = explicitBase ?? (parents[0] as string)
const upstream = parents[1] as string
const [mergeBase] = gitOrEmpty('merge-base', preMerge, upstream)

if (mergeBase === undefined) {
  process.stderr.write(`enterprise:post-merge: no merge base between ${preMerge} and ${upstream}\n`)
  process.exit(2)
}

const upstreamChanged = gitOrEmpty('diff', '--name-only', '--diff-filter=ACDMR', `${mergeBase}..${upstream}`)
const upstreamAdded = gitOrEmpty('diff', '--name-only', '--diff-filter=A', `${mergeBase}..${upstream}`)
const forkChanged = new Set(gitOrEmpty('diff', '--name-only', '--diff-filter=ACDMR', `${mergeBase}..${preMerge}`))
const differsFromUpstream = new Set(
  gitOrEmpty('diff', '--name-only', '--diff-filter=ACDMR', `${upstream}..${mergeRef}`),
)

process.stdout.write(
  `enterprise:post-merge: upstream changed ${String(upstreamChanged.length)} path(s) since ${mergeBase}; `
  + `${String(differsFromUpstream.size)} path(s) differ from upstream after ${mergeRef}\n`,
)

const driverErrors = driverConfigErrors()
for (const error of driverErrors) process.stdout.write(`FAIL ${error}\n`)

const heldProtectedPaths: string[] = []
const addedProtectedPaths: string[] = []
const gateProtectedPaths: string[] = []
const heldDispositions: Record<string, ProtectedDisposition['status']> = {}

/**
 * @param path - protected path.
 * @returns whether the merged working-tree copy differs from the pre-merge copy.
 */
function heldDisposition(path: string): ProtectedDisposition['status'] {
  let current: string | undefined
  try {
    current = readFileSync(join(root, path), 'utf8')
  } catch (error) {
    // A deleted path has no text content; compare the deletion against the pre-merge copy.
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    current = undefined
  }
  return current === gitFileAt(preMerge, path) ? 'kept' : 'regenerated'
}

/**
 * @param path - repository-relative path of a reviewed protected file.
 * @returns SHA-256 of the current working-tree content, or a deletion marker when the path is absent.
 */
function reviewedContentDigest(path: string): string {
  try {
    return createHash('sha256').update(readFileSync(join(root, path))).digest('hex')
  } catch (error) {
    // A deleted path has no content to hash; the marker keeps the reviewed path attributable.
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    return 'deleted'
  }
}

/**
 * @param path - protected path upstream changed.
 * @returns added/removed line counts of the fork copy against the upstream parent.
 */
function upstreamDiffSummary(path: string): string {
  try {
    const [line = ''] = execFileSync('git', ['diff', '--numstat', upstream, '--', path], {
      cwd: root, encoding: 'utf8',
    }).trim().split('\n')
    const [added, removed] = line.split('\t')
    if (added === undefined || removed === undefined) return 'differs from upstream'
    return `+${added} -${removed} vs upstream`
  } catch (error) {
    // A binary path or path the merge removed has no numstat line.
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw error
    return 'differs from upstream'
  }
}

for (const group of PROTECTED_GROUPS) {
  const matches = (path: string): boolean => group.patterns.some(pattern => matchesProtectedPattern(pattern, path))
  const held = upstreamChanged.filter(path => matches(path) && differsFromUpstream.has(path))
  const heldSet = new Set(held)
  const added = upstreamAdded.filter(path => matches(path) && !heldSet.has(path) && !differsFromUpstream.has(path))
  if (held.length === 0 && added.length === 0) continue
  const manual = group.verification === 'review'
  if (manual) {
    heldProtectedPaths.push(...held)
    addedProtectedPaths.push(...added)
    for (const path of held) heldDispositions[path] = heldDisposition(path)
  } else {
    gateProtectedPaths.push(...held, ...added)
  }
  const kind = manual ? 'manual review' : 'verified by gates'
  if (held.length > 0) {
    process.stdout.write(`\nprotected paths differing from upstream (${kind}, ${String(held.length)}):\n`)
    for (const path of held) {
      const summary = manual ? ` (${upstreamDiffSummary(path)}, ${heldDispositions[path] ?? 'kept'})` : ''
      process.stdout.write(`  ${path}${summary}\n`)
    }
    process.stdout.write(`  -> ${group.regenerate}\n`)
  }
  if (added.length > 0 && !manual) {
    process.stdout.write(`\nprotected paths added upstream (${kind}, ${String(added.length)}):\n`)
    for (const path of added) process.stdout.write(`  ${path}\n`)
    process.stdout.write(`  -> confirm the new path needs no branding or regeneration; ${group.regenerate}\n`)
  }
}
gateProtectedPaths.sort()
if (gateProtectedPaths.length > 0) {
  process.stdout.write(
    `\nprotected paths verified by generator gates (${String(gateProtectedPaths.length)}): `
    + 'no manual review record is required once the gates pass\n',
  )
}

const addedNeedingReview = new Set<string>()
for (const path of addedProtectedPaths) {
  let content: string | undefined
  try {
    content = readFileSync(join(root, path), 'utf8')
  } catch (error) {
    // A binary or removed added path has no text to scan for the upstream product name.
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    continue
  }
  if (/DeepSeek Harness(?! Plus)/u.test(content)) addedNeedingReview.add(path)
}
const addedInformational = addedProtectedPaths.filter(path => !addedNeedingReview.has(path))
const protectedPaths = [...heldProtectedPaths, ...addedNeedingReview].sort()
const reviewRequired = protectedPaths.length > 0
if (addedNeedingReview.size > 0) {
  process.stdout.write(`\nprotected paths added upstream carrying the upstream product name (manual review, ${String(addedNeedingReview.size)}):\n`)
  for (const path of [...addedNeedingReview].sort()) process.stdout.write(`  ${path}\n`)
  process.stdout.write('  -> regenerate or confirm the new file keeps the upstream product name, then record the review\n')
}
if (addedInformational.length > 0) {
  process.stdout.write(
    `\nprotected paths added upstream without the upstream product name (informational, ${String(addedInformational.length)}): `
    + 'no manual review record entry is required\n',
  )
}

const resolvedLocally = upstreamChanged.filter(path => (
  forkChanged.has(path) && !isManagedSurfacePath(path, BRAND_MANIFEST) && differsFromUpstream.has(path)
))
const versionOnlyResolved = resolvedLocally.filter(versionOnlyResolvedManifest)
const unresolvedLocally = resolvedLocally.filter(path => !versionOnlyResolved.includes(path))
if (versionOnlyResolved.length > 0) {
  process.stdout.write(`\nresolved locally with upstream version verified (${String(versionOnlyResolved.length)}):\n`)
  for (const path of versionOnlyResolved) process.stdout.write(`  ${path} (version-only upstream change)\n`)
}
if (unresolvedLocally.length > 0) {
  process.stdout.write(`\nresolved locally rather than taking upstream — review (${String(unresolvedLocally.length)}):\n`)
  for (const path of unresolvedLocally) process.stdout.write(`  ${path}\n`)
}

const newBrandCandidates: string[] = []
for (const path of upstreamChanged) {
  if (BRAND_KNOWN_PATHS.has(path) || isProtectedPath(path)) continue
  let diff: string
  try {
    diff = execFileSync('git', [
      'diff', '--no-color', '--unified=0', '--diff-filter=ACMR', `${mergeBase}..${upstream}`, '--', path,
    ], {
      cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    })
  } catch (error) {
    // A binary or removed path has no text lines to scan for product names.
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw error
    continue
  }
  const addedLines = diff.split('\n').filter(line => line.startsWith('+') && !line.startsWith('+++'))
  if (addedLines.some(line => /DeepSeek Harness(?! Plus)/u.test(line))) newBrandCandidates.push(path)
}
if (newBrandCandidates.length > 0) {
  process.stdout.write(`\nupstream path(s) introducing the upstream product name (${String(newBrandCandidates.length)}):\n`)
  for (const path of newBrandCandidates) process.stdout.write(`  ${path}\n`)
  process.stdout.write('  Add each to brand-files.json, or list it under keepUpstreamName when this distribution keeps the upstream name there.\n')
  process.stdout.write('FAIL upstream changes introduce the upstream product name in files the brand manifest does not own\n')
}

const reviewRecordPath = mergeCommit === undefined ? undefined : resolve(root, mergeReviewPath(mergeCommit))
let reviewRecord: MergeReviewRecord | undefined
let reviewRecordMalformed = false
if (reviewRecordPath !== undefined && existsSync(reviewRecordPath)) {
  reviewRecord = parseMergeReview(readFileSync(reviewRecordPath, 'utf8'))
  if (reviewRecord === undefined) {
    reviewRecordMalformed = true
    process.stdout.write(`\nFAIL review record ${mergeReviewPath(mergeCommit ?? '')} is malformed\n`)
  }
}
const protectedDigests = Object.fromEntries(protectedPaths.map(path => [path, reviewedContentDigest(path)]))
const refreshHeldPaths = heldProtectedPaths.filter(path => protectedGroupFor(path)?.reviewMode === 'regenerate')
const keptRefreshPaths = refreshHeldPaths.filter(path => heldDispositions[path] === 'kept')
const keptReasons: Record<string, string> = {}
for (const path of keptRefreshPaths) {
  const reason = keepReasons.get(path)
  if (reason !== undefined) keptReasons[path] = reason
}
const dispositionErrors: string[] = []
if (reviewRecord?.protectedDispositions !== undefined) {
  for (const path of heldProtectedPaths) {
    const disposition = reviewRecord.protectedDispositions[path]
    if (disposition === undefined) {
      dispositionErrors.push(`review record has no disposition for held path ${path}`)
      continue
    }
    if (protectedGroupFor(path)?.reviewMode === 'regenerate'
      && disposition.status === 'kept'
      && (disposition.reason === undefined || disposition.reason.trim() === '')) {
      dispositionErrors.push(`review record keeps ${path} without a reason; regenerate it or record --keep ${path}=<reason>`)
    }
  }
}
for (const error of dispositionErrors) process.stdout.write(`FAIL ${error}\n`)
const acceptedProtected = mergeCommit !== undefined && mergeReviewMatches(reviewRecord, {
  merge: mergeCommit,
  upstreamCommit: upstream,
  protectedPaths,
  protectedDigests,
})

if (reviewRequired) {
  if (acceptedProtected) {
    process.stdout.write(`\nProtected paths were reviewed for ${mergeCommit ?? mergeRef} in ${mergeReviewPath(mergeCommit ?? '')}.\n`)
  } else {
    process.stdout.write('\nReview the list above: regenerate or verify each path against the merged sources.\n')
  }
}

const forkKeys = new Set<string>()
for (const path of forkChanged) {
  if (BRAND_ONLY_PATHS.has(path)) continue
  const key = productionPackageKey(path)
  if (key !== undefined) forkKeys.add(key)
}
const upstreamKeys = new Set<string>()
for (const path of upstreamChanged) {
  const key = productionPackageKey(path)
  if (key !== undefined) upstreamKeys.add(key)
}
const unguardedKeys = [...forkKeys].filter(key => upstreamKeys.has(key) && !packageIsGuarded(key)).sort()

const gates = [
  ['brand keeps the upstream name out of shipped strings', 'enterprise/tools/apply-brand.ts', ['--check']],
  ...skipDeployCheck
    ? []
    : [['deployment rows match auth-service/.env', 'enterprise/tools/render-deployment.ts', ['--check']] as const],
  ['merge policy matches .gitattributes and the brand manifest', 'enterprise/tools/verify-merge-policy.ts', []],
  ['package family versions match the root release', 'enterprise/tools/sync-private-versions.ts', ['--check']],
  ['the fork touches no unrecorded upstream path', 'enterprise/tools/verify-upstream-surface.ts', []],
  ['tsconfig package aliases are fresh', 'scripts/gen-tsconfig-paths.ts', ['--check']],
  ['generated client catalog is fresh', 'scripts/gen-client-catalog.ts', ['--check']],
  ['package plugin reference is fresh', 'scripts/gen-plugin-packages.ts', ['--check']],
  ['Cordis catalog and API pages are fresh', 'scripts/gen-cordis-catalog.ts', ['--check']],
  ['config catalog pair is fresh', 'scripts/gen-config-catalog.ts', ['--check']],
  ['graph documentation is fresh', 'scripts/gen-doc-graphs.ts', ['--check']],
  ['tool catalog is fresh', 'scripts/gen-tool-catalog.ts', ['--check']],
  ['bilingual pairing records match the merged prose', 'scripts/verify-translation-pairing.ts', []],
  ['workspace constraints cover private packages', 'scripts/check-workspace-constraints.ts', []],
  ['package README model-experience contract covers private packages', 'scripts/verify-package-readme-model-experience.ts', []],
  ['maintained files carry no prohibited repository references', 'scripts/verify-repository-references.ts', []],
] as const

if (skipDeployCheck) {
  process.stdout.write('\nskip deployment rows match auth-service/.env (--skip-deploy-check)\n')
}

const fileAtCommit = (ref: string, path: string): string =>
  execFileSync('git', ['show', `${ref}:${path}`], { cwd: root, encoding: 'utf8' })
const tsconfigDrift = tsconfigUpstreamDriftErrors({
  mergeBase: fileAtCommit(mergeBase, 'tsconfig.base.json'),
  upstream: fileAtCommit(upstream, 'tsconfig.base.json'),
  preMerge: fileAtCommit(preMerge, 'tsconfig.base.json'),
  merged: readFileSync(join(root, 'tsconfig.base.json'), 'utf8'),
})

process.stdout.write('\n')
let failed = driverErrors.length + (newBrandCandidates.length > 0 ? 1 : 0)
  + (reviewRecordMalformed ? 1 : 0) + (tsconfigDrift.errors.length > 0 ? 1 : 0)
  + dispositionErrors.length
for (const [label, script, scriptArgs] of gates) {
  const passed = gate(script, scriptArgs)
  process.stdout.write(`${passed ? 'ok  ' : 'FAIL'} ${label}\n`)
  if (!passed) failed++
}
for (const error of tsconfigDrift.errors) process.stdout.write(`FAIL ${error}\n`)

/** @param pnpmArgs - arguments for pnpm. @returns the invocation, falling back to PATH outside a pnpm script. */
function pnpmCommandFor(pnpmArgs: readonly string[]): { command: string, args: string[] } {
  try {
    return pnpmInvocation(pnpmArgs)
  } catch (error) {
    // Hooks and direct invocations may lack npm_execpath; the package manager is still on PATH.
    if (!(error instanceof Error) || !error.message.includes('npm_execpath')) throw error
    return { command: process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm', args: [...pnpmArgs] }
  }
}

const { command: pnpmCommand, args: pnpmArgs } = pnpmCommandFor(['install', '--frozen-lockfile', '--ignore-scripts'])
const lockPassed = run(pnpmCommand, pnpmArgs)
process.stdout.write(`${lockPassed ? 'ok  ' : 'FAIL'} pnpm-lock.yaml matches the merged workspace manifests\n`)
if (!lockPassed) failed++

for (const key of unguardedKeys) {
  process.stdout.write(`FAIL upstream touched fork-modified production package without a guard: ${key}\n`)
}
if (unguardedKeys.length > 0) {
  failed++
  process.stdout.write('  Add a GUARDED_PATCHES contract spec or a GUARD_EXEMPT_PACKAGES reason in enterprise/tools/merge-policy.ts.\n')
}

const staticUnguarded = unguardedProductionPackages(
  [...differsFromUpstream].filter(path => !isPrivateOwnedPath(path) && !isManagedSurfacePath(path, BRAND_MANIFEST)),
)
for (const key of staticUnguarded) {
  process.stdout.write(`FAIL fork-modified production package without a guard or exemption: ${key}\n`)
}
if (staticUnguarded.length > 0) {
  failed++
  process.stdout.write('  Add a GUARDED_PATCHES contract spec or a GUARD_EXEMPT_PACKAGES reason in enterprise/tools/merge-policy.ts.\n')
}

const specs = guardedSpecs()
// Vitest exits zero when an argument selects no file, so a spec this
// distribution no longer ships has to fail here instead of passing quietly.
const absent = specs.filter(spec => !existsSync(join(root, spec)))
if (absent.length > 0) {
  for (const spec of absent) process.stdout.write(`FAIL guarded spec is gone: ${spec}\n`)
  failed++
} else {
  const passed = run('node_modules/.bin/vitest', ['run', ...specs])
  for (const patch of GUARDED_PATCHES) {
    process.stdout.write(`${passed ? 'ok  ' : 'FAIL'} ${patch.guards}\n`)
  }
  if (!passed) {
    failed++
    process.stdout.write('  A guarded patch no longer behaves as this distribution requires; the specs above name it.\n')
  }
}

const snapshotScenarios = guardedSnapshots()
if (snapshotScenarios.length > 0) {
  const absentSnapshots = snapshotScenarios.filter(snapshot =>
    !existsSync(join(root, 'snapshots/session', snapshot.scenario)))
  for (const snapshot of absentSnapshots) {
    process.stdout.write(`FAIL guarded snapshot scenario is gone: snapshots/session/${snapshot.scenario}\n`)
  }
  if (absentSnapshots.length > 0) {
    failed++
  } else {
    const filter = snapshotScenarios
      .map(snapshot => snapshot.scenario.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'))
      .join('|')
    const passed = run('node_modules/.bin/vitest', [
      'run', '--config', 'vitest.snapshot.config.ts', '-t', filter,
    ])
    process.stdout.write(`${passed ? 'ok  ' : 'FAIL'} guarded snapshot scenarios replay: `
      + `${snapshotScenarios.map(snapshot => snapshot.scenario).join(', ')}\n`)
    if (!passed) {
      failed++
      process.stdout.write('  A guarded recorded-session expectation no longer matches the merged sources; refresh the scenario and review the diff.\n')
    }
  }
}

if (reviewRequired && !acceptedProtected && !acceptProtected) {
  process.stdout.write('\nFAIL protected paths differ from upstream and have not been reviewed for this merge commit.\n')
  process.stdout.write('  Regenerate what the list names, then rerun with --accept-protected.\n')
  failed++
}

if (acceptProtected && failed === 0 && mergeCommit !== undefined) {
  if (protectedPaths.length > 0) {
    if (reviewRecordPath === undefined) throw new Error('enterprise:post-merge: review record path is missing')
    const missingReasons = keptRefreshPaths.filter(path => keptReasons[path] === undefined)
    if (missingReasons.length > 0) {
      process.stdout.write(
        '\nFAIL protected refresh paths still equal the pre-merge copy; '
        + 'run `pnpm enterprise protected:refresh`, or record an explicit reason with --keep <path>=<reason>:\n',
      )
      for (const path of missingReasons) process.stdout.write(`  ${path}\n`)
      failed++
    } else {
      const dispositions: Record<string, ProtectedDisposition> = {}
      for (const path of heldProtectedPaths) {
        const status = heldDispositions[path] ?? 'kept'
        const reason = keptReasons[path]
        dispositions[path] = reason === undefined ? { status } : { status, reason }
      }
      const upstreamRef = upstreamRefFor(upstream)
      const record: MergeReviewRecord = {
        merge: mergeCommit,
        upstream: upstreamRef,
        upstreamCommit: upstream,
        protectedPaths,
        protectedDigests,
        protectedDispositions: dispositions,
      }
      mkdirSync(dirname(reviewRecordPath), { recursive: true })
      writeFileSync(reviewRecordPath, serializeMergeReview(record))
      process.stdout.write(
        `\nok   protected path review recorded in ${mergeReviewPath(mergeCommit)} `
        + `(${String(heldProtectedPaths.length)} held, ${String(addedNeedingReview.size)} added)\n`,
      )
    }
  } else {
    process.stdout.write('\nok   no protected path needs manual review; no review record is needed\n')
  }
}

process.exitCode = failed === 0 ? 0 : 1
