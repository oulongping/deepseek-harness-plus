/**
 * Submission state and read command injected into submission-aware Plugins surfaces.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/client/submission-injected
 */
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { EnterpriseSubmissionState } from './submission-store.ts'

/** Account submission state and first-read trigger shared by badges and the submit action. */
export interface EnterpriseSubmissionInjected {
  readonly hooks: {
    /** Latest account submissions read from the Host. */
    readonly submissions: HostObservable<EnterpriseSubmissionState>
  }
  /** Read the account's submissions when a submission-aware surface opens for the first time. */
  readonly ensureSubmissions: () => void
}
