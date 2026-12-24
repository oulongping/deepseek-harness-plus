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
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { ModelSignInService } from '@deepseek-ai/dsh-client-ui-conversation/client'
// Type-only: the Model catalog service this bundle provides to the Models page.
import type { DeploymentModelsService } from '@deepseek-ai/dsh-client-ui-settings-models/client'
// Type-only: declares the shell.overlay slot.
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import { ComplianceBanner, type ComplianceBannerInjected } from './ComplianceBanner.tsx'
import { EnterpriseAccountMenu, type EnterpriseAccountMenuInjected } from './EnterpriseAccountMenu.tsx'
import { EnterpriseSubmitAction, type EnterpriseSubmitInjected } from './EnterpriseSubmitAction.tsx'
import { EnterpriseSubmissionBadge } from './EnterpriseSubmissionBadge.tsx'
import type { EnterpriseSubmissionInjected } from './submission-injected.ts'
import { EnterpriseSubmissionController } from './submission-store.ts'
import type { PluginSubmissionRecord } from '../types.ts'
import {
  AccountDeviceIcon, DiagnosticsIcon, EnterpriseIcon, UpdateIcon, UsageIcon,
} from './EnterpriseIcon.tsx'
import { EnterpriseMarketTab, type EnterpriseMarketInjected } from './EnterpriseMarketTab.tsx'
import { EnterpriseConflictBadge, EnterpriseConflictSection } from './EnterpriseConflict.tsx'
import type { EnterpriseConflictInjected } from './conflict-injected.ts'
import { EnterpriseLocalCapabilitiesController, readLocalCapabilities } from './local-capabilities-store.ts'
import {
  EnterpriseSection, type EnterpriseSectionInjected, type EnterpriseSettingsView,
} from './EnterpriseSection.tsx'
import { EnterpriseStatusNotice, type EnterpriseStatusNoticeInjected } from './EnterpriseStatusNotice.tsx'
import { UpdateReleaseNotes, type UpdateReleaseNotesInjected } from './UpdateReleaseNotes.tsx'
import { EnterpriseMarketController } from './market-store.ts'
import { EnterprisePolicyController } from './policy-controller.ts'
import { en, ja, es, fr, de, ru, pt, zh, type EnterpriseLocaleKey } from './locales.ts'

export type { EnterprisePolicyState } from './policy-controller.ts'
export type { EnterpriseSectionInjected, EnterpriseSectionProps, EnterpriseSettingsView } from './EnterpriseSection.tsx'
export type { EnterpriseMarketInjected, EnterpriseMarketTabProps } from './EnterpriseMarketTab.tsx'
export type { EnterpriseLocaleKey } from './locales.ts'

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

/** Optional Desktop bridge for private-deployment authentication. */
interface DesktopPrivateAuthCarrier {
  readonly protocolVersion?: number
  readonly privateAuth?: {
    signIn(): Promise<boolean>
    signOut(): Promise<boolean>
    /** Observe the sign-in window's outcome; absent on an older shell. */
    onSettled?(this: void, listener: (signedIn: boolean) => void): () => void
    /** Observe a completed deployment sign-out; absent on an older shell. */
    onSignedOut?(this: void, listener: () => void): () => void
  }
  readonly updates?: {
    status(): Promise<DesktopShellUpdateState>
    open(): Promise<void>
    subscribe(listener: (state: DesktopShellUpdateState) => void): () => void
  }
}

/** Update presentation fields the sidebar uses to yield to the shell's own indicator. */
interface DesktopShellUpdateState {
  readonly phase: string
  readonly configurationError?: unknown
}

/** Browser re-read interval of the Host policy cache for the sidebar summary. */
const POLICY_REFRESH_INTERVAL_MS = 60_000
/** First delay before retrying a policy read that settled unavailable. */
const POLICY_RETRY_INITIAL_MS = 1_000
/** Upper bound of one policy retry delay. */
const POLICY_RETRY_MAX_MS = 16_000
/** Maximum automatic policy retries after an unavailable read. */
const POLICY_RETRY_LIMIT = 5

/**
 * Mount the enterprise settings page and its navigation icon.
 * @param ctx - the browser plugin context.
 */
export function apply(ctx: Context): void {
  const t = ctx.locale.bind(NS)
  const desktopCarrier = (globalThis as typeof globalThis & { dshDesktop?: DesktopPrivateAuthCarrier })
    .dshDesktop
  const desktopAuth = desktopCarrier?.privateAuth
  const desktopUpdates = desktopCarrier?.protocolVersion === 1 ? desktopCarrier.updates : undefined
  const shellUpdateActive = createSnapshotStore(false)
  if (desktopUpdates !== undefined) {
    ctx.effect(() => {
      let live = true
      let received = false
      const setActive = (state: DesktopShellUpdateState): void => {
        if (live) shellUpdateActive.set(state.phase !== 'idle' || state.configurationError !== undefined)
      }
      const unsubscribe = desktopUpdates.subscribe((state) => {
        received = true
        setActive(state)
      })
      void desktopUpdates.status().then((state) => {
        if (!received) setActive(state)
      }, () => {
        if (!received && live) shellUpdateActive.set(true)
      })
      return () => {
        live = false
        unsubscribe()
      }
    }, 'ui-settings-enterprise: desktop update state')
  }
  ctx.effect(() => ctx.locale.register(NS, { en, zh, ja, es, fr, de, ru, pt }), 'ui-settings-enterprise: dictionaries')
  const controller = new EnterprisePolicyController({
    base: () => document.baseURI,
    fetch: (input, init) => fetch(input, init),
  })
  let policyRetryTimer: number | undefined
  let policyRetryAttempt = 0
  let policyDisposed = false
  const clearPolicyRetry = (): void => {
    if (policyRetryTimer === undefined) return
    window.clearTimeout(policyRetryTimer)
    policyRetryTimer = undefined
  }
  function settlePolicyLoad(): void {
    const state = controller.state.getSnapshot()
    if (state.policy !== undefined) {
      policyRetryAttempt = 0
      clearPolicyRetry()
      return
    }
    if (state.status !== 'unavailable' || state.refreshing || policyRetryTimer !== undefined) return
    if (policyRetryAttempt >= POLICY_RETRY_LIMIT) return
    const delay = Math.min(POLICY_RETRY_INITIAL_MS * 2 ** policyRetryAttempt, POLICY_RETRY_MAX_MS)
    policyRetryAttempt += 1
    policyRetryTimer = window.setTimeout(() => {
      policyRetryTimer = undefined
      if (policyDisposed) return
      const next = controller.state.getSnapshot()
      if (next.policy !== undefined || next.status !== 'unavailable' || next.refreshing) return
      void loadPolicy(false, false).catch(() => undefined)
    }, delay)
  }
  async function loadPolicy(refresh: boolean, resetRetry: boolean = refresh): Promise<void> {
    if (resetRetry) {
      policyRetryAttempt = 0
      clearPolicyRetry()
    }
    try {
      await controller.load(refresh)
    } finally {
      if (!policyDisposed) settlePolicyLoad()
    }
  }
  ctx.effect(() => () => {
    policyDisposed = true
    clearPolicyRetry()
    controller.dispose()
  }, 'ui-settings-enterprise: policy reads')
  // The Host refreshes deployment policy on its own timer; re-read its cache so the
  // sidebar summary reflects newly published versions without opening Settings.
  ctx.effect(() => {
    const refresh = (retryUnavailable: boolean): void => {
      if (document.visibilityState === 'hidden') return
      const state = controller.state.getSnapshot()
      if (state.refreshing) return
      if (state.policy === undefined) {
        if (!retryUnavailable || state.status !== 'unavailable') return
        void loadPolicy(false, true).catch(() => undefined)
        return
      }
      void loadPolicy(false, false).catch(() => undefined)
    }
    const onFocus = (): void => { refresh(true) }
    const timer = window.setInterval(() => { refresh(false) }, POLICY_REFRESH_INTERVAL_MS)
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, 'ui-settings-enterprise: policy refresh timer')
  // The Models page lists the published catalog and refuses local additions
  // through this service; the page itself knows no deployment vocabulary.
  const deployment: DeploymentModelsService = {
    policy: controller.state,
    ensure: async () => {
      if (controller.state.getSnapshot().policy === undefined) await loadPolicy(false)
    },
  }
  ctx.provide('deploymentModels', deployment)
  // Model work needs the deployment session, so the composer holds a message
  // until sign-in succeeds. The Desktop shell reports the window's outcome in
  // place; a browser deployment completes sign-in by leaving this document.
  const modelSignIn: ModelSignInService = {
    required: () => {
      const state = controller.state.getSnapshot()
      if (state.authorizationDenied) return false
      return state.policy === undefined && state.status === 'unavailable'
    },
    request: async () => {
      if (!modelSignIn.required()) return true
      const bridge = desktopAuth
      const onSettled = bridge?.onSettled
      if (bridge === undefined || onSettled === undefined) {
        window.location.assign(new URL('auth/login', document.baseURI).href)
        return false
      }
      let off = (): void => {}
      const settled = new Promise<boolean>((resolve) => {
        off = onSettled((signedIn) => { off(); resolve(signedIn) })
      })
      const opened = await bridge.signIn().catch(() => false)
      if (!opened) {
        off()
        return false
      }
      if (!await settled) return false
      await loadPolicy(true).catch(() => undefined)
      return true
    },
  }
  ctx.provide('modelSignIn', modelSignIn)
  const onSignInSettled = desktopAuth?.onSettled
  if (onSignInSettled !== undefined) {
    ctx.effect(() => onSignInSettled((signedIn) => {
      if (signedIn) void loadPolicy(true).catch(() => undefined)
    }), 'ui-settings-enterprise: policy refresh after sign-in')
  }
  const onSignedOut = desktopAuth?.onSignedOut
  if (onSignedOut !== undefined) {
    ctx.effect(() => onSignedOut(() => {
      // The workspace stays; only the deployment identity goes away.
      policyRetryAttempt = 0
      clearPolicyRetry()
      controller.reset()
      void controller.load(false).catch(() => undefined)
    }), 'ui-settings-enterprise: signed-out state')
  }
  const market = new EnterpriseMarketController(async () => {
    const manager = ctx.get('remote.pluginManager') as typeof ctx.remote.pluginManager | undefined
    if (manager === undefined) throw new Error('ui-settings-enterprise: the Plugins page is not mounted')
    const answer = await manager.listBundles({})
    if (!answer.ok) throw new Error(answer.error.message)
    return answer.value
  })
  ctx.effect(() => () => { market.dispose() }, 'ui-settings-enterprise: market reads')
  const local = new EnterpriseLocalCapabilitiesController(async () => {
    const response = await fetch(new URL('api/enterprise/local-capabilities', document.baseURI), {
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { accept: 'application/json' },
    })
    if (!response.ok) {
      await response.body?.cancel()
      throw new Error(`ui-settings-enterprise: local capability read failed with HTTP ${String(response.status)}`)
    }
    const packages = readLocalCapabilities(await response.json())
    if (packages === undefined) throw new Error('ui-settings-enterprise: local capability response is invalid')
    return packages
  })
  ctx.effect(() => () => { local.dispose() }, 'ui-settings-enterprise: local capability reads')
  const submissions = new EnterpriseSubmissionController(async () => {
    const url = new URL('api/enterprise/plugin-submissions/status', document.baseURI)
    const response = await fetch(url, {
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { accept: 'application/json' },
    })
    if (!response.ok) {
      await response.body?.cancel()
      throw new Error(`ui-settings-enterprise: submission status read failed with HTTP ${String(response.status)}`)
    }
    return await response.json() as readonly PluginSubmissionRecord[]
  })
  ctx.effect(() => () => { submissions.dispose() }, 'ui-settings-enterprise: submission reads')
  const refreshSubmissions = (): void => {
    if (submissions.state.getSnapshot().status !== 'idle') void submissions.refresh()
  }
  ctx.effect(() => {
    const changed = ctx.remote.$on('plugin-manager/changed', () => {
      void market.refresh()
      void local.refresh()
      refreshSubmissions()
    })
    const reset = ctx.on('connection/reset', () => {
      void market.refresh()
      void local.refresh()
      refreshSubmissions()
    })
    return () => {
      changed()
      reset()
    }
  }, 'ui-settings-enterprise: market invalidations')
  const submissionFace: EnterpriseSubmissionInjected = {
    hooks: { submissions: submissions.state },
    ensureSubmissions: () => { submissions.ensure() },
  }
  const ensureMarket = async (): Promise<void> => {
    const state = controller.state.getSnapshot()
    if (state.policy === undefined && !state.refreshing) await loadPolicy(false)
    market.ensure()
    void local.refresh()
  }
  const refreshMarket = async (): Promise<void> => {
    await loadPolicy(true)
    await Promise.all([market.refresh(), local.refresh()])
  }
  ctx.slots.inject('plugins.tab', () => ctx.slots.register({
    name: 'plugins.tab',
    id: 'enterprise-market',
    order: -1,
    label: () => t('marketTab'),
    locale: NS,
    inject: (): EnterpriseMarketInjected => ({
      hooks: { policy: controller.state, bundles: market.state, local: local.state },
      ensure: ensureMarket,
      refresh: refreshMarket,
    }),
  }, EnterpriseMarketTab))
  const conflictFace: EnterpriseConflictInjected = {
    hooks: { local: local.state },
    ensureLocal: () => { local.ensure() },
  }
  ctx.slots.inject('plugins.card.badge', () => ctx.slots.register({
    name: 'plugins.card.badge',
    id: 'enterprise-submission-badge',
    locale: NS,
    inject: (): EnterpriseSubmissionInjected => submissionFace,
  }, EnterpriseSubmissionBadge))
  ctx.slots.inject('plugins.card.badge', () => ctx.slots.register({
    name: 'plugins.card.badge',
    id: 'enterprise-local-conflict',
    locale: NS,
    inject: (): EnterpriseConflictInjected => conflictFace,
  }, EnterpriseConflictBadge))
  ctx.slots.inject('plugins.detail.badge', () => ctx.slots.register({
    name: 'plugins.detail.badge',
    id: 'enterprise-submission-badge',
    locale: NS,
    inject: (): EnterpriseSubmissionInjected => submissionFace,
  }, EnterpriseSubmissionBadge))
  ctx.slots.inject('plugins.detail.badge', () => ctx.slots.register({
    name: 'plugins.detail.badge',
    id: 'enterprise-local-conflict',
    locale: NS,
    inject: (): EnterpriseConflictInjected => conflictFace,
  }, EnterpriseConflictBadge))
  ctx.slots.inject('plugins.detail.section', () => ctx.slots.register({
    name: 'plugins.detail.section',
    id: 'enterprise-local-conflict',
    locale: NS,
    inject: (): EnterpriseConflictInjected => conflictFace,
  }, EnterpriseConflictSection))
  ctx.slots.inject('plugins.detail.actions', () => ctx.slots.register({
    name: 'plugins.detail.actions',
    id: 'enterprise-submit',
    locale: NS,
    inject: (): EnterpriseSubmitInjected => ({
      ...submissionFace,
      submit: async (packageName) => {
        const url = new URL('api/enterprise/plugin-submissions', document.baseURI)
        url.searchParams.set('name', packageName)
        const response = await fetch(url, {
          cache: 'no-store',
          credentials: 'same-origin',
          headers: { accept: 'application/json' },
        })
        if (response.ok) {
          await response.body?.cancel()
          await submissions.refresh()
          return
        }
        const body: unknown = await response.json().catch(() => undefined)
        const message = typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string'
          ? body.error
          : t('submitFailedStatus', { status: String(response.status) })
        throw new Error(message)
      },
    }),
  }, EnterpriseSubmitAction))
  const signIn = async (): Promise<void> => {
    if (desktopAuth !== undefined && await desktopAuth.signIn()) return
    window.location.assign(new URL('auth/login', document.baseURI).href)
  }
  const signOut = async (): Promise<void> => {
    if (desktopAuth !== undefined && await desktopAuth.signOut()) return
    // The Host answers with the browser destination because a fetch that handles
    // redirects manually cannot read the Location header.
    const response = await fetch(new URL('auth/logout', document.baseURI), {
      method: 'POST',
      credentials: 'same-origin',
      headers: { accept: 'application/json' },
    })
    if (!response.ok) {
      await response.body?.cancel()
      throw new Error(`ui-settings-enterprise: sign-out failed with HTTP ${String(response.status)}`)
    }
    const answer: unknown = await response.json()
    const location = typeof answer === 'object' && answer !== null && 'location' in answer
      && typeof answer.location === 'string' && answer.location.length > 0
      ? answer.location
      : '/'
    window.location.assign(new URL(location, document.baseURI).href)
  }
  const uploadDiagnostics = async (): Promise<void> => {
    const response = await fetch(new URL('api/enterprise/diagnostics', document.baseURI), {
      method: 'POST',
      credentials: 'same-origin',
      headers: { accept: 'application/json' },
    })
    if (!response.ok) {
      await response.body?.cancel()
      throw new Error(`ui-settings-enterprise: diagnostics upload failed with HTTP ${String(response.status)}`)
    }
    await response.body?.cancel()
  }
  const operations = (view: EnterpriseSettingsView): EnterpriseSectionInjected => ({
    hooks: { policy: controller.state },
    view,
    reload: refresh => loadPolicy(refresh, true),
    signIn,
    signOut,
    uploadDiagnostics,
  })
  const openUpdate = desktopUpdates === undefined ? undefined : (): void => { void desktopUpdates.open() }
  ctx.slots.inject('settings.launcher', () => ctx.slots.register({
    name: 'settings.launcher',
    locale: NS,
    inject: (): EnterpriseAccountMenuInjected => ({
      hooks: { policy: controller.state, shellUpdateActive },
      signIn,
      signOut,
      ...(openUpdate === undefined ? {} : { openUpdate }),
    }),
  }, EnterpriseAccountMenu))
  const compliance: ComplianceBannerInjected = { hooks: { policy: controller.state } }
  const ensurePolicy = async (): Promise<void> => {
    const state = controller.state.getSnapshot()
    if (state.policy === undefined && !state.refreshing) await loadPolicy(false, true)
  }
  ctx.slots.inject('settings.notice', () => ctx.slots.register({
    name: 'settings.notice',
    locale: NS,
    inject: (): EnterpriseStatusNoticeInjected => ({ hooks: { policy: controller.state }, ensure: ensurePolicy }),
  }, EnterpriseStatusNotice))
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay', id: 'enterprise-compliance', locale: NS, inject: () => compliance,
  }, ComplianceBanner))
  const releaseNotes: UpdateReleaseNotesInjected = {
    hooks: { policy: controller.state },
    desktop: (globalThis as typeof globalThis & { dshDesktop?: unknown }).dshDesktop !== undefined,
    ensure: ensurePolicy,
  }
  ctx.slots.inject('main.overlay', () => ctx.slots.register({
    name: 'main.overlay', id: 'enterprise-update-release-notes', locale: NS, inject: () => releaseNotes,
  }, UpdateReleaseNotes))
  // The page list is shared by two independent injections: the settings shell declares
  // `settings.section` and `settings.section.icon` through different registrations, so binding
  // both to one declaration loses the icons whenever only the first is live.
  const pages: readonly {
    readonly id: string
    readonly order: number
    readonly view: EnterpriseSettingsView
    readonly label: EnterpriseLocaleKey
    readonly icon: typeof EnterpriseIcon
  }[] = [
    { id: 'account-device', order: 21, view: 'account', label: 'accountNav', icon: AccountDeviceIcon },
    { id: 'enterprise-policy', order: 22, view: 'policy', label: 'policyNav', icon: EnterpriseIcon },
    { id: 'enterprise-usage', order: 23, view: 'usage', label: 'usageNav', icon: UsageIcon },
    { id: 'enterprise-update', order: 24, view: 'update', label: 'updateNav', icon: UpdateIcon },
    { id: 'enterprise-diagnostics', order: 26, view: 'diagnostics', label: 'diagnosticsNav', icon: DiagnosticsIcon },
  ]
  ctx.slots.inject('settings.section', () => {
    const disposers = pages.map(page => ctx.slots.register({
      name: 'settings.section',
      id: page.id,
      order: page.order,
      label: () => t(page.label),
      locale: NS,
      inject: () => operations(page.view),
    }, EnterpriseSection))
    return () => {
      for (const dispose of disposers) dispose()
    }
  })
  ctx.slots.inject('settings.section.icon', () => {
    const disposers = pages.map(page => ctx.slots.register({
      name: 'settings.section.icon',
      id: page.id,
    }, page.icon))
    return () => {
      for (const dispose of disposers) dispose()
    }
  })
}
