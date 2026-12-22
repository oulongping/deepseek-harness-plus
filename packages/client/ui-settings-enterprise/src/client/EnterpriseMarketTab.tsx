/**
 * The Plugins page's enterprise-market tab: the deployment's approved plugin
 * catalog as installable cards, the profile's installed state, and one entry
 * to the page's generic external-import dialog.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/client/EnterpriseMarketTab
 */
import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type ReactNode } from 'react'
import {
  Button, IconDownloadOutlineRegular, IconRefreshOutlineRegular, IconSearchOutlineRegular,
  Input, PluginArtworkDefault, StateDot, Tag,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { TextSearchIndex } from '@deepseek-ai/dsh-util-text-search'
import type { EnterprisePlugin, EnterprisePluginDistribution } from '../types.ts'
import { countText } from './presentation.ts'
import type { EnterpriseMarketState } from './market-store.ts'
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

/** Installed-bundle facts used by one card's action area. */
interface InstalledSummary {
  readonly installed: boolean
  readonly enabled: boolean
  readonly version: string
  readonly update: 'registry' | 'git' | undefined
}

/** What one card's action area offers, resolved from the catalog entry and installed bundle. */
function CardActions({ plugin, installed, t, updatePackage, openPackage, install }: {
  readonly plugin: EnterprisePlugin
  readonly installed: InstalledSummary | undefined
  readonly t: Translate
  readonly updatePackage: EnterpriseMarketTabProps['updatePackage']
  readonly openPackage: EnterpriseMarketTabProps['openPackage']
  readonly install: EnterpriseMarketTabProps['install']
}): ReactNode {
  const update = useCallback((): void => { updatePackage(plugin.name) }, [plugin.name, updatePackage])
  const open = useCallback((): void => { openPackage(plugin.name) }, [openPackage, plugin.name])
  const installPlugin = useCallback((): void => {
    install({ spec: plugin.spec, title: plugin.title, version: plugin.version })
  }, [install, plugin.spec, plugin.title, plugin.version])

  if (installed?.installed === true) {
    const outdated = plugin.version !== '' && installed.version !== '' && installed.version !== plugin.version
    if (outdated && installed.update !== undefined) {
      return <Button size="sm" onClick={update}>{t('marketUpdate')}</Button>
    }
    if (!installed.enabled) {
      return <Button size="sm" onClick={open}>{t('marketManage')}</Button>
    }
    return (
      <>
        <Tag tone="success">{t('marketEnabled')}</Tag>
        <Button variant="outline" size="sm" onClick={open}>{t('marketManage')}</Button>
      </>
    )
  }
  return <Button size="sm" onClick={installPlugin}>{t('marketInstall')}</Button>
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
  const editQuery = useCallback((event: ChangeEvent<HTMLInputElement>): void => {
    setQuery(event.currentTarget.value)
    setVisibleCount(MARKET_PAGE_SIZE)
  }, [])
  const showMore = useCallback((): void => {
    setVisibleCount(count => count + MARKET_PAGE_SIZE)
  }, [])
  const openInstall = useCallback((): void => { props.openInstall() }, [props.openInstall])
  const refresh = useCallback((): void => { void props.refresh() }, [props.refresh])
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
          {shownPlugins.map((plugin) => {
            const bundle = bundles.bundles[plugin.name]
            const installed = bundle === undefined ? undefined : {
              installed: bundle.installed,
              enabled: bundle.enabled,
              version: bundle.version ?? '',
              update: bundle.update,
            }
            const kind = packageKind(plugin.name)
            return (
              <li key={plugin.name} className={css.card} data-enterprise-plugin={plugin.name}>
                <div className={css.cardHead}>
                  <span className={css.icon} aria-hidden="true"><PluginArtworkDefault size={32} /></span>
                  <div className={css.cardMain}>
                    <div className={css.titleRow}>
                      <span className={css.name}>{plugin.title}</span>
                      {kind === undefined ? null : <Tag tone="neutral">{packageKindLabel(kind, t)}</Tag>}
                      <Tag tone={plugin.distribution === 'REQUIRED' ? 'info' : plugin.distribution === 'RECOMMENDED' ? 'success' : 'neutral'}>
                        {distributionLabel(plugin.distribution, t)}
                      </Tag>
                      {plugin.distribution === 'REQUIRED' ? <Tag tone="neutral">{t('pluginLocked')}</Tag> : null}
                      {bundle?.installed === true ? <Tag tone="success">{t('marketInstalled')}</Tag> : null}
                    </div>
                    <span className={css.version}>{plugin.version === '' ? plugin.name : `${plugin.name} · ${plugin.version}`}</span>
                    {plugin.description !== '' ? <p className={css.description}>{plugin.description}</p> : null}
                    <span className={css.stats}>
                      <span>{t('marketInstalls', { count: countText(plugin.installs) })}</span>
                      <span>{t('marketDownloads', { count: countText(plugin.downloads) })}</span>
                      <span>{t('marketCalls', { count: countText(plugin.calls) })}</span>
                    </span>
                  </div>
                </div>
                <div className={css.cardFoot}>
                  <span className={css.footNote}>
                    {bundle?.installed === true
                      ? (bundle.enabled ? t('marketEnabled') : t('pluginDisabled'))
                      : t('marketAvailable')}
                  </span>
                  <span className={css.cardActions}>
                    <CardActions plugin={plugin} installed={installed} t={t}
                      updatePackage={props.updatePackage} openPackage={props.openPackage} install={props.install} />
                  </span>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {shownPlugins.length < filteredPlugins.length
        ? (
          <div className={css.moreRow}>
            <Button variant="outline" size="sm" onClick={showMore}>{t('marketMore')}</Button>
          </div>
        )
        : null}
    </div>
  )
}
