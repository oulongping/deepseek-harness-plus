// @vitest-environment jsdom
/** The post-update release-notes view renders published notes as Markdown until closed. */
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { bindSnapshotSelector } from '@deepseek-ai/dsh-client-test-runtime'
import { UpdateReleaseNotes, releaseNotesMarkdown } from '../src/client/UpdateReleaseNotes.tsx'
import type { EnterprisePolicyState } from '../src/client/policy-controller.ts'
import { en } from '../src/client/locales.ts'
import type { EnterprisePolicySnapshot, EnterpriseUpdate } from '../src/types.ts'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  window.localStorage.clear()
})

const published: EnterpriseUpdate = {
  channel: 'stable', version: '0.2.4', rolloutPercent: 100, mandatory: false, paused: false,
  publishedAt: '2026-12-05', deadline: null, notes: 'Fixes',
  releaseNotes: ['## Fixes', 'Fix memory growth'], eligible: true,
}

const policy: EnterprisePolicySnapshot = {
  fetchedAt: Date.UTC(2026, 11, 6, 8, 30),
  policyVersion: 'policy-a',
  identity: {
    subject: 'user-1', name: 'Alice', email: 'alice@example.com',
    department: '研发中心', team: '平台组', roles: ['USER'], instance: 'dsh:instance-local',
  },
  organization: 'Nebula',
  models: [],
  defaultModel: 'deepseek-v4.1',
  reasoningEffort: 'high',
  clientPolicy: {
    minVersion: '0.2.3', updateChannel: 'stable', telemetryEnabled: true,
    allowedPlatforms: ['macOS'], allowExternalEndpoints: false, diagnosticsUpload: true,
  },
  update: published,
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

function fixture(
  overrides: { policy?: EnterprisePolicySnapshot; installed?: string; desktop?: boolean } = {},
) {
  const store = createSnapshotStore<EnterprisePolicyState>({
    status: 'ready',
    policy: overrides.policy ?? policy,
    compliance: {
      compliant: true, issues: [], platform: 'macOS',
      version: overrides.installed ?? '0.2.4', minVersion: '0.2.3',
    },
    pluginStates: [],
    localUsage: undefined,
    failed: false,
    refreshing: false,
    authorizationDenied: false,
  })
  const t = (key: keyof typeof en, params?: Record<string, string>): string => {
    let value = en[key]
    for (const [name, replacement] of Object.entries(params ?? {})) value = value.replace(`{${name}}`, replacement)
    return value
  }
  const props = {
    usePolicy: bindSnapshotSelector(store),
    t,
    desktop: overrides.desktop ?? true,
    ensure: vi.fn(async () => {}),
  } as ComponentProps<typeof UpdateReleaseNotes>
  return { props }
}

it('converts release fields into a Markdown document', () => {
  expect(releaseNotesMarkdown('', [])).toBe('')
  expect(releaseNotesMarkdown('Summary', ['Fix crash', '- Already a bullet', '## Heading']))
    .toBe('Summary\n\n- Fix crash\n- Already a bullet\n## Heading')
})

it('renders the installed release as Markdown and closes until a different version arrives', () => {
  const { props } = fixture()
  const view = render(<UpdateReleaseNotes {...props} />)
  expect(screen.getByRole('region', { name: "What's new in 0.2.4" })).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Fixes' })).toBeTruthy()
  expect(screen.getByText('Fix memory growth')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: en.releaseNotesClose }))
  expect(screen.queryByRole('region')).toBeNull()
  view.rerender(<UpdateReleaseNotes {...props} />)
  expect(screen.queryByRole('region')).toBeNull()
})

it('shows history notes for a freshly updated version when a newer release is already published', () => {
  window.localStorage.setItem('dsh.enterprise.updateNotes.seenVersion', '0.2.3')
  const newer: EnterprisePolicySnapshot = {
    ...policy,
    update: { ...published, version: '0.2.5' },
    updateHistory: [{
      channel: 'stable', version: '0.2.4', publishedAt: '2026-12-05',
      notes: '常规更新', releaseNotes: ['Plugin market fix'],
    }],
  }
  render(<UpdateReleaseNotes {...fixture({ policy: newer, installed: '0.2.4' }).props} />)
  expect(screen.getByRole('region', { name: "What's new in 0.2.4" })).toBeTruthy()
  expect(screen.getByText('Plugin market fix')).toBeTruthy()
})

it('does not show old history notes on a first install or outside Desktop', () => {
  const newer: EnterprisePolicySnapshot = {
    ...policy,
    update: { ...published, version: '0.2.5' },
    updateHistory: [{
      channel: 'stable', version: '0.2.4', publishedAt: '2026-12-05',
      notes: '', releaseNotes: ['Old fix'],
    }],
  }
  const first = fixture({ policy: newer, installed: '0.2.4' })
  const view = render(<UpdateReleaseNotes {...first.props} />)
  expect(screen.queryByRole('region')).toBeNull()
  view.unmount()
  window.localStorage.clear()
  render(<UpdateReleaseNotes {...fixture({ desktop: false }).props} />)
  expect(screen.queryByRole('region')).toBeNull()
})
