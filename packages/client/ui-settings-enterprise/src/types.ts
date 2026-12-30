/**
 * Enterprise policy values a private deployment returns to its DSH clients,
 * normalized at the Host wire boundary so the browser renders only complete
 * records.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/types
 */

/** Signed-in account the deployment policy applies to. */
export interface EnterpriseIdentity {
  /** Verified subject identifier. */
  readonly subject: string
  /** Display name, when the deployment provides one. */
  readonly name: string | undefined
  /** Email address, when the deployment provides one. */
  readonly email: string | undefined
  /** Department the deployment assigns, empty when none is assigned. */
  readonly department: string
  /** Team inside the department, empty when none is assigned. */
  readonly team: string
  /** Role names the deployment grants this account. */
  readonly roles: readonly string[]
  /** DSH host instance this account is bound to, empty when the deployment publishes none. */
  readonly instance: string
}

/** Wire protocol a deployment model's provider expects. */
export type EnterpriseModelProtocol = 'anthropic' | 'openai-chat' | 'openai-responses'

/** One model the deployment allows clients to select. */
export interface EnterprisePolicyModel {
  /** Provider-owned model id. */
  readonly id: string
  /** Display name. */
  readonly name: string
  /** Provider label. */
  readonly provider: string
  /** Context window in tokens, or zero when the deployment does not publish one. */
  readonly contextWindow: number
  /** Advertised capabilities in display order. */
  readonly capabilities: readonly string[]
  /** Wire protocol the provider expects; defaults to Anthropic Messages. */
  readonly protocol: EnterpriseModelProtocol
}

/** Distribution level the administrator assigns to one approved enterprise plugin. */
export type EnterprisePluginDistribution = 'REQUIRED' | 'RECOMMENDED' | 'OPTIONAL'

/** One approved enterprise plugin the deployment distributes to this account. */
export interface EnterprisePlugin {
  /** npm package name. */
  readonly name: string
  /** Display title. */
  readonly title: string
  /** One-line description. */
  readonly description: string
  /** Author shown for the plugin: submitting account's display name, empty for administrator-created entries. */
  readonly author: string
  /** Approved version. */
  readonly version: string
  /** Install spec accepted by the plugin installer. */
  readonly spec: string
  /** Whether the plugin is required, recommended, or optional. */
  readonly distribution: EnterprisePluginDistribution
  /** Distinct installations reporting this package across all clients. */
  readonly installs: number
  /** Artifact downloads recorded across this package's published versions and all clients. */
  readonly downloads: number
  /** Tool calls and skill loads reported by all clients for this package. */
  readonly calls: number
  /** SHA-256 hex digest of the uploaded package, when the deployment publishes one. */
  readonly sha256?: string
  /** Base64 Ed25519 signature of the uploaded package, when the deployment publishes one. */
  readonly signature?: string
}

/** Installation state of one distributed plugin in this profile. */
export interface EnterprisePluginState {
  /** npm package name. */
  readonly name: string
  /** Whether the profile declares the package. */
  readonly installed: boolean
  /** Whether the bundle is enabled in this profile. */
  readonly enabled: boolean
  /** Installed version, empty when the package is absent. */
  readonly version: string
}

/** One local library capability that shares an enterprise market package name. */
export interface EnterpriseLocalCapability {
  /** Capability family the local entry belongs to. */
  readonly kind: 'skill' | 'expert' | 'mcp'
  /** Local skill name, expert id, or MCP server name. */
  readonly name: string
  /** Local display title, or the name when no title exists. */
  readonly title: string
  /** Whether the local skill is enabled; absent for experts and MCP servers. */
  readonly enabled?: boolean
}

/** Behavior the deployment requires from its clients. */
export interface EnterpriseClientPolicy {
  /** Lowest accepted client version. */
  readonly minVersion: string
  /** Update channel clients follow. */
  readonly updateChannel: string
  /** Whether clients report usage to the deployment. */
  readonly telemetryEnabled: boolean
  /** Platform identifiers the deployment accepts. */
  readonly allowedPlatforms: readonly string[]
  /** Whether custom model endpoints may reach public networks. */
  readonly allowExternalEndpoints: boolean
  /** Whether the deployment uploads sanitized diagnostics automatically. */
  readonly diagnosticsUpload: boolean
}

/** One published release in the deployment's update history. */
export interface EnterpriseRelease {
  /** Channel the release was published on. */
  readonly channel: string
  /** Published version. */
  readonly version: string
  /** Publication date as `YYYY-MM-DD`, absent when the deployment records none. */
  readonly publishedAt: string | null
  /** Short release note, empty when none was published. */
  readonly notes: string
  /** Detailed release items in display order. */
  readonly releaseNotes: readonly string[]
  /** Administrator rollback reason, empty for an ordinary release. */
  readonly rollbackReason: string
}

/** One client-policy requirement an installation does not meet. */
export type EnterpriseComplianceIssue = 'version' | 'platform' | 'update'

/** Whether this installation meets the deployment's client policy. */
export interface EnterpriseCompliance {
  /** True when no requirement is unmet. */
  readonly compliant: boolean
  /** Unmet requirements in reporting order. */
  readonly issues: readonly EnterpriseComplianceIssue[]
  /** Reported platform label. */
  readonly platform: string
  /** Reported client version, empty when the launcher provides none. */
  readonly version: string
  /** Required minimum version, empty when the deployment sets none. */
  readonly minVersion: string
}

/** The update the deployment publishes for the selected channel. */
export interface EnterpriseUpdate {
  /** Channel this update was published on. */
  readonly channel: string
  /** Published version. */
  readonly version: string
  /** Rollout percentage from 0 to 100. */
  readonly rolloutPercent: number
  /** Whether the update is required. */
  readonly mandatory: boolean
  /** Whether rollout is paused. */
  readonly paused: boolean
  /** Publication date as `YYYY-MM-DD`, absent before the administrator publishes. */
  readonly publishedAt: string | null
  /** Date by which a required update must be installed, when one is set. */
  readonly deadline: string | null
  /** Release notes. */
  readonly notes: string
  /** Detailed release items in display order. */
  readonly releaseNotes: readonly string[]
  /** Whether this installation falls inside the published rollout. */
  readonly eligible: boolean
  /** Whether an installation on a newer version may install this release (an administrator rollback). */
  readonly allowDowngrade: boolean
  /** Administrator rollback reason, empty for an ordinary release. */
  readonly rollbackReason: string
}

/** Monthly allowance and this month's usage. */
export interface EnterpriseQuota {
  /** Token allowance for the current month; zero means unlimited. */
  readonly monthlyTokens: number
  /** Cost allowance for the current month; zero means unlimited. */
  readonly monthlyCost: number
  /** Tokens used this month. */
  readonly usedTokens: number
  /** Cost used this month. */
  readonly usedCost: number
  /** Whether this month's usage reached either allowance. */
  readonly overLimit: boolean
  /** Action the deployment applies after the allowance is exhausted: `WARN`, `BLOCK`, or `DEGRADE`. */
  readonly overLimitAction: string
  /** Model clients should fall back to when the action is `DEGRADE`. */
  readonly degradeModel: string
}

/** Complete policy snapshot the Host read from the deployment. */
export interface EnterprisePolicySnapshot {
  /** Unix milliseconds when the Host read this policy. */
  readonly fetchedAt: number
  /** Version the deployment assigns to this policy document; empty when it publishes none. */
  readonly policyVersion: string
  /** Account the policy applies to. */
  readonly identity: EnterpriseIdentity
  /** Organization display name. */
  readonly organization: string
  /** Models the deployment allows. */
  readonly models: readonly EnterprisePolicyModel[]
  /** Model the deployment selects for new sessions. */
  readonly defaultModel: string
  /** Reasoning effort the deployment selects. */
  readonly reasoningEffort: string
  /** Required client behavior. */
  readonly clientPolicy: EnterpriseClientPolicy
  /** Published update for the selected channel, when the deployment publishes one. */
  readonly update: EnterpriseUpdate | null
  /** Monthly allowance and usage. */
  readonly quota: EnterpriseQuota
  /** Whether clients may add local models beside the deployment catalog. */
  readonly allowCustomModels: boolean
  /** Private plugin-market index the deployment publishes, when any. */
  readonly pluginIndexUrl: string | null
  /** Approved enterprise plugins the deployment distributes to this account. */
  readonly plugins: readonly EnterprisePlugin[]
  /** Unix milliseconds of this installation's last accepted heartbeat, absent when none was recorded. */
  readonly lastSeenAt: number | null
  /** Recent releases published for the selected update channel, newest first. */
  readonly updateHistory: readonly EnterpriseRelease[]
  /** Authoritative server-side usage summary for the signed-in account, when the deployment provides one. */
  readonly accountUsage?: EnterpriseAccountUsage
  /** Base64 Ed25519 key pinning update feeds and plugin packages, when the deployment publishes one. */
  readonly distributionPublicKey?: string
  /** Tool visibility for the signed-in account's organization scope. */
  readonly toolPolicy: EnterpriseToolPolicy
  /** Whether the deployment revoked this installation. */
  readonly deviceRevoked: boolean
}

/** Effective tool visibility delivered by the deployment. */
export interface EnterpriseToolPolicy {
  /** Tool names kept visible; empty keeps every tool not denied. */
  readonly allowed: readonly string[]
  /** Tool names removed from visibility. */
  readonly denied: readonly string[]
}

/** One model total in the signed-in account's server-side usage summary. */
export interface EnterpriseAccountUsageModel {
  /** Provider-owned model id. */
  readonly model: string
  /** Input and output tokens recorded this month. */
  readonly tokens: number
  /** Settled model calls this month. */
  readonly requests: number
}

/** One day in the signed-in account's server-side usage summary. */
export interface EnterpriseAccountUsageDay {
  /** Calendar date as `YYYY-MM-DD`. */
  readonly date: string
  /** Input and output tokens recorded that day. */
  readonly tokens: number
  /** Settled model calls recorded that day. */
  readonly requests: number
}

/** Server-side authoritative usage summary for the signed-in account across all installations. */
export interface EnterpriseAccountUsage {
  /** Tokens recorded today across the account. */
  readonly todayTokens: number
  /** Tokens recorded this month across the account. */
  readonly monthTokens: number
  /** Model calls recorded this month across the account. */
  readonly monthRequests: number
  /** Per-model monthly totals ordered by tokens descending. */
  readonly models: readonly EnterpriseAccountUsageModel[]
  /** Daily totals for the requested window, oldest first. */
  readonly days: readonly EnterpriseAccountUsageDay[]
}

/** One day of this installation's local model usage. */
export interface EnterpriseUsageDay {
  /** Calendar date as `YYYY-MM-DD`. */
  readonly date: string
  /** Input and output tokens settled that day. */
  readonly tokens: number
}

/** One model's usage accumulated by this installation this month. */
export interface EnterpriseUsageModel {
  /** Provider-owned model id. */
  readonly model: string
  /** Input and output tokens settled this month. */
  readonly tokens: number
  /** Settled model calls this month. */
  readonly requests: number
}

/** Usage this installation observed locally, independent of accepted reports. */
export interface EnterpriseLocalUsage {
  /** Tokens settled today. */
  readonly todayTokens: number
  /** Tokens settled this month. */
  readonly monthTokens: number
  /** Per-model totals this month, ordered by tokens descending. */
  readonly models: readonly EnterpriseUsageModel[]
  /** The last seven calendar days, oldest first. */
  readonly days: readonly EnterpriseUsageDay[]
  /** Unix milliseconds of the last accepted usage report, absent when none was accepted. */
  readonly lastReportedAt: number | null
}

/** This installation as reported to the deployment. */
export interface EnterpriseDevice {
  /** Durable installation identifier. */
  readonly id: string
  /** Host name shown in the console. */
  readonly name: string
  /** Operating-system family. */
  readonly platform: string
  /** Processor architecture. */
  readonly arch: string
  /** Whether an administrator revoked this installation. */
  readonly revoked: boolean
}

/** Answer of the Host policy route. */
export type EnterprisePolicyResponse =
  | {
    readonly status: 'ready'
    readonly policy: EnterprisePolicySnapshot
    /** Whether this installation meets the policy's client requirements. */
    readonly compliance: EnterpriseCompliance
    /** This installation's identity and machine facts. */
    readonly device: EnterpriseDevice
    /** Installation state of each distributed plugin in this profile. */
    readonly pluginStates: readonly EnterprisePluginState[]
    /** Usage this installation observed locally. */
    readonly localUsage: EnterpriseLocalUsage
  }
  /** No policy is available; `reason` names the classified failure for operators. */
  | { readonly status: 'unavailable'; readonly reason?: string; readonly code?: 'CLIENT_UNAUTHORIZED' }

/** One plugin package submission the deployment recorded for the signed-in account. */
export interface PluginSubmissionRecord {
  /** Catalog entry identifier. */
  readonly id: string
  /** Package name. */
  readonly name: string
  /** Submitted package version. */
  readonly version: string
  /** Display title recorded at submission. */
  readonly title: string
  /** Publication state, such as `REVIEW`, `APPROVED`, or `REJECTED`. */
  readonly status: string
  /** Submission time, when the deployment reports one. */
  readonly submittedAt: string | null
  /** Last catalog update time, when the deployment reports one. */
  readonly updatedAt: string | null
}
