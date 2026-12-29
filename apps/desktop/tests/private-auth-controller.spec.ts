/** Desktop private sign-in controller behavior during sign-out and recovery. */
import { afterEach, expect, it, vi } from 'vitest'
import { DESKTOP_IPC } from '../src/ipc.ts'
import { DesktopPrivateAuthController } from '../src/private-auth-controller.ts'

const electron = vi.hoisted(() => ({
  cookiesGet: vi.fn(async () => [] as { name: string; value: string }[]),
  cookiesRemove: vi.fn(async () => {}),
  sessionFetch: vi.fn(async () => new Response(null, { status: 204 })),
}))
vi.mock('electron', () => ({
  session: {
    defaultSession: {
      cookies: { get: electron.cookiesGet, remove: electron.cookiesRemove },
      fetch: electron.sessionFetch,
    },
  },
}))
const openWindow = vi.hoisted(() => vi.fn())
vi.mock('../src/private-auth-window.ts', () => ({ openDesktopPrivateAuthWindow: openWindow }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('switches to the Desktop credential before logout and ignores 401 recovery while signing out', async () => {
  const logout = Promise.withResolvers<Response>()
  const fetch = vi.fn(() => logout.promise)
  vi.stubGlobal('fetch', fetch)
  let hostCookie: string | undefined = 'session=enterprise'
  const send = vi.fn()
  const setHostCookie = vi.fn((cookie: string | undefined) => { hostCookie = cookie })
  const controller = new DesktopPrivateAuthController({
    auth: { origin: 'http://localhost:3090', issuer: 'http://localhost:8080' },
    getMainWindow: () => ({ isDestroyed: () => false, webContents: { send } }) as never,
    getWelcomeWindow: () => undefined,
    setWelcomeWindow: vi.fn(),
    isQuitting: () => false,
    isRecoveryActive: () => false,
    isEnteredWorkspace: () => true,
    getHostUrl: () => 'http://localhost:3090',
    getHostCookie: () => hostCookie,
    setHostCookie,
    getDesktopCookie: () => 'session=desktop',
    resetNavigation: vi.fn(),
    enterWorkspace: vi.fn(async () => {}),
    welcomeTitle: () => 'DeepSeek Harness Plus',
    destroyMainWindow: vi.fn(),
    quit: vi.fn(),
  })

  const signingOut = controller.signOut()
  expect(setHostCookie).toHaveBeenCalledWith('session=desktop')
  expect(hostCookie).toBe('session=desktop')
  expect(fetch).toHaveBeenCalledWith('http://localhost:3090/auth/logout', expect.objectContaining({
    method: 'POST',
    headers: { cookie: 'session=enterprise' },
  }))

  await controller.recover()
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(openWindow).not.toHaveBeenCalled()

  logout.resolve(new Response(null, { status: 204 }))
  await signingOut
  expect(send).toHaveBeenCalledWith(DESKTOP_IPC.privateAuthSignedOut)
  expect(electron.cookiesGet).toHaveBeenCalledWith({ url: 'http://localhost:3090' })
})
