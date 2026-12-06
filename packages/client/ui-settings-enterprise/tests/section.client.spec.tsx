// @vitest-environment jsdom
/** The enterprise page renders policy data and keeps its last snapshot across failures. */
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { bindSnapshotSelector } from '@deepseek-ai/dsh-client-test-runtime'
import { EnterpriseSection } from '../src/client/EnterpriseSection.tsx'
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
  identity: { subject: 'user-1', name: 'Alice', email: 'alice@example.com' },
  organization: 'Nebula',
  models: [{
    id: 'deepseek-v4.1', name: 'DeepSeek-V4.1', provider: 'DeepSeek', contextWindow: 128000,
    capabilities: ['推理', '工具'],
  }],
  defaultModel: 'deepseek-v4.1',
  reasoningEffort: 'high',
  clientPolicy: {
    minVersion: '0.2.3', updateChannel: 'stable', telemetryEnabled: true,
    allowedPlatforms: ['macOS', 'Windows'], allowExternalEndpoints: false,
  },
  update: {
    channel: 'stable', version: '0.2.4', rolloutPercent: 50, mandatory: true, paused: false,
    publishedAt: '2026-12-05', deadline: '2026-12-08', notes: 'Fixes',
    releaseNotes: ['Fix memory growth'], eligible: true,
  },
  quota: {
    monthlyTokens: 1000, monthlyCost: 10, usedTokens: 250, usedCost: 1.5,
    overLimit: false, overLimitAction: 'WARN', degradeModel: '',
  },
  allowCustomModels: true,
  pluginIndexUrl: 'https://auth.example.com/api/enterprise/plugin-market/index.json',
  plugins: [],
}
const compliance = {
  compliant: true, issues: [] as const, platform: 'macOS', version: '0.2.3', minVersion: '0.2.3',
}

/** Rendered page props over one observable state. */
function fixture(state: Omit<EnterprisePolicyState, 'pluginStates' | 'localUsage'>
  & Partial<Pick<EnterprisePolicyState, 'pluginStates' | 'localUsage'>>) {
  const store = createSnapshotStore<EnterprisePolicyState>({ pluginStates: [], localUsage: undefined, ...state })
  const reload = vi.fn(async () => {})
  const t = (key: keyof typeof en, params?: Record<string, string>): string => {
    let value = en[key]
    for (const [name, replacement] of Object.entries(params ?? {})) value = value.replace(`{${name}}`, replacement)
    return value
  }
  const props = {
    usePolicy: bindSnapshotSelector(store),
    reload,
    t,
  } as ComponentProps<typeof EnterpriseSection>
  return { props, store, reload }
}

it('renders the organization, allowance, models, update, and private market', () => {
  const { props, reload } = fixture({ status: 'ready', policy, compliance, failed: false, refreshing: false })
  render(<EnterpriseSection {...props} />)
  expect(screen.getByRole('heading', { name: en.title })).toBeTruthy()
  expect(screen.getByText('Nebula')).toBeTruthy()
  expect(screen.getByText('deepseek-v4.1')).toBeTruthy()
  expect(screen.getByText('DeepSeek-V4.1')).toBeTruthy()
  expect(screen.getByText('0.2.4')).toBeTruthy()
  expect(screen.getByText(policy.pluginIndexUrl as string)).toBeTruthy()
  expect(screen.getByRole('progressbar', { name: en.tokens }).getAttribute('aria-valuenow')).toBe('25')
  expect(reload).toHaveBeenCalledWith(false)
})

it('keeps the last policy visible with a warning after a failed refresh', () => {
  const { props } = fixture({ status: 'ready', policy, compliance, failed: true, refreshing: false })
  render(<EnterpriseSection {...props} />)
  expect(screen.getByText(en.refreshFailed)).toBeTruthy()
  expect(screen.getByText('Nebula')).toBeTruthy()
})

it('explains every unmet client-policy requirement', () => {
  const outdated = {
    compliant: false, issues: ['version', 'platform'] as const,
    platform: 'iOS', version: '0.2.1', minVersion: '0.2.3',
  }
  const { props } = fixture({ status: 'ready', policy, compliance: outdated, failed: false, refreshing: false })
  render(<EnterpriseSection {...props} />)
  expect(screen.getByText(en.notCompliant)).toBeTruthy()
  expect(screen.getByRole('alert').textContent).toContain('0.2.1')
  expect(screen.getByRole('alert').textContent).toContain('iOS')
})

it('shows the release deadline and opens the Desktop updater for an eligible installation', () => {
  const open = vi.fn(async () => {})
  Object.defineProperty(globalThis, 'dshDesktop', {
    value: { protocolVersion: 1, updates: { open } }, configurable: true,
  })
  try {
    const { props } = fixture({ status: 'ready', policy, compliance, failed: false, refreshing: false })
    render(<EnterpriseSection {...props} />)
    expect(screen.getByText('Fix memory growth')).toBeTruthy()
    expect(screen.getByText('2026-12-08')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: en.updateNow }))
    expect(open).toHaveBeenCalledTimes(1)
  } finally {
    delete (globalThis as { dshDesktop?: unknown }).dshDesktop
  }
})

it('shows the configured over-limit action and fallback model', () => {
  const limited = {
    ...policy,
    quota: { ...policy.quota, overLimit: true, overLimitAction: 'DEGRADE', degradeModel: 'qwen2.5-72b' },
  }
  const { props } = fixture({ status: 'ready', policy: limited, compliance, failed: false, refreshing: false })
  render(<EnterpriseSection {...props} />)
  expect(screen.getByRole('alert').textContent).toContain('qwen2.5-72b')
})

it('shows this installation identity and machine facts', () => {
  const { props } = fixture({
    status: 'ready', policy, compliance,
    device: { id: 'device-1', name: 'studio', platform: 'macOS', arch: 'arm64' },
    failed: false, refreshing: false,
  })
  render(<EnterpriseSection {...props} />)
  expect(screen.getByText('device-1')).toBeTruthy()
  expect(screen.getByText('studio')).toBeTruthy()
  expect(screen.getByText('macOS · arm64')).toBeTruthy()
})

it('offers a retry when no policy could be read', () => {
  const { props, reload } = fixture({ status: 'unavailable', policy: undefined, compliance: undefined, failed: true, refreshing: false })
  render(<EnterpriseSection {...props} />)
  expect(screen.getByText(en.unavailableTitle)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: en.retry }))
  expect(reload).toHaveBeenCalledTimes(2)
})

it('copies the private index address', async () => {
  const writeText = vi.fn(async () => {})
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  const { props } = fixture({ status: 'ready', policy, compliance, failed: false, refreshing: false })
  render(<EnterpriseSection {...props} />)
  fireEvent.click(screen.getByRole('button', { name: en.copyIndex }))
  await waitFor(() => { expect(screen.getByText(en.copied)).toBeTruthy() })
  expect(writeText).toHaveBeenCalledWith(policy.pluginIndexUrl)
})

it('hides the private market when the deployment publishes no index', () => {
  const { props } = fixture({
    status: 'ready', policy: { ...policy, pluginIndexUrl: null }, compliance, failed: false, refreshing: false,
  })
  render(<EnterpriseSection {...props} />)
  expect(screen.queryByText(en.marketHint)).toBeNull()
})

it('lists required, recommended, and optional enterprise plugins with their installation state', () => {
  const plugins = [
    { name: '@acme/guard', title: '数据导出守卫', description: '阻断敏感外发', version: '0.9.1', spec: '@acme/guard@0.9.1', distribution: 'REQUIRED' as const },
    { name: '@acme/kb', title: '企业知识库', description: '', version: '0.8.6', spec: '@acme/kb@0.8.6', distribution: 'RECOMMENDED' as const },
    { name: '@acme/fs', title: '飞书连接器', description: '', version: '1.1.0', spec: '@acme/fs@1.1.0', distribution: 'OPTIONAL' as const },
  ]
  const { props } = fixture({
    status: 'ready', policy: { ...policy, plugins }, compliance, failed: false, refreshing: false,
    pluginStates: [
      { name: '@acme/guard', installed: true, enabled: true, version: '0.9.1' },
      { name: '@acme/kb', installed: true, enabled: false, version: '0.8.6' },
      { name: '@acme/fs', installed: false, enabled: false, version: '' },
    ],
  })
  render(<EnterpriseSection {...props} />)
  expect(screen.getByText(en.plugins)).toBeTruthy()
  expect(screen.getByText('数据导出守卫')).toBeTruthy()
  expect(screen.getAllByText(en.pluginRequired).length).toBeGreaterThan(1)
  expect(screen.getByText(en.pluginLocked)).toBeTruthy()
  expect(screen.getByText(en.pluginRecommended)).toBeTruthy()
  expect(screen.getByText(en.pluginOptional)).toBeTruthy()
  expect(screen.getByText(en.pluginEnabled)).toBeTruthy()
  expect(screen.getByText(en.pluginDisabled)).toBeTruthy()
  expect(screen.getByText(en.pluginNotInstalled)).toBeTruthy()
  expect(screen.getByText(en.pluginHint)).toBeTruthy()
})

it('shows distributed plugins without installation state as unknown', () => {
  const { props } = fixture({
    status: 'ready',
    policy: {
      ...policy,
      plugins: [{
        name: '@acme/minimal', title: '最小插件', description: '', version: '',
        spec: '@acme/minimal@1.0.0', distribution: 'OPTIONAL',
      }],
    },
    compliance,
    failed: false,
    refreshing: false,
  })
  render(<EnterpriseSection {...props} />)
  expect(screen.getByText('最小插件')).toBeTruthy()
  expect(screen.getByText('—')).toBeTruthy()
})

it('reports a failed support-id copy', async () => {
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: vi.fn(async () => { throw new Error('denied') }) }, configurable: true,
  })
  const { props } = fixture({ status: 'ready', policy, compliance, failed: false, refreshing: false })
  render(<EnterpriseSection {...props} />)
  fireEvent.click(screen.getByRole('button', { name: en.copySupportId }))
  await waitFor(() => { expect(screen.getByText(en.copyFailed)).toBeTruthy() })
})

it('renders local usage totals, daily bars, and per-model rows', () => {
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
  })
  render(<EnterpriseSection {...props} />)
  expect(screen.getByText(en.localUsage)).toBeTruthy()
  expect(screen.getByText('800')).toBeTruthy()
  expect(screen.getByText(/250 \/ .* · 25%/)).toBeTruthy()
  expect(screen.getAllByText('deepseek-v4.1').length).toBeGreaterThan(1)
  expect(screen.getByText(/250 · 3×/)).toBeTruthy()
  expect(screen.getByRole('img', { name: en.localUsage })).toBeTruthy()
})

it('explains that this device has not recorded usage and has not reported', () => {
  const { props } = fixture({
    status: 'ready', policy, compliance, failed: false, refreshing: false,
    localUsage: {
      todayTokens: 0, monthTokens: 0, models: [], days: [], lastReportedAt: null,
    },
  })
  render(<EnterpriseSection {...props} />)
  expect(screen.getByText(en.usageNoModels)).toBeTruthy()
  expect(screen.getByText(en.usageNeverReported)).toBeTruthy()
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
    device: { id: 'device-1', name: 'studio', platform: 'macOS', arch: 'arm64' },
    pluginStates: [{ name: '@acme/guard', installed: true, enabled: true, version: '0.9.1' }],
    localUsage: { todayTokens: 1, monthTokens: 2, models: [], days: [], lastReportedAt: null },
  })
  render(<EnterpriseSection {...props} />)
  fireEvent.click(screen.getByRole('button', { name: en.copySupportId }))
  await waitFor(() => { expect(screen.getByText(en.copied)).toBeTruthy() })
  expect(writeText).toHaveBeenCalledWith('SUP-20261206-DEVI')
  fireEvent.click(screen.getByRole('button', { name: en.exportDiagnostics }))
  expect(createObjectURL).toHaveBeenCalledTimes(1)
  expect(revokeObjectURL).toHaveBeenCalledWith('blob:diagnostics')
  expect(click).toHaveBeenCalledTimes(1)
})
