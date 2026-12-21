/** A normalized discovery source address. */
export interface NormalizedSource {
  readonly kind: 'json' | 'git'
  readonly url: string
  readonly host: string
  readonly provider?: 'github' | 'gitlab'
  readonly owner?: string
  readonly repo?: string
  readonly path: string
  readonly ref: string
  readonly display: string
  readonly autoDiscover: boolean
}

/**
 * Normalize a user-entered discovery source address.
 * @param rawInput - JSON URL or GitHub / GitLab repository address.
 * @param pathInput - optional repository index path.
 * @param refInput - optional repository ref.
 * @returns the normalized source address.
 */
export function normalizeSourceInput(rawInput: unknown, pathInput?: unknown, refInput?: unknown): NormalizedSource

/**
 * Build the deduplication key for a normalized source or stored source record.
 * @param normOrSource - normalized source or stored record.
 * @returns stable duplicate key.
 */
export function sourceDuplicateKey(normOrSource: {
  readonly kind?: string
  readonly url?: string
  readonly path?: string
  readonly ref?: string
}): string

/**
 * Build one stored source record from a normalized address.
 * @param norm - normalized address.
 * @returns stored record fields.
 */
export function createSourceRecord(norm: NormalizedSource): Record<string, unknown>

/**
 * Remove a cached index for one source.
 * @param id - source id.
 */
export function clearSourceCache(id: string): void

/**
 * Read and parse a discovery source index.
 * @param source - stored source record.
 * @param options - refresh policy.
 * @returns parsed source index payload.
 */
export function fetchSourceIndex(source: Record<string, unknown>, options?: { refresh?: boolean }): Promise<Record<string, unknown>>

/**
 * Expose a stored source to the browser.
 * @param source - stored source record.
 * @returns public source fields.
 */
export function publicSource(source: Record<string, unknown>): Record<string, unknown>

/**
 * Expose one discovered skill entry to the browser.
 * @param entry - parsed skill entry.
 * @param installed - whether the skill is installed.
 * @returns public entry fields.
 */
export function publicDiscoverSkill(entry: Record<string, unknown>, installed: unknown): Record<string, unknown>
