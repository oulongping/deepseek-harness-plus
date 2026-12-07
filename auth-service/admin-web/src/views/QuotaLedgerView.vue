<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import {
  exportQuotaLedger,
  fetchQuotaLedger,
  type QuotaLedgerResponse,
} from '../api'
const PAGE_SIZE = 40

const month = ref(new Date().toISOString().slice(0, 7))
const ledger = ref<QuotaLedgerResponse | null>(null)
const loading = ref(false)
const exporting = ref(false)
const error = ref('')
const notice = ref('')
const search = ref('')
const modelFilter = ref('all')
const metric = ref<'tokens' | 'cost'>('tokens')
const page = ref(1)
let noticeTimer: ReturnType<typeof setTimeout> | undefined

const monthLabel = computed(() => {
  const [year, value] = month.value.split('-').map(Number)
  if (!year || !value) return month.value
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, value - 1, 1)))
})

function exactNumber(value: number): string {
  return new Intl.NumberFormat('zh-CN').format(value)
}

function tokens(value: number): string {
  if (!Number.isFinite(value)) return '—'
  if (Math.abs(value) >= 100_000_000) {
    return `${new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 }).format(value / 100_000_000)} 亿`
  }
  if (Math.abs(value) >= 10_000) {
    return `${new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 }).format(value / 10_000)} 万`
  }
  return exactNumber(value)
}

function cost(value: number, maximumFractionDigits = 4): string {
  return new Intl.NumberFormat('zh-CN', {
    style: 'currency',
    currency: 'CNY',
    minimumFractionDigits: 2,
    maximumFractionDigits,
  }).format(Number.isFinite(value) ? value : 0)
}

function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

function notify(message: string): void {
  notice.value = message
  if (noticeTimer) clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => {
    notice.value = ''
  }, 4000)
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    ledger.value = await fetchQuotaLedger(month.value)
    month.value = ledger.value.month
    page.value = 1
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    loading.value = false
  }
}

async function exportCsv(): Promise<void> {
  if (exporting.value) return
  exporting.value = true
  error.value = ''
  try {
    const blob = await exportQuotaLedger(month.value)
    download(blob, `quota-ledger-${month.value}.csv`)
    notify(`${monthLabel}完整流水已导出`)
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    exporting.value = false
  }
}

const modelOptions = computed(() => {
  const models = new Set((ledger.value?.rows ?? []).map((row) => row.model))
  return [...models].sort((left, right) => left.localeCompare(right))
})

const filteredRows = computed(() => {
  const needle = search.value.trim().toLocaleLowerCase('zh-CN')
  return (ledger.value?.rows ?? []).filter((row) => {
    if (modelFilter.value !== 'all' && row.model !== modelFilter.value) return false
    if (needle === '') return true
    return [row.displayName, row.username, row.model]
      .some((value) => value.toLocaleLowerCase('zh-CN').includes(needle))
  })
})

const pageCount = computed(() => Math.max(1, Math.ceil(filteredRows.value.length / PAGE_SIZE)))
const pagedRows = computed(() => {
  const start = (page.value - 1) * PAGE_SIZE
  return filteredRows.value.slice(start, start + PAGE_SIZE)
})
const rangeStart = computed(() => (filteredRows.value.length === 0 ? 0 : (page.value - 1) * PAGE_SIZE + 1))
const rangeEnd = computed(() => Math.min(page.value * PAGE_SIZE, filteredRows.value.length))

watch([search, modelFilter], () => {
  page.value = 1
})

watch(pageCount, (count) => {
  if (page.value > count) page.value = count
})

const totals = computed(() => {
  const rows = ledger.value?.rows ?? []
  return {
    tokens: rows.reduce((sum, row) => sum + row.tokens, 0),
    cost: rows.reduce((sum, row) => sum + row.cost, 0),
    requests: rows.reduce((sum, row) => sum + row.requests, 0),
    members: new Set(rows.map((row) => row.userId)).size,
    input: rows.reduce((sum, row) => sum + row.inputTokens, 0),
    output: rows.reduce((sum, row) => sum + row.outputTokens, 0),
  }
})

interface DayTotal {
  date: string
  tokens: number
  cost: number
  requests: number
}

const days = computed<DayTotal[]>(() => {
  const map = new Map<string, DayTotal>()
  for (const row of ledger.value?.rows ?? []) {
    const day = map.get(row.date) ?? { date: row.date, tokens: 0, cost: 0, requests: 0 }
    day.tokens += row.tokens
    day.cost += row.cost
    day.requests += row.requests
    map.set(row.date, day)
  }
  return [...map.values()].sort((left, right) => left.date.localeCompare(right.date))
})

const maxDayValue = computed(() => {
  const values = days.value.map((day) => (metric.value === 'tokens' ? day.tokens : day.cost))
  return Math.max(1, ...values)
})

function dayHeight(day: DayTotal): string {
  const value = metric.value === 'tokens' ? day.tokens : day.cost
  return `${Math.max(value > 0 ? 3 : 0, (value / maxDayValue.value) * 100)}%`
}

function dayValue(day: DayTotal): string {
  return metric.value === 'tokens' ? exactNumber(day.tokens) : cost(day.cost)
}

function dayTitle(day: DayTotal): string {
  return `${day.date}\n${exactNumber(day.tokens)} tokens\n${cost(day.cost)} · ${day.requests} 次请求`
}

const chartLabelIndexes = computed(() => {
  const count = days.value.length
  if (count <= 8) return new Set(days.value.map((day) => day.date))
  const indexes = new Set<number>([0, count - 1])
  for (let index = 1; index < 5; index++) indexes.add(Math.round(((count - 1) * index) / 5))
  return new Set([...indexes].map((index) => days.value[index]?.date ?? ''))
})

const hasFilters = computed(() => search.value.trim() !== '' || modelFilter.value !== 'all')

function clearFilters(): void {
  search.value = ''
  modelFilter.value = 'all'
}

onMounted(load)
onBeforeUnmount(() => {
  if (noticeTimer) clearTimeout(noticeTimer)
})
</script>

<template>
  <section class="ledger-page">
    <div class="page-head">
      <div>
        <RouterLink to="/quota" class="back-link">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
          返回额度与计费
        </RouterLink>
        <h1 class="page-title ledger-title">额度流水</h1>
        <p class="page-sub">按日期、成员与模型核对每月 Token、请求和成本明细。</p>
      </div>
      <div class="page-actions">
        <label class="month-field">
          <span>账期</span>
          <input v-model="month" type="month" aria-label="流水账期" @change="load" />
        </label>
        <button type="button" class="btn" :disabled="loading" @click="load">
          {{ loading ? '查询中…' : '刷新' }}
        </button>
        <button type="button" class="btn btn-primary" :disabled="exporting || !ledger?.rows.length" @click="exportCsv">
          {{ exporting ? '导出中…' : '导出整月 CSV' }}
        </button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <Transition name="notice">
      <div v-if="notice" class="success-toast" role="status">
        <span class="toast-check">✓</span>
        <span>{{ notice }}</span>
        <button type="button" aria-label="关闭提示" @click="notice = ''">×</button>
      </div>
    </Transition>

    <div v-if="loading && !ledger" class="panel loading-panel">
      <span class="spinner" aria-hidden="true" />
      <span>正在读取 {{ monthLabel }}流水…</span>
    </div>

    <template v-else-if="ledger">
      <div class="period-line">
        <strong>{{ monthLabel }}</strong>
        <span>{{ ledger.rows.length }} 条日 / 成员 / 模型汇总记录</span>
        <span class="utc-note">按 UTC 自然月统计</span>
      </div>

      <div class="metric-grid">
        <article class="metric-card">
          <span class="metric-label">Token 总量</span>
          <strong class="metric-value" :title="exactNumber(totals.tokens)">{{ tokens(totals.tokens) }}</strong>
          <span class="metric-foot">输入 {{ tokens(totals.input) }} · 输出 {{ tokens(totals.output) }}</span>
        </article>
        <article class="metric-card">
          <span class="metric-label">模型成本</span>
          <strong class="metric-value">{{ cost(totals.cost) }}</strong>
          <span class="metric-foot">按模型配置单价与上报用量计算</span>
        </article>
        <article class="metric-card">
          <span class="metric-label">请求数</span>
          <strong class="metric-value">{{ tokens(totals.requests) }}</strong>
          <span class="metric-foot">{{ days.length }} 天有模型调用</span>
        </article>
        <article class="metric-card">
          <span class="metric-label">使用成员</span>
          <strong class="metric-value">{{ totals.members }}<small>人</small></strong>
          <span class="metric-foot">{{ modelOptions.length }} 个模型产生用量</span>
        </article>
      </div>

      <div class="panel trend-panel">
        <div class="panel-head">
          <div>
            <div class="panel-title">每日用量</div>
            <div class="panel-sub">{{ monthLabel }} · 按日汇总全部成员</div>
          </div>
          <div class="metric-switch" role="group" aria-label="趋势指标">
            <button type="button" :class="{ active: metric === 'tokens' }" @click="metric = 'tokens'">Token</button>
            <button type="button" :class="{ active: metric === 'cost' }" @click="metric = 'cost'">成本</button>
          </div>
        </div>
        <div class="panel-body chart-body">
          <div v-if="days.length === 0" class="empty-state">该月暂无用量记录</div>
          <div v-else class="bar-chart" role="img" :aria-label="`${monthLabel}每日${metric === 'tokens' ? 'Token' : '成本'}趋势`">
            <div v-for="day in days" :key="day.date" class="bar-column">
              <div class="bar-plot" :title="dayTitle(day)">
                <span class="bar-value">{{ dayValue(day) }}</span>
                <span class="bar-fill" :style="{ height: dayHeight(day) }" />
              </div>
              <span class="bar-label">{{ chartLabelIndexes.has(day.date) ? day.date.slice(8) : '' }}</span>
            </div>
          </div>
        </div>
      </div>

      <div class="panel ledger-table-panel">
        <div class="ledger-toolbar">
          <div class="ledger-title-group">
            <div class="panel-title">使用明细</div>
            <span class="record-count">{{ filteredRows.length }} 条</span>
          </div>
          <div class="ledger-filters">
            <label class="search-field">
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M16.5 16.5L21 21" /></svg>
              <input v-model="search" type="search" placeholder="搜索成员或模型" aria-label="搜索流水" />
            </label>
            <select v-model="modelFilter" aria-label="按模型筛选">
              <option value="all">全部模型</option>
              <option v-for="model in modelOptions" :key="model" :value="model">{{ model }}</option>
            </select>
            <button v-if="hasFilters" type="button" class="btn btn-sm" @click="clearFilters">清除筛选</button>
          </div>
        </div>

        <div class="table-wrap">
          <table class="ledger-table">
            <thead>
              <tr>
                <th>日期</th>
                <th>成员</th>
                <th>模型</th>
                <th class="numeric">输入 Token</th>
                <th class="numeric">输出 Token</th>
                <th class="numeric">总 Token</th>
                <th class="numeric">请求</th>
                <th class="numeric">成本</th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="loading">
                <td colspan="8" class="empty">正在更新流水…</td>
              </tr>
              <tr v-else-if="pagedRows.length === 0">
                <td colspan="8" class="empty">
                  <div class="empty-copy">
                    <strong>{{ hasFilters ? '没有符合条件的流水' : `${monthLabel}暂无用量记录` }}</strong>
                    <span v-if="hasFilters">更换成员、模型关键词，或清除筛选条件。</span>
                    <button v-if="hasFilters" type="button" class="btn btn-sm" @click="clearFilters">清除筛选</button>
                  </div>
                </td>
              </tr>
              <template v-else>
                <tr v-for="row in pagedRows" :key="`${row.date}:${row.userId}:${row.model}`">
                  <td data-label="日期" class="date-cell">{{ row.date }}</td>
                  <td data-label="成员">
                    <div class="member-cell">
                      <span class="member-avatar">{{ row.displayName.slice(0, 1).toUpperCase() }}</span>
                      <span>
                        <strong>{{ row.displayName }}</strong>
                        <small>@{{ row.username }}</small>
                      </span>
                    </div>
                  </td>
                  <td data-label="模型" class="model-cell" :title="row.model">{{ row.model }}</td>
                  <td data-label="输入 Token" class="numeric" :title="exactNumber(row.inputTokens)">{{ tokens(row.inputTokens) }}</td>
                  <td data-label="输出 Token" class="numeric" :title="exactNumber(row.outputTokens)">{{ tokens(row.outputTokens) }}</td>
                  <td data-label="总 Token" class="numeric total-token" :title="exactNumber(row.tokens)">{{ tokens(row.tokens) }}</td>
                  <td data-label="请求" class="numeric">{{ exactNumber(row.requests) }}</td>
                  <td data-label="成本" class="numeric cost-cell">{{ cost(row.cost) }}</td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>

        <div class="pagination">
          <span>{{ rangeStart }}–{{ rangeEnd }} 条，共 {{ filteredRows.length }} 条</span>
          <div class="pagination-actions">
            <button type="button" class="btn btn-sm" :disabled="page <= 1 || loading" @click="page--">上一页</button>
            <span class="page-indicator">{{ page }} / {{ pageCount }}</span>
            <button type="button" class="btn btn-sm" :disabled="page >= pageCount || loading" @click="page++">下一页</button>
          </div>
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.back-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-bottom: 9px;
  color: var(--text-secondary);
  font-size: 11.5px;
}

.back-link:hover {
  color: var(--primary);
}

.back-link svg {
  width: 13px;
  height: 13px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.ledger-title {
  margin-top: 0;
}

.month-field {
  display: flex;
  align-items: center;
  gap: 7px;
  height: 32px;
  padding: 0 9px 0 11px;
  border: 1px solid var(--border);
  border-radius: 9px;
  background: var(--surface);
  color: var(--muted);
  font-size: 11.5px;
}

.month-field input {
  width: 126px;
  padding: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text);
  font: inherit;
}

.month-field:focus-within {
  border-color: var(--primary);
  box-shadow: var(--ring);
}

.period-line {
  display: flex;
  align-items: center;
  gap: 9px;
  margin: -4px 0 12px;
  color: var(--muted);
  font-size: 11.5px;
}

.period-line strong {
  color: var(--text-secondary);
  font-weight: 500;
}

.utc-note {
  margin-left: auto;
}

.metric-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.metric-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 15px 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
  box-shadow: var(--shadow-sm);
}

.metric-label {
  color: var(--text-secondary);
  font-size: 11.5px;
}

.metric-value {
  margin-top: 9px;
  color: var(--text);
  font-size: 24px;
  font-weight: 600;
  line-height: 1.15;
  letter-spacing: -0.025em;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.metric-value small {
  margin-left: 5px;
  color: var(--text-secondary);
  font-size: 12px;
  font-weight: 400;
}

.metric-foot {
  margin-top: 6px;
  color: var(--muted);
  font-size: 10.5px;
}

.trend-panel {
  margin-top: 14px;
}

.panel-sub {
  margin-top: 4px;
  color: var(--muted);
  font-size: 10.5px;
}

.metric-switch {
  display: inline-flex;
  gap: 2px;
  padding: 3px;
  border-radius: 8px;
  background: var(--surface-muted);
}

.metric-switch button {
  height: 25px;
  padding: 0 11px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}

.metric-switch button.active {
  background: var(--surface);
  color: var(--primary);
  font-weight: 600;
  box-shadow: var(--shadow-sm);
}

.chart-body {
  padding: 16px 18px 12px;
}

.bar-chart {
  display: flex;
  align-items: stretch;
  gap: 4px;
  min-height: 190px;
}

.bar-column {
  display: flex;
  flex: 1 1 0;
  min-width: 0;
  flex-direction: column;
  align-items: center;
  gap: 7px;
}

.bar-plot {
  position: relative;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  width: 100%;
  height: 154px;
  border-bottom: 1px solid var(--border);
}

.bar-fill {
  width: min(22px, 68%);
  min-height: 0;
  border-radius: 4px 4px 0 0;
  background: linear-gradient(180deg, #4c78a5, var(--primary));
  transition: height 180ms ease, filter 120ms ease;
}

.bar-plot:hover .bar-fill {
  filter: brightness(1.14);
}

.bar-value {
  position: absolute;
  top: -2px;
  left: 50%;
  z-index: 2;
  padding: 3px 6px;
  border-radius: 5px;
  background: var(--text);
  color: var(--surface);
  font-size: 9.5px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  opacity: 0;
  pointer-events: none;
  transform: translateX(-50%);
}

.bar-plot:hover .bar-value,
.bar-plot:focus-within .bar-value {
  opacity: 1;
}

.bar-label {
  height: 14px;
  color: var(--muted);
  font-size: 9.5px;
  font-variant-numeric: tabular-nums;
}

.ledger-table-panel {
  margin-top: 14px;
  overflow: hidden;
}

.ledger-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--border);
}

.ledger-title-group {
  display: flex;
  align-items: center;
  gap: 8px;
}

.record-count {
  color: var(--muted);
  font-size: 10.5px;
}

.ledger-filters {
  display: flex;
  align-items: center;
  gap: 7px;
}

.search-field {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 190px;
  height: 31px;
  padding: 0 9px;
  border: 1px solid #d0d7df;
  border-radius: 8px;
  color: var(--muted);
}

.search-field:focus-within,
.ledger-filters select:focus {
  outline: none;
  border-color: var(--primary);
  box-shadow: var(--ring);
}

.search-field svg {
  width: 13px;
  height: 13px;
  flex: 0 0 auto;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
}

.search-field input {
  width: 100%;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 11.5px;
}

.ledger-filters select {
  height: 31px;
  max-width: 190px;
  padding: 0 8px;
  border: 1px solid #d0d7df;
  border-radius: 8px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 11.5px;
}

.ledger-table {
  min-width: 970px;
}

.ledger-table td {
  padding: 10px 13px;
  white-space: nowrap;
}

.ledger-table th {
  padding: 10px 13px;
}

.numeric {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.date-cell {
  color: var(--text-secondary);
  font-family: var(--mono);
  font-size: 11px;
}

.member-cell {
  display: flex;
  align-items: center;
  gap: 8px;
}

.member-avatar {
  display: grid;
  place-items: center;
  width: 27px;
  height: 27px;
  flex: 0 0 auto;
  border-radius: 8px;
  background: var(--primary-soft);
  color: var(--primary);
  font-size: 10.5px;
  font-weight: 600;
}

.member-cell > span:last-child {
  display: flex;
  flex-direction: column;
  line-height: 1.3;
}

.member-cell strong {
  font-size: 12px;
  font-weight: 600;
}

.member-cell small {
  margin-top: 2px;
  color: var(--muted);
  font-size: 10px;
}

.model-cell {
  max-width: 230px;
  overflow: hidden;
  color: var(--text-secondary);
  font-family: var(--mono);
  font-size: 10.5px;
  text-overflow: ellipsis;
}

.total-token {
  color: var(--text);
  font-weight: 600;
}

.cost-cell {
  color: var(--text);
}

.pagination {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 11px 16px;
  border-top: 1px solid var(--border);
  color: var(--muted);
  font-size: 11px;
}

.pagination-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.page-indicator {
  min-width: 46px;
  color: var(--text-secondary);
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.loading-panel {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  min-height: 240px;
  color: var(--muted);
  font-size: 13px;
}

.loading-panel .spinner {
  width: 20px;
  height: 20px;
  margin: 0;
}

.empty-copy {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 7px;
}

.empty-copy strong {
  color: var(--text-secondary);
  font-size: 13px;
  font-weight: 500;
}

.empty-copy span {
  font-size: 11.5px;
}

.success-toast {
  position: fixed;
  top: 72px;
  right: 28px;
  z-index: 70;
  display: flex;
  align-items: center;
  gap: 9px;
  max-width: min(440px, calc(100vw - 32px));
  padding: 11px 12px 11px 14px;
  border: 1px solid #bfe6c9;
  border-radius: 11px;
  background: var(--surface);
  box-shadow: 0 16px 40px rgba(16, 28, 36, 0.16);
  font-size: 12.5px;
}

.toast-check {
  display: grid;
  place-items: center;
  width: 19px;
  height: 19px;
  border-radius: 50%;
  background: var(--success-soft);
  color: var(--success);
  font-size: 11px;
}

.success-toast button {
  width: 26px;
  height: 26px;
  margin-left: 4px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--muted);
  font-size: 18px;
  cursor: pointer;
}

.notice-enter-active,
.notice-leave-active {
  transition: opacity 160ms ease, transform 160ms ease;
}

.notice-enter-from,
.notice-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

@media (max-width: 1100px) {
  .metric-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 760px) {
  .period-line {
    flex-wrap: wrap;
    gap: 5px 8px;
  }

  .utc-note {
    width: 100%;
    margin-left: 0;
  }

  .ledger-toolbar {
    align-items: stretch;
    flex-direction: column;
  }

  .ledger-filters {
    flex-wrap: wrap;
  }

  .search-field {
    flex: 1 1 100%;
    width: 100%;
  }

  .ledger-filters select {
    flex: 1 1 auto;
    max-width: none;
  }

  .chart-body {
    padding: 14px 12px 10px;
    overflow-x: auto;
  }

  .bar-chart {
    min-width: 560px;
  }

  .ledger-table {
    min-width: 0;
  }

  .ledger-table thead {
    display: none;
  }

  .ledger-table,
  .ledger-table tbody,
  .ledger-table tr,
  .ledger-table td {
    display: block;
    width: 100%;
  }

  .ledger-table tbody {
    display: grid;
    gap: 11px;
    padding: 12px;
    background: var(--bg);
  }

  .ledger-table tr {
    padding: 11px 12px;
    border: 1px solid var(--border);
    border-radius: 11px;
    background: var(--surface);
  }

  .ledger-table td {
    display: grid;
    grid-template-columns: 92px minmax(0, 1fr);
    align-items: center;
    gap: 10px;
    padding: 6px 0;
    border: 0;
    text-align: left;
    white-space: normal;
  }

  .ledger-table td::before {
    content: attr(data-label);
    color: var(--muted);
    font-size: 10.5px;
  }

  .ledger-table td:first-child,
  .ledger-table td:nth-child(2) {
    padding-bottom: 9px;
    border-bottom: 1px solid var(--border);
  }

  .ledger-table td:nth-child(3) {
    padding-top: 9px;
  }

  .member-cell strong {
    font-size: 12.5px;
  }

  .model-cell {
    max-width: 100%;
  }

  .pagination {
    align-items: flex-start;
    flex-direction: column;
  }

  .pagination-actions {
    width: 100%;
  }

  .pagination-actions .btn {
    flex: 1;
  }

  .success-toast {
    top: 66px;
    right: 16px;
    left: 16px;
    max-width: none;
  }
}

@media (max-width: 560px) {
  .metric-grid {
    gap: 9px;
  }

  .metric-card {
    padding: 13px;
  }

  .metric-value {
    font-size: 21px;
  }

  .page-actions {
    width: 100%;
  }

  .month-field {
    flex: 1 1 100%;
    justify-content: space-between;
  }

  .month-field input {
    flex: 1;
    text-align: right;
  }

  .page-actions .btn {
    flex: 1;
  }
}

@media (pointer: coarse) {
  .search-field input,
  .ledger-filters select,
  .month-field input {
    font-size: 16px;
  }
}
</style>
