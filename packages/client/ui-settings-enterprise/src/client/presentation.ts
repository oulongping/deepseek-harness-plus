/**
 * Locale-aware formatting of enterprise policy values. The page renders
 * formatted text only; raw counters never reach the DOM unformatted.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/client/presentation
 */
import { compareVersions } from '../version.ts'
import type { EnterpriseCompliance, EnterpriseQuota, EnterpriseUpdate } from '../types.ts'
import type { EnterpriseLocaleKey } from './locales.ts'

/**
 * Whether the running client already carries the published release. An ordinary
 * publication treats a newer installation as current, while a rollback release
 * that allows downgrades remains pending until the exact published version is installed.
 * @param update - release published for this installation's channel, when any.
 * @param installed - running client version, empty when the launcher provides none.
 * @returns whether the installation runs the published release.
 */
export function updateInstalled(update: EnterpriseUpdate | null, installed: string): boolean {
  if (update === null || installed === '') return false
  if (update.allowDowngrade) return compareVersions(installed, update.version) === 0
  return compareVersions(installed, update.version) >= 0
}

/**
 * Whether the deployment published an update this installation can install now.
 * @param update - release published for this installation's channel, when any.
 * @param installed - running client version, empty when the launcher provides none.
 * @returns whether the release is eligible, unpaused, and differs from the running version.
 */
export function updateAvailable(update: EnterpriseUpdate | null, installed: string): boolean {
  return update !== null && update.version !== '' && update.eligible && !update.paused
    && !updateInstalled(update, installed)
}

/**
 * Exact display of a reported install or call count.
 * @param value - reported count, absent in snapshots cached by an older client.
 * @returns the non-negative integer text.
 */
export function countText(value: number | undefined): string {
  return String(Math.max(0, Math.trunc(value ?? 0)))
}

/**
 * Compact display of token counts and other large integers.
 * @param value - non-negative count.
 * @returns the locale-formatted count.
 */
export function formatCount(value: number): string {
  return new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(value)
}

/**
 * Cost display in the deployment's currency.
 * @param value - non-negative amount.
 * @returns the locale-formatted amount.
 */
export function formatCost(value: number): string {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency: 'CNY', maximumFractionDigits: 2 }).format(value)
}

/**
 * Whole-percent share of an allowance that has been used.
 * @param used - consumed amount.
 * @param limit - allowance; zero or less means unlimited and reports zero.
 * @returns a percentage from 0 to 100.
 */
export function usagePercent(used: number, limit: number): number {
  if (!(limit > 0)) return 0
  return Math.min(100, Math.round((used / limit) * 100))
}

/**
 * Locale list of platform identifiers.
 * @param platforms - platform names in display order.
 * @returns one localized list.
 */
export function formatPlatforms(platforms: readonly string[]): string {
  return new Intl.ListFormat(undefined, { style: 'narrow', type: 'conjunction' }).format(platforms)
}

/**
 * Localized explanation of every unmet client-policy requirement.
 * @param compliance - evaluated device compliance.
 * @param t - enterprise dictionary lookup.
 * @returns one sentence per unmet requirement, joined for inline display.
 */
export function formatCompliance(
  compliance: EnterpriseCompliance,
  t: (key: EnterpriseLocaleKey, params?: Record<string, string>) => string,
): string {
  return compliance.issues.map((issue) => {
    if (issue === 'platform') return t('compliancePlatform', { platform: compliance.platform })
    if (issue === 'update') return t('complianceUpdate')
    return compliance.version === ''
      ? t('complianceVersionUnknown', { minVersion: compliance.minVersion })
      : t('complianceVersion', { version: compliance.version, minVersion: compliance.minVersion })
  }).join(' · ')
}

/**
 * Localized over-limit notice for the configured action.
 * @param quota - allowance, usage, and the deployment's over-limit action.
 * @param t - enterprise dictionary lookup.
 * @returns the notice text.
 */
export function formatQuotaAlert(
  quota: EnterpriseQuota,
  t: (key: EnterpriseLocaleKey, params?: Record<string, string>) => string,
): string {
  if (quota.overLimitAction === 'BLOCK') return t('quotaBlocked')
  if (quota.overLimitAction === 'DEGRADE') {
    return quota.degradeModel === '' ? t('quotaExceeded') : t('quotaDegraded', { model: quota.degradeModel })
  }
  return t('quotaWarning')
}

/**
 * Localized date and time of one snapshot read.
 * @param fetchedAt - Unix milliseconds.
 * @returns the locale-formatted timestamp.
 */
export function formatTimestamp(fetchedAt: number): string {
  return new Date(fetchedAt).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })
}
