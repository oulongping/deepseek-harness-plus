/** Shell-side private sign-in lifecycle: recovery, sign-out, and the OIDC window. */
import { session, type BrowserWindow } from 'electron'
import { DESKTOP_IPC } from './ipc.ts'
import {
  privateAuthCookieHeader,
  shouldFallbackPrivateAuthSession,
  signOutDesktopPrivateAuth,
  validatePrivateAuthSession,
  type DesktopPrivateAuth,
} from './private-auth.ts'
import { openDesktopPrivateAuthWindow } from './private-auth-window.ts'

/** Shell state and callbacks the private sign-in controller reads while it runs. */
export interface DesktopPrivateAuthControllerOptions {
  /** Deployment origin and optional issuer origin resolved from the profile. */
  readonly auth: DesktopPrivateAuth
  /** Current main window, or undefined before it is created. */
  readonly getMainWindow: () => BrowserWindow | undefined
  /** Current welcome or sign-in window, or undefined when none is open. */
  readonly getWelcomeWindow: () => BrowserWindow | undefined
  /** Replace the shell's welcome or sign-in window reference. */
  readonly setWelcomeWindow: (window: BrowserWindow | undefined) => void
  /** Whether the application is quitting. */
  readonly isQuitting: () => boolean
  /** Whether fatal recovery currently owns the shell. */
  readonly isRecoveryActive: () => boolean
  /** Whether the workspace document has been entered. */
  readonly isEnteredWorkspace: () => boolean
  /** Current Host origin, or undefined while the Host is stopped. */
  readonly getHostUrl: () => string | undefined
  /** Cookie header currently forwarded to the Host. */
  readonly getHostCookie: () => string | undefined
  /** Replace the cookie header forwarded to the Host. */
  readonly setHostCookie: (cookie: string | undefined) => void
  /** Desktop credential admitting the local shell before enterprise sign-in. */
  readonly getDesktopCookie: () => string | undefined
  /** Drop the cached document navigation before reloading with a new credential. */
  readonly resetNavigation: () => void
  /** Enter the workspace document with the current Host cookie. */
  readonly enterWorkspace: () => Promise<void>
  /** Localized title for the sign-in window. */
  readonly welcomeTitle: () => string
  /** Destroy the unused main window on macOS after the sign-in window closes. */
  readonly destroyMainWindow: () => void
  /** Quit the application after the sign-in window closes outside macOS. */
  readonly quit: () => void
}

/** Private sign-in lifecycle bound to the desktop shell's windows and Host cookie. */
export class DesktopPrivateAuthController {
  private readonly options: DesktopPrivateAuthControllerOptions
  private openingWelcome: Promise<void> | undefined
  private recovery: Promise<void> | undefined
  private signingOut = false

  /**
   * @param options - shell state and callbacks the controller reads.
   */
  constructor(options: DesktopPrivateAuthControllerOptions) {
    this.options = options
  }

  /**
   * @param signedIn - whether the workspace document now holds an accepted session.
   */
  notifySettled(signedIn: boolean): void {
    const window = this.options.getMainWindow()
    if (window === undefined || window.isDestroyed()) return
    window.webContents.send(DESKTOP_IPC.privateAuthSettled, signedIn)
  }

  /** Tell the workspace document that its enterprise session was cleared. */
  notifySignedOut(): void {
    const window = this.options.getMainWindow()
    if (window === undefined || window.isDestroyed()) return
    window.webContents.send(DESKTOP_IPC.privateAuthSignedOut)
  }

  /**
   * Open the deployment sign-in window, or focus the existing one.
   * @returns completion of the window creation step.
   */
  show(): Promise<void> {
    if (this.options.isQuitting()) return Promise.resolve()
    const existing = this.options.getWelcomeWindow()
    if (existing !== undefined && !existing.isDestroyed()) {
      existing.show()
      existing.focus()
      return Promise.resolve()
    }
    this.openingWelcome ??= Promise.resolve().then(() => {
      const window = openDesktopPrivateAuthWindow({
        auth: this.options.auth,
        title: this.options.welcomeTitle(),
        isQuitting: this.options.isQuitting,
        isWorkspaceOpen: this.options.isEnteredWorkspace,
        onSessionAccepted: async (cookie, settledWindow) => {
          this.options.setHostCookie(cookie)
          if (this.options.isEnteredWorkspace()) {
            // The open workspace keeps its document: the replacement credential admits new
            // requests, and the composer resumes the message its sign-in gate held.
            this.notifySettled(true)
            if (!settledWindow.isDestroyed()) settledWindow.close()
            if (!this.options.isQuitting()) {
              const main = this.options.getMainWindow()
              main?.show()
              main?.focus()
            }
            return
          }
          // The document loaded before sign-in cannot reconnect; navigate again with the session Cookie.
          this.options.resetNavigation()
          await this.options.enterWorkspace()
        },
        onClosedWithoutSession: () => { this.notifySettled(false) },
      })
      this.options.setWelcomeWindow(window)
      window.once('closed', () => {
        if (this.options.getWelcomeWindow() === window) this.options.setWelcomeWindow(undefined)
        if (this.options.isQuitting() || this.options.isRecoveryActive()) return
        if (this.options.isEnteredWorkspace()) {
          void this.restoreWorkspace().catch((error: unknown) => { console.error(error) })
          return
        }
        if (process.platform === 'darwin') this.options.destroyMainWindow()
        else this.options.quit()
      })
      if (!this.options.isEnteredWorkspace()) this.options.getMainWindow()?.hide()
    }).finally(() => { this.openingWelcome = undefined })
    return this.openingWelcome
  }

  /**
   * Replace a rejected enterprise cookie with the desktop credential and ask for sign-in.
   * @returns completion of the recovery probe.
   */
  recover(): Promise<void> {
    if (this.signingOut) return Promise.resolve()
    const desktopCookie = this.options.getDesktopCookie()
    const hostCookie = this.options.getHostCookie()
    if (desktopCookie === undefined || hostCookie === undefined
      || hostCookie === desktopCookie || !this.workspaceActive()) return Promise.resolve()
    const currentCookie = hostCookie
    this.recovery ??= (async () => {
      if (!await shouldFallbackPrivateAuthSession(this.options.auth.origin, currentCookie, desktopCookie)) return
      if (!this.workspaceActive() || this.options.getHostCookie() !== currentCookie) return
      this.options.setHostCookie(desktopCookie)
      this.notifySignedOut()
      await this.show()
    })().catch((error: unknown) => {
      console.error('desktop private auth: session recovery failed', error)
    }).finally(() => {
      this.recovery = undefined
    })
    return this.recovery
  }

  /**
   * Restore the best available credential after the sign-in window closes over a workspace.
   * @returns completion of the session probe and navigation reset.
   */
  async restoreWorkspace(): Promise<void> {
    const desktopCookie = this.options.getDesktopCookie()
    if (desktopCookie === undefined || !this.workspaceActive()) return
    const cookies = await session.defaultSession.cookies.get({ url: this.options.auth.origin })
    const enterpriseCookie = privateAuthCookieHeader(cookies)
    const liveEnterprise = enterpriseCookie !== undefined
      && await validatePrivateAuthSession(this.options.auth.origin, enterpriseCookie)
    if (!this.workspaceActive()) return
    const nextCookie = liveEnterprise ? enterpriseCookie : desktopCookie
    if (nextCookie === this.options.getHostCookie()) return
    this.options.setHostCookie(nextCookie)
    // The existing document holds streams admitted by the previous credential.
    this.options.resetNavigation()
    await this.options.enterWorkspace()
  }

  /**
   * End the deployment session and fall back to the desktop credential.
   * @returns completion of the logout requests and local cookie cleanup.
   */
  async signOut(): Promise<void> {
    if (this.signingOut) return
    this.signingOut = true
    const hostCookie = this.options.getHostCookie()
    // The Host logout removes its own session before this call resolves. Move the
    // rendered workspace onto the Desktop credential first so concurrent requests
    // get an admitted response instead of a 401 that would recover and open a
    // sign-in window while the issuer session is being invalidated.
    this.options.setHostCookie(this.options.getDesktopCookie())
    try {
      await signOutDesktopPrivateAuth({
        auth: this.options.auth,
        hostUrl: this.options.getHostUrl(),
        hostCookie,
        send: (input, init) => fetch(input, init),
        sendInSession: (input, init) => session.defaultSession.fetch(input, init),
        cookiesFor: origin => session.defaultSession.cookies.get({ url: origin }),
        removeCookie: (origin, name) => session.defaultSession.cookies.remove(origin, name),
        warn: (message, error) => { console.warn(message, error) },
      })
    } finally {
      this.signingOut = false
      this.options.setHostCookie(this.options.getDesktopCookie())
      this.notifySignedOut()
    }
  }

  /** @returns whether the open workspace can still receive private-auth recovery. */
  private workspaceActive(): boolean {
    return this.options.isEnteredWorkspace()
      && !this.options.isQuitting()
      && !this.options.isRecoveryActive()
  }
}
