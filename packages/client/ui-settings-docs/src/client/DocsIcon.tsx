/** Navigation glyph of the product documentation page. */
import { IconDeliverDocMedium } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'

type IconProps = PropsRuntime<'settings.section.icon'>

/**
 * @param props - requested square edge supplied by the settings navigation row.
 * @returns the product documentation glyph at that size.
 */
export function DocsIcon({ size }: IconProps) {
  return <IconDeliverDocMedium size={size} />
}
