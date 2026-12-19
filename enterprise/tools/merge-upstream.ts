/**
 * Run an upstream merge in the one order the private fork's merge policy expects.
 *
 * The start phase checks the clean tree, confirms the `merge=ours` and
 * `merge=brand` drivers from `postinstall`, derives the release branch name,
 * records the upstream ref and commit in this clone's git directory, and runs a
 * local `git merge --no-ff`. When conflicts stop the merge, resolve them, stage
 * them, and commit the merge; `--continue` then verifies the merge commit and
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
 *   pnpm run enterprise:merge <upstream-ref> [--branch <name>]
 *   pnpm run enterprise:merge --continue [--merge <ref>]
 *
 * `<upstream-ref>` is a tag such as `dsh-v0.3.0-rc.5`, or an upstream branch ref
 * with `--branch <name>`. `--merge` names the merge commit to continue on
 * (default `HEAD`).
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pnpmInvocation } from '../../scripts/pnpm-invocation.ts'

const root = resolve(import.meta.dirname, '../..')
const OURS_DRIVER = 'true'
const BRAND_DRIVER = 'node enterprise/tools/merge-brand.mjs %O %A %B %L %P'

/** Recorded state for a merge waiting on conflict resolution or reconciliation. */
interface MergeState {
  /** Upstream ref the merge names in reports and the surface record. */
  readonly ref: string
  /** Commit id the upstream ref resolved to before merging. */
  readonly commit: string
  /** Enterprise branch the merge runs on. */
  readonly branch: string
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
    return git(gitArgs)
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
 * @param upstreamRef - upstream tag or branch ref being merged.
 * @returns the enterprise branch name for that ref, or undefined when the ref is not a release tag.
 */
function deriveBranchName(upstreamRef: string): string | undefined {
  const name = upstreamRef.replace(/^refs\/tags\//u, '').replace(/^refs\/heads\//u, '')
  const releaseCandidate = /^dsh-v(\d+)\.(\d+)\.\d+-rc\.(\d+)$/u.exec(name)
  if (releaseCandidate !== null) return `enterprise-v${releaseCandidate[1]}.${releaseCandidate[2]}.rc${releaseCandidate[3]}`
  const release = /^dsh-v(\d+\.\d+\.\d+)$/u.exec(name)
  if (release !== null) return `enterprise-v${release[1]}`
  return undefined
}

/**
 * Ensure this clone has the merge drivers `.gitattributes` names.
 * @returns nothing; exits the process with guidance when setup cannot configure them.
 */
function ensureDrivers(): void {
  const expected: readonly (readonly [string, string])[] = [
    ['merge.ours.driver', OURS_DRIVER],
    ['merge.brand.driver', BRAND_DRIVER],
  ]
  const missing = (): readonly string[] => expected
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
    process.stderr.write('usage: pnpm run enterprise:merge <upstream-ref> [--branch <name>]\n')
    process.exit(2)
  }
  if (existsSync(resolve(root, git(['rev-parse', '--git-path', 'MERGE_HEAD'])))) {
    process.stderr.write('enterprise:merge: a merge is already in progress; resolve it and commit before starting another\n')
    process.exit(2)
  }
  const pendingState = readState()
  if (pendingState !== undefined) {
    const [headLine = ''] = git(['rev-list', '--parents', '-n', '1', 'HEAD']).split('\n')
    if (headLine.split(' ')[2] === pendingState.commit) {
      process.stderr.write(`enterprise:merge: ${pendingState.ref} is merged but not reconciled; run --continue\n`)
      process.exit(2)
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
  if (currentBranch !== branch) {
    if (currentBranch !== 'enterprise' && !currentBranch.startsWith('enterprise-')) {
      process.stderr.write(`enterprise:merge: start from an enterprise branch, not ${currentBranch}\n`)
      process.exit(1)
    }
    if (tryGit(['rev-parse', '--verify', `refs/heads/${branch}`]) !== undefined) {
      process.stderr.write(`enterprise:merge: branch ${branch} already exists\n`)
      process.exit(1)
    }
    if (run('git', ['switch', '-c', branch]) !== 0) process.exit(1)
  } else if (tryGit(['merge-base', '--is-ancestor', commit, 'HEAD']) !== undefined) {
    process.stderr.write(`enterprise:merge: ${upstreamRef} is already merged into ${branch}\n`)
    process.exit(1)
  }

  writeFileSync(
    stateFile(),
    `${JSON.stringify({ ref: upstreamRef, commit, branch } satisfies MergeState, null, 2)}\n`,
  )
  process.stdout.write(`enterprise:merge: merging ${upstreamRef} (${commit}) into ${branch}\n`)
  const status = run('git', ['merge', '--no-ff', commit])
  if (status !== 0) {
    const unmerged = (tryGit(['diff', '--name-only', '--diff-filter=U']) ?? '').split('\n').filter(Boolean)
    if (unmerged.length > 0) {
      process.stderr.write('\nenterprise:merge: conflicts in:\n')
      for (const path of unmerged) process.stderr.write(`  ${path}\n`)
      process.stderr.write('\nResolve them, run `git add`, commit the merge, then run `pnpm enterprise:merge --continue`.\n')
    } else if (existsSync(resolve(root, git(['rev-parse', '--git-path', 'MERGE_HEAD'])))) {
      process.stderr.write('\nenterprise:merge: the merge is prepared but not committed; fix the reported hook or conflict, commit, then run --continue.\n')
    } else {
      rmSync(stateFile(), { force: true })
      process.stderr.write('\nenterprise:merge: git merge failed; nothing was committed.\n')
    }
    process.exit(status === 0 ? 1 : status)
  }
  finalize({ ref: upstreamRef, commit, branch })
}

/**
 * @param state - merge state recorded before the merge started.
 * @param mergeRef - merge commit to reconcile.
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
      + 'record the review with `pnpm enterprise:post-merge --accept-protected`, then run `pnpm enterprise:merge --continue`.\n',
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
  const state = readState()
  if (state === undefined) {
    process.stderr.write('enterprise:merge: no pending merge state; start with `pnpm enterprise:merge <upstream-ref>`\n')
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
  const mergeRef = option(args, '--merge') ?? 'HEAD'
  const [line = ''] = git(['rev-list', '--parents', '-n', '1', mergeRef]).split('\n')
  const parents = line.split(' ')
  if (parents.length < 3 || parents[2] !== state.commit) {
    process.stderr.write(
      `enterprise:merge: ${mergeRef} is not the merge of ${state.ref} (${state.commit}); commit the merge before continuing\n`,
    )
    process.exit(2)
  }
  finalize(state, mergeRef)
}

const args = process.argv.slice(2)
if (args.includes('--continue')) continueMerge(args)
else startMerge(args)
