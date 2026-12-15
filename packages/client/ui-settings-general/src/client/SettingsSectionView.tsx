/** The `settings.section.view` Factory: one settings page entry, wherever a surface shows it. */
import type { ReactNode } from 'react'
import type { FactoryComponentPropsOf } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SettingsSectionOwnerProps } from '@deepseek-ai/dsh-client-ui-settings/client'
// Type-only: the Factory and `settings.section` declarations.
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'

/**
 * Render the requested entry with the caller's leave action.
 * @param props - the caller's entry id and leave action, plus the declared child render share.
 * @returns the entry, or nothing when no entry has that id.
 */
export function SettingsSectionView({ id, close, renderSlot }: FactoryComponentPropsOf<'settings.section.view'>): ReactNode {
  const renderSection: SettingsSectionOwnerProps['renderSection'] = (sectionId, sectionClose) =>
    renderSlot('settings.section', { close: sectionClose, renderSection }, { only: sectionId })
  return renderSection(id, close)
}
