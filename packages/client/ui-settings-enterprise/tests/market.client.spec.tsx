// @vitest-environment jsdom
/** The enterprise market tab renders approved plugin cards and routes install, update, manage, and import actions. */
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { bindSnapshotSelector } from '@deepseek-ai/dsh-client-test-runtime'
import { EnterpriseMarketTab } from '../src/client/EnterpriseMarketTab.tsx'
import type { EnterpriseMarketState } from '../src/client/market-store.ts'
import type { EnterprisePolicyState } from '../src/client/policy-controller.ts'
import { en } from '../src/client/locales.ts'
import type { EnterprisePlugin, EnterprisePolicySnapshot } from '../src/types.ts'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const required: EnterprisePlugin = {
  name: 'dsh-plugin-a', title: 'Alpha', description: 'Alpha plugin', version: '1.2.0',
  spec: 'dsh-plugin-a@1.2.0', distribution: 'REQUIRED', installs: 6, downloads: 45, calls: 120,
}
const optional: EnterprisePlugin = {
  name: 'dsh-plugin-b', title: 'Beta', description: '', version: '2.0.0',
  spec: 'dsh-plugin-b@2.0.0', distribution: 'OPTIONAL', installs: 2, downloads: 0, calls: 0,
}

const policy: EnterprisePolicySnapshot = {
  fetchedAt: Date.UTC(2026, 11, 6, 8, 30),
  policyVersion: 'policy-a',
  identity: {
    subject: 'user-1', name: undefined, email: undefined,
    department: '', team: '', roles: [], instance: '',
  },
  organization: 'Nebula',
  models: [],
  defaultModel: '',
  reasoningEffort: '',
  clientPolicy: {
    minVersion: '', updateChannel: '', telemetryEnabled: false,
    allowedPlatforms: [], allowExternalEndpoints: false, diagnosticsUpload: false,
  },
  update: null,
  quota: {
    monthlyTokens: 0, monthlyCost: 0, usedTokens: 0, usedCost: 0,
    overLimit: false, overLimitAction: 'WARN', degradeModel: '',
  },
  allowCustomModels: false,
  pluginIndexUrl: null,
  plugins: [required, optional],
  lastSeenAt: null,
  updateHistory: [],
  toolPolicy: { allowed: [], denied: [] },
  deviceRevoked: false,
}

const readyPolicy: EnterprisePolicyState = {
  status: 'ready', policy, compliance: undefined, pluginStates: [], localUsage: undefined,
  failed: false, refreshing: false, authorizationDenied: false,
}

/** Rendered tab props over one policy and bundle state, with every owner action stubbed. */
function fixture(policyState: EnterprisePolicyState, bundles: EnterpriseMarketState = { status: 'ready', bundles: {} }) {
  const policyStore = createSnapshotStore<EnterprisePolicyState>(policyState)
  const bundleStore = createSnapshotStore<EnterpriseMarketState>(bundles)
  const t = (key: keyof typeof en, params?: Record<string, string>): string => {
    let value = en[key]
    for (const [name, replacement] of Object.entries(params ?? {})) value = value.replace(`{${name}}`, replacement)
    return value
  }
  const actions = {
    install: vi.fn(),
    openInstall: vi.fn(),
    updatePackage: vi.fn(),
    update: vi.fn(),
    openPackage: vi.fn(),
    openPage: vi.fn(),
    closePage: vi.fn(),
  }
  const props = {
    usePolicy: bindSnapshotSelector(policyStore),
    useBundles: bindSnapshotSelector(bundleStore),
    ensure: vi.fn(async () => {}),
    refresh: vi.fn(async () => {}),
    page: undefined,
    t,
    ...actions,
  } as ComponentProps<typeof EnterpriseMarketTab>
  return { props, actions }
}

it('renders each approved plugin with its distribution and installs a missing one', () => {
  const { props, actions } = fixture(readyPolicy, {
    status: 'ready',
    bundles: { 'dsh-plugin-a': { name: 'dsh-plugin-a', installed: true, enabled: true, version: '1.2.0' } },
  })
  render(<EnterpriseMarketTab {...props} />)
  expect(screen.getByRole('heading', { name: en.marketTab })).toBeTruthy()
  expect(screen.getByText('Alpha')).toBeTruthy()
  expect(screen.getByText('Beta')).toBeTruthy()
  expect(screen.getByText(en.pluginRequired)).toBeTruthy()
  expect(screen.getByText(en.pluginOptional)).toBeTruthy()
  expect(screen.getByText(en.pluginLocked)).toBeTruthy()
  expect(screen.getByText(en.marketAvailable)).toBeTruthy()
  expect(screen.getByText('6 installs')).toBeTruthy()
  expect(screen.getByText('45 downloads')).toBeTruthy()
  expect(screen.getByText('120 calls')).toBeTruthy()
  expect(screen.getByText('2 installs')).toBeTruthy()
  expect(screen.getByText('0 downloads')).toBeTruthy()
  expect(screen.getByText('0 calls')).toBeTruthy()
  expect(props.ensure).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByRole('button', { name: en.marketInstall }))
  expect(actions.install).toHaveBeenCalledWith({ spec: 'dsh-plugin-b@2.0.0', title: 'Beta', version: '2.0.0' })
  fireEvent.click(screen.getByRole('button', { name: en.marketManage }))
  expect(actions.openPackage).toHaveBeenCalledWith('dsh-plugin-a')
})

it('offers an update for an outdated installed bundle the Host can update', () => {
  const { props, actions } = fixture(readyPolicy, {
    status: 'ready',
    bundles: { 'dsh-plugin-a': { name: 'dsh-plugin-a', installed: true, enabled: true, version: '1.1.0', update: 'registry' } },
  })
  render(<EnterpriseMarketTab {...props} />)
  fireEvent.click(screen.getByRole('button', { name: en.marketUpdate }))
  expect(actions.updatePackage).toHaveBeenCalledWith('dsh-plugin-a')
})

it('opens the page external-import dialog and refreshes both reads', () => {
  const { props, actions } = fixture({ ...readyPolicy, refreshing: false })
  render(<EnterpriseMarketTab {...props} />)
  fireEvent.click(screen.getByRole('button', { name: en.externalImport }))
  expect(actions.openInstall).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByRole('button', { name: en.marketRefresh }))
  expect(props.refresh).toHaveBeenCalledOnce()
})

it('shows the empty state when the deployment publishes no plugins', () => {
  const { props } = fixture({ ...readyPolicy, policy: { ...policy, plugins: [] } })
  render(<EnterpriseMarketTab {...props} />)
  expect(screen.getByText(en.marketEmpty)).toBeTruthy()
})

it('offers a retry when the enterprise policy is unavailable', () => {
  const { props } = fixture({
    status: 'unavailable', policy: undefined, compliance: undefined, pluginStates: [], localUsage: undefined,
    failed: true, refreshing: false, authorizationDenied: false,
  })
  render(<EnterpriseMarketTab {...props} />)
  expect(screen.getByText(en.marketUnavailable)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: en.retry }))
  expect(props.refresh).toHaveBeenCalledOnce()
})

it('shows a loading status before the first policy read settles', () => {
  const { props } = fixture({
    status: 'loading', policy: undefined, compliance: undefined, pluginStates: [], localUsage: undefined,
    failed: false, refreshing: true, authorizationDenied: false,
  })
  render(<EnterpriseMarketTab {...props} />)
  expect(screen.getByRole('status').textContent).toContain(en.marketLoading)
})

function pluginList(count: number): EnterprisePlugin[] {
  return Array.from({ length: count }, (_, index) => {
    const number = index + 1
    const name = `dsh-plugin-${String(number).padStart(2, '0')}`
    return {
      name,
      title: `Plugin ${String(number)}`,
      description: `Plugin number ${String(number)}`,
      version: '1.0.0',
      spec: `${name}@1.0.0`,
      distribution: 'OPTIONAL',
      installs: 0,
      downloads: 0,
      calls: 0,
    } satisfies EnterprisePlugin
  })
}

function policyWith(plugins: EnterprisePlugin[]): EnterprisePolicyState {
  return { ...readyPolicy, policy: { ...policy, plugins } }
}

it('shows twenty cards and loads twenty more per request', () => {
  const { props } = fixture(policyWith(pluginList(45)))
  render(<EnterpriseMarketTab {...props} />)
  const cards = (): NodeListOf<Element> => document.querySelectorAll('[data-enterprise-plugin]')
  expect(cards()).toHaveLength(20)
  expect(screen.queryByText('Plugin 21')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: en.marketMore }))
  expect(cards()).toHaveLength(40)
  expect(screen.getByText('Plugin 40')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: en.marketMore }))
  expect(cards()).toHaveLength(45)
  expect(screen.getByText('Plugin 45')).toBeTruthy()
  expect(screen.queryByRole('button', { name: en.marketMore })).toBeNull()
})

it('filters plugins by title, package, and description and resets paging', () => {
  const { props } = fixture(policyWith(pluginList(25)))
  render(<EnterpriseMarketTab {...props} />)
  const cards = (): NodeListOf<Element> => document.querySelectorAll('[data-enterprise-plugin]')
  const search = screen.getByRole('searchbox', { name: en.marketSearch })
  fireEvent.click(screen.getByRole('button', { name: en.marketMore }))
  expect(cards()).toHaveLength(25)

  fireEvent.change(search, { target: { value: 'Plugin' } })
  expect(cards()).toHaveLength(20)
  expect(screen.getByRole('button', { name: en.marketMore })).toBeTruthy()

  fireEvent.change(search, { target: { value: 'Plugin 25' } })
  expect(cards()).toHaveLength(1)
  expect(screen.getByText('Plugin 25')).toBeTruthy()

  fireEvent.change(search, { target: { value: 'dsh-plugin-13' } })
  expect(screen.getByText('Plugin 13')).toBeTruthy()

  fireEvent.change(search, { target: { value: 'number 24' } })
  expect(screen.getByText('Plugin 24')).toBeTruthy()

  fireEvent.change(search, { target: { value: 'missing-plugin' } })
  expect(screen.getByText(en.marketSearchEmpty)).toBeTruthy()
})
