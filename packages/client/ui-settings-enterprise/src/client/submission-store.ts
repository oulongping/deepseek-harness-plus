/**
 * Browser state of the plugin packages the signed-in account submitted to the
 * enterprise market, so installed cards and detail pages can mark them and
 * avoid duplicate submissions.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/client/submission-store
 */
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { PluginSubmissionRecord } from '../types.ts'

/** Visible state of the account's plugin submissions. */
export interface EnterpriseSubmissionState {
  /** `idle` before the first read, `loading` without rows, `ready` with rows, `error` when the latest read failed. */
  readonly status: 'idle' | 'loading' | 'ready' | 'error'
  /** Submissions newest first; a failed refresh keeps the previous rows. */
  readonly rows: readonly PluginSubmissionRecord[]
}

/**
 * Reads the signed-in account's plugin submissions from the Host.
 * @returns every submission the deployment recorded for the account.
 */
export type EnterpriseSubmissionLoader = () => Promise<readonly PluginSubmissionRecord[]>

/** Owns the account's submission rows. */
export class EnterpriseSubmissionController {
  /** Observable submission state for cards, detail badges, and the submit action. */
  readonly state: SnapshotStore<EnterpriseSubmissionState> = createSnapshotStore<EnterpriseSubmissionState>({
    status: 'idle',
    rows: [],
  })
  private read = 0
  private disposed = false

  /** @param loadSubmissions - reads the account's submissions from the Host. */
  constructor(private readonly loadSubmissions: EnterpriseSubmissionLoader) {}

  /** Read submissions when a submission-aware surface opens for the first time. */
  ensure(): void {
    if (this.state.getSnapshot().status === 'idle') void this.refresh()
  }

  /**
   * Read submissions again.
   * @returns fulfillment after the attempt settles; the outcome is visible in {@link state}.
   */
  async refresh(): Promise<void> {
    if (this.isDisposed()) return
    const current = this.state.getSnapshot()
    const read = ++this.read
    this.state.set({ status: current.status === 'ready' ? 'ready' : 'loading', rows: current.rows })
    try {
      const rows = await this.loadSubmissions()
      if (this.isDisposed() || read !== this.read) return
      this.state.set({ status: 'ready', rows })
    } catch {
      if (this.isDisposed() || read !== this.read) return
      this.state.set({ status: 'error', rows: this.state.getSnapshot().rows })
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

/**
 * Find the newest submission for one package name.
 * @param rows - submissions newest first.
 * @param name - npm package name.
 * @returns the newest submission, when any.
 */
export function latestSubmission(
  rows: readonly PluginSubmissionRecord[],
  name: string,
): PluginSubmissionRecord | undefined {
  return rows.find(row => row.name === name)
}

/**
 * Find the submission for one exact package version.
 * @param rows - submissions newest first.
 * @param name - npm package name.
 * @param version - installed package version.
 * @returns the matching submission, when any.
 */
export function submissionForVersion(
  rows: readonly PluginSubmissionRecord[],
  name: string,
  version: string,
): PluginSubmissionRecord | undefined {
  return rows.find(row => row.name === name && row.version === version)
}
