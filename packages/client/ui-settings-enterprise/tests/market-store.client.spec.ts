/** The enterprise-market store keeps the last bundle facts across a failed or superseded read. */
import { expect, it, vi } from 'vitest'
import { EnterpriseMarketController, type MarketBundleInfo } from '../src/client/market-store.ts'

const alpha: MarketBundleInfo = { name: 'dsh-plugin-a', installed: true, enabled: true, version: '1.2.0' }
const beta: MarketBundleInfo = { name: 'dsh-plugin-b', installed: false, enabled: false }

/** One read a spec settles when it chooses. */
function deferred() {
  let resolve: (value: readonly MarketBundleInfo[]) => void = () => {}
  let reject: (error: Error) => void = () => {}
  const promise = new Promise<readonly MarketBundleInfo[]>((settle, fail) => {
    resolve = settle
    reject = fail
  })
  return { promise, resolve, reject }
}

it('reads the bundle list once when the tab first opens', async () => {
  const load = vi.fn(async () => [alpha])
  const controller = new EnterpriseMarketController(load)
  controller.ensure()
  controller.ensure()
  await vi.waitFor(() => { expect(controller.state.getSnapshot().status).toBe('ready') })
  expect(load).toHaveBeenCalledOnce()
  expect(controller.state.getSnapshot()).toEqual({ status: 'ready', bundles: { 'dsh-plugin-a': alpha } })
  controller.ensure()
  await Promise.resolve()
  expect(load).toHaveBeenCalledOnce()
})

it('keeps the previous bundles visible while refreshing and after a failed read', async () => {
  const first = deferred()
  const second = deferred()
  const load = vi.fn()
    .mockImplementationOnce(() => first.promise)
    .mockImplementationOnce(() => second.promise)
  const controller = new EnterpriseMarketController(load)

  const opening = controller.refresh()
  expect(controller.state.getSnapshot().status).toBe('loading')
  first.resolve([alpha])
  await opening
  expect(controller.state.getSnapshot()).toEqual({ status: 'ready', bundles: { 'dsh-plugin-a': alpha } })

  const refreshing = controller.refresh()
  expect(controller.state.getSnapshot()).toEqual({ status: 'ready', bundles: { 'dsh-plugin-a': alpha } })
  second.reject(new Error('offline'))
  await refreshing
  expect(controller.state.getSnapshot()).toEqual({ status: 'error', bundles: { 'dsh-plugin-a': alpha } })
})

it('ignores a read that a later read superseded', async () => {
  const first = deferred()
  const second = deferred()
  const load = vi.fn()
    .mockImplementationOnce(() => first.promise)
    .mockImplementationOnce(() => second.promise)
  const controller = new EnterpriseMarketController(load)

  const stale = controller.refresh()
  const latest = controller.refresh()
  second.resolve([beta])
  await latest
  expect(controller.state.getSnapshot()).toEqual({ status: 'ready', bundles: { 'dsh-plugin-b': beta } })
  first.resolve([alpha])
  await stale
  expect(controller.state.getSnapshot()).toEqual({ status: 'ready', bundles: { 'dsh-plugin-b': beta } })
})

it('stops publishing after disposal and reads nothing more', async () => {
  const pending = deferred()
  const load = vi.fn(() => pending.promise)
  const controller = new EnterpriseMarketController(load)

  const opening = controller.refresh()
  controller.dispose()
  pending.resolve([alpha])
  await opening
  expect(controller.state.getSnapshot()).toEqual({ status: 'loading', bundles: {} })
  await controller.refresh()
  expect(load).toHaveBeenCalledOnce()
})

it('drops a failed read that disposal superseded', async () => {
  const pending = deferred()
  const load = vi.fn(() => pending.promise)
  const controller = new EnterpriseMarketController(load)

  const opening = controller.refresh()
  controller.dispose()
  pending.reject(new Error('offline'))
  await opening
  expect(controller.state.getSnapshot()).toEqual({ status: 'loading', bundles: {} })
})
