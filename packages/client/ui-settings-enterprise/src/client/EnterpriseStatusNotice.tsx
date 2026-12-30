/**
 * The sidebar's enterprise status notice: organization, an exhausted or update
 * hint, and, when expanded, this month's token allowance with a shortcut to the
 * enterprise section of Settings. It starts collapsed and renders nothing before
 * the deployment policy is readable.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/client/EnterpriseStatusNotice
 */
import { useEffect, useState, type ReactNode } from 'react'
import { IconChevronDownOutlineRegular, IconChevronUpOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { EnterprisePolicyState } from './policy-controller.ts'
import { formatCount, updateAvailable, usagePercent } from './presentation.ts'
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
 * Render the sidebar enterprise summary, collapsed to its organization row until toggled.
 * @param props - the settings notice navigation seat, localized copy, and policy state.
 * @returns the status card, or null while no policy is readable.
 */
export function EnterpriseStatusNotice({ openSettings, usePolicy, ensure, t }: EnterpriseStatusNoticeProps): ReactNode {
  const state = usePolicy(snapshot => snapshot)
  const [expanded, setExpanded] = useState(false)
  useEffect(() => { void ensure() }, [ensure])
  const policy = state.policy
  if (policy === undefined) return null
  const quota = policy.quota
  const percent = usagePercent(quota.usedTokens, quota.monthlyTokens)
  const update = policy.update
  const installed = state.compliance?.version ?? ''
  const showsUpdate = updateAvailable(update, installed)
  return (
    <div className={css.statusNotice}>
      <button
        type="button"
        className={css.statusToggle}
        aria-expanded={expanded}
        onClick={() => { setExpanded(value => !value) }}
      >
        <span className={css.statusOrg}>{policy.organization} · {t('enterprisePlan')}</span>
        {quota.overLimit
          ? <span className={css.statusUpdate}>{t('quotaExceeded')}</span>
          : showsUpdate && update !== null
            ? <span className={css.statusUpdate}>{t(update.allowDowngrade ? 'rollbackAvailable' : 'updateAvailable', { version: update.version })}</span>
            : null}
        <span className={css.statusChevron} aria-hidden="true">
          {expanded ? <IconChevronUpOutlineRegular size={12} /> : <IconChevronDownOutlineRegular size={12} />}
        </span>
      </button>
      {expanded
        ? (
          <div className={css.statusBody}>
            <span className={css.statusTrack} aria-hidden="true">
              <span className={css.statusFill} data-over={percent >= 100 || undefined} style={{ width: `${String(percent)}%` }} />
            </span>
            <span className={css.statusFoot}>
              <span>
                {quota.monthlyTokens > 0
                  ? t('statusUsage', { used: formatCount(quota.usedTokens), limit: formatCount(quota.monthlyTokens) })
                  : t('statusUsageUnlimited', { used: formatCount(quota.usedTokens) })}
              </span>
              <button type="button" className={css.statusLink} onClick={() => { openSettings('enterprise-usage') }}>
                {t('viewUsage')}
              </button>
            </span>
          </div>
        )
        : null}
    </div>
  )
}
