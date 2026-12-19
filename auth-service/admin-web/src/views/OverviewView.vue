<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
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
import { latestClientRows } from '../clients'

const router = useRouter()
const data = ref<Overview | null>(null)
const usage = ref<UsageResponse | null>(null)
const clients = ref<ClientRow[]>([])
const quotas = ref<OrgQuotaRow[]>([])
const loading = ref(false)
const error = ref('')
const rangeDays = ref(14)

const rangeOptions = [
  { value: 14, label: '14 天' },
  { value: 30, label: '30 天' },
]

const latestClients = computed(() => latestClientRows(clients.value))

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
  for (const client of latestClients.value) {
    const version = client.version ?? '未上报'
    const row = groups.get(version) ?? { version, total: 0, online: 0 }
    row.total += 1
    if (client.online) row.online += 1
    groups.set(version, row)
  }
  return [...groups.values()].sort((left, right) => right.total - left.total)
})

const maxVersionTotal = computed(() =>
  Math.max(1, ...versionRows.value.map((row) => row.total)),
)

const deptShares = computed(() => {
  const rows = [...(usage.value?.departments ?? [])].sort(
    (left, right) => right.tokens - left.tokens,
  )
  const max = Math.max(1, ...rows.map((row) => row.tokens))
  return rows.map((row) => ({
    ...row,
    width: Math.max(2, Math.round((row.tokens / max) * 100)),
  }))
})

interface Attention {
  tone: 'bad' | 'warn' | 'info'
  label: string
  title: string
  detail: string
  to: string
}

const attention = computed<Attention[]>(() => {
  const rows: Attention[] = []
  const nonCompliant = latestClients.value.filter((client) => !client.compliant).length
  if (nonCompliant > 0) {
    rows.push({
      tone: 'bad',
      label: '高',
      title: `${nonCompliant} 台客户端不符合策略`,
      detail: '版本、平台或必装更新未满足客户端策略。',
      to: '/clients',
    })
  }
  const offline = latestClients.value.filter((client) => !client.online).length
  if (offline > 0) {
    rows.push({
      tone: 'warn',
      label: '中',
      title: `${offline} 台客户端离线`,
      detail: '超过心跳窗口未上报；可检查设备或网络。',
      to: '/clients',
    })
  }
  const pending = latestClients.value.filter((client) => client.updateStatus === 'PENDING').length
  if (pending > 0) {
    rows.push({
      tone: 'info',
      label: '提示',
      title: `${pending} 台客户端待更新`,
      detail: '在“更新推送”中查看通道与灰度范围。',
      to: '/updates',
    })
  }
  if ((data.value?.pendingReviews ?? 0) > 0) {
    rows.push({
      tone: 'warn',
      label: '待处理',
      title: `${data.value?.pendingReviews} 个插件等待审核`,
      detail: '在“插件市场”完成审核、签名与上架。',
      to: '/plugins',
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
      to: '/quota',
    })
  }
  return rows.slice(0, 5)
})

const nonCompliantClients = computed(() => latestClients.value.filter((client) => !client.compliant).length)
const offlineClients = computed(() => latestClients.value.filter((client) => !client.online).length)
const onlineClients = computed(() => latestClients.value.filter((client) => client.online).length)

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
  return `${first},210 ${tokenLinePoints.value} ${last},210`
})

const trendDots = computed(() => {
  const days = trendDays.value
  if (days.length === 0) return []
  const tokenValue = (day: (typeof days)[number]) => day.inputTokens + day.outputTokens
  const peakIndex = days.reduce(
    (best, day, index) => (tokenValue(day) > tokenValue(days[best]) ? index : best),
    0,
  )
  const lastIndex = days.length - 1
  const indexes = peakIndex === lastIndex ? [lastIndex] : [peakIndex, lastIndex]
  return indexes.map((index) => ({
    key: `dot-${index}`,
    cx: trendX(index),
    cy: trendY(tokenValue(days[index]), maxTrendTokens.value),
  }))
})

const averageDailyTokens = computed(() => Math.round((usage.value?.summary.tokens ?? 0) / Math.max(1, rangeDays.value)))

const lastReportedLabel = computed(() => {
  const days = trendDays.value
  const last = [...days].reverse().find((day) => day.inputTokens + day.outputTokens > 0)
  return last?.date ?? '暂无上报'
})

function selectRange(days: number): void {
  if (rangeDays.value === days) return
  rangeDays.value = days
  void load()
}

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
      fetchUsage(rangeDays.value),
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
    ['活跃客户端', String(latestClients.value.length)],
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
        <button type="button" class="btn" :disabled="!data" @click="exportReport">
          <svg class="i"><use href="#i-download" /></svg>
          导出报表
        </button>
        <button type="button" class="btn btn-primary" :disabled="loading" @click="load">
          <svg class="i"><use href="#i-refresh" /></svg>
          {{ loading ? '刷新中…' : '刷新' }}
        </button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="loading && !data" class="card">
      <div class="loading-row"><span class="spinner" aria-hidden="true"></span>正在加载概览…</div>
    </div>

    <template v-if="data">
      <div class="metrics">
        <article class="metric">
          <div class="metric-label">
            <span class="metric-icon brand"><svg class="i"><use href="#i-users" /></svg></span>企业成员
          </div>
          <div class="metric-value">{{ formatNumber(data.members) }}</div>
          <div class="metric-foot">
            {{ data.activeMembers }} 个启用 · {{ data.disabledMembers }} 个停用
          </div>
        </article>

        <article class="metric">
          <div class="metric-label">
            <span class="metric-icon info"><svg class="i"><use href="#i-monitor" /></svg></span>活跃客户端
          </div>
          <div class="metric-value">{{ formatNumber(latestClients.length) }} <small>台</small></div>
          <div class="metric-foot">
            {{ onlineClients }} 台在线 · {{ offlineClients }} 台离线
          </div>
        </article>

        <article class="metric">
          <div class="metric-label">
            <span class="metric-icon"><svg class="i"><use href="#i-sparkles" /></svg></span>本月 Token
          </div>
          <div class="metric-value">{{ formatNumber(data.usage.tokens) }}</div>
          <div class="metric-foot">
            输入 {{ formatNumber(data.usage.inputTokens) }} · 输出
            {{ formatNumber(data.usage.outputTokens) }}
          </div>
        </article>

        <article class="metric">
          <div class="metric-label">
            <span class="metric-icon ok"><svg class="i"><use href="#i-wallet" /></svg></span>本月成本
          </div>
          <div class="metric-value">{{ formatCurrency(data.usage.cost) }}</div>
          <div class="metric-foot">
            {{ formatNumber(data.usage.requests) }} 次请求 · 今日审计 {{ data.auditToday }} 条
          </div>
        </article>
      </div>

      <div class="grid-main-side">
        <article class="card">
          <header class="card-head">
            <div>
              <div class="card-title">Token 与请求趋势</div>
              <div class="card-sub">
                近 {{ rangeDays }} 天客户端上报 · 近日均 {{ formatNumber(averageDailyTokens) }} Token
              </div>
            </div>
            <div class="row row-wrap">
              <div class="legend">
                <span><i class="line brand"></i>Token</span>
                <span><i class="line amber"></i>请求</span>
              </div>
              <div class="seg" role="group" aria-label="统计窗口">
                <button
                  v-for="option in rangeOptions"
                  :key="option.value"
                  type="button"
                  :class="{ active: rangeDays === option.value }"
                  :aria-pressed="rangeDays === option.value"
                  @click="selectRange(option.value)"
                >{{ option.label }}</button>
              </div>
            </div>
          </header>
          <div class="card-body">
            <div v-if="!usage || usage.summary.tokens === 0" class="empty">
              <span class="empty-icon"><svg class="i"><use href="#i-chart" /></svg></span>
              <span class="empty-title">还没有用量数据</span>
              <span class="empty-sub">客户端开始上报后，这里会显示每日 Token 与请求趋势。</span>
            </div>
            <div v-else class="chart-box">
              <svg viewBox="0 0 720 230" preserveAspectRatio="none" class="chart-svg" aria-hidden="true">
                <defs>
                  <linearGradient id="overview-area" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stop-color="#4d6bfe" stop-opacity="0.18" />
                    <stop offset="1" stop-color="#4d6bfe" stop-opacity="0" />
                  </linearGradient>
                </defs>
                <line v-for="y in [40, 125, 210]" :key="y" x1="40" :y1="y" x2="680" :y2="y" class="chart-grid" />
                <polygon fill="url(#overview-area)" :points="tokenAreaPoints" />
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
                <span>{{ formatNumber(maxTrendTokens) }}</span>
                <span>{{ formatNumber(Math.round(maxTrendTokens / 2)) }}</span>
                <span>0</span>
              </div>
              <div class="chart-y request-axis" title="请求数（右轴）">
                <span>{{ formatNumber(maxTrendRequests) }}</span>
                <span>{{ formatNumber(Math.round(maxTrendRequests / 2)) }}</span>
                <span>0</span>
              </div>
              <div class="chart-x">
                <template v-for="(day, index) in usage.days" :key="day.date">
                  <span
                    v-if="showXLabel(index, usage.days.length)"
                    :style="{
                      left: `${usage.days.length <= 1 ? 0 : (index / (usage.days.length - 1)) * 100}%`,
                    }"
                  >{{ dayLabel(day.date) }}</span>
                </template>
              </div>
            </div>
          </div>
          <div class="card-foot">
            <span>最近一次上报：{{ lastReportedLabel }}</span>
            <span>Token 与请求分别按各自峰值归一化</span>
          </div>
        </article>

        <article class="card">
          <header class="card-head">
            <div>
              <div class="card-title">需要关注</div>
              <div class="card-sub">按影响范围排序</div>
            </div>
            <span class="badge" :class="attention.length > 0 ? 'badge-warn' : 'badge-ok'">
              <span class="dot"></span>{{ attention.length > 0 ? `${attention.length} 项` : '全部正常' }}
            </span>
          </header>
          <div v-if="attention.length === 0" class="empty">
            <span class="empty-icon"><svg class="i"><use href="#i-shield" /></svg></span>
            <span class="empty-title">当前没有需要处理的告警</span>
            <span class="empty-sub">客户端策略、更新与额度都在正常范围内。</span>
          </div>
          <div v-else class="attention-list">
            <div
              v-for="item in attention"
              :key="item.title"
              class="attention-item"
              role="button"
              tabindex="0"
              @click="router.push(item.to)"
              @keydown.enter="router.push(item.to)"
            >
              <span class="attention-bar" :class="item.tone === 'bad' ? 'bad' : item.tone === 'info' ? 'info' : ''" />
              <div class="grow">
                <div class="attention-title">
                  {{ item.title }}
                  <span
                    class="badge"
                    :class="item.tone === 'bad' ? 'badge-bad' : item.tone === 'warn' ? 'badge-warn' : 'badge-info'"
                  >{{ item.label }}</span>
                </div>
                <div class="attention-desc">{{ item.detail }}</div>
              </div>
              <svg class="i"><use href="#i-chevron-r" /></svg>
            </div>
          </div>
          <div class="card-foot">
            <span>点击任意项跳转到对应管理页面</span>
            <span>更新于 刚刚</span>
          </div>
        </article>
      </div>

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
              <span class="empty-icon"><svg class="i"><use href="#i-sparkles" /></svg></span>
              <span class="empty-title">暂无模型用量</span>
              <span class="empty-sub">模型被调用后，这里会显示各模型的 Token 占比。</span>
            </div>
            <div v-else class="donut-wrap">
              <div class="donut overview-donut" :style="{ background: donutBackground }">
                <div class="donut-center">
                  <strong>{{ formatNumber(data.usage.tokens) }}</strong>
                  <span>本月 Token</span>
                </div>
              </div>
              <div class="donut-legend">
                <div
                  v-for="(model, index) in modelShares.slice(0, 5)"
                  :key="model.model"
                  class="donut-item"
                  :title="`${model.model} · ${formatNumber(model.tokens)} Token`"
                >
                  <i :style="{ background: donutColors[index % donutColors.length] }" />
                  <span class="name">{{ model.model }}</span>
                  <span class="pct">{{ model.percent }}%</span>
                </div>
              </div>
            </div>
          </div>
          <div class="card-foot">
            <span>{{ modelShares.length }} 个活跃模型</span>
            <button type="button" class="btn-link" @click="router.push('/models')">模型配置 →</button>
          </div>
        </article>

        <article class="card">
          <header class="card-head">
            <div>
              <div class="card-title">客户端版本分布</div>
              <div class="card-sub">按安装数量排序 · {{ onlineClients }} 台在线</div>
            </div>
            <span class="badge">{{ latestClients.length }} 台</span>
          </header>
          <div class="card-body">
            <div v-if="versionRows.length === 0" class="empty">
              <span class="empty-icon"><svg class="i"><use href="#i-monitor" /></svg></span>
              <span class="empty-title">还没有客户端上报版本</span>
              <span class="empty-sub">客户端首次启动并登录后会在这里出现。</span>
            </div>
            <div v-else class="bar-list">
              <div v-for="row in versionRows.slice(0, 6)" :key="row.version" class="bar-row">
                <span class="bar-label mono" :title="row.version">{{ row.version }}</span>
                <div class="progress" :class="row.online === row.total ? 'ok' : ''">
                  <span :style="{ width: `${Math.max(2, Math.round((row.total / maxVersionTotal) * 100))}%` }" />
                </div>
                <span class="bar-value">{{ row.total }} 台</span>
              </div>
            </div>
          </div>
          <div class="card-foot">
            <span>{{ latestClients.length }} 台受管 · {{ nonCompliantClients }} 台不符合策略</span>
            <button type="button" class="btn-link" @click="router.push('/updates')">更新推送 →</button>
          </div>
        </article>

        <article class="card">
          <header class="card-head">
            <div>
              <div class="card-title">部门本月用量</div>
              <div class="card-sub">按 Token 汇总</div>
            </div>
          </header>
          <div class="card-body">
            <div v-if="deptShares.length === 0" class="empty">
              <span class="empty-icon"><svg class="i"><use href="#i-users" /></svg></span>
              <span class="empty-title">暂无部门用量</span>
              <span class="empty-sub">成员产生模型调用后，这里会显示部门 Token 用量。</span>
            </div>
            <div v-else class="bar-list">
              <div v-for="row in deptShares.slice(0, 6)" :key="row.department" class="bar-row">
                <span class="bar-label" :title="row.department">{{ row.department }}</span>
                <div class="progress"><span :style="{ width: `${row.width}%` }" /></div>
                <span class="bar-value">{{ formatNumber(row.tokens) }}</span>
              </div>
            </div>
          </div>
          <div class="card-foot">
            <span>共 {{ deptShares.length }} 个部门</span>
            <button type="button" class="btn-link" @click="router.push('/usage')">使用分析 →</button>
          </div>
        </article>
      </div>
    </template>
  </section>
</template>

<style scoped>
.overview-donut {
  width: 128px;
  height: 128px;
}

.overview-donut::after {
  inset: 23px;
}
</style>
