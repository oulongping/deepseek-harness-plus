/** The product documentation page, browser half: one settings section and its icon. */

// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@deepseek-ai/dsh-client-locale/client'
// Type-only: the settings slots' declarations.
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
// Type-only: the locale dictionary map merge.
import type {} from '@deepseek-ai/dsh-client-ui-slots/client'
// Type-only: pulls the renderer's slots Context merge (ctx.slots).
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { DocsIcon } from './DocsIcon.tsx'
import { DocsSection } from './DocsSection.tsx'
import { de, en, es, fr, ja, pt, ru, zh, type DocsLocaleKey } from './locales.ts'

export type { DocsLocaleKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Product documentation page copy. */
    'settings.docs': DocsLocaleKey
  }
}

/** Dictionary namespace owned by this plugin. */
export const NS = 'settings.docs'

/** Required services (cordis fiber inject). */
export const inject = ['slots', 'locale']

/**
 * Register the product documentation section and its navigation icon.
 * @param ctx - the browser plugin context.
 */
export function apply(ctx: ClientContext): void {
  const t = ctx.locale.bind(NS)
  ctx.effect(
    () => ctx.locale.register(NS, { en, zh, ja, es, fr, de, ru, pt }),
    'ui-settings-docs: dictionaries',
  )
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'product-docs',
    order: 40,
    label: () => t('nav'),
    locale: NS,
  }, DocsSection))
  // The icon slot belongs to the settings shell, which a denied Peer may never declare.
  ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
    name: 'settings.section.icon',
    id: 'product-docs',
  }, DocsIcon))
}
