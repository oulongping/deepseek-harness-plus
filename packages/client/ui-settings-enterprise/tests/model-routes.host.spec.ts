/** Deployment model routes synchronize OpenAI protocols into pi-ai and keep defaults aligned. */
import { describe, expect, it, vi } from 'vitest'
import {
  EnterpriseModelRoutes, OPENAI_CHAT_ROUTE, OPENAI_RESPONSES_ROUTE, PI_AI_NAMESPACE,
  enterpriseGatewayBaseURL, enterprisePiAiProfiles, piAiRouteForModel,
} from '../src/model-routes.ts'
import type { EnterprisePolicyModel, EnterprisePolicySnapshot } from '../src/types.ts'

const MODELS: EnterprisePolicyModel[] = [
  { id: 'deepseek-flash', name: 'DeepSeek-V4.1-Flash', provider: 'DeepSeek', contextWindow: 128000, capabilities: [], protocol: 'anthropic' },
  { id: 'gpt-4.1', name: 'GPT-4.1', provider: 'OpenAI', contextWindow: 1000000, capabilities: [], protocol: 'openai-chat' },
  { id: 'gpt-5', name: 'GPT-5', provider: 'OpenAI', contextWindow: 400000, capabilities: [], protocol: 'openai-responses' },
]

function snapshot(models: EnterprisePolicyModel[], defaultModel = 'deepseek-flash'): EnterprisePolicySnapshot {
  return {
    fetchedAt: 1, policyVersion: 'p1', identity: { subject: 'u', name: undefined, email: undefined, department: '', team: '', roles: [], instance: '' },
    organization: 'Org', models, defaultModel, reasoningEffort: '', clientPolicy: {
      minVersion: '', updateChannel: '', telemetryEnabled: true, allowedPlatforms: [], allowExternalEndpoints: false, diagnosticsUpload: false,
    },
    update: null, quota: { monthlyTokens: 0, monthlyCost: 0, usedTokens: 0, usedCost: 0, overLimit: false, overLimitAction: '', degradeModel: '' },
    allowCustomModels: false, pluginIndexUrl: null, plugins: [], lastSeenAt: null, updateHistory: [],
    toolPolicy: { allowed: [], denied: [] }, deviceRevoked: false,
  }
}

describe('enterprisePiAiProfiles', () => {
  it('groups OpenAI protocols into gateway-backed pi-ai routes and skips Anthropic models', () => {
    const profiles = enterprisePiAiProfiles(snapshot(MODELS), 'http://localhost:8080/api/enterprise/llm')
    expect(Object.keys(profiles).sort()).toEqual([OPENAI_CHAT_ROUTE, OPENAI_RESPONSES_ROUTE].sort())
    expect(profiles[OPENAI_CHAT_ROUTE]).toMatchObject({
      displayName: 'OpenAI Chat', api: 'openai-completions', baseURL: 'http://localhost:8080/api/enterprise/llm',
      apiKeyEnv: 'DSH_ENTERPRISE_GATEWAY_TOKEN', models: [{ id: 'gpt-4.1', name: 'GPT-4.1', contextWindow: 1000000 }],
    })
    expect(profiles[OPENAI_RESPONSES_ROUTE]).toMatchObject({
      displayName: 'OpenAI Responses', api: 'openai-responses', models: [{ id: 'gpt-5', name: 'GPT-5', contextWindow: 400000 }],
    })
  })

  it('clears profiles when signed out and deduplicates repeated model ids', () => {
    expect(enterprisePiAiProfiles(undefined, 'http://x')).toEqual({})
    const duplicated = enterprisePiAiProfiles(snapshot([MODELS[1]!, MODELS[1]!]), 'http://x')
    expect(duplicated[OPENAI_CHAT_ROUTE]?.models).toHaveLength(1)
    expect(piAiRouteForModel(MODELS[0]!)).toBeUndefined()
    expect(piAiRouteForModel(MODELS[1]!)).toBe(OPENAI_CHAT_ROUTE)
    expect(piAiRouteForModel(MODELS[2]!)).toBe(OPENAI_RESPONSES_ROUTE)
  })

  it('trims trailing slashes from the issuer gateway base URL', () => {
    expect(enterpriseGatewayBaseURL('https://auth.example.com/')).toBe('https://auth.example.com/api/enterprise/llm')
  })
})

describe('EnterpriseModelRoutes', () => {
  it('writes managed profiles over the settings section and applies an OpenAI default once', async () => {
    const mutate = vi.fn(async () => undefined)
    const saveSelection = vi.fn(async () => undefined)
    let selection = { provider: 'deepseek-official', model: 'deepseek-flash' }
    const settings = {
      describe: () => [{ ns: PI_AI_NAMESPACE, revision: 3, value: { providers: {} } } as never],
      mutate,
    }
    const routes = new EnterpriseModelRoutes({
      settings: () => settings,
      agentDefaultModel: () => ({ currentSelection: () => selection, saveSelection }),
      issuer: () => 'http://localhost:8080',
      logger: { warn: vi.fn() },
    })
    await routes.sync(snapshot(MODELS, 'gpt-4.1'))
    expect(mutate).toHaveBeenCalledTimes(1)
    const call = mutate.mock.calls[0] as unknown as [string, { op: string; path: string[]; value?: { api?: string } }[], number]
    expect(call[0]).toBe(PI_AI_NAMESPACE)
    expect(call[1].map(op => [op.op, op.path, op.value?.api])).toEqual([
      ['set', ['providers', OPENAI_CHAT_ROUTE], 'openai-completions'],
      ['set', ['providers', OPENAI_RESPONSES_ROUTE], 'openai-responses'],
    ])
    expect(call[2]).toBe(3)
    expect(saveSelection).toHaveBeenCalledWith({ provider: OPENAI_CHAT_ROUTE, model: 'gpt-4.1' })
    selection = { provider: OPENAI_CHAT_ROUTE, model: 'gpt-4.1' }
    await routes.sync(snapshot(MODELS, 'gpt-4.1'))
    expect(mutate).toHaveBeenCalledTimes(1)
    expect(saveSelection).toHaveBeenCalledTimes(1)
  })

  it('unsets managed routes after sign-out and ignores a failing settings service', async () => {
    const mutate = vi.fn(async () => undefined)
    const settings = {
      describe: () => [{
        ns: PI_AI_NAMESPACE,
        revision: 1,
        value: { providers: { [OPENAI_CHAT_ROUTE]: {}, [OPENAI_RESPONSES_ROUTE]: {} } },
      } as never],
      mutate,
    }
    const routes = new EnterpriseModelRoutes({
      settings: () => settings,
      agentDefaultModel: () => undefined,
      issuer: () => 'http://localhost:8080',
      logger: { warn: vi.fn() },
    })
    await routes.sync(snapshot(MODELS))
    await routes.sync(undefined)
    expect(mutate).toHaveBeenLastCalledWith(PI_AI_NAMESPACE, [
      { op: 'unset', path: ['providers', OPENAI_CHAT_ROUTE] },
      { op: 'unset', path: ['providers', OPENAI_RESPONSES_ROUTE] },
    ], 1)
  })
})
