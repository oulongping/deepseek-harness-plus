/** Configuration validation for the private-deployment sign-in. */
import { describe, expect, it } from 'vitest'
import { Config, resolveConfig, type Config as ConfigOptions } from '../src/config.ts'

/** Complete HTTPS configuration used as the passing baseline. */
function base(overrides: Partial<ConfigOptions> = {}): ConfigOptions {
  return {
    issuer: 'https://auth.example.com',
    clientId: 'dsh-web',
    redirectUri: 'https://dsh-alice.example.com/auth/callback',
    expectedSubject: 'user-1',
    audience: 'dsh:alice',
    ...overrides,
  }
}

/** Baseline configuration with caller overrides applied. */
function withOverrides(overrides: Partial<ConfigOptions>): ConfigOptions {
  return Object.assign(base(), overrides)
}

describe('enterprise-auth configuration', () => {
  it('derives the secure defaults', () => {
    const resolved = resolveConfig(Config(base()))
    expect(resolved.issuer).toBe('https://auth.example.com')
    expect(resolved.authority).toBe('https://dsh-alice.example.com')
    expect(resolved.redirectPath).toBe('/auth/callback')
    expect(resolved.secure).toBe(true)
    expect(resolved.cookieName).toBe('__Host-dsh_session')
    expect(resolved.scopes).toEqual(['openid', 'profile', 'email'])
    expect(resolved.postLogoutRedirectUri).toBe('/')
  })

  it('accepts a loopback HTTP deployment with a plain cookie name', () => {
    const resolved = resolveConfig(Config(base({
      issuer: 'http://127.0.0.1:9000',
      redirectUri: 'http://127.0.0.1:3080/auth/callback',
      cookieName: 'dsh_session',
      allowLoopbackHttp: true,
    })))
    expect(resolved.secure).toBe(false)
    expect(resolved.cookieName).toBe('dsh_session')
  })

  it('allows a shared host without a subject or instance binding', () => {
    const resolved = resolveConfig(Config({
      issuer: 'https://auth.example.com',
      clientId: 'dsh-web',
      redirectUri: 'https://dsh-alice.example.com/auth/callback',
      sharedHost: true,
    }))
    expect(resolved.sharedHost).toBe(true)
    expect(resolved.expectedSubject).toBeUndefined()
    expect(resolved.audience).toBeUndefined()
  })

  it('requires a subject and audience unless sharedHost is true', () => {
    const noSubject: ConfigOptions = {
      issuer: 'https://auth.example.com',
      clientId: 'dsh-web',
      redirectUri: 'https://dsh-alice.example.com/auth/callback',
      audience: 'dsh:alice',
    }
    expect(() => resolveConfig(Config(noSubject))).toThrow(/expectedSubject/u)
    const noAudience: ConfigOptions = {
      issuer: 'https://auth.example.com',
      clientId: 'dsh-web',
      redirectUri: 'https://dsh-alice.example.com/auth/callback',
      expectedSubject: 'user-1',
    }
    expect(() => resolveConfig(Config(noAudience))).toThrow(/audience/u)
  })

  it.each([
    ['a non-loopback HTTP issuer', { issuer: 'http://auth.example.com' }],
    ['a non-loopback HTTP callback', { redirectUri: 'http://dsh.example.com/auth/callback' }],
    ['a root callback path', { redirectUri: 'https://dsh-alice.example.com/' }],
    ['a login callback path', { redirectUri: 'https://dsh-alice.example.com/auth/login' }],
    ['a missing openid scope', { scopes: ['profile'] }],
    ['a non-__Host- HTTPS cookie', { cookieName: 'dsh_session' }],
    ['a __Host- HTTP cookie', {
      issuer: 'http://127.0.0.1:9000',
      redirectUri: 'http://127.0.0.1:3080/auth/callback',
      cookieName: '__Host-dsh_session',
      allowLoopbackHttp: true,
    }],
    ['another post-logout origin', { postLogoutRedirectUri: 'https://other.example.com/' }],
    ['an invalid inference reference', { inferenceCredential: 'not a ref' }],
  ])('rejects %s', (_label, overrides) => {
    expect(() => resolveConfig(Config(base(overrides)))).toThrow(/enterprise-auth:/u)
  })

  it('rejects a malformed issuer and a credential-bearing callback', () => {
    expect(() => resolveConfig(Config(base({ issuer: 'not a url' })))).toThrow(/issuer/u)
    expect(() => resolveConfig(Config(base({
      redirectUri: 'https://user:secret@dsh-alice.example.com/auth/callback',
    })))).toThrow(/credentials/u)
  })

  it('normalizes a trailing slash in the issuer', () => {
    const resolved = resolveConfig(Config(base({ issuer: 'https://auth.example.com/' })))
    expect(resolved.issuer).toBe('https://auth.example.com')
  })

  it('applies defaults without the schema and preserves explicit values', () => {
    const defaults = resolveConfig(base())
    expect(defaults.scopes).toEqual(['openid', 'profile', 'email'])
    expect(defaults.cookieMaxAgeMs).toBe(7 * 24 * 60 * 60 * 1000)
    expect(defaults.stateMaxAgeMs).toBe(600_000)
    expect(defaults.clockToleranceSeconds).toBe(30)
    expect(defaults.requestTimeoutMs).toBe(10_000)
    expect(defaults.discoveryMaxAgeMs).toBe(600_000)
    expect(defaults.jwksMaxAgeMs).toBe(600_000)
    expect(defaults.inferenceCredential).toBeUndefined()

    const explicit = resolveConfig(withOverrides({
      scopes: ['openid'],
      cookieMaxAgeDays: 1,
      stateMaxAgeSeconds: 120,
      clockToleranceSeconds: 5,
      requestTimeoutMs: 2_000,
      discoveryMaxAgeMs: 2_000,
      jwksMaxAgeMs: 3_000,
      inferenceCredential: 'DSH_LLM_TOKEN',
      postLogoutRedirectUri: 'https://dsh-alice.example.com/bye',
    }))
    expect(explicit.scopes).toEqual(['openid'])
    expect(explicit.cookieMaxAgeMs).toBe(24 * 60 * 60 * 1000)
    expect(explicit.stateMaxAgeMs).toBe(120_000)
    expect(explicit.clockToleranceSeconds).toBe(5)
    expect(explicit.requestTimeoutMs).toBe(2_000)
    expect(explicit.discoveryMaxAgeMs).toBe(2_000)
    expect(explicit.jwksMaxAgeMs).toBe(3_000)
    expect(explicit.inferenceCredential).toBe('DSH_LLM_TOKEN')
    expect(explicit.postLogoutRedirectUri).toBe('https://dsh-alice.example.com/bye')
  })

  it('rejects empty bindings and a non-HTTP issuer protocol', () => {
    expect(() => resolveConfig(withOverrides({ expectedSubject: '' }))).toThrow(/expectedSubject/u)
    expect(() => resolveConfig(withOverrides({ audience: '' }))).toThrow(/audience/u)
    expect(() => resolveConfig(base({ issuer: 'ftp://auth.example.com' }))).toThrow(/http or https/u)
  })

  it('accepts an IPv6 loopback development deployment', () => {
    const resolved = resolveConfig({
      issuer: 'http://[::1]:9000',
      clientId: 'dsh-web',
      redirectUri: 'http://[::1]:3080/auth/callback',
      cookieName: 'dsh_session',
      allowLoopbackHttp: true,
      expectedSubject: 'user-1',
      audience: 'dsh:alice',
    })
    expect(resolved.issuer).toBe('http://[::1]:9000')
    expect(resolved.secure).toBe(false)
    const httpDefault = resolveConfig({
      issuer: 'http://127.0.0.1:9000',
      clientId: 'dsh-web',
      redirectUri: 'http://127.0.0.1:3080/auth/callback',
      allowLoopbackHttp: true,
      expectedSubject: 'user-1',
      audience: 'dsh:alice',
    })
    expect(httpDefault.cookieName).toBe('dsh_session')
  })
})
