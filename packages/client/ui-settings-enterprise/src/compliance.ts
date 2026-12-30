/**
 * Client compliance with the deployment's client policy. Version ordering
 * follows SemVer precedence so a pre-release is older than its release.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/compliance
 */
import type { DeviceEnvironment } from './heartbeat.ts'
import type {
  EnterpriseClientPolicy, EnterpriseCompliance, EnterpriseComplianceIssue, EnterpriseUpdate,
} from './types.ts'
import { compareVersions } from './version.ts'

export type { EnterpriseCompliance, EnterpriseComplianceIssue } from './types.ts'
export { compareVersions } from './version.ts'

/**
 * Whether a required update passed its deadline without being installed.
 * @param update - published release, when any.
 * @param version - running client version, empty when the launcher provides none.
 * @param now - Unix milliseconds used to derive today's date.
 * @returns whether the installation is past a required update deadline.
 */
function mandatoryUpdateOverdue(update: EnterpriseUpdate | null, version: string, now: number): boolean {
  if (update === null || !update.mandatory || update.paused || !update.eligible || update.deadline === null) {
    return false
  }
  const today = new Date(now).toISOString().slice(0, 10)
  if (update.deadline >= today) return false
  if (version.length === 0) return true
  const comparison = compareVersions(version, update.version)
  return update.allowDowngrade ? comparison !== 0 : comparison < 0
}

/**
 * Evaluate this installation against the deployment's client policy.
 * @param policy - required client behavior.
 * @param environment - machine facts of this Host.
 * @param update - release published for this installation's channel, when any.
 * @param now - Unix milliseconds used for the required-update deadline.
 * @returns the compliance state, with every unmet requirement.
 */
export function evaluateClientCompliance(
  policy: EnterpriseClientPolicy,
  environment: DeviceEnvironment,
  update: EnterpriseUpdate | null = null,
  now: number = Date.now(),
): EnterpriseCompliance {
  const issues: EnterpriseComplianceIssue[] = []
  const minVersion = policy.minVersion.trim()
  const version = environment.appVersion.trim()
  if (minVersion.length > 0 && (version.length === 0 || compareVersions(version, minVersion) < 0)) {
    issues.push('version')
  }
  const allowed = policy.allowedPlatforms.map(platform => platform.trim().toLowerCase())
  if (allowed.length > 0 && !allowed.includes(environment.platform.trim().toLowerCase())) {
    issues.push('platform')
  }
  if (mandatoryUpdateOverdue(update, version, now)) issues.push('update')
  return { compliant: issues.length === 0, issues, platform: environment.platform, version, minVersion }
}
