// @vitest-environment jsdom
/** Composer `+` menu, reference chips, and outbound prompt contributions. */

import React, { useEffect, useSyncExternalStore } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { apply } from '../src/client/index.ts'

type Selector<T, S> = (snapshot: T) => S
type Observable<T> = {
  getSnapshot: () => T
  subscribe: (listener: () => void) => () => void
}

const COPY: Record<string, string> = {
  'composer.add': '添加专家、技能或 MCP',
  'composer.caption': '添加到当前任务',
  'composer.expert': '专家',
  'composer.expertDesc': '指定一个专家角色来完成任务',
  'composer.skill': '技能',
  'composer.skillDesc': '为当前任务启用技能',
  'composer.mcp': 'MCP 服务',
  'composer.mcpDesc': '启用外部服务的工具',
  'composer.upload': '上传文件',
  'composer.command': '调用指令',
  'composer.panel.experts': '选择专家',
  'composer.panel.skills': '选择技能',
  'composer.panel.mcp': '选择 MCP 服务',
  'composer.search.experts': '搜索专家',
  'composer.search.skills': '搜索技能名称或描述',
  'composer.search.mcp': '搜索 MCP 服务',
  'composer.back': '返回',
  'composer.done': '完成',
  'composer.noExpert': '不使用专家',
  'composer.noDescription': '暂无描述',
  'composer.expertFixed': '首轮对话开始后预设已固定',
  'composer.mcpUnavailable': '服务未连接，请先到「插件 → 连接器」启用',
  'composer.mcpPrompt': '本次任务请优先使用以下 MCP 服务：{names}',
  'composer.chip.expert': '专家 · {name}',
  'composer.chip.skill': '技能 · {name}',
  'composer.chip.mcp': 'MCP · {name}',
  'composer.remove': '移除 {name}',
  'composer.selected': '已选 {count} 项',
  'composer.skillsFooter': '已选 {count} 项 · 发送时写成 /技能名',
  'common.close': '关闭',
  'common.retry': '重试',
  'hub.loading': '正在读取…',
  'error.read': '读取失败',
}

const translate = (key: string, params?: Record<string, unknown>): string => {
  const template = COPY[key] ?? key
  return params === undefined
    ? template
    : template.replace(/\{(\w+)\}/g, (match, name: string) => name in params ? String(params[name]) : match)
}

function createTestStore<T>(initial: T) {
  let value = initial
  const listeners = new Set<() => void>()
  return {
    getSnapshot: () => value,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    set: (next: T) => {
      value = next
      for (const listener of [...listeners]) listener()
    },
  }
}

function bindHooks(face: Record<string, unknown>): Record<string, unknown> {
  const { hooks, ...rest } = face
  const bound: Record<string, unknown> = { ...rest }
  for (const [name, source] of Object.entries((hooks ?? {}) as Record<string, Observable<unknown>>)) {
    bound['use' + name.slice(0, 1).toUpperCase() + name.slice(1)] = <S,>(selector: Selector<unknown, S>): S =>
      useSyncExternalStore(
        listener => source.subscribe(listener),
        () => selector(source.getSnapshot()),
      )
  }
  return bound
}

function TestPortal({ children, onKeyDown }: {
  children?: React.ReactNode
  onKeyDown?: (event: KeyboardEvent) => void
}) {
  useEffect(() => {
    if (onKeyDown === undefined) return undefined
    document.addEventListener('keydown', onKeyDown)
    return () => { document.removeEventListener('keydown', onKeyDown) }
  }, [onKeyDown])
  return <>{children}</>
}

const SKILLS = [
  { name: 'lint', description: 'Lints files', whenToUse: 'Use when checking style', modelInvocable: true },
  { name: 'review', description: 'Reviews code', modelInvocable: true },
]

const SERVERS = [
  {
    id: 'mcp-server-memory',
    name: 'memory',
    description: 'Persistent memory',
    transport: 'stdio',
    target: 'npx -y memory',
    state: 'on',
    inherited: false,
    error: '',
  },
  {
    id: 'mcp-server-postgres',
    name: 'postgres',
    description: 'Database access',
    transport: 'stdio',
    target: 'npx -y postgres',
    state: 'off',
    inherited: false,
    error: '',
  },
]

type HarnessOptions = {
  blank?: boolean
  selectable?: boolean
  seatCurrent?: string
  seatOptions?: Array<{ id: string; name?: string; description?: string }>
}

function createHarness(options: HarnessOptions = {}) {
  const navigation = { openSection: vi.fn() }
  const seatStore = createTestStore({
    options: options.seatOptions ?? [
      { id: 'standard', name: 'Standard mode' },
      { id: 'skills-expert-reviewer', name: 'Reviewer', description: 'Reviews changes' },
    ],
    current: options.seatCurrent ?? 'standard',
    mode: 'standard',
    error: null as string | null,
    busy: false,
    introduce: false,
  })
  const select = vi.fn(async (_sessionId: string, id: string) => {
    const snapshot = seatStore.getSnapshot()
    seatStore.set({ ...snapshot, current: id })
    return undefined
  })
  const load = vi.fn(async () => {})
  const seatFace = { stateFor: () => seatStore, load, select }
  const skillsList = vi.fn(async () => ({ ok: true, value: { skills: SKILLS } }))
  const using = vi.fn(async (_sessionId: string, _options: unknown, operation: (reference: unknown) => Promise<unknown>) =>
    operation({ binding: { session: { getSnapshot: () => ({ openState: 'open' }) } } }))

  const components: Record<string, React.ComponentType<Record<string, unknown>>> = {}
  const faces: Record<string, Record<string, unknown>> = {}
  let promptContribution: { id: string; suffix: (sessionId: string) => string | undefined } | undefined

  const ctx = {
    effect(fn: () => void) { fn() },
    on() { return () => {} },
    locale: { register() {}, bind: () => translate },
    slots: {
      inject(_name: string, fn: () => void) { fn() },
      register(
        registration: { name: string; inject?: (sessionId?: string) => Record<string, unknown> },
        component: React.ComponentType<Record<string, unknown>>,
      ) {
        components[registration.name] = component
        if (typeof registration.inject === 'function') faces[registration.name] = registration.inject('s1')
        return () => {}
      },
    },
    uiWorkspace: { startSession() {} },
    uiConversation: {
      composerPrompt: {
        register: (contribution: { id: string; suffix: (sessionId: string) => string | undefined }) => {
          promptContribution = contribution
          return () => {}
        },
      },
    },
    sessions: { using },
    remote: { skills: { list: skillsList } },
    get(name: string) {
      if (name === 'pluginNavigation') return navigation
      if (name === 'agentPresetSeats') return seatFace
      return undefined
    },
  }
  const applyPlugin = apply as (context: object) => void
  applyPlugin(ctx)

  const Add = components['conversation.input.add']
  const Chips = components['conversation.input.chips']
  if (Add === undefined || Chips === undefined) throw new Error('composer slots were not registered')
  const addProps = bindHooks(faces['conversation.input.add'] ?? {})
  const chipProps = bindHooks(faces['conversation.input.chips'] ?? {})
  const openCommands = vi.fn()
  const openFilePicker = vi.fn()
  const summary = {
    id: 's1',
    blank: options.blank ?? true,
    projectionValues: { agentPresetSelectable: options.selectable ?? true },
  }
  const useSessions = <S,>(selector: Selector<{ byId: Record<string, unknown> }, S>): S =>
    selector({ byId: { s1: summary } })
  const useSessionRetainInfo = <S,>(selector: Selector<{ referenceCount: number; retainedBy: Record<string, number> }, S>): S =>
    selector({ referenceCount: 1, retainedBy: { mainView: 1 } })
  const common = {
    sessionId: 's1',
    t: translate,
    useSessions,
    useSessionRetainInfo,
    useDocumentPortal: () => TestPortal,
  }
  render(
    <>
      <Chips {...common} {...chipProps} />
      <Add
        {...common}
        {...addProps}
        locked={false}
        commandsAvailable
        openCommands={openCommands}
        openFilePicker={openFilePicker}
      />
    </>,
  )
  return { promptContribution, select, load, navigation, openCommands, openFilePicker, skillsList, using }
}

function stubMcpList(servers = SERVERS) {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (url.endsWith('/skills-library/api/mcp/list')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ available: true, revision: 'r1', servers, catalog: [] }),
      }
    }
    return { ok: true, status: 200, json: async () => ({}) }
  }))
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  for (const node of document.querySelectorAll('style[data-skills-library-composer]')) node.remove()
})

it('opens the add menu with expert, skill, MCP, upload, and command entries', () => {
  const harness = createHarness()

  fireEvent.click(screen.getByRole('button', { name: '添加专家、技能或 MCP' }))
  expect(screen.getByText('添加到当前任务')).toBeTruthy()
  expect(screen.getByRole('menuitem', { name: /专家/ })).toBeTruthy()
  expect(screen.getByRole('menuitem', { name: /技能/ })).toBeTruthy()
  expect(screen.getByRole('menuitem', { name: /MCP 服务/ })).toBeTruthy()

  fireEvent.click(screen.getByRole('menuitem', { name: /上传文件/ }))
  expect(harness.openFilePicker).toHaveBeenCalledOnce()
  expect(screen.queryByRole('menu')).toBeNull()

  fireEvent.click(screen.getByRole('button', { name: '添加专家、技能或 MCP' }))
  fireEvent.click(screen.getByRole('menuitem', { name: /调用指令/ }))
  expect(harness.openCommands).toHaveBeenCalledOnce()
})

it('selects skills and appends /name references to the outbound prompt', async () => {
  const harness = createHarness()

  fireEvent.click(screen.getByRole('button', { name: '添加专家、技能或 MCP' }))
  fireEvent.click(screen.getByRole('menuitem', { name: /技能/ }))
  expect(await screen.findByRole('option', { name: /lint/ })).toBeTruthy()
  expect(harness.skillsList).toHaveBeenCalledOnce()
  expect(harness.using).toHaveBeenCalledWith('s1', expect.objectContaining({ source: 'skillsLibraryComposer' }), expect.any(Function))

  fireEvent.click(screen.getByRole('option', { name: /lint/ }))
  fireEvent.click(screen.getByRole('option', { name: /review/ }))
  expect(screen.getByRole('button', { name: '技能 · lint' })).toBeTruthy()
  expect(screen.getByRole('button', { name: '技能 · review' })).toBeTruthy()
  expect(harness.promptContribution?.suffix('s1')).toBe('/lint /review')

  fireEvent.click(screen.getByRole('button', { name: '移除 技能 · lint' }))
  expect(screen.queryByRole('button', { name: '技能 · lint' })).toBeNull()
  expect(harness.promptContribution?.suffix('s1')).toBe('/review')
})

it('selects one expert from the panel and restores the remembered mode from the chip', async () => {
  const harness = createHarness()

  fireEvent.click(screen.getByRole('button', { name: '添加专家、技能或 MCP' }))
  fireEvent.click(screen.getByRole('menuitem', { name: /专家/ }))
  const reviewer = await screen.findByRole('option', { name: /Reviewer/ })
  fireEvent.click(reviewer)

  await waitFor(() => { expect(harness.select).toHaveBeenCalledWith('s1', 'skills-expert-reviewer') })
  expect(await screen.findByRole('button', { name: '专家 · Reviewer' })).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: '移除 专家 · Reviewer' }))
  await waitFor(() => { expect(harness.select).toHaveBeenLastCalledWith('s1', 'standard') })
  expect(screen.queryByRole('button', { name: /专家 ·/ })).toBeNull()
})

it('keeps a fixed session expert chip read-only and disables the expert entry', async () => {
  createHarness({ blank: false, selectable: false, seatCurrent: 'skills-expert-reviewer' })

  const chip = await screen.findByText('专家 · Reviewer')
  expect(chip.closest('button')).toBeNull()
  expect(screen.queryByRole('button', { name: /移除 专家/ })).toBeNull()

  fireEvent.click(screen.getByRole('button', { name: '添加专家、技能或 MCP' }))
  const entry = screen.getByRole('menuitem', { name: /专家/ }) as HTMLButtonElement
  expect(entry.disabled).toBe(true)
})

it('selects enabled MCP servers and sends unavailable ones to Connectors', async () => {
  stubMcpList()
  const harness = createHarness()

  fireEvent.click(screen.getByRole('button', { name: '添加专家、技能或 MCP' }))
  fireEvent.click(screen.getByRole('menuitem', { name: /MCP 服务/ }))
  expect(await screen.findByRole('option', { name: /memory/ })).toBeTruthy()

  fireEvent.click(screen.getByRole('option', { name: /memory/ }))
  expect(screen.getByRole('button', { name: 'MCP · memory' })).toBeTruthy()
  expect(harness.promptContribution?.suffix('s1')).toBe('本次任务请优先使用以下 MCP 服务：memory')

  fireEvent.click(screen.getByRole('option', { name: /postgres/ }))
  expect(harness.navigation.openSection).toHaveBeenCalledWith('connectors', 'server:mcp-server-postgres')
  expect(screen.queryByRole('button', { name: 'MCP · postgres' })).toBeNull()
})

it('reopens the matching panel from a chip and removes MCP from the chip', async () => {
  stubMcpList()
  createHarness()

  fireEvent.click(screen.getByRole('button', { name: '添加专家、技能或 MCP' }))
  fireEvent.click(screen.getByRole('menuitem', { name: /MCP 服务/ }))
  fireEvent.click(await screen.findByRole('option', { name: /memory/ }))
  fireEvent.click(screen.getByRole('button', { name: '完成' }))
  expect(screen.queryByRole('dialog')).toBeNull()

  fireEvent.click(screen.getByRole('button', { name: 'MCP · memory' }))
  expect(screen.getByRole('dialog', { name: '选择 MCP 服务' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: '移除 MCP · memory' }))
  expect(screen.queryByRole('button', { name: 'MCP · memory' })).toBeNull()
})
