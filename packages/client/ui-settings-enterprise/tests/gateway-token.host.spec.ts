/** Enterprise gateway token synchronization into the local credential store. */
import { describe, expect, it } from 'vitest'
import type { EnterpriseSessions, EnterpriseSessionView } from '@deepseek-ai/dsh-enterprise-auth'
import { GATEWAY_TOKEN_REF, GatewayTokenSync } from '../src/gateway-token.ts'

const ISSUER = 'https://auth.example.com'
const REF = 'DSH_ENTERPRISE_GATEWAY_TOKEN'

/** Sessions service backed by one mutable token holder. */
function sessions(holder: { token: string | undefined }): EnterpriseSessions {
  return {
    issuer: ISSUER,
    latest: (): EnterpriseSessionView | undefined => holder.token === undefined
      ? undefined
      : { subject: 'user-1', name: 'Alice', email: undefined, accessToken: holder.token, expiresAt: 1 },
  }
}

/** Credential writer recording each call. */
function writer(fail = false): {
  calls: { kind: 'set' | 'unset'; ref: string; value?: string }[]
  set(ref: string, value: string): Promise<void>
  unset(ref: string): Promise<void>
} {
  const calls: { kind: 'set' | 'unset'; ref: string; value?: string }[] = []
  return {
    calls,
    set: async (ref, value) => {
      if (fail) throw new Error('store unavailable')
      calls.push({ kind: 'set', ref, value })
    },
    unset: async (ref) => {
      calls.push({ kind: 'unset', ref })
    },
  }
}

describe('GatewayTokenSync', () => {
  it('writes the access token once and clears it after sign-out', async () => {
    expect(GATEWAY_TOKEN_REF).toBe(REF)
    const holder = { token: 'token-1' as string | undefined }
    const credentials = writer()
    const sync = new GatewayTokenSync({
      sessions: sessions(holder), credentials: () => credentials, logger: { warn: () => {} },
    })
    await sync.sync()
    await sync.sync()
    expect(credentials.calls).toEqual([{ kind: 'set', ref: REF, value: 'token-1' }])
    holder.token = 'token-2'
    await sync.sync()
    expect(credentials.calls.at(-1)).toEqual({ kind: 'set', ref: REF, value: 'token-2' })
    holder.token = undefined
    await sync.sync()
    expect(credentials.calls.at(-1)).toEqual({ kind: 'unset', ref: REF })
  })

  it('reports one warning per failure class and retries after a change', async () => {
    const holder = { token: 'token-1' as string | undefined }
    const warnings: string[] = []
    const sync = new GatewayTokenSync({
      sessions: sessions(holder),
      credentials: () => writer(true),
      logger: { warn: (message) => { warnings.push(message) } },
    })
    await sync.sync()
    await sync.sync()
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain('store unavailable')
  })

  it('clears the token while the policy blocks model calls and restores it later', async () => {
    const holder = { token: 'token-1' as string | undefined }
    const credentials = writer()
    let allowed = true
    const sync = new GatewayTokenSync({
      sessions: sessions(holder), credentials: () => credentials, logger: { warn: () => {} },
      allowed: () => allowed,
    })
    await sync.sync()
    expect(credentials.calls.at(-1)).toEqual({ kind: 'set', ref: REF, value: 'token-1' })
    allowed = false
    await sync.sync()
    expect(credentials.calls.at(-1)).toEqual({ kind: 'unset', ref: REF })
    allowed = true
    await sync.sync()
    expect(credentials.calls.at(-1)).toEqual({ kind: 'set', ref: REF, value: 'token-1' })
  })

  it('does nothing without a mounted credential store', async () => {
    const holder = { token: 'token-1' as string | undefined }
    const sync = new GatewayTokenSync({
      sessions: sessions(holder), credentials: () => undefined, logger: { warn: () => {} },
    })
    await expect(sync.sync()).resolves.toBeUndefined()
  })
})
