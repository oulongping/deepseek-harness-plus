import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  GUARDED_PATCHES,
  MERGE_DRIVERS,
  branchStartErrors,
  brandText,
  deriveBranchName,
  guardedSnapshots,
  guardedSpecs,
  isManagedSurfacePath,
  isProtectedPath,
  matchesProtectedPattern,
  mergeReviewMatches,
  packageIsGuarded,
  parseMergeReview,
  productionPackageKey,
  serializeMergeReview,
  stripGeneratedAliasesRegion,
  surfaceDrift,
  surfaceEntriesFor,
  newSurfaceEntriesWithoutReasons,
  tsconfigUpstreamDriftErrors,
  unguardedProductionPackages,
  unregisteredPrivateRoots,
  unregisteredPrivateTrees,
  validateBrandManifest,
  validateGeneratedRegionPolicy,
  validateProtectedPolicy,
  versionOnlyManifestResolution,
  type BrandManifest,
  type MergeReviewRecord,
} from '../merge-policy.ts'

const root = resolve(import.meta.dirname, '../../..')
const gitattributes = readFileSync(join(root, '.gitattributes'), 'utf8')
const manifest = JSON.parse(
  readFileSync(join(root, 'enterprise/tools/brand-files.json'), 'utf8'),
) as BrandManifest

/** A manifest with one extra or removed entry for validation tests. */
function manifestWith(overrides: Partial<BrandManifest>): BrandManifest {
  return { ...manifest, ...overrides }
}

describe('deriveBranchName', () => {
  it('keeps the historical branch name for x.y.0 release candidates', () => {
    expect(deriveBranchName('dsh-v0.3.0-rc.4')).toBe('enterprise-v0.3.rc4')
    expect(deriveBranchName('refs/tags/dsh-v0.3.0-rc.5')).toBe('enterprise-v0.3.rc5')
  })

  it('includes the patch for later release candidates so rc names cannot collide', () => {
    expect(deriveBranchName('dsh-v0.3.1-rc.1')).toBe('enterprise-v0.3.1.rc1')
  })

  it('derives alpha and beta candidate branches from release tags', () => {
    expect(deriveBranchName('dsh-v0.4.0-alpha.1')).toBe('enterprise-v0.4.alpha1')
    expect(deriveBranchName('refs/tags/dsh-v0.4.1-beta.2')).toBe('enterprise-v0.4.1.beta2')
  })

  it('derives final release branches and rejects non-release refs', () => {
    expect(deriveBranchName('dsh-v0.4.0')).toBe('enterprise-v0.4.0')
    expect(deriveBranchName('refs/heads/release/dsh-0.3.0')).toBeUndefined()
    expect(deriveBranchName('upstream/master')).toBeUndefined()
  })
})

describe('protected pattern matching', () => {
  it('matches exact paths, directory globs, and basename suffixes', () => {
    expect(matchesProtectedPattern('pnpm-lock.yaml', 'pnpm-lock.yaml')).toBe(true)
    expect(matchesProtectedPattern('/pnpm-lock.yaml', 'pnpm-lock.yaml')).toBe(true)
    expect(matchesProtectedPattern('/pnpm-lock.yaml', 'packages/example/pnpm-lock.yaml')).toBe(false)
    expect(matchesProtectedPattern('snapshots/**', 'snapshots/session/a.jsonl')).toBe(true)
    expect(matchesProtectedPattern('snapshots/**', 'docs/snapshots/a.jsonl')).toBe(false)
    expect(matchesProtectedPattern('*.i18n.yaml', 'packages/client/README.i18n.yaml')).toBe(true)
    expect(matchesProtectedPattern('docs/config-catalog.md', 'docs/config-catalog.zh.md')).toBe(false)
    expect(matchesProtectedPattern('apps/web/public/*.png', 'apps/web/public/icon-192.png')).toBe(true)
    expect(matchesProtectedPattern('apps/web/public/*.png', 'apps/web/public/icon.svg')).toBe(false)
  })

  it('anchors root README protection so nested package READMEs stay hand-patched upstream files', () => {
    expect(matchesProtectedPattern('/README.md', 'README.md')).toBe(true)
    expect(matchesProtectedPattern('/README.md', 'apps/desktop/README.md')).toBe(false)
    expect(isProtectedPath('README.md')).toBe(true)
    expect(isProtectedPath('packages/client/ui-sidebar/README.md')).toBe(false)
  })
})

describe('merge policy validation', () => {
  it('accepts the repository policy', () => {
    expect(validateProtectedPolicy(gitattributes)).toEqual([])
    expect(validateBrandManifest(manifest, gitattributes)).toEqual([])
    expect(validateGeneratedRegionPolicy(gitattributes)).toEqual([])
  })

  it('keeps merge=generated-region declarations aligned with GENERATED_REGION_FILES', () => {
    const missing = gitattributes.replace(/^docs\/subsystems\/tools\.md merge=generated-region$/mu, '')
    expect(validateGeneratedRegionPolicy(missing)).toContain(
      'generated-region rule is missing "merge=generated-region" in .gitattributes: docs/subsystems/tools.md',
    )
    const extra = `${gitattributes}\ndocs/subsystems/other.md merge=generated-region\n`
    expect(validateGeneratedRegionPolicy(extra)).toContain(
      'merge=generated-region pattern is not recorded in GENERATED_REGION_FILES: docs/subsystems/other.md',
    )
    const overlap = `${gitattributes}\npackages/preset/agent-preset/skills/dsh-doc/references/packages.md merge=generated-region\n`
    expect(validateGeneratedRegionPolicy(overlap)).toContain(
      'merge=generated-region is declared inside a protected merge=ours tree: packages/preset/agent-preset/skills/dsh-doc/references/packages.md',
    )
  })

  it('configures the same merge drivers setup-git writes', () => {
    const setup = readFileSync(join(root, 'enterprise/tools/setup-git.mjs'), 'utf8')
    for (const [key, value] of MERGE_DRIVERS) {
      expect(setup).toContain(key)
      expect(setup).toContain(value)
    }
  })

  it('rejects a protected rule missing from .gitattributes', () => {
    const mutated = gitattributes.replace(/^snapshots\/\*\* merge=ours$/mu, '')
    expect(validateProtectedPolicy(mutated)).toContain('protected rule is missing "merge=ours" in .gitattributes: snapshots/**')
  })

  it('rejects merge=ours patterns the policy does not record', () => {
    const mutated = `${gitattributes}\nuntracked/** merge=ours\n`
    expect(validateProtectedPolicy(mutated)).toContain('merge=ours pattern is not recorded in PROTECTED_GROUPS: untracked/**')
  })

  it('rejects unanchored basename merge=ours patterns while allowing suffix globs', () => {
    const mutated = gitattributes.replace(/^\/README\.md merge=ours$/mu, 'README.md merge=ours')
    expect(validateProtectedPolicy(mutated)).toContain(
      "merge=ours pattern matches basenames at any depth; anchor it with a leading '/': README.md",
    )
    expect(validateProtectedPolicy(gitattributes)).toEqual([])
  })

  it('rejects duplicate and conflicting merge driver declarations', () => {
    const duplicated = `${gitattributes}\n/pnpm-lock.yaml merge=ours\n/pnpm-lock.yaml merge=brand\n`
    const errors = validateProtectedPolicy(duplicated)
    expect(errors).toContain('duplicate merge=ours declaration: /pnpm-lock.yaml')
    expect(errors).toContain('pattern declares both merge=ours and merge=brand: /pnpm-lock.yaml')
  })

  it('rejects brand merge entries that are not rebranded or declared in .gitattributes', () => {
    const entry = manifest.merge[0] as string
    const mutated = manifestWith({
      rebrand: manifest.rebrand.filter(path => path !== entry),
      merge: manifest.merge,
    })
    const withoutLine = gitattributes.replace(new RegExp(`^${entry.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')} merge=brand$`, 'mu'), '')
    const errors = validateBrandManifest(mutated, withoutLine)
    expect(errors).toContain(`merge entry is not listed in rebrand: ${entry}`)
    expect(errors).toContain(`.gitattributes is missing "merge=brand" for ${entry}`)
  })

  it('rejects merge=brand entries the manifest does not record and protected overlap', () => {
    const extra = `${gitattributes}\napps/example.ts merge=brand\n`
    expect(validateBrandManifest(manifest, extra)).toContain(
      '.gitattributes declares "merge=brand" without a manifest entry: apps/example.ts',
    )
    const overlap = manifestWith({
      merge: [...manifest.merge, 'snapshots/web/document-preview/document.expected.md'],
      rebrand: [...manifest.rebrand, 'snapshots/web/document-preview/document.expected.md'],
      review: [...manifest.review, 'snapshots/web/document-preview/document.expected.md'],
    })
    const errors = validateBrandManifest(overlap, gitattributes)
    expect(errors).toContain('merge entry is inside a protected merge=ours tree: snapshots/web/document-preview/document.expected.md')
    expect(errors).toContain('merge entry is also listed in review: snapshots/web/document-preview/document.expected.md')
  })

  it('rejects duplicate entries', () => {
    const duplicated = manifestWith({ review: [...manifest.review, manifest.review[0] as string] })
    expect(validateBrandManifest(duplicated, gitattributes)).toContain(
      `duplicate review entry: ${manifest.review[0]}`,
    )
  })

  it('rejects keepUpstreamName entries that are also branded or reviewed', () => {
    const conflict = manifestWith({
      keepUpstreamName: [manifest.review[0] as string],
    })
    expect(validateBrandManifest(conflict, gitattributes)).toContain(
      `keepUpstreamName entry is also branded or reviewed: ${manifest.review[0]}`,
    )
    const duplicated = manifestWith({
      keepUpstreamName: ['docs/example.md', 'docs/example.md'],
    })
    expect(validateBrandManifest(duplicated, gitattributes)).toContain('duplicate keepUpstreamName entry: docs/example.md')
  })

  it('rejects mixed entries outside rebrand or inside a protected tree', () => {
    const mixed = manifestWith({
      mixed: ['apps/desktop-publisher/src/desktop-rollout.ts', 'snapshots/web/document-preview/document.expected.md'],
    })
    const errors = validateBrandManifest(mixed, gitattributes)
    expect(errors).toContain('mixed entry is inside a protected merge=ours tree: snapshots/web/document-preview/document.expected.md')
    const outside = manifestWith({
      mixed: ['apps/example.ts'],
    })
    expect(validateBrandManifest(outside, gitattributes)).toContain('mixed entry is not listed in rebrand: apps/example.ts')
  })

  it('rejects an entry listed as both merge and mixed', () => {
    const both = manifestWith({ mixed: [manifest.merge[0] as string] })
    expect(validateBrandManifest(both, gitattributes)).toContain(
      `merge entry is also listed in mixed: ${manifest.merge[0]}`,
    )
  })

  it('rejects rebrand and review entries inside a protected merge=ours tree', () => {
    const protectedPath = 'snapshots/web/document-preview/document.expected.md'
    const rebrand = manifestWith({ rebrand: [...manifest.rebrand, protectedPath] })
    expect(validateBrandManifest(rebrand, gitattributes)).toContain(
      `rebrand entry is inside a protected merge=ours tree: ${protectedPath}`,
    )
    const review = manifestWith({ review: [...manifest.review, protectedPath] })
    expect(validateBrandManifest(review, gitattributes)).toContain(
      `review entry is inside a protected merge=ours tree: ${protectedPath}`,
    )
  })
})

describe('brand rules', () => {
  it('applies file-specific rules before the shared name rule and stays idempotent', () => {
    const path = 'apps/web/index.html'
    const branded = brandText(manifest, path, '<title>DSH Local Build</title>')
    expect(branded).toBe('<title>DeepSeek Harness Plus</title>')
    expect(brandText(manifest, path, branded)).toBe(branded)
  })

  it('leaves an already branded name unchanged', () => {
    const path = 'packages/client/locale/src/locales/en.ts'
    expect(brandText(manifest, path, 'DeepSeek Harness Plus')).toBe('DeepSeek Harness Plus')
  })

  it('runs only the file rules for skipCommon paths so the upstream product name stays', () => {
    const path = 'docs/user/guide/index.zh.md'
    const branded = brandText(manifest, path, 'DeepSeek Harness [run](../../../README.zh.md#run)')
    expect(branded).toBe('DeepSeek Harness [run](../../../README.md#run)')
  })

  it('renames standalone dsh command tokens and German compounds while leaving lowercase identifiers intact', () => {
    const path = 'apps/desktop/src/locale.ts'
    const branded = brandText(
      manifest,
      path,
      'Manage dsh Command and `dsh` on dsh-app://open; @deepseek-ai/dsh-error and dsh-runtimes stay; dsh-Befehl',
    )
    expect(branded).toContain('Manage dsh-plus Command')
    expect(branded).toContain('`dsh-plus`')
    expect(branded).toContain('dsh-app://open')
    expect(branded).toContain('@deepseek-ai/dsh-error')
    expect(branded).toContain('dsh-runtimes')
    expect(branded).toContain('dsh-plus-Befehl')
  })
})

describe('upstream surface helpers', () => {
  it('collapses private roots and generated zones and keeps other files sorted', () => {
    expect(surfaceEntriesFor([
      'packages/client/ui-skills-library/src/index.js',
      'packages/client/ui-skills-library/README.md',
      'snapshots/session/a.jsonl',
      'docs/a.md',
      'docs/a.md',
    ])).toEqual([
      'docs/a.md',
      'packages/client/ui-skills-library/',
      'snapshots/',
    ])
  })

  it('reports unrecorded changes and stale entries with directory prefixes', () => {
    const drift = surfaceDrift(
      ['packages/client/ui-skills-library/src/index.js', 'docs/new.md'],
      ['packages/client/ui-skills-library/', 'docs/old.md'],
    )
    expect(drift.unrecorded).toEqual(['docs/new.md'])
    expect(drift.stale).toEqual(['docs/old.md'])
  })

  it('excludes brand-managed and protected paths from the hand-patch surface', () => {
    expect(isManagedSurfacePath('packages/client/locale/src/locales/en.ts', manifest)).toBe(true)
    expect(isManagedSurfacePath('snapshots/session/a.jsonl', manifest)).toBe(true)
    expect(isManagedSurfacePath('apps/desktop/src/main.ts', manifest)).toBe(false)
  })

  it('collapses private-prefixed files and matches their recorded prefix', () => {
    expect(surfaceEntriesFor([
      'apps/desktop/src/private-auth.ts',
      'apps/desktop/src/private-auth-window.ts',
      'apps/desktop/tests/private-auth.spec.ts',
      'apps/desktop/src/main.ts',
    ])).toEqual([
      'apps/desktop/src/main.ts',
      'apps/desktop/src/private-',
      'apps/desktop/tests/private-',
    ])
    const drift = surfaceDrift(
      ['apps/desktop/src/private-auth.ts'],
      ['apps/desktop/src/private-'],
    )
    expect(drift).toEqual({ unrecorded: [], stale: [] })
  })

  it('collapses private workflow files under the recorded prefix', () => {
    expect(surfaceEntriesFor([
      '.github/workflows/enterprise-auth.yml',
      '.github/workflows/enterprise-merge-gates.yml',
      '.github/workflows/ci.yml',
    ])).toEqual([
      '.github/workflows/ci.yml',
      '.github/workflows/enterprise-',
    ])
    expect(surfaceDrift(
      ['.github/workflows/enterprise-auth.yml'],
      ['.github/workflows/enterprise-'],
    )).toEqual({ unrecorded: [], stale: [] })
  })

  it('reports fork-added package directories missing from PRIVATE_ROOTS', () => {
    const privateRoots = ['packages/client/ui-skills-library/']
    expect(unregisteredPrivateRoots(
      ['packages/client/ui-skills-library', 'packages/client/existing', 'packages/client/new-private'],
      new Set(['packages/client/existing']),
      privateRoots,
    )).toEqual(['packages/client/new-private/'])
  })

  it('reports fork-added top-level directories missing from PRIVATE_TREES', () => {
    expect(unregisteredPrivateTrees(
      ['examples/experts-demo/README.md', 'enterprise/tools/cli.ts', 'packages/client/existing/src/index.ts', 'README.en.md'],
      new Set(['packages', 'apps']),
      ['enterprise/'],
    )).toEqual(['examples/'])
  })

  it('reports newly added file entries without a recorded reason', () => {
    expect(newSurfaceEntriesWithoutReasons(
      ['docs/existing.md', 'packages/client/private-root/'],
      ['docs/existing.md', 'docs/new.md', 'packages/client/private-root/', 'apps/desktop/src/private-', 'docs/reasoned.md'],
      { 'docs/reasoned.md': 'why the fork changes it' },
    )).toEqual(['docs/new.md'])
  })
})

describe('guarded patches', () => {
  it('maps fork-run source paths to package keys and checks guard coverage', () => {
    expect(productionPackageKey('packages/client/ui-settings-models/src/client/store.ts')).toBe(
      'packages/client/ui-settings-models/src/',
    )
    expect(productionPackageKey('apps/web/scripts/render-app-icons.ts')).toBe('apps/web/scripts/')
    expect(productionPackageKey('apps/web/vite.config.ts')).toBe('apps/web/vite.config.ts')
    expect(productionPackageKey('packages/computer-use/cua-windows/native/windows/Directory.Build.props')).toBe(
      'packages/computer-use/cua-windows/native/',
    )
    expect(productionPackageKey('packages/preset/agent-preset/skills/dsh-doc/references/packages.md')).toBe(
      'packages/preset/agent-preset/skills/',
    )
    expect(productionPackageKey('package.json')).toBe('package.json')
    expect(productionPackageKey('website/.vitepress/config.ts')).toBe('website/.vitepress/config.ts')
    expect(packageIsGuarded('package.json')).toBe(true)
    expect(packageIsGuarded('website/.vitepress/config.ts')).toBe(true)
    expect(productionPackageKey('docs/guide.md')).toBeUndefined()
    expect(packageIsGuarded('apps/web/scripts/')).toBe(true)
    expect(packageIsGuarded('apps/web/vite.config.ts')).toBe(true)
    expect(packageIsGuarded('packages/computer-use/cua-windows/native/')).toBe(true)
    expect(packageIsGuarded('packages/preset/agent-preset/skills/')).toBe(true)
    expect(packageIsGuarded('packages/preset/agent-preset-registry/')).toBe(true)
    expect(packageIsGuarded('packages/client/ui-settings-models/')).toBe(true)
    expect(packageIsGuarded('packages/client/unknown/')).toBe(false)
  })

  it('lists only existing contract specs', () => {
    expect(GUARDED_PATCHES.length).toBeGreaterThan(0)
    for (const patch of GUARDED_PATCHES) {
      expect(patch.specs.length, patch.package).toBeGreaterThan(0)
    }
    expect(guardedSpecs()).toEqual([...new Set(GUARDED_PATCHES.flatMap(patch => [...patch.specs]))].sort())
  })

  it('lists existing recorded-session scenarios for guarded snapshots', () => {
    const scenarios = guardedSnapshots()
    expect(scenarios.length).toBeGreaterThan(0)
    for (const snapshot of scenarios) {
      expect(snapshot.guards.length, snapshot.scenario).toBeGreaterThan(0)
      expect(snapshot.package.length, snapshot.scenario).toBeGreaterThan(0)
      expect(existsSync(join(root, 'snapshots/session', snapshot.scenario)), snapshot.scenario).toBe(true)
    }
    const names = scenarios.map(snapshot => snapshot.scenario)
    expect(new Set(names).size).toBe(names.length)
    expect(names).toContain('cordis-inspect-jsdoc')
  })

  it('verifies a manifest whose only upstream change is its version', () => {
    const base = JSON.stringify({ name: '@deepseek-ai/dsh-root', version: '0.3.0-rc.4', scripts: { build: 'tsc' } }, null, 2)
    const upstream = JSON.stringify({ name: '@deepseek-ai/dsh-root', version: '0.3.0-rc.5', scripts: { build: 'tsc' } }, null, 2)
    const merged = JSON.stringify({
      name: '@deepseek-ai/dsh-root',
      version: '0.3.0-rc.5',
      scripts: { build: 'tsc', enterprise: 'tsx enterprise/tools/cli.ts' },
    }, null, 2)
    expect(versionOnlyManifestResolution(base, upstream, merged)).toBe(true)
    expect(versionOnlyManifestResolution(undefined, upstream, merged)).toBe(false)
    expect(versionOnlyManifestResolution(base, upstream, base)).toBe(false)
    expect(versionOnlyManifestResolution(base, base, merged)).toBe(false)
    expect(versionOnlyManifestResolution('{', upstream, merged)).toBe(false)
    expect(versionOnlyManifestResolution(base, upstream, '[]')).toBe(false)
  })

  it('keeps manual review when upstream changed more than the manifest version', () => {
    const base = JSON.stringify({ name: '@deepseek-ai/dsh-root', version: '0.3.0-rc.4', scripts: { build: 'tsc' } })
    const upstream = JSON.stringify({ name: '@deepseek-ai/dsh-root', version: '0.3.0-rc.5', scripts: { build: 'tsc --pretty' } })
    const merged = JSON.stringify({ name: '@deepseek-ai/dsh-root', version: '0.3.0-rc.5', scripts: { build: 'tsc' } })
    expect(versionOnlyManifestResolution(base, upstream, merged)).toBe(false)
  })

  it('reports production packages without a guard or exemption', () => {
    expect(unguardedProductionPackages([
      'packages/client/ui-workspace/src/client/navigation.ts',
      'packages/client/ui-agent-preset/src/client/PresetPicker.tsx',
      'packages/client/unknown/src/index.ts',
      'docs/guide.md',
    ])).toEqual(['packages/client/unknown/src/'])
  })
})

describe('branch start validation', () => {
  const base = {
    currentBranch: 'enterprise-v0.3.rc4',
    targetBranch: 'enterprise-v0.3.rc5',
    targetBranchExists: false,
    targetBranchRemoteExists: false,
    upstreamRef: 'dsh-v0.3.0-rc.5',
    upstreamAlreadyMerged: false,
    surfaceRecorded: true,
    recordedUpstreamCommit: 'abc123',
    headContainsRecordedUpstream: true,
    newerEnterpriseBranches: [],
  }

  it('accepts a new branch from the newest enterprise branch', () => {
    expect(branchStartErrors(base)).toEqual([])
  })

  it('rejects an upstream master ref', () => {
    expect(branchStartErrors({ ...base, upstreamRef: 'master' })).toContain(
      'merge an upstream release tag, not master: master carries release-sync merges and unrelated history',
    )
    expect(branchStartErrors({ ...base, upstreamRef: 'upstream/master' })).toHaveLength(1)
  })

  it('rejects a stale enterprise branch or one missing the recorded upstream base', () => {
    const errors = branchStartErrors({
      ...base,
      currentBranch: 'enterprise',
      newerEnterpriseBranches: ['enterprise-v0.3.rc4'],
      headContainsRecordedUpstream: false,
    })
    expect(errors).toContain(
      'branch enterprise is behind newer enterprise branch(es): enterprise-v0.3.rc4; start from the newest one',
    )
    expect(errors).toContain(
      'branch enterprise does not contain the recorded upstream base abc123; start from the newest enterprise branch',
    )
  })

  it('rejects a non-enterprise start branch and an existing target branch', () => {
    const errors = branchStartErrors({
      ...base,
      currentBranch: 'master',
      targetBranchExists: true,
      targetBranchRemoteExists: true,
    })
    expect(errors).toContain('start from an enterprise branch, not master')
    expect(errors).toContain('branch enterprise-v0.3.rc5 already exists')
    expect(errors).toContain('branch enterprise-v0.3.rc5 already exists on origin')
  })

  it('rejects an upstream ref that is neither a release tag nor a release branch', () => {
    expect(branchStartErrors({ ...base, upstreamRef: 'feature/experimental' })).toContain(
      'merge an upstream release tag or release branch, not feature/experimental',
    )
    expect(branchStartErrors({ ...base, upstreamRef: 'release/dsh-0.3.0' })).toEqual([])
  })

  it('rejects re-merging an upstream ref already merged into the target branch', () => {
    expect(branchStartErrors({
      ...base,
      currentBranch: 'enterprise-v0.3.rc5',
      targetBranch: 'enterprise-v0.3.rc5',
      upstreamAlreadyMerged: true,
    })).toEqual(['dsh-v0.3.0-rc.5 is already merged into enterprise-v0.3.rc5'])
  })

  it('still checks the recorded upstream base and branch name when the target branch already exists locally', () => {
    const errors = branchStartErrors({
      ...base,
      currentBranch: 'enterprise-v0.3.rc5',
      targetBranch: 'enterprise-v0.3.rc5',
      headContainsRecordedUpstream: false,
    })
    expect(errors).toContain(
      'branch enterprise-v0.3.rc5 does not contain the recorded upstream base abc123; start from the newest enterprise branch',
    )
    const custom = branchStartErrors({
      ...base,
      currentBranch: 'feature/private',
      targetBranch: 'feature/private',
    })
    expect(custom).toContain('start from an enterprise branch, not feature/private')
  })

  it('rejects a surface record without a recorded upstream baseline', () => {
    expect(branchStartErrors({
      ...base,
      surfaceRecorded: true,
      recordedUpstreamCommit: undefined,
    })).toContain(
      'the fork surface record has no upstream baseline; backfill upstream.ref '
      + 'in enterprise/tools/upstream-surface.json before merging',
    )
  })
})

describe('merge review records', () => {
  const record: MergeReviewRecord = {
    merge: 'a'.repeat(40),
    upstream: 'dsh-v0.3.0-rc.4',
    upstreamCommit: 'b'.repeat(40),
    protectedPaths: ['snapshots/a.jsonl', 'pnpm-lock.yaml'],
    protectedDigests: {
      'pnpm-lock.yaml': 'c'.repeat(64),
      'snapshots/a.jsonl': 'd'.repeat(64),
    },
  }

  it('round-trips through serialized JSON', () => {
    const text = serializeMergeReview(record)
    expect(text.endsWith('\n')).toBe(true)
    expect(parseMergeReview(text)).toEqual(record)
  })

  it('round-trips protected dispositions and rejects malformed ones', () => {
    const withDispositions: MergeReviewRecord = {
      ...record,
      protectedDispositions: {
        'snapshots/a.jsonl': { status: 'regenerated' },
        'pnpm-lock.yaml': { status: 'kept', reason: 'kept by merge=ours' },
      },
    }
    expect(parseMergeReview(serializeMergeReview(withDispositions))).toEqual(withDispositions)
    expect(parseMergeReview(JSON.stringify({
      ...record,
      protectedDispositions: { 'snapshots/a.jsonl': { status: 'bogus' } },
    }))).toBeUndefined()
    expect(parseMergeReview(JSON.stringify({
      ...record,
      protectedDispositions: { 'snapshots/a.jsonl': { status: 'kept', reason: 1 } },
    }))).toBeUndefined()
  })

  it('rejects malformed or incomplete records', () => {
    expect(parseMergeReview('{')).toBeUndefined()
    expect(parseMergeReview('[]')).toBeUndefined()
    expect(parseMergeReview('{"merge":"a"}')).toBeUndefined()
    expect(parseMergeReview(JSON.stringify({
      ...record,
      protectedPaths: [1],
    }))).toBeUndefined()
    expect(parseMergeReview(JSON.stringify({
      ...record,
      protectedDigests: undefined,
    }))).toBeUndefined()
    expect(parseMergeReview(JSON.stringify({
      ...record,
      protectedDigests: { 'pnpm-lock.yaml': 1 },
    }))).toBeUndefined()
  })

  it('matches a record against the merge commit, upstream commit, sorted paths, and digests', () => {
    expect(mergeReviewMatches(record, {
      merge: record.merge,
      upstreamCommit: record.upstreamCommit,
      protectedPaths: ['pnpm-lock.yaml', 'snapshots/a.jsonl'],
      protectedDigests: record.protectedDigests,
    })).toBe(true)
    expect(mergeReviewMatches(record, {
      merge: record.merge,
      upstreamCommit: record.upstreamCommit,
      protectedPaths: ['pnpm-lock.yaml'],
      protectedDigests: { 'pnpm-lock.yaml': 'c'.repeat(64) },
    })).toBe(true)
    expect(mergeReviewMatches(record, {
      merge: record.merge,
      upstreamCommit: record.upstreamCommit,
      protectedPaths: ['snapshots/missing.jsonl'],
      protectedDigests: { 'snapshots/missing.jsonl': 'f'.repeat(64) },
    })).toBe(false)
    expect(mergeReviewMatches(record, {
      merge: record.merge,
      upstreamCommit: record.upstreamCommit,
      protectedPaths: record.protectedPaths,
      protectedDigests: {
        ...record.protectedDigests,
        'pnpm-lock.yaml': 'e'.repeat(64),
      },
    })).toBe(false)
    expect(mergeReviewMatches(record, {
      merge: 'c'.repeat(40),
      upstreamCommit: record.upstreamCommit,
      protectedPaths: record.protectedPaths,
      protectedDigests: record.protectedDigests,
    })).toBe(false)
    expect(mergeReviewMatches(undefined, {
      merge: record.merge,
      upstreamCommit: record.upstreamCommit,
      protectedPaths: record.protectedPaths,
      protectedDigests: record.protectedDigests,
    })).toBe(false)
  })
})

describe('tsconfig non-generated region drift', () => {
  const tsconfig = (compilerOptions: string, handAlias: string): string => `
{
  "compilerOptions": {
    ${compilerOptions}
  },
  "paths": {
    ${handAlias}
      // BEGIN generated package aliases — pnpm run gen-tsconfig-paths
      "@deepseek-ai/dsh-a": ["./packages/a/src"],
      // END generated package aliases
  }
}
`

  it('collapses the generated alias region and keeps the surrounding text', () => {
    const stripped = stripGeneratedAliasesRegion(tsconfig('"strict": true,', '"@fork/alias": ["./fork"]'))
    expect(stripped).not.toContain('@deepseek-ai/dsh-a')
    expect(stripped).toContain('"strict": true,')
    expect(stripped).toContain('"@fork/alias"')
  })

  it('reports upstream edits outside the generated aliases that the fork copy lacks', () => {
    const base = tsconfig('"strict": true,', '"@fork/alias": ["./fork"]')
    const upstream = tsconfig('"strict": true, "noEmit": true,', '"@fork/alias": ["./fork"]')
    const oldFork = tsconfig('"strict": true,', '"@fork/alias": ["./fork"]')
    const merged = oldFork
    const result = tsconfigUpstreamDriftErrors({ mergeBase: base, upstream, preMerge: oldFork, merged })
    expect(result.upstreamChanged).toBe(true)
    expect(result.errors).toContain(
      'tsconfig.base.json changed outside the generated package aliases upstream; merge those edits into the fork copy',
    )
  })

  it('accepts a fork copy that carries upstream edits and keeps fork-only aliases', () => {
    const base = tsconfig('"strict": true,', '"@fork/alias": ["./fork"]')
    const upstream = tsconfig('"strict": true, "noEmit": true,', '"@fork/alias": ["./fork"]')
    const oldFork = tsconfig('"strict": true,', '"@fork/alias": ["./fork"]')
    const merged = tsconfig('"strict": true, "noEmit": true,', '"@fork/alias": ["./fork"]')
    expect(tsconfigUpstreamDriftErrors({ mergeBase: base, upstream, preMerge: oldFork, merged }))
      .toEqual({ upstreamChanged: true, errors: [] })
  })

  it('accepts an unchanged upstream config even with a fork-only alias', () => {
    const base = tsconfig('"strict": true,', '"@fork/alias": ["./fork"]')
    const oldFork = base
    expect(tsconfigUpstreamDriftErrors({ mergeBase: base, upstream: base, preMerge: oldFork, merged: oldFork }))
      .toEqual({ upstreamChanged: false, errors: [] })
  })

  it('ignores a fork-only alias added after the merge when upstream did not change the region', () => {
    const base = tsconfig('"strict": true,', '"@fork/alias": ["./fork"],')
    const oldFork = base
    const merged = tsconfig('"strict": true,', '"@fork/alias": ["./fork"],\n    "@fork/added-later": ["./later"],')
    expect(tsconfigUpstreamDriftErrors({ mergeBase: base, upstream: base, preMerge: oldFork, merged }))
      .toEqual({ upstreamChanged: false, errors: [] })
  })
})
