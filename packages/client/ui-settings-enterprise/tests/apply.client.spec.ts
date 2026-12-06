// @vitest-environment jsdom
/** The enterprise page, its navigation icon, and its Plugins-page market tab follow the slot declarations. */
import { Context } from '@deepseek-ai/cordis'
import { expect, it, vi } from 'vitest'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { TestRemote } from '@deepseek-ai/dsh-client-test-runtime'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { apply, inject } from '../src/client/index.ts'
import type { EnterpriseMarketInjected } from '../src/client/EnterpriseMarketTab.tsx'

it('registers the enterprise section, its icon, and the market tab, and removes them all on disposal', async () => {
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
        'settings.section': { kind: 'list', scope: 'root' },
        'settings.section.icon': { kind: 'list', scope: 'root', inline: true },
        'plugins.tab': { kind: 'list', scope: 'root' },
      },
    } as never, () => null)
    const fiber = ctx.plugin({ inject, apply })
    await fiber.await()
    const deployment = ctx.get('enterpriseDeployment')
    expect(deployment).toBeDefined()
    expect(deployment?.policy.getSnapshot().status).toBe('idle')
    expect(typeof deployment?.ensure).toBe('function')
    const section = slots.entries('settings.section').find(entry => entry.options.id === 'enterprise')
    expect(section).toBeDefined()
    expect(section?.options.order).toBe(12)
    expect(slots.entries('settings.section.icon').some(entry => entry.options.id === 'enterprise')).toBe(true)
    const tab = slots.entries('plugins.tab').find(entry => entry.options.id === 'enterprise-market')
    expect(tab).toBeDefined()
    expect(tab?.options.order).toBe(-1)
    const injected: object = tab!.inject!()
    const face = injected as EnterpriseMarketInjected
    expect(face.hooks.bundles.getSnapshot()).toEqual({ status: 'idle', bundles: {} })
    await face.refresh()
    expect(listBundles).toHaveBeenCalledOnce()
    expect(face.hooks.bundles.getSnapshot().status).toBe('ready')
    await fiber.dispose()
    expect(ctx.get('enterpriseDeployment')).toBeUndefined()
    expect(slots.entries('settings.section')).toHaveLength(0)
    expect(slots.entries('settings.section.icon')).toHaveLength(0)
    expect(slots.entries('plugins.tab')).toHaveLength(0)
  } finally {
    vi.unstubAllGlobals()
    await ctx.fiber.dispose()
  }
})
