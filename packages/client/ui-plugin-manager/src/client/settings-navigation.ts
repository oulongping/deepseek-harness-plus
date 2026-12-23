/**
 * Cross-plugin navigation to the Plugins settings section. The section opens
 * through the settings shell's navigation service; this module keeps the
 * page-selection reset and the provided navigation face out of the plugin
 * entry point.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { createNavigationStore } from './navigation-store.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Cross-plugin navigation to the Plugins settings section. */
    pluginNavigation: {
      /**
       * Open Settings on the Plugins section at a bundle's details without
       * changing the current Session. An absent bundle displays the plugin
       * list after loading.
       * @param packageName - npm package name of the bundle.
       */
      openBundle(packageName: string): void
      /** Open a registered built-in settings page.
       * @param id Registration id of the settings item.
       */
      openItem(id: string): void
      /** Open Settings on the Plugins section's main list without changing the current Session. */
      openList(): void
      /**
       * Open Settings on the Plugins section at one contributed tab without changing the current Session.
       * @param tab - tab id, such as `connectors`.
       */
      openTab(tab: string): void
      /**
       * Open Settings on the Plugins section at one contributed workspace section entry.
       * @param sectionId - registered section id.
       * @param entryId - entry id within that section.
       */
      openSection(sectionId: string, entryId: string): void
    }
  }
}

/** Navigation store instance created by the page registration. */
type NavigationInstance = ReturnType<ReturnType<typeof createNavigationStore>['create']>

/** Cross-plugin navigation face provided while the Plugins section has access. */
export type PluginNavigation = ClientContext['pluginNavigation']

/**
 * Open the Plugins settings section at one page view and reset its tab to Installed.
 * @param ctx - browser plugin context.
 * @param panelId - settings section id the Plugins section registers under.
 * @param instance - navigation store instance owned by the page registration.
 * @returns disposer that removes the provided navigation service.
 */
export function providePluginNavigation(
  ctx: ClientContext,
  panelId: MainPanelId,
  instance: NavigationInstance,
): () => void {
  const open = (view: Parameters<NavigationInstance['actions']['setView']>[0]): void => {
    ctx.get('settingsNavigation')?.openSection(panelId)
    instance.actions.setTab('installed')
    instance.actions.setView(view)
  }
  const openList = (): void => { open({ kind: 'list' }) }
  const openTab = (tab: string): void => {
    ctx.get('settingsNavigation')?.openSection(panelId)
    instance.actions.setTab(tab)
    instance.actions.setView({ kind: 'list' })
  }
  const disposeNavigation = ctx.reflect.provide('pluginNavigation', {
    openList,
    openTab,
    openItem: (id: string) => {
      openList()
      instance.actions.setView({ kind: 'item', id })
    },
    openSection: (sectionId: string, entryId: string) => {
      open({ kind: 'section', sectionId, entryId })
    },
    openBundle: (packageName: string) => {
      instance.actions.setDetailTab(packageName, 'settings')
      open({ kind: 'package', name: packageName })
    },
  })
  return () => { void disposeNavigation() }
}
