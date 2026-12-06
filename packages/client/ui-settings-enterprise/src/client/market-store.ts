/**
 * Browser state of the Plugins page's enterprise-market tab: the profile's
 * installed bundle facts the tab correlates with the deployment's catalog.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/client/market-store
 */
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'

/** The bundle facts the enterprise market reads from the Host. */
export interface MarketBundleInfo {
  /** npm package name. */
  readonly name: string
  /** Whether the profile declares the package. */
  readonly installed: boolean
  /** Whether the bundle is enabled. */
  readonly enabled: boolean
  /** Installed version, absent when unavailable. */
  readonly version?: string
  /** How the Host can update an installed profile dependency, when it can. */
  readonly update?: 'registry' | 'git'
}

/** Visible state of the enterprise-market tab. */
export interface EnterpriseMarketState {
  /** `idle` before the tab opens, `loading` without a previous list, `ready` with one, `error` when the latest read failed. */
  readonly status: 'idle' | 'loading' | 'ready' | 'error'
  /** Installed bundle facts by package name; a failed refresh keeps the previous record. */
  readonly bundles: Readonly<Record<string, MarketBundleInfo>>
}

/**
 * Reads the Host plugin manager's bundle list for the enterprise-market tab.
 * @returns every shipped, installed, and discoverable bundle.
 */
export type EnterpriseMarketLoader = () => Promise<readonly MarketBundleInfo[]>

/** Owns the enterprise-market tab's bundle facts. */
export class EnterpriseMarketController {
  /** Observable bundle state for the tab. */
  readonly state: SnapshotStore<EnterpriseMarketState> = createSnapshotStore<EnterpriseMarketState>({
    status: 'idle', bundles: {},
  })
  private read = 0
  private disposed = false

  /** @param loadBundles - reads the Host plugin manager's bundle list. */
  constructor(private readonly loadBundles: EnterpriseMarketLoader) {}

  /** Read the bundle list when the tab opens for the first time. */
  ensure(): void {
    if (this.state.getSnapshot().status === 'idle') void this.refresh()
  }

  /**
   * Read the bundle list again.
   * @returns fulfillment after the attempt settles; the outcome is visible in {@link state}.
   */
  async refresh(): Promise<void> {
    if (this.isDisposed()) return
    const current = this.state.getSnapshot()
    const read = ++this.read
    this.state.set({ status: current.status === 'ready' ? 'ready' : 'loading', bundles: current.bundles })
    try {
      const bundles = await this.loadBundles()
      if (this.isDisposed() || read !== this.read) return
      this.state.set({
        status: 'ready',
        bundles: Object.fromEntries(bundles.map(bundle => [bundle.name, bundle])),
      })
    } catch {
      if (this.isDisposed() || read !== this.read) return
      this.state.set({ status: 'error', bundles: this.state.getSnapshot().bundles })
    }
  }

  /** Stop publishing late reads. */
  dispose(): void {
    this.disposed = true
    this.read++
  }

  /** @returns whether this store has been disposed. */
  private isDisposed(): boolean {
    return this.disposed
  }
}
