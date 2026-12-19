/**
 * Host half of the enterprise settings surface. It reads the private
 * deployment's policy for the signed-in browser, keeps the private plugin
 * index in the Host plugin market, and answers the browser's policy route.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise
 */
import { createRequire } from 'node:module'
import type { Context } from '@deepseek-ai/cordis'
import Schema from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-credentials'
import type {} from '@deepseek-ai/dsh-enterprise-auth'
import type {} from '@deepseek-ai/dsh-host-webserver'
import type {} from '@deepseek-ai/dsh-plugin-manager'
import type {} from '@deepseek-ai/dsh-plugin-market'
import type {} from '@deepseek-ai/dsh-session'
import { evaluateClientCompliance } from './compliance.ts'
import { EnterprisePolicySync, type EnterprisePolicyMarket } from './enterprise-policy.ts'
import { EnterpriseModelRoutes } from './model-routes.ts'
import { GatewayTokenSync } from './gateway-token.ts'
import { DeviceIdentity, HeartbeatReporter, hostDeviceEnvironment, type DeviceEnvironment } from './heartbeat.ts'
import { EnterprisePluginSync } from './plugin-sync.ts'
import { PolicyReader } from './policy.ts'
import { PluginSubmissionError, submitInstalledPlugin } from './submission.ts'
import type {
  EnterpriseLocalUsage, EnterprisePluginState, EnterprisePolicyResponse, EnterprisePolicySnapshot,
} from './types.ts'
import { UsageReporter } from './usage.ts'

export type {
  EnterpriseClientPolicy, EnterpriseCompliance, EnterpriseComplianceIssue, EnterpriseIdentity, EnterpriseLocalUsage,
  EnterprisePlugin, EnterprisePluginDistribution, EnterprisePluginState, EnterprisePolicyModel,
  EnterprisePolicyResponse, EnterprisePolicySnapshot, EnterpriseQuota, EnterpriseRelease, EnterpriseUpdate,
  EnterpriseUsageDay, EnterpriseUsageModel,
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
  const heartbeat = new HeartbeatReporter({
    sessions: ctx.enterpriseSessions,
    issuer: ctx.enterpriseSessions.issuer,
    timeoutMs: config.requestTimeoutMs,
    fetch: (input, init) => fetch(input, init),
    logger: ctx.logger,
    identity,
    environment,
    policyVersion: () => policies.current()?.policyVersion,
  })
  const gatewayToken = new GatewayTokenSync({
    sessions: ctx.enterpriseSessions,
    credentials: () => ctx.get('credentials'),
    logger: ctx.logger,
  })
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
  const syncPresence = async (): Promise<void> => {
    await policies.refresh()
    await pluginSync.ensureRequired()
    await gatewayToken.sync()
    await syncModelRoutes()
    await heartbeat.flush()
    await usage.flushLocal(telemetryEnabled())
  }
  // The latest request header names the model each settled assistant message billed.
  const models = new Map<string, string>()
  const telemetryEnabled = (): boolean => policies.current()?.clientPolicy.telemetryEnabled === true
  ctx.on('session/event', (session, event) => {
    if (event.type === 'request/header') {
      models.set(String(session.id), event.data.header.config.model)
      return
    }
    if (event.type === 'assistant/message') {
      if (event.data.usage !== undefined) {
        usage.record(models.get(String(session.id)) ?? policies.current()?.defaultModel ?? 'unknown', event.data.usage)
      }
      return
    }
    if (event.type === 'turn/end') void usage.flush(telemetryEnabled())
  })
  ctx.on('session/disposed', (session) => { models.delete(String(session.id)) })
  ctx.effect(() => () => { policies.dispose() }, 'enterprise-policy: in-flight reads')
  ctx.effect(() => () => { gatewayToken.dispose() }, 'enterprise-policy: gateway token')
  ctx.effect(() => () => { modelRoutes.dispose() }, 'enterprise-policy: model routes')
  ctx.effect(() => () => { void usage.flushWrites() }, 'enterprise-policy: local usage history')
  ctx.effect(() => {
    const timer = setInterval(() => {
      void syncPresence()
      void usage.flush(telemetryEnabled())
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
}
