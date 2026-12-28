/**
 * Regenerate the protected trees an upstream merge changed and kept locally.
 *
 * `merge=ours` keeps this distribution's copy of snapshots and expected output,
 * so an upstream change there never conflicts and only the post-merge review
 * report names it. This tool runs the owning refresh command for the groups
 * that can be regenerated mechanically, leaving catalogs, lockfile, pairing
 * records, and brand artwork to `enterprise:reconcile` and manual review.
 *
 * Usage:
 *   pnpm enterprise protected:refresh [--merge <ref>] [--dry-run]
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { pnpmInvocation } from '../../scripts/pnpm-invocation.ts'
import {
  PROTECTED_GROUPS,
  matchesProtectedPattern,
  type ProtectedGroup,
} from './merge-policy.ts'

const root = resolve(import.meta.dirname, '../..')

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
 * @returns trimmed standard output lines.
 */
function git(gitArgs: readonly string[]): string[] {
  return execFileSync('git', gitArgs, { cwd: root, encoding: 'utf8' }).trim().split('\n').filter(Boolean)
}

/**
 * @param gitArgs - git arguments run from the repository root.
 * @returns trimmed standard output, or undefined when git exits non-zero.
 */
function tryGit(gitArgs: readonly string[]): string | undefined {
  try {
    return execFileSync('git', gitArgs, { cwd: root, encoding: 'utf8' }).trim()
  } catch (error) {
    // Probes treat a non-zero exit as absence.
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw error
    return undefined
  }
}

/**
 * @param ref - commit-ish to inspect.
 * @returns the merge commit at or before `ref` on the first-parent chain.
 */
function resolveMergeRef(ref: string): string | undefined {
  const [line = ''] = tryGit(['rev-list', '--parents', '-n', '1', ref])?.split('\n') ?? ['']
  if (line.split(' ').length >= 3) return line.split(' ')[0]
  return tryGit(['rev-list', '--first-parent', '--merges', '-n', '1', ref])?.split('\n')[0]
}

/** Refresh commands for groups whose output a local test run owns. */
const REFRESH_COMMANDS: readonly { readonly match: (group: ProtectedGroup) => boolean, readonly args: readonly string[] }[] = [
  {
    match: group => group.patterns.includes('snapshots/**'),
    args: ['run', 'test:snapshot:refresh'],
  },
  {
    match: group => group.patterns.includes('apps/desktop/tests/expected/**'),
    args: ['--filter', '@deepseek-ai/dsh-desktop', 'run', 'test', '-u'],
  },
  {
    match: group => group.patterns.includes('apps/web/tests/expected/**'),
    args: ['run', 'test:web:refresh'],
  },
]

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

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const mergeRef = resolveMergeRef(option(args, '--merge') ?? 'HEAD')
if (mergeRef === undefined) {
  process.stderr.write('enterprise:protected:refresh: no merge commit found; pass --merge <merge-commit>\n')
  process.exit(2)
}
const [parentsLine = ''] = git(['rev-list', '--parents', '-n', '1', mergeRef])
const parents = parentsLine.split(' ')
const preMerge = parents[1]
const upstream = parents[2]
if (preMerge === undefined || upstream === undefined) {
  process.stderr.write(`enterprise:protected:refresh: ${mergeRef} is not a merge commit\n`)
  process.exit(2)
}
const [mergeBase] = git(['merge-base', preMerge, upstream])
if (mergeBase === undefined) {
  process.stderr.write(`enterprise:protected:refresh: no merge base between ${preMerge} and ${upstream}\n`)
  process.exit(2)
}
const upstreamChanged = git(['diff', '--name-only', '--diff-filter=ACDMR', `${mergeBase}..${upstream}`])
const differsFromUpstream = new Set(git(['diff', '--name-only', '--diff-filter=ACDMR', `${upstream}..${mergeRef}`]))

let ran = 0
for (const group of PROTECTED_GROUPS) {
  const held = upstreamChanged.filter(path => group.patterns.some(pattern => matchesProtectedPattern(pattern, path))
    && differsFromUpstream.has(path))
  if (held.length === 0) continue
  const refresh = REFRESH_COMMANDS.find(entry => entry.match(group))
  if (refresh === undefined) {
    const label = group.verification === 'gate' ? 'gate-verified' : 'manual review'
    process.stdout.write(`${label}: ${held.length} path(s) — ${group.regenerate}\n`)
    continue
  }
  const invocation = pnpmCommandFor(refresh.args)
  process.stdout.write(`refresh ${String(held.length)} path(s): ${invocation.command} ${invocation.args.join(' ')}\n`)
  if (dryRun) continue
  const result = spawnSync(invocation.command, invocation.args, { cwd: root, stdio: 'inherit' })
  if (result.error !== undefined) throw result.error
  if ((result.status ?? 1) !== 0) {
    process.stderr.write('enterprise:protected:refresh: a refresh command failed; fix it and rerun\n')
    process.exit(result.status ?? 1)
  }
  ran++
}
process.stdout.write(
  `enterprise:protected:refresh: ${dryRun ? 'planned' : 'ran'} ${String(ran)} refresh command(s) for ${mergeRef}\n`,
)
