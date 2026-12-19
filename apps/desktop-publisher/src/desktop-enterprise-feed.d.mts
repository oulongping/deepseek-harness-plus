/** Private account-service update feed layered over the upstream COS update configuration. */

import type {
  DesktopAutoUpdateConfig,
  DesktopUploadConfig,
} from './desktop-auto-update-environment.mjs'

export * from './desktop-auto-update-environment.mjs'

/** Environment variable that points packaged updates at an account-service generic feed. */
export const DESKTOP_UPDATE_FEED_URL: 'DSH_DESKTOP_UPDATE_FEED_URL'

/**
 * Normalize an explicit generic feed base URL used by the account-service update source.
 * @param env - Packaging or upload settings.
 * @returns Normalized feed base URL ending with a slash, or undefined when unset.
 */
export function resolveDesktopUpdateFeedOverride(
  env: NodeJS.ProcessEnv,
): string | undefined

/**
 * Resolve the account-service feed override when configured, otherwise the upstream COS updater configuration.
 * @param env - Packaging or upload environment.
 * @param platform - Target Node.js platform.
 * @param arch - Target Node.js architecture.
 * @returns Resolved updater configuration.
 */
export function resolveDesktopAutoUpdateConfig(
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
  arch: string,
): DesktopAutoUpdateConfig

/**
 * Reject cloud uploads for the account-service feed and otherwise delegate to the upstream upload configuration.
 * @param env - Upload environment.
 * @param platform - Target Node.js platform.
 * @param arch - Target Node.js architecture.
 * @returns Resolved upload configuration.
 */
export function resolveDesktopUploadConfig(
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
  arch: string,
): DesktopUploadConfig
