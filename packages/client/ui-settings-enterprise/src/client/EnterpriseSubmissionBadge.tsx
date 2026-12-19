/**
 * Tags an installed third-party bundle whose package or installed version the
 * signed-in account already submitted to the enterprise market.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/client/EnterpriseSubmissionBadge
 */
import { useEffect, type ReactNode } from 'react'
import { Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { EnterpriseSubmissionInjected } from './submission-injected.ts'
import { latestSubmission, submissionForVersion } from './submission-store.ts'
import { submissionStatusLabel, submissionStatusTone } from './submission-presentation.ts'

/** Composed props of the submission status badge. */
export type EnterpriseSubmissionBadgeProps =
  PropsRuntime<'plugins.card.badge'>
  & PropsLocale<'settings.enterprise'>
  & InjectFace<EnterpriseSubmissionInjected>

/**
 * Render the submission status tag for an installed third-party bundle.
 * @param props - bundle subject, localized copy, and injected submission state.
 * @returns the status tag, or null when the bundle has no recorded submission.
 */
export function EnterpriseSubmissionBadge(props: EnterpriseSubmissionBadgeProps): ReactNode {
  const { subject, t } = props
  const state = props.useSubmissions(snapshot => snapshot)
  const packageName = subject.kind === 'bundle' ? subject.pkg.name : ''
  const submittable = subject.kind === 'bundle'
    && subject.pkg.installed
    && !subject.pkg.official
    && subject.pkg.availability === 'profile'
  useEffect(() => {
    if (submittable) props.ensureSubmissions()
  }, [submittable, props.ensureSubmissions])
  if (subject.kind !== 'bundle' || !submittable) return null
  const version = subject.pkg.version ?? ''
  const exact = version === '' ? undefined : submissionForVersion(state.rows, packageName, version)
  const latest = exact ?? latestSubmission(state.rows, packageName)
  if (latest === undefined) return null
  if (exact !== undefined) {
    return <Tag tone={submissionStatusTone(exact.status)}>{submissionStatusLabel(exact.status, t)}</Tag>
  }
  return <Tag>{t('submitBadgeVersion', { version: latest.version })}</Tag>
}
