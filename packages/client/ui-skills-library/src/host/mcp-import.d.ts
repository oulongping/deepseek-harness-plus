/** One header or environment row parsed from standard MCP configuration. */
export interface ParsedMcpImportRow {
  readonly key: string
  readonly value: string
  readonly secret: boolean
}

/** One validated standard MCP server configuration. */
export interface ParsedMcpImportConfig {
  readonly name: string
  readonly transport: 'stdio' | 'streamable-http'
  readonly command: string
  readonly args: string[]
  readonly env: ParsedMcpImportRow[]
  readonly headers: ParsedMcpImportRow[]
  readonly url: string
  readonly cwd: string
}

/** One entry outcome from a standard MCP configuration document. */
export type ParsedMcpImportItem =
  | { readonly name: string; readonly error: string }
  | { readonly name: string; readonly config: ParsedMcpImportConfig }

export function parseStandardMcpConfig(text: string): ParsedMcpImportItem[]
