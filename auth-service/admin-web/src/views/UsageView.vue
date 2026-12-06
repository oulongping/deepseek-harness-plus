<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { fetchReconciliation, fetchUsage, exportUsage, type ReconciliationResponse, type UsageResponse } from '../api'
import { formatCurrency, formatNumber } from '../format'

const days = ref(30)
const data = ref<UsageResponse | null>(null)
const reconciliation = ref<ReconciliationResponse | null>(null)
const loading = ref(false)
const error = ref('')

const maxDayTokens = computed(() => {
  if (!data.value) return 0
  return Math.max(1, ...data.value.days.map((day) => day.inputTokens + day.outputTokens))
})

function dayHeight(day: { inputTokens: number; outputTokens: number }): string {
  const value = day.inputTokens + day.outputTokens
  return `${Math.max(2, Math.round((value / maxDayTokens.value) * 100))}%`
}

function dayLabel(value: string): string {
  return value.slice(5)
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
        <button type="button" class="btn" @click="downloadExport">导出 CSV</button>
        <button type="button" class="btn" :disabled="loading" @click="load">
          {{ loading ? '加载中…' : '刷新' }}
        </button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="loading && !data" class="card empty">加载中…</div>

    <template v-if="data">
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Token 总量</div>
          <div class="kpi-value">{{ formatNumber(data.summary.tokens) }}</div>
          <div class="kpi-foot">输入 {{ formatNumber(data.summary.inputTokens) }} · 输出 {{ formatNumber(data.summary.outputTokens) }}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">请求次数</div>
          <div class="kpi-value">{{ formatNumber(data.summary.requests) }}</div>
          <div class="kpi-foot">窗口内 {{ data.windowDays }} 天</div>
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

      <div class="panel mt-12">
        <div class="panel-head">
          <div class="panel-title">每日 Token</div>
          <span class="tag">用量趋势</span>
        </div>
        <div class="panel-body">
          <div v-if="data.summary.tokens === 0" class="empty-state">
            还没有客户端上报用量。客户端接入用量上报后，这里会显示趋势。
          </div>
          <div v-else class="chart-bars">
            <div v-for="day in data.days" :key="day.date" class="chart-bar">
              <div class="chart-bar-fill" :style="{ height: dayHeight(day) }" :title="`${day.date} · ${formatNumber(day.inputTokens + day.outputTokens)}`" />
              <span class="chart-bar-label">{{ dayLabel(day.date) }}</span>
            </div>
          </div>
        </div>
      </div>

      <div class="grid-2 mt-12">
        <div class="panel">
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
        <div class="panel">
          <div class="panel-head"><div class="panel-title">按部门</div><span class="tag">本月</span></div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>部门</th><th>成员</th><th>Token</th><th>成本</th></tr></thead>
              <tbody>
                <tr v-if="data.departments.length === 0"><td colspan="4" class="empty">暂无部门用量</td></tr>
                <tr v-for="row in data.departments" :key="row.department">
                  <td class="cell-strong">{{ row.department }}</td>
                  <td>{{ row.members }}</td>
                  <td>{{ formatNumber(row.tokens) }}</td>
                  <td>{{ formatCurrency(row.cost) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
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
