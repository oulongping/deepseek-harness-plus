/**
 * Verify that the latest first-parent merge on the branch is an upstream
 * release merge made through the documented local workflow.
 *
 * A GitHub web merge bypasses the clone-local `merge=ours` and `merge=brand`
 * drivers and the local post-merge report. Requiring the second parent to be an
 * exact `dsh-v*` tag or the merge message to name `Merge upstream <ref> into
 * <branch>` catches a merge that did not go through `pnpm enterprise merge`.
 *
 * Usage: pnpm enterprise merge-commit
 */
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '../..')

/**
 * @param args - git arguments run from the repository root.
 * @returns trimmed standard output lines.
 */
function git(args: readonly string[]): string[] {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim().split('\n').filter(Boolean)
}

/**
 * @param commit - upstream commit id.
 * @returns its exact `dsh-v*` release tag when one points at it, otherwise undefined.
 */
function exactReleaseTag(commit: string): string | undefined {
  try {
    return execFileSync('git', ['describe', '--tags', '--exact-match', '--match', 'dsh-v*', commit], {
      cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch (error) {
    // An untagged upstream release branch is allowed when the merge message follows the tool convention.
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw error
    return undefined
  }
}

const [merge = ''] = git(['rev-list', '--first-parent', '--merges', '-n', '1', 'HEAD'])
if (merge === '') {
  process.stdout.write('enterprise:merge-commit: no first-parent merge commit on this branch; nothing to verify\n')
  process.exit(0)
}
const [parentsLine = ''] = git(['rev-list', '--parents', '-n', '1', merge])
const parents = parentsLine.split(' ')
const upstream = parents[2]
if (upstream === undefined) {
  process.stderr.write(`enterprise:merge-commit: ${merge} has no second parent\n`)
  process.exit(1)
}
const tag = exactReleaseTag(upstream)
if (tag !== undefined) {
  process.stdout.write(`enterprise:merge-commit: ${merge} merged upstream release ${tag}\n`)
  process.exit(0)
}
const [subject = ''] = git(['log', '-1', '--format=%s', merge])
if (/^Merge upstream \S+ into \S+$/u.test(subject)) {
  process.stdout.write(`enterprise:merge-commit: ${merge} follows the local upstream merge convention\n`)
  process.exit(0)
}
process.stderr.write(
  `enterprise:merge-commit: ${merge} (${subject}) is not an upstream release merge; `
  + 'merge upstream through `pnpm enterprise merge` and do not use the GitHub web merge. '
  + 'Merge private pull requests with squash or rebase so the latest first-parent merge stays the upstream release merge\n',
)
process.exit(1)
