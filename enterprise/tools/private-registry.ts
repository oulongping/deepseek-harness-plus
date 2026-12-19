/**
 * Single source of truth for private-fork entries that upstream repository scripts must recognize.
 * Upstream scripts import these records and merge them into their own allowlists, so an upstream
 * merge only reconciles the small import hook in each script rather than the private entries.
 */

/** Private deployment bundles that ship inside a host application and are never published to npm. */
export const PRIVATE_BUNDLE_DIRECTORIES: ReadonlySet<string> = new Set([
  'apps/desktop-private-auth',
  'apps/web-private-bundle',
])

/** Extra Host exports that follow the installed peer of their package. */
export const ENTERPRISE_PEER_REQUIRED_HOST_EXPORTS: Readonly<Record<string, readonly string[]>> = {
  '@deepseek-ai/dsh-credentials': ['credentialRef'],
}

/** Product-role exceptions for private packages, keyed by repository-relative package directory. */
export const ENTERPRISE_PRODUCT_PACKAGES: Readonly<Record<string, {
  readonly category: 'optional' | 'sdk' | 'build' | 'test' | 'web-distribution' | 'declarations'
  readonly reason: string
}>> = {
  'packages/client/ui-settings-enterprise': { category: 'optional', reason: 'Mounted only by private-deployment bundles that also run enterprise-auth.' },
  'packages/client/ui-settings-docs': { category: 'optional', reason: 'Mounted only by private-deployment bundles that ship the product documentation.' },
  'packages/client/ui-skills-library': { category: 'optional', reason: 'Mounted only by private-deployment bundles that also run enterprise-auth.' },
  'packages/account/enterprise-auth': { category: 'optional', reason: 'Mounted only by private-deployment bundles that replace the shipped authentication providers.' },
}

/** Model Experience contracts for private packages, keyed by repository-relative package directory. */
export const ENTERPRISE_SENTENCE_MODEL_EXPERIENCE: Readonly<Record<string, {
  readonly kind: 'none' | 'indirect'
  readonly reason: string
}>> = {
  'packages/account/enterprise-auth': { kind: 'none', reason: 'The Host sign-in plugin gates browser and API admission before any model request and registers no model context or tools.' },
  'packages/client/ui-settings-enterprise': { kind: 'none', reason: 'Browser-side enterprise policy page; registers no model surface.' },
  'packages/client/ui-settings-docs': { kind: 'none', reason: 'Browser-side documentation page; registers no model surface.' },
  'packages/client/ui-skills-library': { kind: 'indirect', reason: 'Registers enabled library skills with the skill provider catalog; the Session catalog and skill tool own model-visible content.' },
}

/** Catalog allowlist entries contributed by private packages. */
export const ENTERPRISE_CORDIS_CATALOG: {
  readonly servicePages: Readonly<Record<string, string>>
  readonly serviceWalkExemptions: Readonly<Record<string, string>>
  readonly typeLinkExemptions: Readonly<Record<string, string>>
} = {
  servicePages: {
    enterpriseSessions: 'enterprise-auth.md',
  },
  serviceWalkExemptions: {
    deploymentModels: 'client-side deployment model catalog — packages/client/ui-settings-models/README.md owns the API',
    modelSignIn: 'client-side deployment sign-in gate for model work — packages/client/ui-conversation/README.md owns the API',
    settingsNavigation: 'client-side settings-section navigation — packages/client/ui-settings/README.md owns the API',
  },
  typeLinkExemptions: {
    EnterpriseSessionView: 'Host session snapshot is owned by packages/account/enterprise-auth/README.md',
  },
}

/** Service role recorded in the generated architecture graphs for the private session service. */
export interface EnterpriseServiceRole {
  readonly key: string
  readonly pkg: string
  readonly title: string
  readonly mode: 'core' | 'seam' | 'bundle' | 'service'
  readonly implementations: string[]
  readonly consumers: string[]
  readonly note: string
}

/** Private service roles appended to the generated architecture graph source. */
export const ENTERPRISE_SERVICE_ROLES: readonly EnterpriseServiceRole[] = [
  {
    key: 'enterpriseSessions',
    pkg: 'enterprise-auth',
    title: 'Private-deployment browser sessions',
    mode: 'service',
    implementations: [],
    consumers: ['client-ui-settings-enterprise'],
    note: 'Exposes the most recently issued live OIDC browser session to trusted Host plugins that call the private deployment API for the signed-in user; access tokens never reach the browser through this service.',
  },
]
