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
  const nearLimit = quotas.value.filter((row) => row.overLimitMembers + row.nearLimitMembers > 0)
  if (nearLimit.length > 0) {
    rows.push({
      tone: 'warn',
      label: '提示',
      title: `${nearLimit.length} 个部门有成员额度达到 80%`,
      detail: nearLimit
        .map(
          (row) =>
            `${row.department} ${row.overLimitMembers} 人超额、${row.nearLimitMembers} 人接近上限`,
        )
        .join('；'),
    })
  }
  return rows.slice(0, 5)
})

const nonCompliantClients = computed(() => clients.value.filter((client) => !client.compliant).length)
const offlineClients = computed(() => clients.value.filter((client) => !client.online).length)

const pendingCount = computed(
  () => (data.value?.pendingReviews ?? 0) + nonCompliantClients.value + offlineClients.value,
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
  return 200 - (value / max) * 160
}

const tokenLinePoints = computed(() =>
  trendDays.value
    .map(
      (day, index) =>
        `${trendX(index)},${trendY(day.inputTokens + day.outputTokens, maxTrendTokens.value)}`,
    )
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
  return `${first},200 ${tokenLinePoints.value} ${last},200`
})

const donutColors = [
  'var(--series-1)',
  'var(--series-2)',
  'var(--series-3)',
  'var(--series-4)',
  'var(--series-5)',
  'var(--series-6)',
]

const donutBackground = computed(() => {
  const models = modelShares.value
  const total = models.reduce((sum, model) => sum + model.tokens, 0)
  if (total <= 0) return 'var(--surface-3)'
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
  <section class="page">
    <div class="page-head">
      <div>
        <h1 class="page-title">企业概览</h1>
        <p class="page-sub">
          成员、客户端、模型用量与待处理事项一览；数据来自本地身份服务与客户端上报。
        </p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn" :disabled="!data" @click="exportReport">导出报表</button>
        <button type="button" class="btn btn-primary" :disabled="loading" @click="load">
          {{ loading ? '刷新中…' : '刷新' }}
        </button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="loading && !data" class="card">
      <div class="loading-row"><span class="spinner" aria-hidden="true"></span>正在加载概览…</div>
    </div>

    <template v-if="data">
      <div class="stat-grid cols-3">
        <article class="stat">
          <div class="stat-head">
            <span class="stat-label">企业成员</span>
            <span class="stat-icon">
              <svg viewBox="0 0 24 24"><use href="#i-users" /></svg>
            </span>
          </div>
          <div class="stat-value">{{ formatNumber(data.members) }}</div>
          <div class="stat-foot">
            {{ data.activeMembers }} 个启用 · {{ data.disabledMembers }} 个停用
          </div>
        </article>

        <article class="stat">
          <div class="stat-head">
            <span class="stat-label">活跃客户端</span>
            <span class="stat-icon info">
              <svg viewBox="0 0 24 24"><use href="#i-monitor" /></svg>
            </span>
          </div>
          <div class="stat-value">{{ formatNumber(data.clients) }}</div>
          <div class="stat-foot">绑定实例的账号</div>
        </article>

        <article class="stat">
          <div class="stat-head">
            <span class="stat-label">本月模型调用</span>
            <span class="stat-icon">
              <svg viewBox="0 0 24 24"><use href="#i-chart" /></svg>
            </span>
          </div>
          <div class="stat-value">{{ formatNumber(data.usage.requests) }}</div>
          <div class="stat-foot">本月累计请求</div>
        </article>

        <article class="stat">
          <div class="stat-head">
            <span class="stat-label">本月 Token</span>
            <span class="stat-icon">
              <svg viewBox="0 0 24 24"><use href="#i-sparkles" /></svg>
            </span>
          </div>
          <div class="stat-value">{{ formatNumber(data.usage.tokens) }}</div>
          <div class="stat-foot">
            输入 {{ formatNumber(data.usage.inputTokens) }} · 输出
            {{ formatNumber(data.usage.outputTokens) }}
          </div>
        </article>

        <article class="stat">
          <div class="stat-head">
            <span class="stat-label">本月成本</span>
            <span class="stat-icon ok">
              <svg viewBox="0 0 24 24"><use href="#i-wallet" /></svg>
            </span>
          </div>
          <div class="stat-value">{{ formatCurrency(data.usage.cost) }}</div>
          <div class="stat-foot">按上报用量汇总</div>
        </article>

        <article class="stat">
          <div class="stat-head">
            <span class="stat-label">待处理</span>
            <span class="stat-icon" :class="pendingCount > 0 ? 'warn' : 'ok'">
              <svg viewBox="0 0 24 24"><use href="#i-shield" /></svg>
            </span>
          </div>
          <div class="stat-value">{{ pendingCount }}</div>
          <div class="stat-foot">{{ pendingDetail }}</div>
        </article>
      </div>

      <article class="card">
          <header class="card-head">
            <div>
              <div class="card-title">Token 与请求趋势</div>
              <div class="card-sub">近 14 天客户端上报</div>
            </div>
            <div class="chart-legend">
              <span><i class="legend-line token" />Token</span>
              <span><i class="legend-line request" />请求</span>
            </div>
          </header>
          <div class="card-body">
            <div v-if="!usage || usage.summary.tokens === 0" class="empty">
              <span class="empty-icon">
                <svg viewBox="0 0 24 24"><use href="#i-chart" /></svg>
              </span>
              <span class="empty-title">还没有用量数据</span>
              <span class="empty-sub">客户端开始上报后，这里会显示每日 Token 与请求趋势。</span>
            </div>
            <div v-else>
              <div class="trend-scroll" tabindex="0" role="region" aria-label="Token 与请求趋势图，可横向滚动">
                <div class="trend-canvas">
                  <svg viewBox="0 0 720 200" preserveAspectRatio="none" class="trend-svg" aria-hidden="true">
                    <defs>
                      <linearGradient id="trend-token" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0" stop-color="#4f46e5" stop-opacity="0.2" />
                        <stop offset="1" stop-color="#4f46e5" stop-opacity="0" />
                      </linearGradient>
                    </defs>
                    <line v-for="y in [40, 120, 200]" :key="y" x1="40" :y1="y" x2="680" :y2="y" class="grid-line" />
                    <polygon :points="tokenAreaPoints" fill="url(#trend-token)" />
                    <polyline :points="tokenLinePoints" class="line-token" />
                    <polyline :points="requestLinePoints" class="line-request" />
                  </svg>
                  <div class="trend-y">
                    <span>{{ formatNumber(maxTrendTokens) }}</span>
                    <span>{{ formatNumber(Math.round(maxTrendTokens / 2)) }}</span>
                    <span>0</span>
                  </div>
                  <div class="trend-x">
                    <template v-for="(day, index) in usage.days" :key="day.date">
                      <span
                        v-if="showXLabel(index, usage.days.length)"
                        :style="{
                          left: `${usage.days.length <= 1 ? 0 : (index / (usage.days.length - 1)) * 100}%`,
                          transform:
                            index === 0
                              ? 'none'
                              : index === usage.days.length - 1
                                ? 'translateX(-100%)'
                                : 'translateX(-50%)',
                        }"
                        >{{ dayLabel(day.date) }}</span
                      >
                    </template>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </article>

      <div class="grid-3">
        <article class="card">
          <header class="card-head">
            <div>
              <div class="card-title">模型调用分布</div>
              <div class="card-sub">按 Token 占比</div>
            </div>
          </header>
          <div class="card-body">
            <div v-if="modelShares.length === 0" class="empty">
              <span class="empty-icon">
                <svg viewBox="0 0 24 24"><use href="#i-sparkles" /></svg>
              </span>
              <span class="empty-title">暂无模型用量</span>
              <span class="empty-sub">模型被调用后，这里会显示各模型的 Token 占比。</span>
            </div>
            <div v-else class="donut-wrap">
              <div class="donut" :style="{ background: donutBackground }">
                <div class="donut-hole">
                  <strong>{{ formatNumber(data.usage.tokens) }}</strong>
                  <span>本月 Token</span>
                </div>
              </div>
              <div class="series-list">
                <div v-for="(model, index) in modelShares" :key="model.model" class="donut-row">
                  <i class="legend-swatch" :style="{ background: donutColors[index % donutColors.length] }" />
                  <span class="grow truncate" :title="model.model">{{ model.model }}</span>
                  <span class="muted num">{{ formatNumber(model.tokens) }}</span>
                  <strong class="num">{{ model.percent }}%</strong>
                </div>
              </div>
            </div>
          </div>
        </article>

        <article class="card">
          <header class="card-head">
            <div>
              <div class="card-title">客户端版本分布</div>
              <div class="card-sub">按安装数量排序</div>
            </div>
            <span class="badge">{{ clients.length }} 台受管客户端</span>
          </header>
          <div class="card-body">
            <div v-if="versionRows.length === 0" class="empty">
              <span class="empty-icon">
                <svg viewBox="0 0 24 24"><use href="#i-monitor" /></svg>
              </span>
              <span class="empty-title">还没有客户端上报版本</span>
              <span class="empty-sub">客户端首次启动并登录后会在这里出现。</span>
            </div>
            <div v-else class="series-list">
              <div v-for="row in versionRows" :key="row.version" class="series-row">
                <div class="series-head">
                  <span class="mono truncate" :title="row.version">{{ row.version }}</span>
                  <span class="muted nowrap">{{ row.online }} 在线 / {{ row.total }} 台</span>
                </div>
                <div class="progress">
                  <span :style="{ width: `${Math.max(2, Math.round((row.total / clients.length) * 100))}%` }" />
                </div>
              </div>
            </div>
          </div>
        </article>

        <article class="card">
          <header class="card-head">
            <div>
              <div class="card-title">需要关注</div>
              <div class="card-sub">按影响范围排序</div>
            </div>
            <span class="badge" :class="attention.length > 0 ? 'badge-warn' : 'badge-ok'">
              {{ attention.length > 0 ? `${attention.length} 项` : '全部正常' }}
            </span>
          </header>
          <div class="card-body">
            <div v-if="attention.length === 0" class="empty">
              <span class="empty-icon">
                <svg viewBox="0 0 24 24"><use href="#i-shield" /></svg>
              </span>
              <span class="empty-title">当前没有需要处理的告警</span>
              <span class="empty-sub">客户端策略、更新与额度都在正常范围内。</span>
            </div>
            <div v-else class="list">
              <div v-for="item in attention" :key="item.title" class="list-row">
                <span
                  class="badge"
                  :class="item.tone === 'bad' ? 'badge-bad' : item.tone === 'warn' ? 'badge-warn' : 'badge-info'"
                >
                  {{ item.label }}
                </span>
                <div class="list-main">
                  <div class="list-title">{{ item.title }}</div>
                  <div class="list-sub">{{ item.detail }}</div>
                </div>
              </div>
            </div>
          </div>
        </article>
      </div>
    </template>
  </section>
</template>

<style scoped>
.trend-scroll {
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scrollbar-gutter: stable;
}

.trend-scroll:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 3px;
}

.trend-canvas {
  position: relative;
  min-width: 520px;
  padding: 4px 0 22px 40px;
}

.trend-svg {
  display: block;
  width: 100%;
  height: 240px;
  overflow: visible;
}

.line-token {
  fill: none;
  stroke: var(--series-1);
  stroke-width: 2;
  stroke-linejoin: round;
  stroke-linecap: round;
  vector-effect: non-scaling-stroke;
}

.line-request {
  fill: none;
  stroke: var(--series-3);
  stroke-width: 1.6;
  stroke-dasharray: 4 4;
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
  height: 240px;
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
  top: 48px;
}

.trend-y span:nth-child(2) {
  top: 144px;
}

.trend-y span:nth-child(3) {
  top: 240px;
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

.donut-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 18px;
}

.donut {
  display: grid;
  place-items: center;
  width: 164px;
  height: 164px;
  border-radius: 50%;
}

.donut-hole {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  width: 110px;
  height: 110px;
  border-radius: 50%;
  background: var(--surface);
  box-shadow: inset 0 0 0 1px var(--line);
}

.donut-hole strong {
  font-size: 20px;
  font-weight: 600;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
}

.donut-hole span {
  color: var(--ink-3);
  font-size: 11px;
}

.donut-wrap .series-list {
  width: 100%;
  gap: 9px;
}

.donut-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
}

.donut-row strong {
  flex: 0 0 auto;
  min-width: 38px;
  text-align: right;
  font-weight: 600;
}

.donut-row .muted {
  font-size: 11.5px;
}

@media (max-width: 820px) {
  .donut-wrap {
    align-items: stretch;
  }

  .donut {
    align-self: center;
  }

  .series-head {
    flex-wrap: wrap;
    gap: 2px 10px;
  }
}
</style>
