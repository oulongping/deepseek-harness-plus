/** Package ownership attribution for registered tool definitions. */
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import * as NativeToolRegistry from '@deepseek-ai/dsh-tool-registry-native'
import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime, { type ToolDefinition } from '@deepseek-ai/dsh-tools'
import { MemorySessionDataService } from '@deepseek-ai/dsh-agent-loop-testkit'

/** Mount the tool service and its dependencies on a fresh context. */
async function mount(): Promise<Context> {
  const ctx = new Context()
  await ctx.plugin(MemorySessionDataService)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SystemPrompt, {})
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(NativeToolRegistry)
  return ctx
}

/** Minimal tool definition accepted by the registry. */
function tool(name: string): ToolDefinition {
  return {
    name,
    description: `tool ${name}`,
    parameters: { type: 'object', properties: {} },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value as string }],
    },
    execute: (): Promise<string> => Promise.resolve('ok'),
  }
}

describe('ToolsService.ownerOf', () => {
  it('names the Loader entry that registered a tool and follows origin copies', async () => {
    const ctx = await mount()
    let child!: Context
    await ctx.plugin(Object.assign((inner: Context) => {
      child = inner
      Object.assign(inner.fiber, { entry: { options: { name: '@acme/kb/client' } } })
    }, { inject: ['tools'] }))
    const definition = tool('kb_search')
    const disposer = child.tools.register(definition)
    expect(child.tools.ownerOf(definition)).toBe('@acme/kb')
    expect(child.tools.ownerOf({ ...definition, origin: definition })).toBe('@acme/kb')
    disposer()
  })

  it('returns undefined for a tool registered outside any Loader entry', async () => {
    const ctx = await mount()
    const definition = tool('plain')
    const disposer = ctx.tools.register(definition)
    expect(ctx.tools.ownerOf(definition)).toBeUndefined()
    expect(ctx.tools.ownerOf(undefined)).toBeUndefined()
    disposer()
  })
})
