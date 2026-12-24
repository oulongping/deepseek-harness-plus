/** One expert starter prompt. */
export interface ExpertStarter {
  readonly title: string
  readonly prompt: string
}

/** One expert knowledge snippet. */
export interface ExpertKnowledgeItem {
  readonly title: string
  readonly content: string
}

/** Expert model defaults. */
export interface ExpertModelSelection {
  readonly provider: string
  readonly model: string
  readonly reasoningEffort?: string
}

/** Expert tool capability switches. */
export interface ExpertToolPolicy {
  readonly terminal: boolean
  readonly web: boolean
  readonly subagent: boolean
  readonly schedule: boolean
  readonly write: boolean
}

/** Optional composition fields shared by expert records and discovery entries. */
export interface ExpertCapabilityFields {
  readonly skills?: readonly string[]
  readonly skillMode?: 'recommended' | 'only'
  readonly mcpServers?: readonly string[]
  readonly tools?: Partial<ExpertToolPolicy>
  readonly permission?: string
  readonly model?: ExpertModelSelection | null
  readonly starters?: readonly ExpertStarter[]
  readonly knowledge?: readonly ExpertKnowledgeItem[]
  readonly team?: readonly string[]
  readonly version?: string
  readonly author?: string
  readonly tags?: readonly string[]
}

/** A persisted installed expert record. */
export interface ExpertRecord extends ExpertCapabilityFields {
  readonly id: string
  readonly presetId: string
  readonly source: 'catalog' | 'custom' | 'discovered'
  readonly catalogId: string
  readonly sourceLabel?: string
  readonly discoverySourceId?: string
  readonly discoveryEntryId?: string
  readonly title: string
  readonly description: string
  readonly prompt: string
  readonly category: string
  readonly icon: string
  readonly tint: string
  readonly featured: boolean
  readonly externalPreset?: boolean
  readonly installedAt: string
}

/** One expert as exposed to the browser. */
export interface ExpertView extends ExpertCapabilityFields {
  readonly id: string
  readonly title: string
  readonly description: string
  readonly category: string
  readonly icon: string
  readonly tint: string
  readonly featured: boolean
  readonly source: 'catalog' | 'custom' | 'discovered' | 'market'
  readonly sourceLabel?: string
  readonly installed: boolean
  readonly presetId?: string
  readonly prompt?: string
  readonly broken?: string
}

/** The expert catalog and installed experts. */
export interface ExpertListView {
  readonly available: boolean
  readonly reason: string
  readonly installedCount: number
  readonly experts: ExpertView[]
}

/** One child plugin row of a cloned Agent preset. */
export interface ExpertBasePlugin {
  readonly id?: string
  readonly name?: string
  readonly config?: Record<string, unknown>
  readonly [key: string]: unknown
}

export const EXPERT_PRESET_PREFIX: string
export const EXPERT_CATEGORIES: readonly string[]

export class ExpertStore {
  constructor(dataDir: string)
  list(): ExpertRecord[]
  find(id: string): ExpertRecord | undefined
  add(record: ExpertRecord): ExpertRecord
  replace(id: string, record: ExpertRecord): boolean
  remove(id: string): boolean
}

export function buildExpertPlugins(
  basePlugins: readonly ExpertBasePlugin[],
  expertOrPrompt: string | ExpertRecord,
  options?: {
    skillRoot?: string
    excludedSkillNames?: readonly string[]
    mcpConfigs?: Readonly<Record<string, Record<string, unknown>>>
    teamRecords?: readonly ExpertRecord[]
  },
): ExpertBasePlugin[]

export function composeExpertPrompt(record: ExpertRecord, teamRecords?: readonly ExpertRecord[]): string

export class ExpertRuntime {
  constructor(ctx: { get?(name: string): unknown }, store: ExpertStore, skillStore?: unknown)
  ensureInitialized(): Promise<void>
  listView(): Promise<ExpertListView>
  mergedRecord(record: ExpertRecord): { record: ExpertRecord; team: ExpertRecord[] }
  connectorConfigs(record: ExpertRecord): Promise<Record<string, Record<string, unknown>>>
  addCustom(input: ExpertCapabilityFields & {
    title?: string
    description?: string
    prompt?: string
    category?: string
    icon?: string
    tint?: string
  }): Promise<void>
  updateCustom(input: ExpertCapabilityFields & {
    id: string
    title?: string
    description?: string
    prompt?: string
    category?: string
  }): Promise<void>
  adoptMarket(input: {
    id: string
    version?: string
    meta?: Readonly<Record<string, unknown>>
  }): Promise<ExpertRecord>
  isDiscoveredInstalled(sourceId: string, entryId: string): boolean
  installDiscovered(
    source: { id: string; title?: string; display?: string },
    entry: ExpertCapabilityFields & {
      entryId: string
      title: string
      description?: string
      prompt: string
      category?: string
      icon?: string
      tint?: string
    },
  ): Promise<void>
  remove(id: string): Promise<void>
  dispose(): Promise<void>
}
