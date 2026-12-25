// @vitest-environment jsdom
/** Capability hub navigation: default tab, expert detail jumps, and the add forms. */

import React from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { apply } from '../src/client/index.ts'

let navigation: { openSection: ReturnType<typeof vi.fn>; openTab?: ReturnType<typeof vi.fn> } | undefined

afterEach(() => {
  cleanup()
  navigation = undefined
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const IMPORT_EXAMPLE = '{"mcpServers":{"memory":{"env":{"MEMORY_FILE_PATH":"/path"}},"remote-example":{"url":"https://example.com/mcp"}}}'

const translate = (key: string, params?: Record<string, unknown>): string =>
  key === 'mcp.importPlaceholder'
    ? IMPORT_EXAMPLE
    : params && typeof params.name === 'string' ? `${key}:${params.name}` : key

const expert = {
  id: 'reviewer',
  presetId: 'skills-expert-reviewer',
  title: 'Reviewer',
  description: 'Reviews code',
  category: '开发工具',
  icon: 'user',
  tint: 'brand',
  source: 'custom',
  installed: true,
  prompt: 'Review code.',
  skills: ['lint'],
  skillMode: 'recommended',
  mcpServers: ['memory'],
  tools: { terminal: true, web: true, subagent: true, schedule: true, write: true },
  permission: '',
  model: null,
  team: [],
  starters: [],
  knowledge: [],
  tags: [],
  version: '1.0.0',
  author: '',
}

const skill = {
  name: 'lint',
  title: 'Lint',
  description: 'Lints files',
  version: '1.0.0',
  enabled: true,
  invocation: { userInvocable: true },
  sourceKind: 'upload',
}

const server = {
  id: 'mcp-server-memory',
  name: 'memory',
  transport: 'stdio',
  target: 'npx -y @modelcontextprotocol/server-memory',
  state: 'on',
  inherited: false,
}

function jsonResponse(body: unknown) {
  return { ok: true, status: 200, json: async () => body }
}

function stubApi(overrides: {
  expert?: Partial<typeof expert>
  skills?: Array<typeof skill>
  marketSkills?: Array<{ name: string; packageName: string }>
  submissions?: { available: boolean; signedIn: boolean; rows: Array<Record<string, unknown>> }
  server?: Partial<typeof server>
  onExpertUpdate?: (body: Record<string, unknown>) => void
  onExpertAdopt?: (body: Record<string, unknown>) => void
  onSkillUpdate?: (body: Record<string, unknown>) => void
  onMcpSave?: (body: Record<string, unknown>) => void
} = {}) {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (url.endsWith('/skills-library/api/skill')) {
      return jsonResponse({ ok: true, name: skill.name, content: '---\nname: lint\ndescription: Lints files\nversion: 1.0.0\n---\n\nLint it.' })
    }
    if (url.endsWith('/skills-library/api/skill/update')) {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) as Record<string, unknown> : {}
      overrides.onSkillUpdate?.(body)
      return jsonResponse({
        ok: true, updated: skill.name, skills: [{ ...skill, version: typeof body.version === 'string' ? body.version : '1.0.0' }],
        sources: [], marketSkills: [],
      })
    }
    if (url.endsWith('/skills-library/api/experts/list')) {
      return jsonResponse({ available: true, installedCount: 1, experts: [{ ...expert, ...overrides.expert }] })
    }
    if (url.endsWith('/skills-library/api/experts/update')) {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) as Record<string, unknown> : {}
      overrides.onExpertUpdate?.(body)
      const version = typeof body.version === 'string' && body.version !== '' ? body.version : expert.version
      return jsonResponse({
        ok: true, available: true, installedCount: 1,
        experts: [{ ...expert, ...overrides.expert, version }],
      })
    }
    if (url.endsWith('/skills-library/api/experts/adopt')) {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) as Record<string, unknown> : {}
      overrides.onExpertAdopt?.(body)
      return jsonResponse({
        ok: true,
        expert: {
          ...expert, ...overrides.expert, source: 'custom', externalPreset: true, prompt: 'You are reviewer.', version: '1.0.0',
        },
      })
    }
    if (url.endsWith('/skills-library/api/mcp/list')) {
      return jsonResponse({ available: true, revision: 'r1', servers: [{ ...server, ...overrides.server }], catalog: [] })
    }
    if (url.endsWith('/skills-library/api/mcp/save')) {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) as Record<string, unknown> : {}
      overrides.onMcpSave?.(body)
      return jsonResponse({ available: true, revision: 'r2', servers: [{ ...server, ...overrides.server }], catalog: [] })
    }
    if (url.endsWith('/skills-library/api/mcp/test') || url.endsWith('/skills-library/api/mcp/probe')) {
      return jsonResponse({
        ok: true,
        result: { ok: true, toolNames: ['read_graph', 'search_nodes'], truncated: false, serverInfo: { name: 'memory', version: '1.0.0' } },
      })
    }
    if (url.endsWith('/skills-library/api/state')) {
      return jsonResponse({
        skills: overrides.skills ?? [skill],
        sources: [],
        marketSkills: overrides.marketSkills ?? [],
        enterprise: overrides.submissions === undefined
          ? { available: false, signedIn: false }
          : { available: overrides.submissions.available, signedIn: overrides.submissions.signedIn },
      })
    }
    if (url.endsWith('/skills-library/api/remove')) {
      return jsonResponse({
        ok: true,
        skills: [],
        sources: [],
        marketSkills: [],
        marketSkill: overrides.marketSkills?.[0],
      })
    }
    if (url.endsWith('/skills-library/api/experts/submission-status')
      || url.endsWith('/skills-library/api/mcp/submission-status')
      || url.endsWith('/skills-library/api/submission-status')) {
      return jsonResponse(overrides.submissions ?? { available: false, signedIn: false, rows: [] })
    }
    if (url.includes('/skills-library/api/enterprise/policy')) {
      return jsonResponse({ status: 'unavailable' })
    }
    return jsonResponse({})
  }))
}

type HubProps = {
  t: (key: string, params?: Record<string, unknown>) => string
  openMarket?: () => void
  openConnectors?: (server: { id?: string; name?: string }) => void
}

function renderHub(openMarket?: () => void) {
  const components: Record<string, React.ComponentType<HubProps>> = {}
  const injected: Record<string, Record<string, unknown>> = {}
  const ctx = {
    effect(fn: () => void) { fn() },
    on() { return () => {} },
    locale: { register() {}, bind: () => translate },
    slots: {
      inject(_name: string, fn: () => void) { fn() },
      register(options: { name: string; inject?: () => Record<string, unknown> }, component: React.ComponentType<HubProps>) {
        components[options.name] = component
        if (typeof options.inject === 'function') injected[options.name] = options.inject()
        return () => {}
      },
    },
    uiWorkspace: { startSession() {} },
    uiConversation: { composerPrompt: { register: () => () => {} } },
    sessions: {},
    remote: {},
    get(name: string) { return name === 'pluginNavigation' ? navigation : undefined },
  }
  const applyPlugin = apply as (context: object) => void
  applyPlugin(ctx)
  const Hub = components.main
  if (Hub === undefined) throw new Error('HubPage was not registered')
  render(<Hub
    t={translate}
    {...injected.main}
    {...(openMarket === undefined ? {} : { openMarket })}
  />)
}

async function openExpertDetail() {
  await waitFor(() => {
    expect(document.querySelector('.skl-dcard')).toBeTruthy()
  })
  fireEvent.click(document.querySelector('.skl-dcard')!)
  return await screen.findByRole('dialog', { name: 'Reviewer' })
}

it('opens on the Experts tab', async () => {
  stubApi()
  renderHub()
  expect(screen.getByRole('tab', { selected: true }).textContent).toContain('hub.tab.experts')
  expect(screen.getByText('experts.localHint')).toBeTruthy()
  await screen.findByText('Reviewer')
})

it('keeps market-installed experts read-only and links to the enterprise market', async () => {
  stubApi({ expert: { source: 'market' } })
  const openMarket = vi.fn()
  renderHub(openMarket)
  const dialog = await openExpertDetail()
  expect(within(dialog).queryByRole('button', { name: /experts\.edit/ })).toBeNull()
  fireEvent.click(within(dialog).getByRole('button', { name: /experts\.manageInMarket/ }))
  expect(openMarket).toHaveBeenCalledOnce()
})

it('jumps from expert detail to the bound MCP server', async () => {
  stubApi()
  renderHub()
  const dialog = await openExpertDetail()
  fireEvent.click(await screen.findByTitle('experts.jumpMcp:memory'))
  await waitFor(() => {
    expect(screen.getByRole('tab', { selected: true }).textContent).toContain('hub.tab.mcp')
  })
  expect(await screen.findByRole('dialog', { name: 'memory' })).toBeTruthy()
  expect(dialog).toBeTruthy()
})

it('jumps from expert detail to the bound skill and selects it', async () => {
  stubApi()
  renderHub()
  await openExpertDetail()
  fireEvent.click(await screen.findByTitle('experts.jumpSkill:lint'))
  await waitFor(() => {
    expect(screen.getByRole('tab', { selected: true }).textContent).toContain('hub.tab.skills')
  })
  await waitFor(() => {
    expect(document.querySelector('.skl-row.on')?.textContent).toContain('Lint')
  })
})

it('warns before removing a local skill when an enabled enterprise market plugin provides the same name', async () => {
  stubApi({ marketSkills: [{ name: 'lint', packageName: '@skills/lint' }] })
  renderHub()
  fireEvent.click(screen.getByRole('tab', { name: 'hub.tab.skills' }))
  await waitFor(() => {
    expect(document.querySelector('.skl-row.on')?.textContent).toContain('Lint')
  })
  fireEvent.click(screen.getByRole('button', { name: 'detail.remove' }))
  expect(await screen.findByText('detail.marketRemoveConfirm:@skills/lint')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'detail.confirmRemove' }))
  expect(await screen.findByText('toast.removedMarket:@skills/lint')).toBeTruthy()
})

it('auto-increments an edited expert version and rejects a version below the published one', async () => {
  const payloads: Array<Record<string, unknown>> = []
  stubApi({
    submissions: {
      available: true,
      signedIn: true,
      rows: [{ id: 'sub-1', name: '@experts/reviewer', version: '1.0.0', title: 'Reviewer', status: 'APPROVED' }],
    },
    onExpertUpdate: (body) => { payloads.push(body) },
  })
  renderHub()
  const first = await openExpertDetail()
  fireEvent.click(within(first).getByRole('button', { name: /experts\.edit/ }))
  const editDialog = await screen.findByRole('dialog')
  const versionInput = within(editDialog).getByPlaceholderText('market.versionPlaceholder')
  await waitFor(() => {
    expect(document.querySelector('form')).toBeTruthy()
  })
  fireEvent.click(editDialog.querySelector('button[type="submit"]')!)
  await waitFor(() => {
    expect(payloads[0]?.version).toBe('1.0.1')
  })
  const second = await openExpertDetail()
  fireEvent.click(within(second).getByRole('button', { name: /experts\.edit/ }))
  const retryDialog = await screen.findByRole('dialog')
  const retryInput = within(retryDialog).getByPlaceholderText('market.versionPlaceholder')
  fireEvent.change(retryInput, { target: { value: '0.9.0' } })
  fireEvent.click(retryDialog.querySelector('button[type="submit"]')!)
  expect(await within(retryDialog).findByText('market.versionBelowPublished')).toBeTruthy()
  expect(payloads).toHaveLength(1)
  expect(versionInput).toBeTruthy()
})

it('lets the owner adopt and edit an own market expert', async () => {
  const adopted: Array<Record<string, unknown>> = []
  stubApi({
    expert: { source: 'market', version: '1.0.0', prompt: '' },
    submissions: {
      available: true,
      signedIn: true,
      rows: [{ id: 'sub-1', name: '@experts/reviewer', version: '1.0.0', title: 'Reviewer', status: 'APPROVED' }],
    },
    onExpertAdopt: (body) => { adopted.push(body) },
  })
  renderHub()
  const detail = await openExpertDetail()
  fireEvent.click(within(detail).getByRole('button', { name: /experts\.edit/ }))
  await waitFor(() => {
    expect(adopted[0]?.id).toBe('reviewer')
  })
  await screen.findByPlaceholderText('market.versionPlaceholder')
})

it('edits a skill with an auto-incremented version above its published submission', async () => {
  const payloads: Array<Record<string, unknown>> = []
  stubApi({
    skills: [{ ...skill, version: '1.0.0' }],
    submissions: {
      available: true,
      signedIn: true,
      rows: [{ id: 'sub-1', name: '@skills/lint', version: '1.0.0', title: 'Lint', status: 'APPROVED' }],
    },
    onSkillUpdate: (body) => { payloads.push(body) },
  })
  renderHub()
  fireEvent.click(screen.getByRole('tab', { name: /hub\.tab\.skills/ }))
  await waitFor(() => {
    expect(document.querySelector('.skl-row.on')?.textContent).toContain('Lint')
  })
  fireEvent.click(screen.getByRole('button', { name: 'detail.edit' }))
  const editDialog = await screen.findByRole('dialog', { name: 'skillEdit.title' })
  const textarea = await within(editDialog).findByLabelText('skillEdit.contentLabel') as HTMLTextAreaElement
  expect(textarea.value).toContain('name: lint')
  expect(within(editDialog).getByPlaceholderText('market.versionPlaceholder')).toBeTruthy()
  fireEvent.click(editDialog.querySelector('button[type="submit"]')!)
  await waitFor(() => {
    expect(payloads[0]?.version).toBe('1.0.1')
  })
  expect(payloads[0]?.name).toBe('lint')
})

it('keeps an inherited MCP server read-only when it was submitted by another account', async () => {
  stubApi({
    server: { inherited: true },
    submissions: { available: true, signedIn: true, rows: [] },
  })
  renderHub()
  await screen.findByText('Reviewer')
  fireEvent.click(screen.getByRole('tab', { name: /hub\.tab\.mcp/ }))
  await screen.findByText('memory')
  fireEvent.click(document.querySelector('.hub-server-card')!)
  const detail = await screen.findByRole('dialog', { name: 'memory' })
  expect(within(detail).getByText('mcp.marketReadOnly')).toBeTruthy()
  expect(within(detail).queryByRole('button', { name: /mcp\.edit/ })).toBeNull()
  expect(within(detail).queryByRole('button', { name: /mcp\.submitMarket/ })).toBeNull()
})

it('allows editing and updating an inherited MCP server submitted by the current account', async () => {
  stubApi({
    server: { inherited: true },
    submissions: {
      available: true,
      signedIn: true,
      rows: [{ id: 'sub-1', name: '@mcp/memory', version: '1.0.0', title: 'memory', status: 'APPROVED' }],
    },
  })
  renderHub()
  await screen.findByText('Reviewer')
  fireEvent.click(screen.getByRole('tab', { name: /hub\.tab\.mcp/ }))
  await screen.findByText('memory')
  fireEvent.click(document.querySelector('.hub-server-card')!)
  const detail = await screen.findByRole('dialog', { name: 'memory' })
  expect(within(detail).queryByText('mcp.marketReadOnly')).toBeNull()
  expect(within(detail).getByRole('button', { name: /mcp\.edit/ })).toBeTruthy()
  expect(within(detail).getByRole('button', { name: /mcp\.submitMarket/ })).toBeTruthy()
})

it('opens the MCP submit version dialog and edits through the connectors editor', async () => {
  const openSection = vi.fn()
  navigation = { openSection }
  stubApi({
    submissions: {
      available: true,
      signedIn: true,
      rows: [{ id: 'sub-1', name: '@mcp/memory', version: '1.0.0', title: 'memory', status: 'APPROVED' }],
    },
  })
  renderHub()
  await screen.findByText('Reviewer')
  fireEvent.click(screen.getByRole('tab', { name: /hub\.tab\.mcp/ }))
  await screen.findByText('memory')
  fireEvent.click(document.querySelector('.hub-server-card')!)
  const detail = await screen.findByRole('dialog', { name: 'memory' })
  fireEvent.click(within(detail).getByRole('button', { name: /mcp\.edit/ }))
  expect(openSection).toHaveBeenCalledWith('connectors', 'server:mcp-server-memory')
  fireEvent.click(document.querySelector('.hub-server-card')!)
  const reopened = await screen.findByRole('dialog', { name: 'memory' })
  fireEvent.click(within(reopened).getByRole('button', { name: /mcp\.submitMarket/ }))
  const submitDialog = await screen.findByRole('dialog', { name: 'mcp.submitMarket' })
  expect(within(submitDialog).getByPlaceholderText('market.versionPlaceholder')).toBeTruthy()
  expect(within(submitDialog).getByText('market.version')).toBeTruthy()
})

it('renders sectioned add-expert form with chip pickers', async () => {
  stubApi()
  renderHub()
  await screen.findByText('Reviewer')
  fireEvent.click(screen.getByRole('button', { name: /experts\.add/ }))
  const dialog = await screen.findByRole('dialog')
  for (const key of ['experts.section.basic', 'experts.section.persona', 'experts.section.capabilities', 'experts.section.extras']) {
    expect(screen.getByText(key)).toBeTruthy()
  }
  const lint = await screen.findByRole('button', { name: /Lint/ })
  expect(lint.getAttribute('aria-pressed')).toBe('false')
  fireEvent.click(lint)
  expect(lint.getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByRole('button', { name: /memory/ })).toBeTruthy()
  expect(dialog).toBeTruthy()
})

it('renders the add-MCP form with transport choices and safety confirmation', async () => {
  stubApi()
  renderHub()
  await screen.findByText('Reviewer')
  fireEvent.click(screen.getByRole('tab', { name: /hub\.tab\.mcp/ }))
  await screen.findByText('memory')
  fireEvent.click(screen.getByRole('button', { name: /mcp\.add/ }))
  await screen.findByRole('dialog')
  expect(screen.getByText('mcp.section.basic')).toBeTruthy()
  expect(screen.getByText('mcp.section.connection')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /mcp\.transport\.stdioShort/ }))
  expect(screen.getByText('mcp.section.safety')).toBeTruthy()
  expect(screen.getByText('mcp.localConfirm')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /mcp\.transport\.httpShort/ }))
  expect(screen.queryByRole('textbox', { name: 'mcp.header.key' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /mcp\.header\.add/ }))
  const keyInput = screen.getByRole('textbox', { name: 'mcp.header.key' })
  const valueInput = screen.getByRole('textbox', { name: 'mcp.header.value' })
  fireEvent.change(keyInput, { target: { value: 'Authorization' } })
  fireEvent.change(valueInput, { target: { value: 'Bearer token' } })
  expect((keyInput as HTMLInputElement).value).toBe('Authorization')
  expect((valueInput as HTMLInputElement).value).toBe('Bearer token')
  fireEvent.click(screen.getByRole('button', { name: 'mcp.header.remove' }))
  expect(screen.queryByRole('textbox', { name: 'mcp.header.key' })).toBeNull()
})

it('tests an MCP draft before allowing add and lists tools in the server detail', async () => {
  const saved: Record<string, unknown>[] = []
  stubApi({ onMcpSave: (body) => { saved.push(body) } })
  renderHub()
  await screen.findByText('Reviewer')
  fireEvent.click(screen.getByRole('tab', { name: /hub\.tab\.mcp/ }))
  await screen.findByText('memory')

  fireEvent.click(document.querySelector('.hub-server-card')!)
  const detail = await screen.findByRole('dialog', { name: 'memory' })
  await waitFor(() => {
    expect(within(detail).getByText('read_graph')).toBeTruthy()
  })
  const closeButtons = within(detail).getAllByRole('button', { name: /common\.close/ })
  fireEvent.click(closeButtons[closeButtons.length - 1]!)

  fireEvent.click(screen.getByRole('button', { name: /mcp\.add/ }))
  const dialog = await screen.findByRole('dialog')
  fireEvent.change(within(dialog).getByPlaceholderText('mcp.placeholder.name'), { target: { value: 'demo' } })
  fireEvent.change(within(dialog).getByPlaceholderText('mcp.placeholder.description'), { target: { value: '搜索仓库与 Issue' } })
  fireEvent.change(within(dialog).getByPlaceholderText('mcp.placeholder.url'), { target: { value: 'https://example.com/mcp' } })
  const submit = within(dialog).getByRole('button', { name: /mcp\.submit/ })
  expect(submit.hasAttribute('disabled')).toBe(true)
  fireEvent.click(within(dialog).getByRole('button', { name: /mcp\.test/ }))
  await waitFor(() => {
    expect(within(dialog).getByText('mcp.testOk')).toBeTruthy()
  })
  expect(within(dialog).getByText('read_graph')).toBeTruthy()
  expect(submit.hasAttribute('disabled')).toBe(false)
  fireEvent.click(submit)
  await waitFor(() => {
    expect(saved).toHaveLength(1)
  })
  expect(saved[0]?.draft).toMatchObject({ name: 'demo', description: '搜索仓库与 Issue' })
})

it('fills the import example with stdio and remote HTTP entries', async () => {
  stubApi()
  renderHub()
  await screen.findByText('Reviewer')
  fireEvent.click(screen.getByRole('tab', { name: /hub\.tab\.mcp/ }))
  await screen.findByText('memory')
  fireEvent.click(screen.getByRole('button', { name: /mcp\.import/ }))
  await screen.findByRole('dialog')
  const textarea = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'mcp.importField' })
  fireEvent.click(screen.getByRole('button', { name: /mcp\.importExample/ }))
  expect(textarea.value).toBe(IMPORT_EXAMPLE)
})
