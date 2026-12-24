/** The local capability store validates the Host conflict map and keeps the last map across failed reads. */
import { expect, it, vi } from 'vitest'
import {
  EnterpriseLocalCapabilitiesController, readLocalCapabilities,
} from '../src/client/local-capabilities-store.ts'
import type { EnterpriseLocalCapability } from '../src/types.ts'

const alpha: EnterpriseLocalCapability = { kind: 'skill', name: 'alpha', title: 'Alpha', enabled: true }
const packages = { '@skills/alpha': alpha }

it('validates local capability maps from the Host response', () => {
  expect(readLocalCapabilities({ packages })).toEqual(packages)
  expect(readLocalCapabilities({ packages: { '@mcp/memory': { kind: 'mcp', name: 'memory', title: 'memory' } } }))
    .toEqual({ '@mcp/memory': { kind: 'mcp', name: 'memory', title: 'memory' } })
  expect(readLocalCapabilities({ packages: { '@skills/alpha': { kind: 'other', name: 'alpha', title: 'Alpha' } } }))
    .toBeUndefined()
  expect(readLocalCapabilities({ packages: { '@skills/alpha': { kind: 'skill', name: 'alpha', title: 'Alpha', enabled: 'yes' } } }))
    .toBeUndefined()
  expect(readLocalCapabilities({})).toBeUndefined()
  expect(readLocalCapabilities(null)).toBeUndefined()
})

it('reads local capabilities once on ensure and keeps them through a failed refresh', async () => {
  const load = vi.fn()
    .mockResolvedValueOnce(packages)
    .mockRejectedValueOnce(new Error('offline'))
  const controller = new EnterpriseLocalCapabilitiesController(load)
  controller.ensure()
  controller.ensure()
  await vi.waitFor(() => { expect(controller.state.getSnapshot().status).toBe('ready') })
  expect(load).toHaveBeenCalledOnce()
  expect(controller.state.getSnapshot().packages).toEqual(packages)
  await controller.refresh()
  expect(controller.state.getSnapshot()).toEqual({ status: 'error', packages })
  controller.dispose()
  await controller.refresh()
  expect(load).toHaveBeenCalledTimes(2)
})
