/**
 * Host half of the enterprise settings surface. It reads the private
 * deployment's policy for the signed-in browser, keeps the private plugin
 * index in the Host plugin market, and answers the browser's policy route.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise
 */
import { createRequire } from 'node:module'
import type { Context } from '@deepseek-ai/cordis'
import Schema from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-credentials'
import type {} from '@deepseek-ai/dsh-enterprise-auth'
import type {} from '@deepseek-ai/dsh-tools'
import type {} from '@deepseek-ai/dsh-host-webserver'
import type {} from '@deepseek-ai/dsh-plugin-manager'
import type {} from '@deepseek-ai/dsh-plugin-market'
import type {} from '@deepseek-ai/dsh-session'
import { evaluateClientCompliance } from './compliance.ts'
import { EnterprisePolicySync, type EnterprisePolicyMarket } from './enterprise-policy.ts'
import { createPolicyCache } from './policy-cache.ts'
import { EnterpriseModelRoutes } from './model-routes.ts'
import { GatewayTokenSync } from './gateway-token.ts'
import {
  DeviceIdentity, HeartbeatReporter, collectInstalledReports, hostDeviceEnvironment,
  type DeviceEnvironment, type InstalledPluginReport,
} from './heartbeat.ts'
import {
  expertPresetPackageName, mcpToolPackageName, PluginUsageReporter, skillInvocationName, skillToolName,
} from './plugin-usage.ts'
import { EnterprisePluginSync } from './plugin-sync.ts'
import { PolicyReader } from './policy.ts'
import { PluginSubmissionError, listPluginSubmissions, submitInstalledPlugin } from './submission.ts'
import type {
  EnterpriseLocalCapability, EnterpriseLocalUsage, EnterprisePluginState, EnterprisePolicyResponse, EnterprisePolicySnapshot,
} from './types.ts'
import { UsageReporter } from './usage.ts'

/** Optional skills-library Host service reported with the device heartbeat and local-conflict reads. */
interface SkillsLibraryService {
  installedSkills(): readonly InstalledPluginReport[]
  localCapabilityPackages?(): Promise<Readonly<Record<string, EnterpriseLocalCapability>>>
}

export type {
  EnterpriseClientPolicy, EnterpriseCompliance, EnterpriseComplianceIssue, EnterpriseIdentity, EnterpriseLocalCapability,
  EnterpriseLocalUsage, EnterprisePlugin, EnterprisePluginDistribution, EnterprisePluginState, EnterprisePolicyModel,
  EnterprisePolicyResponse, EnterprisePolicySnapshot, EnterpriseQuota, EnterpriseRelease, EnterpriseToolPolicy,
  EnterpriseUpdate, EnterpriseUsageDay, EnterpriseUsageModel,
} from './types.ts'

/** Host configuration of the enterprise settings surface. */
export interface Config {
  /** Background policy re-read interval in milliseconds. */
  pollIntervalMs: number
  /** Deadline of one deployment policy request in milliseconds. */
  requestTimeoutMs: number
  /** Whether a successful read adds the deployment's plugin index to the Host plugin market. */
  publishPluginIndex: boolean
  /**
   * Running client version reported in heartbeats; empty when the launcher provides none,
   * and then this harness release's own version is reported. The client policy treats an
   * unknown version as below any declared minimum.
   */
  clientVersion: string
}

/** Configuration schema validated by the Loader. */
export const Config: Schema<Config> = Schema.object({
  pollIntervalMs: Schema.natural().min(5_000).max(3_600_000).default(60_000),
  requestTimeoutMs: Schema.natural().min(1_000).max(60_000).default(10_000),
  publishPluginIndex: Schema.boolean().default(true),
  clientVersion: Schema.string().default(''),
})

/** Stable plugin name. */
export const name = 'enterprise-policy'
/** Services owning the private sign-in sessions, the Host web listener, and the installation record store. */
export const inject = ['enterpriseSessions', 'webServer', 'credentials']

/** Browser route serving the latest policy snapshot. */
const POLICY_PATH = '/api/enterprise/policy'
/** Browser route accepting one installed plugin package for administrator review. */
const SUBMISSION_PATH = '/api/enterprise/plugin-submissions'
/** Browser route listing the signed-in account's plugin submissions. */
const SUBMISSION_STATUS_PATH = '/api/enterprise/plugin-submissions/status'
/** Browser route listing local skills, experts, and MCP servers by enterprise market package name. */
const LOCAL_CAPABILITIES_PATH = '/api/enterprise/local-capabilities'
/** Browser route uploading one sanitized diagnostics report to the deployment. */
const DIAGNOSTICS_PATH = '/api/enterprise/diagnostics'

// Keep the fallback aligned with the published package without sharing dsh-llm's module instance.
const { version } = createRequire(import.meta.url)('../package.json') as { version: string }

/**
 * Running client version reported to the deployment.
 * @param configured - launcher-provided version, empty when the launcher supplies none.
 * @returns the configured version, or this harness release's own version.
 */
export function resolveClientVersion(configured: string): string {
  const value = configured.trim()
  return value.length === 0 ? version : value
}

/** @param body - JSON answer body. @param status - HTTP status. @returns the JSON response. */
function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'cache-control': 'no-store', 'content-type': 'application/json; charset=utf-8' },
  })
}

/**
 * @param snapshot - latest snapshot, absent before the first successful read.
 * @param failure - classified read failure, when any.
 * @param failureCode - stable failure code the browser uses to block unauthorized accounts.
 * @param environment - machine facts this policy is evaluated against.
 * @param deviceId - durable installation identifier, empty when the credential store refused it.
 * @param pluginStates - installation state of each distributed plugin.
 * @param localUsage - usage this installation observed locally.
 * @returns the JSON answer.
 */
function policyResponse(
  snapshot: EnterprisePolicySnapshot | undefined,
  failure: string | undefined,
  failureCode: 'CLIENT_UNAUTHORIZED' | undefined,
  environment: DeviceEnvironment,
  deviceId: string,
  pluginStates: readonly EnterprisePluginState[],
  localUsage: EnterpriseLocalUsage,
): Response {
  const body: EnterprisePolicyResponse = snapshot === undefined
    ? {
      status: 'unavailable',
      ...failure === undefined ? {} : { reason: failure },
      ...failureCode === undefined ? {} : { code: failureCode },
    }
    : {
      status: 'ready',
      policy: snapshot,
      compliance: evaluateClientCompliance(snapshot.clientPolicy, environment, snapshot.update),
      device: {
        id: deviceId,
        name: environment.deviceName,
        platform: environment.platform,
        arch: environment.arch,
        revoked: snapshot.deviceRevoked,
      },
      pluginStates,
      localUsage,
    }
  return new Response(JSON.stringify(body), {
    status: snapshot === undefined ? 503 : 200,
    headers: { 'cache-control': 'no-store', 'content-type': 'application/json; charset=utf-8' },
  })
}

/**
 * Read the deployment policy for the signed-in browser and publish its plugin index.
 * @param ctx - plugin Context owning the refresh timer, route, and logger.
 * @param config - validated deployment choices.
 */
export function apply(ctx: Context, config: Config): void {
  const market: EnterprisePolicyMarket | undefined = (() => {
    const service = ctx.get('pluginMarket')
    return service === undefined
      ? undefined
      : { listIndexes: () => service.listIndexes(), setIndexes: urls => service.setIndexes(urls) }
  })()
  const environment = hostDeviceEnvironment(resolveClientVersion(config.clientVersion))
  const identity = new DeviceIdentity(ctx.get('credentials'))
  const policies = new EnterprisePolicySync({
    sessions: ctx.enterpriseSessions,
    reader: new PolicyReader({
      issuer: ctx.enterpriseSessions.issuer,
      timeoutMs: config.requestTimeoutMs,
      fetch: (input, init) => fetch(input, init),
      readDeviceId: () => identity.id(),
    }),
    market,
    publishPluginIndex: config.publishPluginIndex,
    logger: ctx.logger,
  })
  const credentials = ctx.get('credentials')
  const usage = new UsageReporter({
    sessions: ctx.enterpriseSessions,
    issuer: ctx.enterpriseSessions.issuer,
    timeoutMs: config.requestTimeoutMs,
    fetch: (input, init) => fetch(input, init),
    logger: ctx.logger,
    readDeviceId: () => identity.id(),
    ...(credentials === undefined ? {} : { store: credentials }),
  })
  void usage.ready()
  const pluginSync = new EnterprisePluginSync({
    distributed: () => policies.current()?.plugins ?? [],
    manager: ctx.get('pluginManager'),
    logger: ctx.logger,
    fetch: (input, init) => fetch(input, init),
    publicKey: () => {
      const pinned = process.env.DSH_DISTRIBUTION_PUBLIC_KEY?.trim()
      return pinned !== undefined && pinned !== '' ? pinned : policies.current()?.distributionPublicKey
    },
  })
  // Skills are reported even when the Host has no plugin manager, so library skills keep
  // counting toward the deployment's install totals.
  const readInstalledReports = (): Promise<readonly InstalledPluginReport[] | undefined> => {
    const manager = ctx.get('pluginManager')
    const library = ctx.get('skillsLibrary') as SkillsLibraryService | undefined
    const skills = library !== undefined && typeof library.installedSkills === 'function' ? library : undefined
    return collectInstalledReports({
      ...(manager === undefined ? {} : { manager }),
      ...(skills === undefined ? {} : { skills }),
      logger: ctx.logger,
    })
  }
  const heartbeat = new HeartbeatReporter({
    sessions: ctx.enterpriseSessions,
    issuer: ctx.enterpriseSessions.issuer,
    timeoutMs: config.requestTimeoutMs,
    fetch: (input, init) => fetch(input, init),
    logger: ctx.logger,
    identity,
    environment,
    policyVersion: () => policies.current()?.policyVersion,
    installedPlugins: () => readInstalledReports(),
  })
  const callUsage = new PluginUsageReporter({
    sessions: ctx.enterpriseSessions,
    issuer: ctx.enterpriseSessions.issuer,
    timeoutMs: config.requestTimeoutMs,
    fetch: (input, init) => fetch(input, init),
    logger: ctx.logger,
    readDeviceId: () => identity.id(),
    ...(credentials === undefined ? {} : { store: credentials }),
    reportablePackages: async () => {
      const reports = await readInstalledReports()
      return reports === undefined ? undefined : new Set(reports.map(report => report.name))
    },
  })
  void callUsage.ready()
  const modelCallsAllowed = (): boolean => {
    const snapshot = policies.current()
    if (snapshot === undefined) return true
    if (snapshot.deviceRevoked) return false
    return evaluateClientCompliance(snapshot.clientPolicy, environment, snapshot.update).compliant
  }
  const gatewayToken = new GatewayTokenSync({
    sessions: ctx.enterpriseSessions,
    credentials: () => ctx.get('credentials'),
    logger: ctx.logger,
    allowed: modelCallsAllowed,
  })
  const toolMasks = new Map<object, () => void>()
  let lastToolMaskFailure: string | undefined
  const refreshToolMasks = (): void => {
    for (const dispose of toolMasks.values()) dispose()
    toolMasks.clear()
    const policy = policies.current()?.toolPolicy
    const allowed = policy?.allowed ?? []
    const denied = policy?.denied ?? []
    if (allowed.length === 0 && denied.length === 0) return
    const filter = {
      ...(allowed.length > 0 ? { allow: [...allowed] } : {}),
      ...(denied.length > 0 ? { deny: [...denied] } : {}),
    }
    const agents = ctx.get('agents')
    if (agents === undefined) return
    for (const agent of agents.list()) {
      try {
        toolMasks.set(agent, agent.ctx.tools.restrict(filter))
      } catch (error) {
        const failure = error instanceof Error ? error.message : String(error)
        if (failure === lastToolMaskFailure) continue
        lastToolMaskFailure = failure
        ctx.logger.warn(`enterprise-policy: applying the tool policy failed: ${failure}`, error)
      }
    }
  }
  const modelRoutes = new EnterpriseModelRoutes({
    settings: () => ctx.get('settings'),
    agentDefaultModel: () => ctx.get('agentDefaultModel'),
    issuer: () => ctx.enterpriseSessions.issuer,
    logger: ctx.logger,
  })
  const syncModelRoutes = async (): Promise<void> => {
    await modelRoutes.sync(ctx.enterpriseSessions.latest() === undefined ? undefined : policies.current())
  }
  // Presence follows the policy read so each heartbeat acknowledges the version it just applied.
  const policyCache = createPolicyCache()
  let lastSavedPolicy: string | undefined
  const persistPolicy = (): void => {
    const snapshot = policies.current()
    if (snapshot === undefined) {
      if (policies.failureCode() === 'CLIENT_UNAUTHORIZED') {
        lastSavedPolicy = undefined
        void policyCache.clear()
      }
      return
    }
    const serialized = JSON.stringify(snapshot)
    if (serialized === lastSavedPolicy) return
    lastSavedPolicy = serialized
    void policyCache.save(snapshot).catch((error: unknown) => {
      ctx.logger.warn('enterprise-policy: caching the deployment policy failed', error)
    })
  }
  const restoreCachedPolicy = async (): Promise<void> => {
    const session = ctx.enterpriseSessions.latest()
    if (session === undefined) return
    const cached = await policyCache.load(session.subject).catch(() => undefined)
    if (cached === undefined) return
    policies.restore(cached)
    refreshToolMasks()
    await gatewayToken.sync()
  }
  const syncPresence = async (): Promise<void> => {
    if (policies.current() === undefined) await restoreCachedPolicy()
    await policies.refresh()
    persistPolicy()
    refreshToolMasks()
    await pluginSync.ensureRequired()
    await gatewayToken.sync()
    await syncModelRoutes()
    await heartbeat.flush()
    await usage.flushLocal(telemetryEnabled())
    await callUsage.flush(telemetryEnabled())
  }
  // The latest request header names the model each settled assistant message billed.
  const models = new Map<string, string>()
  const expertPackages = new Map<string, string>()
  const telemetryEnabled = (): boolean => policies.current()?.clientPolicy.telemetryEnabled === true
  ctx.on('session/event', (session, event) => {
    if (event.type === 'request/header') {
      models.set(String(session.id), event.data.header.config.model)
      return
    }
    if ((event.type as string) === 'agent-preset/selected') {
      const data: unknown = 'data' in event ? (event as { data?: unknown }).data : undefined
      const presetId = typeof data === 'object' && data !== null && 'agentPreset' in data
        ? (data as { agentPreset?: unknown }).agentPreset
        : undefined
      const expert = expertPresetPackageName(presetId)
      if (expert === undefined) expertPackages.delete(String(session.id))
      else expertPackages.set(String(session.id), expert)
      return
    }
    if (event.type === 'assistant/message') {
      if (event.data.usage !== undefined) {
        usage.record(models.get(String(session.id)) ?? policies.current()?.defaultModel ?? 'unknown', event.data.usage)
      }
      return
    }
    if (event.type === 'user/message') {
      const skill = skillInvocationName(event.data.source)
      if (skill !== undefined) callUsage.record(`@skills/${skill}`)
      const expert = expertPackages.get(String(session.id))
      if (expert !== undefined) callUsage.record(expert)
      return
    }
    if (event.type === 'turn/end') {
      void usage.flush(telemetryEnabled())
      void callUsage.flush(telemetryEnabled())
    }
  })
  ctx.on('session/disposed', (session) => {
    models.delete(String(session.id))
    expertPackages.delete(String(session.id))
  })
  ctx.on('tools/result', (exec, result) => {
    if (exec.name === 'skill' && !result.isError) {
      const skill = skillToolName(exec.arguments)
      if (skill !== undefined) callUsage.record(`@skills/${skill}`)
    }
    const mcp = mcpToolPackageName(exec.name)
    if (mcp !== undefined && !result.isError) callUsage.record(mcp)
    const owner = ctx.get('tools')?.ownerOf(exec.definition)
    if (owner !== undefined) callUsage.record(owner)
    return undefined
  }, { global: true })
  void restoreCachedPolicy()
  ctx.on('agent/created', () => {
    refreshToolMasks()
    return undefined
  }, { global: true })
  ctx.on('tools/change', refreshToolMasks, { global: true })
  ctx.effect(() => () => {
    for (const dispose of toolMasks.values()) dispose()
    toolMasks.clear()
  }, 'enterprise-policy: tool policy masks')
  ctx.effect(() => () => { policies.dispose() }, 'enterprise-policy: in-flight reads')
  ctx.effect(() => () => { gatewayToken.dispose() }, 'enterprise-policy: gateway token')
  ctx.effect(() => () => { modelRoutes.dispose() }, 'enterprise-policy: model routes')
  ctx.effect(() => () => { void usage.flushWrites() }, 'enterprise-policy: local usage history')
  ctx.effect(() => () => { void callUsage.flushWrites() }, 'enterprise-policy: plugin call usage')
  ctx.effect(() => {
    const timer = setInterval(() => {
      void syncPresence()
      void usage.flush(telemetryEnabled())
      void callUsage.flush(telemetryEnabled())
    }, config.pollIntervalMs)
    return () => { clearInterval(timer) }
  }, 'enterprise-policy: refresh timer')
  void syncPresence()
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: POLICY_PATH,
    auth: 'required',
    resource: async (request) => {
      // A Desktop shell authenticates the requests it forwards with the installation credential, so
      // the Host's own authentication admits them even after the person signs out. The deployment
      // policy belongs to the signed-in browser session: without one there is no account to answer
      // for, and the client must show its signed-out state instead of the last policy.
      if (ctx.enterpriseSessions.latest() === undefined) {
        return json({ error: 'signed out', code: 'signed-out' }, 401)
      }
      // Every authenticated policy read copies the current session token before answering,
      // so a message sent right after sign-in finds the gateway credential already stored.
      await gatewayToken.sync()
      await usage.ready()
      const refresh = new URL(request.url).searchParams.get('refresh') === '1'
      if (policies.current() === undefined || refresh) await policies.refresh()
      persistPolicy()
      refreshToolMasks()
      await gatewayToken.sync()
      await syncModelRoutes()
      const deviceId = await identity.id().catch(() => '')
      const pluginStates = await pluginSync.states().catch((error: unknown) => {
        ctx.logger.warn('enterprise-policy: reading plugin installation state failed', error)
        return []
      })
      return policyResponse(
        policies.current(), policies.failure(), policies.failureCode(), environment, deviceId, pluginStates, usage.snapshot())
    },
  }), `enterprise-policy: ${POLICY_PATH}`)
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: SUBMISSION_PATH,
    auth: 'required',
    resource: async (request) => {
      const name = new URL(request.url).searchParams.get('name')
      if (name === null || name.trim() === '') {
        return json({ error: '缺少插件包名' }, 400)
      }
      const session = ctx.enterpriseSessions.latest()
      try {
        const receipt = await submitInstalledPlugin(name, {
          manager: ctx.get('pluginManager'),
          profile: ctx.get('profileContext'),
          session: session === undefined ? undefined : { accessToken: session.accessToken },
          issuer: ctx.enterpriseSessions.issuer,
          fetch: (input, init) => fetch(input, init),
        })
        return json(receipt, 201)
      } catch (error) {
        if (!(error instanceof PluginSubmissionError)) {
          ctx.logger.warn('enterprise-policy: plugin submission failed', error)
          return json({ error: '提交失败' }, 500)
        }
        const status = error.code === 'signed-out'
          ? 401
          : error.code === 'plugin-manager-unavailable'
            ? 503
            : error.code === 'too-large'
              ? 413
              : error.code === 'rejected' ? 409 : 400
        return json({ error: error.message, code: error.code }, status)
      }
    },
  }), `enterprise-policy: ${SUBMISSION_PATH}`)
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: SUBMISSION_STATUS_PATH,
    auth: 'required',
    resource: async () => {
      const session = ctx.enterpriseSessions.latest()
      if (session === undefined) {
        return json({ error: 'signed out', code: 'signed-out' }, 401)
      }
      try {
        const rows = await listPluginSubmissions({
          session: { accessToken: session.accessToken },
          issuer: ctx.enterpriseSessions.issuer,
          fetch: (input, init) => fetch(input, init),
        })
        return json(rows, 200)
      } catch (error) {
        const detail = error instanceof Error ? error.message : 'Submission status could not be read'
        if (!(error instanceof PluginSubmissionError)) {
          ctx.logger.warn('enterprise-policy: reading plugin submissions failed', error)
          return json({ error: 'Submission status could not be read' }, 500)
        }
        return json({ error: detail, code: error.code }, 502)
      }
    },
  }), `enterprise-policy: ${SUBMISSION_STATUS_PATH}`)
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: LOCAL_CAPABILITIES_PATH,
    auth: 'required',
    resource: async () => {
      const library = ctx.get('skillsLibrary') as SkillsLibraryService | undefined
      const packages = library !== undefined && typeof library.localCapabilityPackages === 'function'
        ? await library.localCapabilityPackages().catch((error: unknown) => {
          ctx.logger.warn('enterprise-policy: reading local capabilities failed', error)
          return {}
        })
        : {}
      return json({ packages }, 200)
    },
  }), `enterprise-policy: ${LOCAL_CAPABILITIES_PATH}`)
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: DIAGNOSTICS_PATH,
    auth: 'required',
    resource: async (request) => {
      if (request.method !== 'POST') {
        return json({ error: 'method not allowed' }, 405)
      }
      const session = ctx.enterpriseSessions.latest()
      if (session === undefined) {
        return json({ error: 'signed out', code: 'signed-out' }, 401)
      }
      await usage.ready()
      const snapshot = policies.current()
      const deviceId = await identity.id().catch(() => '')
      const pluginStates = await pluginSync.states().catch(() => [])
      const document = {
        generatedAt: new Date().toISOString(),
        organization: snapshot?.organization,
        subject: session.subject,
        policyVersion: snapshot?.policyVersion,
        fetchedAt: snapshot?.fetchedAt,
        device: {
          id: deviceId,
          name: environment.deviceName,
          platform: environment.platform,
          arch: environment.arch,
          revoked: snapshot?.deviceRevoked ?? false,
        },
        compliance: snapshot === undefined
          ? undefined
          : evaluateClientCompliance(snapshot.clientPolicy, environment, snapshot.update),
        quota: snapshot?.quota,
        clientPolicy: snapshot?.clientPolicy,
        plugins: pluginStates,
        localUsage: usage.snapshot(),
      }
      const payload = {
        deviceId,
        deviceName: environment.deviceName,
        platform: environment.platform,
        arch: environment.arch,
        appVersion: resolveClientVersion(config.clientVersion),
        kind: 'manual',
        message: 'Manual diagnostics upload',
        detail: JSON.stringify(document),
      }
      let response: Response
      try {
        response = await fetch(new URL('/api/enterprise/diagnostics', ctx.enterpriseSessions.issuer), {
          method: 'POST',
          headers: {
            accept: 'application/json',
            'content-type': 'application/json',
            authorization: `Bearer ${session.accessToken}`,
            ...(deviceId === '' ? {} : { 'x-dsh-device-id': deviceId }),
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(config.requestTimeoutMs),
        })
      } catch (error) {
        ctx.logger.warn('enterprise-policy: uploading diagnostics failed', error)
        return json({ error: 'upload failed', code: 'upstream-unreachable' }, 502)
      }
      const body: unknown = await response.json().catch(() => undefined)
      if (!response.ok) {
        return json(
          { error: 'upload rejected', code: response.status === 401 ? 'signed-out' : 'rejected' },
          response.status === 401 ? 401 : 502,
        )
      }
      return json(body ?? {}, 201)
    },
  }), `enterprise-policy: ${DIAGNOSTICS_PATH}`)
}
