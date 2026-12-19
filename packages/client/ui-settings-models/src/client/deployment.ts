/**
 * Optional deployment-managed model catalog. A private deployment provides the
 * `deploymentModels` Client service; the Models page then lists the models the
 * deployment publishes and refuses local additions the deployment forbids.
 * Without the service the page behaves as an unmanaged installation.
 *
 * The tracker and helpers here own the policy subscription, fact comparison,
 * and model-id reads so `store.ts` only keeps the integration points into the
 * Models page state.
 */
import type { SettingsNamespaceView } from '@deepseek-ai/dsh-api-remotes/client'
import type { SettingsSchemaOperations } from './schema-operations.ts'
import type { ProviderRow } from './store.ts'

/** One model a deployment publishes for its accounts. */
export interface DeploymentModel {
  /** Provider-owned model id. */
  readonly id: string
}

/** Model facts a deployment publishes for the signed-in account. */
export interface DeploymentModelPolicy {
  /** Models the deployment allows, in catalog order. */
  readonly models: readonly DeploymentModel[]
  /** Whether clients may add models beside the deployment catalog. */
  readonly allowCustomModels: boolean
}

/** Latest policy read state, subscribed like any settings hook. */
export interface DeploymentModelState {
  /** Latest successful snapshot; absent before the first read. */
  readonly policy: DeploymentModelPolicy | undefined
}

/** Read and subscription face of {@link DeploymentModelsService}. */
export interface DeploymentModelSubscription {
  /** @returns the latest published state. */
  getSnapshot(): DeploymentModelState
  /**
   * @param listener - called after every publication.
   * @returns the unsubscribe function.
   */
  subscribe(listener: () => void): () => void
}

/** Deployment-managed model catalog read through an optional Client service. */
export interface DeploymentModelsService {
  /** Latest policy read state. */
  readonly policy: DeploymentModelSubscription
  /**
   * Read the policy when this page holds no snapshot yet.
   * @returns fulfillment after the attempt settles; the outcome is visible in {@link policy}.
   */
  ensure(): Promise<void>
}

/** Deployment facts the Models page reads from the deployment policy. */
export interface DeploymentFacts {
  /** Published model ids, in catalog order. */
  readonly modelIds: readonly string[]
  /** Whether local models may be added beside the deployment catalog. */
  readonly allowCustomModels: boolean
}

/**
 * @param state - latest deployment policy read, absent when no deployment publishes one.
 * @returns published model ids and whether local models may be added.
 */
export function deploymentFacts(state: DeploymentModelState | undefined): DeploymentFacts {
  const policy = state?.policy
  return policy === undefined
    ? { modelIds: [], allowCustomModels: true }
    : { modelIds: policy.models.map(model => model.id), allowCustomModels: policy.allowCustomModels }
}

/**
 * @param left - previous deployment facts.
 * @param right - next deployment facts.
 * @returns whether the page must reload.
 */
export function factsChanged(left: DeploymentFacts, right: DeploymentFacts): boolean {
  return left.allowCustomModels !== right.allowCustomModels
    || left.modelIds.length !== right.modelIds.length
    || left.modelIds.some((id, index) => id !== right.modelIds[index])
}

/**
 * Effective model ids of one provider row's profile.
 * @param row - provider row whose settings namespace holds the model array.
 * @param namespaces - resolved settings namespaces from the page snapshot.
 * @param schema - settings schema and path operations.
 * @returns model ids the provider currently serves, in catalog order.
 */
export function providerModelIds(
  row: ProviderRow,
  namespaces: ReadonlyMap<string, SettingsNamespaceView>,
  schema: SettingsSchemaOperations,
): readonly string[] {
  const namespace = namespaces.get(row.entry.settingsNs)
  if (namespace === undefined) return []
  const profile = schema.getPath(namespace.value, row.entry.settingsPath)
  if (typeof profile !== 'object' || profile === null) return []
  const models = (profile as { models?: unknown }).models
  if (!Array.isArray(models)) return []
  return models.flatMap(entry => typeof entry === 'object' && entry !== null
    && typeof (entry as { id?: unknown }).id === 'string'
    ? [(entry as { id: string }).id]
    : [])
}

/**
 * @param row - provider row whose profile models are checked.
 * @param namespaces - resolved settings namespaces from the page snapshot.
 * @param schema - settings schema and path operations.
 * @param managed - model ids the deployment publishes.
 * @returns the row's model ids the deployment manages, which render read-only.
 */
export function managedModelIdsFor(
  row: ProviderRow,
  namespaces: ReadonlyMap<string, SettingsNamespaceView>,
  schema: SettingsSchemaOperations,
  managed: ReadonlySet<string>,
): readonly string[] {
  return providerModelIds(row, namespaces, schema).filter(id => managed.has(id))
}

/** Follows the optional deployment service and reports policy facts the page renders. */
export class DeploymentModelsTracker {
  private state: DeploymentFacts = { modelIds: [], allowCustomModels: true }
  private subscription: (() => void) | undefined
  private disposed = false

  /**
   * @param deployment - reads the optional deployment service.
   * @param onChange - receives each new deployment fact set.
   * @param onReload - reloads the page when a subscribed policy change moves a fact.
   */
  constructor(
    private readonly deployment: () => DeploymentModelsService | undefined,
    private readonly onChange: (facts: DeploymentFacts) => void,
    private readonly onReload: () => void,
  ) {}

  /** @returns the latest deployment facts the page renders. */
  get facts(): DeploymentFacts {
    return this.state
  }

  /**
   * Follow the deployment policy the first time its service is reachable.
   * Published model ids and local-model permission change rarely, so only a
   * moved fact reloads the page instead of every policy refresh tick.
   */
  bind(): void {
    if (this.disposed) return
    const service = this.deployment()
    if (service === undefined || this.subscription !== undefined) return
    const publish = (state: DeploymentModelState | undefined, reload: boolean): void => {
      const next = deploymentFacts(state)
      const changed = factsChanged(this.state, next)
      this.state = next
      this.onChange(next)
      if (reload && changed) this.onReload()
    }
    publish(service.policy.getSnapshot(), false)
    this.subscription = service.policy.subscribe(() => { publish(service.policy.getSnapshot(), true) })
    void service.ensure()
  }

  /** Stop following deployment policy changes. */
  dispose(): void {
    this.disposed = true
    this.subscription?.()
    this.subscription = undefined
  }
}
