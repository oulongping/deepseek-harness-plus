// @vitest-environment jsdom
/** The enterprise market tab renders approved plugin cards with their actions and stats, opens details, and routes owner actions. */
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { bindSnapshotSelector } from '@deepseek-ai/dsh-client-test-runtime'
import { EnterpriseMarketTab } from '../src/client/EnterpriseMarketTab.tsx'
import type { EnterpriseMarketState } from '../src/client/market-store.ts'
import type { EnterpriseLocalCapabilitiesState } from '../src/client/local-capabilities-store.ts'
import type { EnterprisePolicyState } from '../src/client/policy-controller.ts'
import { en } from '../src/client/locales.ts'
import type { EnterprisePlugin, EnterprisePolicySnapshot } from '../src/types.ts'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const required: EnterprisePlugin = {
  name: 'dsh-plugin-a', title: 'Alpha', description: 'Alpha plugin', author: 'Alice', version: '1.2.0',
  spec: 'dsh-plugin-a@1.2.0', distribution: 'REQUIRED', installs: 6, downloads: 45, calls: 120,
}
const optional: EnterprisePlugin = {
  name: 'dsh-plugin-b', title: 'Beta', description: '', author: '', version: '2.0.0',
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

/** Rendered tab props over one policy, bundle, and local capability state, with every owner action stubbed. */
function fixture(
  policyState: EnterprisePolicyState,
  bundles: EnterpriseMarketState = { status: 'ready', bundles: {} },
  local: EnterpriseLocalCapabilitiesState = { status: 'ready', packages: {} },
) {
  const policyStore = createSnapshotStore<EnterprisePolicyState>(policyState)
  const bundleStore = createSnapshotStore<EnterpriseMarketState>(bundles)
  const localStore = createSnapshotStore<EnterpriseLocalCapabilitiesState>(local)
  const t = (key: keyof typeof en, params?: Record<string, string>): string => {
    let value = en[key]
    for (const [name, replacement] of Object.entries(params ?? {})) value = value.replace(`{${name}}`, replacement)
    return value
  }
  const actions = {
    install: vi.fn(),
    openInstall: vi.fn(),
    updatePackage: vi.fn(),
    uninstall: vi.fn(),
    update: vi.fn(),
    openPackage: vi.fn(),
    openPage: vi.fn(),
    closePage: vi.fn(),
  }
  const props = {
    usePolicy: bindSnapshotSelector(policyStore),
    useBundles: bindSnapshotSelector(bundleStore),
    useLocal: bindSnapshotSelector(localStore),
    ensure: vi.fn(async () => {}),
    refresh: vi.fn(async () => {}),
    page: undefined,
    t,
    ...actions,
  } as ComponentProps<typeof EnterpriseMarketTab>
  return { props, actions }
}

function card(name: string): HTMLElement {
  const element = document.querySelector(`[data-enterprise-plugin="${name}"]`)
  if (!(element instanceof HTMLElement)) throw new Error(`missing card for ${name}`)
  return element
}

it('renders cards with download and call totals, card actions, and an info-only detail dialog', () => {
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
  expect(screen.queryByText(en.pluginLocked)).toBeNull()
  expect(within(card('dsh-plugin-a')).getByText('By Alice')).toBeTruthy()
  expect(within(card('dsh-plugin-b')).getByText(`By ${en.marketAuthorAdmin}`)).toBeTruthy()
  expect(within(card('dsh-plugin-a')).getByText(en.marketEnabled)).toBeTruthy()
  expect(within(card('dsh-plugin-b')).getByText(en.marketAvailable)).toBeTruthy()
  expect(within(card('dsh-plugin-a')).getByText('45 downloads')).toBeTruthy()
  expect(within(card('dsh-plugin-a')).getByText('120 calls')).toBeTruthy()
  expect(within(card('dsh-plugin-b')).getByText('0 downloads')).toBeTruthy()
  expect(within(card('dsh-plugin-b')).getByText('0 calls')).toBeTruthy()
  expect(within(card('dsh-plugin-a')).queryByText('6 installs')).toBeNull()
  expect(within(card('dsh-plugin-a')).getByRole('button', { name: en.marketManage })).toBeTruthy()
  expect(within(card('dsh-plugin-a')).queryByRole('button', { name: en.marketUninstall })).toBeNull()
  expect(within(card('dsh-plugin-b')).getByRole('button', { name: en.marketInstall })).toBeTruthy()
  expect(props.ensure).toHaveBeenCalledOnce()

  fireEvent.click(within(card('dsh-plugin-b')).getByRole('button', { name: en.marketInstall }))
  expect(actions.install).toHaveBeenCalledWith({ spec: 'dsh-plugin-b@2.0.0', title: 'Beta', version: '2.0.0' })
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.click(within(card('dsh-plugin-a')).getByRole('button', { name: en.marketManage }))
  expect(actions.openPackage).toHaveBeenCalledWith('dsh-plugin-a')
  expect(screen.queryByRole('dialog')).toBeNull()

  fireEvent.click(screen.getByRole('button', { name: 'View details for Alpha' }))
  const alphaDialog = screen.getByRole('dialog', { name: 'Alpha' })
  expect(within(alphaDialog).getByText(en.pluginRequired)).toBeTruthy()
  expect(within(alphaDialog).getByText(en.pluginLocked)).toBeTruthy()
  expect(within(alphaDialog).getByText(en.marketInstalled)).toBeTruthy()
  expect(within(alphaDialog).getByText('Alpha plugin')).toBeTruthy()
  expect(within(alphaDialog).getByText('dsh-plugin-a')).toBeTruthy()
  expect(within(alphaDialog).getByText(en.marketFactAuthor)).toBeTruthy()
  expect(within(alphaDialog).getByText('Alice')).toBeTruthy()
  expect(within(alphaDialog).getAllByText('1.2.0')).toHaveLength(2)
  expect(within(alphaDialog).getByText(en.marketEnabled)).toBeTruthy()
  expect(within(alphaDialog).getByText('6 installs')).toBeTruthy()
  expect(within(alphaDialog).getByText('45 downloads')).toBeTruthy()
  expect(within(alphaDialog).getByText('120 calls')).toBeTruthy()
  expect(within(alphaDialog).queryByRole('button', { name: en.marketInstall })).toBeNull()
  expect(within(alphaDialog).queryByRole('button', { name: en.marketManage })).toBeNull()
  expect(within(alphaDialog).queryByRole('button', { name: en.marketUninstall })).toBeNull()
  fireEvent.click(within(alphaDialog).getByRole('button', { name: en.marketDetailClose }))
  expect(screen.queryByRole('dialog')).toBeNull()

  fireEvent.click(screen.getByRole('button', { name: 'View details for Beta' }))
  const betaDialog = screen.getByRole('dialog', { name: 'Beta' })
  expect(within(betaDialog).getByText(en.pluginOptional)).toBeTruthy()
  expect(within(betaDialog).getByText(en.marketAvailable)).toBeTruthy()
  expect(within(betaDialog).queryByText(en.pluginLocked)).toBeNull()
  expect(within(betaDialog).getByText('dsh-plugin-b')).toBeTruthy()
  expect(within(betaDialog).getByText('2.0.0')).toBeTruthy()
  expect(within(betaDialog).getByText('2 installs')).toBeTruthy()
  expect(within(betaDialog).getByText('0 downloads')).toBeTruthy()
  expect(within(betaDialog).getByText('0 calls')).toBeTruthy()
  fireEvent.click(within(betaDialog).getByRole('button', { name: en.marketDetailClose }))
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('offers update and uninstall actions directly on an installed card', () => {
  const { props, actions } = fixture(readyPolicy, {
    status: 'ready',
    bundles: { 'dsh-plugin-b': { name: 'dsh-plugin-b', installed: true, enabled: true, version: '1.9.0', update: 'registry' } },
  })
  render(<EnterpriseMarketTab {...props} />)
  const beta = card('dsh-plugin-b')
  expect(within(beta).getByText(en.marketEnabled)).toBeTruthy()
  fireEvent.click(within(beta).getByRole('button', { name: en.marketUpdate }))
  expect(actions.updatePackage).toHaveBeenCalledWith('dsh-plugin-b')
  fireEvent.click(within(beta).getByRole('button', { name: en.marketUninstall }))
  expect(actions.uninstall).toHaveBeenCalledWith('dsh-plugin-b')
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('manages a disabled or outdated bundle without an update source from the card', () => {
  const { props, actions } = fixture(readyPolicy, {
    status: 'ready',
    bundles: { 'dsh-plugin-b': { name: 'dsh-plugin-b', installed: true, enabled: false, version: '1.0.0' } },
  })
  render(<EnterpriseMarketTab {...props} />)
  const beta = card('dsh-plugin-b')
  expect(within(beta).getByText(en.pluginDisabled)).toBeTruthy()
  expect(within(beta).queryByRole('button', { name: en.marketUpdate })).toBeNull()
  fireEvent.click(within(beta).getByRole('button', { name: en.marketManage }))
  expect(actions.openPackage).toHaveBeenCalledWith('dsh-plugin-b')
  fireEvent.click(within(beta).getByRole('button', { name: en.marketUninstall }))
  expect(actions.uninstall).toHaveBeenCalledWith('dsh-plugin-b')

  fireEvent.click(screen.getByRole('button', { name: 'View details for Beta' }))
  const dialog = screen.getByRole('dialog', { name: 'Beta' })
  expect(within(dialog).getByText(en.pluginDisabled)).toBeTruthy()
  expect(within(dialog).getByText('1.0.0')).toBeTruthy()
  fireEvent.click(within(dialog).getByRole('button', { name: en.marketDetailClose }))
  expect(screen.queryByRole('dialog')).toBeNull()

  cleanup()
  const second = fixture(readyPolicy, {
    status: 'ready',
    bundles: { 'dsh-plugin-b': { name: 'dsh-plugin-b', installed: true, enabled: true } },
  })
  render(<EnterpriseMarketTab {...second.props} />)
  expect(within(card('dsh-plugin-b')).getByText(en.marketEnabled)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'View details for Beta' }))
  const secondDialog = screen.getByRole('dialog', { name: 'Beta' })
  expect(within(secondDialog).queryByText(en.currentVersion)).toBeNull()
  fireEvent.click(within(secondDialog).getByRole('button', { name: en.marketDetailClose }))
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('shows package kind tags and details for a plugin without a version', () => {
  const plugins: EnterprisePlugin[] = [
    {
      name: '@experts/tutor', title: 'Tutor', description: 'Expert plugin', author: '', version: '1.0.0',
      spec: '@experts/tutor@1.0.0', distribution: 'RECOMMENDED', installs: 1, downloads: 2, calls: 3,
    },
    {
      name: '@mcp/memory', title: 'Memory', description: '', author: '', version: '',
      spec: '@mcp/memory', distribution: 'OPTIONAL', installs: 0, downloads: 0, calls: 0,
    },
    {
      name: '@skills/report', title: 'Report', description: '', author: '', version: '1.0.0',
      spec: '@skills/report@1.0.0', distribution: 'OPTIONAL', installs: 0, downloads: 0, calls: 0,
    },
  ]
  const { props } = fixture(policyWith(plugins))
  render(<EnterpriseMarketTab {...props} />)
  expect(screen.getByText(en.marketTypeExpert).getAttribute('data-tone')).toBe('warning')
  expect(screen.getByText(en.marketTypeMcp).getAttribute('data-tone')).toBe('info')
  expect(screen.getByText(en.marketTypeSkill).getAttribute('data-tone')).toBe('success')
  expect(screen.getByText(en.pluginRecommended)).toBeTruthy()
  expect(within(card('@experts/tutor')).getByText('2 downloads')).toBeTruthy()
  expect(within(card('@experts/tutor')).getByText('3 calls')).toBeTruthy()
  expect(within(card('@mcp/memory')).getByText('@mcp/memory')).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: 'View details for Memory' }))
  const dialog = screen.getByRole('dialog', { name: 'Memory' })
  expect(within(dialog).getByText(en.marketTypeMcp).getAttribute('data-tone')).toBe('info')
  expect(within(dialog).getByText('@mcp/memory')).toBeTruthy()
  expect(within(dialog).queryByText(en.marketFactVersion)).toBeNull()
  fireEvent.click(within(dialog).getByRole('button', { name: en.marketDetailClose }))
  expect(screen.queryByRole('dialog')).toBeNull()

  fireEvent.change(screen.getByRole('searchbox', { name: en.marketSearch }), { target: { value: 'Expert' } })
  expect(screen.getByText('Tutor')).toBeTruthy()
  expect(screen.queryByText('Memory')).toBeNull()
})

it('warns about same-name local capabilities and confirms before installing the market package', () => {
  const plugins: EnterprisePlugin[] = [
    {
      name: '@skills/alpha', title: 'Alpha Skill', description: '', author: '', version: '1.0.0',
      spec: '@skills/alpha@1.0.0', distribution: 'OPTIONAL', installs: 0, downloads: 0, calls: 0,
    },
    {
      name: '@experts/mentor', title: 'Mentor', description: '', author: '', version: '1.0.0',
      spec: '@experts/mentor@1.0.0', distribution: 'OPTIONAL', installs: 0, downloads: 0, calls: 0,
    },
    {
      name: '@mcp/memory', title: 'Memory MCP', description: '', author: '', version: '1.0.0',
      spec: '@mcp/memory@1.0.0', distribution: 'OPTIONAL', installs: 0, downloads: 0, calls: 0,
    },
  ]
  const { props, actions } = fixture(policyWith(plugins), { status: 'ready', bundles: {} }, {
    status: 'ready',
    packages: {
      '@skills/alpha': { kind: 'skill', name: 'alpha', title: 'Alpha Local', enabled: true },
      '@experts/mentor': { kind: 'expert', name: 'mentor', title: 'Mentor Local' },
      '@mcp/memory': { kind: 'mcp', name: 'memory', title: 'memory' },
    },
  })
  render(<EnterpriseMarketTab {...props} />)
  const alpha = card('@skills/alpha')
  expect(within(alpha).getByText(en.marketConflictTag)).toBeTruthy()
  fireEvent.click(within(alpha).getByRole('button', { name: en.marketInstall }))
  expect(actions.install).not.toHaveBeenCalled()
  const confirm = screen.getByRole('dialog', { name: en.marketConflictTitle })
  expect(within(confirm).getByText(en.marketConflictSkillOn.replace('{name}', 'Alpha Local'))).toBeTruthy()
  fireEvent.click(within(confirm).getByRole('button', { name: en.submitCancel }))
  expect(screen.queryByRole('dialog')).toBeNull()

  fireEvent.click(screen.getByRole('button', { name: 'View details for Memory MCP' }))
  const detail = screen.getByRole('dialog', { name: 'Memory MCP' })
  expect(within(detail).getByText(en.marketConflictMcp.replace('{name}', 'memory'))).toBeTruthy()
  fireEvent.click(within(detail).getByRole('button', { name: en.marketDetailClose }))

  fireEvent.click(within(alpha).getByRole('button', { name: en.marketInstall }))
  const second = screen.getByRole('dialog', { name: en.marketConflictTitle })
  fireEvent.click(within(second).getByRole('button', { name: en.marketConflictContinue }))
  expect(actions.install).toHaveBeenCalledWith({ spec: '@skills/alpha@1.0.0', title: 'Alpha Skill', version: '1.0.0' })
  expect(screen.queryByRole('dialog')).toBeNull()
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
      author: '',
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
