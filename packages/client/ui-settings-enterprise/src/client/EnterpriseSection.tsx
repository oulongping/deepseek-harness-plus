/**
 * Enterprise settings pages: the signed-in account, device, deployment policy,
 * allowance and local usage, client update, and diagnostics. Every page reads
 * Host data through one inject face and renders no controls that change
 * deployment state.
 */
import { useCallback, useEffect, useId, useState, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { EnterprisePolicyState } from './policy-controller.ts'
import type {
  EnterpriseAccountUsage, EnterpriseLocalUsage, EnterprisePlugin, EnterprisePluginDistribution,
  EnterprisePluginState, EnterprisePolicySnapshot, EnterpriseUsageDay,
} from '../types.ts'
import {
  countText, formatCompliance, formatCount, formatCost, formatPlatforms, formatQuotaAlert, formatTimestamp,
  updateAvailable, updateInstalled, usagePercent,
} from './presentation.ts'
import type { EnterpriseLocaleKey } from './locales.ts'
import css from './EnterpriseSection.module.css'

/** One page this package contributes to Settings. */
export type EnterpriseSettingsView = 'account' | 'policy' | 'usage' | 'update' | 'diagnostics'

/** Host data and actions every enterprise page receives. */
export interface EnterpriseSectionInjected {
  /** Latest policy read state. */
  hooks: { policy: HostObservable<EnterprisePolicyState> }
  /** Which enterprise page this registration renders. */
  view: EnterpriseSettingsView
  /**
   * Re-read the Host policy route.
   * @param refresh - ask the Host to bypass its cached snapshot.
   * @returns fulfillment after the attempt settles.
   */
  reload: (refresh: boolean) => Promise<void>
  /**
   * End the deployment session and open the signed-out page.
   * @returns fulfillment after the sign-out request settles.
   */
  signOut: () => Promise<void>
  /**
   * Open the deployment sign-in page again after the session ended.
   * @returns fulfillment after the sign-in page opens.
   */
  signIn: () => Promise<void>
  /**
   * Upload one sanitized diagnostics report to the deployment.
   * @returns fulfillment after the upload settles.
   */
  uploadDiagnostics: () => Promise<void>
}

/** Composed enterprise section props. */
export type EnterpriseSectionProps =
  PropsRuntime<'settings.section'> & PropsLocale<'settings.enterprise'> & InjectFace<EnterpriseSectionInjected>

/** Isolated Desktop preload surface that opens the shell-owned updater; absent in ordinary browsers. */
interface DesktopUpdateCarrier {
  readonly protocolVersion: number
  readonly updates?: { open(): Promise<void> }
}

/** Localized navigation labels of the five enterprise pages. */
const VIEW_NAV: Record<EnterpriseSettingsView, EnterpriseLocaleKey> = {
  account: 'accountNav',
  policy: 'policyNav',
  usage: 'usageNav',
  update: 'updateNav',
  diagnostics: 'diagnosticsNav',
}

/** Localized copy function of the enterprise pages. */
type Translate = EnterpriseSectionProps['t']

/** One enterprise page with the latest policy read. */
interface ViewProps {
  readonly t: Translate
  readonly state: EnterprisePolicyState
  readonly policy: EnterprisePolicySnapshot
}

/** Account page with the session sign-out action. */
interface AccountViewProps extends ViewProps {
  readonly signOut: () => Promise<void>
}

/**
 * @param props - localized copy, policy state, page identity, and the reload and sign-out actions.
 * @returns the requested enterprise page.
 */
export function EnterpriseSection({ t, usePolicy, reload, view, signOut, signIn, uploadDiagnostics }: EnterpriseSectionProps) {
  const state = usePolicy(snapshot => snapshot)
  const title = t(VIEW_NAV[view])
  useEffect(() => { void reload(false) }, [reload])
  const openSignIn = useCallback((): void => { void signIn() }, [signIn])
  const retryLoad = useCallback((): void => { void reload(false) }, [reload])
  const refreshPolicy = useCallback((): void => { void reload(true) }, [reload])

  if (state.policy === undefined) {
    return (
      <section className={css.section} aria-label={title}>
        <h2 className={css.title}>{title}</h2>
        <div className={css.card}>
          {state.status === 'idle' || state.status === 'loading'
            ? <p className={css.notice} role="status">{t('loading')}</p>
            : <>
              <span className={css.cardTitle}>{t('unavailableTitle')}</span>
              <p className={css.notice} role="status">{t('unavailableHint')}</p>
              <div className={css.actions}>
                <Button onClick={openSignIn}>{t('signIn')}</Button>
                <Button variant="outline" disabled={state.refreshing} onClick={retryLoad}>
                  {state.refreshing ? t('refreshing') : t('retry')}
                </Button>
              </div>
            </>}
        </div>
      </section>
    )
  }

  const policy = state.policy
  return (
    <section className={css.section} aria-label={title}>
      <h2 className={css.title}>{title}</h2>
      {state.failed && <p className={css.warning} role="status">{t('refreshFailed')}</p>}
      {view === 'account' && <AccountView t={t} state={state} policy={policy} signOut={signOut} />}
      {view === 'policy' && <PolicyView t={t} state={state} policy={policy} />}
      {view === 'usage' && <UsageView t={t} state={state} policy={policy} />}
      {view === 'update' && <UpdateView t={t} state={state} policy={policy} />}
      {view === 'diagnostics' && <DiagnosticsView t={t} state={state} policy={policy} uploadDiagnostics={uploadDiagnostics} />}
      <footer className={css.footer}>
        <span className={css.notice}>{t('syncedAt', { time: formatTimestamp(policy.fetchedAt) })}</span>
        <Button variant="outline" size="sm" disabled={state.refreshing} onClick={refreshPolicy}>
          {state.refreshing ? t('refreshing') : t('refresh')}
        </Button>
      </footer>
    </section>
  )
}

/** Signed-in account, organization assignment, and this installation. */
function AccountView({ t, state, policy, signOut }: AccountViewProps) {
  const [phase, setPhase] = useState<'idle' | 'signing-out' | 'failed'>('idle')
  const identity = policy.identity
  const assignment = [identity.department, identity.team].filter(part => part !== '').join(' / ')
  const submitSignOut = useCallback(async (): Promise<void> => {
    setPhase('signing-out')
    try {
      await signOut()
    } catch {
      setPhase('failed')
    }
  }, [signOut])
  const onSignOut = useCallback((): void => { void submitSignOut() }, [submitSignOut])
  return (
    <>
      <Group title={t('account')}>
        <Row label={t('organization')}>{policy.organization}</Row>
        <Row label={t('account')}>{identity.name ?? identity.email ?? identity.subject}</Row>
        {identity.email !== undefined && <Row label={t('email')}>{identity.email}</Row>}
        <Row label={t('department')}>{assignment === '' ? '—' : assignment}</Row>
        <Row label={t('role')}>{identity.roles.length === 0 ? '—' : identity.roles.join(' · ')}</Row>
        <Row label={t('instance')}>
          <span className={css.breakable}>{identity.instance === '' ? '—' : identity.instance}</span>
        </Row>
        <Row label={t('subject')}><span className={css.breakable}>{identity.subject}</span></Row>
        {phase === 'failed' && <p className={css.warning} role="alert">{t('signOutFailed')}</p>}
        <div className={css.actions}>
          <Button variant="outline" size="sm" disabled={phase === 'signing-out'} onClick={onSignOut}>
            {phase === 'signing-out' ? t('signingOut') : t('signOut')}
          </Button>
        </div>
      </Group>
      {state.device !== undefined && <Group title={t('device')}>
        <Row label={t('deviceName')}>{state.device.name}</Row>
        <Row label={t('deviceId')}><span className={css.breakable}>{state.device.id === '' ? '—' : state.device.id}</span></Row>
        <Row label={t('system')}>{`${state.device.platform} · ${state.device.arch}`}</Row>
        <Row label={t('lastSeen')}>
          {policy.lastSeenAt === null ? t('neverSeen') : formatTimestamp(policy.lastSeenAt)}
        </Row>
        <Row label={t('clientVersion')}>
          {state.compliance?.version !== undefined && state.compliance.version !== '' ? state.compliance.version : '—'}
        </Row>
        <Row label={t('policyVersion')}>{policy.policyVersion === '' ? '—' : policy.policyVersion}</Row>
      </Group>}
    </>
  )
}

/** Deployment model, plugin, and client policy facts. */
function PolicyView({ t, state, policy }: ViewProps) {
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle')
  const indexUrl = policy.pluginIndexUrl
  const copyIndex = useCallback(async (): Promise<void> => {
    /* v8 ignore next -- the button exists only when an index URL is published */
    if (indexUrl === null) return
    try {
      await navigator.clipboard.writeText(indexUrl)
      setCopy('copied')
    } catch {
      setCopy('failed')
    }
  }, [indexUrl])
  const onCopyIndex = useCallback((): void => { void copyIndex() }, [copyIndex])
  return (
    <>
      <Group title={t('models')} badge={t('adminLocked')}>
        <Row label={t('defaultModel')}>{policy.defaultModel}</Row>
        {policy.reasoningEffort !== '' && <Row label={t('reasoning')}>{policy.reasoningEffort}</Row>}
        <Row label={t('allowedModels')}>
          <span className={css.modelList}>
            {policy.models.map(model => (
              <span key={model.id} className={css.model}>
                <span>{model.name}</span>
                <span className={css.badge}>{t('builtIn')}</span>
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
      <Group title={t('clientPolicy')} badge={t('adminLocked')}>
        <Row label={t('updateChannel')}>{policy.clientPolicy.updateChannel}</Row>
        <Row label={t('minVersion')}>{policy.clientPolicy.minVersion}</Row>
        <Row label={t('platforms')}>{formatPlatforms(policy.clientPolicy.allowedPlatforms)}</Row>
        <Row label={t('telemetry')}>{policy.clientPolicy.telemetryEnabled ? t('telemetryOn') : t('telemetryOff')}</Row>
        <Row label={t('diagnosticsUpload')}>
          {policy.clientPolicy.diagnosticsUpload ? t('diagnosticsUploadOn') : t('diagnosticsUploadOff')}
        </Row>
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
      {policy.plugins.length > 0 && <Group title={t('plugins')}>
        <p className={css.marketHint}>{t('pluginHint')}</p>
        <div className={css.pluginList}>
          {policy.plugins.map(plugin => (
            <PluginRow key={plugin.name} plugin={plugin}
              state={state.pluginStates.find(entry => entry.name === plugin.name)} t={t} />
          ))}
        </div>
      </Group>}
      {indexUrl !== null && <Group title={t('market')}>
        <p className={css.marketHint}>{t('marketHint')}</p>
        <p className={css.breakable}>{indexUrl}</p>
        <div className={css.actions}>
          <Button variant="outline" size="sm" onClick={onCopyIndex}>
            {copy === 'copied' ? t('copied') : copy === 'failed' ? t('copyFailed') : t('copyIndex')}
          </Button>
        </div>
      </Group>}
    </>
  )
}

/** Monthly allowance, this installation's local usage, and reporting state. */
function UsageView({ t, state, policy }: ViewProps) {
  const usage = state.localUsage
  const percent = usagePercent(policy.quota.usedTokens, policy.quota.monthlyTokens)
  const reportLabel = usage === undefined || usage.lastReportedAt === null
    ? t('usageNotReported')
    : t('usageReported')
  return (
    <>
      <div className={css.kpiRow}>
        <Kpi label={t('usageToday')} value={usage === undefined ? '—' : formatCount(usage.todayTokens)} />
        <Kpi label={t('usageMonth')} value={formatCount(policy.quota.usedTokens)}
          foot={policy.quota.monthlyTokens > 0 ? `${String(percent)}% · ${formatCount(policy.quota.monthlyTokens)}` : t('unlimited')} />
        <Kpi label={t('usageCost')} value={formatCost(policy.quota.usedCost)} />
        <Kpi label={t('usageReportStatus')} value={reportLabel}
          foot={usage !== undefined && usage.lastReportedAt !== null ? formatTimestamp(usage.lastReportedAt) : undefined} />
      </div>
      <Group title={t('quota')}>
        <Allowance label={t('tokens')} used={policy.quota.usedTokens} limit={policy.quota.monthlyTokens}
          format={formatCount} unlimitedLabel={t('unlimited')} />
        <Allowance label={t('cost')} used={policy.quota.usedCost} limit={policy.quota.monthlyCost}
          format={formatCost} unlimitedLabel={t('unlimited')} />
        {policy.quota.overLimit && (
          <p className={css.warning} role="alert">{formatQuotaAlert(policy.quota, t)}</p>
        )}
      </Group>
      {policy.accountUsage !== undefined && <Group title={t('accountUsage')}>
        <p className={css.marketHint}>{t('accountUsageHint')}</p>
        <AccountUsagePanel usage={policy.accountUsage} t={t} />
      </Group>}
      {usage !== undefined && <Group title={t('localUsage')}>
        <LocalUsagePanel usage={usage} t={t} lastReportedLabel={t('usageLastReported')} />
      </Group>}
    </>
  )
}

/** Current client version, published update, and release history. */
function UpdateView({ t, state, policy }: ViewProps) {
  const update = policy.update
  const installed = state.compliance?.version ?? ''
  const installedPublished = updateInstalled(update, installed)
  const carrier = (globalThis as typeof globalThis & { dshDesktop?: DesktopUpdateCarrier }).dshDesktop
  const openDesktopUpdate = carrier?.protocolVersion === 1 ? carrier.updates : undefined
  const updateNow = useCallback((): void => { void openDesktopUpdate?.open() }, [openDesktopUpdate])
  return (
    <>
      <Group title={t('currentVersion')}>
        <Row label={t('clientVersion')}>
          {state.compliance?.version !== undefined && state.compliance.version !== '' ? state.compliance.version : '—'}
        </Row>
        <Row label={t('updateChannel')}>{policy.clientPolicy.updateChannel}</Row>
        <Row label={t('platforms')}>{formatPlatforms(policy.clientPolicy.allowedPlatforms)}</Row>
        <Row label={t('lastChecked')}>{formatTimestamp(policy.fetchedAt)}</Row>
      </Group>
      <Group title={update?.allowDowngrade === true ? t('rollbackBadge') : t('update')}>
        {update === null
          ? <Row label={t('update')}>{t('noUpdate')}</Row>
          : <>
            <div className={css.updateLine}>
              <span className={css.updateVersion}>{update.version}</span>
              <span className={css.badge}>
                {installedPublished ? t('upToDate') : update.allowDowngrade ? t('rollbackBadge') : update.mandatory ? t('mandatory') : t('optional')}
              </span>
              {!installedPublished && update.paused && <span className={css.badge}>{t('updatePaused')}</span>}
              {!installedPublished && !update.paused && !update.eligible
                && <span className={css.badge}>{t('updateNotEligible')}</span>}
            </div>
            <Row label={t('updateChannel')}>{update.channel}</Row>
            <Row label={t('rollout')}>{`${String(update.rolloutPercent)}%`}</Row>
            {update.publishedAt !== null && <Row label={t('publishedAt')}>{update.publishedAt}</Row>}
            {update.deadline !== null && <Row label={t('updateDeadline')}>{update.deadline}</Row>}
            {update.rollbackReason !== '' && (
              <div className={css.rollbackNotes}>
                <span className={css.label}>{t('rollbackNotes')}</span>
                <p className={css.rollbackReason}>{update.rollbackReason}</p>
              </div>
            )}
            {update.notes !== '' && <Row label={t('notes')}>{update.notes}</Row>}
            {update.releaseNotes.length > 0 && (
              <div className={css.releaseNotes}>
                <span className={css.label}>{t('releaseNotes')}</span>
                <ul className={css.releaseList}>
                  {update.releaseNotes.map((note, index) => <li key={index}>{note}</li>)}
                </ul>
              </div>
            )}
            {openDesktopUpdate !== undefined && updateAvailable(update, installed) && (
              <div className={css.actions}>
                <Button size="sm" onClick={updateNow}>
                  {t(update.allowDowngrade ? 'rollbackNow' : 'updateNow')}
                </Button>
              </div>
            )}
          </>}
      </Group>
      <Group title={t('updateHistory')}>
        {policy.updateHistory.length === 0
          ? <p className={css.notice}>{t('noUpdateHistory')}</p>
          : <div className={css.historyList}>
            {policy.updateHistory.map(release => (
              <div key={`${release.channel}-${release.version}-${release.publishedAt ?? ''}`} className={css.historyRow}>
                <div className={css.historyMain}>
                  <span className={css.historyVersion}>{release.version}</span>
                  <span className={css.badge}>{release.channel}</span>
                  {release.publishedAt !== null && <span className={css.modelProvider}>{release.publishedAt}</span>}
                </div>
                {release.rollbackReason !== '' && (
                  <div className={css.historyRollback}>
                    <span className={css.label}>{t('rollbackNotes')}</span>
                    <p className={css.rollbackReason}>{release.rollbackReason}</p>
                  </div>
                )}
                {release.notes !== '' && <p className={css.pluginDescription}>{release.notes}</p>}
              </div>
            ))}
          </div>}
      </Group>
    </>
  )
}

/** Support identifier and sanitized diagnostics export. */
function DiagnosticsView({ t, state, policy, uploadDiagnostics }: ViewProps & {
  readonly uploadDiagnostics: () => Promise<void>
}) {
  const [supportCopy, setSupportCopy] = useState<'idle' | 'copied' | 'failed'>('idle')
  const [uploadState, setUploadState] = useState<'idle' | 'uploading' | 'uploaded' | 'failed'>('idle')
  const supportId = `SUP-${new Date(policy.fetchedAt).toISOString().slice(0, 10).replaceAll('-', '')}-${(state.device?.id ?? policy.identity.subject).slice(0, 4).toUpperCase()}`
  const copySupport = useCallback(async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(supportId)
      setSupportCopy('copied')
    } catch {
      setSupportCopy('failed')
    }
  }, [supportId])
  const onCopySupport = useCallback((): void => { void copySupport() }, [copySupport])
  const onUpload = useCallback(async (): Promise<void> => {
    setUploadState('uploading')
    try {
      await uploadDiagnostics()
      setUploadState('uploaded')
    } catch {
      setUploadState('failed')
    }
  }, [uploadDiagnostics])
  const onUploadClick = useCallback((): void => { void onUpload() }, [onUpload])
  const exportDiagnostics = useCallback((): void => {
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
  }, [policy, state])
  return (
    <Group title={t('diagnostics')}>
      <p className={css.marketHint}>{t('diagnosticsHint')}</p>
      <Row label={t('diagnosticsUpload')}>
        {policy.clientPolicy.diagnosticsUpload ? t('diagnosticsUploadOn') : t('diagnosticsUploadOff')}
      </Row>
      <Row label={t('supportId')}><span className={css.breakable}>{supportId}</span></Row>
      <div className={css.actions}>
        <Button variant="outline" size="sm" onClick={onCopySupport}>
          {supportCopy === 'copied' ? t('copied') : supportCopy === 'failed' ? t('copyFailed') : t('copySupportId')}
        </Button>
        <Button size="sm" onClick={exportDiagnostics}>{t('exportDiagnostics')}</Button>
        <Button size="sm" variant="outline" disabled={uploadState === 'uploading'} onClick={onUploadClick}>
          {uploadState === 'uploading'
            ? t('uploading')
            : uploadState === 'uploaded'
              ? t('uploaded')
              : uploadState === 'failed' ? t('uploadFailed') : t('uploadDiagnostics')}
        </Button>
      </div>
    </Group>
  )
}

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
        <span className={css.pluginStats}>
          {t('marketAuthor', { author: plugin.author === '' ? t('marketAuthorAdmin') : plugin.author })}
          {' · '}
          {t('marketInstalls', { count: countText(plugin.installs) })}
          {' · '}
          {t('marketDownloads', { count: countText(plugin.downloads) })}
          {' · '}
          {t('marketCalls', { count: countText(plugin.calls) })}
        </span>
      </div>
      <span className={css.pluginState}>{stateLabel}</span>
    </div>
  )
}

/** Server-side account usage across installations: daily bars and per-model rows. */
function AccountUsagePanel({ usage, t }: { usage: EnterpriseAccountUsage; t: Translate }) {
  const max = Math.max(1, ...usage.days.map(day => day.tokens))
  return (
    <>
      <div className={css.row}>
        <span className={css.label}>{t('accountUsageMonth')}</span>
        <span className={css.value}>
          {formatCount(usage.monthTokens)} · {String(usage.monthRequests)}×
        </span>
      </div>
      {usage.days.length > 0 && <div className={css.dayChart} role="img" aria-label={t('accountUsage')}>
        {usage.days.map(day => (
          <div key={day.date} className={css.dayColumn}>
            <div className={css.dayBar}
              style={{ height: `${String(Math.max(2, Math.round((day.tokens / max) * 100)))}%` }}
              title={`${day.date} · ${formatCount(day.tokens)}`} />
            <span className={css.dayLabel}>{day.date.slice(5)}</span>
          </div>
        ))}
      </div>}
      {usage.models.length === 0
        ? <p className={css.notice}>{t('accountUsageNoModels')}</p>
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

/** This installation's local usage: daily bars and per-model rows. */
function LocalUsagePanel({ usage, t, lastReportedLabel }: {
  usage: EnterpriseLocalUsage
  t: Translate
  lastReportedLabel: string
}) {
  const max = Math.max(1, ...usage.days.map(day => day.tokens))
  return (
    <>
      {usage.days.length > 0 && <div className={css.dayChart} role="img" aria-label={t('localUsage')}>
        {usage.days.map(day => <DayBar key={day.date} day={day} max={max} />)}
      </div>}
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

/** One headline number with an optional supporting line. */
function Kpi({ label, value, foot }: { label: string; value: string; foot?: string | undefined }) {
  return (
    <div className={css.kpi}>
      <div className={css.kpiLabel}>{label}</div>
      <div className={css.kpiValue}>{value}</div>
      {foot !== undefined && <div className={css.kpiFoot}>{foot}</div>}
    </div>
  )
}

/** One titled card of a page. */
function Group({ title, badge, children }: { title: string; badge?: string; children: ReactNode }) {
  const id = useId()
  return (
    <section className={css.group} aria-labelledby={id}>
      <div className={css.groupHead}>
        <h3 id={id} className={css.groupTitle}>{title}</h3>
        {badge !== undefined && <span className={css.badge}>{badge}</span>}
      </div>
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
