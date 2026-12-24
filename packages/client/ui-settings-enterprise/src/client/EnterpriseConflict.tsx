/**
 * Same-name local capability warnings: the Plugins card/detail badge, the detail
 * warning section, and the shared notice block used by market dialogs.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/client/EnterpriseConflict
 */
import { useEffect, type ReactNode } from 'react'
import { Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime, Translate } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { EnterpriseLocalCapability } from '../types.ts'
import type { EnterpriseConflictInjected } from './conflict-injected.ts'
import type { EnterpriseLocaleKey } from './locales.ts'
import { conflictMessage, localCapabilityConflict } from './capability-conflict.ts'
import css from './EnterpriseConflict.module.css'

/** Composed props of the Plugins conflict badge. */
export type EnterpriseConflictBadgeProps =
  PropsRuntime<'plugins.card.badge'>
  & PropsLocale<'settings.enterprise'>
  & InjectFace<EnterpriseConflictInjected>

/** Composed props of the Plugins detail conflict warning section. */
export type EnterpriseConflictSectionProps =
  PropsRuntime<'plugins.detail.section'>
  & PropsLocale<'settings.enterprise'>
  & InjectFace<EnterpriseConflictInjected>

/**
 * Render the localized same-name conflict explanation for one local capability.
 * @param props.capability - local entry sharing the enterprise market package name.
 * @param props.t - localized copy.
 * @returns the warning notice block.
 */
export function ConflictNotice({ capability, t }: {
  readonly capability: EnterpriseLocalCapability
  readonly t: Translate<EnterpriseLocaleKey>
}): ReactNode {
  return (
    <div className={css.notice} role="note">
      <strong className={css.title}>{t('marketConflictTitle')}</strong>
      <span>{conflictMessage(capability, t)}</span>
    </div>
  )
}

/**
 * @param subject - bundle, row, or item detail subject.
 * @param packages - local capabilities by package name.
 * @returns the local conflict, when present.
 */
function subjectConflict(
  subject: EnterpriseConflictBadgeProps['subject'],
  packages: Readonly<Record<string, EnterpriseLocalCapability>>,
): EnterpriseLocalCapability | undefined {
  if (subject.kind === 'item') return undefined
  return localCapabilityConflict(packages, subject.pkg.name)
}

/**
 * Render the same-name conflict tag beside an installed enterprise capability bundle.
 * @param props - Plugins subject, localized copy, and injected local capability state.
 * @returns the warning tag, or null when the package has no local counterpart.
 */
export function EnterpriseConflictBadge(props: EnterpriseConflictBadgeProps): ReactNode {
  const { subject, t } = props
  const state = props.useLocal(snapshot => snapshot)
  const packageName = subject.kind === 'item' ? undefined : subject.pkg.name
  useEffect(() => {
    if (packageName !== undefined) props.ensureLocal()
  }, [packageName, props.ensureLocal])
  const conflict = subjectConflict(subject, state.packages)
  return conflict === undefined ? null : <Tag tone="warning">{t('marketConflictTag')}</Tag>
}

/**
 * Render the same-name conflict warning section on an enterprise capability bundle's detail page.
 * @param props - Plugins subject, localized copy, and injected local capability state.
 * @returns the warning notice, or null when the package has no local counterpart.
 */
export function EnterpriseConflictSection(props: EnterpriseConflictSectionProps): ReactNode {
  const { subject, t } = props
  const state = props.useLocal(snapshot => snapshot)
  const packageName = subject.kind === 'item' ? undefined : subject.pkg.name
  useEffect(() => {
    if (packageName !== undefined) props.ensureLocal()
  }, [packageName, props.ensureLocal])
  const conflict = subjectConflict(subject, state.packages)
  return conflict === undefined ? null : <ConflictNotice capability={conflict} t={t} />
}
