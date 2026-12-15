/**
 * Optional deployment-managed model catalog. A private deployment provides the
 * `deploymentModels` Client service; the Models page then lists the models the
 * deployment publishes and refuses local additions the deployment forbids.
 * Without the service the page behaves as an unmanaged installation.
 */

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
