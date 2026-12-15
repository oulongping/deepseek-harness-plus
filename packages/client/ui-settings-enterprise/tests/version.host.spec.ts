/** Client version resolution for heartbeats and the policy compliance check. */
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { resolveClientVersion } from '../src/index.ts'

const { version } = createRequire(import.meta.url)('../package.json') as { version: string }

describe('resolveClientVersion', () => {
  it('reports the launcher version when configured', () => {
    expect(resolveClientVersion('0.2.3')).toBe('0.2.3')
    expect(resolveClientVersion(' 0.2.3-rc.1 ')).toBe('0.2.3-rc.1')
  })

  it('falls back to the harness release when the launcher provides none', () => {
    expect(resolveClientVersion('')).toBe(version)
    expect(resolveClientVersion('   ')).toBe(version)
  })
})
