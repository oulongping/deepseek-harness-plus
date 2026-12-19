// @vitest-environment jsdom
/** The browser policy controller recognizes both wrapped and raw CLIENT_UNAUTHORIZED responses. */
import { expect, it, vi } from 'vitest'
import { EnterprisePolicyController } from '../src/client/policy-controller.ts'

function controllerReturning(status: number, body: unknown) {
  const fetch = vi.fn(async () => new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  }))
  return {
    fetch,
    controller: new EnterprisePolicyController({ base: () => 'http://localhost:3080/', fetch }),
  }
}

it('blocks when the Host policy route returns the wrapped unavailable response', async () => {
  const { controller } = controllerReturning(503, {
    status: 'unavailable',
    code: 'CLIENT_UNAUTHORIZED',
    reason: 'The deployment account is not authorized to use the client',
  })

  await controller.load()

  expect(controller.state.getSnapshot()).toMatchObject({
    status: 'unavailable',
    policy: undefined,
    authorizationDenied: true,
  })
})

it('blocks when a raw deployment ApiError body reaches the browser', async () => {
  const { controller } = controllerReturning(403, {
    code: 'CLIENT_UNAUTHORIZED',
    message: '当前账号未获客户端使用授权，请联系管理员',
    fieldErrors: {},
    timestamp: '2026-12-19T00:00:00Z',
  })

  await controller.load()

  expect(controller.state.getSnapshot()).toMatchObject({
    status: 'unavailable',
    policy: undefined,
    authorizationDenied: true,
  })
})

it('clears the authorization block after a later authorized policy read', async () => {
  let body: unknown = { code: 'CLIENT_UNAUTHORIZED', message: 'denied', fieldErrors: {}, timestamp: '2026-12-19T00:00:00Z' }
  let status = 403
  const fetch = vi.fn(async () => new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  }))
  const controller = new EnterprisePolicyController({ base: () => 'http://localhost:3080/', fetch })

  await controller.load()
  expect(controller.state.getSnapshot().authorizationDenied).toBe(true)

  body = {
    status: 'ready',
    policy: {
      fetchedAt: 1,
      policyVersion: 'v1',
      identity: { subject: 'user-1', name: 'Alice', email: 'alice@example.com', department: '研发中心', team: '平台组', roles: ['USER'], instance: 'dsh:instance-local' },
      organization: 'Nebula',
      models: [],
      defaultModel: 'm1',
      reasoningEffort: 'high',
      clientPolicy: { minVersion: '0.3.0', updateChannel: 'stable', telemetryEnabled: true, allowedPlatforms: ['macOS'], allowExternalEndpoints: false, diagnosticsUpload: true },
      update: null,
      quota: { monthlyTokens: 0, usedTokens: 0, monthlyCost: 0, usedCost: 0, overLimit: false, overLimitAction: 'ALLOW', degradeModel: '' },
      allowCustomModels: false,
      pluginIndexUrl: null,
      plugins: [],
      lastSeenAt: null,
      updateHistory: [],
    },
    compliance: { compliant: true, issues: [], platform: 'macOS', version: '0.3.0', minVersion: '0.3.0' },
    device: { id: 'device-1', name: 'macbook', platform: 'macOS', arch: 'arm64' },
    pluginStates: [],
    localUsage: { todayTokens: 0, monthTokens: 0, models: [], days: [], lastReportedAt: null },
  }
  status = 200

  await controller.load()

  expect(controller.state.getSnapshot()).toMatchObject({
    status: 'ready',
    authorizationDenied: false,
  })
})
