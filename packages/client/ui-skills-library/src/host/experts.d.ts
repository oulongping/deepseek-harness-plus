/** A built-in expert definition. */
export interface ExpertCatalogItem {
  readonly id: string
  readonly title: string
  readonly description: string
  readonly prompt: string
  readonly category: string
  readonly icon: string
  readonly tint: string
  readonly featured?: boolean
}

/** A persisted installed expert record. */
export interface ExpertRecord {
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
  readonly installedAt: string
}

/** One expert as exposed to the browser. */
export interface ExpertView {
  readonly id: string
  readonly title: string
  readonly description: string
  readonly category: string
  readonly icon: string
  readonly tint: string
  readonly featured: boolean
  readonly source: 'catalog' | 'custom' | 'discovered'
  readonly sourceLabel?: string
  readonly installed: boolean
  readonly presetId?: string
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
export const EXPERT_CATALOG: readonly ExpertCatalogItem[]

export class ExpertStore {
  constructor(dataDir: string)
  list(): ExpertRecord[]
  find(id: string): ExpertRecord | undefined
  add(record: ExpertRecord): ExpertRecord
  remove(id: string): boolean
}

export function buildExpertPlugins(basePlugins: readonly ExpertBasePlugin[], prompt: string): ExpertBasePlugin[]

export class ExpertRuntime {
  constructor(ctx: { get?(name: string): unknown }, store: ExpertStore)
  ensureInitialized(): Promise<void>
  listView(): Promise<ExpertListView>
  installCatalog(id: string): Promise<void>
  addCustom(input: { title?: string; description?: string; prompt?: string; category?: string }): Promise<void>
  isDiscoveredInstalled(sourceId: string, entryId: string): boolean
  installDiscovered(
    source: { id: string; title?: string; display?: string },
    entry: {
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
