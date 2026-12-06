// @vitest-environment jsdom
/** The bundle detail action submits an installed third-party plugin for review. */
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { EnterpriseSubmitAction } from '../src/client/EnterpriseSubmitAction.tsx'
import { en } from '../src/client/locales.ts'
import type { PluginPackageRef, PluginsSubject } from '@deepseek-ai/dsh-client-ui-plugin-manager/client'

afterEach(cleanup)

const bundle: PluginPackageRef = {
  name: '@acme/demo',
  version: '1.2.0',
  installed: true,
  availability: 'profile',
  official: false,
  enabled: true,
  rows: [],
}

/** @param pkg - bundle facts. @param submit - injected command. @returns rendered props. */
function props(pkg: PluginPackageRef, submit = vi.fn(async () => {})) {
  const t = (key: keyof typeof en): string => en[key]
  return {
    subject: { kind: 'bundle', pkg } as PluginsSubject,
    submit,
    t,
  } as ComponentProps<typeof EnterpriseSubmitAction>
}

it('confirms before submitting an installed third-party bundle', async () => {
  const submit = vi.fn(async () => {})
  render(<EnterpriseSubmitAction {...props(bundle, submit)} />)
  fireEvent.click(screen.getByRole('button', { name: en.submitToMarket }))
  expect(screen.getByText(en.submitConfirm)).toBeTruthy()
  expect(submit).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: en.submitConfirmAction }))
  expect(await screen.findByText(en.submitSucceeded)).toBeTruthy()
  expect(submit).toHaveBeenCalledWith('@acme/demo')
})

it('cancels confirmation without submitting', () => {
  const submit = vi.fn(async () => {})
  render(<EnterpriseSubmitAction {...props(bundle, submit)} />)
  fireEvent.click(screen.getByRole('button', { name: en.submitToMarket }))
  fireEvent.click(screen.getByRole('button', { name: en.submitCancel }))
  expect(screen.queryByText(en.submitConfirm)).toBeNull()
  expect(screen.getByRole('button', { name: en.submitToMarket })).toBeTruthy()
  expect(submit).not.toHaveBeenCalled()
})

it('shows the host refusal and keeps the action available', async () => {
  const submit = vi.fn(async () => { throw new Error('该版本已在审核中') })
  render(<EnterpriseSubmitAction {...props(bundle, submit)} />)
  fireEvent.click(screen.getByRole('button', { name: en.submitToMarket }))
  fireEvent.click(screen.getByRole('button', { name: en.submitConfirmAction }))
  expect((await screen.findByRole('alert')).textContent).toContain(`${en.submitFailed}：该版本已在审核中`)
  expect(screen.getByRole('button', { name: en.submitToMarket })).toBeTruthy()
})

it('shows a non-Error rejection', async () => {
  const submit = vi.fn(async () => { throw '字符串错误' })
  render(<EnterpriseSubmitAction {...props(bundle, submit)} />)
  fireEvent.click(screen.getByRole('button', { name: en.submitToMarket }))
  fireEvent.click(screen.getByRole('button', { name: en.submitConfirmAction }))
  expect((await screen.findByRole('alert')).textContent).toContain('字符串错误')
})

it.each([
  { installed: false },
  { official: true },
  { availability: 'installation' as const },
  { availability: 'missing' as const },
])('renders nothing for a bundle that cannot be submitted: %o', (overrides) => {
  const { container } = render(<EnterpriseSubmitAction {...props({ ...bundle, ...overrides })} />)
  expect(container.firstChild).toBeNull()
})

it('renders nothing for a row subject', () => {
  const t = (key: keyof typeof en): string => en[key]
  const rowProps = {
    subject: { kind: 'row', pkg: bundle, row: { rowId: 'main', moduleName: 'demo', enabled: true } },
    submit: vi.fn(),
    t,
  } as ComponentProps<typeof EnterpriseSubmitAction>
  const { container } = render(<EnterpriseSubmitAction {...rowProps} />)
  expect(container.firstChild).toBeNull()
})
