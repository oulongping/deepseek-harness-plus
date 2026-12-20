/**
 * Host-side device heartbeat for the private deployment. Each flush reports
 * this installation's identity and the last policy version it applied, so the
 * management console can show online devices and policy drift.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/heartbeat
 */
import { randomUUID } from 'node:crypto'
import { arch as osArch, hostname, platform as osPlatform } from 'node:os'
import type { EnterpriseSessions } from '@deepseek-ai/dsh-enterprise-auth'
import { credentialKey, type CredentialKey, type CredentialRecord } from '@deepseek-ai/dsh-credentials'

/** Route of the deployment's device heartbeat. */
const HEARTBEAT_PATH = '/api/enterprise/heartbeat'
/** Durable record holding this installation's generated device id. */
const DEVICE_KEY = credentialKey('enterprise-policy', 'device')

/** Machine facts sent with each heartbeat. */
export interface DeviceEnvironment {
  /** Host name shown in the console. */
  readonly deviceName: string
  /** Operating-system family accepted by the client policy. */
  readonly platform: string
  /** Processor architecture. */
  readonly arch: string
  /** Running client version, empty when unavailable. */
  readonly appVersion: string
}

/** One profile-installed plugin reported with a heartbeat. */
export interface InstalledPluginReport {
  /** npm package name. */
  readonly name: string
  /** Installed version, empty when the bundle declares none. */
  readonly version: string
}

/** One bundle fact the heartbeat uses to select installed plugins. */
export interface InstalledPluginBundle {
  /** npm package name. */
  readonly name: string
  /** Whether the profile declares the package. */
  readonly installed: boolean
  /** Where the package's files come from; only profile-installed bundles are reported. */
  readonly availability: 'installation' | 'profile' | 'missing'
  /** Installed version, absent when the package declares none. */
  readonly version?: string
}

/**
 * Select the profile-installed plugins a heartbeat reports.
 * @param bundles - Host plugin-manager bundle list.
 * @returns installed profile bundles in list order.
 */
export function installedPluginReports(bundles: readonly InstalledPluginBundle[]): InstalledPluginReport[] {
  const reports: InstalledPluginReport[] = []
  for (const bundle of bundles) {
    if (!bundle.installed || bundle.availability !== 'profile') continue
    reports.push({ name: bundle.name, version: bundle.version ?? '' })
  }
  return reports
}

/**
 * Combine profile-installed plugins with installed skill package reports.
 * @param plugins - reports already read from the Host plugin manager.
 * @param skills - reports supplied by the skills library service.
 * @returns one report per package name, keeping the first report for a duplicate name.
 */
export function mergeInstalledReports(
  plugins: readonly InstalledPluginReport[],
  skills: readonly InstalledPluginReport[],
): InstalledPluginReport[] {
  const reports = [...plugins]
  const names = new Set(reports.map(report => report.name))
  for (const skill of skills) {
    if (skill.name === '' || names.has(skill.name)) continue
    names.add(skill.name)
    reports.push(skill)
  }
  return reports
}

/** Installed plugin and skill sources read for heartbeats and call reporting. */
export interface InstalledReportSources {
  /** Host plugin manager; absent when the profile does not mount one. */
  readonly manager?: { listBundles(): Promise<readonly InstalledPluginBundle[]> }
  /** Skills-library service; absent when the profile does not mount one. */
  readonly skills?: { installedSkills(): readonly InstalledPluginReport[] }
  /** Host logger receiving one warning per unreadable source. */
  readonly logger: { warn(message: string, error?: unknown): void }
}

/**
 * Read the merged plugin and skill reports. Skills reporting does not depend on
 * the plugin manager; any unreadable source omits the field so the deployment
 * keeps the installation's previous list.
 * @param sources - plugin manager, skills library, and logger.
 * @returns merged profile and skill install reports, or undefined when a source failed or none exists.
 */
export async function collectInstalledReports(
  sources: InstalledReportSources,
): Promise<readonly InstalledPluginReport[] | undefined> {
  const { manager, skills, logger } = sources
  let plugins: readonly InstalledPluginReport[] = []
  let skillReports: readonly InstalledPluginReport[] = []
  let readFailed = false
  if (manager !== undefined) {
    try {
      plugins = installedPluginReports(await manager.listBundles())
    } catch (error) {
      readFailed = true
      logger.warn('enterprise-policy: Reading installed plugins failed', error)
    }
  }
  if (skills !== undefined) {
    try {
      skillReports = skills.installedSkills()
    } catch (error) {
      readFailed = true
      logger.warn('enterprise-policy: reading installed skills failed', error)
    }
  }
  if (readFailed || (manager === undefined && skills === undefined)) return undefined
  return mergeInstalledReports(plugins, skillReports)
}

/** Source of the installation id sent with each heartbeat. */
export interface DeviceIdentitySource {
  /**
   * Read or create this installation's durable id.
   * @returns the installation identifier.
   */
  id(): Promise<string>
}

/** The slice of the credential store this plugin reads and writes. */
export interface DeviceRecordStore {
  /**
   * Serialized read-modify-write over one record.
   * @param key - record address.
   * @param mutate - receives the current record and returns its replacement, or undefined to leave it.
   * @returns the record after the write.
   */
  modifyRecord(
    key: CredentialKey,
    mutate: (current: CredentialRecord | undefined) => Promise<CredentialRecord | undefined>,
  ): Promise<CredentialRecord | undefined>
}

/** @param value - Node platform name. @returns the label the client policy uses. */
function platformName(value: NodeJS.Platform): string {
  switch (value) {
    case 'darwin': return 'macOS'
    case 'win32': return 'Windows'
    case 'linux': return 'Linux'
    default: return value
  }
}

/**
 * Collect the machine facts of this Host.
 * @param appVersion - running client version, empty when unavailable.
 * @returns the device environment sent with every heartbeat.
 */
export function hostDeviceEnvironment(appVersion: string): DeviceEnvironment {
  return {
    deviceName: hostname(),
    platform: platformName(osPlatform()),
    arch: osArch(),
    appVersion,
  }
}

/**
 * Installation identity persisted through the credential store, so restarts
 * keep one console device row. Without a mounted credential provider the id is
 * unique per process and the console shows a new row after each restart.
 */
export class DeviceIdentity implements DeviceIdentitySource {
  private pending: Promise<string> | undefined

  /**
   * @param credentials - mounted credential store, absent when the profile has none.
   */
  constructor(private readonly credentials: DeviceRecordStore | undefined) {}

  /**
   * Read or create this installation's durable id.
   * @returns the installation identifier.
   * @throws when the credential store is mounted but refuses the read or write.
   */
  id(): Promise<string> {
    this.pending ??= this.resolve().catch((error: unknown) => {
      this.pending = undefined
      throw error
    })
    return this.pending
  }

  private async resolve(): Promise<string> {
    if (this.credentials === undefined) return randomUUID()
    const record = await this.credentials.modifyRecord(DEVICE_KEY, current => Promise.resolve(
      current === undefined ? { kind: 'grant', payload: { id: randomUUID() } } : undefined,
    ))
    if (record?.kind !== 'grant') {
      throw new Error('The credential store returned no device record')
    }
    return parsedDeviceId(record.payload) ?? randomUUID()
  }
}

/** @param payload - stored grant payload. @returns its device id, or undefined when it was written by another tool. */
function parsedDeviceId(payload: unknown): string | undefined {
  if (typeof payload !== 'object' || payload === null || !('id' in payload)) return undefined
  return typeof payload.id === 'string' && payload.id.length > 0 ? payload.id : undefined
}

/** Construction options of {@link HeartbeatReporter}. */
export interface HeartbeatReporterOptions {
  /** Signed-in browser sessions of this deployment. */
  readonly sessions: EnterpriseSessions
  /** Deployment issuer without a trailing slash. */
  readonly issuer: string
  /** Deadline of one heartbeat request in milliseconds. */
  readonly timeoutMs: number
  /** Fetch implementation; tests replace it. */
  readonly fetch: (input: URL, init: RequestInit) => Promise<Response>
  /** Host logger receiving one warning per failure class. */
  readonly logger: { warn(message: string, error?: unknown): void }
  /** Installation identity. */
  readonly identity: DeviceIdentitySource
  /** Machine facts sent with every heartbeat. */
  readonly environment: DeviceEnvironment
  /** @returns the last policy version the Host applied, or undefined before the first read. */
  readonly policyVersion: () => string | undefined
  /**
   * Read the profile-installed plugins to report, or undefined when the Host cannot read them.
   * @returns installed profile plugins, or undefined to omit the field from this heartbeat.
   */
  readonly installedPlugins: () => Promise<readonly InstalledPluginReport[] | undefined>
}

/** @param error - a rejection. @returns its message without rendering a non-Error as `unknown`. */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Reports device presence and policy acknowledgement for the signed-in session. */
export class HeartbeatReporter {
  private flushing = false
  private lastFailure: string | undefined

  /** @param options - sessions, deployment address, deadline, identity, and logger. */
  constructor(private readonly options: HeartbeatReporterOptions) {}

  /**
   * Send one heartbeat for the signed-in account.
   * @returns fulfillment after the attempt settles; failures are logged once per class.
   */
  async flush(): Promise<void> {
    if (this.flushing) return
    const session = this.options.sessions.latest()
    // Signed-out clients have no account to attach the device to.
    if (session === undefined) return
    this.flushing = true
    try {
      const deviceId = await this.options.identity.id()
      const policyVersion = this.options.policyVersion()
      const installedPlugins = await this.readInstalledPlugins()
      const response = await this.options.fetch(new URL(HEARTBEAT_PATH, this.options.issuer), {
        method: 'POST',
        headers: {
          accept: 'application/json',
          authorization: `Bearer ${session.accessToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          deviceId,
          ...this.options.environment,
          ...policyVersion === undefined ? {} : { policyVersion },
          ...installedPlugins === undefined ? {} : { installedPlugins },
        }),
        signal: AbortSignal.timeout(this.options.timeoutMs),
      })
      if (!response.ok) {
        await response.body?.cancel()
        this.fail(`The deployment refused a heartbeat with HTTP ${String(response.status)}`)
        return
      }
      await response.body?.cancel()
      this.lastFailure = undefined
    } catch (error) {
      this.fail(`The heartbeat request failed: ${messageOf(error)}`)
    } finally {
      this.flushing = false
    }
  }

  /** @returns the installed plugin list, or undefined when reading it fails or is unavailable. */
  private async readInstalledPlugins(): Promise<readonly InstalledPluginReport[] | undefined> {
    try {
      return await this.options.installedPlugins()
    } catch (error) {
      this.fail(`Reading installed plugins failed: ${messageOf(error)}`)
      return undefined
    }
  }

  /** @param failure - one classified failure. */
  private fail(failure: string): void {
    if (failure === this.lastFailure) return
    this.lastFailure = failure
    this.options.logger.warn(`enterprise-policy: ${failure}`)
  }
}
