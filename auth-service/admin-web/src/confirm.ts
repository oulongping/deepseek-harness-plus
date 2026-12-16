import { reactive } from 'vue'

/** Options for opening the global confirmation dialog. */
export interface ConfirmOptions {
  /** Dialog heading; defaults to 请确认. */
  title?: string
  /** Body text describing the action and its consequences. */
  message: string
  /** Confirm button label; defaults to 确定. */
  confirmText?: string
  /** Cancel button label; defaults to 取消. */
  cancelText?: string
  /** Render the confirm action as destructive and focus cancel by default. */
  danger?: boolean
}

/** Reactive state rendered by the global ConfirmDialog component. */
export interface ConfirmDialogState {
  open: boolean
  title: string
  message: string
  confirmText: string
  cancelText: string
  danger: boolean
}

const state = reactive<ConfirmDialogState>({
  open: false,
  title: '',
  message: '',
  confirmText: '',
  cancelText: '',
  danger: false,
})

let pending: ((confirmed: boolean) => void) | null = null

/**
 * Returns the shared confirm dialog state.
 * @returns The reactive confirm dialog state.
 */
export function confirmDialogState(): ConfirmDialogState {
  return state
}

/**
 * Opens the global confirmation dialog and resolves with the user's choice.
 * @param options Dialog title, message, button labels, and tone.
 * @returns True when confirmed, false when cancelled or dismissed.
 */
export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  pending?.(false)
  state.title = options.title ?? '请确认'
  state.message = options.message
  state.confirmText = options.confirmText ?? '确定'
  state.cancelText = options.cancelText ?? '取消'
  state.danger = options.danger ?? false
  state.open = true
  return new Promise<boolean>((resolve) => {
    pending = resolve
  })
}

/**
 * Closes the dialog and settles its pending promise.
 * @param confirmed Whether the user confirmed the action.
 */
export function settleConfirm(confirmed: boolean): void {
  if (!state.open) return
  const resolve = pending
  pending = null
  state.open = false
  resolve?.(confirmed)
}
