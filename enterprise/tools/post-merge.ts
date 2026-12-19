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
 * confirms the review with `--accept-protected`, which records the accepted
 * merge commit in this clone's git directory.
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
 * exemption, so an upstream refactor cannot reach an unguarded private patch.
 *
 * Reports only. Regeneration stays a deliberate step, because rewriting tracked
 * files from a merge hook would dirty a tree that may still be under resolution.
 *
 * Usage:
 *   pnpm run enterprise:post-merge [--merge <ref>] [--base <ref>] [--accept-protected]
 *
 * `--merge` names the merge commit to report on (default `HEAD`), so the report
 * can be re-run after the reconciled artifacts land in a follow-up commit.
 * Without `--base` the baseline is that merge's first parent. `ORIG_HEAD` does
 * not serve that purpose: it survives the merge and would report an older one.
 * `--accept-protected` records that the operator reviewed the protected-tree
 * list for that merge commit and regenerated what it names; it is ignored when
 * any other gate fails.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pnpmInvocation } from '../../scripts/pnpm-invocation.ts'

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
  {
    holds: path => path === 'docs/config-catalog.md' || path === 'docs/config-catalog.zh.md',
    regenerate: 'pnpm run gen-config-catalog — the pair and its record are generated together',
  },
  {
    holds: path => path === 'docs/capability-seams.md' || path === 'docs/capability-seams.zh.md'
      || path === 'docs/agent-lifecycle.md' || path === 'docs/agent-lifecycle.zh.md'
      || path === 'docs/tool-execution-pipeline.md' || path === 'docs/tool-execution-pipeline.zh.md',
    regenerate: 'pnpm run gen-doc-graphs — then bring the Chinese pair along',
  },
  {
    holds: path => path.startsWith('docs/cordis-api/') && path.endsWith('.md'),
    regenerate: 'pnpm run gen-cordis-catalog — then bring the Chinese pair along',
  },
  {
    holds: path => path === 'docs/tool-catalog.md' || path === 'docs/tool-catalog.zh.md',
    regenerate: 'pnpm run gen-tool-catalog — then bring the Chinese pair along',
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
    specs: [
      'packages/client/ui-settings-general/tests/settings-root.client.spec.tsx',
      'packages/client/ui-settings-general/tests/apply.client.spec.ts',
      'packages/client/ui-settings-general/tests/section-view.client.spec.tsx',
    ],
  },
  {
    package: 'packages/client/ui-settings/',
    guards: 'the settings shell exposes navigation and nested-section rendering to private sections',
    specs: [
      'packages/client/ui-settings-general/tests/apply.client.spec.ts',
      'packages/client/ui-settings-general/tests/section-view.client.spec.tsx',
    ],
  },
  {
    package: 'packages/client/ui-sidebar/',
    guards: 'the sidebar hands a settings-section row to the settings navigation',
    specs: ['packages/client/ui-sidebar/tests/panel-list.client.spec.tsx'],
  },
  {
    package: 'packages/client/ui-layout/',
    guards: 'the center column exposes the main.overlay slot used by private surfaces',
    specs: ['packages/client/ui-layout/tests/apply.client.spec.ts'],
  },
  {
    package: 'packages/client/ui-primitives/',
    guards: 'BrandWordmark renders the Plus distribution wordmark',
    specs: ['packages/client/ui-primitives/tests/icons.client.spec.tsx'],
  },
  {
    package: 'packages/client/remote-connection/',
    guards: 'Remote connection settings panels receive the Settings owner close action',
    specs: ['packages/client/remote-connection/tests/apply.client.spec.ts'],
  },
  {
    package: 'packages/host/frontend-static/',
    guards: 'the bundled documentation is served with its own MIME types',
    specs: ['packages/host/frontend-static/tests/frontend-static.spec.ts'],
  },
  {
    package: 'apps/desktop/src/',
    guards: 'desktop sign-in, session recovery, updates, and private bundle wiring stay in place',
    specs: [
      'apps/desktop/tests/private-auth.spec.ts',
      'apps/desktop/tests/project-manager.spec.ts',
      'apps/desktop/tests/main-startup.spec.ts',
      'apps/desktop/tests/preload-app.spec.ts',
      'apps/desktop/tests/command-management.spec.ts',
      'apps/desktop/tests/private-update-feed.spec.ts',
      'apps/desktop/tests/update-provider.spec.ts',
      'apps/desktop/tests/web-document.spec.ts',
    ],
  },
  {
    package: 'apps/desktop/scripts/',
    guards: 'desktop packaging resolves the private auth bundle, Plus product name, and admin update feed',
    specs: [
      'apps/desktop/tests/installer-packaging.spec.ts',
      'apps/desktop/tests/package-macos.spec.ts',
      'apps/desktop/tests/desktop-package-environment.spec.ts',
      'apps/desktop/tests/private-package-environment.spec.ts',
      'apps/desktop/tests/private-build-paths.spec.ts',
      'apps/desktop/tests/retain-desktop-ci.spec.ts',
    ],
  },
  {
    package: 'apps/desktop/installer/',
    guards: 'the Windows uninstaller keeps the Plus product identity and private install layout',
    specs: ['apps/desktop/tests/installer-packaging.spec.ts'],
  },
  {
    package: 'apps/desktop-host/src/',
    guards: 'the Desktop Host keeps the private auth loopback origin and fixed port',
    specs: ['apps/desktop-host/tests/private-auth.spec.ts'],
  },
  {
    package: 'packages/client/ui-plugin-manager/',
    guards: 'the plugin manager omits its own settings section from the config ledger',
    specs: [
      'packages/client/ui-plugin-manager/tests/config-ledger.client.spec.ts',
      'packages/client/ui-plugin-manager/tests/components.client.spec.tsx',
    ],
  },
  {
    package: 'packages/client/ui-settings-account/',
    guards: 'the signed-out account menu offers sign-in without opening settings',
    specs: ['packages/client/ui-settings-account/tests/account.client.spec.tsx'],
  },
  {
    package: 'packages/client/ui-conversation/',
    guards: 'the composer holds a message until deployment sign-in succeeds',
    specs: ['packages/client/ui-conversation/tests/assembly-surfaces.client.spec.tsx'],
  },
  {
    package: 'apps/desktop-publisher/',
    guards: 'desktop installers and update archives carry the Plus prefix and admin feed environment',
    specs: [
      'apps/desktop-publisher/tests/desktop-enterprise-feed.spec.ts',
      'apps/desktop-publisher/tests/desktop-website-installer.spec.ts',
      'apps/desktop-publisher/tests/publish-website-ci.spec.ts',
      'apps/desktop-publisher/tests/desktop-auto-update-environment.spec.ts',
    ],
  },
  {
    package: 'scripts/',
    guards: 'private packages, distribution branding, and documentation generators keep their fork registrations',
    specs: [
      'scripts/check-workspace-constraints.spec.ts',
      'scripts/clean.spec.ts',
      'scripts/client-build-environment.client.spec.ts',
      'scripts/dev-web.spec.ts',
      'scripts/gen-cordis-catalog-partition.spec.ts',
      'scripts/gen-doc-graphs.spec.ts',
      'scripts/project-doc-site.spec.ts',
      'scripts/translation-pairing.spec.ts',
    ],
  },
]

/** Production packages whose fork change needs no contract spec because a generator owns the file. */
const GUARD_EXEMPT_PACKAGES: readonly { readonly package: string, readonly reason: string }[] = [
  {
    package: 'packages/extensions/cordis-client-runner/src/',
    reason: 'the generated client catalog is kept by merge=ours and verified by gen-client-catalog --check',
  },
  {
    package: 'packages/extensions/cordis-host-runner/src/',
    reason: 'the generated API catalog is kept by merge=ours and verified by gen-cordis-catalog --check',
  },
]

/** Brand-only files whose fork change the merge=brand driver reproduces, so they need no contract spec. */
const BRAND_MANIFEST = JSON.parse(
  readFileSync(join(import.meta.dirname, 'brand-files.json'), 'utf8'),
) as { readonly merge: readonly string[] }
const BRAND_ONLY_PATHS = new Set(BRAND_MANIFEST.merge)

/**
 * @param path - repository-relative path.
 * @returns the production package key that owns the path, or undefined when the path is not fork-runnable source.
 */
function productionPackageKey(path: string): string | undefined {
  const parts = path.split('/')
  if (parts[0] === 'packages' && parts.length >= 4 && parts[3] === 'src') {
    return `${parts.slice(0, 4).join('/')}/`
  }
  if (parts[0] === 'apps' && parts.length >= 3 && ['src', 'scripts', 'installer'].includes(parts[2] ?? '')) {
    return `${parts.slice(0, 3).join('/')}/`
  }
  if (parts[0] === 'scripts' && parts.length >= 2) return 'scripts/'
  return undefined
}

/**
 * @param key - production package key.
 * @returns whether a contract spec or explicit exemption owns the package.
 */
function packageIsGuarded(key: string): boolean {
  return GUARDED_PATCHES.some(patch => key.startsWith(patch.package))
    || GUARD_EXEMPT_PACKAGES.some(entry => key.startsWith(entry.package))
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
const mergeRef = option(args, '--merge') ?? 'HEAD'
const acceptProtected = args.includes('--accept-protected')

const [headLine = ''] = gitOrEmpty('rev-list', '--parents', '-n', '1', mergeRef)
const [, ...parents] = headLine.split(' ')

if (parents.length < 2) {
  process.stderr.write(`enterprise:post-merge: ${mergeRef} is not a merge commit; run it on the merge commit\n`)
  process.exit(2)
}

const mergeCommit = gitOrEmpty('rev-parse', mergeRef)[0]
const [ackPath = '.git/ENTERPRISE_PROTECTED_REVIEW'] = gitOrEmpty(
  'rev-parse', '--git-path', 'ENTERPRISE_PROTECTED_REVIEW',
)
const ackFile = resolve(root, ackPath)

/** @returns the merge commit recorded as reviewed in this clone, if any. */
function readAcceptedProtected(): string | undefined {
  try {
    return readFileSync(ackFile, 'utf8').trim()
  } catch (error) {
    // A missing acknowledgement file is the normal state after a new merge.
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    return undefined
  }
}

const acceptedProtected = mergeCommit !== undefined && readAcceptedProtected() === mergeCommit

const preMerge = explicitBase ?? (parents[0] as string)
const upstream = parents[1] as string
const [mergeBase] = gitOrEmpty('merge-base', preMerge, upstream)

if (mergeBase === undefined) {
  process.stderr.write(`enterprise:post-merge: no merge base between ${preMerge} and ${upstream}\n`)
  process.exit(2)
}

const upstreamChanged = gitOrEmpty('diff', '--name-only', '--diff-filter=ACDMR', `${mergeBase}..${upstream}`)
const forkChanged = new Set(gitOrEmpty('diff', '--name-only', '--diff-filter=ACDMR', `${mergeBase}..${preMerge}`))
const differsFromUpstream = new Set(
  gitOrEmpty('diff', '--name-only', '--diff-filter=ACDMR', `${upstream}..${mergeRef}`),
)

process.stdout.write(
  `enterprise:post-merge: upstream changed ${String(upstreamChanged.length)} path(s) since ${mergeBase}; `
  + `${String(differsFromUpstream.size)} path(s) differ from upstream after ${mergeRef}\n`,
)

/** @param path - repository-relative path. @returns whether a protected tree holds it. */
function isProtected(path: string): boolean {
  return PROTECTED_TREES.some(tree => tree.holds(path))
}

let reviewRequired = false
for (const tree of PROTECTED_TREES) {
  const held = upstreamChanged.filter(path => tree.holds(path) && differsFromUpstream.has(path))
  if (held.length === 0) continue
  reviewRequired = true
  process.stdout.write(`\nprotected paths differing from upstream (${String(held.length)}):\n`)
  for (const path of held) process.stdout.write(`  ${path}\n`)
  process.stdout.write(`  -> ${tree.regenerate}\n`)
}

const resolvedLocally = upstreamChanged.filter(path => (
  forkChanged.has(path) && !isProtected(path) && differsFromUpstream.has(path)
))
if (resolvedLocally.length > 0) {
  process.stdout.write(`\nresolved locally rather than taking upstream (${String(resolvedLocally.length)}):\n`)
  for (const path of resolvedLocally) process.stdout.write(`  ${path}\n`)
}

if (reviewRequired) {
  if (acceptedProtected) {
    process.stdout.write(`\nProtected paths were reviewed for ${mergeCommit ?? mergeRef} in this clone.\n`)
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
  ['deployment rows match auth-service/.env', 'enterprise/tools/render-deployment.ts', ['--check']],
  ['package family versions match the root release', 'enterprise/tools/sync-private-versions.ts', ['--check']],
  ['the fork touches no unrecorded upstream path', 'enterprise/tools/verify-upstream-surface.ts', []],
  ['generated client catalog is fresh', 'scripts/gen-client-catalog.ts', ['--check']],
  ['Cordis catalog and API pages are fresh', 'scripts/gen-cordis-catalog.ts', ['--check']],
  ['config catalog pair is fresh', 'scripts/gen-config-catalog.ts', ['--check']],
  ['graph documentation is fresh', 'scripts/gen-doc-graphs.ts', ['--check']],
  ['tool catalog is fresh', 'scripts/gen-tool-catalog.ts', ['--check']],
  ['bilingual pairing records match the merged prose', 'scripts/verify-translation-pairing.ts', []],
  ['workspace constraints cover private packages', 'scripts/check-workspace-constraints.ts', []],
  ['package README model-experience contract covers private packages', 'scripts/verify-package-readme-model-experience.ts', []],
] as const

process.stdout.write('\n')
let failed = 0
for (const [label, script, scriptArgs] of gates) {
  const passed = gate(script, scriptArgs)
  process.stdout.write(`${passed ? 'ok  ' : 'FAIL'} ${label}\n`)
  if (!passed) failed++
}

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
  process.stdout.write('  Add a GUARDED_PATCHES contract spec or a GUARD_EXEMPT_PACKAGES reason in enterprise/tools/post-merge.ts.\n')
}

const touched = GUARDED_PATCHES.filter(patch => upstreamChanged.some(path => path.startsWith(patch.package)))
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

if (reviewRequired && !acceptedProtected && !acceptProtected) {
  process.stdout.write('\nFAIL protected paths differ from upstream and have not been reviewed for this merge commit.\n')
  process.stdout.write('  Regenerate what the list names, then rerun with --accept-protected.\n')
  failed++
}

if (acceptProtected && failed === 0 && mergeCommit !== undefined) {
  writeFileSync(ackFile, `${mergeCommit}\n`)
  process.stdout.write(`\nok   protected path review recorded for ${mergeCommit}\n`)
}

process.exitCode = failed === 0 ? 0 : 1
