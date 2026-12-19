/**
 * Owns the latest deployment policy and the private plugin-market index that
 * accompanies it. Reads are single-flight; a failed read keeps the last
 * successful snapshot.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/enterprise-policy
 */
import type { EnterpriseSessions } from '@deepseek-ai/dsh-enterprise-auth'
import { EnterprisePolicyError, type PolicyReader } from './policy.ts'
import type { EnterprisePolicySnapshot } from './types.ts'

/** The slice of the Host plugin market this package reads and edits. */
export interface EnterprisePolicyMarket {
  /** @returns configured index sources in display order. */
  listIndexes(): readonly { readonly url: string }[]
  /**
   * Replace the configured index sources.
   * @param urls - index URLs in display order.
   */
  setIndexes(urls: string[]): Promise<void>
}

/** Construction options of {@link EnterprisePolicySync}. */
export interface EnterprisePolicySyncOptions {
  /** Signed-in browser sessions of this deployment. */
  readonly sessions: EnterpriseSessions
  /** Deployment policy reader. */
  readonly reader: PolicyReader
  /** Plugin market to extend, absent when this profile mounts none. */
  readonly market: EnterprisePolicyMarket | undefined
  /** Whether a successful read adds the deployment's index to the plugin market. */
  readonly publishPluginIndex: boolean
  /** Host logger receiving one warning per failure class. */
  readonly logger: { warn(message: string, error?: unknown): void }
}

/** @param error - a rejection. @returns its message without rendering a non-Error as `unknown`. */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** @param left - first URL list. @param right - second URL list. @returns whether both lists match in order. */
function sameUrls(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((url, index) => url === right[index])
}

/** Latest policy snapshot and the plugin-market index synchronized with it. */
export class EnterprisePolicySync {
  private snapshot: EnterprisePolicySnapshot | undefined
  private refreshing: Promise<void> | undefined
  /** Enterprise index URL this instance added, so a changed URL replaces it instead of accumulating. */
  private publishedIndexUrl: string | undefined
  /** Last reported read failure class; repeating it must not flood the Host log. */
  private lastReadFailure: string | undefined
  /** Classified failure code of the latest read, when the reader supplied one. */
  private lastReadFailureCode: 'CLIENT_UNAUTHORIZED' | undefined
  /** Last reported publication failure class. */
  private lastPublishFailure: string | undefined
  private disposed = false

  /** @param options - sessions, reader, market, publication choice, and logger. */
  constructor(private readonly options: EnterprisePolicySyncOptions) {}

  /**
   * Latest successful snapshot.
   * @returns the policy, or undefined before the first successful read.
   */
  current(): EnterprisePolicySnapshot | undefined {
    return this.snapshot
  }

  /**
   * Seed the snapshot from an offline cache before the first successful read. An existing
   * snapshot is kept so a live read always wins.
   * @param snapshot - cached policy snapshot for the signed-in subject.
   */
  restore(snapshot: EnterprisePolicySnapshot): void {
    if (this.disposed || this.snapshot !== undefined) return
    this.snapshot = snapshot
  }

  /**
   * Latest failure class seen while reading the deployment policy.
   * @returns the failure message, or undefined while the last read succeeded.
   */
  failure(): string | undefined {
    return this.lastReadFailure
  }

  /**
   * Classified failure code of the latest read.
   * @returns `CLIENT_UNAUTHORIZED` when the deployment revoked this account's client authorization.
   */
  failureCode(): 'CLIENT_UNAUTHORIZED' | undefined {
    return this.lastReadFailureCode
  }

  /**
   * Read the deployment policy now. Concurrent calls share one request, and a
   * failure keeps the previous snapshot.
   * @returns fulfillment after the read and any index publication settle.
   */
  refresh(): Promise<void> {
    if (this.disposed) return Promise.resolve()
    if (this.refreshing !== undefined) return this.refreshing
    const pending = this.read().finally(() => { this.refreshing = undefined })
    this.refreshing = pending
    return pending
  }

  /** Stop publishing results of an in-flight read. */
  dispose(): void {
    this.disposed = true
  }

  private async read(): Promise<void> {
    const session = this.options.sessions.latest()
    if (session === undefined) {
      // Signing in later is the normal path; no Host operator action is required.
      this.lastReadFailure = 'signed-out'
      return
    }
    try {
      const snapshot = await this.options.reader.read(session)
      if (this.disposed) return
      this.snapshot = snapshot
      this.lastReadFailure = undefined
      this.lastReadFailureCode = undefined
      await this.publish(snapshot.pluginIndexUrl)
    } catch (error) {
      if (this.disposed) return
      const unauthorized = error instanceof EnterprisePolicyError && error.code === 'CLIENT_UNAUTHORIZED'
      if (unauthorized) {
        this.snapshot = undefined
        this.lastReadFailureCode = 'CLIENT_UNAUTHORIZED'
      }
      const failure = messageOf(error)
      if (failure === this.lastReadFailure) return
      this.lastReadFailure = failure
      this.options.logger.warn(`enterprise-policy: reading the deployment policy failed: ${failure}`, error)
    }
  }

  /** Keep exactly one deployment-owned index in front of the user's own sources. */
  private async publish(url: string | null): Promise<void> {
    const { market } = this.options
    if (!this.options.publishPluginIndex || market === undefined) return
    const configured = market.listIndexes().map(entry => entry.url)
    const desired = configured.filter(candidate => candidate !== this.publishedIndexUrl)
    if (url !== null && !desired.includes(url)) desired.push(url)
    if (sameUrls(configured, desired)) {
      this.publishedIndexUrl = url ?? undefined
      return
    }
    try {
      await market.setIndexes(desired)
      this.publishedIndexUrl = url ?? undefined
      this.lastPublishFailure = undefined
    } catch (error) {
      if (this.disposed) return
      const failure = messageOf(error)
      if (failure === this.lastPublishFailure) return
      this.lastPublishFailure = failure
      this.options.logger.warn(`enterprise-policy: publishing the enterprise plugin index failed: ${failure}`, error)
    }
  }
}
