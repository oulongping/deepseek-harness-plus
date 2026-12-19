/** Private-deployment sign-in window hosted by the Desktop shell. */
import { BrowserWindow, session } from 'electron'
import {
  privateAuthCookieHeader,
  validatePrivateAuthSession,
  type DesktopPrivateAuth,
} from './private-auth.ts'

/** Shell state and callbacks the sign-in window uses while the flow runs. */
export interface DesktopPrivateAuthWindowOptions {
  /** Deployment origin and optional issuer origin resolved from the profile. */
  readonly auth: DesktopPrivateAuth
  /** Localized window title from the shell dictionary. */
  readonly title: string
  /** Whether the application is quitting and must stop settling or showing windows. */
  readonly isQuitting: () => boolean
  /** Whether the workspace document is already open behind the sign-in window. */
  readonly isWorkspaceOpen: () => boolean
  /**
   * Accept a verified deployment session cookie and bring the workspace forward.
   * @param cookie - Cookie header verified against the Host current-user route.
   * @param window - The sign-in window that settled.
   * @returns completion of the workspace admission.
   */
  readonly onSessionAccepted: (cookie: string, window: BrowserWindow) => Promise<void>
  /** Report that the person closed the window without completing sign-in. */
  readonly onClosedWithoutSession: () => void
}

/**
 * Open the deployment OIDC sign-in window and settle once the Host accepts its session cookie.
 * @param options - Shell state and callbacks for the sign-in flow.
 * @returns the created sign-in window.
 */
export function openDesktopPrivateAuthWindow(options: DesktopPrivateAuthWindowOptions): BrowserWindow {
  const { auth, isQuitting } = options
  const origin = auth.origin
  const window = new BrowserWindow({
    width: 520,
    height: 720,
    useContentSize: true,
    center: true,
    resizable: true,
    maximizable: false,
    fullscreenable: false,
    show: false,
    title: options.title,
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true },
  })
  let settled = false
  const isSettled = (): boolean => settled
  const settle = async (attempt = 0): Promise<void> => {
    if (settled || isQuitting() || window.isDestroyed()) return
    const cookie = privateAuthCookieHeader(await session.defaultSession.cookies.get({ url: origin }))
    if (cookie !== undefined && await validatePrivateAuthSession(origin, cookie)) {
      if (isSettled() || isQuitting() || window.isDestroyed()) return
      settled = true
      await options.onSessionAccepted(cookie, window)
      return
    }
    if (attempt < 5) {
      setTimeout(() => { void settle(attempt + 1) }, 200)
    }
  }
  window.once('closed', () => {
    if (!settled && options.isWorkspaceOpen() && !isQuitting()) options.onClosedWithoutSession()
  })
  window.webContents.on('did-navigate', (_event, url) => {
    const destination = new URL(url)
    if (destination.origin === origin && (destination.pathname === '/' || destination.pathname === '/index.html')) {
      void settle()
    }
  })
  window.webContents.on('did-finish-load', () => {
    if (window.isDestroyed() || settled || isQuitting()) return
    const current = new URL(window.webContents.getURL())
    // The post-callback application document is a transient step; never show it.
    if (current.origin === origin && (current.pathname === '/' || current.pathname === '/index.html')) return
    window.show()
    window.focus()
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event, url) => {
    const destination = new URL(url)
    if (destination.protocol !== 'http:' && destination.protocol !== 'https:') event.preventDefault()
  })
  // An explicit sign-in must always reach the issuer; a restored cookie may still answer
  // /auth/me even when its upstream access token is no longer accepted.
  const loginUrl = new URL('/auth/login', origin)
  loginUrl.searchParams.set('force', '1')
  window.loadURL(loginUrl.href).catch((error: unknown) => {
    console.error('desktop private auth: sign-in page failed to load', error)
  })
  return window
}
