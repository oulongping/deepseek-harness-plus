/**
 * Host-side enforcement of the deployment's plugin distribution levels. The
 * page reads each distributed plugin's installation state, and bundles the
 * policy marks required are enabled again after a profile disables them.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/plugin-sync
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { verifyDistributionArtifact } from './distribution.ts'
import type { EnterprisePlugin, EnterprisePluginState } from './types.ts'

/** The bundle facts this plugin reads from the Host plugin manager. */
export interface EnterprisePluginBundle {
  /** npm package name. */
  readonly name: string
  /** Whether the profile declares the package. */
  readonly installed: boolean
  /** Whether the bundle is enabled in this profile. */
  readonly enabled: boolean
  /** Installed version, absent when the package is absent. */
  readonly version?: string
}

/** The slice of the Host plugin manager this package reads and changes. */
export interface EnterprisePluginManager {
  /** @returns every shipped, installed, and discoverable bundle. */
  listBundles(): Promise<readonly EnterprisePluginBundle[]>
  /**
   * Enable or disable one bundle in the running profile.
   * @param name - bundle package name.
   * @param enabled - whether the bundle must be enabled.
   */
  setBundleEnabled(name: string, enabled: boolean): Promise<unknown>
  /**
   * Install a bundle from a local tarball path or package spec.
   * @param spec - local tarball path or package spec.
   * @returns the manager result after the bundle is installed.
   */
  installBundle?(spec: string): Promise<unknown>
}

/** Construction options of {@link EnterprisePluginSync}. */
export interface EnterprisePluginSyncOptions {
  /** @returns the plugins the latest policy distributes, empty before the first successful read. */
  readonly distributed: () => readonly EnterprisePlugin[]
  /** Host plugin manager, absent when this profile mounts none. */
  readonly manager: EnterprisePluginManager | undefined
  /** Host logger receiving one warning per failure class. */
  readonly logger: { warn(message: string, error?: unknown): void }
  /** Fetch implementation for downloading signed plugin artifacts; defaults to global fetch. */
  readonly fetch?: (input: URL, init?: RequestInit) => Promise<Response>
  /** @returns the pinned Base64 Ed25519 distribution public key, when the deployment publishes one. */
  readonly publicKey?: () => string | undefined
}

/** @param error - a rejection. @returns its message without rendering a non-Error as `unknown`. */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Reports distributed plugin installation state and keeps required bundles enabled. */
export class EnterprisePluginSync {
  private enforcing = false
  private lastFailure: string | undefined

  /** @param options - distributed plugin reader, manager, and logger. */
  constructor(private readonly options: EnterprisePluginSyncOptions) {}

  /**
   * Installation state of every distributed plugin in this profile.
   * @returns one state per plugin, in policy order; empty when the profile mounts no plugin manager.
   */
  async states(): Promise<EnterprisePluginState[]> {
    const { manager } = this.options
    if (manager === undefined) return []
    const bundles = await manager.listBundles()
    const byName = new Map(bundles.map(bundle => [bundle.name, bundle]))
    return this.options.distributed().map((plugin) => {
      const bundle = byName.get(plugin.name)
      return {
        name: plugin.name,
        installed: bundle?.installed === true,
        enabled: bundle?.enabled === true,
        version: bundle?.version ?? '',
      }
    })
  }

  /**
   * Download, verify, and install one required signed plugin artifact.
   * @param plugin - distributed plugin carrying its artifact digest and signature.
   * @param publicKey - pinned Base64 Ed25519 public key.
   * @param installBundle - manager installation function accepting a local tarball path.
   */
  private async installVerified(
    plugin: EnterprisePlugin,
    publicKey: string,
    installBundle: (spec: string) => Promise<unknown>,
  ): Promise<void> {
    if (plugin.sha256 === undefined || plugin.sha256 === '' || plugin.signature === undefined || plugin.signature === '') {
      throw new Error(`required plugin ${plugin.name} has no published artifact digest or signature`)
    }
    if (!URL.canParse(plugin.spec)) {
      throw new Error(`required plugin ${plugin.name} spec is not a downloadable URL`)
    }
    const url = new URL(plugin.spec)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error(`required plugin ${plugin.name} spec uses an unsupported protocol`)
    }
    const fetcher = this.options.fetch ?? ((input: URL, init?: RequestInit) => fetch(input, init))
    const response = await fetcher(url, { signal: AbortSignal.timeout(30_000) })
    if (!response.ok) {
      await response.body?.cancel()
      throw new Error(`required plugin ${plugin.name} download failed with HTTP ${String(response.status)}`)
    }
    const content = new Uint8Array(await response.arrayBuffer())
    verifyDistributionArtifact(content, plugin.sha256, plugin.signature, publicKey)
    const directory = await mkdtemp(join(tmpdir(), 'dsh-enterprise-plugin-'))
    try {
      const safeName = plugin.name.replace(/[^a-z0-9._-]/giu, '_')
      const file = join(directory, `${safeName}.tgz`)
      await writeFile(file, content)
      await installBundle(file)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  }

  /**
   * Enable every installed required bundle the profile disabled.
   * @returns fulfillment after the attempt settles; failures are logged once per class.
   */
  async ensureRequired(): Promise<void> {
    const { manager } = this.options
    if (manager === undefined || this.enforcing) return
    const required = this.options.distributed().filter(plugin => plugin.distribution === 'REQUIRED')
    if (required.length === 0) return
    this.enforcing = true
    try {
      const byName = new Map((await manager.listBundles()).map(bundle => [bundle.name, bundle]))
      for (const plugin of required) {
        const bundle = byName.get(plugin.name)
        if (bundle?.installed === true) {
          if (!bundle.enabled) await manager.setBundleEnabled(plugin.name, true)
          continue
        }
        if (manager.installBundle === undefined) continue
        const key = this.options.publicKey?.()?.trim() ?? ''
        if (key === '') {
          throw new Error(
            `required plugin ${plugin.name} cannot be verified: no distribution public key is published`,
          )
        }
        await this.installVerified(plugin, key, manager.installBundle.bind(manager))
        await manager.setBundleEnabled(plugin.name, true)
      }
      this.lastFailure = undefined
    } catch (error) {
      const failure = messageOf(error)
      if (failure === this.lastFailure) return
      this.lastFailure = failure
      this.options.logger.warn(`enterprise-policy: enforcing required plugins failed: ${failure}`, error)
    } finally {
      this.enforcing = false
    }
  }
}
