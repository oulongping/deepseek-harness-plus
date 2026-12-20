/** One starter MCP template. */
export interface McpTemplate {
  readonly id: string
  readonly title: string
  readonly name: string
  readonly description: string
  readonly category: string
  readonly transport: 'stdio' | 'streamable-http'
  readonly url?: string
  readonly command?: string
  readonly args?: readonly string[]
  readonly envKeys?: readonly string[]
}

/** One starter template as exposed to the browser. */
export interface McpPublicTemplate {
  readonly id: string
  readonly title: string
  readonly name: string
  readonly description: string
  readonly category: string
  readonly transport: 'stdio' | 'streamable-http'
  readonly url: string
  readonly command: string
  readonly args: string[]
  readonly envKeys: string[]
}

/** One profile MCP server row as exposed to the browser. */
export interface McpServerView {
  readonly id: string
  readonly name: string
  readonly transport: 'stdio' | 'streamable-http'
  readonly target: string
  readonly inherited: boolean
  readonly state: 'on' | 'off' | 'failed'
  readonly error: string
}

/** The current MCP rows and catalog. */
export interface McpListState {
  readonly available: boolean
  readonly reason: string
  readonly revision: string
  readonly servers: McpServerView[]
  readonly catalog: McpPublicTemplate[]
}

/** One header or environment row from the browser. */
export interface McpDraftRow {
  readonly key?: string
  readonly value?: string
  readonly secret?: boolean
}

/** A draft sent from the browser. */
export interface McpDraftInput {
  readonly name?: string
  readonly transport?: string
  readonly url?: string
  readonly headers?: readonly McpDraftRow[]
  readonly command?: string
  readonly args?: readonly string[]
  readonly env?: readonly McpDraftRow[]
  readonly cwd?: string
  readonly auth?: string
  readonly token?: string
}

/** A normalized ServerDraft for the Connectors service. */
export interface McpDraft {
  readonly name: string
  readonly transport: 'stdio' | 'streamable-http'
  readonly url: string
  readonly headers: Array<{ key: string; value: string; secret: boolean }>
  readonly command: string
  readonly args: string[]
  readonly env: Array<{ key: string; value: string; secret: boolean }>
  readonly cwd: string
  readonly auth: 'none' | 'token'
  readonly token: string
  readonly clientId: string
  readonly scope: string
}

export const MCP_TEMPLATES: readonly McpTemplate[]
export function publicMcpCatalog(): McpPublicTemplate[]
export function normalizeDraft(input: McpDraftInput): McpDraft
export function mcpListState(ctx: { get?(name: string): unknown }): Promise<McpListState>
export function saveMcpServer(
  ctx: { get?(name: string): unknown },
  body: { draft?: McpDraftInput; revision?: string; localConfirmed?: boolean },
): Promise<McpListState>
export function removeMcpServer(
  ctx: { get?(name: string): unknown },
  body: { id?: string; revision?: string },
): Promise<McpListState>
export function toggleMcpServer(
  ctx: { get?(name: string): unknown },
  body: { id?: string; revision?: string; enabled?: boolean; localConfirmed?: boolean },
): Promise<McpListState>
export function probeMcpServer(
  ctx: { get?(name: string): unknown },
  body: { name?: string },
): Promise<{ result: unknown }>
