import { createApp, type Directive } from 'vue'
import App from './App.vue'
import router from './router'
import './styles.css'
import './console.css'
import { installDialogHandling } from './dialogs'
import { locale } from './i18n'

document.documentElement.lang = locale.value === 'en' ? 'en' : 'zh-CN'

function applyTableLabels(table: HTMLTableElement): void {
  table.classList.add('data-table', 'responsive-cards')
  if (table.parentElement?.classList.contains('table-wrap') && !table.parentElement.hasAttribute('tabindex')) {
    table.parentElement.tabIndex = 0
  }
  const labels = [...table.tHead?.rows[0]?.cells ?? []].map((cell) => cell.textContent?.trim() ?? '')
  for (const row of table.tBodies[0]?.rows ?? []) {
    for (const [index, cell] of [...row.cells].entries()) {
      if (cell.colSpan > 1) {
        cell.removeAttribute('data-label')
        continue
      }
      if (labels[index]) cell.dataset.label = labels[index]
    }
  }
}

const tableLabels: Directive<HTMLTableElement> = {
  mounted: applyTableLabels,
  updated: applyTableLabels,
}

installDialogHandling()

createApp(App).directive('table-labels', tableLabels).use(router).mount('#app')
