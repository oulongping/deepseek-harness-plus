/**
 * Presentation helpers shared by submission status badges and the submit action.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/client/submission-presentation
 */
import type { TagTone } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { Translate } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { EnterpriseLocaleKey } from './locales.ts'

/**
 * Localized label for one submission review state.
 * @param status - deployment review state.
 * @param t - localized copy.
 * @returns the status label.
 */
export function submissionStatusLabel(status: string, t: Translate<EnterpriseLocaleKey>): string {
  switch (status.toUpperCase()) {
    case 'REVIEW': return t('submitBadgeReview')
    case 'APPROVED': return t('submitBadgeApproved')
    case 'REJECTED': return t('submitBadgeRejected')
    case 'DISABLED': return t('submitBadgeDisabled')
    default: return t('submitBadgeOther')
  }
}

/**
 * Tag tone for one submission review state.
 * @param status - deployment review state.
 * @returns the matching tag tone.
 */
export function submissionStatusTone(status: string): TagTone {
  switch (status.toUpperCase()) {
    case 'REVIEW': return 'info'
    case 'APPROVED': return 'success'
    case 'REJECTED': return 'danger'
    case 'DISABLED': return 'neutral'
    default: return 'outline'
  }
}

/**
 * Whether a submission state blocks submitting the same package version again.
 * @param status - deployment review state.
 * @returns true while the version is under review or already published.
 */
export function isSubmissionLocked(status: string): boolean {
  const normalized = status.toUpperCase()
  return normalized === 'REVIEW' || normalized === 'APPROVED'
}
