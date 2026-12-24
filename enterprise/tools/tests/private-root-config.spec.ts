import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '../../..')
const read = (path: string): string => readFileSync(join(root, path), 'utf8')

describe('private root configuration', () => {
  it('keeps the enterprise CLI, git driver setup, and web docs build in root scripts', () => {
    const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> }
    expect(pkg.scripts.enterprise).toBe('tsx enterprise/tools/cli.ts')
    expect(pkg.scripts.postinstall).toContain('node enterprise/tools/setup-git.mjs')
    expect(pkg.scripts['build:web-docs']).toBe('tsx scripts/build-web-docs.ts')
    expect(pkg.scripts['build:web']).toContain('pnpm run build:web-docs')
  })

  it('keeps private project references in both TypeScript faces', () => {
    const client = read('tsconfig.client.json')
    expect(client).toContain('./packages/client/ui-settings-enterprise/tsconfig.client.json')
    expect(client).toContain('./packages/client/ui-skills-library/tsconfig.client.json')
    expect(client).toContain('./packages/client/ui-settings-docs/tsconfig.json')
    const host = read('tsconfig.host.json')
    expect(host).toContain('enterprise/tools/private-registry.ts')
    expect(host).toContain('./packages/account/enterprise-auth')
    expect(host).toContain('./packages/client/ui-settings-enterprise/tsconfig.host.json')
    expect(host).toContain('./packages/client/ui-skills-library/tsconfig.host.json')
  })

  it('includes enterprise merge tool tests in vitest', () => {
    expect(read('vitest.config.ts')).toContain("'enterprise/tools/tests/**/*.spec.ts'")
  })

  it('keeps the surface pre-commit check and post-merge report hooks', () => {
    const hooks = read('lefthook.yml')
    expect(hooks).toContain('enterprise/tools/verify-upstream-surface.ts --cached')
    expect(hooks).toContain('enterprise/tools/post-merge.ts --hook')
  })

  it('keeps repository reference and guarded snapshot checks in the post-merge report', () => {
    const postMerge = read('enterprise/tools/post-merge.ts')
    expect(postMerge).toContain("'scripts/verify-repository-references.ts'")
    expect(postMerge).toContain('guardedSnapshots')
    expect(postMerge).toContain('versionOnlyManifestResolution')
  })

  it('keeps the Chinese-only documentation projection switch', () => {
    expect(read('website/.vitepress/config.ts')).toContain("process.env.DOCS_LOCALE === 'zh'")
  })

  it('keeps merge drivers and private ignores configured', () => {
    const attributes = read('.gitattributes')
    expect(attributes).toContain('/README.md merge=ours')
    expect(attributes).toContain('/tsconfig.base.json merge=ours')
    expect(attributes).toContain('merge=brand')
    expect(attributes).toContain('docs/subsystems/tools.md merge=generated-region')
    const ignore = read('.gitignore')
    expect(ignore).toContain('/.trae/')
    expect(ignore).toContain('/apps/web/public/docs/')
    expect(read('.jscpd.json')).toContain('auth-service/**')
    expect(read('.oxlintrc.json')).toContain('auth-service/**')
    expect(read('.oxlintrc.staged.json')).toContain('auth-service/**')
  })
})
