/**
 * Sidebar account launcher of a private deployment: the signed-in enterprise
 * identity, the settings pages, and the deployment sign-out action. It fills
 * the seat the official account plugin leaves unused in a private profile.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/client/EnterpriseAccountMenu
 */
import { useCallback, useState, type ReactNode } from 'react'
import {
  ICON_REGULAR_STROKE, IconDownloadOutlineRegular, IconSettingsOutlineRegular, IconUserOutlineRegular, Menu, Toast,
  Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { EnterprisePolicyState } from './policy-controller.ts'
import { updateAvailable } from './presentation.ts'
import css from './EnterpriseAccountMenu.module.css'

/** Injected policy state and the deployment sign-out action. */
export interface EnterpriseAccountMenuInjected {
  hooks: {
    /** Latest deployment policy read; its identity names the signed-in account. */
    policy: HostObservable<EnterprisePolicyState>
    /** Whether the shell already shows its own update status next to the launcher. */
    shellUpdateActive: HostObservable<boolean>
  }
  /**
   * Start deployment sign-in through the Desktop bridge or Host login route.
   * @returns fulfillment after the sign-in request settles.
   */
  signIn: () => Promise<void>
  /**
   * End the deployment session and open the signed-out page.
   * @returns fulfillment after the sign-out request settles.
   */
  signOut: () => Promise<void>
  /** Open the Desktop updater; absent in browser deployments and older shells. */
  openUpdate?: () => void
}

/** Composed sidebar launcher props. */
export type EnterpriseAccountMenuProps =
  PropsRuntime<'settings.launcher'>
  & PropsLocale<'settings.enterprise'>
  & InjectFace<EnterpriseAccountMenuInjected>

/** @returns the decorative sign-out glyph. */
function SignOutIcon() {
  return <svg width="14" height="14" viewBox="-.5 -.5 17 17" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" strokeWidth={ICON_REGULAR_STROKE}>
    <path vectorEffect="non-scaling-stroke" d="M5.5 1.5H3C2.17 1.5 1.5 2.17 1.5 3V13C1.5 13.83 2.17 14.5 3 14.5H5.5M5 8H14.5M10.5 4L14.5 8L10.5 12" stroke="currentColor" strokeLinejoin="round" />
  </svg>
}

/**
 * Render the enterprise account launcher and its menu.
 * @param props - sidebar geometry, settings navigation, localized copy, policy state, and authentication actions.
 * @returns the account trigger, its menu, and failed authentication notices.
 */
export function EnterpriseAccountMenu({
  wide, openSettings, settingsShortcut, usePolicy, useShellUpdateActive, signIn, signOut, openUpdate, t,
}: EnterpriseAccountMenuProps): ReactNode {
  const state = usePolicy(snapshot => snapshot)
  const shellUpdateActive = useShellUpdateActive(active => active)
  const policy = state.policy
  const signedIn = policy !== undefined
  const showSignIn = !signedIn && state.status === 'unavailable'
  const identity = policy?.identity
  const name = identity?.name || identity?.email || t('account')
  const initial = Array.from(name)[0]
  const update = policy?.update ?? null
  const installed = state.compliance?.version ?? ''
  const rollback = update?.allowDowngrade === true
  const showsUpdate = wide && openUpdate !== undefined && !shellUpdateActive && updateAvailable(update, installed)
  const [open, setOpen] = useState(false)
  const [signOutFailed, setSignOutFailed] = useState(false)
  const [signInFailed, setSignInFailed] = useState(false)
  const [signingIn, setSigningIn] = useState(false)
  const beginSignIn = (): void => {
    setSignInFailed(false)
    setSigningIn(true)
    void signIn().catch(() => { setSignInFailed(true) }).finally(() => { setSigningIn(false) })
  }
  const dismissSignInFailed = useCallback((): void => { setSignInFailed(false) }, [])
  const dismissSignOutFailed = useCallback((): void => { setSignOutFailed(false) }, [])
  const closeMenu = useCallback((): void => { setOpen(false) }, [])
  const select = useCallback((id: string): void => {
    setOpen(false)
    if (id === 'settings') openSettings()
    else if (id === 'account') openSettings('account-device')
    else void signOut().catch(() => { setSignOutFailed(true) })
  }, [openSettings, signOut])
  // Without a readable identity the launcher is the sign-in action; an account
  // menu there would duplicate the same empty identity row.
  if (showSignIn) return <div className={css.root} data-inset={wide}>
    {signInFailed && <Toast text={t('signInFailed')} onDone={dismissSignInFailed} />}
    <Tooltip label={t('signIn')} delayMs={500} disabled={wide}>
      <button type="button" className={css.trigger} data-signed-out="true" data-collapsed={!wide}
        aria-label={t('signIn')} disabled={signingIn} onClick={beginSignIn}>
        <IconUserOutlineRegular size={16} />
        {wide && <span className={css.label}>{t('signIn')}</span>}
      </button>
    </Tooltip>
  </div>
  return <div className={css.root} data-inset={wide}>
    {signOutFailed && <Toast text={t('signOutFailed')} onDone={dismissSignOutFailed} />}
    <div className={css.row}>
      <Menu open={open} side="top" portal autoFocus className={css.anchor}
        anchor={<button type="button" className={css.trigger} data-collapsed={!wide} data-signed-out={!signedIn} aria-label={t('menu')}
          aria-haspopup="menu" aria-expanded={open} onClick={() => { setOpen(value => !value) }}>
          <span className={css.avatar} aria-hidden="true">
            {identity === undefined ? <IconUserOutlineRegular size={14} /> : initial}
          </span>
          {wide && <span className={css.label}>{name}</span>}
        </button>}
        items={[
          { id: 'settings', label: t('settings'), icon: <IconSettingsOutlineRegular size={14} />,
            ...(settingsShortcut === undefined ? {} : { shortcut: settingsShortcut }) },
          { id: 'account', label: t('account'), icon: <IconUserOutlineRegular size={14} /> },
          { id: 'signout', label: t('signOut'), icon: <SignOutIcon /> },
        ]}
        onClose={closeMenu}
        onSelect={select} />
      {showsUpdate && update !== null && (
        <Tooltip label={t(rollback ? 'rollbackButtonDetail' : 'updateButtonDetail', { version: update.version })} side="top">
          <button type="button" className={css.updateButton} aria-label={t(rollback ? 'rollbackButtonDetail' : 'updateButtonDetail', { version: update.version })}
            onClick={openUpdate}>
            <IconDownloadOutlineRegular size={14} />
            <span>{t(rollback ? 'rollbackButton' : 'updateButton')}</span>
          </button>
        </Tooltip>
      )}
    </div>
  </div>
}
