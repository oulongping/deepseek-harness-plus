const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

let stack: HTMLElement[] = []
let restoreFocus: HTMLElement | null = null
let syncScheduled = false

function currentDialogs(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('.modal, .drawer')].filter(
    (element) => element.isConnected,
  )
}

function topDialog(): HTMLElement | null {
  return currentDialogs().at(-1) ?? null
}

function focusableIn(dialog: HTMLElement): HTMLElement[] {
  return [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (element) => element.offsetParent !== null || element === document.activeElement,
  )
}

function initialFocus(dialog: HTMLElement): HTMLElement | undefined {
  return (
    dialog.querySelector<HTMLElement>(
      '.drawer-body input:not([disabled]), .drawer-body select:not([disabled]), .drawer-body textarea:not([disabled])',
    ) ?? focusableIn(dialog)[0]
  )
}

function syncDialog(): void {
  const dialogs = currentDialogs()
  stack = stack.filter((element) => element.isConnected && dialogs.includes(element))
  const top = dialogs.at(-1) ?? null
  const previousTop = stack.at(-1) ?? null
  if (top === previousTop) return
  if (top !== null && !stack.includes(top)) {
    if (stack.length === 0) {
      const active = document.activeElement
      if (active instanceof HTMLElement && !top.contains(active)) {
        restoreFocus = active
      }
    }
    stack.push(top)
    const target = initialFocus(top)
    if (target) target.focus()
    return
  }
  if (top === null) {
    if (restoreFocus?.isConnected) restoreFocus.focus()
    restoreFocus = null
    return
  }
  if (restoreFocus?.isConnected && top.contains(restoreFocus)) {
    restoreFocus.focus()
  } else {
    const active = document.activeElement
    if (!(active instanceof HTMLElement) || !top.contains(active)) {
      initialFocus(top)?.focus()
    }
  }
  restoreFocus = null
}

function scheduleSync(): void {
  if (syncScheduled) return
  syncScheduled = true
  requestAnimationFrame(() => {
    syncScheduled = false
    syncDialog()
  })
}

function onKeydown(event: KeyboardEvent): void {
  const dialog = topDialog()
  if (dialog === null) return
  if (event.key === 'Escape') {
    const close = dialog.querySelector<HTMLButtonElement>('.modal-close:not(:disabled)')
    if (close) {
      event.preventDefault()
      close.click()
    }
    return
  }
  if (event.key !== 'Tab') return
  const focusable = focusableIn(dialog)
  if (focusable.length === 0) {
    event.preventDefault()
    return
  }
  const first = focusable[0]!
  const last = focusable[focusable.length - 1]!
  const active = document.activeElement
  if (event.shiftKey) {
    if (active === first || !dialog.contains(active)) {
      event.preventDefault()
      last.focus()
    }
  } else if (active === last || !dialog.contains(active)) {
    event.preventDefault()
    first.focus()
  }
}

/**
 * Installs global Escape-to-close, Tab focus trapping, and focus restoration for `.modal` and
 * `.drawer` dialogs rendered by console views.
 */
export function installDialogHandling(): void {
  document.addEventListener('keydown', onKeydown)
  const observer = new MutationObserver(scheduleSync)
  observer.observe(document.body, { childList: true, subtree: true })
}
