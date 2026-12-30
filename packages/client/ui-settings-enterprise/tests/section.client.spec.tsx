// @vitest-environment jsdom
/** Each enterprise settings page renders its policy data and keeps the last snapshot across failures. */
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { bindSnapshotSelector } from '@deepseek-ai/dsh-client-test-runtime'
import { EnterpriseSection, type EnterpriseSettingsView } from '../src/client/EnterpriseSection.tsx'
import type { EnterprisePolicyState } from '../src/client/policy-controller.ts'
import { en } from '../src/client/locales.ts'
import type { EnterprisePolicySnapshot } from '../src/types.ts'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const policy: EnterprisePolicySnapshot = {
  fetchedAt: Date.UTC(2026, 11, 6, 8, 30),
  policyVersion: 'policy-a',
  identity: {
    subject: 'user-1', name: 'Alice', email: 'alice@example.com',
    department: '研发中心', team: '平台组', roles: ['USER', 'AUDITOR'], instance: 'dsh:instance-local',
  },
  organization: 'Nebula',
  models: [{
    id: 'deepseek-v4.1', name: 'DeepSeek-V4.1', provider: 'DeepSeek', contextWindow: 128000,
    capabilities: ['推理', '工具'], protocol: 'anthropic',
  }],
  defaultModel: 'deepseek-v4.1',
  reasoningEffort: 'high',
  clientPolicy: {
    minVersion: '0.2.3', updateChannel: 'stable', telemetryEnabled: true,
    allowedPlatforms: ['macOS', 'Windows'], allowExternalEndpoints: false, diagnosticsUpload: true,
  },
  update: {
    channel: 'stable', version: '0.2.4', rolloutPercent: 50, mandatory: true, paused: false,
    publishedAt: '2026-12-05', deadline: '2026-12-08', notes: 'Fixes',
    releaseNotes: ['Fix memory growth'], eligible: true, allowDowngrade: false, rollbackReason: '',
  },
  quota: {
    monthlyTokens: 1000, monthlyCost: 10, usedTokens: 250, usedCost: 1.5,
    overLimit: false, overLimitAction: 'WARN', degradeModel: '',
  },
  allowCustomModels: true,
  pluginIndexUrl: 'https://auth.example.com/api/enterprise/plugin-market/index.json',
  plugins: [],
  lastSeenAt: Date.UTC(2026, 11, 6, 8),
  updateHistory: [{
    channel: 'stable', version: '0.2.3', publishedAt: '2026-12-04',
    notes: '常规更新', releaseNotes: ['Plugin market fix'], rollbackReason: '',
  }],
  toolPolicy: { allowed: [], denied: [] },
  deviceRevoked: false,
}
const compliance = {
  compliant: true, issues: [] as const, platform: 'macOS', version: '0.2.3', minVersion: '0.2.3',
}

/** Rendered page props over one observable state. */
function fixture(
  state: Omit<EnterprisePolicyState, 'pluginStates' | 'localUsage' | 'authorizationDenied'>
  & Partial<Pick<EnterprisePolicyState, 'pluginStates' | 'localUsage' | 'authorizationDenied'>>,
  view: EnterpriseSettingsView = 'policy',
  signOut: () => Promise<void> = async () => {},
) {
  const store = createSnapshotStore<EnterprisePolicyState>({
    pluginStates: [], localUsage: undefined, authorizationDenied: false, ...state,
  })
  const reload = vi.fn(async () => {})
  const signOutMock = vi.fn(signOut)
  const signIn = vi.fn(async () => {})
  const t = (key: keyof typeof en, params?: Record<string, string>): string => {
    let value = en[key]
    for (const [name, replacement] of Object.entries(params ?? {})) value = value.replace(`{${name}}`, replacement)
    return value
  }
  const props = {
    usePolicy: bindSnapshotSelector(store),
    reload,
    view,
    signOut: signOutMock,
    signIn,
    t,
  } as ComponentProps<typeof EnterpriseSection>
  return { props, store, reload, signOut: signOutMock, signIn }
}

it('renders the account, organization assignment, and device facts', () => {
  const { props } = fixture({
    status: 'ready', policy, compliance, failed: false, refreshing: false,
    device: { id: 'device-1', name: 'studio', platform: 'macOS', arch: 'arm64', revoked: false },
  }, 'account')
  render(<EnterpriseSection {...props} />)
  expect(screen.getByRole('heading', { name: en.accountNav })).toBeTruthy()
  expect(screen.getByText('Nebula')).toBeTruthy()
  expect(screen.getByText('alice@example.com')).toBeTruthy()
  expect(screen.getByText('研发中心 / 平台组')).toBeTruthy()
  expect(screen.getByText('USER · AUDITOR')).toBeTruthy()
  expect(screen.getByText('dsh:instance-local')).toBeTruthy()
  expect(screen.getByText('device-1')).toBeTruthy()
  expect(screen.getByText('studio')).toBeTruthy()
  expect(screen.getByText('macOS · arm64')).toBeTruthy()
  expect(screen.getByText('0.2.3')).toBeTruthy()
  expect(screen.getByText('policy-a')).toBeTruthy()
  expect(screen.queryByText(en.neverSeen)).toBeNull()
})

it('explains absent account assignments and an installation without a heartbeat', () => {
  const { props } = fixture({
    status: 'ready',
    policy: {
      ...policy,
      lastSeenAt: null,
      identity: { subject: 'user-1', name: undefined, email: undefined, department: '', team: '', roles: [], instance: '' },
    },
    compliance,
    failed: false,
    refreshing: false,
    device: { id: '', name: 'studio', platform: 'macOS', arch: 'arm64', revoked: false },
  }, 'account')
  render(<EnterpriseSection {...props} />)
  expect(screen.getByText(en.neverSeen)).toBeTruthy()
  expect(screen.getAllByText('user-1').length).toBeGreaterThan(0)
  expect(screen.getAllByText('—')).toHaveLength(4)
})

it('signs out from the account page', async () => {
  const { props, signOut } = fixture({ status: 'ready', policy, compliance, failed: false, refreshing: false }, 'account')
  render(<EnterpriseSection {...props} />)
  fireEvent.click(screen.getByRole('button', { name: en.signOut }))
  await waitFor(() => { expect(signOut).toHaveBeenCalledTimes(1) })
})

it('reports a failed sign-out attempt', async () => {
  const { props } = fixture(
    { status: 'ready', policy, compliance, failed: false, refreshing: false },
    'account',
    async () => { throw new Error('denied') },
  )
  render(<EnterpriseSection {...props} />)
  fireEvent.click(screen.getByRole('button', { name: en.signOut }))
  await waitFor(() => { expect(screen.getByRole('alert').textContent).toBe(en.signOutFailed) })
})

it('renders built-in models, client policy, plugins, and the private market', () => {
  const plugins = [
    { name: '@acme/guard', title: '数据导出守卫', description: '阻断敏感外发', author: 'Alice', version: '0.9.1', spec: '@acme/guard@0.9.1', distribution: 'REQUIRED' as const, installs: 1, downloads: 3, calls: 0 },
    { name: '@acme/kb', title: '企业知识库', description: '', author: '', version: '0.8.6', spec: '@acme/kb@0.8.6', distribution: 'RECOMMENDED' as const, installs: 1, downloads: 0, calls: 0 },
    { name: '@acme/fs', title: '飞书连接器', description: '', author: '', version: '1.1.0', spec: '@acme/fs@1.1.0', distribution: 'OPTIONAL' as const, installs: 0, downloads: 0, calls: 0 },
  ]
  const { props } = fixture({
    status: 'ready', policy: { ...policy, plugins }, compliance, failed: false, refreshing: false,
    pluginStates: [
      { name: '@acme/guard', installed: true, enabled: true, version: '0.9.1' },
      { name: '@acme/kb', installed: true, enabled: false, version: '0.8.6' },
      { name: '@acme/fs', installed: false, enabled: false, version: '' },
    ],
  }, 'policy')
  render(<EnterpriseSection {...props} />)
  expect(screen.getByRole('heading', { name: en.policyNav })).toBeTruthy()
  expect(screen.getByText('DeepSeek-V4.1')).toBeTruthy()
  expect(screen.getByText(en.builtIn)).toBeTruthy()
  expect(screen.getAllByText(en.adminLocked)).toHaveLength(2)
  expect(screen.getByText(en.customModelsAllowed)).toBeTruthy()
  expect(screen.getByText(en.externalEndpointsManaged)).toBeTruthy()
  expect(screen.getByText(en.telemetryOn)).toBeTruthy()
  expect(screen.getByText(en.diagnosticsUploadOn)).toBeTruthy()
  expect(screen.getByText(en.plugins)).toBeTruthy()
  expect(screen.getByText(en.pluginRequired)).toBeTruthy()
  expect(screen.getByText(en.pluginLocked)).toBeTruthy()
  expect(screen.getByText(en.pluginRecommended)).toBeTruthy()
  expect(screen.getByText(en.pluginOptional)).toBeTruthy()
  expect(screen.getByText(en.pluginEnabled)).toBeTruthy()
  expect(screen.getByText(en.pluginDisabled)).toBeTruthy()
  expect(screen.getByText(en.pluginNotInstalled)).toBeTruthy()
  expect(screen.getByText('By Alice', { exact: false })).toBeTruthy()
  expect(screen.getByText(policy.pluginIndexUrl as string)).toBeTruthy()
})

it('explains every unmet client-policy requirement and hides an absent market', () => {
  const outdated = {
    compliant: false, issues: ['version', 'platform'] as const,
    platform: 'iOS', version: '0.2.1', minVersion: '0.2.3',
  }
  const { props } = fixture({
    status: 'ready',
    policy: { ...policy, pluginIndexUrl: null, clientPolicy: { ...policy.clientPolicy, diagnosticsUpload: false } },
    compliance: outdated,
    failed: false,
    refreshing: false,
  }, 'policy')
  render(<EnterpriseSection {...props} />)
  expect(screen.getByText(en.notCompliant)).toBeTruthy()
  expect(screen.getByText(en.diagnosticsUploadOff)).toBeTruthy()
  expect(screen.getByRole('alert').textContent).toContain('0.2.1')
  expect(screen.getByRole('alert').textContent).toContain('iOS')
  expect(screen.queryByText(en.marketHint)).toBeNull()
})

it('copies the private index address', async () => {
  const writeText = vi.fn(async () => {})
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  const { props } = fixture({ status: 'ready', policy, compliance, failed: false, refreshing: false }, 'policy')
  render(<EnterpriseSection {...props} />)
  fireEvent.click(screen.getByRole('button', { name: en.copyIndex }))
  await waitFor(() => { expect(screen.getByText(en.copied)).toBeTruthy() })
  expect(writeText).toHaveBeenCalledWith(policy.pluginIndexUrl)
})

it('reports a failed index copy', async () => {
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: vi.fn(async () => { throw new Error('denied') }) }, configurable: true,
  })
  const { props } = fixture({ status: 'ready', policy, compliance, failed: false, refreshing: false }, 'policy')
  render(<EnterpriseSection {...props} />)
  fireEvent.click(screen.getByRole('button', { name: en.copyIndex }))
  await waitFor(() => { expect(screen.getByText(en.copyFailed)).toBeTruthy() })
})

it('renders usage KPIs, allowance progress, daily bars, and per-model rows', () => {
  const { props } = fixture({
    status: 'ready', policy, compliance, failed: false, refreshing: false,
    localUsage: {
      todayTokens: 800, monthTokens: 250,
      models: [{ model: 'deepseek-v4.1', tokens: 250, requests: 3 }],
      days: [
        { date: '2026-11-30', tokens: 0 },
        { date: '2026-12-01', tokens: 40 },
        { date: '2026-12-02', tokens: 0 },
        { date: '2026-12-03', tokens: 0 },
        { date: '2026-12-04', tokens: 0 },
        { date: '2026-12-05', tokens: 10 },
        { date: '2026-12-06', tokens: 800 },
      ],
      lastReportedAt: Date.UTC(2026, 11, 6, 9),
    },
  }, 'usage')
  render(<EnterpriseSection {...props} />)
  expect(screen.getByRole('heading', { name: en.usageNav })).toBeTruthy()
  expect(screen.getByText(en.usageToday)).toBeTruthy()
  expect(screen.getByText('800')).toBeTruthy()
  expect(screen.getByText(en.usageReported)).toBeTruthy()
  expect(screen.getByText(en.localUsage)).toBeTruthy()
  expect(screen.getByRole('progressbar', { name: en.tokens }).getAttribute('aria-valuenow')).toBe('25')
  expect(screen.getByText('deepseek-v4.1')).toBeTruthy()
  expect(screen.getByText(/250 · 3×/)).toBeTruthy()
  expect(screen.getByRole('img', { name: en.localUsage })).toBeTruthy()
})

it('renders authoritative account usage alongside this device', () => {
  const accountPolicy: EnterprisePolicySnapshot = {
    ...policy,
    accountUsage: {
      todayTokens: 120, monthTokens: 450, monthRequests: 3,
      models: [{ model: 'deepseek-v4.1', tokens: 450, requests: 3 }],
      days: [{ date: '2026-12-18', tokens: 120, requests: 1 }],
    },
  }
  const { props } = fixture({
    status: 'ready', policy: accountPolicy, compliance, failed: false, refreshing: false,
    device: { id: 'device-1', name: 'studio', platform: 'macOS', arch: 'arm64', revoked: false },
    localUsage: { todayTokens: 10, monthTokens: 20, models: [], days: [], lastReportedAt: null },
  }, 'usage')
  render(<EnterpriseSection {...props} />)
  expect(screen.getByText(en.accountUsage)).toBeTruthy()
  expect(screen.getByText(en.accountUsageHint)).toBeTruthy()
  expect(screen.getByText(en.accountUsageMonth)).toBeTruthy()
  expect(screen.getAllByText(/450/).length).toBeGreaterThan(0)
})

it('shows an unlimited allowance and no usage panel before this installation reports', () => {
  const { props } = fixture({
    status: 'ready',
    policy: { ...policy, quota: { ...policy.quota, monthlyTokens: 0, monthlyCost: 0 } },
    compliance,
    failed: false,
    refreshing: false,
  }, 'usage')
  render(<EnterpriseSection {...props} />)
  expect(screen.getByText(en.unlimited)).toBeTruthy()
  expect(screen.getByText(en.usageNotReported)).toBeTruthy()
  expect(screen.queryByText(en.localUsage)).toBeNull()
})

it('shows the configured over-limit action and fallback model', () => {
  const limited = {
    ...policy,
    quota: { ...policy.quota, overLimit: true, overLimitAction: 'DEGRADE', degradeModel: 'qwen2.5-72b' },
  }
  const { props } = fixture({
    status: 'ready', policy: limited, compliance, failed: false, refreshing: false,
    localUsage: { todayTokens: 0, monthTokens: 0, models: [], days: [], lastReportedAt: null },
  }, 'usage')
  render(<EnterpriseSection {...props} />)
  expect(screen.getByRole('alert').textContent).toContain('qwen2.5-72b')
  expect(screen.getByText(en.usageNoModels)).toBeTruthy()
  expect(screen.getAllByText(en.usageNeverReported).length).toBeGreaterThan(0)
})

it('renders the rollback reason separately from the target version release notes', () => {
  const rollback: EnterprisePolicySnapshot = {
    ...policy,
    update: {
      ...policy.update!,
      version: '0.2.3',
      allowDowngrade: true,
      rollbackReason: '0.2.4 导致任务列表无法滚动',
    },
    updateHistory: [{
      channel: 'stable', version: '0.2.3', publishedAt: '2026-12-06',
      notes: '常规更新', releaseNotes: ['Plugin market fix'], rollbackReason: '0.2.4 导致任务列表无法滚动',
    }],
  }
  const { props } = fixture({
    status: 'ready', policy: rollback, compliance: { ...compliance, version: '0.2.3' }, failed: false, refreshing: false,
  }, 'update')
  render(<EnterpriseSection {...props} />)
  expect(screen.getAllByText(en.rollbackNotes)).toHaveLength(2)
  expect(screen.getAllByText('0.2.4 导致任务列表无法滚动')).toHaveLength(2)
  expect(screen.getByText('常规更新')).toBeTruthy()
})

it('renders the current version, published update, history, and the Desktop updater action', () => {
  const open = vi.fn(async () => {})
  Object.defineProperty(globalThis, 'dshDesktop', {
    value: { protocolVersion: 1, updates: { open } }, configurable: true,
  })
  try {
    const { props } = fixture({ status: 'ready', policy, compliance, failed: false, refreshing: false }, 'update')
    render(<EnterpriseSection {...props} />)
    expect(screen.getByRole('heading', { name: en.updateNav })).toBeTruthy()
    expect(screen.getByText('0.2.4')).toBeTruthy()
    expect(screen.getByText('Fix memory growth')).toBeTruthy()
    expect(screen.getByText('2026-12-08')).toBeTruthy()
    expect(screen.getAllByText('0.2.3').length).toBeGreaterThan(0)
    expect(screen.getByText('常规更新')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: en.updateNow }))
    expect(open).toHaveBeenCalledTimes(1)
  } finally {
    delete (globalThis as { dshDesktop?: unknown }).dshDesktop
  }
})

it('marks a published release the client already runs as up to date', () => {
  const open = vi.fn(async () => {})
  Object.defineProperty(globalThis, 'dshDesktop', {
    value: { protocolVersion: 1, updates: { open } }, configurable: true,
  })
  try {
    const { props } = fixture({
      status: 'ready',
      policy,
      compliance: { ...compliance, version: '0.2.4' },
      failed: false,
      refreshing: false,
    }, 'update')
    render(<EnterpriseSection {...props} />)
    expect(screen.getByText(en.upToDate)).toBeTruthy()
    expect(screen.queryByText(en.mandatory)).toBeNull()
    expect(screen.queryByRole('button', { name: en.updateNow })).toBeNull()
  } finally {
    delete (globalThis as { dshDesktop?: unknown }).dshDesktop
  }
})

it('treats an installed version newer than the published release as up to date', () => {
  const open = vi.fn(async () => {})
  Object.defineProperty(globalThis, 'dshDesktop', {
    value: { protocolVersion: 1, updates: { open } }, configurable: true,
  })
  try {
    const { props } = fixture({
      status: 'ready',
      policy: {
        ...policy,
        update: { ...policy.update!, version: '0.3.0-rc.4.20261217.4' },
      },
      compliance: { ...compliance, version: '0.3.0-rc.4.20261218.3' },
      failed: false,
      refreshing: false,
    }, 'update')
    render(<EnterpriseSection {...props} />)
    expect(screen.getByText(en.upToDate)).toBeTruthy()
    expect(screen.queryByRole('button', { name: en.updateNow })).toBeNull()
  } finally {
    delete (globalThis as { dshDesktop?: unknown }).dshDesktop
  }
})

it('explains an absent update and an empty release history', () => {
  const { props } = fixture({
    status: 'ready',
    policy: { ...policy, update: null, updateHistory: [] },
    compliance: undefined,
    failed: false,
    refreshing: false,
  }, 'update')
  render(<EnterpriseSection {...props} />)
  expect(screen.getByText(en.noUpdate)).toBeTruthy()
  expect(screen.getByText(en.noUpdateHistory)).toBeTruthy()
})

it('copies the support id and exports sanitized diagnostics', async () => {
  const writeText = vi.fn(async () => {})
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  const createObjectURL = vi.fn(() => 'blob:diagnostics')
  const revokeObjectURL = vi.fn()
  Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true })
  Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true })
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  const { props } = fixture({
    status: 'ready', policy, compliance, failed: false, refreshing: false,
    device: { id: 'device-1', name: 'studio', platform: 'macOS', arch: 'arm64', revoked: false },
    pluginStates: [{ name: '@acme/guard', installed: true, enabled: true, version: '0.9.1' }],
    localUsage: { todayTokens: 1, monthTokens: 2, models: [], days: [], lastReportedAt: null },
  }, 'diagnostics')
  render(<EnterpriseSection {...props} />)
  expect(screen.getByRole('heading', { level: 2, name: en.diagnosticsNav })).toBeTruthy()
  expect(screen.getByText(en.diagnosticsUploadOn)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: en.copySupportId }))
  await waitFor(() => { expect(screen.getByText(en.copied)).toBeTruthy() })
  expect(writeText).toHaveBeenCalledWith('SUP-20261206-DEVI')
  fireEvent.click(screen.getByRole('button', { name: en.exportDiagnostics }))
  expect(createObjectURL).toHaveBeenCalledTimes(1)
  expect(revokeObjectURL).toHaveBeenCalledWith('blob:diagnostics')
  expect(click).toHaveBeenCalledTimes(1)
})

it('reports a failed support-id copy', async () => {
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: vi.fn(async () => { throw new Error('denied') }) }, configurable: true,
  })
  const { props } = fixture({ status: 'ready', policy, compliance, failed: false, refreshing: false }, 'diagnostics')
  render(<EnterpriseSection {...props} />)
  fireEvent.click(screen.getByRole('button', { name: en.copySupportId }))
  await waitFor(() => { expect(screen.getByText(en.copyFailed)).toBeTruthy() })
})

it('keeps the last policy visible with a warning after a failed refresh', () => {
  const { props } = fixture({ status: 'ready', policy, compliance, failed: true, refreshing: false }, 'usage')
  render(<EnterpriseSection {...props} />)
  expect(screen.getByText(en.refreshFailed)).toBeTruthy()
  expect(screen.getByText(en.usageToday)).toBeTruthy()
})

it('offers a retry when no policy could be read', () => {
  const { props, reload } = fixture({
    status: 'unavailable', policy: undefined, compliance: undefined, failed: true, refreshing: false,
  }, 'usage')
  render(<EnterpriseSection {...props} />)
  expect(screen.getByRole('heading', { name: en.usageNav })).toBeTruthy()
  expect(screen.getByText(en.unavailableTitle)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: en.retry }))
  expect(reload).toHaveBeenCalledTimes(2)
})

it('offers enterprise sign-in when the policy is unavailable after sign-out', () => {
  const { props, signIn } = fixture({
    status: 'unavailable', policy: undefined, compliance: undefined, failed: true, refreshing: false,
  }, 'account')
  render(<EnterpriseSection {...props} />)
  fireEvent.click(screen.getByRole('button', { name: en.signIn }))
  expect(signIn).toHaveBeenCalledTimes(1)
})

it('reloads the policy from the page footer', () => {
  const { props, reload } = fixture({ status: 'ready', policy, compliance, failed: false, refreshing: false }, 'account')
  render(<EnterpriseSection {...props} />)
  fireEvent.click(screen.getByRole('button', { name: en.refresh }))
  expect(reload).toHaveBeenCalledWith(true)
})
