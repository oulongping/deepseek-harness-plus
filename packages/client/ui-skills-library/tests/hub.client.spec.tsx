// @vitest-environment jsdom
/** Capability hub navigation: default tab, expert detail jumps, and the add forms. */

import React from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { apply } from '../src/client/index.ts'

afterEach(() => {
  cleanup()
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

function stubApi(overrides: { expert?: Partial<typeof expert> } = {}) {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (url.endsWith('/skills-library/api/experts/list')) {
      return jsonResponse({ available: true, installedCount: 1, experts: [{ ...expert, ...overrides.expert }] })
    }
    if (url.endsWith('/skills-library/api/mcp/list')) {
      return jsonResponse({ available: true, revision: 'r1', servers: [server], catalog: [] })
    }
    if (url.endsWith('/skills-library/api/mcp/test') || url.endsWith('/skills-library/api/mcp/probe')) {
      return jsonResponse({
        ok: true,
        result: { ok: true, toolNames: ['read_graph', 'search_nodes'], truncated: false, serverInfo: { name: 'memory', version: '1.0.0' } },
      })
    }
    if (url.endsWith('/skills-library/api/state')) {
      return jsonResponse({ skills: [skill], sources: [] })
    }
    if (url.endsWith('/skills-library/api/experts/submission-status') || url.endsWith('/skills-library/api/mcp/submission-status')) {
      return jsonResponse({ available: false, signedIn: false, rows: [] })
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
}

function renderHub(openMarket?: () => void) {
  const components: Record<string, React.ComponentType<HubProps>> = {}
  const ctx = {
    effect(fn: () => void) { fn() },
    locale: { register() {}, bind: () => translate },
    slots: {
      inject(_name: string, fn: () => void) { fn() },
      register(options: { name: string }, component: React.ComponentType<HubProps>) {
        components[options.name] = component
        return () => {}
      },
    },
    uiWorkspace: { startSession() {} },
    get() { return undefined },
  }
  const applyPlugin = apply as (context: object) => void
  applyPlugin(ctx)
  const Hub = components.main
  if (Hub === undefined) throw new Error('HubPage was not registered')
  render(<Hub
    t={translate}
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
  stubApi()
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
  fireEvent.change(within(dialog).getByPlaceholderText('mcp.placeholder.url'), { target: { value: 'https://example.com/mcp' } })
  const submit = within(dialog).getByRole('button', { name: /mcp\.submit/ })
  expect(submit.hasAttribute('disabled')).toBe(true)
  fireEvent.click(within(dialog).getByRole('button', { name: /mcp\.test/ }))
  await waitFor(() => {
    expect(within(dialog).getByText('mcp.testOk')).toBeTruthy()
  })
  expect(within(dialog).getByText('read_graph')).toBeTruthy()
  expect(submit.hasAttribute('disabled')).toBe(false)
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
