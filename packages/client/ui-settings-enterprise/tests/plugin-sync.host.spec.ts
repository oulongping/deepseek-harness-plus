/** Distributed plugin state reading and required-bundle enforcement. */
import { describe, expect, it } from 'vitest'
import type { EnterprisePlugin } from '../src/types.ts'
import { EnterprisePluginSync, type EnterprisePluginBundle, type EnterprisePluginManager } from '../src/plugin-sync.ts'

const REQUIRED: EnterprisePlugin = {
  name: '@acme/guard', title: 'Guard', description: '', version: '0.9.1', spec: '@acme/guard@0.9.1', distribution: 'REQUIRED',
}
const OPTIONAL: EnterprisePlugin = {
  name: '@acme/kb', title: 'KB', description: '', version: '1.0.0', spec: '@acme/kb@1.0.0', distribution: 'OPTIONAL',
}

/** Manager stub with fixed bundles and recorded enablement calls. */
function manager(bundles: EnterprisePluginBundle[]): EnterprisePluginManager & {
  enabled: string[]
  listBundles: () => Promise<readonly EnterprisePluginBundle[]>
} {
  const enabled: string[] = []
  return {
    enabled,
    listBundles: async () => bundles,
    setBundleEnabled: async (name) => {
      enabled.push(name)
      return { changed: true }
    },
  }
}

describe('EnterprisePluginSync', () => {
  it('reports installation state in policy order without a plugin manager', async () => {
    const sync = new EnterprisePluginSync({ distributed: () => [REQUIRED], manager: undefined, logger: { warn: () => {} } })
    expect(await sync.states()).toEqual([])
    await sync.ensureRequired()
  })

  it('reports an installed bundle without a readable version as an empty version', async () => {
    const sync = new EnterprisePluginSync({
      distributed: () => [REQUIRED],
      manager: manager([{ name: '@acme/guard', installed: true, enabled: true }]),
      logger: { warn: () => {} },
    })
    expect(await sync.states()).toEqual([
      { name: '@acme/guard', installed: true, enabled: true, version: '' },
    ])
  })

  it('maps installed, enabled, and missing bundles', async () => {
    const sync = new EnterprisePluginSync({
      distributed: () => [REQUIRED, OPTIONAL],
      manager: manager([
        { name: '@acme/guard', installed: true, enabled: true, version: '0.9.1' },
      ]),
      logger: { warn: () => {} },
    })
    expect(await sync.states()).toEqual([
      { name: '@acme/guard', installed: true, enabled: true, version: '0.9.1' },
      { name: '@acme/kb', installed: false, enabled: false, version: '' },
    ])
  })

  it('enables every installed required bundle the profile disabled', async () => {
    const target = manager([
      { name: '@acme/guard', installed: true, enabled: false, version: '0.9.1' },
      { name: '@acme/kb', installed: true, enabled: true, version: '1.0.0' },
      { name: '@acme/other', installed: false, enabled: false },
    ])
    const sync = new EnterprisePluginSync({
      distributed: () => [REQUIRED, OPTIONAL], manager: target, logger: { warn: () => {} },
    })
    await sync.ensureRequired()
    expect(target.enabled).toEqual(['@acme/guard'])
  })

  it('does nothing without required plugins and shares one enforcement run', async () => {
    const target = manager([])
    const sync = new EnterprisePluginSync({ distributed: () => [OPTIONAL], manager: target, logger: { warn: () => {} } })
    await sync.ensureRequired()
    expect(target.enabled).toEqual([])

    const pending = Promise.withResolvers<readonly EnterprisePluginBundle[]>()
    let calls = 0
    const slow = new EnterprisePluginSync({
      distributed: () => [REQUIRED],
      manager: {
        listBundles: async () => { calls += 1; return pending.promise },
        setBundleEnabled: async () => ({ changed: true }),
      },
      logger: { warn: () => {} },
    })
    const first = slow.ensureRequired()
    await slow.ensureRequired()
    pending.resolve([])
    await first
    expect(calls).toBe(1)
  })

  it('reports one warning per failure class', async () => {
    const warnings: string[] = []
    let fail = true
    const sync = new EnterprisePluginSync({
      distributed: () => [REQUIRED],
      manager: {
        listBundles: async () => { if (fail) throw new Error('manager down'); return [] },
        setBundleEnabled: async () => ({ changed: true }),
      },
      logger: { warn: (message) => { warnings.push(message) } },
    })
    await sync.ensureRequired()
    await sync.ensureRequired()
    expect(warnings).toHaveLength(1)
    fail = false
    await sync.ensureRequired()
    expect(warnings).toHaveLength(1)
  })
})
