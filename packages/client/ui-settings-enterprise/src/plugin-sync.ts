/**
 * Host-side enforcement of the deployment's plugin distribution levels. The
 * page reads each distributed plugin's installation state, and bundles the
 * policy marks required are enabled again after a profile disables them.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/plugin-sync
 */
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
}

/** Construction options of {@link EnterprisePluginSync}. */
export interface EnterprisePluginSyncOptions {
  /** @returns the plugins the latest policy distributes, empty before the first successful read. */
  readonly distributed: () => readonly EnterprisePlugin[]
  /** Host plugin manager, absent when this profile mounts none. */
  readonly manager: EnterprisePluginManager | undefined
  /** Host logger receiving one warning per failure class. */
  readonly logger: { warn(message: string, error?: unknown): void }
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
        if (bundle?.installed !== true || bundle.enabled) continue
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
