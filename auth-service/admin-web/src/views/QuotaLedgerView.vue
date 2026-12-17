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

const filteredTotals = computed(() => ({
  tokens: filteredRows.value.reduce((sum, row) => sum + row.tokens, 0),
  cost: filteredRows.value.reduce((sum, row) => sum + row.cost, 0),
}))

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

function axisValue(value: number): string {
  return metric.value === 'tokens' ? tokens(value) : cost(value, 2)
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
  <section class="page">
    <div class="page-head">
      <div>
        <RouterLink to="/quota" class="btn-link back-link">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
          返回额度与计费
        </RouterLink>
        <h1 class="page-title">额度流水</h1>
        <p class="page-sub">按日期、成员与模型核对每月 Token、请求和成本明细。</p>
      </div>
      <div class="page-actions">
        <label class="row">
          <span class="small muted">账期</span>
          <input
            v-model="month"
            class="input month-input"
            type="month"
            aria-label="流水账期"
            @change="load"
          />
        </label>
        <button type="button" class="btn" :disabled="loading" @click="load">
          <svg class="i"><use href="#i-refresh" /></svg>
          {{ loading ? '查询中…' : '刷新' }}
        </button>
        <button type="button" class="btn btn-primary" :disabled="exporting || !ledger?.rows.length" @click="exportCsv">
          {{ exporting ? '导出中…' : '导出整月 CSV' }}
        </button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <Transition name="notice">
      <div v-if="notice" class="toast notice-toast" role="status">
        <span class="toast-check" aria-hidden="true">✓</span>
        <span>{{ notice }}</span>
        <button
          type="button"
          class="btn btn-ghost btn-sm btn-icon"
          aria-label="关闭提示"
          @click="notice = ''"
        >×</button>
      </div>
    </Transition>

    <div v-if="loading && !ledger" class="card">
      <div class="loading-row">
        <span class="spinner" aria-hidden="true"></span>
        <span>正在读取 {{ monthLabel }}流水…</span>
      </div>
    </div>

    <template v-else-if="ledger">
      <div class="row-wrap">
        <strong class="subtle">{{ monthLabel }}</strong>
        <span class="small muted">{{ ledger.rows.length }} 条日 / 成员 / 模型汇总记录</span>
        <span class="small muted period-note">按 UTC 自然月统计</span>
      </div>

      <div class="metrics">
        <article class="metric">
          <div class="metric-label">
            <span class="metric-icon brand"><svg class="i"><use href="#i-sparkles" /></svg></span>Token 总量
          </div>
          <div class="metric-value" :title="exactNumber(totals.tokens)">{{ tokens(totals.tokens) }}</div>
          <div class="metric-foot">输入 {{ tokens(totals.input) }} · 输出 {{ tokens(totals.output) }}</div>
        </article>

        <article class="metric">
          <div class="metric-label">
            <span class="metric-icon ok"><svg class="i"><use href="#i-wallet" /></svg></span>模型成本
          </div>
          <div class="metric-value">{{ cost(totals.cost) }}</div>
          <div class="metric-foot">按模型配置单价与上报用量计算</div>
        </article>

        <article class="metric">
          <div class="metric-label">
            <span class="metric-icon info"><svg class="i"><use href="#i-chart" /></svg></span>请求数
          </div>
          <div class="metric-value">{{ tokens(totals.requests) }}</div>
          <div class="metric-foot">{{ days.length }} 天有模型调用</div>
        </article>

        <article class="metric">
          <div class="metric-label">
            <span class="metric-icon"><svg class="i"><use href="#i-users" /></svg></span>使用成员
          </div>
          <div class="metric-value">{{ totals.members }}<small>人</small></div>
          <div class="metric-foot">{{ modelOptions.length }} 个模型产生用量</div>
        </article>
      </div>

      <article class="card">
        <header class="card-head">
          <div>
            <div class="card-title">每日用量</div>
            <div class="card-sub">{{ monthLabel }} · 按日汇总全部成员</div>
          </div>
          <div class="seg" role="group" aria-label="趋势指标">
            <button type="button" :class="{ active: metric === 'tokens' }" @click="metric = 'tokens'">
              Token
            </button>
            <button type="button" :class="{ active: metric === 'cost' }" @click="metric = 'cost'">
              成本
            </button>
          </div>
        </header>
        <div class="card-body chart-body">
          <div v-if="days.length === 0" class="empty">
            <span class="empty-icon">
              <svg viewBox="0 0 24 24"><use href="#i-chart" /></svg>
            </span>
            <span class="empty-title">该月暂无用量记录</span>
            <span class="empty-sub">客户端上报用量后，这里会显示每日 Token 与成本趋势。</span>
          </div>
          <div v-else class="bar-chart-wrap">
            <div class="bar-y" aria-hidden="true">
              <span>{{ axisValue(maxDayValue) }}</span>
              <span>{{ axisValue(maxDayValue / 2) }}</span>
              <span>0</span>
            </div>
            <div
              class="bar-chart"
              role="img"
              :aria-label="`${monthLabel}每日${metric === 'tokens' ? 'Token' : '成本'}趋势`"
            >
              <div class="bar-grid" aria-hidden="true">
                <span /><span /><span />
              </div>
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
      </article>

      <article class="card">
        <header class="card-head">
          <div>
            <div class="card-title">使用明细</div>
            <div class="card-sub">{{ monthLabel }} · 按日、成员与模型汇总</div>
          </div>
        </header>

        <div class="toolbar">
          <div class="field-search">
            <svg class="i"><use href="#i-search" /></svg>
            <input
              v-model="search"
              class="input"
              type="search"
              placeholder="搜索成员或模型"
              aria-label="搜索流水"
            />
          </div>
          <select v-model="modelFilter" class="select" aria-label="按模型筛选">
            <option value="all">全部模型</option>
            <option v-for="model in modelOptions" :key="model" :value="model">{{ model }}</option>
          </select>
          <button v-if="hasFilters" type="button" class="btn btn-sm" @click="clearFilters">清除筛选</button>
          <span class="filter-count spacer tiny muted">{{ filteredRows.length }} 条</span>
        </div>

        <div class="table-wrap">
          <table v-table-labels>
            <thead>
              <tr>
                <th>日期</th>
                <th>成员</th>
                <th>模型</th>
                <th class="num">输入 Token</th>
                <th class="num">输出 Token</th>
                <th class="num">总 Token</th>
                <th class="num">请求</th>
                <th class="num">成本</th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="loading">
                <td colspan="8">
                  <div class="loading-row"><span class="spinner" aria-hidden="true"></span>正在更新流水…</div>
                </td>
              </tr>
              <tr v-else-if="pagedRows.length === 0">
                <td colspan="8">
                  <div class="empty">
                    <span class="empty-icon">
                      <svg viewBox="0 0 24 24"><use href="#i-file" /></svg>
                    </span>
                    <span class="empty-title">
                      {{ hasFilters ? '没有符合条件的流水' : `${monthLabel}暂无用量记录` }}
                    </span>
                    <span v-if="hasFilters" class="empty-sub">更换成员、模型关键词，或清除筛选条件。</span>
                    <button v-if="hasFilters" type="button" class="btn btn-sm" @click="clearFilters">清除筛选</button>
                  </div>
                </td>
              </tr>
              <template v-else>
                <tr v-for="row in pagedRows" :key="`${row.date}:${row.userId}:${row.model}`">
                  <td class="cell-mono nowrap">{{ row.date }}</td>
                  <td>
                    <div class="row">
                      <span class="member-avatar" aria-hidden="true">
                        {{ row.displayName.slice(0, 1).toUpperCase() }}
                      </span>
                      <span class="cell-stack">
                        <span class="cell-title">{{ row.displayName }}</span>
                        <span class="cell-sub">@{{ row.username }}</span>
                      </span>
                    </div>
                  </td>
                  <td class="cell-mono model-cell" :title="row.model">{{ row.model }}</td>
                  <td class="num" :title="exactNumber(row.inputTokens)">{{ tokens(row.inputTokens) }}</td>
                  <td class="num" :title="exactNumber(row.outputTokens)">{{ tokens(row.outputTokens) }}</td>
                  <td class="num cell-strong" :title="exactNumber(row.tokens)">{{ tokens(row.tokens) }}</td>
                  <td class="num">{{ exactNumber(row.requests) }}</td>
                  <td class="num">{{ cost(row.cost) }}</td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>

        <div class="table-foot">
          <span>{{ hasFilters ? '筛选结果合计' : '本月合计' }}</span>
          <span class="num">
            总 Token {{ exactNumber(filteredTotals.tokens) }} · 总成本 {{ cost(filteredTotals.cost) }}
          </span>
        </div>

        <div class="pagination">
          <span>{{ rangeStart }}–{{ rangeEnd }} 条，共 {{ filteredRows.length }} 条</span>
          <div class="pagination-actions">
            <button type="button" class="btn btn-sm" :disabled="page <= 1 || loading" @click="page--">上一页</button>
            <span class="num subtle nowrap">{{ page }} / {{ pageCount }}</span>
            <button type="button" class="btn btn-sm" :disabled="page >= pageCount || loading" @click="page++">下一页</button>
          </div>
        </div>
      </article>
    </template>
  </section>
</template>

<style scoped>
.back-link {
  margin-bottom: 9px;
}

.back-link svg {
  width: 13px;
  height: 13px;
  flex: 0 0 auto;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.month-input {
  width: auto;
  min-width: 148px;
}

.period-note {
  margin-left: auto;
}

.stat-unit {
  margin-left: 5px;
  color: var(--ink-3);
  font-size: 12px;
  font-weight: 400;
  letter-spacing: 0;
}

.chart-body {
  overflow-x: auto;
}

.bar-chart-wrap {
  display: flex;
  align-items: stretch;
  gap: 8px;
  min-width: 570px;
}

.bar-y {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  justify-content: space-between;
  width: 58px;
  height: 154px;
  padding-right: 2px;
  color: var(--ink-3);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  text-align: right;
  white-space: nowrap;
}

.bar-chart {
  position: relative;
  display: flex;
  align-items: stretch;
  flex: 1 1 auto;
  gap: 4px;
  min-width: 500px;
  min-height: 190px;
}

.bar-grid {
  position: absolute;
  top: 0;
  right: 0;
  left: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  height: 154px;
  pointer-events: none;
}

.bar-grid span {
  display: block;
  border-top: 1px dashed var(--line);
}

.bar-column {
  position: relative;
  z-index: 1;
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
  border-bottom: 1px solid var(--line);
}

.bar-fill {
  width: min(22px, 68%);
  min-height: 0;
  border-radius: var(--r-xs) var(--r-xs) 0 0;
  background: var(--series-1);
  transition: height 180ms ease, filter 120ms ease;
}

.bar-plot:hover .bar-fill {
  filter: brightness(1.12);
}

.bar-value {
  position: absolute;
  top: -2px;
  left: 50%;
  z-index: 2;
  padding: 3px 6px;
  border-radius: var(--r-xs);
  background: var(--ink);
  color: var(--surface);
  font-size: 10px;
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
  color: var(--ink-3);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
}

.member-avatar {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 28px;
  height: 28px;
  border-radius: 9px;
  background: var(--brand-soft);
  color: var(--brand-ink);
  font-size: 11px;
  font-weight: 600;
}

.model-cell {
  max-width: 230px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.notice-toast {
  position: fixed;
  top: 72px;
  right: 28px;
  z-index: 70;
  max-width: min(440px, calc(100vw - 32px));
  box-shadow: var(--shadow-md);
}

.toast-check {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--ok);
  color: var(--surface);
  font-size: 11px;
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

@media (max-width: 760px) {
  .period-note {
    margin-left: 0;
  }

  .model-cell {
    max-width: none;
  }

  .notice-toast {
    top: 66px;
    right: 16px;
    left: 16px;
    max-width: none;
  }
}
</style>
