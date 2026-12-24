/**
 * Local capability conflict state and read command injected into Plugins conflict surfaces.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/client/conflict-injected
 */
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { EnterpriseLocalCapabilitiesState } from './local-capabilities-store.ts'

/** Local capability conflict map and first-read trigger shared by conflict badges and the warning section. */
export interface EnterpriseConflictInjected {
  readonly hooks: {
    /** Latest local capabilities read from the Host, keyed by enterprise market package name. */
    readonly local: HostObservable<EnterpriseLocalCapabilitiesState>
  }
  /** Read local capabilities when a conflict-aware surface opens for the first time. */
  readonly ensureLocal: () => void
}
