/**
 * Bring the generated and recorded artifacts back in line after an upstream merge.
 *
 * A merge resolves the hand-written files, while `merge=ours` keeps this
 * distribution's copy of the lockfile, generated catalogs and whole-file
 * documentation, and the fork's upstream-surface record still names the previous
 * tag. This tool runs the deterministic steps in order and leaves the result
 * uncommitted for review:
 *
 * 1. align the fork's private package manifests with the merged release version
 * 2. absorb upstream workspace links into `pnpm-lock.yaml`
 * 3. regenerate the generated catalogs and whole-file documentation
 * 4. re-record bilingual pairing hashes from the merged documents
 * 5. advance `upstream-surface.json` to the merged tag
 * 6. run the post-merge review report and drift gates
 *
 * Usage:
 *   pnpm run enterprise:reconcile [--merge <ref>]
 *
 * `--merge` names the merge commit the final report checks (default `HEAD`).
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

const STEPS: readonly (readonly [string, readonly string[]])[] = [
  ['align package family versions with the root release', ['exec', 'tsx', 'enterprise/tools/sync-private-versions.ts']],
  ['absorb upstream dependency links into pnpm-lock.yaml', ['install', '--no-frozen-lockfile']],
  ['regenerate the client catalog', ['run', 'gen-client-catalog']],
  ['regenerate the Cordis catalog and API pages', ['run', 'gen-cordis-catalog']],
  ['regenerate the config catalog pair', ['run', 'gen-config-catalog']],
  ['regenerate the graph documentation', ['run', 'gen-doc-graphs']],
  ['regenerate the tool catalog', ['run', 'gen-tool-catalog']],
  ['re-record the bilingual pairing hashes', ['exec', 'tsx', 'scripts/verify-translation-pairing.ts', '--write', '--all']],
  ['advance the recorded upstream surface', ['exec', 'tsx', 'enterprise/tools/verify-upstream-surface.ts', '--write']],
  ['run the post-merge report and drift gates', ['exec', 'tsx', 'enterprise/tools/post-merge.ts', ...(mergeRef === undefined ? [] : ['--merge', mergeRef])]],
]

for (const [label, stepArgs] of STEPS) {
  if (!pnpm(label, stepArgs)) {
    process.stderr.write(`\nenterprise:reconcile: stopped at "${label}"; fix the failure and rerun\n`)
    process.exit(1)
  }
}

process.stdout.write('\nenterprise:reconcile: done; review the working tree and commit the reconciled artifacts\n')
