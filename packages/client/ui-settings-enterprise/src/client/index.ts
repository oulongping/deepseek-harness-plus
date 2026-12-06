/**
 * The enterprise settings page, browser half. It registers one
 * `settings.section` entry and its navigation icon; the page reads the Host
 * policy route and changes no deployment state itself.
 */

// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@deepseek-ai/dsh-client-locale/client'
// Type-only: the settings slots and their Icon owner props.
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
// Type-only: the slot renderer contract used by this package's components.
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
// Type-only: the remote Context merge and the forwarded plugin-manager event.
import type {} from '@deepseek-ai/dsh-api-remotes/client'
// Type-only: the Plugins page tab contract.
import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import type { Context } from '@deepseek-ai/cordis'
// Type-only: declares the shell.overlay slot.
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import { ComplianceBanner, type ComplianceBannerInjected } from './ComplianceBanner.tsx'
import { EnterpriseIcon } from './EnterpriseIcon.tsx'
import { EnterpriseMarketTab, type EnterpriseMarketInjected } from './EnterpriseMarketTab.tsx'
import { EnterpriseSection, type EnterpriseSectionInjected } from './EnterpriseSection.tsx'
import { EnterpriseStatusNotice, type EnterpriseStatusNoticeInjected } from './EnterpriseStatusNotice.tsx'
import { EnterpriseMarketController } from './market-store.ts'
import { EnterprisePolicyController } from './policy-controller.ts'
import { en, ja, es, fr, de, ru, pt, zh, type EnterpriseLocaleKey } from './locales.ts'

export type { EnterprisePolicyState } from './policy-controller.ts'
export type { EnterpriseSectionInjected, EnterpriseSectionProps } from './EnterpriseSection.tsx'
export type { EnterpriseMarketInjected, EnterpriseMarketTabProps } from './EnterpriseMarketTab.tsx'
export type { EnterpriseLocaleKey } from './locales.ts'

/** Deployment policy facts other browser surfaces read without opening this page. */
export interface EnterpriseDeploymentService {
  /** Latest policy read state, subscribed like any settings hook. */
  readonly policy: EnterprisePolicyController['state']
  /**
   * Read the policy when this page holds no snapshot yet.
   * @returns fulfillment after the attempt settles; the outcome is visible in {@link policy}.
   */
  ensure(): Promise<void>
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Enterprise deployment policy supplied by a private deployment bundle. */
    enterpriseDeployment: EnterpriseDeploymentService
  }
}

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Enterprise settings page copy. */
    'settings.enterprise': EnterpriseLocaleKey
  }
}

/** Dictionary namespace owned by this plugin. */
export const NS = 'settings.enterprise'

/** Required services (cordis fiber inject). The plugin manager is read lazily because a deployment may omit the Plugins page. */
export const inject = ['slots', 'locale', 'remote']

/**
 * Mount the enterprise settings page and its navigation icon.
 * @param ctx - the browser plugin context.
 */
export function apply(ctx: Context): void {
  const t = ctx.locale.bind(NS)
  ctx.effect(() => ctx.locale.register(NS, { en, zh, ja, es, fr, de, ru, pt }), 'ui-settings-enterprise: dictionaries')
  const controller = new EnterprisePolicyController({
    base: () => document.baseURI,
    fetch: (input, init) => fetch(input, init),
  })
  ctx.effect(() => () => { controller.dispose() }, 'ui-settings-enterprise: policy reads')
  ctx.provide('enterpriseDeployment', {
    policy: controller.state,
    ensure: async () => {
      if (controller.state.getSnapshot().policy === undefined) await controller.load(false)
    },
  })
  const market = new EnterpriseMarketController(async () => {
    const manager = ctx.get('remote.pluginManager') as typeof ctx.remote.pluginManager | undefined
    if (manager === undefined) throw new Error('ui-settings-enterprise: the Plugins page is not mounted')
    const answer = await manager.listBundles()
    if (!answer.ok) throw new Error(answer.error.message)
    return answer.value
  })
  ctx.effect(() => () => { market.dispose() }, 'ui-settings-enterprise: market reads')
  ctx.effect(() => {
    const changed = ctx.remote.$on('plugin-manager/changed', () => { void market.refresh() })
    const reset = ctx.on('connection/reset', () => { void market.refresh() })
    return () => {
      changed()
      reset()
    }
  }, 'ui-settings-enterprise: market invalidations')
  const ensureMarket = async (): Promise<void> => {
    const state = controller.state.getSnapshot()
    if (state.policy === undefined && !state.refreshing) await controller.load(false)
    market.ensure()
  }
  const refreshMarket = async (): Promise<void> => {
    await controller.load(true)
    await market.refresh()
  }
  ctx.slots.inject('plugins.tab', () => ctx.slots.register({
    name: 'plugins.tab',
    id: 'enterprise-market',
    order: -1,
    label: () => t('marketTab'),
    locale: NS,
    inject: (): EnterpriseMarketInjected => ({
      hooks: { policy: controller.state, bundles: market.state },
      ensure: ensureMarket,
      refresh: refreshMarket,
    }),
  }, EnterpriseMarketTab))
  const operations: EnterpriseSectionInjected = {
    hooks: { policy: controller.state },
    reload: refresh => controller.load(refresh),
  }
  const compliance: ComplianceBannerInjected = { hooks: { policy: controller.state } }
  const ensurePolicy = async (): Promise<void> => {
    const state = controller.state.getSnapshot()
    if (state.policy === undefined && !state.refreshing) await controller.load(false)
  }
  ctx.slots.inject('settings.notice', () => ctx.slots.register({
    name: 'settings.notice',
    locale: NS,
    inject: (): EnterpriseStatusNoticeInjected => ({ hooks: { policy: controller.state }, ensure: ensurePolicy }),
  }, EnterpriseStatusNotice))
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay', id: 'enterprise-compliance', locale: NS, inject: () => compliance,
  }, ComplianceBanner))
  ctx.slots.inject('settings.section', () => {
    const section = ctx.slots.register({
      name: 'settings.section',
      id: 'enterprise',
      order: 12,
      label: () => t('nav'),
      locale: NS,
      inject: () => operations,
    }, EnterpriseSection)
    const icon = ctx.slots.register({
      name: 'settings.section.icon',
      id: 'enterprise',
    }, EnterpriseIcon)
    return () => {
      icon()
      section()
    }
  })
}
