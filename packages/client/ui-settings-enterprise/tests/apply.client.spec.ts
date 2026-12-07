// @vitest-environment jsdom
/** The enterprise page, its navigation icon, and its Plugins-page market tab follow the slot declarations. */
import { Context } from '@deepseek-ai/cordis'
import { expect, it, vi } from 'vitest'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { TestRemote } from '@deepseek-ai/dsh-client-test-runtime'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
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
      },
    } as never, () => null)
    const fiber = ctx.plugin({ inject, apply })
    await fiber.await()
    const deployment = ctx.get('enterpriseDeployment')
    expect(deployment).toBeDefined()
    expect(deployment?.policy.getSnapshot().status).toBe('idle')
    expect(typeof deployment?.ensure).toBe('function')
    const launcher = slots.entries('settings.launcher')
    expect(launcher).toHaveLength(1)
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
    await face.refresh()
    expect(listBundles).toHaveBeenCalledOnce()
    expect(face.hooks.bundles.getSnapshot().status).toBe('ready')
    expect(slots.entries('plugins.detail.actions').some(entry => entry.options.id === 'enterprise-submit')).toBe(true)
    const sectionFace = sections[0]!.inject!()
    const signOut = operation(sectionFace, 'signOut')
    const signIn = operation(sectionFace, 'signIn')
    const rejected = vi.fn(async (_input: URL, _init: RequestInit) => new Response(null, { status: 403 }))
    vi.stubGlobal('fetch', rejected)
    await expect(signOut()).rejects.toThrow('403')
    const request = rejected.mock.calls[0]!
    expect(request[0].href).toContain('auth/logout')
    expect(request[1]).toMatchObject({ method: 'POST', credentials: 'same-origin', redirect: 'manual' })
    vi.stubGlobal('fetch', vi.fn(async (_input: URL, _init: RequestInit) => new Response(null, { status: 200 })))
    await signOut()
    await signIn()
    await fiber.dispose()
    expect(ctx.get('enterpriseDeployment')).toBeUndefined()
    expect(slots.entries('settings.launcher')).toHaveLength(0)
    expect(slots.entries('settings.section')).toHaveLength(0)
    expect(slots.entries('settings.section.icon')).toHaveLength(0)
    expect(slots.entries('plugins.tab')).toHaveLength(0)
    expect(slots.entries('plugins.detail.actions')).toHaveLength(0)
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
