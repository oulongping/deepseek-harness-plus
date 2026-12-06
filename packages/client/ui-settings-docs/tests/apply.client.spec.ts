// @vitest-environment jsdom
/** The product documentation section and its icon follow the settings slot declarations. */
import { Context } from '@deepseek-ai/cordis'
import { expect, it } from 'vitest'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { resolveSlotLabel } from '@deepseek-ai/dsh-client-ui-slots/client'
import { apply, inject, NS } from '../src/client/index.ts'
import { apply as hostApply } from '../src/index.ts'

it('keeps the Host Loader entry inert and declares the services it uses', () => {
  expect(hostApply).not.toThrow()
  expect(inject).toEqual(['slots', 'locale'])
  expect(NS).toBe('settings.docs')
})

it('registers the documentation section and icon, then removes both on disposal', async () => {
  const ctx = new Context()
  try {
    await ctx.plugin(SlotRegistry).await()
    const locale = new LocaleRuntime(ctx)
    locale.setLocale('zh')
    ctx.provide('locale', locale)
    const slots = ctx.get('slots') as SlotRegistry
    slots.register({
      name: 'root',
      children: {
        'settings.section': { kind: 'list', scope: 'root' },
        'settings.section.icon': { kind: 'list', scope: 'root', inline: true },
      },
    } as never, () => null)
    const fiber = ctx.plugin({ inject, apply })
    await fiber.await()
    const sections = slots.entries('settings.section')
    expect(sections.map(entry => entry.options.id)).toEqual(['product-docs'])
    expect(sections[0]?.options.order).toBe(40)
    expect(resolveSlotLabel(sections[0]!.options.label)).toBe('产品文档')
    expect(slots.entries('settings.section.icon').map(entry => entry.options.id)).toEqual(['product-docs'])
    await fiber.dispose()
    expect(slots.entries('settings.section')).toHaveLength(0)
    expect(slots.entries('settings.section.icon')).toHaveLength(0)
  } finally {
    await ctx.fiber.dispose()
  }
})

it('registers the section when the navigation icon slot is undeclared', async () => {
  const ctx = new Context()
  try {
    await ctx.plugin(SlotRegistry).await()
    const locale = new LocaleRuntime(ctx)
    ctx.provide('locale', locale)
    const slots = ctx.get('slots') as SlotRegistry
    slots.register({
      name: 'root',
      children: { 'settings.section': { kind: 'list', scope: 'root' } },
    } as never, () => null)
    const fiber = ctx.plugin({ inject, apply })
    await fiber.await()
    expect(slots.entries('settings.section').map(entry => entry.options.id)).toEqual(['product-docs'])
    expect(slots.entries('settings.section.icon')).toHaveLength(0)
    await fiber.dispose()
  } finally {
    await ctx.fiber.dispose()
  }
})
