// @vitest-environment jsdom
/** The bundle detail action submits an installed third-party plugin for review. */
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { bindSnapshotSelector } from '@deepseek-ai/dsh-client-test-runtime'
import { EnterpriseSubmitAction } from '../src/client/EnterpriseSubmitAction.tsx'
import { en } from '../src/client/locales.ts'
import type { EnterpriseSubmissionState } from '../src/client/submission-store.ts'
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

/** @param pkg - bundle facts. @param submit - injected command. @param rows - account submissions. @returns rendered props. */
function props(
  pkg: PluginPackageRef,
  submit = vi.fn(async () => {}),
  rows: EnterpriseSubmissionState['rows'] = [],
) {
  const store = createSnapshotStore<EnterpriseSubmissionState>({ status: 'ready', rows })
  const t = (key: keyof typeof en, params?: Record<string, string>): string => {
    let value = en[key]
    for (const [name, replacement] of Object.entries(params ?? {})) value = value.replace(`{${name}}`, replacement)
    return value
  }
  return {
    subject: { kind: 'bundle', pkg } as PluginsSubject,
    submit,
    t,
    useSubmissions: bindSnapshotSelector(store),
    ensureSubmissions: vi.fn(),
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
    useSubmissions: bindSnapshotSelector(createSnapshotStore<EnterpriseSubmissionState>({ status: 'ready', rows: [] })),
    ensureSubmissions: vi.fn(),
  } as ComponentProps<typeof EnterpriseSubmitAction>
  const { container } = render(<EnterpriseSubmitAction {...rowProps} />)
  expect(container.firstChild).toBeNull()
})

it('marks a version already under review and hides the submit button', () => {
  const submission = {
    id: 'sub-1', name: '@acme/demo', version: '1.2.0', title: 'Demo',
    status: 'REVIEW', submittedAt: null, updatedAt: null,
  }
  render(<EnterpriseSubmitAction {...props(bundle, vi.fn(async () => {}), [submission])} />)
  expect(screen.getByText(en.submitBadgeReview)).toBeTruthy()
  expect(screen.getByText(en.submitVersionLockedReview)).toBeTruthy()
  expect(screen.queryByRole('button', { name: en.submitToMarket })).toBeNull()
})

it('marks a version already published and hides the submit button', () => {
  const submission = {
    id: 'sub-1', name: '@acme/demo', version: '1.2.0', title: 'Demo',
    status: 'APPROVED', submittedAt: null, updatedAt: null,
  }
  render(<EnterpriseSubmitAction {...props(bundle, vi.fn(async () => {}), [submission])} />)
  expect(screen.getByText(en.submitBadgeApproved)).toBeTruthy()
  expect(screen.getByText(en.submitVersionLockedApproved)).toBeTruthy()
  expect(screen.queryByRole('button', { name: en.submitToMarket })).toBeNull()
})

it('offers a resubmit for a rejected version and notes an older submitted version', () => {
  const rejected = {
    id: 'sub-1', name: '@acme/demo', version: '1.2.0', title: 'Demo',
    status: 'REJECTED', submittedAt: null, updatedAt: null,
  }
  const { rerender } = render(<EnterpriseSubmitAction {...props(bundle, vi.fn(async () => {}), [rejected])} />)
  expect(screen.getByRole('button', { name: en.submitAgain })).toBeTruthy()
  const older = { ...rejected, version: '1.0.0', status: 'REVIEW' }
  rerender(<EnterpriseSubmitAction {...props(bundle, vi.fn(async () => {}), [older])} />)
  expect(screen.getByText('Previously submitted v1.0.0 · Submitted · In review')).toBeTruthy()
  expect(screen.getByRole('button', { name: en.submitToMarket })).toBeTruthy()
})
