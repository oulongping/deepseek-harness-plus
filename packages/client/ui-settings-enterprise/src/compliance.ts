/**
 * Client compliance with the deployment's client policy. Version ordering
 * follows SemVer precedence so a pre-release is older than its release.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/compliance
 */
import type { DeviceEnvironment } from './heartbeat.ts'
import type {
  EnterpriseClientPolicy, EnterpriseCompliance, EnterpriseComplianceIssue, EnterpriseUpdate,
} from './types.ts'

export type { EnterpriseCompliance, EnterpriseComplianceIssue } from './types.ts'

/** One parsed version: numeric core plus SemVer pre-release identifiers. */
interface ParsedVersion {
  readonly core: readonly number[]
  readonly prerelease: readonly string[]
}

/** @param value - dotted version text. @returns its numeric core and pre-release identifiers. */
function parseVersion(value: string): ParsedVersion {
  const withoutBuild = value.trim().split('+')[0] ?? ''
  const separator = withoutBuild.indexOf('-')
  const coreText = separator === -1 ? withoutBuild : withoutBuild.slice(0, separator)
  const prereleaseText = separator === -1 ? '' : withoutBuild.slice(separator + 1)
  const core = coreText.length === 0
    ? []
    : coreText.split('.').map((part) => {
      const parsed = Number.parseInt(part, 10)
      return Number.isFinite(parsed) ? parsed : 0
    })
  return { core, prerelease: prereleaseText.length === 0 ? [] : prereleaseText.split('.') }
}

/** @param identifier - one pre-release identifier. @returns whether it is numeric. */
function numericIdentifier(identifier: string): number | undefined {
  return /^\d+$/u.test(identifier) ? Number.parseInt(identifier, 10) : undefined
}

/**
 * Compare two versions by SemVer precedence. Missing core segments count as
 * zero; a version without a pre-release outranks the same core with one.
 * @param left - first version.
 * @param right - second version.
 * @returns a negative number when left is older, zero when equal, positive when newer.
 */
export function compareVersions(left: string, right: string): number {
  const first = parseVersion(left)
  const second = parseVersion(right)
  for (let index = 0; index < Math.max(first.core.length, second.core.length); index += 1) {
    const difference = (first.core[index] ?? 0) - (second.core[index] ?? 0)
    if (difference !== 0) return difference
  }
  if (first.prerelease.length === 0 || second.prerelease.length === 0) {
    return second.prerelease.length - first.prerelease.length
  }
  for (let index = 0; index < Math.max(first.prerelease.length, second.prerelease.length); index += 1) {
    const firstPart = first.prerelease[index]
    const secondPart = second.prerelease[index]
    if (firstPart === undefined) return -1
    if (secondPart === undefined) return 1
    const firstNumber = numericIdentifier(firstPart)
    const secondNumber = numericIdentifier(secondPart)
    if (firstNumber !== undefined && secondNumber !== undefined) {
      if (firstNumber !== secondNumber) return firstNumber - secondNumber
      continue
    }
    if (firstNumber !== undefined) return -1
    if (secondNumber !== undefined) return 1
    const order = firstPart.localeCompare(secondPart)
    if (order !== 0) return order
  }
  return 0
}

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
  return version.length === 0 || compareVersions(version, update.version) < 0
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
