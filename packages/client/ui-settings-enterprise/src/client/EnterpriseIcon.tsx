/** Navigation glyph of the enterprise settings section. */
import { IconShieldOutlineMedium } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'

/**
 * @param props - requested square edge supplied by the settings navigation row.
 * @returns the enterprise shield glyph at that size.
 */
export function EnterpriseIcon({ size }: PropsRuntime<'settings.section.icon'>) {
  return <IconShieldOutlineMedium size={size} />
}
