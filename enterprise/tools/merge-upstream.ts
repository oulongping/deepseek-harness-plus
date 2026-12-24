/**
 * Run an upstream merge in the one order the private fork's merge policy expects.
 *
 * The start phase checks the clean tree, confirms the `merge=ours` and
 * `merge=brand` drivers from `postinstall`, derives the release branch name,
 * refuses a stale enterprise branch or an upstream `master` ref, records the
 * upstream ref and commit in this clone's git directory, and runs a local
 * `git merge --no-ff` whose message names the upstream ref. When conflicts stop
 * the merge, resolve them, stage them, and commit the merge; `--continue` then
 * verifies the merge commit (or the reconciliation commit on top of it) and
 * runs the same reconciliation as a clean merge.
 *
 * Reconciliation runs `apply-brand`, then `enterprise:reconcile`, which updates
 * versions and the lockfile, regenerates catalogs and documentation, records the
 * merged upstream ref on the upstream-surface record, and runs the post-merge
 * gates. When the gates stop on protected paths that need review, finish that
 * review, record it with `enterprise:post-merge --accept-protected`, and rerun
 * `--continue`.
 *
 * Usage:
 *   pnpm enterprise merge <upstream-ref> [--branch <name>] [--dry-run]
 *   pnpm enterprise merge --continue [--merge <ref>]
 *
 * `--dry-run` validates the branch and ref, then uses `git merge-tree` to
 * report predicted conflicts, protected paths, and guarded packages without
 * switching branches or touching the worktree.
 *
 * `<upstream-ref>` is a tag such as `dsh-v0.3.0-rc.5`, or an upstream branch ref
 * with `--branch <name>`. `--merge` names the merge commit (or the
 * reconciliation commit on top of it) to continue on; the default `HEAD`
 * locates the merge commit when `HEAD` is a reconciliation commit.
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pnpmInvocation } from '../../scripts/pnpm-invocation.ts'
import {
  GUARDED_PATCHES,
  MERGE_DRIVERS,
  PROTECTED_GROUPS,
  branchStartErrors,
  deriveBranchName,
  isProtectedPath,
  matchesProtectedPattern,
} from './merge-policy.ts'

const root = resolve(import.meta.dirname, '../..')

/** Recorded state for a merge waiting on conflict resolution or reconciliation. */
interface MergeState {
  /** Upstream ref the merge names in reports and the surface record. */
  readonly ref: string
  /** Commit id the upstream ref resolved to before merging. */
  readonly commit: string
  /** Enterprise branch the merge runs on. */
  readonly branch: string
}

/** Recorded fork surface read for the branch-start check. */
interface SurfaceRecord {
  /** Merged upstream ref, present once a merge recorded it; untagged refs also pin the resolved commit. */
  readonly upstream?: { readonly ref?: string, readonly commit?: string }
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
 * @param gitArgs - git arguments run from the repository root.
 * @returns trimmed standard output.
 */
function git(gitArgs: readonly string[]): string {
  return execFileSync('git', gitArgs, { cwd: root, encoding: 'utf8' }).trim()
}

/**
 * @param gitArgs - git arguments run from the repository root.
 * @returns trimmed standard output, or undefined when git exits non-zero.
 */
function tryGit(gitArgs: readonly string[]): string | undefined {
  try {
    return execFileSync('git', gitArgs, {
      cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch (error) {
    // Probes such as config lookup and ref existence treat a non-zero exit as absence.
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw error
    return undefined
  }
}

/**
 * @param command - executable to run.
 * @param commandArgs - arguments passed to the executable.
 * @returns the exit status, with output streamed to this terminal.
 */
function run(command: string, commandArgs: readonly string[]): number {
  const result = spawnSync(command, commandArgs, { cwd: root, stdio: 'inherit' })
  if (result.error !== undefined) throw result.error
  return result.status ?? 1
}

/**
 * @param pnpmArgs - arguments for pnpm.
 * @returns the pnpm invocation, falling back to PATH when npm_execpath is absent.
 */
function pnpmCommandFor(pnpmArgs: readonly string[]): { command: string, args: string[] } {
  try {
    return pnpmInvocation(pnpmArgs)
  } catch (error) {
    // Direct script runs outside `pnpm run` do not carry npm_execpath.
    if (!(error instanceof Error) || !error.message.includes('npm_execpath')) throw error
    return { command: process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm', args: [...pnpmArgs] }
  }
}

/**
 * @returns path of the merge state file inside this clone's git directory.
 */
function stateFile(): string {
  const gitPath = tryGit(['rev-parse', '--git-path', 'ENTERPRISE_MERGE_STATE']) ?? '.git/ENTERPRISE_MERGE_STATE'
  return resolve(root, gitPath)
}

/**
 * @returns the recorded merge state, or undefined when no merge is pending.
 */
function readState(): MergeState | undefined {
  const file = stateFile()
  if (!existsSync(file)) return undefined
  return JSON.parse(readFileSync(file, 'utf8')) as MergeState
}

/**
 * @returns the recorded fork surface, or undefined when the record is absent.
 */
function readSurface(): SurfaceRecord | undefined {
  try {
    return JSON.parse(
      readFileSync(join(import.meta.dirname, 'upstream-surface.json'), 'utf8'),
    ) as SurfaceRecord
  } catch (error) {
    // A missing record is reported by the branch check as "no recorded base".
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    return undefined
  }
}

/**
 * @param currentBranch - branch currently checked out.
 * @param targetBranch - branch the merge runs on.
 * @returns enterprise branches that strictly descend from the current branch.
 */
function newerEnterpriseBranches(currentBranch: string, targetBranch: string): string[] {
  const raw = tryGit([
    'for-each-ref', '--format=%(refname:short)', 'refs/heads', 'refs/remotes/origin',
  ]) ?? ''
  const names = new Set<string>()
  for (const line of raw.split('\n').filter(Boolean)) {
    const name = line.replace(/^origin\//u, '')
    if (name === currentBranch || name === targetBranch) continue
    if (name !== 'enterprise' && !name.startsWith('enterprise-')) continue
    names.add(name)
  }
  const newer: string[] = []
  for (const name of names) {
    const ref = tryGit(['rev-parse', '--verify', `refs/heads/${name}`]) !== undefined
      ? `refs/heads/${name}`
      : `refs/remotes/origin/${name}`
    if (tryGit(['merge-base', '--is-ancestor', 'HEAD', ref]) === undefined) continue
    if (tryGit(['merge-base', '--is-ancestor', ref, 'HEAD']) !== undefined) continue
    newer.push(name)
  }
  return newer.sort()
}

/**
 * Ensure this clone has the merge drivers `.gitattributes` names.
 * @returns nothing; exits the process with guidance when setup cannot configure them.
 */
function ensureDrivers(): void {
  const missing = (): readonly string[] => MERGE_DRIVERS
    .filter(([key, value]) => tryGit(['config', '--local', '--get', key]) !== value)
    .map(([key]) => key)
  if (missing().length === 0) return
  process.stdout.write('enterprise:merge: configuring merge drivers through setup-git\n')
  if (run(process.execPath, [join(root, 'enterprise/tools/setup-git.mjs')]) !== 0) {
    process.stderr.write('enterprise:merge: setup-git failed; fix it before merging\n')
    process.exit(1)
  }
  const remaining = missing()
  if (remaining.length > 0) {
    process.stderr.write(`enterprise:merge: merge driver configuration is still missing: ${remaining.join(', ')}\n`)
    process.exit(1)
  }
}

/**
 * @param upstreamRef - upstream ref being merged.
 * @param commit - resolved upstream commit.
 * @param branch - enterprise branch the merge would run on.
 * @returns nothing; prints predicted conflicts and affected guards without touching the worktree.
 */
function previewMerge(upstreamRef: string, commit: string, branch: string): void {
  const mergeBase = tryGit(['merge-base', 'HEAD', commit])
  const upstreamChanged = mergeBase === undefined
    ? []
    : (tryGit(['diff', '--name-only', '--diff-filter=ACDMR', `${mergeBase}..${commit}`]) ?? '').split('\n').filter(Boolean)
  const upstreamAdded = new Set(mergeBase === undefined
    ? []
    : (tryGit(['diff', '--name-only', '--diff-filter=A', `${mergeBase}..${commit}`]) ?? '').split('\n').filter(Boolean))
  const forkChanged = new Set(mergeBase === undefined
    ? []
    : (tryGit(['diff', '--name-only', '--diff-filter=ACDMR', `${mergeBase}..HEAD`]) ?? '').split('\n').filter(Boolean))
  const protectedTouched = upstreamChanged.filter(path => isProtectedPath(path))
  const guardedTouched = GUARDED_PATCHES.filter(patch => upstreamChanged.some(path => path.startsWith(patch.package)))
  process.stdout.write(
    `enterprise:merge: dry-run ${upstreamRef} (${commit}) into ${branch}: `
    + `${String(upstreamChanged.length)} upstream path(s), ${String(protectedTouched.length)} protected, `
    + `${String(guardedTouched.length)} guarded package(s)\n`,
  )
  if (protectedTouched.length > 0) {
    process.stdout.write('\nprotected paths upstream touched (kept locally when the fork also changed them, then reviewed):\n')
    for (const group of PROTECTED_GROUPS) {
      const matched = protectedTouched.filter(path => group.patterns.some(pattern => matchesProtectedPattern(pattern, path)))
      if (matched.length === 0) continue
      const held = matched.filter(path => forkChanged.has(path))
      const added = matched.filter(path => !forkChanged.has(path) && upstreamAdded.has(path))
      const kind = group.verification === 'review' ? 'review' : 'gate'
      process.stdout.write(`  [${kind}] ${String(matched.length)} path(s), ${String(held.length)} kept locally, ${String(added.length)} added upstream\n`)
      for (const path of held) process.stdout.write(`    kept: ${path}\n`)
      if (held.length > 0) process.stdout.write(`    -> ${group.regenerate}\n`)
    }
  }
  if (guardedTouched.length > 0) {
    process.stdout.write('\nguarded packages whose specs will run:\n')
    for (const patch of guardedTouched) process.stdout.write(`  ${patch.package} — ${patch.guards}\n`)
  }
  const result = spawnSync('git', ['merge-tree', '--write-tree', '--name-only', 'HEAD', commit], {
    cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
  })
  if (result.error !== undefined) throw result.error
  if (result.status !== 0 && result.status !== 1) {
    process.stdout.write(`\nenterprise:merge: git merge-tree could not preview conflicts (exit ${String(result.status ?? 1)})\n`)
    process.stdout.write(result.stderr)
    return
  }
  const [treeLine = '', ...rest] = result.stdout.split('\n')
  if (treeLine.trim() === '') {
    process.stdout.write('\nenterprise:merge: git merge-tree returned no preview output\n')
    return
  }
  if (result.status === 0) {
    process.stdout.write('\nenterprise:merge: dry-run found no merge conflicts\n')
    return
  }
  const blank = rest.indexOf('')
  const conflicts = (blank === -1 ? rest : rest.slice(0, blank)).filter(Boolean)
  process.stdout.write(`\nenterprise:merge: dry-run predicts ${String(conflicts.length)} conflict(s):\n`)
  for (const path of conflicts) process.stdout.write(`  ${path}\n`)
}

/**
 * @param state - pending merge state.
 * @param ref - commit-ish to inspect; its merge commit or a reconciliation commit on top of it.
 * @returns the merge commit whose second parent matches the recorded upstream commit, or undefined.
 */
function mergeCommitForState(state: MergeState, ref: string): string | undefined {
  const [line = ''] = git(['rev-list', '--parents', '-n', '1', ref]).split('\n')
  const parents = line.split(' ')
  if (parents.length >= 3 && parents[2] === state.commit) return parents[0]
  const latestMerge = tryGit(['rev-list', '--first-parent', '--merges', '-n', '1', ref])
  if (latestMerge === undefined || latestMerge === '') return undefined
  const [candidateLine = ''] = git(['rev-list', '--parents', '-n', '1', latestMerge]).split('\n')
  const candidateParents = candidateLine.split(' ')
  return candidateParents.length >= 3 && candidateParents[2] === state.commit ? latestMerge : undefined
}

/**
 * @param ref - commit-ish to inspect.
 * @returns merge state recovered from the latest first-parent merge message, or undefined.
 */
function stateFromMergeCommit(ref: string): MergeState | undefined {
  const merge = tryGit(['rev-list', '--first-parent', '--merges', '-n', '1', ref])
  if (merge === undefined || merge === '') return undefined
  const [subject = ''] = (tryGit(['log', '-1', '--format=%s', merge]) ?? '').split('\n')
  const match = /^Merge upstream (\S+) into (\S+)$/u.exec(subject)
  if (match === null) return undefined
  const parents = (tryGit(['rev-list', '--parents', '-n', '1', merge]) ?? '').split(' ')
  const commit = parents[2]
  if (commit === undefined) return undefined
  return { ref: match[1] as string, commit, branch: match[2] as string }
}

/**
 * @param args - command-line arguments after the script path.
 * @returns nothing; starts a merge and reconciles when it commits cleanly.
 */
function startMerge(args: readonly string[]): void {
  let upstreamRef: string | undefined
  for (let index = 0; index < args.length; index++) {
    const arg = args[index] as string
    if (arg === '--branch') {
      index++
      continue
    }
    if (arg.startsWith('--')) continue
    upstreamRef = arg
    break
  }
  if (upstreamRef === undefined) {
    process.stderr.write('usage: pnpm enterprise merge <upstream-ref> [--branch <name>]\n')
    process.exit(2)
  }
  if (existsSync(resolve(root, git(['rev-parse', '--git-path', 'MERGE_HEAD'])))) {
    process.stderr.write('enterprise:merge: a merge is already in progress; resolve it and commit before starting another\n')
    process.exit(2)
  }
  const pendingState = readState()
  if (pendingState !== undefined) {
    if (mergeCommitForState(pendingState, 'HEAD') !== undefined) {
      const surface = readSurface()
      const reconciled = surface?.upstream?.ref === pendingState.ref
        || surface?.upstream?.commit === pendingState.commit
      if (!reconciled) {
        process.stderr.write(`enterprise:merge: ${pendingState.ref} is merged but not reconciled; run --continue\n`)
        process.exit(2)
      }
    }
    rmSync(stateFile(), { force: true })
  }
  ensureDrivers()

  if (git(['status', '--porcelain']) !== '') {
    process.stderr.write('enterprise:merge: working tree is not clean; commit or stash changes first\n')
    process.exit(1)
  }

  const commit = tryGit(['rev-parse', '--verify', `${upstreamRef}^{commit}`])
  if (commit === undefined) {
    process.stderr.write(`enterprise:merge: cannot resolve upstream ref ${upstreamRef}\n`)
    process.exit(1)
  }

  const branchOption = option(args, '--branch')
  const branch = branchOption ?? deriveBranchName(upstreamRef)
  if (branch === undefined) {
    process.stderr.write(`enterprise:merge: cannot derive a branch name from ${upstreamRef}; pass --branch <name>\n`)
    process.exit(2)
  }
  const currentBranch = tryGit(['symbolic-ref', '--short', '-q', 'HEAD'])
  if (currentBranch === undefined) {
    process.stderr.write('enterprise:merge: HEAD is detached; switch to the previous enterprise branch first\n')
    process.exit(1)
  }
  const surface = readSurface()
  const recordedUpstreamRef = surface?.upstream?.ref
  const recordedUpstreamCommit = surface?.upstream?.commit
    ?? (recordedUpstreamRef !== undefined
      ? tryGit(['rev-parse', '--verify', `${recordedUpstreamRef}^{commit}`])
      : undefined)
  const headContainsRecordedUpstream = recordedUpstreamCommit === undefined
    || tryGit(['merge-base', '--is-ancestor', recordedUpstreamCommit, 'HEAD']) !== undefined
  const targetBranchExists = currentBranch !== branch
    && tryGit(['rev-parse', '--verify', `refs/heads/${branch}`]) !== undefined
  const targetBranchRemoteExists = currentBranch !== branch
    && tryGit(['rev-parse', '--verify', `refs/remotes/origin/${branch}`]) !== undefined
  const upstreamAlreadyMerged = currentBranch === branch
    && tryGit(['merge-base', '--is-ancestor', commit, 'HEAD']) !== undefined
  const startErrors = branchStartErrors({
    currentBranch,
    targetBranch: branch,
    targetBranchExists,
    targetBranchRemoteExists,
    upstreamRef,
    upstreamAlreadyMerged,
    surfaceRecorded: surface !== undefined,
    recordedUpstreamCommit,
    headContainsRecordedUpstream,
    newerEnterpriseBranches: newerEnterpriseBranches(currentBranch, branch),
  })
  if (startErrors.length > 0) {
    for (const error of startErrors) process.stderr.write(`enterprise:merge: ${error}\n`)
    process.exit(1)
  }

  if (args.includes('--dry-run')) {
    previewMerge(upstreamRef, commit, branch)
    process.exit(0)
  }

  if (currentBranch !== branch) {
    if (run('git', ['switch', '-c', branch]) !== 0) process.exit(1)
  }

  writeFileSync(
    stateFile(),
    `${JSON.stringify({ ref: upstreamRef, commit, branch } satisfies MergeState, null, 2)}\n`,
  )
  process.stdout.write(`enterprise:merge: merging ${upstreamRef} (${commit}) into ${branch}\n`)
  const status = run('git', ['merge', '--no-ff', '-m', `Merge upstream ${upstreamRef} into ${branch}`, commit])
  if (status !== 0) {
    const unmerged = (tryGit(['diff', '--name-only', '--diff-filter=U']) ?? '').split('\n').filter(Boolean)
    if (unmerged.length > 0) {
      process.stderr.write('\nenterprise:merge: conflicts in:\n')
      for (const path of unmerged) process.stderr.write(`  ${path}\n`)
      process.stderr.write('\nResolve them, run `git add`, commit the merge, then run `pnpm enterprise merge --continue`.\n')
    } else if (existsSync(resolve(root, git(['rev-parse', '--git-path', 'MERGE_HEAD'])))) {
      process.stderr.write('\nenterprise:merge: the merge is prepared but not committed; fix the reported hook or conflict, commit, then run --continue.\n')
    } else {
      rmSync(stateFile(), { force: true })
      process.stderr.write('\nenterprise:merge: git merge failed; nothing was committed.\n')
    }
    process.exit(status === 0 ? 1 : status)
  }
  finalize({ ref: upstreamRef, commit, branch }, 'HEAD')
}

/**
 * @param state - merge state recorded before the merge started.
 * @param mergeRef - commit-ish naming the merge commit to reconcile.
 * @returns nothing; exits the process with guidance on failure.
 */
function finalize(state: MergeState, mergeRef: string): void {
  const reconcileArgs = [
    'exec', 'tsx', 'enterprise/tools/reconcile-merge.ts',
    '--merge', mergeRef,
    '--upstream', state.ref,
  ]
  const reconcile = pnpmCommandFor(reconcileArgs)
  if (run(reconcile.command, reconcile.args) !== 0) {
    process.stderr.write(
      '\nenterprise:merge: reconciliation stopped. Regenerate and review what the report names,\n'
      + 'record the review with `pnpm enterprise post-merge --accept-protected`, then run `pnpm enterprise merge --continue`.\n',
    )
    process.exit(1)
  }
  rmSync(stateFile(), { force: true })
  process.stdout.write(
    `\nenterprise:merge: ${state.ref} merged into ${state.branch}; review and commit the reconciled artifacts.\n`,
  )
}

/**
 * @param args - command-line arguments after the script path.
 * @returns nothing; continues a pending merge after its merge commit exists.
 */
function continueMerge(args: readonly string[]): void {
  const state = readState() ?? stateFromMergeCommit('HEAD')
  if (state === undefined) {
    process.stderr.write('enterprise:merge: no pending merge state; start with `pnpm enterprise merge <upstream-ref>`\n')
    process.exit(2)
  }
  const unmerged = (tryGit(['diff', '--name-only', '--diff-filter=U']) ?? '').split('\n').filter(Boolean)
  if (unmerged.length > 0) {
    process.stderr.write(`enterprise:merge: resolve and stage conflicts first:\n${unmerged.map(path => `  ${path}\n`).join('')}`)
    process.exit(2)
  }
  if (existsSync(resolve(root, git(['rev-parse', '--git-path', 'MERGE_HEAD'])))) {
    process.stderr.write('enterprise:merge: commit the merge first (without --no-verify), then run --continue\n')
    process.exit(2)
  }
  const requestedRef = option(args, '--merge') ?? 'HEAD'
  const mergeRef = mergeCommitForState(state, requestedRef)
  if (mergeRef === undefined) {
    process.stderr.write(
      `enterprise:merge: no merge of ${state.ref} (${state.commit}) found at ${requestedRef}; commit the merge before continuing\n`,
    )
    process.exit(2)
  }
  finalize(state, mergeRef)
}

const args = process.argv.slice(2)
if (args.includes('--continue')) continueMerge(args)
else startMerge(args)
