/**
 * Browser state of local skills, experts, and MCP servers that share enterprise
 * market package names, keyed by package name for conflict notices.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/client/local-capabilities-store
 */
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { EnterpriseLocalCapability } from '../types.ts'

/** Visible state of the local capability conflict read. */
export interface EnterpriseLocalCapabilitiesState {
  /** `idle` before the first read, `loading` without a previous map, `ready` with one, `error` when the latest read failed. */
  readonly status: 'idle' | 'loading' | 'ready' | 'error'
  /** Local capabilities keyed by the enterprise market package name they share. */
  readonly packages: Readonly<Record<string, EnterpriseLocalCapability>>
}

/**
 * Reads local capabilities keyed by enterprise market package name.
 * @returns local capabilities keyed by package name.
 */
export type EnterpriseLocalCapabilitiesLoader = () => Promise<Readonly<Record<string, EnterpriseLocalCapability>>>

/** @param value - candidate JSON value. @returns whether it is a plain object. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Validate the Host local-capabilities response.
 * @param value - candidate JSON response body.
 * @returns validated local capabilities, or undefined when the body is malformed.
 */
export function readLocalCapabilities(
  value: unknown,
): Readonly<Record<string, EnterpriseLocalCapability>> | undefined {
  if (!isRecord(value)) return undefined
  const packages = value.packages
  if (!isRecord(packages)) return undefined
  const result: Record<string, EnterpriseLocalCapability> = {}
  for (const [packageName, raw] of Object.entries(packages)) {
    if (!isRecord(raw)) return undefined
    const { kind, name, title, enabled } = raw
    if ((kind !== 'skill' && kind !== 'expert' && kind !== 'mcp')
      || typeof name !== 'string' || typeof title !== 'string'
      || (enabled !== undefined && typeof enabled !== 'boolean')) return undefined
    result[packageName] = {
      kind,
      name,
      title,
      ...(enabled === undefined ? {} : { enabled }),
    }
  }
  return result
}

/** Owns the browser's read of local capability conflicts. */
export class EnterpriseLocalCapabilitiesController {
  /** Observable local capability state for conflict notices. */
  readonly state: SnapshotStore<EnterpriseLocalCapabilitiesState> = createSnapshotStore<EnterpriseLocalCapabilitiesState>({
    status: 'idle', packages: {},
  })
  private read = 0
  private disposed = false

  /** @param load - reads local capabilities keyed by enterprise market package name. */
  constructor(private readonly load: EnterpriseLocalCapabilitiesLoader) {}

  /** Read local capabilities when a conflict-aware surface first opens. */
  ensure(): void {
    if (this.state.getSnapshot().status === 'idle') void this.refresh()
  }

  /**
   * Read local capabilities again.
   * @returns fulfillment after the attempt settles; the outcome is visible in {@link state}.
   */
  async refresh(): Promise<void> {
    if (this.isDisposed()) return
    const current = this.state.getSnapshot()
    const read = ++this.read
    this.state.set({
      status: current.status === 'ready' ? 'ready' : 'loading',
      packages: current.packages,
    })
    try {
      const packages = await this.load()
      if (this.isDisposed() || read !== this.read) return
      this.state.set({ status: 'ready', packages })
    } catch {
      if (this.isDisposed() || read !== this.read) return
      this.state.set({ status: 'error', packages: current.packages })
    }
  }

  /** Stop publishing late reads. */
  dispose(): void {
    this.disposed = true
    this.read++
  }

  /** @returns whether this store has been disposed. */
  private isDisposed(): boolean {
    return this.disposed
  }
}
