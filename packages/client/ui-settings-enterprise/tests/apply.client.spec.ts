// @vitest-environment jsdom
/** The enterprise page, its navigation icon, and its Plugins-page market tab follow the slot declarations. */
import { Context } from '@deepseek-ai/cordis'
import { expect, it, vi } from 'vitest'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { TestRemote } from '@deepseek-ai/dsh-client-test-runtime'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import type { ModelSignInService } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { apply, inject } from '../src/client/index.ts'
import type { EnterpriseMarketInjected } from '../src/client/EnterpriseMarketTab.tsx'

/** Read one injected operation without widening the slot registry's opaque inject record. */
function operation(face: Record<string, unknown>, name: string): () => Promise<void> {
  const value = face[name]
  if (typeof value !== 'function') throw new Error(`missing injected operation: ${name}`)
  return value as () => Promise<void>
}

it('registers the five enterprise sections, their icons, and the market tab, and removes them all on disposal', async () => {
  const ctx = new Context()
  try {
    await ctx.plugin(SlotRegistry).await()
    ctx.provide('locale', new LocaleRuntime(ctx))
    const listBundles = vi.fn(async () => ({ ok: true as const, value: [] }))
    new TestRemote(ctx, { pluginManager: { listBundles } })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 500 })))
    const slots = ctx.get('slots') as SlotRegistry
    slots.register({
      name: 'root',
      children: {
        'settings.launcher': { kind: 'single', scope: 'root' },
        'settings.section': { kind: 'list', scope: 'root' },
        'settings.section.icon': { kind: 'list', scope: 'root', inline: true },
        'plugins.tab': { kind: 'list', scope: 'root' },
        'plugins.detail.actions': { kind: 'list', scope: 'root' },
        'plugins.card.badge': { kind: 'list', scope: 'root' },
        'plugins.detail.badge': { kind: 'list', scope: 'root' },
        'plugins.detail.section': { kind: 'list', scope: 'root' },
      },
    } as never, () => null)
    const fiber = ctx.plugin({ inject, apply })
    await fiber.await()
    const deployment = ctx.get('deploymentModels')
    expect(deployment).toBeDefined()
    expect(deployment?.policy.getSnapshot().policy).toBeUndefined()
    expect(typeof deployment?.ensure).toBe('function')
    const launcher = slots.entries('settings.launcher')
    expect(launcher).toHaveLength(1)
    expect(typeof operation(launcher[0]!.inject!(), 'signIn')).toBe('function')
    expect(typeof operation(launcher[0]!.inject!(), 'signOut')).toBe('function')
    const sections = slots.entries('settings.section')
    expect(sections.map(entry => entry.options.id)).toEqual([
      'account-device', 'enterprise-policy', 'enterprise-usage', 'enterprise-update', 'enterprise-diagnostics',
    ])
    expect(sections.map(entry => entry.options.order)).toEqual([21, 22, 23, 24, 26])
    expect(slots.entries('settings.section.icon').map(entry => entry.options.id)).toEqual([
      'account-device', 'enterprise-policy', 'enterprise-usage', 'enterprise-update', 'enterprise-diagnostics',
    ])
    const tab = slots.entries('plugins.tab').find(entry => entry.options.id === 'enterprise-market')
    expect(tab).toBeDefined()
    expect(tab?.options.order).toBe(-1)
    const injected: object = tab!.inject!()
    const face = injected as EnterpriseMarketInjected
    expect(face.hooks.bundles.getSnapshot()).toEqual({ status: 'idle', bundles: {} })
    expect(face.hooks.local.getSnapshot()).toEqual({ status: 'idle', packages: {} })
    await face.refresh()
    expect(listBundles).toHaveBeenCalledOnce()
    expect(listBundles).toHaveBeenCalledWith({})
    expect(face.hooks.bundles.getSnapshot().status).toBe('ready')
    expect(slots.entries('plugins.detail.actions').some(entry => entry.options.id === 'enterprise-submit')).toBe(true)
    expect(slots.entries('plugins.card.badge').some(entry => entry.options.id === 'enterprise-submission-badge')).toBe(true)
    expect(slots.entries('plugins.card.badge').some(entry => entry.options.id === 'enterprise-local-conflict')).toBe(true)
    expect(slots.entries('plugins.detail.badge').some(entry => entry.options.id === 'enterprise-submission-badge')).toBe(true)
    expect(slots.entries('plugins.detail.badge').some(entry => entry.options.id === 'enterprise-local-conflict')).toBe(true)
    expect(slots.entries('plugins.detail.section').some(entry => entry.options.id === 'enterprise-local-conflict')).toBe(true)
    const sectionFace = sections[0]!.inject!()
    const signOut = operation(sectionFace, 'signOut')
    const signIn = operation(sectionFace, 'signIn')
    const rejected = vi.fn(async (_input: URL, _init: RequestInit) => new Response(null, { status: 403 }))
    vi.stubGlobal('fetch', rejected)
    await expect(signOut()).rejects.toThrow('403')
    const request = rejected.mock.calls[0]!
    expect(request[0].href).toContain('auth/logout')
    expect(request[1]).toMatchObject({
      method: 'POST',
      credentials: 'same-origin',
      headers: { accept: 'application/json' },
    })
    vi.stubGlobal('fetch', vi.fn(async (_input: URL, _init: RequestInit) => new Response(
      JSON.stringify({ location: '/' }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    )))
    await signOut()
    await signIn()
    await fiber.dispose()
    expect(ctx.get('deploymentModels')).toBeUndefined()
    expect(slots.entries('settings.launcher')).toHaveLength(0)
    expect(slots.entries('settings.section')).toHaveLength(0)
    expect(slots.entries('settings.section.icon')).toHaveLength(0)
    expect(slots.entries('plugins.tab')).toHaveLength(0)
    expect(slots.entries('plugins.detail.actions')).toHaveLength(0)
    expect(slots.entries('plugins.card.badge')).toHaveLength(0)
    expect(slots.entries('plugins.detail.badge')).toHaveLength(0)
    expect(slots.entries('plugins.detail.section')).toHaveLength(0)
  } finally {
    vi.unstubAllGlobals()
    await ctx.fiber.dispose()
  }
})

it('keeps the five sections when the shell has declared no icon slot', async () => {
  const ctx = new Context()
  try {
    await ctx.plugin(SlotRegistry).await()
    ctx.provide('locale', new LocaleRuntime(ctx))
    new TestRemote(ctx, { pluginManager: { listBundles: vi.fn(async () => ({ ok: true as const, value: [] })) } })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 500 })))
    const slots = ctx.get('slots') as SlotRegistry
    // The settings shell declares `settings.section` and `settings.section.icon` through separate
    // registrations; a page whose shell has only the first must still offer its sections.
    slots.register({
      name: 'root',
      children: {
        'settings.launcher': { kind: 'single', scope: 'root' },
        'settings.section': { kind: 'list', scope: 'root' },
        'plugins.tab': { kind: 'list', scope: 'root' },
        'plugins.detail.actions': { kind: 'list', scope: 'root' },
      },
    } as never, () => null)
    const fiber = ctx.plugin({ inject, apply })
    await fiber.await()
    expect(slots.entries('settings.section').map(entry => entry.options.id)).toEqual([
      'account-device', 'enterprise-policy', 'enterprise-usage', 'enterprise-update', 'enterprise-diagnostics',
    ])
    expect(slots.entries('settings.section.icon')).toHaveLength(0)
    await fiber.dispose()
  } finally {
    vi.unstubAllGlobals()
    await ctx.fiber.dispose()
  }
})

it('delegates reauthentication to the Desktop private-auth bridge', async () => {
  const signIn = vi.fn(async () => true)
  const signOut = vi.fn(async () => true)
  Object.defineProperty(globalThis, 'dshDesktop', {
    value: { protocolVersion: 1, privateAuth: { signIn, signOut } },
    configurable: true,
  })
  const ctx = new Context()
  try {
    await ctx.plugin(SlotRegistry).await()
    ctx.provide('locale', new LocaleRuntime(ctx))
    new TestRemote(ctx, { pluginManager: { listBundles: vi.fn(async () => ({ ok: true as const, value: [] })) } })
    const fetchMock = vi.fn(async () => new Response(null, { status: 403 }))
    vi.stubGlobal('fetch', fetchMock)
    const slots = ctx.get('slots') as SlotRegistry
    slots.register({
      name: 'root',
      children: {
        'settings.launcher': { kind: 'single', scope: 'root' },
        'settings.section': { kind: 'list', scope: 'root' },
        'settings.section.icon': { kind: 'list', scope: 'root', inline: true },
        'plugins.tab': { kind: 'list', scope: 'root' },
        'plugins.detail.actions': { kind: 'list', scope: 'root' },
        'plugins.card.badge': { kind: 'list', scope: 'root' },
        'plugins.detail.badge': { kind: 'list', scope: 'root' },
        'plugins.detail.section': { kind: 'list', scope: 'root' },
      },
    } as never, () => null)
    const fiber = ctx.plugin({ inject, apply })
    await fiber.await()
    const face = slots.entries('settings.section')[0]!.inject!()
    const signInFace = operation(face, 'signIn')
    const signOutFace = operation(face, 'signOut')
    await expect(signInFace()).resolves.toBeUndefined()
    expect(signIn).toHaveBeenCalledOnce()
    signIn.mockResolvedValueOnce(false)
    await expect(signInFace()).resolves.toBeUndefined()
    await expect(signOutFace()).resolves.toBeUndefined()
    expect(signOut).toHaveBeenCalledOnce()
    expect(fetchMock).not.toHaveBeenCalled()
    signOut.mockResolvedValueOnce(false)
    await expect(signOutFace()).rejects.toThrow('403')
    expect(fetchMock).toHaveBeenCalledOnce()
    await fiber.dispose()
  } finally {
    delete (globalThis as { dshDesktop?: unknown }).dshDesktop
    vi.unstubAllGlobals()
    await ctx.fiber.dispose()
  }
})

/** A complete `ready` policy answer for the gate's post-sign-in read. */
const READY_POLICY = {
  status: 'ready',
  policy: {
    fetchedAt: 1, policyVersion: 'p', identity: {
      subject: 's', name: 'n', email: '', department: '', team: '', roles: [], instance: 'i',
    },
    organization: 'o', models: [], defaultModel: '', reasoningEffort: 'high',
    clientPolicy: {
      minVersion: '0.0.0', updateChannel: 'stable', telemetryEnabled: false,
      allowedPlatforms: [], allowExternalEndpoints: false, diagnosticsUpload: false,
    },
    update: null,
    quota: {
      monthlyTokens: 0, monthlyCost: 0, usedTokens: 0, usedCost: 0,
      overLimit: false, overLimitAction: 'WARN', degradeModel: '',
    },
    allowCustomModels: false, pluginIndexUrl: null, plugins: [], lastSeenAt: null, updateHistory: [],
  },
  compliance: { compliant: true, issues: [], platform: 'darwin', version: '1', minVersion: '0.0.0' },
  device: { id: 'd', name: 'n', platform: 'darwin', arch: 'arm64' },
  pluginStates: [],
  localUsage: { todayTokens: 0, monthTokens: 0, models: [], days: [], lastReportedAt: null },
}

it('gates model work behind Desktop sign-in and refreshes the policy after it succeeds', async () => {
  const listeners = new Set<(signedIn: boolean) => void>()
  const onSettled = vi.fn((listener: (signedIn: boolean) => void) => {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  })
  const settle = (signedIn: boolean): void => { for (const listener of [...listeners]) listener(signedIn) }
  const signedOutListeners = new Set<() => void>()
  const onSignedOut = vi.fn((listener: () => void) => {
    signedOutListeners.add(listener)
    return () => { signedOutListeners.delete(listener) }
  })
  const signIn = vi.fn(async () => true)
  Object.defineProperty(globalThis, 'dshDesktop', {
    value: { protocolVersion: 1, privateAuth: { signIn, signOut: vi.fn(async () => true), onSettled, onSignedOut } },
    configurable: true,
  })
  const ctx = new Context()
  try {
    await ctx.plugin(SlotRegistry).await()
    ctx.provide('locale', new LocaleRuntime(ctx))
    new TestRemote(ctx, { pluginManager: { listBundles: vi.fn(async () => ({ ok: true as const, value: [] })) } })
    const fetchMock = vi.fn(async () => new Response(null, { status: 503 }))
    vi.stubGlobal('fetch', fetchMock)
    const slots = ctx.get('slots') as SlotRegistry
    slots.register({ name: 'root', children: { 'settings.launcher': { kind: 'single', scope: 'root' } } } as never, () => null)
    const fiber = ctx.plugin({ inject, apply })
    await fiber.await()
    const gate = ctx.get('modelSignIn') as ModelSignInService
    expect(gate.required()).toBe(false)
    await expect(gate.request()).resolves.toBe(true)
    expect(signIn).not.toHaveBeenCalled()
    await ctx.get('deploymentModels')!.ensure()
    expect(gate.required()).toBe(true)

    const cancelled = gate.request()
    await vi.waitFor(() => { expect(signIn).toHaveBeenCalledOnce() })
    settle(false)
    await expect(cancelled).resolves.toBe(false)

    signIn.mockResolvedValueOnce(false)
    await expect(gate.request()).resolves.toBe(false)

    signIn.mockResolvedValueOnce(true)
    const accepted = gate.request()
    await vi.waitFor(() => { expect(signIn).toHaveBeenCalledTimes(3) })
    settle(true)
    await expect(accepted).resolves.toBe(true)
    expect(onSettled).toHaveBeenCalledTimes(4)

    fetchMock.mockResolvedValueOnce(Response.json(READY_POLICY))
    await ctx.get('deploymentModels')!.ensure()
    expect(gate.required()).toBe(false)
    await expect(gate.request()).resolves.toBe(true)

    // Signing out clears the signed-in snapshot without leaving the workspace.
    fetchMock.mockResolvedValue(new Response(null, { status: 503 }))
    for (const listener of [...signedOutListeners]) listener()
    await vi.waitFor(() => { expect(gate.required()).toBe(true) })

    await fiber.dispose()
    expect(ctx.get('modelSignIn')).toBeUndefined()
  } finally {
    delete (globalThis as { dshDesktop?: unknown }).dshDesktop
    vi.unstubAllGlobals()
    await ctx.fiber.dispose()
  }
})

it('treats a shell without sign-in events as a browser sign-in', async () => {
  Object.defineProperty(globalThis, 'dshDesktop', {
    value: { protocolVersion: 1, privateAuth: { signIn: vi.fn(async () => true), signOut: vi.fn(async () => true) } },
    configurable: true,
  })
  const ctx = new Context()
  try {
    await ctx.plugin(SlotRegistry).await()
    ctx.provide('locale', new LocaleRuntime(ctx))
    new TestRemote(ctx, { pluginManager: { listBundles: vi.fn(async () => ({ ok: true as const, value: [] })) } })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 503 })))
    const slots = ctx.get('slots') as SlotRegistry
    slots.register({ name: 'root', children: { 'settings.launcher': { kind: 'single', scope: 'root' } } } as never, () => null)
    const fiber = ctx.plugin({ inject, apply })
    await fiber.await()
    const gate = ctx.get('modelSignIn') as ModelSignInService
    await ctx.get('deploymentModels')!.ensure()
    expect(gate.required()).toBe(true)
    await expect(gate.request()).resolves.toBe(false)
    await fiber.dispose()
  } finally {
    delete (globalThis as { dshDesktop?: unknown }).dshDesktop
    vi.unstubAllGlobals()
    await ctx.fiber.dispose()
  }
})

it('re-reads the policy cache on a timer so the sidebar update notice stays current', async () => {
  vi.useFakeTimers()
  const ctx = new Context()
  try {
    await ctx.plugin(SlotRegistry).await()
    ctx.provide('locale', new LocaleRuntime(ctx))
    new TestRemote(ctx, { pluginManager: { listBundles: vi.fn(async () => ({ ok: true as const, value: [] })) } })
    const fetchMock = vi.fn(async () => Response.json(READY_POLICY))
    vi.stubGlobal('fetch', fetchMock)
    const slots = ctx.get('slots') as SlotRegistry
    slots.register({
      name: 'root',
      children: {
        'settings.launcher': { kind: 'single', scope: 'root' },
        'settings.section': { kind: 'list', scope: 'root' },
        'plugins.tab': { kind: 'list', scope: 'root' },
        'plugins.detail.actions': { kind: 'list', scope: 'root' },
      },
    } as never, () => null)
    const fiber = ctx.plugin({ inject, apply })
    await fiber.await()
    await ctx.get('deploymentModels')!.ensure()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await fiber.dispose()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  } finally {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    await ctx.fiber.dispose()
  }
})

it('retries an unavailable policy read so a restored session appears without another click', async () => {
  vi.useFakeTimers()
  const ctx = new Context()
  try {
    await ctx.plugin(SlotRegistry).await()
    ctx.provide('locale', new LocaleRuntime(ctx))
    new TestRemote(ctx, { pluginManager: { listBundles: vi.fn(async () => ({ ok: true as const, value: [] })) } })
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json(READY_POLICY))
    vi.stubGlobal('fetch', fetchMock)
    const slots = ctx.get('slots') as SlotRegistry
    slots.register({ name: 'root', children: { 'settings.launcher': { kind: 'single', scope: 'root' } } } as never, () => null)
    const fiber = ctx.plugin({ inject, apply })
    await fiber.await()
    const deployment = ctx.get('deploymentModels')!
    const gate = ctx.get('modelSignIn') as ModelSignInService
    await deployment.ensure()
    expect(gate.required()).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(gate.required()).toBe(false)
    expect(deployment.policy.getSnapshot().policy).toBeDefined()
    await fiber.dispose()
  } finally {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    await ctx.fiber.dispose()
  }
})

it('stops unavailable policy retries after the bounded attempts and on disposal', async () => {
  vi.useFakeTimers()
  const ctx = new Context()
  try {
    await ctx.plugin(SlotRegistry).await()
    ctx.provide('locale', new LocaleRuntime(ctx))
    new TestRemote(ctx, { pluginManager: { listBundles: vi.fn(async () => ({ ok: true as const, value: [] })) } })
    const fetchMock = vi.fn(async () => new Response(null, { status: 503 }))
    vi.stubGlobal('fetch', fetchMock)
    const slots = ctx.get('slots') as SlotRegistry
    slots.register({ name: 'root', children: { 'settings.launcher': { kind: 'single', scope: 'root' } } } as never, () => null)
    const fiber = ctx.plugin({ inject, apply })
    await fiber.await()
    const deployment = ctx.get('deploymentModels')!
    await deployment.ensure()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(31_000)
    expect(fetchMock).toHaveBeenCalledTimes(6)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(fetchMock).toHaveBeenCalledTimes(6)
    await fiber.dispose()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(fetchMock).toHaveBeenCalledTimes(6)
  } finally {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    await ctx.fiber.dispose()
  }
})

it('sends a signed-out browser composer to the deployment login route', async () => {
  const ctx = new Context()
  try {
    await ctx.plugin(SlotRegistry).await()
    ctx.provide('locale', new LocaleRuntime(ctx))
    new TestRemote(ctx, { pluginManager: { listBundles: vi.fn(async () => ({ ok: true as const, value: [] })) } })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 503 })))
    const slots = ctx.get('slots') as SlotRegistry
    slots.register({ name: 'root', children: { 'settings.launcher': { kind: 'single', scope: 'root' } } } as never, () => null)
    const fiber = ctx.plugin({ inject, apply })
    await fiber.await()
    const gate = ctx.get('modelSignIn') as ModelSignInService
    await ctx.get('deploymentModels')!.ensure()
    expect(gate.required()).toBe(true)
    await expect(gate.request()).resolves.toBe(false)
    await fiber.dispose()
  } finally {
    vi.unstubAllGlobals()
    await ctx.fiber.dispose()
  }
})
