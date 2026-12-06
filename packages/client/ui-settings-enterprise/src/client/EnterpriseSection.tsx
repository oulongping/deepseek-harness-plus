/**
 * Enterprise settings page: the signed-in account's organization, monthly
 * allowance, model and client policy, published update, and private plugin
 * market. It reads Host data through its inject face and renders no controls
 * that change deployment state.
 */
import { useEffect, useId, useState, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { EnterprisePolicyState } from './policy-controller.ts'
import type { EnterpriseLocalUsage, EnterprisePlugin, EnterprisePluginDistribution, EnterprisePluginState, EnterpriseUsageDay } from '../types.ts'
import {
  formatCompliance, formatCount, formatCost, formatPlatforms, formatQuotaAlert, formatTimestamp, usagePercent,
} from './presentation.ts'
import css from './EnterpriseSection.module.css'

/** Host data and actions the enterprise page receives. */
export interface EnterpriseSectionInjected {
  /** Latest policy read state. */
  hooks: { policy: HostObservable<EnterprisePolicyState> }
  /**
   * Re-read the Host policy route.
   * @param refresh - ask the Host to bypass its cached snapshot.
   * @returns fulfillment after the attempt settles.
   */
  reload: (refresh: boolean) => Promise<void>
}

/** Composed enterprise section props. */
export type EnterpriseSectionProps =
  PropsRuntime<'settings.section'> & PropsLocale<'settings.enterprise'> & InjectFace<EnterpriseSectionInjected>

/** Isolated Desktop preload surface that opens the shell-owned updater; absent in ordinary browsers. */
interface DesktopUpdateCarrier {
  readonly protocolVersion: number
  readonly updates?: { open(): Promise<void> }
}

/** @param props - localized copy, policy state, and the reload action. @returns the enterprise settings page. */
export function EnterpriseSection({ t, usePolicy, reload }: EnterpriseSectionProps) {
  const state = usePolicy(snapshot => snapshot)
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle')
  const [supportCopy, setSupportCopy] = useState<'idle' | 'copied' | 'failed'>('idle')
  useEffect(() => { void reload(false) }, [reload])

  if (state.policy === undefined) {
    return (
      <section className={css.section} aria-label={t('nav')}>
        <h2 className={css.title}>{t('title')}</h2>
        <div className={css.card}>
          {state.status === 'idle' || state.status === 'loading'
            ? <p className={css.notice} role="status">{t('loading')}</p>
            : <>
              <span className={css.cardTitle}>{t('unavailableTitle')}</span>
              <p className={css.notice} role="status">{t('unavailableHint')}</p>
              <div className={css.actions}>
                <Button variant="outline" disabled={state.refreshing} onClick={() => { void reload(false) }}>
                  {state.refreshing ? t('refreshing') : t('retry')}
                </Button>
              </div>
            </>}
        </div>
      </section>
    )
  }

  const policy = state.policy
  const update = policy.update
  const indexUrl = policy.pluginIndexUrl
  const carrier = (globalThis as typeof globalThis & { dshDesktop?: DesktopUpdateCarrier }).dshDesktop
  const openDesktopUpdate = carrier?.protocolVersion === 1 ? carrier.updates : undefined
  const copyText = async (text: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text)
      setCopy('copied')
    } catch {
      setCopy('failed')
    }
  }
  const copySupport = async (text: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text)
      setSupportCopy('copied')
    } catch {
      setSupportCopy('failed')
    }
  }
  const supportId = `SUP-${new Date(policy.fetchedAt).toISOString().slice(0, 10).replaceAll('-', '')}-${(state.device?.id ?? policy.identity.subject).slice(0, 4).toUpperCase()}`
  const exportDiagnostics = (): void => {
    const document = {
      generatedAt: new Date().toISOString(),
      organization: policy.organization,
      subject: policy.identity.subject,
      policyVersion: policy.policyVersion,
      fetchedAt: policy.fetchedAt,
      device: state.device,
      compliance: state.compliance,
      quota: policy.quota,
      clientPolicy: policy.clientPolicy,
      plugins: state.pluginStates,
      localUsage: state.localUsage,
    }
    const blob = new Blob([JSON.stringify(document, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = window.document.createElement('a')
    anchor.href = url
    anchor.download = `dsh-diagnostics-${new Date().toISOString().slice(0, 10)}.json`
    anchor.click()
    URL.revokeObjectURL(url)
  }

  return (
    <section className={css.section} aria-label={t('nav')}>
      <h2 className={css.title}>{t('title')}</h2>
      {state.failed && <p className={css.warning} role="status">{t('refreshFailed')}</p>}
      <Group title={t('organization')}>
        <Row label={t('organization')}>{policy.organization}</Row>
        <Row label={t('account')}>{policy.identity.name ?? policy.identity.email ?? policy.identity.subject}</Row>
        <Row label={t('subject')}><span className={css.breakable}>{policy.identity.subject}</span></Row>
      </Group>
      {state.device !== undefined && <Group title={t('device')}>
        <Row label={t('deviceName')}>{state.device.name}</Row>
        <Row label={t('deviceId')}><span className={css.breakable}>{state.device.id === '' ? '—' : state.device.id}</span></Row>
        <Row label={t('system')}>{`${state.device.platform} · ${state.device.arch}`}</Row>
      </Group>}
      <Group title={t('quota')}>
        <Allowance label={t('tokens')} used={policy.quota.usedTokens} limit={policy.quota.monthlyTokens}
          format={formatCount} unlimitedLabel={t('unlimited')} />
        <Allowance label={t('cost')} used={policy.quota.usedCost} limit={policy.quota.monthlyCost}
          format={formatCost} unlimitedLabel={t('unlimited')} />
        {policy.quota.overLimit && (
          <p className={css.warning} role="alert">{formatQuotaAlert(policy.quota, t)}</p>
        )}
      </Group>
      <Group title={t('models')}>
        <Row label={t('defaultModel')}>{policy.defaultModel}</Row>
        {policy.reasoningEffort !== '' && <Row label={t('reasoning')}>{policy.reasoningEffort}</Row>}
        <Row label={t('allowedModels')}>
          <span className={css.modelList}>
            {policy.models.map(model => (
              <span key={model.id} className={css.model}>
                <span>{model.name}</span>
                {model.provider !== '' && <span className={css.modelProvider}>{model.provider}</span>}
                {model.capabilities.length > 0 && (
                  <span className={css.modelProvider}>{model.capabilities.join(' · ')}</span>
                )}
              </span>
            ))}
          </span>
        </Row>
        <Row label={t('customModels')}>{policy.allowCustomModels ? t('customModelsAllowed') : t('customModelsManaged')}</Row>
        <Row label={t('externalEndpoints')}>{policy.clientPolicy.allowExternalEndpoints ? t('externalEndpointsAllowed') : t('externalEndpointsManaged')}</Row>
      </Group>
      {policy.plugins.length > 0 && <Group title={t('plugins')}>
        <p className={css.marketHint}>{t('pluginHint')}</p>
        <div className={css.pluginList}>
          {policy.plugins.map(plugin => (
            <PluginRow key={plugin.name} plugin={plugin}
              state={state.pluginStates.find(entry => entry.name === plugin.name)} t={t} />
          ))}
        </div>
      </Group>}
      {state.localUsage !== undefined && <Group title={t('localUsage')}>
        <LocalUsagePanel usage={state.localUsage} monthlyTokens={policy.quota.monthlyTokens}
          t={t} lastReportedLabel={t('usageLastReported')} />
      </Group>}
      <Group title={t('clientPolicy')}>
        <Row label={t('updateChannel')}>{policy.clientPolicy.updateChannel}</Row>
        <Row label={t('minVersion')}>{policy.clientPolicy.minVersion}</Row>
        <Row label={t('platforms')}>{formatPlatforms(policy.clientPolicy.allowedPlatforms)}</Row>
        <Row label={t('telemetry')}>{policy.clientPolicy.telemetryEnabled ? t('telemetryOn') : t('telemetryOff')}</Row>
        <Row label={t('compliance')}>
          <span className={state.compliance?.compliant === false ? css.warning : undefined}>
            {state.compliance === undefined
              ? '—'
              : state.compliance.compliant ? t('compliant') : t('notCompliant')}
          </span>
        </Row>
        {state.compliance !== undefined && !state.compliance.compliant && (
          <p className={css.warning} role="alert">
            {formatCompliance(state.compliance, t)} {t('complianceHint')}
          </p>
        )}
      </Group>
      <Group title={t('update')}>
        {update === null
          ? <Row label={t('update')}>{t('noUpdate')}</Row>
          : <>
            <div className={css.updateLine}>
              <span className={css.updateVersion}>{update.version}</span>
              <span className={css.badge}>{update.mandatory ? t('mandatory') : t('optional')}</span>
              {update.paused && <span className={css.badge}>{t('updatePaused')}</span>}
              {!update.paused && !update.eligible && <span className={css.badge}>{t('updateNotEligible')}</span>}
            </div>
            <Row label={t('updateChannel')}>{update.channel}</Row>
            <Row label={t('rollout')}>{`${String(update.rolloutPercent)}%`}</Row>
            {update.publishedAt !== null && <Row label={t('publishedAt')}>{update.publishedAt}</Row>}
            {update.deadline !== null && <Row label={t('updateDeadline')}>{update.deadline}</Row>}
            <Row label={t('currentVersion')}>{state.compliance?.version !== undefined && state.compliance.version !== '' ? state.compliance.version : '—'}</Row>
            {update.notes !== '' && <Row label={t('notes')}>{update.notes}</Row>}
            {update.releaseNotes.length > 0 && (
              <div className={css.releaseNotes}>
                <span className={css.label}>{t('releaseNotes')}</span>
                <ul className={css.releaseList}>
                  {update.releaseNotes.map((note, index) => <li key={index}>{note}</li>)}
                </ul>
              </div>
            )}
            {openDesktopUpdate !== undefined && update.eligible && !update.paused && (
              <div className={css.actions}>
                <Button size="sm" onClick={() => { void openDesktopUpdate.open() }}>{t('updateNow')}</Button>
              </div>
            )}
          </>}
      </Group>
      {indexUrl !== null && <Group title={t('market')}>
        <p className={css.marketHint}>{t('marketHint')}</p>
        <p className={css.breakable}>{indexUrl}</p>
        <div className={css.actions}>
          <Button variant="outline" size="sm" onClick={() => { void copyText(indexUrl) }}>
            {copy === 'copied' ? t('copied') : copy === 'failed' ? t('copyFailed') : t('copyIndex')}
          </Button>
        </div>
      </Group>}
      <Group title={t('diagnostics')}>
        <p className={css.marketHint}>{t('diagnosticsHint')}</p>
        <Row label={t('supportId')}><span className={css.breakable}>{supportId}</span></Row>
        <div className={css.actions}>
          <Button variant="outline" size="sm" onClick={() => { void copySupport(supportId) }}>
            {supportCopy === 'copied' ? t('copied') : supportCopy === 'failed' ? t('copyFailed') : t('copySupportId')}
          </Button>
          <Button size="sm" onClick={exportDiagnostics}>{t('exportDiagnostics')}</Button>
        </div>
      </Group>
      <footer className={css.footer}>
        <span className={css.notice}>{t('syncedAt', { time: formatTimestamp(policy.fetchedAt) })}</span>
        <Button variant="outline" size="sm" disabled={state.refreshing} onClick={() => { void reload(true) }}>
          {state.refreshing ? t('refreshing') : t('refresh')}
        </Button>
      </footer>
    </section>
  )
}

/** Localized copy function of the enterprise section. */
type Translate = EnterpriseSectionProps['t']

/** @param distribution - administrator-assigned level. @param t - localized copy. @returns its label. */
function distributionLabel(distribution: EnterprisePluginDistribution, t: Translate): string {
  switch (distribution) {
    case 'REQUIRED': return t('pluginRequired')
    case 'RECOMMENDED': return t('pluginRecommended')
    case 'OPTIONAL': return t('pluginOptional')
  }
}

/** One distributed plugin with its distribution level and installation state. */
function PluginRow({ plugin, state, t }: {
  plugin: EnterprisePlugin
  state: EnterprisePluginState | undefined
  t: Translate
}) {
  const stateLabel = state === undefined
    ? '—'
    : state.enabled ? t('pluginEnabled') : state.installed ? t('pluginDisabled') : t('pluginNotInstalled')
  return (
    <div className={css.pluginRow}>
      <div className={css.pluginMain}>
        <span className={css.pluginName}>{plugin.title}</span>
        <span className={css.badge}>{distributionLabel(plugin.distribution, t)}</span>
        {plugin.distribution === 'REQUIRED' && <span className={css.badge}>{t('pluginLocked')}</span>}
        {plugin.version !== '' && <span className={css.modelProvider}>{plugin.version}</span>}
        {plugin.description !== '' && <p className={css.pluginDescription}>{plugin.description}</p>}
      </div>
      <span className={css.pluginState}>{stateLabel}</span>
    </div>
  )
}

/** This installation's local usage: today and month totals, seven daily bars, and per-model rows. */
function LocalUsagePanel({ usage, monthlyTokens, t, lastReportedLabel }: {
  usage: EnterpriseLocalUsage
  monthlyTokens: number
  t: Translate
  lastReportedLabel: string
}) {
  const max = Math.max(1, ...usage.days.map(day => day.tokens))
  const percent = usagePercent(usage.monthTokens, monthlyTokens)
  return (
    <>
      <div className={css.kpiRow}>
        <div className={css.kpi}>
          <div className={css.kpiLabel}>{t('usageToday')}</div>
          <div className={css.kpiValue}>{formatCount(usage.todayTokens)}</div>
        </div>
        <div className={css.kpi}>
          <div className={css.kpiLabel}>{t('usageMonth')}</div>
          <div className={css.kpiValue}>
            {monthlyTokens > 0
              ? `${formatCount(usage.monthTokens)} / ${formatCount(monthlyTokens)} · ${String(percent)}%`
              : formatCount(usage.monthTokens)}
          </div>
        </div>
      </div>
      <div className={css.dayChart} role="img" aria-label={t('localUsage')}>
        {usage.days.map(day => <DayBar key={day.date} day={day} max={max} />)}
      </div>
      <div className={css.row}>
        <span className={css.label}>{lastReportedLabel}</span>
        <span className={css.value}>
          {usage.lastReportedAt === null ? t('usageNeverReported') : formatTimestamp(usage.lastReportedAt)}
        </span>
      </div>
      {usage.models.length === 0
        ? <p className={css.notice}>{t('usageNoModels')}</p>
        : <div>
          {usage.models.map(model => (
            <div key={model.model} className={css.usageModel}>
              <span className={css.usageModelName}>{model.model}</span>
              <span className={css.modelProvider}>{formatCount(model.tokens)} · {String(model.requests)}×</span>
            </div>
          ))}
        </div>}
    </>
  )
}

/** One day's bar in the local usage chart. */
function DayBar({ day, max }: { day: EnterpriseUsageDay; max: number }) {
  return (
    <div className={css.dayColumn}>
      <div className={css.dayBar} style={{ height: `${String(Math.max(2, Math.round((day.tokens / max) * 100)))}%` }}
        title={`${day.date} · ${formatCount(day.tokens)}`} />
      <span className={css.dayLabel}>{day.date.slice(5)}</span>
    </div>
  )
}

/** One titled card of the page. */
function Group({ title, children }: { title: string; children: ReactNode }) {
  const id = useId()
  return (
    <section className={css.group} aria-labelledby={id}>
      <h3 id={id} className={css.groupTitle}>{title}</h3>
      <div className={css.card}>{children}</div>
    </section>
  )
}

/** One label/value row. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={css.row}>
      <span className={css.label}>{label}</span>
      <span className={css.value}>{children}</span>
    </div>
  )
}

/** One allowance row with the used share of a limited allowance. */
function Allowance({ label, used, limit, format, unlimitedLabel }: {
  label: string
  used: number
  limit: number
  format: (value: number) => string
  unlimitedLabel: string
}) {
  const unlimited = !(limit > 0)
  const percent = usagePercent(used, limit)
  return (
    <div className={css.allowance}>
      <div className={css.row}>
        <span className={css.label}>{label}</span>
        <span className={css.value}>
          {unlimited ? `${format(used)} · ${unlimitedLabel}` : `${format(used)} / ${format(limit)}`}
        </span>
      </div>
      {!unlimited && <div className={css.track} role="progressbar" aria-label={label}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <div className={css.fill} data-over={percent >= 100 ? 'true' : undefined} style={{ width: `${String(percent)}%` }} />
      </div>}
    </div>
  )
}
