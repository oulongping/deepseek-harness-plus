/** Navigation glyphs of the enterprise settings pages. */
import {
  IconDownloadOutlineMedium, IconShieldOutlineMedium, IconSparkleMedium, IconUsersOutlineMedium,
  IconWarningOutlineMedium,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'

type IconProps = PropsRuntime<'settings.section.icon'>

/**
 * @param props - requested square edge supplied by the settings navigation row.
 * @returns the account-and-device glyph at that size.
 */
export function AccountDeviceIcon({ size }: IconProps) {
  return <IconUsersOutlineMedium size={size} />
}

/**
 * @param props - requested square edge supplied by the settings navigation row.
 * @returns the enterprise-policy shield glyph at that size.
 */
export function EnterpriseIcon({ size }: IconProps) {
  return <IconShieldOutlineMedium size={size} />
}

/**
 * @param props - requested square edge supplied by the settings navigation row.
 * @returns the usage glyph at that size.
 */
export function UsageIcon({ size }: IconProps) {
  return <IconSparkleMedium size={size} />
}

/**
 * @param props - requested square edge supplied by the settings navigation row.
 * @returns the update glyph at that size.
 */
export function UpdateIcon({ size }: IconProps) {
  return <IconDownloadOutlineMedium size={size} />
}

/**
 * @param props - requested square edge supplied by the settings navigation row.
 * @returns the diagnostics glyph at that size.
 */
export function DiagnosticsIcon({ size }: IconProps) {
  return <IconWarningOutlineMedium size={size} />
}
