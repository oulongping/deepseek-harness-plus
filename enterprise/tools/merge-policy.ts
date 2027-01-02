/**
 * Shared merge policy for the private fork: branch naming, protected trees,
 * brand manifest validation, guarded-patch registration, surface bookkeeping,
 * and merge-review records.
 *
 * Scripts import these declarations so `.gitattributes`, `brand-files.json`,
 * `post-merge.ts`, and the CI gates agree on one rule set, and unit tests
 * exercise the pure decisions without touching the repository.
 */
import { isDeepStrictEqual } from 'node:util'

/** One replacement rule serialized in the brand manifest. */
export interface BrandRule {
  /** Regular-expression source. */
  readonly source: string
  /** Regular-expression flags. */
  readonly flags: string
  /** Replacement text. */
  readonly replacement: string
}

/** Recorded upstream files this distribution renames, and the ones a person must review. */
export interface BrandManifest {
  /** Branding rules shared by `apply-brand.ts` and `merge-brand.mjs`. */
  readonly rules: {
    /** Replacements every listed file receives after its own rules. */
    readonly common: readonly BrandRule[]
    /** File-specific rules applied before the common rules. */
    readonly files: Readonly<Record<string, readonly BrandRule[]>>
    /** Files whose rules run without the shared rules because the product name stays upstream. */
    readonly skipCommon?: readonly string[]
  }
  /** Files the rules reproduce exactly. */
  readonly rebrand: readonly string[]
  /** Files whose fork change is only branding, so `merge=brand` may take upstream's copy. */
  readonly merge: readonly string[]
  /** Files that also carry the upstream name where this distribution keeps it. */
  readonly review: readonly string[]
  /** Files that carry branding plus deliberate fork changes, so `merge=brand` cannot own them. */
  readonly mixed?: readonly string[]
  /** Upstream files that deliberately keep the upstream product name, exempt from new-name reports. */
  readonly keepUpstreamName?: readonly string[]
}

/**
 * @param rules - serialized replacement rules.
 * @param text - file content.
 * @returns the content with each rule applied in order.
 */
export function applyBrandRules(rules: readonly BrandRule[], text: string): string {
  let result = text
  for (const rule of rules) result = result.replace(new RegExp(rule.source, rule.flags), rule.replacement)
  return result
}

/**
 * @param manifest - brand manifest supplying the shared and file-specific rules.
 * @param path - repository-relative file path.
 * @param text - file content.
 * @returns the content with every product name this path carries replaced.
 */
export function brandText(manifest: BrandManifest, path: string, text: string): string {
  const shared = manifest.rules.skipCommon?.includes(path) === true ? [] : manifest.rules.common
  return applyBrandRules([...manifest.rules.files[path] ?? [], ...shared], text)
}

/** How a person confirms a protected group whose `merge=ours` copy differs from upstream. */
export type ProtectedReviewMode = 'regenerate' | 'acknowledge'

/** One group of `.gitattributes` `merge=ours` patterns and the command that regenerates them. */
export interface ProtectedGroup {
  /** Exact paths or glob patterns recorded with `merge=ours` in `.gitattributes`. */
  readonly patterns: readonly string[]
  /** Regeneration command reported when upstream changed a path in the group. */
  readonly regenerate: string
  /** Whether a generator gate proves freshness or a person must review the upstream diff. */
  readonly verification: 'gate' | 'review'
  /**
   * For manual-review groups: `regenerate` paths are expected to change when the
   * owning refresh command runs, so keeping the pre-merge copy requires a reason;
   * `acknowledge` paths (artwork, prose) may stay unchanged after review.
   */
  readonly reviewMode?: ProtectedReviewMode
}

/**
 * Trees git keeps through `merge=ours`. Every pattern here must appear in
 * `.gitattributes` with `merge=ours`, and every `merge=ours` line there must
 * appear here; `verify-merge-policy` enforces the bijection.
 */
export const PROTECTED_GROUPS: readonly ProtectedGroup[] = [
  {
    patterns: ['/pnpm-lock.yaml'],
    regenerate: 'pnpm install — absorb the dependency changes upstream shipped',
    verification: 'gate',
  },
  {
    patterns: ['/README.md'],
    regenerate: 'review the upstream README changes and carry them into the Plus landing page',
    verification: 'review',
  },
  {
    patterns: [
      'apps/desktop/resources/*.png',
      'apps/desktop/resources/*.ico',
      'apps/desktop/resources/*.svg',
      'apps/web/public/*.png',
      'apps/web/public/*.svg',
    ],
    regenerate: 'restore the Plus brand artwork for these paths — then review the diff',
    verification: 'review',
  },
  {
    patterns: ['snapshots/**'],
    regenerate: 'pnpm run build:artifacts && pnpm run test:snapshot:refresh — then review the expectation diff (Web e2e goldens use their owning Web test)',
    verification: 'review',
    reviewMode: 'regenerate',
  },
  {
    patterns: ['apps/desktop/tests/expected/**'],
    regenerate: 'pnpm --filter @deepseek-ai/dsh-desktop run test -u — then review the diff',
    verification: 'review',
    reviewMode: 'regenerate',
  },
  {
    patterns: ['apps/web/tests/expected/**'],
    regenerate: 'regenerate the Web expectations in their owning test — then review the diff',
    verification: 'review',
    reviewMode: 'regenerate',
  },
  {
    patterns: ['*.i18n.yaml'],
    regenerate: 'pnpm run verify-translation-pairing --write <pair> — after bringing both sides along',
    verification: 'gate',
  },
  {
    patterns: [
      'packages/extensions/cordis-client-runner/src/client/slot-catalog.ts',
      'packages/extensions/cordis-client-runner/src/client/api-catalog.ts',
      'packages/extensions/cordis-host-runner/src/api-catalog.ts',
    ],
    regenerate: 'pnpm run gen-client-catalog — the --check in CI proves the result is fresh',
    verification: 'gate',
  },
  {
    patterns: ['packages/preset/agent-preset/skills/dsh-doc/references/packages.md'],
    regenerate: 'pnpm run gen-plugin-packages — verify-plugin-packages --check proves the result is fresh',
    verification: 'gate',
  },
  {
    patterns: ['/tsconfig.base.json'],
    regenerate: 'pnpm run gen-tsconfig-paths — the --check in CI proves the result is fresh',
    verification: 'gate',
  },
  {
    patterns: ['docs/config-catalog.md', 'docs/config-catalog.zh.md'],
    regenerate: 'pnpm run gen-config-catalog — the pair and its record are generated together',
    verification: 'gate',
  },
  {
    patterns: [
      'docs/capability-seams.md',
      'docs/capability-seams.zh.md',
      'docs/agent-lifecycle.md',
      'docs/agent-lifecycle.zh.md',
      'docs/tool-execution-pipeline.md',
      'docs/tool-execution-pipeline.zh.md',
    ],
    regenerate: 'pnpm run gen-doc-graphs — then bring the Chinese pair along',
    verification: 'gate',
  },
  {
    patterns: [
      'docs/cordis-api/context.md',
      'docs/cordis-api/context.zh.md',
      'docs/cordis-api/events.md',
      'docs/cordis-api/events.zh.md',
      'docs/cordis-api/fiber.md',
      'docs/cordis-api/fiber.zh.md',
      'docs/cordis-api/registry.md',
      'docs/cordis-api/registry.zh.md',
      'docs/cordis-api/service.md',
      'docs/cordis-api/service.zh.md',
      'docs/cordis-api/inherited.md',
    ],
    regenerate: 'pnpm run gen-cordis-catalog — then bring the Chinese pair along',
    verification: 'gate',
  },
  {
    patterns: ['docs/tool-catalog.md', 'docs/tool-catalog.zh.md'],
    regenerate: 'pnpm run gen-tool-catalog — then bring the Chinese pair along',
    verification: 'gate',
  },
]

/** Clone-local git configuration entries `.gitattributes` merge drivers resolve through. */
export const MERGE_DRIVERS = [
  ['merge.ours.driver', 'true'],
  ['merge.brand.driver', 'node enterprise/tools/merge-brand.mjs %O %A %B %L %P'],
  ['merge.generated-region.driver', 'node enterprise/tools/merge-generated-region.mjs %O %A %B %L %P'],
] as const

/**
 * Upstream documents whose fork change lives only inside a generator-owned
 * region. `merge=generated-region` takes upstream's copy when the fork copy
 * matches the merge base outside the markers, and reconciliation regenerates
 * the region; prose edits outside the markers still conflict for review.
 */
export const GENERATED_REGION_FILES = [
  'docs/subsystems/tools.md',
  'docs/subsystems/tools.zh.md',
] as const

/** One `.gitattributes` line: its pattern and the attributes attached to it. */
export interface GitAttributeLine {
  /** The path pattern at the start of the line. */
  readonly pattern: string
  /** The attributes that follow the pattern. */
  readonly attributes: readonly string[]
}

/**
 * @param text - `.gitattributes` content.
 * @returns the non-comment lines with their patterns and attributes.
 */
export function parseGitAttributes(text: string): GitAttributeLine[] {
  const lines: GitAttributeLine[] = []
  for (const raw of text.split(/\r?\n/u)) {
    const line = raw.trim()
    if (line === '' || line.startsWith('#')) continue
    const [pattern, ...attributes] = line.split(/\s+/u)
    if (pattern !== undefined && attributes.length > 0) lines.push({ pattern, attributes })
  }
  return lines
}

/**
 * @param text - `.gitattributes` content.
 * @param driver - merge driver name after `merge=`.
 * @returns the patterns assigned that merge driver, in file order.
 */
export function mergeDriverPatterns(text: string, driver: string): string[] {
  return parseGitAttributes(text)
    .filter(line => line.attributes.includes(`merge=${driver}`))
    .map(line => line.pattern)
}

/**
 * @param pattern - `.gitattributes` pattern used by this repository (exact path,
 *   root-anchored `/path`, `dir/**`, or `*.suffix`).
 * @param path - repository-relative path.
 * @returns whether the pattern covers the path; a leading slash anchors the
 *   pattern to the repository root, matching git's attribute semantics.
 */
export function matchesProtectedPattern(pattern: string, path: string): boolean {
  const local = pattern.startsWith('/') ? pattern.slice(1) : pattern
  if (local.endsWith('/**')) return path.startsWith(local.slice(0, -2))
  if (local.startsWith('*.') && !local.slice(2).includes('*')) return path.endsWith(local.slice(1))
  if (local.includes('*')) {
    const source = local
      .split('*')
      .map(part => part.replace(/[.+?^${}()|[\]\\]/gu, '\\$&'))
      .join('[^/]*')
    return new RegExp(`^${source}$`, 'u').test(path)
  }
  return path === local
}

/**
 * @returns every protected pattern declared by {@link PROTECTED_GROUPS}.
 */
export function protectedPatterns(): string[] {
  return PROTECTED_GROUPS.flatMap(group => [...group.patterns])
}

/**
 * @param path - repository-relative path.
 * @returns the protected group covering the path, or undefined when the path is not protected.
 */
export function protectedGroupFor(path: string): ProtectedGroup | undefined {
  return PROTECTED_GROUPS.find(group => group.patterns.some(pattern => matchesProtectedPattern(pattern, path)))
}

/**
 * @param path - repository-relative path.
 * @returns whether `.gitattributes` keeps this distribution's copy through `merge=ours`.
 */
export function isProtectedPath(path: string): boolean {
  return protectedGroupFor(path) !== undefined
}

/**
 * @param path - repository-relative path.
 * @param manifest - brand manifest listing managed brand files.
 * @returns whether a manifest rule or protected tree owns the path instead of a hand patch.
 */
export function isManagedSurfacePath(path: string, manifest: BrandManifest): boolean {
  if (isProtectedPath(path)) return true
  return manifest.rebrand.includes(path)
    || manifest.merge.includes(path)
    || manifest.review.includes(path)
    || (manifest.mixed ?? []).includes(path)
}

/**
 * @param manifest - brand manifest to check.
 * @param gitattributes - `.gitattributes` content.
 * @returns policy violations for the brand manifest and its `.gitattributes` drivers.
 */
export function validateBrandManifest(manifest: BrandManifest, gitattributes: string): string[] {
  const errors: string[] = []
  const rebrand = new Set(manifest.rebrand)
  const merge = new Set(manifest.merge)
  const review = new Set(manifest.review)
  const mixed = new Set(manifest.mixed ?? [])
  const keepUpstreamName = new Set(manifest.keepUpstreamName ?? [])
  const brandPatterns = mergeDriverPatterns(gitattributes, 'brand')
  const brandPatternSet = new Set(brandPatterns)

  for (const [label, entries] of [
    ['rebrand', manifest.rebrand],
    ['merge', manifest.merge],
    ['review', manifest.review],
    ['mixed', manifest.mixed ?? []],
    ['keepUpstreamName', manifest.keepUpstreamName ?? []],
  ] as const) {
    const seen = new Set<string>()
    for (const path of entries) {
      if (seen.has(path)) errors.push(`duplicate ${label} entry: ${path}`)
      seen.add(path)
    }
  }
  for (const path of keepUpstreamName) {
    if (rebrand.has(path) || merge.has(path) || review.has(path) || mixed.has(path)) {
      errors.push(`keepUpstreamName entry is also branded or reviewed: ${path}`)
    }
  }
  const skipCommon = manifest.rules.skipCommon ?? []
  for (const path of skipCommon) {
    if (!rebrand.has(path)) errors.push(`skipCommon entry is not listed in rebrand: ${path}`)
    if ((manifest.rules.files[path] ?? []).length === 0) errors.push(`skipCommon entry has no file rules: ${path}`)
  }
  if (new Set(skipCommon).size !== skipCommon.length) errors.push('duplicate skipCommon entry')
  for (const path of manifest.rebrand) {
    if (isProtectedPath(path)) errors.push(`rebrand entry is inside a protected merge=ours tree: ${path}`)
  }
  for (const path of manifest.review) {
    if (isProtectedPath(path)) errors.push(`review entry is inside a protected merge=ours tree: ${path}`)
  }
  for (const path of manifest.merge) {
    if (!rebrand.has(path)) errors.push(`merge entry is not listed in rebrand: ${path}`)
    if (!brandPatternSet.has(path)) errors.push(`.gitattributes is missing "merge=brand" for ${path}`)
    if (isProtectedPath(path)) errors.push(`merge entry is inside a protected merge=ours tree: ${path}`)
    if (review.has(path)) errors.push(`merge entry is also listed in review: ${path}`)
    if (mixed.has(path)) errors.push(`merge entry is also listed in mixed: ${path}`)
  }
  for (const path of manifest.mixed ?? []) {
    if (!rebrand.has(path)) errors.push(`mixed entry is not listed in rebrand: ${path}`)
    if (isProtectedPath(path)) errors.push(`mixed entry is inside a protected merge=ours tree: ${path}`)
  }
  for (const pattern of brandPatterns) {
    if (!merge.has(pattern)) errors.push(`.gitattributes declares "merge=brand" without a manifest entry: ${pattern}`)
    if (isProtectedPath(pattern)) errors.push(`"merge=brand" is declared inside a protected merge=ours tree: ${pattern}`)
  }
  return errors
}

/**
 * @param gitattributes - `.gitattributes` content.
 * @returns policy violations between `merge=generated-region` declarations and {@link GENERATED_REGION_FILES}.
 */
export function validateGeneratedRegionPolicy(gitattributes: string): string[] {
  const errors: string[] = []
  const declared = mergeDriverPatterns(gitattributes, 'generated-region')
  const declaredSet = new Set(declared)
  const expected = new Set<string>(GENERATED_REGION_FILES)
  const seen = new Set<string>()
  for (const pattern of declared) {
    if (seen.has(pattern)) errors.push(`duplicate merge=generated-region declaration: ${pattern}`)
    seen.add(pattern)
    if (!expected.has(pattern)) errors.push(`merge=generated-region pattern is not recorded in GENERATED_REGION_FILES: ${pattern}`)
    if (isProtectedPath(pattern)) errors.push(`merge=generated-region is declared inside a protected merge=ours tree: ${pattern}`)
    if (mergeDriverPatterns(gitattributes, 'brand').includes(pattern)) {
      errors.push(`pattern declares both merge=brand and merge=generated-region: ${pattern}`)
    }
  }
  for (const pattern of expected) {
    if (!declaredSet.has(pattern)) errors.push(`generated-region rule is missing "merge=generated-region" in .gitattributes: ${pattern}`)
  }
  return errors
}

/**
 * @param gitattributes - `.gitattributes` content.
 * @returns policy violations between `merge=ours` declarations and {@link PROTECTED_GROUPS}.
 */
export function validateProtectedPolicy(gitattributes: string): string[] {
  const errors: string[] = []
  const declared = mergeDriverPatterns(gitattributes, 'ours')
  const declaredSet = new Set(declared)
  const expected = protectedPatterns()
  const expectedSet = new Set(expected)
  const seen = new Set<string>()
  for (const pattern of declared) {
    if (seen.has(pattern)) errors.push(`duplicate merge=ours declaration: ${pattern}`)
    seen.add(pattern)
    if (!expectedSet.has(pattern)) errors.push(`merge=ours pattern is not recorded in PROTECTED_GROUPS: ${pattern}`)
    if (!pattern.includes('/') && !pattern.startsWith('*.')) {
      errors.push(`merge=ours pattern matches basenames at any depth; anchor it with a leading '/': ${pattern}`)
    }
    if (mergeDriverPatterns(gitattributes, 'brand').includes(pattern)) {
      errors.push(`pattern declares both merge=ours and merge=brand: ${pattern}`)
    }
  }
  for (const pattern of expected) {
    if (!declaredSet.has(pattern)) errors.push(`protected rule is missing "merge=ours" in .gitattributes: ${pattern}`)
  }
  return errors
}

/**
 * @param ref - upstream tag or branch ref.
 * @returns whether the ref names an upstream release tag or release branch.
 */
export function isAllowedUpstreamRef(ref: string): boolean {
  const name = ref
    .replace(/^refs\/tags\//u, '')
    .replace(/^refs\/remotes\/upstream\//u, '')
    .replace(/^refs\/heads\//u, '')
    .replace(/^upstream\//u, '')
  return /^dsh-v\d+\.\d+\.\d+(?:-(?:alpha|beta|rc)\.\d+)?$/u.test(name)
    || /^release\/dsh-\d+\.\d+\.\d+$/u.test(name)
}

/**
 * @param upstreamRef - upstream tag or branch ref being merged.
 * @returns the enterprise branch name for that ref, or undefined when the ref is not a release ref.
 */
export function deriveBranchName(upstreamRef: string): string | undefined {
  const name = upstreamRef.replace(/^refs\/tags\//u, '').replace(/^refs\/heads\//u, '')
  const releaseCandidate = /^dsh-v(\d+)\.(\d+)\.(\d+)-(alpha|beta|rc)\.(\d+)$/u.exec(name)
  if (releaseCandidate !== null) {
    const [, major, minor, patch, stage, number] = releaseCandidate
    // Keep the historical `enterprise-vX.Y.<stage>N` name for `.0` releases; include the patch
    // for other releases so `0.3.1-rc.1` cannot collide with `0.3.0-rc.1`.
    return patch === '0'
      ? `enterprise-v${major}.${minor}.${stage}${number}`
      : `enterprise-v${major}.${minor}.${patch}.${stage}${number}`
  }
  const release = /^dsh-v(\d+\.\d+\.\d+)$/u.exec(name)
  if (release !== null) return `enterprise-v${release[1]}`
  return undefined
}

/** Facts about the clone and branch that decide whether a merge may start. */
export interface BranchStartFacts {
  /** Branch checked out before the merge starts. */
  readonly currentBranch: string
  /** Branch the merge runs on. */
  readonly targetBranch: string
  /** Whether `targetBranch` already exists locally while another branch is checked out. */
  readonly targetBranchExists: boolean
  /** Whether `targetBranch` already exists on origin. */
  readonly targetBranchRemoteExists: boolean
  /** Upstream tag or branch ref being merged. */
  readonly upstreamRef: string
  /** Whether the upstream commit is already an ancestor of the target branch. */
  readonly upstreamAlreadyMerged: boolean
  /** Whether a fork surface record exists in the working tree. */
  readonly surfaceRecorded: boolean
  /** Upstream commit recorded by the fork surface, when a record exists. */
  readonly recordedUpstreamCommit: string | undefined
  /** Whether the current branch contains the recorded upstream commit. */
  readonly headContainsRecordedUpstream: boolean
  /** Other enterprise branches that strictly descend from the current branch. */
  readonly newerEnterpriseBranches: readonly string[]
}

/**
 * @param facts - branch and clone facts gathered before a merge starts.
 * @returns user-facing errors that must stop the merge; empty when the start is allowed.
 */
export function branchStartErrors(facts: BranchStartFacts): string[] {
  const errors: string[] = []
  const isMaster = /^(?:refs\/heads\/|upstream\/)?master$/u.test(facts.upstreamRef)
  if (isMaster) {
    errors.push('merge an upstream release tag, not master: master carries release-sync merges and unrelated history')
  } else if (!isAllowedUpstreamRef(facts.upstreamRef)) {
    errors.push(`merge an upstream release tag or release branch, not ${facts.upstreamRef}`)
  }
  const isEnterpriseBranch = facts.currentBranch === 'enterprise' || facts.currentBranch.startsWith('enterprise-')
  if (!isEnterpriseBranch) {
    errors.push(`start from an enterprise branch, not ${facts.currentBranch}`)
  }
  if (facts.newerEnterpriseBranches.length > 0) {
    errors.push(
      `branch ${facts.currentBranch} is behind newer enterprise branch(es): ${facts.newerEnterpriseBranches.join(', ')}; `
      + 'start from the newest one',
    )
  }
  if (facts.surfaceRecorded && facts.recordedUpstreamCommit === undefined) {
    errors.push(
      'the fork surface record has no upstream baseline; backfill upstream.ref '
      + 'in enterprise/tools/upstream-surface.json before merging',
    )
  }
  if (facts.recordedUpstreamCommit !== undefined && !facts.headContainsRecordedUpstream) {
    errors.push(
      `branch ${facts.currentBranch} does not contain the recorded upstream base ${facts.recordedUpstreamCommit}; `
      + 'start from the newest enterprise branch',
    )
  }
  if (facts.currentBranch === facts.targetBranch) {
    if (facts.upstreamAlreadyMerged) {
      errors.push(`${facts.upstreamRef} is already merged into ${facts.targetBranch}`)
    }
    return errors
  }
  if (facts.targetBranchExists) {
    errors.push(`branch ${facts.targetBranch} already exists`)
  }
  if (facts.targetBranchRemoteExists) {
    errors.push(`branch ${facts.targetBranch} already exists on origin`)
  }
  return errors
}

/** One recorded-session snapshot scenario whose expectation pins a guarded patch. */
export interface GuardedSnapshot {
  /** Scenario directory name under `snapshots/session`. */
  readonly scenario: string
  /** Behavior the recorded expectation keeps visible. */
  readonly guards: string
}

/** One upstream package whose patched behavior a clean merge can still drop. */
export interface GuardedPatch {
  /** Package directory the patch lives in; a merge touching it re-runs the specs. */
  readonly package: string
  /** The behavior that disappears when the patch does. */
  readonly guards: string
  /** Specs that fail when it does. */
  readonly specs: readonly string[]
  /** Recorded-session scenarios that replay alongside the specs when the patch changes model-visible output. */
  readonly snapshots?: readonly GuardedSnapshot[]
}

/**
 * Fork-modified root and site configuration files guarded by the private root
 * configuration contract spec.
 */
const GUARDED_ROOT_CONFIGS = new Set([
  '.gitattributes',
  '.gitignore',
  '.jscpd.json',
  '.oxlintrc.json',
  '.oxlintrc.staged.json',
  'lefthook.yml',
  'package.json',
  'tsconfig.client.json',
  'tsconfig.host.json',
  'vitest.config.ts',
  'website/.vitepress/config.ts',
])

/** Production packages with fork patches and the contract specs that keep them alive. */
export const GUARDED_PATCHES: readonly GuardedPatch[] = [
  {
    package: 'packages/client/ui-settings-models/',
    guards: 'the deployment policy keeps unlisted and local models off the Models page',
    specs: [
      'packages/client/ui-settings-models/tests/components.client.spec.tsx',
      'packages/client/ui-settings-models/tests/deployment.client.spec.ts',
    ],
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
    package: 'packages/core/tools/',
    guards: 'the tool service names the Loader entry that registered each tool so deployments attribute calls to packages',
    specs: ['packages/core/tools/tests/owner.spec.ts'],
    snapshots: [
      {
        scenario: 'cordis-inspect-jsdoc',
        guards: 'the recorded Cordis inspection lists the ToolsService ownerOf contract',
      },
    ],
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
    package: 'apps/cli/src/',
    guards: 'a missing Web profile starts with the shipped Web layers plus the product built-in bundles selected',
    specs: ['enterprise/tools/tests/web-profile-defaults.spec.ts'],
  },
  {
    package: 'packages/client/ui-plugin-manager/',
    guards: 'the plugin manager omits its own settings section from the config ledger and opens contributed tabs from cross-plugin navigation',
    specs: [
      'packages/client/ui-plugin-manager/tests/config-ledger.client.spec.ts',
      'packages/client/ui-plugin-manager/tests/components.client.spec.tsx',
      'packages/client/ui-plugin-manager/tests/browser-plugin.client.spec.tsx',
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
    package: 'packages/client/ui-agent-preset/',
    guards: 'the preset picker searches presets, folds skills-library experts into a submenu, and the settings roster leaves expert presets to the Experts tab',
    specs: [
      'packages/client/ui-agent-preset/tests/components.client.spec.tsx',
      'packages/client/ui-agent-preset/tests/section.client.spec.tsx',
    ],
  },
  {
    package: 'packages/client/ui-workspace/',
    guards: 'Workspace flows apply deployment Session defaults (permission preset and model) after creating a Session',
    specs: ['packages/client/ui-workspace/tests/workspaces-service.client.spec.ts'],
  },
  {
    package: 'packages/preset/agent-preset-registry/',
    guards: 'Falls back to the deployment default preset when selectedDefault names a removed preset',
    specs: ['packages/preset/agent-preset-registry/tests/registry.spec.ts'],
  },
  {
    package: 'packages/boot/plugin-manager/',
    guards: 'product built-in bundles stay listed as Plugins entries',
    specs: ['packages/boot/plugin-manager/tests/catalog.spec.ts'],
  },
  {
    package: 'packages/experimental/client-ui-connectors/',
    guards: 'MCP server purpose notes stay editable and length-bounded in the connector form',
    specs: [
      'packages/experimental/client-ui-connectors/tests/server-form.client.spec.ts',
      'packages/experimental/client-ui-connectors/tests/browser-plugin.client.spec.ts',
    ],
  },
  {
    package: 'packages/mcp/mcp-client/',
    guards: 'MCP server descriptions stay configured, bounded, and published before server instructions',
    specs: ['packages/mcp/mcp-client/tests/apply.spec.ts'],
  },
  {
    package: 'packages/mcp/mcp-manager/',
    guards: 'managed MCP server entries keep the description field and pass it to clients',
    specs: ['packages/mcp/mcp-manager/tests/manager.spec.ts'],
  },
  {
    package: 'packages/skill/tool-skill/',
    guards: 'skill catalog entries render and republish whenToUse hints',
    specs: ['packages/skill/tool-skill/tests/tool-skill.spec.ts'],
  },
  {
    package: 'packages/util/official-bundles/',
    guards: 'product built-in bundles stay declared for the plugin manager catalog',
    specs: ['packages/util/official-bundles/tests/official-bundles.spec.ts'],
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
    package: 'apps/web/scripts/',
    guards: 'app icon rendering keeps the Plus edition badge in tile artwork and omits it from maskable artwork',
    specs: ['apps/web/tests/app-icons.spec.ts'],
  },
  {
    package: 'scripts/',
    guards: 'private packages, distribution branding, and documentation generators keep their fork registrations',
    specs: [
      'scripts/check-workspace-constraints.spec.ts',
      'scripts/clean.spec.ts',
      'scripts/client-build-environment.host.spec.ts',
      'scripts/dev-web.spec.ts',
      'scripts/gen-cordis-catalog-partition.spec.ts',
      'scripts/gen-doc-graphs.spec.ts',
      'scripts/project-doc-site.spec.ts',
      'scripts/translation-pairing.spec.ts',
    ],
  },
  {
    package: 'apps/web/vite.config.ts',
    guards: 'the web document title defaults to the Plus product name and replaces any upstream title element',
    specs: ['apps/web/tests/private-web-config.spec.ts'],
  },
  {
    package: 'package.json',
    guards: 'the enterprise CLI, git driver setup, and web docs build stay wired into root scripts',
    specs: ['enterprise/tools/tests/private-root-config.spec.ts'],
  },
  {
    package: 'tsconfig.client.json',
    guards: 'private client packages stay referenced by the client TypeScript program',
    specs: ['enterprise/tools/tests/private-root-config.spec.ts'],
  },
  {
    package: 'tsconfig.host.json',
    guards: 'private host packages and the enterprise registry hook stay in the host TypeScript program',
    specs: ['enterprise/tools/tests/private-root-config.spec.ts'],
  },
  {
    package: 'vitest.config.ts',
    guards: 'enterprise merge tool tests stay in the repository vitest include set',
    specs: ['enterprise/tools/tests/private-root-config.spec.ts'],
  },
  {
    package: 'lefthook.yml',
    guards: 'pre-commit surface checks and the post-merge drift report stay installed',
    specs: ['enterprise/tools/tests/private-root-config.spec.ts'],
  },
  {
    package: 'website/.vitepress/config.ts',
    guards: 'the Chinese-only documentation projection switch stays available',
    specs: ['enterprise/tools/tests/private-root-config.spec.ts'],
  },
  {
    package: '.gitattributes',
    guards: 'merge=ours and merge=brand driver patterns stay configured',
    specs: ['enterprise/tools/tests/private-root-config.spec.ts'],
  },
  {
    package: '.gitignore',
    guards: 'private build outputs and editor state stay ignored',
    specs: ['enterprise/tools/tests/private-root-config.spec.ts'],
  },
  {
    package: '.jscpd.json',
    guards: 'the private auth service stays outside the duplication gate',
    specs: ['enterprise/tools/tests/private-root-config.spec.ts'],
  },
  {
    package: '.oxlintrc.json',
    guards: 'the private auth service stays outside the lint program',
    specs: ['enterprise/tools/tests/private-root-config.spec.ts'],
  },
  {
    package: '.oxlintrc.staged.json',
    guards: 'the private auth service stays outside the staged lint program',
    specs: ['enterprise/tools/tests/private-root-config.spec.ts'],
  },
]

/**
 * @returns every distinct contract spec path owned by {@link GUARDED_PATCHES}, sorted.
 */
export function guardedSpecs(): string[] {
  return [...new Set(GUARDED_PATCHES.flatMap(patch => [...patch.specs]))].sort()
}

/** One recorded-session snapshot scenario pinned to a guarded package. */
export interface GuardedSnapshotScenario extends GuardedSnapshot {
  /** Package key whose patch the scenario guards. */
  readonly package: string
}

/**
 * @returns every recorded-session snapshot scenario registered on a guarded patch, sorted by scenario name.
 */
export function guardedSnapshots(): GuardedSnapshotScenario[] {
  return GUARDED_PATCHES
    .flatMap(patch => (patch.snapshots ?? []).map(snapshot => ({ ...snapshot, package: patch.package })))
    .sort((left, right) => left.scenario.localeCompare(right.scenario))
}

/** Production packages whose fork change needs no contract spec because a generator owns the file. */
export const GUARD_EXEMPT_PACKAGES: readonly { readonly package: string, readonly reason: string }[] = [
  {
    package: 'packages/extensions/cordis-client-runner/src/',
    reason: 'the generated client catalog is kept by merge=ours and verified by gen-client-catalog --check',
  },
  {
    package: 'packages/extensions/cordis-host-runner/src/',
    reason: 'the generated API catalog is kept by merge=ours and verified by gen-cordis-catalog --check',
  },
  {
    package: 'packages/preset/agent-preset/skills/',
    reason: 'the generated plugin package reference is kept by merge=ours and verified by gen-plugin-packages --check',
  },
  {
    package: 'packages/computer-use/cua-animations/native/',
    reason: 'the MSBuild property only enables non-Windows editor analysis; runtime builds stay Windows-only',
  },
  {
    package: 'packages/computer-use/cua-windows/native/',
    reason: 'the MSBuild property only enables non-Windows editor analysis; runtime builds stay Windows-only',
  },
]

/**
 * @param path - repository-relative path.
 * @returns the production package key that owns the path, or undefined when the path is not fork-runnable source.
 */
export function productionPackageKey(path: string): string | undefined {
  if (GUARDED_ROOT_CONFIGS.has(path)) return path
  const parts = path.split('/')
  if (parts[0] === 'packages' && parts.length >= 4 && ['src', 'native', 'skills'].includes(parts[3] ?? '')) {
    return `${parts.slice(0, 4).join('/')}/`
  }
  if (parts[0] === 'apps' && parts.length >= 3 && ['src', 'scripts', 'installer'].includes(parts[2] ?? '')) {
    return `${parts.slice(0, 3).join('/')}/`
  }
  if (parts[0] === 'apps' && parts.length === 3 && parts[2] === 'vite.config.ts') return path
  if (parts[0] === 'scripts' && parts.length >= 2) return 'scripts/'
  return undefined
}

/**
 * @param key - production package key.
 * @returns whether a contract spec or explicit exemption owns the package.
 */
export function packageIsGuarded(key: string): boolean {
  return GUARDED_PATCHES.some(patch => key.startsWith(patch.package))
    || GUARD_EXEMPT_PACKAGES.some(entry => key.startsWith(entry.package))
}

/**
 * @param paths - repository-relative paths fork-owned paths that differ from upstream.
 * @returns production package keys without a contract spec or exemption, sorted.
 */
export function unguardedProductionPackages(paths: readonly string[]): string[] {
  return [...new Set(paths
    .map(productionPackageKey)
    .filter((key): key is string => key !== undefined && !packageIsGuarded(key)))]
    .sort()
}

/** Private top-level trees that never belong to the upstream surface. */
export const PRIVATE_TREES = ['auth-service/', 'enterprise/', 'enterprise-demo/', 'examples/'] as const

/**
 * Private packages that live inside an upstream tree. Every file under one is
 * this distribution's own, so the surface record keeps the directory instead of its files.
 */
export const PRIVATE_ROOTS = [
  'apps/desktop-private-auth/',
  'apps/web-private-bundle/',
  'packages/account/enterprise-auth/',
  'packages/client/ui-settings-docs/',
  'packages/client/ui-settings-enterprise/',
  'packages/client/ui-skills-library/',
] as const

/**
 * @param path - repository-relative path.
 * @returns whether the path belongs to a registered private tree or package root.
 */
export function isPrivateOwnedPath(path: string): boolean {
  return [...PRIVATE_TREES, ...PRIVATE_ROOTS].some(prefix => path.startsWith(prefix))
}

/**
 * @param paths - changed repository-relative paths.
 * @param baseTrees - top-level directory names present at the upstream base.
 * @param privateTrees - registered root-level private trees ending in `/`.
 * @returns root-level directories absent from the base and unregistered as private trees, sorted.
 */
export function unregisteredPrivateTrees(
  paths: readonly string[],
  baseTrees: ReadonlySet<string>,
  privateTrees: readonly string[] = PRIVATE_TREES,
): string[] {
  const missing = new Set<string>()
  for (const path of paths) {
    const slash = path.indexOf('/')
    if (slash === -1) continue
    const directory = path.slice(0, slash)
    if (baseTrees.has(directory) || privateTrees.includes(`${directory}/`)) continue
    missing.add(`${directory}/`)
  }
  return [...missing].sort()
}

/**
 * @param packageDirs - workspace package directories present in the working tree.
 * @param basePackageDirs - workspace package directories present at the recorded upstream base.
 * @param privateRoots - registered private package roots ending in `/`.
 * @returns package directories added by the fork without a {@link PRIVATE_ROOTS} entry.
 */
export function unregisteredPrivateRoots(
  packageDirs: readonly string[],
  basePackageDirs: ReadonlySet<string>,
  privateRoots: readonly string[],
): string[] {
  return packageDirs
    .filter(dir => !basePackageDirs.has(dir) && !privateRoots.includes(`${dir}/`))
    .map(dir => `${dir}/`)
    .sort()
}

/**
 * Trees the fork owns wholesale through `.gitattributes` (`merge=ours`): a merge
 * keeps this distribution's copy and the generator re-runs, so the record keeps
 * the directory instead of its files.
 */
export const GENERATED_ZONES = [
  'apps/desktop/tests/expected/',
  'apps/web/tests/expected/',
  'packages/extensions/cordis-client-runner/src/client/api-catalog.ts',
  'packages/extensions/cordis-client-runner/src/client/slot-catalog.ts',
  'packages/extensions/cordis-host-runner/src/api-catalog.ts',
  'snapshots/',
] as const

/**
 * Private files that live inside upstream source or test directories under a
 * distinctive prefix. Every path matching one is this distribution's own, so
 * the surface record keeps the prefix instead of each file.
 */
export const PRIVATE_ZONES = [
  '.github/workflows/enterprise-',
  'apps/desktop/src/private-',
  'apps/desktop/tests/private-',
  'apps/desktop-host/tests/private-',
  'apps/web/tests/private-',
] as const

/**
 * @param changed - changed upstream paths.
 * @returns recorded entries that collapse private roots and generated zones to directory or file prefixes.
 */
export function surfaceEntriesFor(changed: readonly string[]): string[] {
  const zones: readonly string[] = [...PRIVATE_ROOTS, ...GENERATED_ZONES]
  const zoneEntries = zones.filter(prefix => changed.some(path => path.startsWith(prefix)))
  const privateZoneEntries = PRIVATE_ZONES.filter(prefix => changed.some(path => path.startsWith(prefix)))
  const remaining = changed.filter(path => !zones.some(prefix => path.startsWith(prefix))
    && !PRIVATE_ZONES.some(prefix => path.startsWith(prefix)))
  return [...new Set([...zoneEntries, ...privateZoneEntries, ...remaining])].sort()
}

/**
 * @param path - repository-relative path.
 * @param entries - recorded paths and directory prefixes.
 * @returns whether an entry covers the path.
 */
export function surfaceCovers(path: string, entries: readonly string[]): boolean {
  return entries.some((entry) => {
    if (entry.endsWith('/')) return path.startsWith(entry)
    if (entry.endsWith('-')) return path.startsWith(entry)
    return path === entry
  })
}

/**
 * @param previousEntries - entries recorded before this write.
 * @param entries - entries about to be recorded.
 * @param reasons - recorded reason map.
 * @returns newly added file entries that carry no recorded reason, sorted.
 */
export function newSurfaceEntriesWithoutReasons(
  previousEntries: readonly string[],
  entries: readonly string[],
  reasons: Readonly<Record<string, string>>,
): string[] {
  const previous = new Set(previousEntries)
  return entries
    .filter(entry => !previous.has(entry) && !entry.endsWith('/') && !entry.endsWith('-') && reasons[entry] === undefined)
    .sort()
}

/**
 * @param changed - upstream paths the fork currently changes.
 * @param recorded - entries recorded on the surface.
 * @returns unrecorded changes and recorded entries no longer changed.
 */
export function surfaceDrift(
  changed: readonly string[],
  recorded: readonly string[],
): { readonly unrecorded: readonly string[], readonly stale: readonly string[] } {
  const unrecorded = changed.filter(path => !surfaceCovers(path, recorded))
  const stale = recorded.filter((entry) => {
    if (entry.endsWith('-')) return !changed.some(path => path.startsWith(entry))
    const prefix = entry.replace(/\/$/u, '')
    return !changed.some(path => path === prefix || path.startsWith(`${prefix}/`))
  })
  return { unrecorded, stale }
}

const TSCONFIG_ALIAS_BEGIN = '// BEGIN generated package aliases'
const TSCONFIG_ALIAS_END = '// END generated package aliases'

/**
 * @param text - `tsconfig.base.json` contents.
 * @returns the text with the generated package-alias region collapsed to its markers.
 */
export function stripGeneratedAliasesRegion(text: string): string {
  const lines = text.split('\n')
  const begin = lines.findIndex(line => line.includes(TSCONFIG_ALIAS_BEGIN))
  const end = lines.findIndex((line, index) => index > begin && line.includes(TSCONFIG_ALIAS_END))
  if (begin === -1 || end === -1) return text
  return [...lines.slice(0, begin), TSCONFIG_ALIAS_BEGIN, TSCONFIG_ALIAS_END, ...lines.slice(end + 1)].join('\n')
}

/**
 * Check that upstream changes to `tsconfig.base.json` outside the generated
 * package aliases reached the fork copy, which `merge=ours` keeps whole.
 *
 * Fork-owned lines are lines present in the fork parent outside the generated
 * region but absent from the merge base; they are removed from every side
 * before comparing so a deliberate hand-written alias does not mask drift.
 *
 * @param input - `tsconfig.base.json` contents at each merge stage.
 * @returns whether upstream changed the non-generated region and any drift errors.
 */
export function tsconfigUpstreamDriftErrors(input: {
  readonly mergeBase: string
  readonly upstream: string
  readonly preMerge: string
  readonly merged: string
}): { readonly upstreamChanged: boolean, readonly errors: readonly string[] } {
  const base = stripGeneratedAliasesRegion(input.mergeBase)
  const next = stripGeneratedAliasesRegion(input.upstream)
  const oldFork = stripGeneratedAliasesRegion(input.preMerge)
  const forkNow = stripGeneratedAliasesRegion(input.merged)
  const baseLines = new Set(base.split('\n'))
  const nextLines = new Set(next.split('\n'))
  const forkOwned = new Set([
    ...oldFork.split('\n').filter(line => !baseLines.has(line)),
    ...forkNow.split('\n').filter(line => !nextLines.has(line) && !baseLines.has(line)),
  ])
  const normalize = (text: string): string => text.split('\n')
    .filter(line => !forkOwned.has(line))
    .join('\n')
  const upstreamChanged = normalize(next) !== normalize(base)
  const errors: string[] = []
  if (normalize(forkNow) !== normalize(next)) {
    errors.push(upstreamChanged
      ? 'tsconfig.base.json changed outside the generated package aliases upstream; merge those edits into the fork copy'
      : 'tsconfig.base.json differs from upstream outside the generated package aliases; align it with the merged upstream file')
  }
  return { upstreamChanged, errors }
}

/**
 * @param manifest - manifest object to copy without its `version` member.
 * @returns a shallow copy without `version`.
 */
function withoutVersion(manifest: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const rest = { ...manifest }
  delete rest.version
  return rest
}

/**
 * @param text - manifest content to parse.
 * @returns the parsed top-level object, or undefined when the content is absent or not valid JSON.
 */
function parseManifestObject(text: string | undefined): Readonly<Record<string, unknown>> | undefined {
  if (text === undefined) return undefined
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (error) {
    // Non-JSON manifest content remains a manual review item.
    if (error instanceof SyntaxError) return undefined
    throw error
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  return value as Record<string, unknown>
}

/**
 * Check whether an upstream manifest change only moves `version` and the merged manifest carries the new value.
 *
 * Files both sides touched are listed as resolved locally; a manifest whose
 * only upstream delta is its version needs no manual comparison once the merged
 * copy carries the upstream version and no other upstream field changed.
 *
 * @param mergeBaseText - manifest content at the merge base.
 * @param upstreamText - manifest content at the upstream parent.
 * @param mergedText - manifest content in the merged result.
 * @returns true when `version` is the only upstream field that changed and the merged manifest carries it.
 */
export function versionOnlyManifestResolution(
  mergeBaseText: string | undefined,
  upstreamText: string | undefined,
  mergedText: string | undefined,
): boolean {
  const base = parseManifestObject(mergeBaseText)
  const upstream = parseManifestObject(upstreamText)
  const merged = parseManifestObject(mergedText)
  if (base === undefined || upstream === undefined || merged === undefined) return false
  const baseVersion = base.version
  const upstreamVersion = upstream.version
  if (typeof baseVersion !== 'string' || typeof upstreamVersion !== 'string') return false
  if (baseVersion === upstreamVersion || merged.version !== upstreamVersion) return false
  return isDeepStrictEqual(withoutVersion(base), withoutVersion(upstream))
}

/** What happened to one protected path that differs from upstream after a merge. */
export interface ProtectedDisposition {
  /** `regenerated` changed the pre-merge copy; `kept` left it unchanged and needs a reason for refresh groups. */
  readonly status: 'regenerated' | 'kept'
  /** Why a kept path was not regenerated, required for groups whose refresh command is mechanical. */
  readonly reason?: string
}

/** Committed record that an operator reviewed protected-tree drift for one merge commit. */
export interface MergeReviewRecord {
  /** Full merge commit id the review covers. */
  readonly merge: string
  /** Upstream ref merged by that commit. */
  readonly upstream: string
  /** Commit id the upstream ref resolved to before merging. */
  readonly upstreamCommit: string
  /** Protected paths whose groups need manual review, sorted. */
  readonly protectedPaths: readonly string[]
  /** SHA-256 of each reviewed path's merged content, proving the record matches what was reviewed. */
  readonly protectedDigests: Readonly<Record<string, string>>
  /** How each held path changed relative to the pre-merge copy; absent in legacy records. */
  readonly protectedDispositions?: Readonly<Record<string, ProtectedDisposition>>
}

/** Repository-relative directory holding committed merge-review records. */
export const MERGE_REVIEW_DIRECTORY = 'enterprise/merge-reviews'

/**
 * @param mergeCommit - full merge commit id.
 * @returns repository-relative path of its review record.
 */
export function mergeReviewPath(mergeCommit: string): string {
  return `${MERGE_REVIEW_DIRECTORY}/${mergeCommit}.json`
}

/**
 * @param record - review record to serialize.
 * @returns the committed JSON text with one trailing newline.
 */
export function serializeMergeReview(record: MergeReviewRecord): string {
  return `${JSON.stringify(record, null, 2)}\n`
}

/**
 * @param value - serialized `protectedDispositions` member.
 * @returns parsed dispositions, undefined when absent, or `'invalid'` when malformed.
 */
function parseProtectedDispositions(value: unknown): Readonly<Record<string, ProtectedDisposition>> | undefined | 'invalid' {
  if (value === undefined) return undefined
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return 'invalid'
  const result: Record<string, ProtectedDisposition> = {}
  for (const [path, entry] of Object.entries(value)) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return 'invalid'
    const candidate = entry as Record<string, unknown>
    if (candidate.status !== 'regenerated' && candidate.status !== 'kept') return 'invalid'
    if (candidate.reason !== undefined && typeof candidate.reason !== 'string') return 'invalid'
    result[path] = candidate.reason === undefined
      ? { status: candidate.status }
      : { status: candidate.status, reason: candidate.reason }
  }
  return result
}

/**
 * @param text - committed review record content.
 * @returns the parsed record, or undefined when the JSON does not carry the required fields.
 */
export function parseMergeReview(text: string): MergeReviewRecord | undefined {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (error) {
    // A malformed record is reported as invalid by the caller instead of crashing the gate.
    if (error instanceof SyntaxError) return undefined
    throw error
  }
  if (typeof value !== 'object' || value === null) return undefined
  const record = value as Record<string, unknown>
  if (typeof record.merge !== 'string' || typeof record.upstream !== 'string'
    || typeof record.upstreamCommit !== 'string' || !Array.isArray(record.protectedPaths)
    || !record.protectedPaths.every(path => typeof path === 'string')
    || typeof record.protectedDigests !== 'object' || record.protectedDigests === null
    || Array.isArray(record.protectedDigests)
    || !Object.values(record.protectedDigests).every(digest => typeof digest === 'string')) return undefined
  const dispositions = parseProtectedDispositions(record.protectedDispositions)
  if (dispositions === 'invalid') return undefined
  return {
    merge: record.merge,
    upstream: record.upstream,
    upstreamCommit: record.upstreamCommit,
    protectedPaths: record.protectedPaths as string[],
    protectedDigests: record.protectedDigests as Record<string, string>,
    ...(dispositions === undefined ? {} : { protectedDispositions: dispositions }),
  }
}

/**
 * @param record - parsed review record, when present.
 * @param expected - merge facts the record must match.
 * @returns whether the record covers the merge commit, every expected review path, and their reviewed content.
 */
export function mergeReviewMatches(
  record: MergeReviewRecord | undefined,
  expected: {
    readonly merge: string
    readonly upstreamCommit: string
    readonly protectedPaths: readonly string[]
    readonly protectedDigests: Readonly<Record<string, string>>
  },
): boolean {
  if (record === undefined) return false
  if (record.merge !== expected.merge || record.upstreamCommit !== expected.upstreamCommit) return false
  const recorded = new Set(record.protectedPaths)
  const actual = [...expected.protectedPaths].sort()
  if (!actual.every(path => recorded.has(path))) return false
  return actual.every(path => record.protectedDigests[path] === expected.protectedDigests[path])
}
