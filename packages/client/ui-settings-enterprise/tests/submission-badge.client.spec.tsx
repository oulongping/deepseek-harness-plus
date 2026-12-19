// @vitest-environment jsdom
/** Submission badges mark installed third-party bundles that were already submitted. */
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { bindSnapshotSelector } from '@deepseek-ai/dsh-client-test-runtime'
import { EnterpriseSubmissionBadge } from '../src/client/EnterpriseSubmissionBadge.tsx'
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

/** @param pkg - bundle facts. @param rows - account submissions. @returns rendered props. */
function props(pkg: PluginPackageRef, rows: EnterpriseSubmissionState['rows']) {
  const store = createSnapshotStore<EnterpriseSubmissionState>({ status: 'ready', rows })
  const t = (key: keyof typeof en, params?: Record<string, string>): string => {
    let value = en[key]
    for (const [name, replacement] of Object.entries(params ?? {})) value = value.replace(`{${name}}`, replacement)
    return value
  }
  return {
    subject: { kind: 'bundle', pkg } as PluginsSubject,
    t,
    useSubmissions: bindSnapshotSelector(store),
    ensureSubmissions: vi.fn(),
  } as ComponentProps<typeof EnterpriseSubmissionBadge>
}

it('marks the installed version with its review state', () => {
  render(<EnterpriseSubmissionBadge {...props(bundle, [{
    id: 'entry-1', name: '@acme/demo', version: '1.2.0', title: 'Demo',
    status: 'REVIEW', submittedAt: null, updatedAt: null,
  }])} />)
  expect(screen.getByText(en.submitBadgeReview)).toBeTruthy()
})

it('marks an older submitted version when the installed version was not submitted', () => {
  render(<EnterpriseSubmissionBadge {...props(bundle, [{
    id: 'entry-1', name: '@acme/demo', version: '1.0.0', title: 'Demo',
    status: 'APPROVED', submittedAt: null, updatedAt: null,
  }])} />)
  expect(screen.getByText('v1.0.0 submitted')).toBeTruthy()
})

it('renders nothing without a submission or for a non-submittable bundle', () => {
  const { container, rerender } = render(<EnterpriseSubmissionBadge {...props(bundle, [])} />)
  expect(container.firstChild).toBeNull()
  rerender(<EnterpriseSubmissionBadge {...props({ ...bundle, official: true }, [{
    id: 'entry-1', name: '@acme/demo', version: '1.2.0', title: 'Demo',
    status: 'REVIEW', submittedAt: null, updatedAt: null,
  }])} />)
  expect(container.firstChild).toBeNull()
})
