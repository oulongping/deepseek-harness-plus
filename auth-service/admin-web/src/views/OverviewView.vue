<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  fetchClients,
  fetchOverview,
  fetchQuotas,
  fetchUsage,
  type ClientRow,
  type OrgQuotaRow,
  type Overview,
  type UsageResponse,
} from '../api'
import { formatCurrency, formatNumber } from '../format'

const data = ref<Overview | null>(null)
const usage = ref<UsageResponse | null>(null)
const clients = ref<ClientRow[]>([])
const quotas = ref<OrgQuotaRow[]>([])
const loading = ref(false)
const error = ref('')

const modelShares = computed(() => {
  const models = usage.value?.models ?? []
  const total = models.reduce((sum, model) => sum + model.tokens, 0)
  return [...models]
    .sort((left, right) => right.tokens - left.tokens)
    .map((model) => ({
      ...model,
      percent: total > 0 ? Math.max(1, Math.round((model.tokens / total) * 100)) : 0,
    }))
})

const versionRows = computed(() => {
  const groups = new Map<string, { version: string; total: number; online: number }>()
  for (const client of clients.value) {
    const version = client.version ?? '未上报'
    const row = groups.get(version) ?? { version, total: 0, online: 0 }
    row.total += 1
    if (client.online) row.online += 1
    groups.set(version, row)
  }
  return [...groups.values()].sort((left, right) => right.total - left.total)
})

interface Attention {
  tone: 'bad' | 'warn' | 'info'
  label: string
  title: string
  detail: string
}

const attention = computed<Attention[]>(() => {
  const rows: Attention[] = []
  const nonCompliant = clients.value.filter((client) => !client.compliant).length
  if (nonCompliant > 0) {
    rows.push({
      tone: 'bad',
      label: '高',
      title: `${nonCompliant} 台客户端不符合策略`,
      detail: '版本、平台或必装更新未满足客户端策略。',
    })
  }
  const offline = clients.value.filter((client) => !client.online).length
  if (offline > 0) {
    rows.push({
      tone: 'warn',
      label: '中',
      title: `${offline} 台客户端离线`,
      detail: '超过心跳窗口未上报；可检查设备或网络。',
    })
  }
  const pending = clients.value.filter((client) => client.updateStatus === 'PENDING').length
  if (pending > 0) {
    rows.push({
      tone: 'info',
      label: '提示',
      title: `${pending} 台客户端待更新`,
      detail: '在“更新推送”中查看通道与灰度范围。',
    })
  }
  if ((data.value?.pendingReviews ?? 0) > 0) {
    rows.push({
      tone: 'warn',
      label: '待处理',
      title: `${data.value?.pendingReviews} 个插件等待审核`,
      detail: '在“插件市场”完成审核、签名与上架。',
    })
  }
  const nearLimit = quotas.value.filter(
    (row) => row.overLimitMembers + row.nearLimitMembers > 0,
  )
  if (nearLimit.length > 0) {
    rows.push({
      tone: 'warn',
      label: '提示',
      title: `${nearLimit.length} 个部门有成员额度达到 80%`,
      detail: nearLimit
        .map((row) => `${row.department} ${row.overLimitMembers} 人超额、${row.nearLimitMembers} 人接近上限`)
        .join('；'),
    })
  }
  return rows.slice(0, 5)
})

const nonCompliantClients = computed(() => clients.value.filter((client) => !client.compliant).length)
const offlineClients = computed(() => clients.value.filter((client) => !client.online).length)

const pendingCount = computed(
  () =>
    (data.value?.pendingReviews ?? 0) +
    nonCompliantClients.value +
    offlineClients.value,
)

const pendingDetail = computed(
  () =>
    `${data.value?.pendingReviews ?? 0} 插件审核 · ${nonCompliantClients.value} 客户端不合规 · ${offlineClients.value} 离线`,
)

const trendDays = computed(() => usage.value?.days ?? [])
const maxTrendTokens = computed(() =>
  Math.max(1, ...trendDays.value.map((day) => day.inputTokens + day.outputTokens)),
)
const maxTrendRequests = computed(() =>
  Math.max(1, ...trendDays.value.map((day) => day.requests)),
)

function trendX(index: number): number {
  const count = trendDays.value.length
  if (count <= 1) return 40
  return 40 + (index / (count - 1)) * 640
}

function trendY(value: number, max: number): number {
  return 210 - (value / max) * 170
}

const tokenLinePoints = computed(() =>
  trendDays.value
    .map((day, index) => `${trendX(index)},${trendY(day.inputTokens + day.outputTokens, maxTrendTokens.value)}`)
    .join(' '),
)

const requestLinePoints = computed(() =>
  trendDays.value
    .map((day, index) => `${trendX(index)},${trendY(day.requests, maxTrendRequests.value)}`)
    .join(' '),
)

const tokenAreaPoints = computed(() => {
  if (trendDays.value.length === 0) return ''
  const first = trendX(0)
  const last = trendX(trendDays.value.length - 1)
  return `${first},210 ${tokenLinePoints.value} ${last},210`
})

const donutColors = ['#24466f', '#16857a', '#c26f24', '#5b5f97', '#8ab4f8', '#b3261e']

const donutBackground = computed(() => {
  const models = modelShares.value
  const total = models.reduce((sum, model) => sum + model.tokens, 0)
  if (total <= 0) return '#eaeef3'
  let cursor = 0
  const stops = models.map((model, index) => {
    const start = (cursor / total) * 100
    cursor += model.tokens
    const end = (cursor / total) * 100
    return `${donutColors[index % donutColors.length]} ${start}% ${end}%`
  })
  return `conic-gradient(${stops.join(', ')})`
})

function dayLabel(value: string): string {
  return value.slice(5)
}

function showXLabel(index: number, count: number): boolean {
  const step = Math.max(1, Math.ceil(count / 6))
  return index === 0 || index === count - 1 || (index % step === 0 && count - 1 - index >= step)
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [overview, usageResponse, clientResponse, quotaResponse] = await Promise.all([
      fetchOverview(),
      fetchUsage(14),
      fetchClients(),
      fetchQuotas(),
    ])
    data.value = overview
    usage.value = usageResponse
    clients.value = clientResponse.clients
    quotas.value = quotaResponse.organizations
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    loading.value = false
  }
}

function exportReport(): void {
  if (!data.value) return
  const rows: string[][] = [
    ['指标', '数值'],
    ['企业成员', String(data.value.members)],
    ['启用账号', String(data.value.activeMembers)],
    ['禁用账号', String(data.value.disabledMembers)],
    ['活跃客户端', String(data.value.clients)],
    ['今日审计', String(data.value.auditToday)],
    ['待审核插件', String(data.value.pendingReviews)],
    ['本月 Token', String(data.value.usage.tokens)],
    ['本月输入 Token', String(data.value.usage.inputTokens)],
    ['本月输出 Token', String(data.value.usage.outputTokens)],
    ['本月请求', String(data.value.usage.requests)],
    ['本月成本', String(data.value.usage.cost)],
    [],
    ['模型', 'Token', '占比'],
    ...modelShares.value.map((model) => [model.model, String(model.tokens), `${model.percent}%`]),
    [],
    ['客户端版本', '在线', '总数'],
    ...versionRows.value.map((row) => [row.version, String(row.online), String(row.total)]),
    [],
    ['关注项', '级别', '说明'],
    ...attention.value.map((item) => [item.title, item.label, item.detail]),
  ]
  const csv = rows
    .map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(','))
    .join('\n')
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `overview-${new Date().toISOString().slice(0, 10)}.csv`
  anchor.click()
  URL.revokeObjectURL(url)
}

onMounted(load)
</script>

<template>
  <section>
    <div class="page-head">
      <div>
        <h1 class="page-title">企业概览</h1>
        <p class="page-sub">星云科技 · 私有化部署 · 数据来自本地身份服务与客户端上报</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn" :disabled="!data" @click="exportReport">导出报表</button>
        <button type="button" class="btn" :disabled="loading" @click="load">
          {{ loading ? '刷新中…' : '刷新' }}
        </button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="loading && !data" class="card empty">加载中…</div>

    <template v-if="data">
      <div class="kpi-grid six">
        <div class="kpi-card">
          <div class="kpi-label">企业成员</div>
          <div class="kpi-value">{{ formatNumber(data.members) }}</div>
          <div class="kpi-foot">{{ data.activeMembers }} 个启用账号</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">活跃客户端</div>
          <div class="kpi-value">{{ formatNumber(data.clients) }}</div>
          <div class="kpi-foot">绑定实例的账号</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">本月模型调用</div>
          <div class="kpi-value">{{ formatNumber(data.usage.requests) }}</div>
          <div class="kpi-foot">本月累计调用</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">本月 Token</div>
          <div class="kpi-value">{{ formatNumber(data.usage.tokens) }}</div>
          <div class="kpi-foot">输入 {{ formatNumber(data.usage.inputTokens) }}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">本月成本</div>
          <div class="kpi-value">{{ formatCurrency(data.usage.cost) }}</div>
          <div class="kpi-foot">按上报用量汇总</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">待处理</div>
          <div class="kpi-value">{{ pendingCount }}</div>
          <div class="kpi-foot">{{ pendingDetail }}</div>
        </div>
      </div>

      <div class="grid-2-1 mt-12">
        <div class="panel">
          <div class="panel-head">
            <div class="panel-title">Token 与请求趋势</div>
            <span class="tag tag-info">近 14 天</span>
          </div>
          <div class="panel-body">
            <div v-if="!usage || usage.summary.tokens === 0" class="empty-state">
              还没有客户端上报用量。
            </div>
            <div v-else class="line-chart">
              <div class="line-y left">
                <span>{{ formatNumber(maxTrendTokens) }}</span>
                <span>{{ formatNumber(Math.round(maxTrendTokens / 2)) }}</span>
                <span>0</span>
              </div>
              <div class="chart-scroll" tabindex="0" role="region" aria-label="Token 与请求趋势图，可横向滚动">
                <div class="chart-canvas">
                  <svg viewBox="0 0 720 230" preserveAspectRatio="none" class="line-svg" aria-hidden="true">
                    <line v-for="y in [40, 125, 210]" :key="y" x1="40" :y1="y" x2="680" :y2="y" class="grid-line" />
                    <polygon :points="tokenAreaPoints" class="area-token" />
                    <polyline :points="tokenLinePoints" class="line-token" />
                    <polyline :points="requestLinePoints" class="line-request" />
                  </svg>
                  <div class="line-x">
                    <template v-for="(day, index) in usage.days" :key="day.date">
                      <span
                        v-if="showXLabel(index, usage.days.length)"
                        :style="{
                          left: `${usage.days.length <= 1 ? 0 : (index / (usage.days.length - 1)) * 100}%`,
                          transform: index === 0 ? 'none' : index === usage.days.length - 1 ? 'translateX(-100%)' : 'translateX(-50%)',
                        }"
                      >{{ dayLabel(day.date) }}</span>
                    </template>
                  </div>
                </div>
              </div>
              <div class="chart-legend">
                <span><i class="legend-token" />Token</span>
                <span><i class="legend-request" />请求</span>
              </div>
            </div>
          </div>
        </div>
        <div class="panel">
          <div class="panel-head">
            <div class="panel-title">模型调用分布</div>
            <span class="tag">Token 占比</span>
          </div>
          <div class="panel-body">
            <div v-if="modelShares.length === 0" class="empty-state">暂无模型用量。</div>
            <div v-else class="donut-wrap">
              <div class="donut" :style="{ background: donutBackground }">
                <div class="donut-hole">
                  <strong>{{ formatNumber(data.usage.tokens) }}</strong>
                  <span>本月 Token</span>
                </div>
              </div>
              <div class="donut-legend">
                <div v-for="(model, index) in modelShares" :key="model.model" class="donut-legend-row">
                  <i :style="{ background: donutColors[index % donutColors.length] }" />
                  <span class="grow model-name" :title="model.model">{{ model.model }}</span>
                  <strong>{{ model.percent }}%</strong>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="grid-2 mt-12">
        <div class="panel">
          <div class="panel-head">
            <div class="panel-title">客户端版本分布</div>
            <span class="tag">{{ clients.length }} 台受管客户端</span>
          </div>
          <div class="panel-body">
            <div v-if="versionRows.length === 0" class="empty-state">还没有客户端上报版本。</div>
            <div v-else class="share-list">
              <div v-for="row in versionRows" :key="row.version" class="share-row">
                <div class="share-head">
                  <span class="cell-strong mono version-name" :title="row.version">{{ row.version }}</span>
                  <span class="cell-muted share-meta">{{ row.online }} 在线 / {{ row.total }} 台</span>
                </div>
                <div class="progress">
                  <span :style="{ width: `${Math.max(2, Math.round((row.total / clients.length) * 100))}%` }" />
                </div>
              </div>
            </div>
          </div>
        </div>
        <div class="panel">
          <div class="panel-head">
            <div class="panel-title">需要关注</div>
            <span class="tag">按影响范围排序</span>
          </div>
          <div class="panel-body">
            <div v-if="attention.length === 0" class="empty-state">当前没有需要处理的告警。</div>
            <div v-else class="attention-list">
              <div v-for="item in attention" :key="item.title" class="attention-row">
                <span class="tag" :class="item.tone === 'bad' ? 'tag-bad' : item.tone === 'warn' ? 'tag-warn' : 'tag-info'">
                  {{ item.label }}
                </span>
                <div class="attention-main">
                  <div class="cell-strong">{{ item.title }}</div>
                  <div class="cell-muted">{{ item.detail }}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.kpi-grid.six {
  grid-template-columns: repeat(auto-fit, minmax(158px, 1fr));
}
.page-head > :first-child,
.panel-title {
  min-width: 0;
  overflow-wrap: anywhere;
}
.kpi-foot {
  line-height: 1.45;
  overflow-wrap: anywhere;
}
.grid-2-1 {
  display: grid;
  grid-template-columns: minmax(0, 1.65fr) minmax(0, 1fr);
  gap: 12px;
}
.line-chart {
  position: relative;
  padding-top: 4px;
}
.chart-scroll {
  min-width: 0;
  margin-left: 38px;
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scrollbar-gutter: stable;
}
.chart-scroll:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 3px;
}
.chart-canvas {
  min-width: 520px;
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
  top: 39px;
  left: 0;
  z-index: 1;
  width: 34px;
  height: 148px;
  color: var(--muted);
  background: var(--surface);
  font-size: 9.5px;
  pointer-events: none;
}
.line-y span {
  position: absolute;
  right: 0;
  transform: translateY(-50%);
}
.line-y span:nth-child(1) {
  top: 0;
}
.line-y span:nth-child(2) {
  top: 50%;
}
.line-y span:nth-child(3) {
  top: 100%;
}
.line-y.left {
  left: 0;
}
.line-x {
  position: relative;
  height: 18px;
  margin: 0 5.5556%;
  color: var(--muted);
  font-size: 9px;
}
.line-x span {
  position: absolute;
  top: 0;
  white-space: nowrap;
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
.donut-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  padding-top: 2px;
}
.donut {
  width: 168px;
  height: 168px;
  border-radius: 50%;
  display: grid;
  place-items: center;
}
.donut-hole {
  width: 112px;
  height: 112px;
  border-radius: 50%;
  background: var(--surface);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}
.donut-hole strong {
  font-size: 20px;
  letter-spacing: -0.02em;
}
.donut-hole span {
  color: var(--muted);
  font-size: 10.5px;
}
.donut-legend {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.donut-legend-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11.5px;
}
.donut-legend-row i {
  width: 9px;
  height: 9px;
  border-radius: 3px;
  flex: 0 0 auto;
}
.donut-legend-row strong {
  flex: 0 0 auto;
  font-variant-numeric: tabular-nums;
}
.model-name,
.version-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.share-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.share-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.share-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}
.share-meta {
  flex: 0 0 auto;
}
.attention-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.attention-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 9px 0;
  border-bottom: 1px solid var(--border);
}
.attention-row:last-child {
  border-bottom: 0;
}
.attention-main {
  min-width: 0;
  overflow-wrap: anywhere;
}
.attention-row > .tag {
  flex: 0 0 auto;
}
@media (max-width: 1100px) {
  .kpi-grid.six {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 900px) {
  .grid-2-1 {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 760px) {
  .page-actions {
    width: 100%;
  }
  .page-actions .btn {
    flex: 1 1 auto;
  }
  .panel-head {
    flex-wrap: wrap;
  }
  .donut-wrap {
    align-items: stretch;
  }
  .donut {
    align-self: center;
  }
  .share-head {
    align-items: flex-start;
    flex-wrap: wrap;
    gap: 4px 10px;
  }
  .share-meta {
    white-space: normal;
  }
}
@media (max-width: 420px) {
  .kpi-grid.six {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 9px;
  }
  .kpi-card {
    padding: 13px;
  }
  .kpi-value {
    font-size: 21px;
    overflow-wrap: anywhere;
    white-space: normal;
  }
  .attention-row {
    flex-wrap: wrap;
    gap: 6px;
  }
}
</style>
