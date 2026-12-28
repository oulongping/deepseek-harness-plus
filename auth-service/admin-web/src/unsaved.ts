import { onBeforeUnmount, onMounted, type Ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { confirmAction } from './confirm'

/**
 * Warns before the page unloads or the route changes while unsaved edits remain.
 *
 * @param dirty reactive flag that is true while the page holds unsaved changes
 */
export function useUnsavedChanges(dirty: Ref<boolean>): void {
  function onBeforeUnload(event: BeforeUnloadEvent): void {
    if (!dirty.value) return
    event.preventDefault()
    event.returnValue = ''
  }
  onMounted(() => window.addEventListener('beforeunload', onBeforeUnload))
  onBeforeUnmount(() => window.removeEventListener('beforeunload', onBeforeUnload))
  onBeforeRouteLeave(async () => {
    if (!dirty.value) return true
    return confirmAction({
      title: '放弃未保存的修改？',
      message: '当前页面有尚未保存的修改，离开后这些修改会丢失。',
      confirmText: '离开',
      danger: true,
    })
  })
}
