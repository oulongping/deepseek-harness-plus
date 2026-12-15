// @vitest-environment jsdom
/** The Factory that renders one settings page wherever a surface shows it. */
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FactoryComponentPropsOf } from '@deepseek-ai/dsh-client-ui-slots/client'
import { SettingsSectionView } from '../src/client/SettingsSectionView.tsx'

afterEach(cleanup)

describe('SettingsSectionView', () => {
  it('renders the requested entry with the caller\'s leave action', () => {
    const close = vi.fn()
    const renderSlot = vi.fn<FactoryComponentPropsOf<'settings.section.view'>['renderSlot']>(() => <p>page body</p>)
    const props = { id: 'timeline', close, renderSlot } as Partial<FactoryComponentPropsOf<'settings.section.view'>>
    render(<SettingsSectionView {...props as FactoryComponentPropsOf<'settings.section.view'>} />)
    expect(screen.getByText('page body')).toBeTruthy()
    expect(renderSlot).toHaveBeenCalledOnce()
    const [key, owner, options] = renderSlot.mock.calls[0]!
    expect(key).toBe('settings.section')
    expect(owner.close).toBe(close)
    expect(owner.renderSection).toBeTypeOf('function')
    expect(options).toEqual({ only: 'timeline' })
  })
})
