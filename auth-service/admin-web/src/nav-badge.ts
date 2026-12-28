import { ref } from 'vue'
import { fetchPlugins } from './api'

/** Number of plugin catalog entries waiting for review, shown on the navigation badge. */
export const pendingPlugins = ref(0)

/** Reloads the pending-review badge; failures keep the last known count. */
export async function refreshPendingPlugins(): Promise<void> {
  try {
    const response = await fetchPlugins({ size: 1 })
    pendingPlugins.value = response.counts.REVIEW
  } catch {
    // The shell keeps the last known badge count when the plugin list is unavailable.
  }
}
