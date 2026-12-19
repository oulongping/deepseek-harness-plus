import type { SkillStore } from './store.js'

/** Provider name registered with the Host skills service. */
export const PROVIDER_NAME: 'skills-library'

/** Candidate entry served by the skills library provider. */
export interface SkillCandidate {
  /** Skill invocation name. */
  name: string
  /** Description shown in the catalog. */
  description: string
  /** Optional usage guidance. */
  whenToUse?: string
  /** Invocation permissions. */
  invocation: { modelInvocable: boolean; userInvocable: boolean }
  /** Candidate source kind. */
  source: 'custom'
  /** Providing service name. */
  provider: typeof PROVIDER_NAME
  /** Absolute path of the skill's SKILL.md. */
  path: string
  /** Resource root of the skill directory. */
  resourceBase: { kind: 'directory'; path: string }
  /** Provider ordering rank. */
  rank: number
  /** Stable candidate locator. */
  locator: { name: string }
}

/** Loaded skill content returned for one candidate. */
export interface SkillContent {
  /** Skill invocation name. */
  name: string
  /** Skill description. */
  description: string
  /** Optional usage guidance. */
  whenToUse?: string
  /** Invocation permissions. */
  invocation: { modelInvocable: boolean; userInvocable: boolean }
  /** Content source kind. */
  source: 'custom'
  /** Providing service name. */
  provider: typeof PROVIDER_NAME
  /** Absolute path of the skill's SKILL.md. */
  path: string
  /** Resource root of the skill directory. */
  resourceBase: { kind: 'directory'; path: string }
  /** Markdown body of SKILL.md. */
  content: string
  /** Optional frontmatter metadata. */
  metadata?: Record<string, unknown>
}

/** Skills provider registered with the Host skills service. */
export interface SkillProvider {
  /** Provider name. */
  name: typeof PROVIDER_NAME
  /**
   * List enabled library skills as catalog candidates.
   * @param context - optional skills service call context.
   * @returns enabled skills as catalog candidates.
   */
  list(context?: unknown): Promise<SkillCandidate[]>
  /**
   * Load one enabled skill candidate.
   * @param candidate - catalog candidate carrying the skill locator.
   * @param context - optional skills service call context.
   * @returns the loaded skill content, or undefined when unavailable.
   */
  get(candidate: { locator?: { name?: string } }, context?: unknown): Promise<SkillContent | undefined>
}

/**
 * Create the skills provider that exposes enabled library entries.
 * @param store - installed skills store.
 * @returns the provider registered with the Host skills service.
 */
export function createSkillProvider(store: SkillStore): SkillProvider
