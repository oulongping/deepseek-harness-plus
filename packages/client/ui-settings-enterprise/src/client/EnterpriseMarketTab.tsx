/**
 * The Plugins page's enterprise-market tab: the deployment's approved plugin
 * catalog as fixed-size cards with breakdown facts, deployment-wide download
 * and call totals, and install-state actions, a detail dialog with the full
 * plugin facts, and one entry to the page's generic external-import dialog.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/client/EnterpriseMarketTab
 */
import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type ReactNode } from 'react'
import {
  Button, IconChevronRightOutlineRegular, IconDownloadOutlineRegular, IconRefreshOutlineRegular, IconSearchOutlineRegular,
  Input, Modal, PluginArtworkDefault, StateDot, Tag,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { TextSearchIndex } from '@deepseek-ai/dsh-util-text-search'
import type { EnterprisePlugin, EnterprisePluginDistribution } from '../types.ts'
import { countText } from './presentation.ts'
import type { EnterpriseMarketState, MarketBundleInfo } from './market-store.ts'
import type { EnterprisePolicyState } from './policy-controller.ts'
import css from './EnterpriseMarketTab.module.css'

/** Number of plugin cards rendered per page in the market list. */
const MARKET_PAGE_SIZE = 20

/** Policy and installed-bundle state the tab reads, plus its refresh action. */
export interface EnterpriseMarketInjected {
  readonly hooks: {
    /** Latest deployment policy read. */
    readonly policy: HostObservable<EnterprisePolicyState>
    /** Latest installed-bundle read. */
    readonly bundles: HostObservable<EnterpriseMarketState>
  }
  /** Read the policy and installed bundles when the tab opens. */
  readonly ensure: () => Promise<void>
  /** Read both again. */
  readonly refresh: () => Promise<void>
}

/** Composed enterprise-market tab props. */
export type EnterpriseMarketTabProps =
  PropsRuntime<'plugins.tab'>
  & PropsLocale<'settings.enterprise'>
  & InjectFace<EnterpriseMarketInjected>

type Translate = EnterpriseMarketTabProps['t']

/** @param name - package name. @returns the submitted library kind, when the package belongs to one. */
function packageKind(name: string): 'expert' | 'mcp' | 'skill' | undefined {
  if (name.startsWith('@experts/')) return 'expert'
  if (name.startsWith('@mcp/')) return 'mcp'
  if (name.startsWith('@skills/')) return 'skill'
  return undefined
}

/** @param kind - library package kind. @param t - localized copy. @returns its display label. */
function packageKindLabel(kind: 'expert' | 'mcp' | 'skill', t: Translate): string {
  switch (kind) {
    case 'expert': return t('marketTypeExpert')
    case 'mcp': return t('marketTypeMcp')
    case 'skill': return t('marketTypeSkill')
  }
}

/** @param distribution - administrator-assigned level. @param t - localized copy. @returns its label. */
function distributionLabel(distribution: EnterprisePluginDistribution, t: Translate): string {
  switch (distribution) {
    case 'REQUIRED': return t('pluginRequired')
    case 'RECOMMENDED': return t('pluginRecommended')
    case 'OPTIONAL': return t('pluginOptional')
  }
}

/** Installed-bundle facts used by one card and its detail dialog. */
interface InstalledSummary {
  readonly installed: boolean
  readonly enabled: boolean
  readonly version: string
  readonly update: 'registry' | 'git' | undefined
}

/** @param bundle - installed bundle facts for the package, when the Host reported any. @returns the card summary. */
function installedSummary(bundle: MarketBundleInfo | undefined): InstalledSummary | undefined {
  return bundle === undefined ? undefined : {
    installed: bundle.installed,
    enabled: bundle.enabled,
    version: bundle.version ?? '',
    update: bundle.update,
  }
}

/** @param installed - installed bundle facts, when known. @param t - localized copy. @returns the installation-state label. */
function marketStateLabel(installed: InstalledSummary | undefined, t: Translate): string {
  if (installed?.installed !== true) return t('marketAvailable')
  return installed.enabled ? t('marketEnabled') : t('pluginDisabled')
}

/** @param distribution - administrator-assigned level. @returns the tag tone that marks the level. */
function distributionTone(distribution: EnterprisePluginDistribution): 'info' | 'success' | 'neutral' {
  switch (distribution) {
    case 'REQUIRED': return 'info'
    case 'RECOMMENDED': return 'success'
    case 'OPTIONAL': return 'neutral'
  }
}

/** Distribution-level tag shared by the card and detail dialog. */
function DistributionTag({ distribution, t }: {
  readonly distribution: EnterprisePluginDistribution
  readonly t: Translate
}): ReactNode {
  return <Tag tone={distributionTone(distribution)}>{distributionLabel(distribution, t)}</Tag>
}

/** The card's install-state actions: Install, Update, Manage, and Uninstall. */
function CardActions({ plugin, installed, t, updatePackage, openPackage, install, uninstall }: {
  readonly plugin: EnterprisePlugin
  readonly installed: InstalledSummary | undefined
  readonly t: Translate
  readonly updatePackage: EnterpriseMarketTabProps['updatePackage']
  readonly openPackage: EnterpriseMarketTabProps['openPackage']
  readonly install: EnterpriseMarketTabProps['install']
  readonly uninstall: EnterpriseMarketTabProps['uninstall']
}): ReactNode {
  const update = useCallback((): void => { updatePackage(plugin.name) }, [plugin.name, updatePackage])
  const open = useCallback((): void => { openPackage(plugin.name) }, [openPackage, plugin.name])
  const installPlugin = useCallback((): void => {
    install({ spec: plugin.spec, title: plugin.title, version: plugin.version })
  }, [install, plugin.spec, plugin.title, plugin.version])
  const remove = useCallback((): void => { uninstall(plugin.name) }, [plugin.name, uninstall])
  if (installed?.installed === true) {
    const outdated = plugin.version !== '' && installed.version !== '' && installed.version !== plugin.version
    return (
      <>
        {outdated && installed.update !== undefined
          ? <Button variant="primary" size="sm" onClick={update}>{t('marketUpdate')}</Button>
          : <Button variant="outline" size="sm" onClick={open}>{t('marketManage')}</Button>}
        {plugin.distribution === 'REQUIRED'
          ? null
          : <Button variant="outline" size="sm" className={css.danger} onClick={remove}>{t('marketUninstall')}</Button>}
      </>
    )
  }
  return <Button variant="primary" size="sm" onClick={installPlugin}>{t('marketInstall')}</Button>
}

/** The clicked plugin's full catalog facts and installation state. */
function PluginDetailDialog({ plugin, installed, t, onClose }: {
  readonly plugin: EnterprisePlugin
  readonly installed: InstalledSummary | undefined
  readonly t: Translate
  readonly onClose: () => void
}): ReactNode {
  const kind = packageKind(plugin.name)
  return (
    <Modal
      open
      onClose={onClose}
      title={plugin.title}
      closeLabel={t('marketDetailClose')}
      className={css.detailDialog as string}
      contentClassName={css.detailContent as string}
    >
      <div className={css.detailBody} data-enterprise-plugin-detail={plugin.name}>
        <div className={css.detailIntro}>
          <span className={css.detailIcon} aria-hidden="true"><PluginArtworkDefault size={40} /></span>
          <div className={css.detailTags}>
            {kind === undefined ? null : <Tag tone="neutral">{packageKindLabel(kind, t)}</Tag>}
            <DistributionTag distribution={plugin.distribution} t={t} />
            {plugin.distribution === 'REQUIRED' ? <Tag tone="neutral">{t('pluginLocked')}</Tag> : null}
            {installed?.installed === true ? <Tag tone="success">{t('marketInstalled')}</Tag> : null}
          </div>
        </div>
        {plugin.description === '' ? null : <p className={css.detailDescription}>{plugin.description}</p>}
        <dl className={css.facts}>
          <div>
            <dt>{t('marketFactPackage')}</dt>
            <dd><code>{plugin.name}</code></dd>
          </div>
          {plugin.version === '' ? null : (
            <div>
              <dt>{t('marketFactVersion')}</dt>
              <dd>{plugin.version}</dd>
            </div>
          )}
          <div>
            <dt>{t('marketStatus')}</dt>
            <dd>{marketStateLabel(installed, t)}</dd>
          </div>
          {installed?.installed === true && installed.version !== '' ? (
            <div>
              <dt>{t('currentVersion')}</dt>
              <dd>{installed.version}</dd>
            </div>
          ) : null}
        </dl>
        <div className={css.stats}>
          <span>{t('marketInstalls', { count: countText(plugin.installs) })}</span>
          <span>{t('marketDownloads', { count: countText(plugin.downloads) })}</span>
          <span>{t('marketCalls', { count: countText(plugin.calls) })}</span>
        </div>
      </div>
    </Modal>
  )
}

/** One fixed-size market card showing basic facts, aggregated counts, and install-state actions. */
function PluginCard({ plugin, installed, t, updatePackage, openPackage, install, uninstall, onOpen }: {
  readonly plugin: EnterprisePlugin
  readonly installed: InstalledSummary | undefined
  readonly t: Translate
  readonly updatePackage: EnterpriseMarketTabProps['updatePackage']
  readonly openPackage: EnterpriseMarketTabProps['openPackage']
  readonly install: EnterpriseMarketTabProps['install']
  readonly uninstall: EnterpriseMarketTabProps['uninstall']
  readonly onOpen: (name: string) => void
}): ReactNode {
  const kind = packageKind(plugin.name)
  const open = useCallback((): void => { onOpen(plugin.name) }, [onOpen, plugin.name])
  return (
    <li className={css.card} data-enterprise-plugin={plugin.name}>
      <div className={css.cardHead}>
        <span className={css.icon} aria-hidden="true"><PluginArtworkDefault size={32} /></span>
        <div className={css.cardMain}>
          <div className={css.titleRow}>
            <button
              type="button"
              className={css.cardOpen}
              aria-label={t('marketOpenDetail', { name: plugin.title })}
              aria-haspopup="dialog"
              onClick={open}
            >
              {plugin.title}
            </button>
          </div>
          <span className={css.version}>
            {plugin.version === '' ? plugin.name : `${plugin.name} · ${plugin.version}`}
          </span>
        </div>
        <IconChevronRightOutlineRegular className={css.chevron} size={14} aria-hidden="true" />
      </div>
      <div className={css.tags}>
        {kind === undefined ? null : <Tag tone="neutral">{packageKindLabel(kind, t)}</Tag>}
        <DistributionTag distribution={plugin.distribution} t={t} />
      </div>
      <span className={css.description}>{plugin.description}</span>
      <div className={css.cardMeta}>
        <div className={css.stats}>
          <span>{t('marketDownloads', { count: countText(plugin.downloads) })}</span>
          <span>{t('marketCalls', { count: countText(plugin.calls) })}</span>
        </div>
        <span className={css.footNote}>{marketStateLabel(installed, t)}</span>
      </div>
      <div className={css.cardActions}>
        <CardActions plugin={plugin} installed={installed} t={t} updatePackage={updatePackage}
          openPackage={openPackage} install={install} uninstall={uninstall} />
      </div>
    </li>
  )
}

/**
 * Render the enterprise market: approved plugins as cards, external import, and policy/bundle state.
 * @param props - the Plugins page tab props, localized copy, and injected state.
 * @returns the tab content.
 */
export function EnterpriseMarketTab(props: EnterpriseMarketTabProps): ReactNode {
  const { t } = props
  const policy = props.usePolicy(snapshot => snapshot)
  const bundles = props.useBundles(snapshot => snapshot)
  useEffect(() => { void props.ensure() }, [props.ensure])

  const plugins = policy.policy?.plugins ?? []
  const [query, setQuery] = useState('')
  const [visibleCount, setVisibleCount] = useState(MARKET_PAGE_SIZE)
  const [detailName, setDetailName] = useState<string | null>(null)
  const index = useMemo(() => new TextSearchIndex(plugins, (plugin) => {
    const kind = packageKind(plugin.name)
    return {
      fuzzy: [
        plugin.name,
        plugin.title,
        distributionLabel(plugin.distribution, t),
        ...(kind === undefined ? [] : [packageKindLabel(kind, t)]),
      ],
      substring: [plugin.description],
    }
  }), [plugins, t])
  const filteredPlugins = useMemo(() => index.search(query), [index, query])
  const shownPlugins = filteredPlugins.slice(0, visibleCount)
  const detailPlugin = detailName === null ? undefined : plugins.find(plugin => plugin.name === detailName)
  const editQuery = useCallback((event: ChangeEvent<HTMLInputElement>): void => {
    setQuery(event.currentTarget.value)
    setVisibleCount(MARKET_PAGE_SIZE)
  }, [])
  const showMore = useCallback((): void => {
    setVisibleCount(count => count + MARKET_PAGE_SIZE)
  }, [])
  const openInstall = useCallback((): void => { props.openInstall() }, [props.openInstall])
  const refresh = useCallback((): void => { void props.refresh() }, [props.refresh])
  const openDetail = useCallback((name: string): void => { setDetailName(name) }, [])
  const closeDetail = useCallback((): void => { setDetailName(null) }, [])
  return (
    <div className={css.page} data-enterprise-market>
      <div className={css.head}>
        <div>
          <h2 className={css.title}>{t('marketTab')}</h2>
          <p className={css.intro}>{t('marketTabIntro')}</p>
        </div>
        <div className={css.actions}>
          <Button variant="outline" size="sm" icon={<IconDownloadOutlineRegular size={13} />}
            onClick={openInstall}>
            {t('externalImport')}
          </Button>
          <Button variant="outline" size="sm" icon={<IconRefreshOutlineRegular size={13} />}
            disabled={policy.refreshing} onClick={refresh}>
            {t('marketRefresh')}
          </Button>
        </div>
      </div>
      <p className={css.note}>{t('externalImportHint')}</p>
      {policy.status === 'idle' || (policy.status === 'loading' && policy.policy === undefined)
        ? <p className={css.status} role="status"><StateDot state="ongoing" />{t('marketLoading')}</p>
        : null}
      {policy.status === 'unavailable'
        ? (
          <div className={css.empty} role="status">
            <span>{t('marketUnavailable')}</span>
            <Button variant="outline" size="sm" onClick={refresh}>{t('retry')}</Button>
          </div>
        )
        : null}
      {policy.policy !== undefined && plugins.length === 0
        ? <p className={css.empty}>{t('marketEmpty')}</p>
        : null}
      {plugins.length === 0 ? null : (
        <div className={css.toolbar}>
          <Input
            type="search"
            className={css.search as string}
            icon={<IconSearchOutlineRegular size={14} />}
            placeholder={t('marketSearch')}
            aria-label={t('marketSearch')}
            value={query}
            onChange={editQuery}
          />
        </div>
      )}
      {plugins.length > 0 && filteredPlugins.length === 0
        ? <p className={css.empty}>{t('marketSearchEmpty')}</p>
        : null}
      {shownPlugins.length === 0 ? null : (
        <ul className={css.cards}>
          {shownPlugins.map(plugin => (
            <PluginCard
              key={plugin.name}
              plugin={plugin}
              installed={installedSummary(bundles.bundles[plugin.name])}
              t={t}
              updatePackage={props.updatePackage}
              openPackage={props.openPackage}
              install={props.install}
              uninstall={props.uninstall}
              onOpen={openDetail}
            />
          ))}
        </ul>
      )}
      {shownPlugins.length < filteredPlugins.length
        ? (
          <div className={css.moreRow}>
            <Button variant="outline" size="sm" onClick={showMore}>{t('marketMore')}</Button>
          </div>
        )
        : null}
      {detailPlugin === undefined ? null : (
        <PluginDetailDialog
          key={detailPlugin.name}
          plugin={detailPlugin}
          installed={installedSummary(bundles.bundles[detailPlugin.name])}
          t={t}
          onClose={closeDetail}
        />
      )}
    </div>
  )
}
