import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PROFILE_TEMPLATES } from '@deepseek-ai/dsh-official-bundles'
import { prepareProfile } from '../../../apps/cli/src/profile-boot.ts'

const homes: string[] = []
afterEach(() => {
  vi.unstubAllEnvs()
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true })
})

function profileManifest(home: string): { dsh?: { profile?: { bundles?: string[] } } } {
  return JSON.parse(readFileSync(join(home, 'profiles', 'web', 'package.json'), 'utf8')) as {
    dsh?: { profile?: { bundles?: string[] } }
  }
}

function withHome(): string {
  const home = mkdtempSync(join(tmpdir(), 'dsh-plus-web-profile-'))
  homes.push(home)
  vi.stubEnv('DSH_HOME', home)
  return home
}

describe('Plus Web profile defaults', () => {
  it('selects the shipped Web layers and built-in plugin bundles in a new profile', () => {
    const home = withHome()
    const profile = prepareProfile('web', false)
    const bundles = [
      ...PROFILE_TEMPLATES.web.bundles,
      '@deepseek-ai/dsh-client-ui-skills-library',
      '@local/startup-animation',
    ]
    expect(profile.skippedBundles).toEqual([])
    expect(profile.layers.map(layer => layer.packageName)).toEqual(bundles)
    expect(profileManifest(home).dsh?.profile?.bundles).toEqual(bundles)
  })

  it('leaves an existing Web profile bundle list unchanged', () => {
    const home = withHome()
    mkdirSync(join(home, 'profiles', 'web'), { recursive: true })
    const bundles = [
      '@deepseek-ai/dsh-base',
      '@deepseek-ai/dsh-web-app',
      '@deepseek-ai/dsh-client-ui-skills-library',
    ]
    writeFileSync(join(home, 'profiles', 'web', 'package.json'), JSON.stringify({
      name: 'dsh-profile-web',
      private: true,
      dependencies: {},
      dsh: { profile: { bundles } },
    }))
    prepareProfile('web', false)
    expect(profileManifest(home).dsh?.profile?.bundles).toEqual(bundles)
  })
})
