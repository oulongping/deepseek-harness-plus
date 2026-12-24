// @vitest-environment jsdom
/** Same-name local capability warnings mark enterprise capability bundles and explain conflicts on plugin pages. */
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { bindSnapshotSelector } from '@deepseek-ai/dsh-client-test-runtime'
import type { PluginPackageRef, PluginsSubject } from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import { EnterpriseConflictBadge, EnterpriseConflictSection } from '../src/client/EnterpriseConflict.tsx'
import type { EnterpriseLocalCapabilitiesState } from '../src/client/local-capabilities-store.ts'
import { en } from '../src/client/locales.ts'
import type { EnterpriseLocalCapability } from '../src/types.ts'

afterEach(cleanup)

const bundle: PluginPackageRef = {
  name: '@skills/alpha',
  version: '1.0.0',
  installed: true,
  availability: 'profile',
  official: false,
  enabled: true,
  rows: [],
}

/** @param packages - local capabilities keyed by package name. @param subject - Plugins detail subject. @returns rendered props. */
function props(
  packages: Readonly<Record<string, EnterpriseLocalCapability>>,
  subject: PluginsSubject = { kind: 'bundle', pkg: bundle },
) {
  const store = createSnapshotStore<EnterpriseLocalCapabilitiesState>({ status: 'ready', packages })
  const t = (key: keyof typeof en, params?: Record<string, string>): string => {
    let value = en[key]
    for (const [name, replacement] of Object.entries(params ?? {})) value = value.replace(`{${name}}`, replacement)
    return value
  }
  return {
    subject,
    t,
    useLocal: bindSnapshotSelector(store),
    ensureLocal: vi.fn(),
  }
}

it('marks a bundle whose package shares a local capability name', () => {
  const view = props({ '@skills/alpha': { kind: 'skill', name: 'alpha', title: 'Alpha Local', enabled: true } })
  render(<EnterpriseConflictBadge {...view as ComponentProps<typeof EnterpriseConflictBadge>} />)
  expect(screen.getByText(en.marketConflictTag)).toBeTruthy()
  expect(view.ensureLocal).toHaveBeenCalledOnce()
})

it('renders nothing for a package without a local counterpart or for an item subject', () => {
  const { container, rerender } = render(
    <EnterpriseConflictBadge {...props({}) as ComponentProps<typeof EnterpriseConflictBadge>} />,
  )
  expect(container.firstChild).toBeNull()
  rerender(<EnterpriseConflictBadge {...props(
    { '@skills/alpha': { kind: 'skill', name: 'alpha', title: 'Alpha Local', enabled: true } },
    { kind: 'item', id: 'skills-library' },
  ) as ComponentProps<typeof EnterpriseConflictBadge>} />)
  expect(container.firstChild).toBeNull()
})

it('explains the conflict in the plugin detail section', () => {
  const view = props({
    '@skills/alpha': { kind: 'skill', name: 'alpha', title: 'Alpha Local', enabled: false },
  })
  render(<EnterpriseConflictSection {...view as ComponentProps<typeof EnterpriseConflictSection>} />)
  expect(screen.getByText(en.marketConflictTitle)).toBeTruthy()
  expect(screen.getByText(en.marketConflictSkillOff.replace('{name}', 'Alpha Local'))).toBeTruthy()
  expect(view.ensureLocal).toHaveBeenCalledOnce()
})
