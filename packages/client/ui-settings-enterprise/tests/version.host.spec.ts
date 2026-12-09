/** Client version resolution for heartbeats and the policy compliance check. */
import { APP_IDENTITY } from '@deepseek-ai/dsh-llm'
import { describe, expect, it } from 'vitest'
import { resolveClientVersion } from '../src/index.ts'

describe('resolveClientVersion', () => {
  it('reports the launcher version when configured', () => {
    expect(resolveClientVersion('0.2.3')).toBe('0.2.3')
    expect(resolveClientVersion(' 0.2.3-rc.1 ')).toBe('0.2.3-rc.1')
  })

  it('falls back to the harness release when the launcher provides none', () => {
    expect(resolveClientVersion('')).toBe(APP_IDENTITY.version)
    expect(resolveClientVersion('   ')).toBe(APP_IDENTITY.version)
  })
})
