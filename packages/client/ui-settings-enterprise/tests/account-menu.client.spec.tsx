// @vitest-environment jsdom
/** The sidebar launcher shows the deployment identity and its settings and sign-out actions. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { GlobalStandardProps } from '@deepseek-ai/dsh-client-ui-slots/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { bindSnapshotSelector } from '@deepseek-ai/dsh-client-test-runtime'
import { EnterpriseAccountMenu } from '../src/client/EnterpriseAccountMenu.tsx'
import type { EnterprisePolicyState } from '../src/client/policy-controller.ts'
import { en } from '../src/client/locales.ts'
import type { EnterprisePolicySnapshot } from '../src/types.ts'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

/** The renderer supplies these framework seats in the application; the launcher reads none of them. */
const globals = {} as GlobalStandardProps

const policy: EnterprisePolicySnapshot = {
  fetchedAt: Date.UTC(2026, 11, 6, 8, 30),
  policyVersion: 'policy-a',
  identity: {
    subject: 'user-1', name: 'Alice', email: 'alice@example.com',
    department: '研发中心', team: '平台组', roles: ['USER'], instance: 'dsh:instance-local',
  },
  organization: 'Nebula',
  models: [],
  defaultModel: '',
  reasoningEffort: 'high',
  clientPolicy: {
    minVersion: '0.2.3', updateChannel: 'stable', telemetryEnabled: true,
    allowedPlatforms: ['macOS'], allowExternalEndpoints: false, diagnosticsUpload: true,
  },
  update: null,
  quota: {
    monthlyTokens: 1000, monthlyCost: 10, usedTokens: 250, usedCost: 1.5,
    overLimit: false, overLimitAction: 'WARN', degradeModel: '',
  },
  allowCustomModels: true,
  pluginIndexUrl: null,
  plugins: [],
  lastSeenAt: null,
  updateHistory: [],
}

/** Rendered launcher props over one ready policy state. */
function fixture(options: {
  name?: string | undefined
  email?: string | undefined
  signedIn?: boolean
  wide?: boolean
  shortcut?: boolean
  signOut?: () => Promise<void>
} = {}) {
  const name = 'name' in options ? options.name : 'Alice'
  const email = 'email' in options ? options.email : 'alice@example.com'
  const { signedIn = true, wide = true, shortcut = false } = options
  const store = createSnapshotStore<EnterprisePolicyState>({
    status: signedIn ? 'ready' : 'unavailable',
    policy: signedIn ? { ...policy, identity: { ...policy.identity, name, email } } : undefined,
    compliance: undefined,
    failed: false,
    refreshing: false,
    pluginStates: [],
    localUsage: undefined,
  })
  const openSettings = vi.fn()
  const signOut = vi.fn(options.signOut ?? (async () => {}))
  const props = {
    wide,
    settingsOpen: false,
    ...shortcut ? { settingsShortcut: { keys: ['⌘', ','], aria: 'Meta+,' } } : {},
    openSettings,
    openOnboarding: vi.fn(),
    usePolicy: bindSnapshotSelector(store),
    hooks: { policy: store },
    signOut,
    t: (key: string): string => key in en ? en[key as keyof typeof en] : key,
  }
  return { props, openSettings, signOut }
}

it('shows the signed-in name and initial, and opens Settings from the menu', () => {
  const { props, openSettings } = fixture()
  render(<EnterpriseAccountMenu {...globals} {...props} />)
  const trigger = screen.getByRole('button', { name: en.menu })
  expect(screen.getByText('Alice')).toBeTruthy()
  expect(screen.getByText('A')).toBeTruthy()
  fireEvent.click(trigger)
  expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual([en.settings, en.account, en.signOut])
  fireEvent.click(screen.getByRole('menuitem', { name: en.settings }))
  expect(openSettings).toHaveBeenCalledWith()
  expect(screen.queryByRole('menu')).toBeNull()
})

it('opens the account page, shows the Settings shortcut, and closes on Escape', () => {
  const { props, openSettings } = fixture({ shortcut: true })
  render(<EnterpriseAccountMenu {...globals} {...props} />)
  fireEvent.click(screen.getByRole('button', { name: en.menu }))
  expect(screen.getByRole('menuitem', { name: en.settings }).textContent).toContain(',')
  fireEvent.click(screen.getByRole('menuitem', { name: en.account }))
  expect(openSettings).toHaveBeenCalledWith('account-device')
  fireEvent.click(screen.getByRole('button', { name: en.menu }))
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(screen.queryByRole('menu')).toBeNull()
})

it('signs out and reports a failed attempt until the notice finishes', async () => {
  vi.useFakeTimers()
  const { props, signOut } = fixture({ signOut: async () => { throw new Error('denied') } })
  render(<EnterpriseAccountMenu {...globals} {...props} />)
  fireEvent.click(screen.getByRole('button', { name: en.menu }))
  fireEvent.click(screen.getByRole('menuitem', { name: en.signOut }))
  await act(async () => {})
  expect(signOut).toHaveBeenCalledOnce()
  expect(screen.getByRole('alert').textContent).toBe(en.signOutFailed)
  act(() => { vi.advanceTimersByTime(4000) })
  expect(screen.queryByRole('alert')).toBeNull()
})

it('falls back to the email and then the localized account label', () => {
  const byEmail = fixture({ name: undefined })
  const first = render(<EnterpriseAccountMenu {...globals} {...byEmail.props} />)
  expect(screen.getByText('alice@example.com')).toBeTruthy()
  expect(screen.getByText('a')).toBeTruthy()
  first.unmount()
  const byLabel = fixture({ name: undefined, email: undefined })
  render(<EnterpriseAccountMenu {...globals} {...byLabel.props} />)
  expect(screen.getByText(en.account)).toBeTruthy()
  expect(screen.getByText('A')).toBeTruthy()
})

it('shows a person glyph before the policy arrives and hides the label in the rail', () => {
  const signedOut = fixture({ signedIn: false })
  const first = render(<EnterpriseAccountMenu {...globals} {...signedOut.props} />)
  const trigger = screen.getByRole('button', { name: en.menu })
  expect(trigger.querySelector('svg')).toBeTruthy()
  expect(screen.getByText(en.account)).toBeTruthy()
  first.unmount()
  const rail = fixture({ wide: false })
  render(<EnterpriseAccountMenu {...globals} {...rail.props} />)
  expect(screen.queryByText('Alice')).toBeNull()
})
