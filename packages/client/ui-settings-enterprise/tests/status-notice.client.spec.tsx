// @vitest-environment jsdom
/** The sidebar enterprise notice summarizes the policy and opens its Settings section. */
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { bindSnapshotSelector } from '@deepseek-ai/dsh-client-test-runtime'
import { EnterpriseStatusNotice } from '../src/client/EnterpriseStatusNotice.tsx'
import type { EnterprisePolicyState } from '../src/client/policy-controller.ts'
import { en } from '../src/client/locales.ts'
import type { EnterprisePolicySnapshot } from '../src/types.ts'

afterEach(cleanup)

const policy: EnterprisePolicySnapshot = {
  fetchedAt: Date.UTC(2026, 11, 6, 8, 30),
  policyVersion: 'policy-a',
  identity: {
    subject: 'user-1', name: 'Alice', email: 'alice@example.com',
    department: '', team: '', roles: [], instance: '',
  },
  organization: 'Nebula',
  models: [],
  defaultModel: 'deepseek-flash',
  reasoningEffort: 'high',
  clientPolicy: {
    minVersion: '', updateChannel: 'stable', telemetryEnabled: true,
    allowedPlatforms: [], allowExternalEndpoints: false, diagnosticsUpload: true,
  },
  update: {
    channel: 'stable', version: '0.2.4', rolloutPercent: 50, mandatory: true, paused: false,
    publishedAt: '2026-12-05', deadline: '2026-12-08', notes: '', releaseNotes: [], eligible: true, allowDowngrade: false,
    rollbackReason: '',
  },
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

function translate(key: keyof typeof en, params?: Record<string, string>): string {
  let value = en[key]
  for (const [name, replacement] of Object.entries(params ?? {})) value = value.replace(`{${name}}`, replacement)
  return value
}

function fixture(state: Omit<EnterprisePolicyState, 'pluginStates' | 'localUsage' | 'authorizationDenied'>
  & Partial<Pick<EnterprisePolicyState, 'pluginStates' | 'localUsage' | 'authorizationDenied'>>) {
  const openSettings = vi.fn()
  const ensure = vi.fn(async () => {})
  const props = {
    openSettings,
    usePolicy: bindSnapshotSelector(createSnapshotStore<EnterprisePolicyState>({
      pluginStates: [], localUsage: undefined, authorizationDenied: false, ...state,
    })),
    ensure,
    t: translate,
  } as ComponentProps<typeof EnterpriseStatusNotice>
  return { props, openSettings, ensure }
}

it('starts collapsed, expands to show the allowance, and opens the enterprise section', () => {
  const { props, openSettings, ensure } = fixture({
    status: 'ready', policy, compliance: undefined, failed: false, refreshing: false,
  })
  render(<EnterpriseStatusNotice {...props} />)
  expect(screen.getByText('Nebula · Enterprise')).toBeTruthy()
  expect(screen.getByText('0.2.4 available')).toBeTruthy()
  expect(screen.queryByText(/250 \/ .*tokens this month/)).toBeNull()
  expect(screen.queryByRole('button', { name: en.viewUsage })).toBeNull()
  expect(ensure).toHaveBeenCalledOnce()
  const toggle = screen.getByRole('button', { name: /Nebula/ })
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(toggle)
  expect(toggle.getAttribute('aria-expanded')).toBe('true')
  expect(screen.getByText(/250 \/ .*tokens this month/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: en.viewUsage }))
  expect(openSettings).toHaveBeenCalledExactlyOnceWith('enterprise-usage')
  fireEvent.click(toggle)
  expect(screen.queryByText(/250 \/ .*tokens this month/)).toBeNull()
})

it('renders nothing before a policy snapshot exists', () => {
  const { props } = fixture({
    status: 'unavailable', policy: undefined, compliance: undefined, failed: true, refreshing: false,
  })
  render(<EnterpriseStatusNotice {...props} />)
  expect(screen.queryByRole('button')).toBeNull()
})

it('hides an update whose version is already installed', () => {
  const { props } = fixture({
    status: 'ready',
    policy,
    compliance: { compliant: true, issues: [], platform: 'macOS', version: '0.2.4', minVersion: '' },
    failed: false,
    refreshing: false,
  })
  render(<EnterpriseStatusNotice {...props} />)
  expect(screen.queryByText('0.2.4 available')).toBeNull()
})

it('replaces the update hint with the exhausted allowance state', () => {
  const { props } = fixture({
    status: 'ready',
    policy: { ...policy, quota: { ...policy.quota, overLimit: true, overLimitAction: 'BLOCK' } },
    compliance: undefined,
    failed: false,
    refreshing: false,
  })
  render(<EnterpriseStatusNotice {...props} />)
  expect(screen.getByText(en.quotaExceeded)).toBeTruthy()
  expect(screen.queryByText('0.2.4 available')).toBeNull()
})
