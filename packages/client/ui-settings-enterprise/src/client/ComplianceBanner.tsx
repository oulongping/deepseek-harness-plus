/**
 * Persistent shell notice shown while this installation does not meet the
 * enterprise client policy. It names every unmet requirement; updating the
 * client or changing the policy clears it on the next read.
 */
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
// Type-only: declares the shell.overlay slot.
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type { EnterprisePolicyState } from './policy-controller.ts'
import { formatCompliance } from './presentation.ts'
import css from './EnterpriseSection.module.css'

/** Host data the banner receives. */
export interface ComplianceBannerInjected {
  /** Latest policy read state. */
  hooks: { policy: HostObservable<EnterprisePolicyState> }
}

/** Composed banner props. */
export type ComplianceBannerProps =
  PropsRuntime<'shell.overlay'> & PropsLocale<'settings.enterprise'> & InjectFace<ComplianceBannerInjected>

/** @param props - localized copy and the latest policy state. @returns the notice, or nothing while compliant. */
export function ComplianceBanner({ t, usePolicy }: ComplianceBannerProps) {
  const authorizationDenied = usePolicy(snapshot => snapshot.authorizationDenied)
  const revoked = usePolicy(snapshot => snapshot.device?.revoked === true)
  const compliance = usePolicy(snapshot => snapshot.compliance)
  if (authorizationDenied) {
    return (
      <div className={css.blockedBackdrop} role="alertdialog" aria-modal="true">
        <div className={css.blockedCard}>
          <span className={css.enforcementTitle}>{t('clientUnauthorizedTitle')}</span>
          <span className={css.enforcementHint}>{t('clientUnauthorizedHint')}</span>
        </div>
      </div>
    )
  }
  if (revoked) {
    return (
      <div className={css.blockedBackdrop} role="alertdialog" aria-modal="true">
        <div className={css.blockedCard}>
          <span className={css.enforcementTitle}>{t('deviceRevokedTitle')}</span>
          <span className={css.enforcementHint}>{t('deviceRevokedHint')}</span>
        </div>
      </div>
    )
  }
  if (compliance === undefined || compliance.compliant) return null
  return (
    <div className={css.enforcement} role="alert">
      <span className={css.enforcementTitle}>{t('complianceFailed')}</span>
      <span>{formatCompliance(compliance, t)}</span>
      <span className={css.enforcementHint}>{t('complianceHint')}</span>
    </div>
  )
}
