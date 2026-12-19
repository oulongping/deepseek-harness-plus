/**
 * Detail-page action that submits one installed third-party plugin to the
 * deployment's management console for review.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/client/EnterpriseSubmitAction
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { EnterpriseSubmissionInjected } from './submission-injected.ts'
import { latestSubmission, submissionForVersion } from './submission-store.ts'
import {
  isSubmissionLocked, submissionStatusLabel, submissionStatusTone,
} from './submission-presentation.ts'
import css from './EnterpriseSubmitAction.module.css'

/** Submission command the Plugins detail page injects. */
export interface EnterpriseSubmitInjected extends EnterpriseSubmissionInjected {
  /**
   * Pack one installed package and submit it for administrator review.
   * @param packageName - installed npm package name.
   * @returns fulfillment after the management console accepts the submission.
   */
  submit: (packageName: string) => Promise<void>
}

/** Composed props of the submission action. */
export type EnterpriseSubmitActionProps =
  PropsRuntime<'plugins.detail.actions'>
  & PropsLocale<'settings.enterprise'>
  & InjectFace<EnterpriseSubmitInjected>

type Phase = 'idle' | 'confirming' | 'submitting' | 'submitted'

/**
 * Render the submission action for an installed third-party bundle.
 * @param props - detail subject, localized copy, and the injected submission state and command.
 * @returns the action controls, or null for a subject that cannot be submitted.
 */
export function EnterpriseSubmitAction(props: EnterpriseSubmitActionProps): ReactNode {
  const [phase, setPhase] = useState<Phase>('idle')
  const [error, setError] = useState('')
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
  const submit = useCallback(async (): Promise<void> => {
    setPhase('submitting')
    setError('')
    try {
      await props.submit(packageName)
      setPhase('submitted')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
      setPhase('idle')
    }
  }, [packageName, props.submit])
  const confirmSubmit = useCallback((): void => { void submit() }, [submit])
  const cancelConfirmation = useCallback((): void => { setPhase('idle') }, [])
  const confirmSubmission = useCallback((): void => { setPhase('confirming') }, [])

  if (subject.kind !== 'bundle' || !submittable) return null
  const { pkg } = subject
  const version = pkg.version ?? ''
  const exact = version === '' ? undefined : submissionForVersion(state.rows, packageName, version)
  const latest = exact ?? latestSubmission(state.rows, packageName)

  if (phase === 'submitted') {
    return <span className={css.action}><Tag tone="success">{t('submitSucceeded')}</Tag></span>
  }
  if (exact !== undefined && isSubmissionLocked(exact.status)) {
    return (
      <span className={css.action}>
        <Tag tone={submissionStatusTone(exact.status)}>{submissionStatusLabel(exact.status, t)}</Tag>
        <span className={css.confirm}>
          {exact.status.toUpperCase() === 'APPROVED'
            ? t('submitVersionLockedApproved')
            : t('submitVersionLockedReview')}
        </span>
      </span>
    )
  }
  if (phase === 'confirming') {
    return (
      <span className={css.action}>
        <span className={css.confirm}>{t('submitConfirm')}</span>
        <Button size="sm" onClick={confirmSubmit}>{t('submitConfirmAction')}</Button>
        <Button variant="outline" size="sm" onClick={cancelConfirmation}>{t('submitCancel')}</Button>
      </span>
    )
  }
  const rejected = exact !== undefined && exact.status.toUpperCase() === 'REJECTED'
  return (
    <span className={css.action}>
      {exact !== undefined
        ? <Tag tone={submissionStatusTone(exact.status)}>{submissionStatusLabel(exact.status, t)}</Tag>
        : latest !== undefined
          ? <span className={css.confirm}>{t('submitPrevious', { version: latest.version, status: submissionStatusLabel(latest.status, t) })}</span>
          : null}
      <Button variant="outline" size="sm" disabled={phase === 'submitting'}
        onClick={confirmSubmission}>
        {phase === 'submitting' ? t('submitting') : rejected ? t('submitAgain') : t('submitToMarket')}
      </Button>
      {error === ''
        ? null
        : <span className={css.error} role="alert">{t('submitFailed')}：{error}</span>}
    </span>
  )
}
