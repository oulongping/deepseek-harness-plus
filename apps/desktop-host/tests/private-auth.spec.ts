/** Fixed loopback origin validation for the Desktop private-auth callback. */
import { describe, expect, it } from 'vitest'
import { privateAuthOrigin } from '../src/index.ts'

describe('privateAuthOrigin', () => {
  it('normalizes an absent or empty origin to undefined', () => {
    expect(privateAuthOrigin(undefined)).toBeUndefined()
    expect(privateAuthOrigin('')).toBeUndefined()
  })

  it('keeps an HTTP loopback origin with a fixed port', () => {
    expect(privateAuthOrigin('http://127.0.0.1:43123')).toBe('http://127.0.0.1:43123')
    expect(privateAuthOrigin('http://127.0.0.1:43123/')).toBe('http://127.0.0.1:43123')
    expect(privateAuthOrigin('http://localhost:43123')).toBe('http://localhost:43123')
  })

  it.each([
    ['non-http scheme', 'https://127.0.0.1:43123'],
    ['remote host', 'http://example.com:43123'],
    ['missing fixed port', 'http://127.0.0.1'],
    ['credentials', 'http://user:pass@127.0.0.1:43123'],
    ['path', 'http://127.0.0.1:43123/callback'],
    ['query', 'http://127.0.0.1:43123/?a=1'],
    ['fragment', 'http://127.0.0.1:43123/#done'],
  ])('rejects %s', (_label, value) => {
    expect(() => privateAuthOrigin(value)).toThrow(/desktop private auth/u)
  })
})
