/** Deployment-policy seam: policy facts, managed model ids, and subscription reloads. */
import { describe, expect, it, vi } from 'vitest'
import type { SettingsNamespaceView } from '@deepseek-ai/dsh-api-remotes/client'
import { settingsSchema } from './settings-schema.client.ts'
import {
  DeploymentModelsTracker,
  deploymentFacts,
  factsChanged,
  managedModelIdsFor,
  providerModelIds,
  type DeploymentModelState,
} from '../src/client/deployment.ts'
import type { ProviderRow } from '../src/client/store.ts'

const row: ProviderRow = {
  entry: {
    provider: 'openai',
    displayName: 'openai',
    settingsNs: 'llm-pi-ai',
    settingsPath: ['providers', 'openai'],
    active: true,
  },
  configured: true,
  removable: true,
  adapterNs: 'llm-pi-ai',
  apiKeyEnv: undefined,
  credential: undefined,
}

const namespace: SettingsNamespaceView = {
  ns: 'llm-pi-ai',
  schema: {},
  value: { providers: { openai: { models: [{ id: 'managed-a' }, { id: 'local-b' }] } } },
  base: {},
  autoGenerate: false,
  applies: 'live',
  secrets: [],
  revision: 0,
}

describe('deployment facts', () => {
  it('defaults to an unmanaged page when no policy is published', () => {
    expect(deploymentFacts(undefined)).toEqual({ modelIds: [], allowCustomModels: true })
    expect(deploymentFacts({ policy: undefined })).toEqual({ modelIds: [], allowCustomModels: true })
  })

  it('projects published model ids and the local-model permission', () => {
    const state: DeploymentModelState = {
      policy: { models: [{ id: 'a' }, { id: 'b' }], allowCustomModels: false },
    }
    expect(deploymentFacts(state)).toEqual({ modelIds: ['a', 'b'], allowCustomModels: false })
  })

  it('reports a change when permission, length, or an id moves', () => {
    const base = { modelIds: ['a', 'b'], allowCustomModels: true }
    expect(factsChanged(base, { modelIds: ['a', 'b'], allowCustomModels: true })).toBe(false)
    expect(factsChanged(base, { modelIds: ['a', 'b'], allowCustomModels: false })).toBe(true)
    expect(factsChanged(base, { modelIds: ['a'], allowCustomModels: true })).toBe(true)
    expect(factsChanged(base, { modelIds: ['b', 'a'], allowCustomModels: true })).toBe(true)
  })
})

describe('managed model ids', () => {
  it('reads model ids from the row profile and keeps only deployment-managed ones', () => {
    const namespaces = new Map([[namespace.ns, namespace]])
    expect(providerModelIds(row, namespaces, settingsSchema)).toEqual(['managed-a', 'local-b'])
    expect(managedModelIdsFor(row, namespaces, settingsSchema, new Set(['managed-a']))).toEqual(['managed-a'])
  })

  it('returns no ids for an unresolved namespace or a non-model profile', () => {
    expect(providerModelIds(row, new Map(), settingsSchema)).toEqual([])
    const missing = new Map([[namespace.ns, { ...namespace, value: { providers: {} } }]])
    expect(providerModelIds(row, missing, settingsSchema)).toEqual([])
  })
})

describe('DeploymentModelsTracker', () => {
  it('subscribes once, publishes facts, reloads only when facts move, and disposes', () => {
    let state: DeploymentModelState = { policy: undefined }
    let listener: (() => void) | undefined
    const ensure = vi.fn(async () => {})
    const service = {
      policy: {
        getSnapshot: () => state,
        subscribe: (next: () => void) => {
          listener = next
          return () => { listener = undefined }
        },
      },
      ensure,
    }
    const facts: unknown[] = []
    const reload = vi.fn()
    const tracker = new DeploymentModelsTracker(() => service, (next) => { facts.push(next) }, reload)
    tracker.bind()
    tracker.bind()
    expect(ensure).toHaveBeenCalledTimes(1)
    expect(facts).toEqual([{ modelIds: [], allowCustomModels: true }])
    expect(reload).not.toHaveBeenCalled()

    state = { policy: { models: [{ id: 'a' }], allowCustomModels: false } }
    listener?.()
    expect(tracker.facts).toEqual({ modelIds: ['a'], allowCustomModels: false })
    expect(reload).toHaveBeenCalledTimes(1)

    listener?.()
    expect(reload).toHaveBeenCalledTimes(1)

    tracker.dispose()
    expect(listener).toBeUndefined()
  })

  it('stays idle when no deployment service is published', () => {
    const tracker = new DeploymentModelsTracker(() => undefined, vi.fn(), vi.fn())
    tracker.bind()
    expect(tracker.facts).toEqual({ modelIds: [], allowCustomModels: true })
    tracker.dispose()
  })
})
