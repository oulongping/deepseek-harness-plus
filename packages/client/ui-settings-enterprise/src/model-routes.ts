/**
 * Synchronizes deployment-pushed OpenAI models into the mounted pi-ai adapter.
 * Anthropic models keep using the native `llm-deepseek` route; OpenAI Chat and
 * Responses models are registered as two gateway-backed pi-ai provider routes
 * whose credential reference is the existing enterprise gateway token.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/model-routes
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent-default-model'
import type {} from '@deepseek-ai/dsh-settings'
import { GATEWAY_TOKEN_REF } from './gateway-token.ts'
import type { EnterprisePolicyModel, EnterprisePolicySnapshot } from './types.ts'

/** Settings namespace of the mounted pi-ai adapter in the base bundle. */
export const PI_AI_NAMESPACE = 'llm-pi-ai'
/** Provider route receiving deployed OpenAI Chat Completions models. */
export const OPENAI_CHAT_ROUTE = 'enterprise-openai-chat'
/** Provider route receiving deployed OpenAI Responses models. */
export const OPENAI_RESPONSES_ROUTE = 'enterprise-openai-responses'

/** The minimal pi-ai route profile shape this module writes. */
export interface EnterprisePiAiProfile {
  readonly displayName: string
  readonly apiKeyEnv: string
  readonly api: 'openai-completions' | 'openai-responses'
  readonly baseURL: string
  readonly models: readonly {
    readonly id: string
    readonly name: string
    readonly contextWindow?: number
  }[]
}

/** Services the route synchronizer reads and updates. */
export interface EnterpriseModelRouteDeps {
  /** Settings form service, absent when the profile mounts none. */
  readonly settings: () => Pick<Context['settings'], 'describe' | 'mutate'> | undefined
  /** Default model selection service, absent when the profile mounts none. */
  readonly agentDefaultModel: () => Pick<Context['agentDefaultModel'], 'currentSelection' | 'saveSelection'> | undefined
  /** Deployment issuer; the enterprise gateway lives at `/api/enterprise/llm` under it. */
  readonly issuer: () => string
  /** Host logger receiving one warning per failure class. */
  readonly logger: { warn(message: string, error?: unknown): void }
}

/** @param error - a rejection. @returns its message without rendering a non-Error as `unknown`. */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** @param issuer - deployment issuer URL. @returns the gateway base URL, without a trailing slash. */
export function enterpriseGatewayBaseURL(issuer: string): string {
  return `${issuer.replace(/\/+$/u, '')}/api/enterprise/llm`
}

/**
 * Build the managed pi-ai provider profiles for the current deployment snapshot.
 * @param snapshot - latest signed-in deployment policy, absent when signed out.
 * @param gatewayBaseURL - enterprise gateway base URL reachable from this Host.
 * @returns profiles keyed by their managed route ids; empty without OpenAI models.
 */
export function enterprisePiAiProfiles(
  snapshot: EnterprisePolicySnapshot | undefined,
  gatewayBaseURL: string,
): Record<string, EnterprisePiAiProfile> {
  if (snapshot === undefined) return {}
  const profiles: Record<string, EnterprisePiAiProfile> = {}
  const groups: readonly (readonly [EnterprisePolicyModel['protocol'], typeof OPENAI_CHAT_ROUTE | typeof OPENAI_RESPONSES_ROUTE, EnterprisePiAiProfile['api'], string])[] = [
    ['openai-chat', OPENAI_CHAT_ROUTE, 'openai-completions', 'OpenAI Chat'],
    ['openai-responses', OPENAI_RESPONSES_ROUTE, 'openai-responses', 'OpenAI Responses'],
  ]
  for (const [protocol, route, api, displayName] of groups) {
    const seen = new Set<string>()
    const models = snapshot.models.flatMap((model) => {
      if (model.protocol !== protocol || model.id.length === 0 || seen.has(model.id)) return []
      seen.add(model.id)
      return [{
        id: model.id,
        name: model.name.length > 0 ? model.name : model.id,
        ...(model.contextWindow > 0 ? { contextWindow: model.contextWindow } : {}),
      }]
    })
    if (models.length === 0) continue
    profiles[route] = {
      displayName,
      apiKeyEnv: String(GATEWAY_TOKEN_REF),
      api,
      baseURL: gatewayBaseURL,
      models,
    }
  }
  return profiles
}

/** @param model - deployment model whose protocol is inspected. @returns the pi-ai route serving it, or undefined for Anthropic. */
export function piAiRouteForModel(model: EnterprisePolicyModel): string | undefined {
  if (model.protocol === 'openai-chat') return OPENAI_CHAT_ROUTE
  if (model.protocol === 'openai-responses') return OPENAI_RESPONSES_ROUTE
  return undefined
}

/**
 * Applies deployment model routes to the pi-ai settings section and keeps the
 * default model selection aligned when the deployment pushes an OpenAI default.
 */
export class EnterpriseModelRoutes {
  private appliedProfiles = ''
  private appliedDefault = ''
  private lastFailure: string | undefined
  private disposed = false

  /** @param deps - settings, default-selection, issuer, and logger dependencies. */
  constructor(private readonly deps: EnterpriseModelRouteDeps) {}

  /**
   * Synchronize managed routes and default selection with one policy snapshot.
   * @param snapshot - latest policy, absent after sign-out.
   * @returns fulfillment after the update attempt settles.
   */
  async sync(snapshot: EnterprisePolicySnapshot | undefined): Promise<void> {
    if (this.disposed) return
    try {
      await this.syncProfiles(snapshot)
      await this.syncDefault(snapshot)
      this.lastFailure = undefined
    } catch (error) {
      if (this.isDisposed()) return
      const failure = messageOf(error)
      if (failure === this.lastFailure) return
      this.lastFailure = failure
      this.deps.logger.warn(`enterprise-policy: synchronizing model routes failed: ${failure}`, error)
    }
  }

  /** Stop applying later synchronization results. */
  dispose(): void {
    this.disposed = true
  }

  private isDisposed(): boolean {
    return this.disposed
  }

  private async syncProfiles(snapshot: EnterprisePolicySnapshot | undefined): Promise<void> {
    const desired = enterprisePiAiProfiles(snapshot, enterpriseGatewayBaseURL(this.deps.issuer()))
    const key = JSON.stringify(desired)
    if (key === this.appliedProfiles) return
    const settings = this.deps.settings()
    if (settings === undefined) return
    const descriptor = settings.describe().find(row => row.ns === PI_AI_NAMESPACE)
    if (descriptor === undefined) return
    const providers = (descriptor.value as { providers?: Record<string, unknown> } | undefined)?.providers
    const managedPresent = [OPENAI_CHAT_ROUTE, OPENAI_RESPONSES_ROUTE].some(route =>
      providers !== undefined && Object.hasOwn(providers, route))
    if (Object.keys(desired).length === 0 && !managedPresent) {
      this.appliedProfiles = key
      return
    }
    const ops = [OPENAI_CHAT_ROUTE, OPENAI_RESPONSES_ROUTE].map((route) => {
      const profile = desired[route]
      return profile === undefined
        ? { op: 'unset' as const, path: ['providers', route] }
        : { op: 'set' as const, path: ['providers', route], value: profile }
    })
    await settings.mutate(PI_AI_NAMESPACE, ops, descriptor.revision)
    this.appliedProfiles = key
  }

  private async syncDefault(snapshot: EnterprisePolicySnapshot | undefined): Promise<void> {
    if (snapshot === undefined || snapshot.defaultModel.length === 0) return
    const model = snapshot.models.find(candidate => candidate.id === snapshot.defaultModel)
      ?? snapshot.models.find(candidate => candidate.id.toLowerCase() === snapshot.defaultModel.toLowerCase())
    if (model === undefined) return
    const route = piAiRouteForModel(model)
    if (route === undefined) return
    const key = `${route}|${model.id}`
    if (key === this.appliedDefault) return
    const defaults = this.deps.agentDefaultModel()
    if (defaults === undefined) return
    const current = defaults.currentSelection()
    if (current.provider !== route || current.model !== model.id) {
      await defaults.saveSelection({ provider: route, model: model.id })
    }
    this.appliedDefault = key
  }
}
