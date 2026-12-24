/** Distributed plugin state reading and required-bundle enforcement. */
import { createHash, generateKeyPairSync, sign, type KeyObject } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import type { EnterprisePlugin } from '../src/types.ts'
import { EnterprisePluginSync, type EnterprisePluginBundle, type EnterprisePluginManager } from '../src/plugin-sync.ts'

const REQUIRED: EnterprisePlugin = {
  name: '@acme/guard', title: 'Guard', description: '', author: '', version: '0.9.1', spec: '@acme/guard@0.9.1',
  distribution: 'REQUIRED', installs: 0, downloads: 0, calls: 0,
}
const OPTIONAL: EnterprisePlugin = {
  name: '@acme/kb', title: 'KB', description: '', author: '', version: '1.0.0', spec: '@acme/kb@1.0.0',
  distribution: 'OPTIONAL', installs: 0, downloads: 0, calls: 0,
}

/** @param key - generated Ed25519 public key. @returns Base64 SPKI encoding pinned by the deployment. */
function publicKeyBase64(key: KeyObject): string {
  return key.export({ format: 'der', type: 'spki' }).toString('base64')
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

  it('refuses to install a required bundle when no public key is published', async () => {
    const warnings: string[] = []
    let installs = 0
    const sync = new EnterprisePluginSync({
      distributed: () => [REQUIRED],
      manager: {
        listBundles: async () => [{ name: '@acme/guard', installed: false, enabled: false, version: '' }],
        setBundleEnabled: async () => ({ changed: true }),
        installBundle: async () => {
          installs += 1
        },
      },
      publicKey: () => '',
      logger: { warn: (message) => { warnings.push(message) } },
    })
    await sync.ensureRequired()
    expect(installs).toBe(0)
    expect(warnings.some(message => message.includes('no distribution public key'))).toBe(true)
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

  it('downloads, verifies, and installs a signed required plugin artifact', async () => {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519')
    const content = new TextEncoder().encode('signed plugin package')
    const sha256 = createHash('sha256').update(content).digest('hex')
    const signature = sign(null, content, privateKey).toString('base64')
    const plugin: EnterprisePlugin = {
      ...REQUIRED,
      spec: 'https://auth.example.com/api/enterprise/plugin-artifacts/1/package.tgz',
      sha256,
      signature,
    }
    const installed: string[] = []
    let installedBytes = ''
    const target = {
      ...manager([]),
      installBundle: async (spec: string) => {
        installed.push(spec)
        installedBytes = await readFile(spec, 'utf8')
        return { installed: true }
      },
    }
    const sync = new EnterprisePluginSync({
      distributed: () => [plugin],
      manager: target,
      logger: { warn: () => {} },
      publicKey: () => publicKeyBase64(publicKey),
      fetch: async () => new Response(content, { status: 200 }),
    })
    await sync.ensureRequired()
    expect(installed).toHaveLength(1)
    expect(installedBytes).toBe('signed plugin package')
    expect(target.enabled).toEqual(['@acme/guard'])
  })

  it('refuses to install a required artifact with a bad signature', async () => {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519')
    const content = new TextEncoder().encode('tampered package')
    const original = new TextEncoder().encode('original package')
    const plugin: EnterprisePlugin = {
      ...REQUIRED,
      spec: 'https://auth.example.com/api/enterprise/plugin-artifacts/1/package.tgz',
      sha256: createHash('sha256').update(original).digest('hex'),
      signature: sign(null, original, privateKey).toString('base64'),
    }
    const warnings: string[] = []
    const target = {
      ...manager([]),
      installBundle: async () => {
        throw new Error('must not install')
      },
    }
    const sync = new EnterprisePluginSync({
      distributed: () => [plugin],
      manager: target,
      logger: { warn: (message) => { warnings.push(message) } },
      publicKey: () => publicKeyBase64(publicKey),
      fetch: async () => new Response(content, { status: 200 }),
    })
    await sync.ensureRequired()
    expect(warnings).toHaveLength(1)
    expect(target.enabled).toEqual([])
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
