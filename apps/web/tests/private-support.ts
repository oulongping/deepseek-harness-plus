/** Selectors and helpers owned by this distribution's Web e2e adaptations. */
import type { Locator, Page } from 'playwright'

/**
 * Locate the settings dialog in the requested UI locale.
 * @param owner - page or locator containing the dialog.
 * @param locale - UI language of the dialog title.
 * @returns the settings dialog locator.
 */
export function plusSettingsDialog(owner: Page | Locator, locale: 'en' | 'zh'): Locator {
  return owner.getByRole('dialog', { name: locale === 'en' ? 'Settings' : '设置', exact: true })
}

/**
 * Locate the plugin management panel inside the settings dialog.
 * @param owner - settings dialog locator or page containing it.
 * @returns the plugin panel locator.
 */
export function plusPluginPanel(owner: Page | Locator): Locator {
  return owner.locator('[data-plugin-panel]')
}
