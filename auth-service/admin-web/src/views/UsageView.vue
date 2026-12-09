<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { fetchReconciliation, fetchUsage, exportUsage, type ReconciliationResponse, type UsageResponse } from '../api'
import { formatCurrency, formatNumber } from '../format'

const days = ref(7)
const data = ref<UsageResponse | null>(null)
const reconciliation = ref<ReconciliationResponse | null>(null)
const loading = ref(false)
const error = ref('')

const dayOptions = [
  { value: 7, label: '近 7 天' },
  { value: 30, label: '近 30 天' },
  { value: 90, label: '近 90 天' },
  { value: 365, label: '近 12 个月' },
]

const maxDayTokens = computed(() => {
  if (!data.value) return 1
  return Math.max(1, ...data.value.days.map((day) => day.inputTokens + day.outputTokens))
})
const maxDayRequests = computed(() => {
  if (!data.value) return 1
  return Math.max(1, ...data.value.days.map((day) => day.requests))
})

function dayX(index: number): number {
  const count = data.value?.days.length ?? 0
  if (count <= 1) return 40
  return 40 + (index / (count - 1)) * 640
}

function dayY(value: number, max: number): number {
  return 210 - (value / max) * 170
}

const tokenLinePoints = computed(() =>
  (data.value?.days ?? [])
    .map((day, index) => `${dayX(index)},${dayY(day.inputTokens + day.outputTokens, maxDayTokens.value)}`)
    .join(' '),
)

const requestLinePoints = computed(() =>
  (data.value?.days ?? [])
    .map((day, index) => `${dayX(index)},${dayY(day.requests, maxDayRequests.value)}`)
    .join(' '),
)

const tokenAreaPoints = computed(() => {
  const rows = data.value?.days ?? []
  if (rows.length === 0) return ''
  return `${dayX(0)},210 ${tokenLinePoints.value} ${dayX(rows.length - 1)},210`
})

function dayLabel(value: string): string {
  return value.slice(5)
}

function showXLabel(index: number, count: number): boolean {
  const step = Math.max(1, Math.ceil(count / 6))
  return index === 0 || index === count - 1 || (index % step === 0 && count - 1 - index >= step)
}

const maxDeptTokens = computed(() => {
  const rows = data.value?.departments ?? []
  return Math.max(1, ...rows.map((row) => row.tokens))
})

function deptBarHeight(tokens: number): number {
  return Math.max(4, Math.round((tokens / maxDeptTokens.value) * 150))
}

const modelShares = computed(() => {
  const models = data.value?.models ?? []
  const total = models.reduce((sum, model) => sum + model.tokens, 0)
  return models.map((model) => ({
    ...model,
    percent: total > 0 ? Math.round((model.tokens / total) * 100) : 0,
  }))
})

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [usage, custom] = await Promise.all([
      fetchUsage(days.value),
      fetchReconciliation(Math.min(days.value, 31)),
    ])
    data.value = usage
    reconciliation.value = custom
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    loading.value = false
  }
}

async function downloadExport(): Promise<void> {
  error.value = ''
  try {
    const blob = await exportUsage(days.value)
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `usage-${new Date().toISOString().slice(0, 10)}.csv`
    anchor.click()
    URL.revokeObjectURL(url)
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  }
}

function selectDays(value: number): void {
  if (days.value === value) return
  days.value = value
  void load()
}

onMounted(load)
</script>

<template>
  <section class="page">
    <div class="page-head">
      <div>
        <h1 class="page-title">使用分析</h1>
        <p class="page-sub">按模型、部门与日期汇总客户端上报的 Token、请求与成本。</p>
      </div>
      <div class="page-actions">
        <div class="tabs" role="group" aria-label="统计窗口">
          <button
            v-for="option in dayOptions"
            :key="option.value"
            type="button"
            class="tab"
            :class="{ active: days === option.value }"
            :aria-pressed="days === option.value"
            @click="selectDays(option.value)"
          >
            {{ option.label }}
          </button>
        </div>
        <button type="button" class="btn" @click="downloadExport">
          <svg viewBox="0 0 24 24"><use href="#i-download" /></svg>
          导出
        </button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="loading && !data" class="card">
      <div class="loading-row"><span class="spinner" aria-hidden="true"></span>正在加载用量…</div>
    </div>

    <template v-if="data">
      <div class="stat-grid cols-4">
        <article class="stat">
          <div class="stat-head">
            <span class="stat-label">请求数</span>
            <span class="stat-icon">
              <svg viewBox="0 0 24 24"><use href="#i-chart" /></svg>
            </span>
          </div>
          <div class="stat-value">{{ formatNumber(data.summary.requests) }}</div>
          <div class="stat-foot">窗口内 {{ data.windowDays }} 天</div>
        </article>

        <article class="stat">
          <div class="stat-head">
            <span class="stat-label">Token 总量</span>
            <span class="stat-icon">
              <svg viewBox="0 0 24 24"><use href="#i-sparkles" /></svg>
            </span>
          </div>
          <div class="stat-value">{{ formatNumber(data.summary.tokens) }}</div>
          <div class="stat-foot">
            输入 {{ formatNumber(data.summary.inputTokens) }} · 输出
            {{ formatNumber(data.summary.outputTokens) }}
          </div>
        </article>

        <article class="stat">
          <div class="stat-head">
            <span class="stat-label">成本</span>
            <span class="stat-icon ok">
              <svg viewBox="0 0 24 24"><use href="#i-wallet" /></svg>
            </span>
          </div>
          <div class="stat-value">{{ formatCurrency(data.summary.cost) }}</div>
          <div class="stat-foot">按模型单价计算</div>
        </article>

        <article class="stat">
          <div class="stat-head">
            <span class="stat-label">活跃模型</span>
            <span class="stat-icon info">
              <svg viewBox="0 0 24 24"><use href="#i-box" /></svg>
            </span>
          </div>
          <div class="stat-value">{{ data.models.length }}</div>
          <div class="stat-foot">有上报记录的模型</div>
        </article>
      </div>

      <div class="grid-2">
        <article class="card">
          <header class="card-head">
            <div>
              <div class="card-title">部门用量</div>
              <div class="card-sub">按部门汇总的 Token</div>
            </div>
            <span class="badge">Token</span>
          </header>
          <div class="card-body">
            <div v-if="data.departments.length === 0" class="empty">
              <span class="empty-icon">
                <svg viewBox="0 0 24 24"><use href="#i-users" /></svg>
              </span>
              <span class="empty-title">暂无部门用量</span>
              <span class="empty-sub">部门成员产生模型调用后，这里会显示各部门的 Token 用量。</span>
            </div>
            <div
              v-else
              class="dept-chart"
              tabindex="0"
              role="region"
              aria-label="部门用量图，可横向滚动"
            >
              <div v-for="row in data.departments" :key="row.department" class="dept-bar-col">
                <div class="dept-bar-value">{{ formatNumber(row.tokens) }}</div>
                <div class="dept-bar-track">
                  <span :style="{ height: `${deptBarHeight(row.tokens)}px` }" />
                </div>
                <div class="dept-bar-label" :title="row.department">{{ row.department }}</div>
              </div>
            </div>
          </div>
        </article>

        <article class="card">
          <header class="card-head">
            <div>
              <div class="card-title">每日趋势</div>
              <div class="card-sub">窗口内每日 Token 与请求</div>
            </div>
            <div class="chart-legend">
              <span><i class="legend-line token" />Token</span>
              <span><i class="legend-line request" />请求</span>
            </div>
          </header>
          <div class="card-body">
            <div v-if="data.summary.tokens === 0" class="empty">
              <span class="empty-icon">
                <svg viewBox="0 0 24 24"><use href="#i-chart" /></svg>
              </span>
              <span class="empty-title">还没有客户端上报用量</span>
              <span class="empty-sub">客户端接入用量上报后，这里会显示趋势。</span>
            </div>
            <div
              v-else
              class="trend-scroll"
              tabindex="0"
              role="region"
              aria-label="每日用量趋势图，可横向滚动"
            >
              <div class="trend-canvas">
                <svg viewBox="0 0 720 230" preserveAspectRatio="none" class="trend-svg" aria-hidden="true">
                  <line v-for="y in [40, 125, 210]" :key="y" x1="40" :y1="y" x2="680" :y2="y" class="grid-line" />
                  <polygon :points="tokenAreaPoints" class="area-token" />
                  <polyline :points="tokenLinePoints" class="line-token" />
                  <polyline :points="requestLinePoints" class="line-request" />
                </svg>
                <div class="trend-y">
                  <span>{{ formatNumber(maxDayTokens) }}</span>
                  <span>{{ formatNumber(Math.round(maxDayTokens / 2)) }}</span>
                  <span>0</span>
                </div>
                <div class="trend-x">
                  <template v-for="(day, index) in data.days" :key="day.date">
                    <span
                      v-if="showXLabel(index, data.days.length)"
                      :style="{
                        left: `${data.days.length <= 1 ? 0 : (index / (data.days.length - 1)) * 100}%`,
                        transform: index === 0 ? 'none' : index === data.days.length - 1 ? 'translateX(-100%)' : 'translateX(-50%)',
                      }"
                    >{{ dayLabel(day.date) }}</span>
                  </template>
                </div>
              </div>
            </div>
          </div>
        </article>
      </div>

      <article class="card">
        <header class="card-head">
          <div>
            <div class="card-title">按模型</div>
            <div class="card-sub">窗口内各模型的 Token、请求与成本</div>
          </div>
          <span class="badge">Token 占比</span>
        </header>
        <div class="table-wrap">
          <table v-table-labels>
            <thead>
              <tr>
                <th>模型</th>
                <th class="num">Token</th>
                <th class="num">请求</th>
                <th class="num">成本</th>
                <th class="num">占比</th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="modelShares.length === 0">
                <td colspan="5">
                  <div class="empty">
                    <span class="empty-icon">
                      <svg viewBox="0 0 24 24"><use href="#i-sparkles" /></svg>
                    </span>
                    <span class="empty-title">暂无模型用量</span>
                    <span class="empty-sub">模型被调用后，这里会显示各模型的 Token 占比。</span>
                  </div>
                </td>
              </tr>
              <tr v-for="row in modelShares" :key="row.model">
                <td class="cell-strong model-name" :title="row.model">{{ row.model }}</td>
                <td class="num">{{ formatNumber(row.tokens) }}</td>
                <td class="num">{{ formatNumber(row.requests) }}</td>
                <td class="num">{{ formatCurrency(row.cost) }}</td>
                <td class="num">
                  <div class="share">
                    <div class="progress">
                      <span :style="{ width: `${row.tokens > 0 ? Math.max(2, row.percent) : 0}%` }" />
                    </div>
                    <span class="muted num">{{ row.percent }}%</span>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </article>

      <article v-if="reconciliation" class="card">
        <header class="card-head">
          <div>
            <div class="card-title">客户端自定义模型上报对账</div>
            <div class="card-sub">近 {{ reconciliation.days }} 天本地记录与已上报用量</div>
          </div>
          <span class="badge" :class="reconciliation.mismatches > 0 ? 'badge-warn' : 'badge-ok'">
            {{ reconciliation.mismatches }} 条待处理
          </span>
        </header>
        <div class="table-wrap">
          <table v-table-labels>
            <thead>
              <tr>
                <th>成员</th>
                <th>客户端</th>
                <th>自定义模型</th>
                <th class="num">本地记录</th>
                <th class="num">已上报</th>
                <th class="num">差异</th>
                <th>最后上报</th>
                <th>状态</th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="reconciliation.rows.length === 0">
                <td colspan="8">
                  <div class="empty">
                    <span class="empty-icon">
                      <svg viewBox="0 0 24 24"><use href="#i-file" /></svg>
                    </span>
                    <span class="empty-title">近 {{ reconciliation.days }} 天没有自定义模型本地记录</span>
                    <span class="empty-sub">当前统计窗口内没有需要核对的自定义模型记录。</span>
                  </div>
                </td>
              </tr>
              <tr v-for="row in reconciliation.rows" :key="`${row.username}:${row.model}:${row.lastReportedAt}`">
                <td>
                  <div class="cell-stack">
                    <span class="cell-title break-text">{{ row.displayName }}</span>
                    <span class="cell-sub break-text">{{ row.username }}</span>
                  </div>
                </td>
                <td class="cell-muted device-name" :title="row.deviceNames || ''">{{ row.deviceNames || '—' }}</td>
                <td class="cell-mono model-name" :title="row.model">{{ row.model }}</td>
                <td class="num">{{ formatNumber(row.localTokens) }}</td>
                <td class="num">{{ formatNumber(row.reportedTokens) }}</td>
                <td class="num">{{ row.diffPercent }}%</td>
                <td class="cell-muted nowrap">{{ new Date(row.lastReportedAt).toLocaleString() }}</td>
                <td>
                  <span
                    class="badge"
                    :class="row.status === 'OK' ? 'badge-ok' : row.status === 'MISSING' ? 'badge-warn' : 'badge-bad'"
                  >
                    <span class="dot"></span>{{ row.status === 'OK' ? '已对账' : row.status === 'MISSING' ? '待上报' : '差异过大' }}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </article>
    </template>
  </section>
</template>

<style scoped>
.dept-chart {
  display: flex;
  align-items: flex-end;
  justify-content: space-around;
  gap: 12px;
  min-height: 210px;
  padding: 8px 4px 0;
  overflow-x: auto;
  overscroll-behavior-x: contain;
}

.dept-chart:focus-visible,
.trend-scroll:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 3px;
}

.dept-bar-col {
  display: flex;
  flex: 1 1 72px;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  min-width: 72px;
  max-width: 132px;
}

.dept-bar-value {
  color: var(--ink-3);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.dept-bar-track {
  display: flex;
  align-items: flex-end;
  width: 34px;
  height: 150px;
  overflow: hidden;
  border-radius: var(--r-sm);
  background: var(--surface-3);
}

.dept-bar-track span {
  display: block;
  width: 100%;
  border-radius: var(--r-sm);
  background: var(--brand);
}

.dept-bar-label {
  max-width: 100%;
  overflow: hidden;
  color: var(--ink-3);
  font-size: 10.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.trend-scroll {
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scrollbar-gutter: stable;
}

.trend-canvas {
  position: relative;
  min-width: 520px;
  padding: 4px 0 22px 40px;
}

.trend-svg {
  display: block;
  width: 100%;
  height: 230px;
  overflow: visible;
}

.area-token {
  fill: var(--brand);
  fill-opacity: 0.08;
}

.line-token {
  fill: none;
  stroke: var(--series-1);
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
  vector-effect: non-scaling-stroke;
}

.line-request {
  fill: none;
  stroke: var(--series-3);
  stroke-width: 2;
  stroke-dasharray: 5 4;
  stroke-linecap: round;
  stroke-linejoin: round;
  vector-effect: non-scaling-stroke;
}

.legend-line.token {
  background: var(--series-1);
}

.legend-line.request {
  background: var(--series-3);
}

.trend-y {
  position: absolute;
  top: 4px;
  left: 0;
  width: 34px;
  height: 230px;
  color: var(--ink-4);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}

.trend-y span {
  position: absolute;
  right: 0;
  transform: translateY(-50%);
}

.trend-y span:nth-child(1) {
  top: 40px;
}

.trend-y span:nth-child(2) {
  top: 125px;
}

.trend-y span:nth-child(3) {
  top: 210px;
}

.trend-x {
  position: relative;
  height: 16px;
  margin: 0 5.5556%;
  color: var(--ink-4);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
}

.trend-x span {
  position: absolute;
  top: 4px;
  white-space: nowrap;
}

.share {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

.share .progress {
  flex: 0 0 auto;
  width: 64px;
}

.share .muted {
  min-width: 34px;
  text-align: right;
}

.model-name {
  overflow-wrap: anywhere;
}

.device-name {
  max-width: 240px;
  overflow-wrap: anywhere;
}

@media (max-width: 820px) {
  .dept-chart {
    justify-content: flex-start;
  }
}
</style>
