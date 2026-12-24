/**
 * Bring the generated and recorded artifacts back in line after an upstream merge.
 *
 * A merge resolves the hand-written files, while `merge=ours` keeps this
 * distribution's copy of the lockfile, generated catalogs and whole-file
 * documentation, and the fork's upstream-surface record still names the previous
 * tag. This tool runs the deterministic steps in order and leaves the result
 * uncommitted for review:
 *
 * 1. reapply distribution branding to files the merge restored from upstream
 * 2. align the fork's private package manifests with the merged release version
 * 3. absorb upstream workspace links into `pnpm-lock.yaml`
 * 4. regenerate the generated catalogs and whole-file documentation
 * 5. re-record bilingual pairing hashes where both sides changed in the merge
 * 6. advance `upstream-surface.json` to the merged upstream commit
 * 7. run the post-merge review report and drift gates
 *
 * Usage:
 *   pnpm enterprise reconcile [--merge <ref>] [--upstream <ref>]
 *
 * `--merge` names the merge commit the final report checks (default `HEAD`).
 * `--upstream` names the merged upstream ref for the surface record; without it
 * the second parent of the merge commit supplies the ref, using its exact
 * `dsh-v*` tag when one points at it and the commit id otherwise.
 */
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { pnpmInvocation } from '../../scripts/pnpm-invocation.ts'

const root = resolve(import.meta.dirname, '../..')

const args = process.argv.slice(2)
const mergeIndex = args.indexOf('--merge')
const mergeRef = mergeIndex === -1 ? undefined : args[mergeIndex + 1]
if (mergeIndex !== -1 && mergeRef === undefined) {
  process.stderr.write('enterprise:reconcile: --merge requires a ref\n')
  process.exit(2)
}
const upstreamIndex = args.indexOf('--upstream')
const upstreamOption = upstreamIndex === -1 ? undefined : args[upstreamIndex + 1]
if (upstreamIndex !== -1 && upstreamOption === undefined) {
  process.stderr.write('enterprise:reconcile: --upstream requires a ref\n')
  process.exit(2)
}

/**
 * @param gitArgs - git arguments run from the repository root.
 * @returns trimmed standard output lines.
 */
function git(gitArgs: readonly string[]): string[] {
  return execFileSync('git', gitArgs, { cwd: root, encoding: 'utf8' }).trim().split('\n').filter(Boolean)
}

/**
 * @param ref - merged ref name or commit.
 * @returns the upstream ref recorded on the merged surface.
 */
function upstreamRefFor(ref: string | undefined): string | undefined {
  if (ref !== undefined) return ref
  const [line = ''] = git(['rev-list', '--parents', '-n', '1', mergeRef ?? 'HEAD'])
  const upstreamCommit = line.split(' ')[2]
  if (upstreamCommit === undefined) return undefined
  try {
    return git(['describe', '--tags', '--exact-match', '--match', 'dsh-v*', upstreamCommit])[0] ?? upstreamCommit
  } catch (error) {
    // An upstream branch tip without a release tag records its commit id instead.
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw error
    return upstreamCommit
  }
}

const upstreamRef = upstreamRefFor(upstreamOption)

/**
 * @param label - step description.
 * @param pnpmArgs - arguments passed to pnpm.
 * @returns whether the step exited zero.
 */
function pnpm(label: string, pnpmArgs: readonly string[]): boolean {
  process.stdout.write(`\nenterprise:reconcile: ${label}\n`)
  const { command, args } = pnpmInvocation(pnpmArgs)
  try {
    process.stdout.write(execFileSync(command, args, {
      cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024,
    }))
    return true
  } catch (error) {
    const failed = error as { readonly stdout?: string, readonly stderr?: string }
    process.stdout.write(failed.stdout ?? '')
    process.stderr.write(failed.stderr ?? '')
    return false
  }
}

const surfaceArgs = upstreamRef === undefined
  ? ['--write']
  : ['--write', '--upstream', upstreamRef]

const STEPS: readonly (readonly [string, readonly string[]])[] = [
  ['reapply distribution branding to merged upstream files', ['exec', 'tsx', 'enterprise/tools/apply-brand.ts']],
  ['align package family versions with the root release', ['exec', 'tsx', 'enterprise/tools/sync-private-versions.ts']],
  ['absorb upstream dependency links into pnpm-lock.yaml', ['install', '--no-frozen-lockfile']],
  ['regenerate tsconfig package aliases', ['run', 'gen-tsconfig-paths']],
  ['regenerate the client catalog', ['run', 'gen-client-catalog']],
  ['regenerate the Cordis catalog and API pages', ['run', 'gen-cordis-catalog']],
  ['regenerate the config catalog pair', ['run', 'gen-config-catalog']],
  ['regenerate the plugin package reference', ['run', 'gen-plugin-packages']],
  ['regenerate the graph documentation', ['run', 'gen-doc-graphs']],
  ['regenerate the tool catalog', ['run', 'gen-tool-catalog']],
  ['re-record bilingual pairing hashes only where both sides changed', ['exec', 'tsx', 'enterprise/tools/sync-translation-pairing.ts', ...(mergeRef === undefined ? [] : ['--merge', mergeRef])]],
  ['advance the recorded upstream surface', ['exec', 'tsx', 'enterprise/tools/verify-upstream-surface.ts', ...surfaceArgs]],
  ['run the post-merge report and drift gates', ['exec', 'tsx', 'enterprise/tools/post-merge.ts', ...(mergeRef === undefined ? [] : ['--merge', mergeRef])]],
]

for (const [label, stepArgs] of STEPS) {
  if (!pnpm(label, stepArgs)) {
    process.stderr.write(`\nenterprise:reconcile: stopped at "${label}"; fix the failure and rerun\n`)
    process.exit(1)
  }
}

process.stdout.write('\nenterprise:reconcile: done; review the working tree and commit the reconciled artifacts\n')
