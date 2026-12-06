<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { fetchReconciliation, fetchUsage, exportUsage, type ReconciliationResponse, type UsageResponse } from '../api'
import { formatCurrency, formatNumber } from '../format'

const days = ref(7)
const data = ref<UsageResponse | null>(null)
const reconciliation = ref<ReconciliationResponse | null>(null)
const loading = ref(false)
const error = ref('')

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

const maxDeptTokens = computed(() => {
  const rows = data.value?.departments ?? []
  return Math.max(1, ...rows.map((row) => row.tokens))
})

function deptBarHeight(tokens: number): number {
  return Math.max(4, Math.round((tokens / maxDeptTokens.value) * 150))
}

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

onMounted(load)
</script>

<template>
  <section>
    <div class="page-head">
      <div>
        <h1 class="page-title">使用分析</h1>
        <p class="page-sub">按模型、部门与日期汇总客户端上报的 Token、请求与成本。</p>
      </div>
      <div class="page-actions">
        <select v-model.number="days" class="btn" style="appearance: auto" @change="load">
          <option :value="7">近 7 天</option>
          <option :value="30">近 30 天</option>
          <option :value="90">近 90 天</option>
          <option :value="365">近 12 个月</option>
        </select>
        <button type="button" class="btn" @click="downloadExport">导出</button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="loading && !data" class="card empty">加载中…</div>

    <template v-if="data">
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">请求数</div>
          <div class="kpi-value">{{ formatNumber(data.summary.requests) }}</div>
          <div class="kpi-foot">窗口内 {{ data.windowDays }} 天</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Token 总量</div>
          <div class="kpi-value">{{ formatNumber(data.summary.tokens) }}</div>
          <div class="kpi-foot">输入 {{ formatNumber(data.summary.inputTokens) }} · 输出 {{ formatNumber(data.summary.outputTokens) }}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">成本</div>
          <div class="kpi-value">{{ formatCurrency(data.summary.cost) }}</div>
          <div class="kpi-foot">按模型单价计算</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">活跃模型</div>
          <div class="kpi-value">{{ data.models.length }}</div>
          <div class="kpi-foot">有上报记录的模型</div>
        </div>
      </div>

      <div class="grid-2 mt-12">
        <div class="panel">
          <div class="panel-head">
            <div class="panel-title">部门用量</div>
            <span class="tag">Token</span>
          </div>
          <div class="panel-body">
            <div v-if="data.departments.length === 0" class="empty-state">暂无部门用量</div>
            <div v-else class="dept-chart">
              <div v-for="row in data.departments" :key="row.department" class="dept-bar-col">
                <div class="dept-bar-value">{{ formatNumber(row.tokens) }}</div>
                <div class="dept-bar-track">
                  <span :style="{ height: `${deptBarHeight(row.tokens)}px` }" />
                </div>
                <div class="dept-bar-label" :title="row.department">{{ row.department }}</div>
              </div>
            </div>
          </div>
        </div>
        <div class="panel">
          <div class="panel-head">
            <div class="panel-title">每日趋势</div>
            <span class="tag">Token / 请求</span>
          </div>
          <div class="panel-body">
            <div v-if="data.summary.tokens === 0" class="empty-state">
              还没有客户端上报用量。客户端接入用量上报后，这里会显示趋势。
            </div>
            <div v-else class="line-chart">
              <div class="line-y">
                <span>{{ formatNumber(maxDayTokens) }}</span>
                <span>{{ formatNumber(Math.round(maxDayTokens / 2)) }}</span>
                <span>0</span>
              </div>
              <svg viewBox="0 0 720 230" preserveAspectRatio="none" class="line-svg" aria-hidden="true">
                <line v-for="y in [40, 110, 180]" :key="y" x1="40" :y1="y" x2="680" :y2="y" class="grid-line" />
                <polygon :points="tokenAreaPoints" class="area-token" />
                <polyline :points="tokenLinePoints" class="line-token" />
                <polyline :points="requestLinePoints" class="line-request" />
              </svg>
              <div class="line-x">
                <span v-for="day in data.days" :key="day.date">{{ dayLabel(day.date) }}</span>
              </div>
              <div class="chart-legend">
                <span><i class="legend-token" />Token</span>
                <span><i class="legend-request" />请求</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="panel mt-12">
        <div class="panel-head"><div class="panel-title">按模型</div><span class="tag">Token 占比</span></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>模型</th><th>Token</th><th>请求</th><th>成本</th></tr></thead>
            <tbody>
              <tr v-if="data.models.length === 0"><td colspan="4" class="empty">暂无模型用量</td></tr>
              <tr v-for="row in data.models" :key="row.model">
                <td class="cell-strong">{{ row.model }}</td>
                <td>{{ formatNumber(row.tokens) }}</td>
                <td>{{ formatNumber(row.requests) }}</td>
                <td>{{ formatCurrency(row.cost) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <div v-if="reconciliation" class="panel mt-12">
        <div class="panel-head">
          <div class="panel-title">客户端自定义模型上报对账</div>
          <span class="tag" :class="reconciliation.mismatches > 0 ? 'tag-warn' : 'tag-ok'">
            {{ reconciliation.mismatches }} 条待处理
          </span>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>成员</th><th>客户端</th><th>自定义模型</th><th>本地记录</th><th>已上报</th><th>差异</th><th>最后上报</th><th>状态</th></tr>
            </thead>
            <tbody>
              <tr v-if="reconciliation.rows.length === 0"><td colspan="8" class="empty">近 {{ reconciliation.days }} 天没有自定义模型本地记录</td></tr>
              <tr v-for="row in reconciliation.rows" :key="`${row.username}:${row.model}:${row.lastReportedAt}`">
                <td>
                  <div class="cell-strong">{{ row.displayName }}</div>
                  <div class="cell-muted">{{ row.username }}</div>
                </td>
                <td class="cell-muted">{{ row.deviceNames || '—' }}</td>
                <td class="mono">{{ row.model }}</td>
                <td>{{ formatNumber(row.localTokens) }}</td>
                <td>{{ formatNumber(row.reportedTokens) }}</td>
                <td>{{ row.diffPercent }}%</td>
                <td class="cell-muted">{{ new Date(row.lastReportedAt).toLocaleString() }}</td>
                <td>
                  <span class="tag" :class="row.status === 'OK' ? 'tag-ok' : row.status === 'MISSING' ? 'tag-warn' : 'tag-bad'">
                    {{ row.status === 'OK' ? '已对账' : row.status === 'MISSING' ? '待上报' : '差异过大' }}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.line-chart {
  position: relative;
  padding-top: 4px;
}
.line-svg {
  display: block;
  width: 100%;
  height: 200px;
  overflow: visible;
}
.grid-line {
  stroke: var(--border);
  stroke-width: 1;
  stroke-dasharray: 4 4;
}
.area-token {
  fill: rgba(36, 70, 111, 0.08);
}
.line-token {
  fill: none;
  stroke: var(--primary);
  stroke-width: 2;
  vector-effect: non-scaling-stroke;
}
.line-request {
  fill: none;
  stroke: #c26f24;
  stroke-width: 2;
  stroke-dasharray: 5 4;
  vector-effect: non-scaling-stroke;
}
.line-y {
  position: absolute;
  top: 4px;
  bottom: 34px;
  left: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  color: var(--muted);
  font-size: 9.5px;
  pointer-events: none;
}
.line-x {
  display: flex;
  justify-content: space-between;
  padding: 0 4px 0 34px;
  color: var(--muted);
  font-size: 9px;
}
.chart-legend {
  display: flex;
  justify-content: flex-end;
  gap: 16px;
  margin-top: 8px;
  color: var(--muted);
  font-size: 11px;
}
.chart-legend span {
  display: flex;
  align-items: center;
  gap: 5px;
}
.chart-legend i {
  display: inline-block;
  width: 14px;
  height: 2px;
}
.legend-token {
  background: var(--primary);
}
.legend-request {
  background: #c26f24;
}
.dept-chart {
  display: flex;
  align-items: flex-end;
  justify-content: space-around;
  gap: 12px;
  min-height: 210px;
  padding: 8px 4px 0;
}
.dept-bar-col {
  display: flex;
  flex: 1 1 0;
  min-width: 0;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}
.dept-bar-value {
  color: var(--muted);
  font-size: 10px;
  white-space: nowrap;
}
.dept-bar-track {
  display: flex;
  align-items: flex-end;
  height: 150px;
  width: 34px;
  border-radius: 7px;
  background: var(--surface-muted);
  overflow: hidden;
}
.dept-bar-track span {
  display: block;
  width: 100%;
  border-radius: 7px;
  background: linear-gradient(180deg, #16857a, var(--primary));
}
.dept-bar-label {
  max-width: 100%;
  overflow: hidden;
  color: var(--muted);
  font-size: 10.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
