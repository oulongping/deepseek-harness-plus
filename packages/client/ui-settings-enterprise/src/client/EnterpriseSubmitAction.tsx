/**
 * Detail-page action that submits one installed third-party plugin to the
 * deployment's management console for review.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/client/EnterpriseSubmitAction
 */
import { useState, type ReactNode } from 'react'
import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import css from './EnterpriseSubmitAction.module.css'

/** Submission command the Plugins detail page injects. */
export interface EnterpriseSubmitInjected {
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
 * @param props - detail subject, localized copy, and the injected submit command.
 * @returns the action controls, or null for a subject that cannot be submitted.
 */
export function EnterpriseSubmitAction(props: EnterpriseSubmitActionProps): ReactNode {
  const [phase, setPhase] = useState<Phase>('idle')
  const [error, setError] = useState('')
  const { subject, t } = props
  if (subject.kind !== 'bundle') return null
  const { pkg } = subject
  if (!pkg.installed || pkg.official || pkg.availability !== 'profile') return null

  const submit = async (): Promise<void> => {
    setPhase('submitting')
    setError('')
    try {
      await props.submit(pkg.name)
      setPhase('submitted')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
      setPhase('idle')
    }
  }

  if (phase === 'submitted') {
    return <span className={css.action}><Tag tone="success">{t('submitSucceeded')}</Tag></span>
  }
  if (phase === 'confirming') {
    return (
      <span className={css.action}>
        <span className={css.confirm}>{t('submitConfirm')}</span>
        <Button size="sm" onClick={() => { void submit() }}>{t('submitConfirmAction')}</Button>
        <Button variant="outline" size="sm" onClick={() => { setPhase('idle') }}>{t('submitCancel')}</Button>
      </span>
    )
  }
  return (
    <span className={css.action}>
      <Button variant="outline" size="sm" disabled={phase === 'submitting'}
        onClick={() => { setPhase('confirming') }}>
        {phase === 'submitting' ? t('submitting') : t('submitToMarket')}
      </Button>
      {error === ''
        ? null
        : <span className={css.error} role="alert">{t('submitFailed')}：{error}</span>}
    </span>
  )
}
