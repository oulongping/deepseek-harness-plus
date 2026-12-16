/**
 * The sidebar's enterprise status notice: organization, this month's token
 * allowance, and an available client update. It opens the enterprise section
 * of Settings and renders nothing before the deployment policy is readable.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/client/EnterpriseStatusNotice
 */
import { useEffect, type ReactNode } from 'react'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { EnterprisePolicyState } from './policy-controller.ts'
import { formatCount, updateInstalled, usagePercent } from './presentation.ts'
import css from './EnterpriseSection.module.css'

/** Injected policy state of {@link EnterpriseStatusNotice}. */
export interface EnterpriseStatusNoticeInjected {
  hooks: {
    /** Latest deployment policy read. */
    policy: HostObservable<EnterprisePolicyState>
  }
  /**
   * Read the policy when this notice has no snapshot yet.
   * @returns fulfillment after the attempt settles.
   */
  ensure: () => Promise<void>
}

/** Composed sidebar notice props. */
export type EnterpriseStatusNoticeProps =
  PropsRuntime<'settings.notice'>
  & PropsLocale<'settings.enterprise'>
  & InjectFace<EnterpriseStatusNoticeInjected>

/**
 * Render the sidebar enterprise summary.
 * @param props - the settings notice navigation seat, localized copy, and policy state.
 * @returns the status button, or null while no policy is readable.
 */
export function EnterpriseStatusNotice({ openSettings, usePolicy, ensure, t }: EnterpriseStatusNoticeProps): ReactNode {
  const state = usePolicy(snapshot => snapshot)
  useEffect(() => { void ensure() }, [ensure])
  const policy = state.policy
  if (policy === undefined) return null
  const quota = policy.quota
  const percent = usagePercent(quota.usedTokens, quota.monthlyTokens)
  const update = policy.update
  const installed = state.compliance?.version ?? ''
  const showsUpdate = update !== null && update.version !== '' && update.eligible && !update.paused
    && !updateInstalled(update, installed)
  return (
    <button type="button" className={css.statusNotice} onClick={() => { openSettings('enterprise-usage') }}>
      <span className={css.statusTop}>
        <span className={css.statusOrg}>{policy.organization} · {t('enterprisePlan')}</span>
        {quota.overLimit
          ? <span className={css.statusUpdate}>{t('quotaExceeded')}</span>
          : showsUpdate
            ? <span className={css.statusUpdate}>{t('updateAvailable', { version: update.version })}</span>
            : null}
      </span>
      <span className={css.statusTrack} aria-hidden="true">
        <span className={css.statusFill} data-over={percent >= 100 || undefined} style={{ width: `${String(percent)}%` }} />
      </span>
      <span className={css.statusFoot}>
        <span>
          {quota.monthlyTokens > 0
            ? t('statusUsage', { used: formatCount(quota.usedTokens), limit: formatCount(quota.monthlyTokens) })
            : t('statusUsageUnlimited', { used: formatCount(quota.usedTokens) })}
        </span>
        <span>{t('viewUsage')}</span>
      </span>
    </button>
  )
}
