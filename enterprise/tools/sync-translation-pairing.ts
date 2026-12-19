/**
 * Re-record bilingual pairing hashes after an upstream merge without hiding
 * stale translations.
 *
 * `verify-translation-pairing --write --all` would re-confirm every pair in the
 * corpus, including a pair where the merge took the upstream English document
 * while keeping the fork's older Chinese copy. This tool first runs the check,
 * inspects each out-of-sync pair, and only records pairs whose two sides both
 * changed in the merge (or whose files did not change at all, which is a
 * canonical-form rewrite). A pair with a one-sided merge change stays blocked
 * until a person updates the other language.
 *
 * Usage:
 *   pnpm run enterprise:pairing [--merge <ref>]
 *
 * `--merge` names the merge commit (default `HEAD`, falling back to the latest
 * first-parent merge) used to decide which side of a pair changed.
 */
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { pnpmInvocation } from '../../scripts/pnpm-invocation.ts'
import { translationPairPaths } from '../../scripts/translation-pairing-record.ts'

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
    // Missing refs and probes use a non-zero exit as an absence signal.
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw error
    return undefined
  }
}

/**
 * @param args - arguments passed to the pairing gate.
 * @returns exit status, standard output, and standard error.
 */
function pairing(args: readonly string[]): { status: number, stdout: string, stderr: string } {
  const { command, args: invocationArgs } = pnpmInvocation(['exec', 'tsx', 'scripts/verify-translation-pairing.ts', ...args])
  try {
    const stdout = execFileSync(command, invocationArgs, {
      cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024,
    })
    return { status: 0, stdout, stderr: '' }
  } catch (error) {
    const failed = error as { readonly status?: number, readonly stdout?: string, readonly stderr?: string }
    return { status: failed.status ?? 1, stdout: failed.stdout ?? '', stderr: failed.stderr ?? '' }
  }
}

/**
 * @param ref - commit-ish to inspect.
 * @returns the merge commit at or before `ref` on the first-parent chain.
 */
function mergeCommitAt(ref: string): string | undefined {
  const [line = ''] = tryGit(['rev-list', '--parents', '-n', '1', ref])?.split('\n') ?? ['']
  if (line.split(' ').length >= 3) return line.split(' ')[0]
  return tryGit(['rev-list', '--first-parent', '--merges', '-n', '1', ref])?.split('\n')[0]
}

/**
 * @param merge - merge commit id.
 * @returns the first parent commit id, or undefined when the commit is not a merge.
 */
function firstParentOf(merge: string): string | undefined {
  const line = tryGit(['rev-list', '--parents', '-n', '1', merge])
  const parents = line?.split(' ') ?? []
  return parents.length >= 3 ? parents[1] : undefined
}

/**
 * @param merge - merge commit id.
 * @param source - English document path.
 * @param zh - Chinese document path.
 * @returns which sides changed between the merge's first parent and the merge commit.
 */
function changedSides(merge: string, source: string, zh: string): { source: boolean, zh: boolean } {
  const preMerge = firstParentOf(merge)
  if (preMerge === undefined) return { source: false, zh: false }
  const changed = new Set(git(['diff', '--name-only', preMerge, merge, '--', source, zh]))
  return { source: changed.has(source), zh: changed.has(zh) }
}

const args = process.argv.slice(2)
const initial = pairing([])
if (initial.status === 0) {
  process.stdout.write(initial.stdout)
  process.exit(0)
}

const listed = pairing(['--list'])
if (listed.status !== 0) {
  process.stderr.write(listed.stderr || listed.stdout)
  process.exit(listed.status)
}

const missing: string[] = []
const outOfSync: string[] = []
for (const line of listed.stdout.split('\n')) {
  const match = /^(out-of-sync|missing)\s+(\S+)/u.exec(line.trim())
  if (match === null) continue
  if (match[1] === 'missing') missing.push(match[2] as string)
  else outOfSync.push(match[2] as string)
}

if (missing.length > 0) {
  process.stderr.write('enterprise:pairing: missing bilingual counterpart(s); add the other language and record the pair:\n')
  for (const source of missing) process.stderr.write(`  ${source}\n`)
  process.exit(1)
}

const requestedMerge = option(args, '--merge') ?? 'HEAD'
const merge = mergeCommitAt(requestedMerge)
if (merge === undefined) {
  process.stderr.write(
    `enterprise:pairing: cannot locate a merge commit at ${requestedMerge}; pass --merge <merge-commit>\n`,
  )
  process.exit(1)
}

const eligible: string[] = []
const asymmetric: string[] = []
for (const source of outOfSync) {
  const paths = translationPairPaths(source)
  if (!existsSync(resolve(root, paths.source)) || !existsSync(resolve(root, paths.zh))) {
    process.stderr.write(`enterprise:pairing: incomplete pair for ${source}; bring both sides along\n`)
    process.exit(1)
  }
  const sides = changedSides(merge, paths.source, paths.zh)
  if (sides.source !== sides.zh) {
    const stale = sides.source ? paths.zh : paths.source
    asymmetric.push(`${source}: only ${sides.source ? paths.source : paths.zh} changed in the merge; update ${stale} before recording`)
    continue
  }
  eligible.push(source)
}

if (asymmetric.length > 0) {
  process.stderr.write('enterprise:pairing: one-sided translation changes stay unrecorded:\n')
  for (const message of asymmetric) process.stderr.write(`  ${message}\n`)
  process.stderr.write('Update the other language, then rerun `pnpm enterprise:pairing`.\n')
  process.exit(1)
}

if (eligible.length === 0) {
  process.stderr.write('enterprise:pairing: pairing check failed but no pair could be re-recorded:\n')
  process.stderr.write(initial.stderr || initial.stdout)
  process.exit(1)
}

process.stdout.write(`enterprise:pairing: re-recording ${String(eligible.length)} pair(s) with both sides changed in ${merge}\n`)
const written = pairing(['--write', ...eligible])
process.stdout.write(written.stdout)
process.stderr.write(written.stderr)
if (written.status !== 0) process.exit(written.status)

const verified = pairing([])
process.stdout.write(verified.stdout)
process.stderr.write(verified.stderr)
if (verified.status !== 0) process.exit(verified.status)
