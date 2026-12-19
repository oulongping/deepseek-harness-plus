/** Private account-service update feed layered over the upstream COS update configuration. */

import {
  resolveDesktopAutoUpdateConfig as resolveUpstreamAutoUpdateConfig,
  resolveDesktopAutoUpdateEnvironment,
  resolveDesktopAutoUpdateTarget,
  resolveDesktopUpdateChannel,
  resolveDesktopUploadConfig as resolveUpstreamUploadConfig,
} from './desktop-auto-update-environment.mjs'

/** Environment variable that points packaged updates at an account-service generic feed. */
export const DESKTOP_UPDATE_FEED_URL = 'DSH_DESKTOP_UPDATE_FEED_URL'

/**
 * Normalize an explicit generic feed base URL used by the account-service update source.
 * @param {NodeJS.ProcessEnv} env - Packaging or upload settings.
 * @returns {string | undefined} Normalized feed base URL ending with a slash, or undefined when unset.
 */
export function resolveDesktopUpdateFeedOverride(env) {
  const value = env[DESKTOP_UPDATE_FEED_URL]?.trim()
  if (value === undefined || value === '') return undefined
  let parsed
  try {
    parsed = new URL(value)
  }
  catch {
    throw new Error(`desktop auto-update: ${DESKTOP_UPDATE_FEED_URL} must be an absolute URL`)
  }
  if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:')
    || parsed.username !== ''
    || parsed.password !== ''
    || parsed.search !== ''
    || parsed.hash !== '') {
    throw new Error(`desktop auto-update: ${DESKTOP_UPDATE_FEED_URL} must be an HTTP(S) URL without credentials, query, or fragment`)
  }
  const pathname = parsed.pathname.endsWith('/') ? parsed.pathname : `${parsed.pathname}/`
  return `${parsed.origin}${pathname}`
}

export * from './desktop-auto-update-environment.mjs'

/**
 * Resolve the account-service feed override when configured, otherwise the upstream COS updater configuration.
 * @param {NodeJS.ProcessEnv} env - Packaging or upload environment.
 * @param {NodeJS.Platform} platform - Target Node.js platform.
 * @param {string} arch - Target Node.js architecture.
 * @returns {object} Resolved updater configuration.
 */
export function resolveDesktopAutoUpdateConfig(env, platform, arch) {
  const feedOverride = resolveDesktopUpdateFeedOverride(env)
  if (feedOverride === undefined) return resolveUpstreamAutoUpdateConfig(env, platform, arch)
  const channel = resolveDesktopUpdateChannel(env)
  const environment = resolveDesktopAutoUpdateEnvironment(env)
  const target = resolveDesktopAutoUpdateTarget(platform, arch)
  const parsed = new URL(feedOverride)
  const pathPrefix = parsed.pathname.replace(/^\/+|\/+$/gu, '')
  return {
    environment,
    channel,
    target,
    origin: parsed.origin,
    keyPrefix: pathPrefix,
    binaryKeyPrefix: pathPrefix,
    publicUrl: feedOverride,
  }
}

/**
 * Reject cloud uploads for the account-service feed and otherwise delegate to the upstream upload configuration.
 * @param {NodeJS.ProcessEnv} env - Upload environment.
 * @param {NodeJS.Platform} platform - Target Node.js platform.
 * @param {string} arch - Target Node.js architecture.
 * @returns {object} Resolved upload configuration.
 */
export function resolveDesktopUploadConfig(env, platform, arch) {
  if (resolveDesktopUpdateFeedOverride(env) !== undefined) {
    throw new Error(`desktop upload: ${DESKTOP_UPDATE_FEED_URL} uses the account-service feed; upload installers from the admin console`)
  }
  return resolveUpstreamUploadConfig(env, platform, arch)
}
