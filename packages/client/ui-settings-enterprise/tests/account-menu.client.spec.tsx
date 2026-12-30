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
import type { EnterprisePolicySnapshot, EnterpriseUpdate } from '../src/types.ts'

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
  toolPolicy: { allowed: [], denied: [] },
  deviceRevoked: false,
}

const update: EnterpriseUpdate = {
  channel: 'stable',
  version: '0.3.1',
  rolloutPercent: 100,
  mandatory: false,
  paused: false,
  publishedAt: '2026-12-17',
  deadline: null,
  notes: '',
  releaseNotes: [],
  eligible: true,
  allowDowngrade: false,
  rollbackReason: '',
}

/** Rendered launcher props over one ready policy state. */
function fixture(options: {
  name?: string | undefined
  email?: string | undefined
  signedIn?: boolean
  status?: EnterprisePolicyState['status']
  wide?: boolean
  shortcut?: boolean
  signOut?: () => Promise<void>
  update?: EnterpriseUpdate | null
  installedVersion?: string
  shellUpdateActive?: boolean
  openUpdate?: () => void
} = {}) {
  const name = 'name' in options ? options.name : 'Alice'
  const email = 'email' in options ? options.email : 'alice@example.com'
  const { signedIn = true, status = signedIn ? 'ready' : 'unavailable', wide = true, shortcut = false } = options
  const store = createSnapshotStore<EnterprisePolicyState>({
    status,
    policy: signedIn ? { ...policy, identity: { ...policy.identity, name, email }, update: options.update ?? null } : undefined,
    compliance: options.installedVersion === undefined ? undefined : {
      compliant: true, issues: [], platform: 'macOS', version: options.installedVersion, minVersion: '0.2.3',
    },
    failed: false,
    refreshing: false,
    pluginStates: [],
    localUsage: undefined,
    authorizationDenied: false,
  })
  const updateStore = createSnapshotStore(options.shellUpdateActive ?? false)
  const openSettings = vi.fn()
  const signIn = vi.fn(async () => {})
  const signOut = vi.fn(options.signOut ?? (async () => {}))
  const props = {
    wide,
    settingsOpen: false,
    ...shortcut ? { settingsShortcut: { keys: ['⌘', ','], aria: 'Meta+,' } } : {},
    openSettings,
    openOnboarding: vi.fn(),
    usePolicy: bindSnapshotSelector(store),
    useShellUpdateActive: bindSnapshotSelector(updateStore),
    hooks: { policy: store, shellUpdateActive: updateStore },
    signIn,
    signOut,
    ...options.openUpdate === undefined ? {} : { openUpdate: options.openUpdate },
    t: (key: string, params?: Record<string, unknown>): string => {
      const text = key in en ? en[key as keyof typeof en] : key
      return params === undefined ? text : text.replace(/\{(\w+)\}/g, (_, name: string) => {
        const value = params[name]
        return typeof value === 'string' ? value : ''
      })
    },
  }
  return { props, openSettings, signIn, signOut }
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

it('replaces the account menu with one sign-in row while signed out and hides the rail label', () => {
  const signedOut = fixture({ signedIn: false })
  const first = render(<EnterpriseAccountMenu {...globals} {...signedOut.props} />)
  expect(screen.queryByRole('button', { name: en.menu })).toBeNull()
  const trigger = screen.getByRole('button', { name: en.signIn })
  expect(trigger.querySelector('svg')).toBeTruthy()
  expect(screen.getByText(en.signIn)).toBeTruthy()
  first.unmount()
  const rail = fixture({ wide: false })
  render(<EnterpriseAccountMenu {...globals} {...rail.props} />)
  expect(screen.queryByText('Alice')).toBeNull()
})

it('offers sign-in only after the first policy read settles as unavailable', () => {
  const { props } = fixture({ signedIn: false, status: 'loading' })
  const view = render(<EnterpriseAccountMenu {...globals} {...props} />)
  expect(screen.queryByRole('button', { name: en.signIn })).toBeNull()
  view.rerender(<EnterpriseAccountMenu {...globals} {...fixture({ signedIn: false }).props} />)
  expect(screen.getByRole('button', { name: en.signIn })).toBeTruthy()
})

it('starts sign-in directly from the sidebar and reports a failed attempt', async () => {
  vi.useFakeTimers()
  const { props, signIn } = fixture({ signedIn: false })
  const view = render(<EnterpriseAccountMenu {...globals} {...props} />)
  fireEvent.click(screen.getByRole('button', { name: en.signIn }))
  expect(signIn).toHaveBeenCalledOnce()
  expect(screen.getByRole('button', { name: en.signIn }).hasAttribute('disabled')).toBe(true)
  await act(async () => {})
  expect(screen.getByRole('button', { name: en.signIn }).hasAttribute('disabled')).toBe(false)
  view.unmount()

  const failed = fixture({ signedIn: false })
  failed.signIn.mockRejectedValueOnce(new Error('unavailable'))
  render(<EnterpriseAccountMenu {...globals} {...failed.props} />)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: en.signIn })) })
  expect(screen.getByText(en.signInFailed)).toBeTruthy()
  act(() => { vi.advanceTimersByTime(4000) })
  expect(screen.queryByText(en.signInFailed)).toBeNull()
})

it('shows a direct update button beside the account when an update is available', () => {
  const openUpdate = vi.fn()
  const { props } = fixture({ update, installedVersion: '0.3.0', openUpdate })
  render(<EnterpriseAccountMenu {...globals} {...props} />)
  const button = screen.getByRole('button', { name: en.updateButtonDetail.replace('{version}', update.version) })
  expect(button.textContent).toBe(en.updateButton)
  fireEvent.click(button)
  expect(openUpdate).toHaveBeenCalledOnce()
})

it('offers a rollback release to an installation on a newer version', () => {
  const openUpdate = vi.fn()
  const rollback = { ...update, version: '0.3.0', allowDowngrade: true }
  const { props } = fixture({ update: rollback, installedVersion: '0.3.1', openUpdate })
  render(<EnterpriseAccountMenu {...globals} {...props} />)
  const button = screen.getByRole('button', { name: en.rollbackButtonDetail.replace('{version}', rollback.version) })
  expect(button.textContent).toBe(en.rollbackButton)
  fireEvent.click(button)
  expect(openUpdate).toHaveBeenCalledOnce()
})

it('hides the direct update button when installed, paused, ineligible, in the rail, or superseded by the shell indicator', () => {
  const openUpdate = vi.fn()
  const cases = [
    fixture({ update, installedVersion: update.version, openUpdate }),
    fixture({ update: { ...update, paused: true }, installedVersion: '0.3.0', openUpdate }),
    fixture({ update: { ...update, eligible: false }, installedVersion: '0.3.0', openUpdate }),
    fixture({ update, installedVersion: '0.3.0', openUpdate, wide: false }),
    fixture({ update, installedVersion: '0.3.0', openUpdate, shellUpdateActive: true }),
  ]
  for (const { props } of cases) {
    const view = render(<EnterpriseAccountMenu {...globals} {...props} />)
    expect(screen.queryByRole('button', { name: en.updateButtonDetail.replace('{version}', update.version) })).toBeNull()
    view.unmount()
  }
})
