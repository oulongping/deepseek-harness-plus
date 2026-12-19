import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  desktopPrivateAuthBundlePatch,
  inspectDesktopPrivateAuthPatch,
  privateAuthCookieHeader,
  probePrivateAuthSession,
  readDesktopPrivateAuth,
  shouldFallbackPrivateAuthSession,
  signOutDesktopPrivateAuth,
  validatePrivateAuthSession,
  waitForPrivateAuthSession,
} from '../src/private-auth.ts'

const created: string[] = []

async function profileWith(patch: string | undefined): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'dsh-private-auth-'))
  created.push(directory)
  if (patch !== undefined) await writeFile(join(directory, 'cordis.patch.yml'), patch)
  return directory
}

afterEach(async () => {
  await Promise.all(created.splice(0).map(directory => rm(directory, { recursive: true, force: true })))
})

describe('readDesktopPrivateAuth', () => {
  it('reads the fixed origin of an inserted enterprise-auth entry', async () => {
    const profile = await profileWith(`- insert:
    - id: enterprise-auth
      name: '@deepseek-ai/dsh-enterprise-auth'
      config:
        issuer: http://localhost:8080
        redirectUri: http://localhost:3090/auth/callback
`)
    await expect(readDesktopPrivateAuth(profile)).resolves.toEqual({
      origin: 'http://localhost:3090',
      issuer: 'http://localhost:8080',
    })
  })

  it('carries the issuer origin so signing out can end the issuer session', async () => {
    const profile = await profileWith(`- insert:
    - id: enterprise-auth
      name: '@deepseek-ai/dsh-enterprise-auth'
      config:
        issuer: https://auth.example.com/realms/acme
        redirectUri: http://localhost:3090/auth/callback
`)
    await expect(readDesktopPrivateAuth(profile)).resolves.toEqual({
      origin: 'http://localhost:3090',
      issuer: 'https://auth.example.com',
    })
  })

  it('omits an issuer the shell cannot read as an http origin', async () => {
    const profile = await profileWith(`- insert:
    - id: enterprise-auth
      name: '@deepseek-ai/dsh-enterprise-auth'
      config:
        issuer: not-a-url
        redirectUri: http://localhost:3090/auth/callback
`)
    await expect(readDesktopPrivateAuth(profile)).resolves.toEqual({ origin: 'http://localhost:3090' })
  })

  it('keeps official sign-in when the profile has no patch file', async () => {
    await expect(readDesktopPrivateAuth(await profileWith(undefined))).resolves.toBeUndefined()
  })

  it('ignores a disabled entry', async () => {
    const profile = await profileWith(`- id: enterprise-auth
  name: '@deepseek-ai/dsh-enterprise-auth'
  disabled: true
  config:
    redirectUri: http://localhost:3090/auth/callback
`)
    await expect(readDesktopPrivateAuth(profile)).resolves.toBeUndefined()
  })

  it('rejects a redirect URI without a fixed port', async () => {
    const profile = await profileWith(`- insert:
    - id: enterprise-auth
      name: '@deepseek-ai/dsh-enterprise-auth'
      config:
        redirectUri: http://localhost/auth/callback
`)
    await expect(readDesktopPrivateAuth(profile)).rejects.toThrow('fixed port')
  })

  it('falls back to the bundled private sign-in composition', async () => {
    const profile = await profileWith(undefined)
    const bundle = join(profile, 'bundle.yml')
    await writeFile(bundle, `- insert:
    - id: enterprise-auth
      name: '@deepseek-ai/dsh-enterprise-auth'
      config:
        redirectUri: http://localhost:3090/auth/callback
`)
    await expect(readDesktopPrivateAuth(profile, bundle)).resolves.toEqual({ origin: 'http://localhost:3090' })
  })

  it('lets an explicit profile entry keep or disable the bundled decision', async () => {
    const bundle = join(await profileWith(undefined), 'bundle.yml')
    await writeFile(bundle, `- insert:
    - id: enterprise-auth
      name: '@deepseek-ai/dsh-enterprise-auth'
      config:
        redirectUri: http://localhost:3090/auth/callback
`)
    const configured = await profileWith(`- insert:
    - id: enterprise-auth
      name: '@deepseek-ai/dsh-enterprise-auth'
      config:
        redirectUri: http://localhost:4090/auth/callback
`)
    await expect(readDesktopPrivateAuth(configured, bundle)).resolves.toEqual({ origin: 'http://localhost:4090' })
    const disabled = await profileWith(`- id: enterprise-auth
  name: '@deepseek-ai/dsh-enterprise-auth'
  disabled: true
`)
    await expect(readDesktopPrivateAuth(disabled, bundle)).resolves.toBeUndefined()
  })

  it('keeps official sign-in when neither layer configures enterprise-auth', async () => {
    await expect(readDesktopPrivateAuth(await profileWith(undefined), join(tmpdir(), 'missing-bundle.yml')))
      .resolves.toBeUndefined()
  })

  it('finds the bundled patch inside the Desktop runtime', () => {
    expect(desktopPrivateAuthBundlePatch('/opt/harness/dsh')).toBe(
      '/opt/harness/dsh/node_modules/@deepseek-ai/dsh-desktop-private-auth/cordis.patch.yml',
    )
  })

  it('reports an absent enterprise-auth entry', () => {
    expect(inspectDesktopPrivateAuthPatch('- id: ui-theme\n  config:\n    preference: dark\n')).toEqual({ kind: 'absent' })
  })
})

describe('privateAuthCookieHeader', () => {
  it('joins the cookie jar entries and drops empty values', () => {
    expect(privateAuthCookieHeader([
      { name: 'dsh_desktop_session', value: 'session' },
      { name: 'empty', value: '' },
      { name: 'other', value: 'value' },
    ])).toBe('dsh_desktop_session=session; other=value')
  })

  it('returns undefined for an empty jar', () => {
    expect(privateAuthCookieHeader([])).toBeUndefined()
  })
})

describe('probePrivateAuthSession', () => {
  it('distinguishes a live session, an explicit rejection, and an unreachable Host', async () => {
    await expect(probePrivateAuthSession('http://localhost:3090', 'session=cookie',
      async () => new Response('{"sub":"alice"}', { status: 200 }))).resolves.toBe('live')
    await expect(probePrivateAuthSession('http://localhost:3090', 'session=cookie',
      async () => new Response('{"error":"unauthenticated"}', { status: 401 }))).resolves.toBe('unauthenticated')
    await expect(probePrivateAuthSession('http://localhost:3090', 'session=cookie',
      async () => new Response(null, { status: 503 }))).resolves.toBe('unavailable')
    await expect(probePrivateAuthSession('http://localhost:3090', 'session=cookie',
      async () => { throw new Error('connect ECONNREFUSED') })).resolves.toBe('unavailable')
  })
})

describe('shouldFallbackPrivateAuthSession', () => {
  const desktopCookie = 'dsh-desktop-session=desktop'

  it('falls back only when the Host explicitly rejects the active enterprise cookie', async () => {
    await expect(shouldFallbackPrivateAuthSession('http://localhost:3090', 'dsh_desktop_session=stale',
      desktopCookie, async () => new Response('{"error":"unauthenticated"}', { status: 401 }))).resolves.toBe(true)
  })

  it('keeps the active cookie when the Host cannot answer or the session is still live', async () => {
    await expect(shouldFallbackPrivateAuthSession('http://localhost:3090', 'dsh_desktop_session=live',
      desktopCookie, async () => new Response('{"sub":"alice"}', { status: 200 }))).resolves.toBe(false)
    await expect(shouldFallbackPrivateAuthSession('http://localhost:3090', 'dsh_desktop_session=live',
      desktopCookie, async () => { throw new Error('connect ECONNREFUSED') })).resolves.toBe(false)
  })

  it('does not probe when the Desktop credential is already active', async () => {
    const send = vi.fn(async () => new Response(null, { status: 401 }))
    await expect(shouldFallbackPrivateAuthSession('http://localhost:3090', desktopCookie, desktopCookie, send))
      .resolves.toBe(false)
    expect(send).not.toHaveBeenCalled()
  })
})

describe('validatePrivateAuthSession', () => {
  it('accepts the Host current-user response', async () => {
    const send = vi.fn(async () => new Response('{"sub":"alice"}', { status: 200 }))
    await expect(validatePrivateAuthSession('http://localhost:3090', 'dsh_desktop_session=session', send))
      .resolves.toBe(true)
    expect(send).toHaveBeenCalledWith('http://localhost:3090/auth/me', expect.objectContaining({
      headers: { cookie: 'dsh_desktop_session=session' },
    }))
  })

  it('rejects an unauthenticated or unreachable Host', async () => {
    await expect(validatePrivateAuthSession('http://localhost:3090', 'stale=value',
      async () => new Response('{"error":"unauthenticated"}', { status: 401 }))).resolves.toBe(false)
    await expect(validatePrivateAuthSession('http://localhost:3090', 'stale=value',
      async () => { throw new Error('connect ECONNREFUSED') })).resolves.toBe(false)
  })
})

describe('waitForPrivateAuthSession', () => {
  it('accepts a restored Host session once the current-user route answers', async () => {
    let calls = 0
    const send = vi.fn(async () => {
      calls += 1
      return calls === 1
        ? new Response(null, { status: 401 })
        : new Response('{"sub":"alice"}', { status: 200 })
    })
    await expect(waitForPrivateAuthSession('http://localhost:3090', 'dsh_desktop_session=session', send, 3, 1))
      .resolves.toBe(true)
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('gives up after the configured attempts', async () => {
    const send = vi.fn(async () => new Response(null, { status: 401 }))
    await expect(waitForPrivateAuthSession('http://localhost:3090', 'stale=value', send, 3, 1))
      .resolves.toBe(false)
    expect(send).toHaveBeenCalledTimes(3)
  })
})

describe('signOutDesktopPrivateAuth', () => {
  const auth = { origin: 'http://localhost:3090', issuer: 'https://auth.example.com' }

  it('ends the Host and issuer sessions before clearing deployment cookies', async () => {
    const send = vi.fn(async () => new Response(null, {
      status: 302,
      headers: { location: 'https://auth.example.com/logout?state=1' },
    }))
    const sendInSession = vi.fn(async () => new Response(null, { status: 200 }))
    const removeCookie = vi.fn(async () => {})
    const warn = vi.fn()
    await signOutDesktopPrivateAuth({
      auth,
      hostUrl: 'http://localhost:3090',
      hostCookie: 'session=enterprise',
      send,
      sendInSession,
      cookiesFor: async () => [{ name: 'session', value: 'enterprise' }],
      removeCookie,
      warn,
    })
    expect(send).toHaveBeenCalledWith('http://localhost:3090/auth/logout', expect.objectContaining({
      method: 'POST',
      redirect: 'manual',
      headers: { cookie: 'session=enterprise' },
    }))
    expect(sendInSession).toHaveBeenCalledWith('https://auth.example.com/logout?state=1', { redirect: 'follow' })
    expect(removeCookie).toHaveBeenCalledWith(auth.origin, 'session')
    expect(warn).not.toHaveBeenCalled()
  })

  it('still clears deployment cookies when the Host cannot answer', async () => {
    const removeCookie = vi.fn(async () => {})
    const warn = vi.fn()
    await signOutDesktopPrivateAuth({
      auth,
      hostUrl: 'http://localhost:3090',
      hostCookie: 'session=enterprise',
      send: async () => { throw new Error('connect ECONNREFUSED') },
      sendInSession: vi.fn(),
      cookiesFor: async () => [{ name: 'session', value: 'enterprise' }],
      removeCookie,
      warn,
    })
    expect(removeCookie).toHaveBeenCalledWith(auth.origin, 'session')
    expect(warn).toHaveBeenCalledWith('desktop private auth: sign-out request failed', expect.any(Error))
  })

  it('clears cookies without a Host request when the Host is stopped', async () => {
    const send = vi.fn()
    const removeCookie = vi.fn(async () => {})
    await signOutDesktopPrivateAuth({
      auth,
      hostUrl: undefined,
      hostCookie: undefined,
      send,
      sendInSession: vi.fn(),
      cookiesFor: async () => [],
      removeCookie,
      warn: vi.fn(),
    })
    expect(send).not.toHaveBeenCalled()
    expect(removeCookie).not.toHaveBeenCalled()
  })
})
