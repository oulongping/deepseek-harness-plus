/**
 * Report what an upstream merge changed inside the trees this distribution keeps
 * through `merge=ours`, then ask the drift gates whether the records still match.
 *
 * A protected tree never reports a conflict: git silently keeps this
 * distribution's copy of a file upstream also changed. Under `snapshots/` or
 * `tests/expected/` that silence hides an upstream behavior change instead of
 * showing it, which is worse than a conflict. This tool turns the silence into a
 * review list and names the regeneration command for each entry.
 *
 * The remaining silence is semantic: this distribution edits the internals of
 * upstream packages, so an upstream refactor can merge cleanly and still drop a
 * policy the fork enforces. When the merge touches one of those packages, their
 * contract specs decide that question instead of a reviewer's memory.
 *
 * Reports only. Regeneration stays a deliberate step, because rewriting tracked
 * files from a merge hook would dirty a tree that may still be under resolution.
 *
 * Usage:
 *   pnpm run enterprise:post-merge [--base <ref>]
 *
 * Without `--base` the baseline is the merge's first parent, so the report covers
 * what the merge brought in and how it was resolved. `ORIG_HEAD` does not serve
 * that purpose: it survives the merge and would report an older one.
 * Exits non-zero when a drift gate fails; protected-tree changes alone exit 0,
 * because they are a review list rather than a failure.
 */
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '../..')
const TSX = 'node_modules/.bin/tsx'

/** One tree git keeps through `merge=ours`, and what its changes require. */
interface ProtectedTree {
  /** @param path - repository-relative path. @returns whether the tree holds it. */
  readonly holds: (path: string) => boolean
  /** Regeneration command for a change reported here. */
  readonly regenerate: string
}

const PROTECTED_TREES: readonly ProtectedTree[] = [
  {
    holds: path => path === 'pnpm-lock.yaml',
    regenerate: 'pnpm install — absorb the dependency changes upstream shipped',
  },
  {
    holds: path => path.startsWith('snapshots/'),
    regenerate: 'pnpm run test:snapshot -u — then review the expectation diff',
  },
  {
    holds: path => path.startsWith('apps/desktop/tests/expected/'),
    regenerate: 'pnpm --filter @deepseek-ai/dsh-desktop run test -u — then review the diff',
  },
  {
    holds: path => path.startsWith('apps/web/tests/expected/'),
    regenerate: 'regenerate the Web expectations in their owning test — then review the diff',
  },
  {
    holds: path => path.endsWith('.i18n.yaml'),
    regenerate: 'pnpm run verify-translation-pairing --write <pair> — after bringing both sides along',
  },
  {
    holds: path => path.startsWith('packages/extensions/cordis-client-runner/src/client/')
      || path === 'packages/extensions/cordis-host-runner/src/api-catalog.ts',
    regenerate: 'pnpm run gen-client-catalog — the --check in CI proves the result is fresh',
  },
]

/** One upstream package whose patched behavior a clean merge can still drop. */
interface GuardedPatch {
  /** Package directory the patch lives in; a merge touching it re-runs the specs. */
  readonly package: string
  /** The behavior that disappears when the patch does. */
  readonly guards: string
  /** Specs that fail when it does. */
  readonly specs: readonly string[]
}

const GUARDED_PATCHES: readonly GuardedPatch[] = [
  {
    package: 'packages/client/ui-settings-models/',
    guards: 'the deployment policy keeps unlisted and local models off the Models page',
    specs: ['packages/client/ui-settings-models/tests/components.client.spec.tsx'],
  },
  {
    package: 'packages/client/ui-settings-general/',
    guards: 'a settings-section row opens its section through the navigation service',
    specs: ['packages/client/ui-settings-general/tests/settings-root.client.spec.tsx'],
  },
  {
    package: 'packages/client/ui-sidebar/',
    guards: 'the sidebar hands a settings-section row to the settings navigation',
    specs: ['packages/client/ui-sidebar/tests/panel-list.client.spec.tsx'],
  },
  {
    package: 'packages/host/frontend-static/',
    guards: 'the bundled documentation is served with its own MIME types',
    specs: ['packages/host/frontend-static/tests/frontend-static.spec.ts'],
  },
  {
    package: 'apps/desktop/src/',
    guards: 'desktop sign-in and sign-out stay bound to the issuer session',
    specs: ['apps/desktop/tests/private-auth.spec.ts'],
  },
]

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

const args = process.argv.slice(2)
const explicitBase = option(args, '--base')

/**
 * @returns the pre-merge commit of `HEAD`, when `HEAD` is a merge commit.
 */
function firstParentOfMerge(): readonly string[] {
  const [parents = ''] = gitOrEmpty('rev-list', '--parents', '-n', '1', 'HEAD')
  const [, ...rest] = parents.split(' ')
  return rest.length > 1 ? [rest[0] as string] : []
}

const base = explicitBase ?? firstParentOfMerge()[0]

if (base === undefined) {
  process.stderr.write('enterprise:post-merge: HEAD is not a merge commit; pass --base <ref>\n')
  process.exit(2)
}

const changed = gitOrEmpty('diff', '--name-only', `${base}..HEAD`)

process.stdout.write(`enterprise:post-merge: ${String(changed.length)} path(s) changed by the merge of ${base}\n`)

let reviewRequired = false
for (const tree of PROTECTED_TREES) {
  const held = changed.filter(tree.holds)
  if (held.length === 0) continue
  reviewRequired = true
  process.stdout.write(`\nkept this distribution's copy (${String(held.length)}):\n`)
  for (const path of held) process.stdout.write(`  ${path}\n`)
  process.stdout.write(`  -> ${tree.regenerate}\n`)
}

if (reviewRequired) {
  process.stdout.write('\nReview the list above: those upstream edits did not land in this tree.\n')
}

const gates = [
  ['brand keeps the upstream name out of shipped strings', 'enterprise/tools/apply-brand.ts', ['--check']],
  ['deployment rows match auth-service/.env', 'enterprise/tools/render-deployment.ts', ['--check']],
  ['the fork touches no unrecorded upstream path', 'enterprise/tools/verify-upstream-surface.ts', []],
] as const

process.stdout.write('\n')
let failed = 0
for (const [label, script, scriptArgs] of gates) {
  const passed = gate(script, scriptArgs)
  process.stdout.write(`${passed ? 'ok  ' : 'FAIL'} ${label}\n`)
  if (!passed) failed++
}

const touched = GUARDED_PATCHES.filter(patch => changed.some(path => path.startsWith(patch.package)))
if (touched.length > 0) {
  const specs = [...new Set(touched.flatMap(patch => patch.specs))]
  // Vitest exits zero when an argument selects no file, so a spec this
  // distribution no longer ships has to fail here instead of passing quietly.
  const absent = specs.filter(spec => !existsSync(join(root, spec)))
  if (absent.length > 0) {
    for (const spec of absent) process.stdout.write(`FAIL guarded spec is gone: ${spec}\n`)
    failed++
  } else {
    const passed = run('node_modules/.bin/vitest', ['run', ...specs])
    for (const patch of touched) {
      process.stdout.write(`${passed ? 'ok  ' : 'FAIL'} ${patch.guards}\n`)
    }
    if (!passed) {
      failed++
      process.stdout.write('  A guarded patch no longer behaves as this distribution requires; the specs above name it.\n')
    }
  }
}

process.exitCode = failed === 0 ? 0 : 1
