/**
 * Durable browser sessions of the private-deployment OIDC integration. The
 * credential record keeps live sessions across Host restarts, including
 * Desktop application updates, so an installed update does not sign the user
 * out while its Host restarts.
 * @module @deepseek-ai/dsh-enterprise-auth/src/persistence
 */
import { credentialKey, type CredentialProvider, type CredentialRecord } from '@deepseek-ai/dsh-credentials'
import { z } from 'zod'
import type { EnterpriseSession, PersistedEnterpriseSession } from './types.ts'

const RECORD_KEY = credentialKey('enterprise-auth', 'sessions')
const RECORD_VERSION = 1
const MAX_SESSIONS = 32

const persistedSession = z.strictObject({
  id: z.string().min(1),
  subject: z.string().min(1),
  email: z.string().optional(),
  name: z.string().optional(),
  authority: z.string().min(1),
  issuedAt: z.int().nonnegative(),
  expiresAt: z.int().nonnegative(),
  accessToken: z.string().min(1),
  accessTokenExpiresAt: z.int().nonnegative(),
  refreshToken: z.string().min(1).optional(),
  idToken: z.string().min(1).optional(),
  refreshAt: z.int().nonnegative(),
})

const persistedRecord = z.strictObject({
  version: z.literal(RECORD_VERSION),
  sessions: z.array(persistedSession).max(MAX_SESSIONS),
})

/**
 * Copy the durable fields of one live session for storage.
 * @param session - live Host session.
 * @returns the serializable session fields without runtime Peer state.
 */
export function persistableSession(session: EnterpriseSession): PersistedEnterpriseSession {
  return {
    id: session.id,
    subject: session.subject,
    authority: session.authority,
    issuedAt: session.issuedAt,
    expiresAt: session.expiresAt,
    accessToken: session.accessToken,
    accessTokenExpiresAt: session.accessTokenExpiresAt,
    refreshAt: session.refreshAt,
    ...(session.email === undefined ? {} : { email: session.email }),
    ...(session.name === undefined ? {} : { name: session.name }),
    ...(session.refreshToken === undefined ? {} : { refreshToken: session.refreshToken }),
    ...(session.idToken === undefined ? {} : { idToken: session.idToken }),
  }
}

/**
 * Read the sessions stored in one credential record.
 * @param record - credential record currently stored for this plugin, when any.
 * @returns validated sessions in stored order.
 * @throws when the record is not a grant or does not match the persisted format.
 */
export function readPersistedSessions(record: CredentialRecord | undefined): readonly PersistedEnterpriseSession[] {
  if (record === undefined) return []
  if (record.kind !== 'grant') {
    throw new Error('enterprise-auth: the stored session record is not a grant')
  }
  const parsed = persistedRecord.safeParse(record.payload)
  if (!parsed.success) {
    throw new Error('enterprise-auth: the stored session record is invalid')
  }
  return parsed.data.sessions
}

/** Serialized writer of live sessions into one credential record. */
export class SessionPersistence {
  private writes: Promise<void> = Promise.resolve()

  /**
   * @param credentials - durable credential provider owning the session record.
   * @param warn - receives persistence failures without failing the active request.
   */
  constructor(
    private readonly credentials: CredentialProvider,
    private readonly warn: (message: string, error?: unknown) => void,
  ) {}

  /**
   * Load sessions saved by an earlier Host process.
   * @returns validated sessions; absent when none were stored.
   * @throws when the stored record cannot be read or parsed.
   */
  async load(): Promise<readonly PersistedEnterpriseSession[]> {
    return readPersistedSessions(await this.credentials.readRecord(RECORD_KEY))
  }

  /**
   * Queue one snapshot of live sessions for storage. Writes run in call order;
   * an empty snapshot removes the record.
   * @param sessions - live sessions captured by the caller.
   */
  save(sessions: readonly EnterpriseSession[]): void {
    const payload = { version: RECORD_VERSION, sessions: sessions.map(persistableSession) }
    this.writes = this.writes.then(async () => {
      try {
        if (payload.sessions.length === 0) {
          await this.credentials.deleteRecord(RECORD_KEY)
        } else {
          await this.credentials.modifyRecord(RECORD_KEY, () => Promise.resolve({ kind: 'grant', payload }))
        }
      } catch (error) {
        this.warn('enterprise-auth: persisting sessions failed', error)
      }
    })
  }

  /**
   * Wait until every queued snapshot write has settled.
   * @returns fulfillment after all queued writes finish.
   */
  async flush(): Promise<void> {
    await this.writes
  }
}
