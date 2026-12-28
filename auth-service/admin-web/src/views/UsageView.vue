<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { fetchReconciliation, fetchUsage, exportUsage, type ReconciliationResponse, type UsageResponse } from '../api'
import { downloadBlob } from '../download'
import { formatCurrency, formatNumber } from '../format'

const router = useRouter()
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

const departmentRows = computed(() => {
  const rows = [...(data.value?.departments ?? [])].sort((left, right) => right.tokens - left.tokens)
  const max = Math.max(1, ...rows.map((row) => row.tokens))
  return rows.map((row) => ({
    ...row,
    width: Math.max(2, Math.round((row.tokens / max) * 100)),
  }))
})

const modelShares = computed(() => {
  const models = data.value?.models ?? []
  const total = models.reduce((sum, model) => sum + model.tokens, 0)
  return models.map((model) => ({
    ...model,
    percent: total > 0 ? Math.round((model.tokens / total) * 100) : 0,
  }))
})

const currentRangeLabel = computed(
  () => dayOptions.find((option) => option.value === days.value)?.label ?? `近 ${days.value} 天`,
)

const averageDailyRequests = computed(() =>
  Math.round((data.value?.summary.requests ?? 0) / Math.max(1, data.value?.windowDays ?? days.value)),
)

const peakDay = computed(() => {
  const rows = data.value?.days ?? []
  if (rows.length === 0) return null
  return rows.reduce((best, day) =>
    day.inputTokens + day.outputTokens > best.inputTokens + best.outputTokens ? day : best,
  )
})

const trendDots = computed(() => {
  const rows = data.value?.days ?? []
  if (rows.length === 0) return []
  const peakIndex = rows.reduce(
    (best, day, index) =>
      day.inputTokens + day.outputTokens >
      rows[best].inputTokens + rows[best].outputTokens
        ? index
        : best,
    0,
  )
  const lastIndex = rows.length - 1
  const indexes = peakIndex === lastIndex ? [lastIndex] : [peakIndex, lastIndex]
  return indexes.map((index) => ({
    key: `usage-dot-${index}`,
    cx: dayX(index),
    cy: dayY(rows[index].inputTokens + rows[index].outputTokens, maxDayTokens.value),
  }))
})

const topDepartmentNote = computed(() => {
  const rows = departmentRows.value
  if (rows.length === 0) return null
  const total = rows.reduce((sum, row) => sum + row.tokens, 0)
  const top = rows[0]
  const percent = total > 0 ? Math.round((top.tokens / total) * 100) : 0
  return { name: top.department, percent, count: rows.length }
})

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [usage, custom] = await Promise.all([
      fetchUsage(days.value),
      fetchReconciliation(days.value),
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
    downloadBlob(blob, `usage-${new Date().toISOString().slice(0, 10)}.csv`)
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
        <div class="seg" role="group" aria-label="统计窗口">
          <button
            v-for="option in dayOptions"
            :key="option.value"
            type="button"
            :class="{ active: days === option.value }"
            :aria-pressed="days === option.value"
            @click="selectDays(option.value)"
          >
            {{ option.label }}
          </button>
        </div>
        <button type="button" class="btn" @click="downloadExport">
          <svg class="i"><use href="#i-download" /></svg>
          导出
        </button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="loading && !data" class="card">
      <div class="loading-row"><span class="spinner" aria-hidden="true"></span>正在加载用量…</div>
    </div>

    <template v-if="data">
      <div class="metrics">
        <article class="metric">
          <div class="metric-label">
            <span class="metric-icon brand"><svg class="i"><use href="#i-chart" /></svg></span>请求数
          </div>
          <div class="metric-value">{{ formatNumber(data.summary.requests) }}</div>
          <div class="metric-foot">
            {{ currentRangeLabel }} · 日均 {{ formatNumber(averageDailyRequests) }} 次
          </div>
        </article>

        <article class="metric">
          <div class="metric-label">
            <span class="metric-icon"><svg class="i"><use href="#i-sparkles" /></svg></span>Token 总量
          </div>
          <div class="metric-value">{{ formatNumber(data.summary.tokens) }}</div>
          <div class="metric-foot">
            输入 {{ formatNumber(data.summary.inputTokens) }} · 输出
            {{ formatNumber(data.summary.outputTokens) }}
          </div>
        </article>

        <article class="metric">
          <div class="metric-label">
            <span class="metric-icon ok"><svg class="i"><use href="#i-wallet" /></svg></span>成本
          </div>
          <div class="metric-value">{{ formatCurrency(data.summary.cost) }}</div>
          <div class="metric-foot">按模型单价计算</div>
        </article>

        <article class="metric">
          <div class="metric-label">
            <span class="metric-icon info"><svg class="i"><use href="#i-box" /></svg></span>活跃模型
          </div>
          <div class="metric-value">{{ data.models.length }}</div>
          <div class="metric-foot">有上报记录的模型</div>
        </article>
      </div>

      <div class="grid-main-side">
        <article class="card">
          <header class="card-head">
            <div>
              <div class="card-title">每日趋势</div>
              <div class="card-sub">统计窗口：{{ currentRangeLabel }} · 每日 Token 与请求</div>
            </div>
            <div class="legend">
              <span><i class="line brand"></i>Token</span>
              <span><i class="line amber"></i>请求</span>
            </div>
          </header>
          <div class="card-body">
            <div v-if="data.summary.tokens === 0" class="empty">
              <span class="empty-icon"><svg class="i"><use href="#i-chart" /></svg></span>
              <span class="empty-title">还没有客户端上报用量</span>
              <span class="empty-sub">客户端接入用量上报后，这里会显示趋势。</span>
            </div>
            <div v-else class="chart-box">
              <svg viewBox="0 0 720 230" preserveAspectRatio="none" class="chart-svg" aria-hidden="true">
                <defs>
                  <linearGradient id="usage-area" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stop-color="#4d6bfe" stop-opacity="0.18" />
                    <stop offset="1" stop-color="#4d6bfe" stop-opacity="0" />
                  </linearGradient>
                </defs>
                <line v-for="y in [40, 125, 210]" :key="y" x1="40" :y1="y" x2="680" :y2="y" class="chart-grid" />
                <polygon fill="url(#usage-area)" :points="tokenAreaPoints" />
                <polyline class="chart-line brand" :points="tokenLinePoints" />
                <polyline class="chart-line amber" :points="requestLinePoints" />
                <circle
                  v-for="dot in trendDots"
                  :key="dot.key"
                  :cx="dot.cx"
                  :cy="dot.cy"
                  r="3.5"
                  class="chart-dot"
                />
              </svg>
              <div class="chart-y token-axis" title="Token（左轴）">
                <span>{{ formatNumber(maxDayTokens) }}</span>
                <span>{{ formatNumber(Math.round(maxDayTokens / 2)) }}</span>
                <span>0</span>
              </div>
              <div class="chart-y request-axis" title="请求数（右轴）">
                <span>{{ formatNumber(maxDayRequests) }}</span>
                <span>{{ formatNumber(Math.round(maxDayRequests / 2)) }}</span>
                <span>0</span>
              </div>
              <div class="chart-x">
                <template v-for="(day, index) in data.days" :key="day.date">
                  <span
                    v-if="showXLabel(index, data.days.length)"
                    :style="{
                      left: `${data.days.length <= 1 ? 0 : (index / (data.days.length - 1)) * 100}%`,
                    }"
                  >{{ dayLabel(day.date) }}</span>
                </template>
              </div>
            </div>
          </div>
          <div class="card-foot">
            <span v-if="peakDay">
              峰值：{{ peakDay.date }} · {{ formatNumber(peakDay.inputTokens + peakDay.outputTokens) }} Token /
              {{ formatNumber(peakDay.requests) }} 次请求
            </span>
            <span v-else>窗口内暂无峰值</span>
            <span>Token 与请求分别按各自峰值归一化 · 数据按日聚合，客户端本地时区</span>
          </div>
        </article>

        <article class="card">
          <header class="card-head">
            <div>
              <div class="card-title">部门用量</div>
              <div class="card-sub">按部门汇总的 Token</div>
            </div>
            <span class="badge">Token</span>
          </header>
          <div class="card-body">
            <div v-if="departmentRows.length === 0" class="empty">
              <span class="empty-icon"><svg class="i"><use href="#i-users" /></svg></span>
              <span class="empty-title">暂无部门用量</span>
              <span class="empty-sub">部门成员产生模型调用后，这里会显示各部门的 Token 用量。</span>
            </div>
            <template v-else>
              <div class="bar-list">
                <div v-for="row in departmentRows" :key="row.department" class="bar-row">
                  <span class="bar-label" :title="row.department">{{ row.department }}</span>
                  <div class="progress"><span :style="{ width: `${row.width}%` }" /></div>
                  <span class="bar-value">{{ formatNumber(row.tokens) }}</span>
                </div>
              </div>
              <div v-if="topDepartmentNote" class="callout neutral" style="margin-top: 16px; font-size: 11.5px">
                <svg><use href="#i-info" /></svg>
                <span>
                  {{ topDepartmentNote.name }} 占窗口内 Token 的 {{ topDepartmentNote.percent }}%，可结合额度策略关注成本。
                </span>
              </div>
            </template>
          </div>
          <div class="card-foot">
            <span>
              共 {{ departmentRows.length }} 个部门<template v-if="topDepartmentNote">
                · {{ topDepartmentNote.name }} 占比 {{ topDepartmentNote.percent }}%</template>
            </span>
            <button type="button" class="btn-link" @click="router.push('/quota')">查看部门额度 →</button>
          </div>
        </article>
      </div>

      <article class="card">
        <header class="card-head">
          <div>
            <div class="card-title">按模型</div>
            <div class="card-sub">窗口内各模型的 Token、请求与成本</div>
          </div>
          <span class="badge badge-outline">Token 占比</span>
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
                    <span class="empty-icon"><svg class="i"><use href="#i-sparkles" /></svg></span>
                    <span class="empty-title">暂无模型用量</span>
                    <span class="empty-sub">模型被调用后，这里会显示各模型的 Token 占比。</span>
                  </div>
                </td>
              </tr>
              <tr v-for="row in modelShares" :key="row.model">
                <td class="cell-main">
                  <div class="cell-stack">
                    <span class="cell-title" :title="row.model">{{ row.model }}</span>
                    <span class="cell-sub mono">{{ row.model }}</span>
                  </div>
                </td>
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
        <div class="card-foot">
          <span>
            共 {{ modelShares.length }} 个模型 · 合计 {{ formatNumber(data.summary.tokens) }} Token /
            {{ formatNumber(data.summary.requests) }} 次请求 / {{ formatCurrency(data.summary.cost) }}
          </span>
          <span>成本按模型单价计算</span>
        </div>
      </article>

      <article v-if="reconciliation" class="card">
        <header class="card-head">
          <div>
            <div class="card-title">客户端自定义模型上报对账</div>
            <div class="card-sub">
              近 {{ reconciliation.days }} 天本地记录与已上报用量
              <template v-if="reconciliation.days < days">（对账窗口最多 {{ reconciliation.days }} 天）</template>
            </div>
          </div>
          <span class="badge" :class="reconciliation.mismatches > 0 ? 'badge-warn' : 'badge-ok'">
            <span class="dot"></span>{{ reconciliation.mismatches }} 条待处理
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
                    <span class="empty-icon"><svg class="i"><use href="#i-file" /></svg></span>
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
</style>
