<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { confirmDialogState, settleConfirm } from '../confirm'

const state = confirmDialogState()
const cancelButton = ref<HTMLButtonElement | null>(null)
const confirmButton = ref<HTMLButtonElement | null>(null)
let restoreFocus: HTMLElement | null = null

watch(
  () => state.open,
  async (open) => {
    if (open) {
      restoreFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
      await nextTick()
      if (state.danger) cancelButton.value?.focus()
      else confirmButton.value?.focus()
      return
    }
    restoreFocus?.focus()
    restoreFocus = null
  },
)
</script>

<template>
  <Teleport to="body">
    <div
      v-if="state.open"
      class="modal-backdrop confirm-backdrop"
      @click.self="settleConfirm(false)"
    >
      <div
        class="modal modal-sm confirm-modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-message"
      >
        <header class="modal-header">
          <div class="confirm-heading">
            <span class="confirm-icon" :class="state.danger ? 'bad' : 'info'" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M12 8v5" />
                <path d="M12 16.5v.01" />
                <circle cx="12" cy="12" r="9" />
              </svg>
            </span>
            <h2 id="confirm-dialog-title">{{ state.title }}</h2>
          </div>
          <button
            type="button"
            class="modal-close"
            aria-label="关闭"
            @click="settleConfirm(false)"
          >×</button>
        </header>
        <div class="modal-body">
          <p id="confirm-dialog-message" class="confirm-message">{{ state.message }}</p>
        </div>
        <footer class="modal-footer">
          <button
            ref="cancelButton"
            type="button"
            class="btn"
            @click="settleConfirm(false)"
          >{{ state.cancelText }}</button>
          <button
            ref="confirmButton"
            type="button"
            class="btn"
            :class="state.danger ? 'btn-danger-solid' : 'btn-primary'"
            @click="settleConfirm(true)"
          >{{ state.confirmText }}</button>
        </footer>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.confirm-backdrop {
  z-index: 100;
}

.confirm-heading {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.confirm-heading h2 {
  overflow-wrap: anywhere;
}

.confirm-icon {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 28px;
  height: 28px;
  border-radius: 50%;
}

.confirm-icon.bad {
  background: var(--bad-soft);
  color: var(--bad);
}

.confirm-icon.info {
  background: var(--brand-soft);
  color: var(--brand);
}

.confirm-icon svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.confirm-message {
  margin: 0;
  color: var(--ink-2);
  font-size: 13px;
  line-height: 1.65;
  overflow-wrap: anywhere;
  white-space: pre-line;
}
</style>
