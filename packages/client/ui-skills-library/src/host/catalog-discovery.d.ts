/** One expert entry read from a discovery index. */
export interface ExpertDiscoveryEntry {
  readonly entryId: string
  readonly title: string
  readonly description: string
  readonly prompt: string
  readonly category: string
  readonly icon: string
  readonly tint: string
  readonly skills?: readonly string[]
  readonly skillMode?: 'recommended' | 'only'
  readonly mcpServers?: readonly string[]
  readonly tools?: Readonly<Record<string, boolean>>
  readonly permission?: string
  readonly model?: Readonly<Record<string, string>> | null
  readonly starters?: readonly { readonly title: string; readonly prompt: string }[]
  readonly knowledge?: readonly { readonly title: string; readonly content: string }[]
  readonly team?: readonly string[]
  readonly version?: string
  readonly author?: string
  readonly tags?: readonly string[]
}

/** One MCP server entry read from a discovery index. */
export interface McpDiscoveryEntry {
  readonly id: string
  readonly name: string
  readonly title: string
  readonly description: string
  readonly category: string
  readonly transport: 'stdio' | 'streamable-http'
  readonly url: string
  readonly command: string
  readonly args: readonly string[]
  readonly envKeys: readonly string[]
}

/** A persisted discovery source for experts or MCP. */
export interface CatalogSource {
  readonly id: string
  readonly kind: 'json' | 'git'
  readonly url: string
  readonly host: string
  readonly provider: string
  readonly owner: string
  readonly repo: string
  readonly path: string
  readonly ref: string
  readonly display: string
  readonly autoDiscover: boolean
  readonly title: string
  readonly description: string
  readonly error: string
  readonly createdAt: string
}

/** Parsed contents of an expert or MCP index. */
export interface CatalogIndexData {
  readonly title: string
  readonly description: string
  readonly entries: readonly (ExpertDiscoveryEntry | McpDiscoveryEntry)[]
  readonly skipped: number
  readonly url?: string
}

/** Expert discovery entries exposed to the browser. */
export interface PublicExpertDiscoveryEntry {
  readonly entryId: string
  readonly title: string
  readonly description: string
  readonly prompt: string
  readonly category: string
  readonly icon: string
  readonly tint: string
  readonly skills?: readonly string[]
  readonly skillMode?: 'recommended' | 'only'
  readonly mcpServers?: readonly string[]
  readonly tools?: Readonly<Record<string, boolean>>
  readonly permission?: string
  readonly model?: Readonly<Record<string, string>> | null
  readonly starters?: readonly { readonly title: string; readonly prompt: string }[]
  readonly knowledge?: readonly { readonly title: string; readonly content: string }[]
  readonly team?: readonly string[]
  readonly version?: string
  readonly author?: string
  readonly tags?: readonly string[]
}

export function parseCatalogIndex(text: string, namespace: 'experts' | 'mcp'): CatalogIndexData
export function fetchCatalogIndex(
  source: CatalogSource,
  namespace: 'experts' | 'mcp',
  options?: { refresh?: boolean },
): Promise<CatalogIndexData>
export function clearCatalogCache(namespace: 'experts' | 'mcp', sourceId: string): void
export function publicExpertDiscoveryEntry(entry: ExpertDiscoveryEntry): PublicExpertDiscoveryEntry

export class CatalogSourceStore {
  constructor(dataDir: string, namespace: 'experts' | 'mcp')
  list(): CatalogSource[]
  find(id: string): CatalogSource | undefined
  add(source: CatalogSource): CatalogSource
  update(id: string, patch: Partial<CatalogSource>): CatalogSource | null
  remove(id: string): boolean
}
