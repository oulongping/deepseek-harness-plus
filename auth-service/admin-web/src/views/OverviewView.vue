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
import { formatCurrency, formatDate, formatNumber } from '../format'

const data = ref<Overview | null>(null)
const usage = ref<UsageResponse | null>(null)
const clients = ref<ClientRow[]>([])
const quotas = ref<OrgQuotaRow[]>([])
const loading = ref(false)
const error = ref('')
const copied = ref(false)

const maxDayTokens = computed(() => {
  if (!usage.value) return 1
  return Math.max(1, ...usage.value.days.map((day) => day.inputTokens + day.outputTokens))
})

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
  const nearLimit = quotas.value.filter((row) => row.monthlyTokens > 0 && row.tokenPercent >= 80)
  if (nearLimit.length > 0) {
    rows.push({
      tone: 'warn',
      label: '提示',
      title: `${nearLimit.length} 个部门额度使用超过 80%`,
      detail: nearLimit.map((row) => `${row.department} ${row.tokenPercent}%`).join('、'),
    })
  }
  return rows.slice(0, 5)
})

function dayHeight(day: { inputTokens: number; outputTokens: number }): string {
  return `${Math.max(2, Math.round(((day.inputTokens + day.outputTokens) / maxDayTokens.value) * 100))}%`
}

function dayLabel(value: string): string {
  return value.slice(5)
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

async function copyIndex(): Promise<void> {
  if (!data.value) return
  try {
    await navigator.clipboard.writeText(data.value.indexUrl)
    copied.value = true
    setTimeout(() => {
      copied.value = false
    }, 1600)
  } catch {
    error.value = '复制失败，请手动选择地址'
  }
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
        <button type="button" class="btn" :disabled="loading" @click="load">
          {{ loading ? '刷新中…' : '刷新' }}
        </button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="loading && !data" class="card empty">加载中…</div>

    <template v-if="data">
      <div class="kpi-grid">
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
          <div class="kpi-label">今日模型调用</div>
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
          <div class="kpi-label">今日审计</div>
          <div class="kpi-value">{{ formatNumber(data.auditToday) }}</div>
          <div class="kpi-foot">安全与管理事件</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">待审核插件</div>
          <div class="kpi-value">{{ formatNumber(data.pendingReviews) }}</div>
          <div class="kpi-foot">需管理员处理后发布</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">禁用账号</div>
          <div class="kpi-value">{{ formatNumber(data.disabledMembers) }}</div>
          <div class="kpi-foot">可在组织与成员中恢复</div>
        </div>
      </div>

      <div class="grid-2 mt-12">
        <div class="panel">
          <div class="panel-head">
            <div class="panel-title">Token 与请求趋势</div>
            <span class="tag tag-info">近 14 天</span>
          </div>
          <div class="panel-body">
            <div v-if="!usage || usage.summary.tokens === 0" class="empty-state">
              还没有客户端上报用量。
            </div>
            <div v-else class="chart-bars">
              <div v-for="day in usage.days" :key="day.date" class="chart-bar">
                <div
                  class="chart-bar-fill"
                  :style="{ height: dayHeight(day) }"
                  :title="`${day.date} · ${formatNumber(day.inputTokens + day.outputTokens)} tokens · ${formatNumber(day.requests)} 次请求`"
                />
                <span class="chart-bar-label">{{ dayLabel(day.date) }}</span>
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
            <div v-else class="share-list">
              <div v-for="model in modelShares" :key="model.model" class="share-row">
                <div class="share-head">
                  <span class="cell-strong">{{ model.model }}</span>
                  <span class="cell-muted">{{ formatNumber(model.tokens) }} · {{ model.percent }}%</span>
                </div>
                <div class="progress"><span :style="{ width: `${model.percent}%` }" /></div>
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
                  <span class="cell-strong mono">{{ row.version }}</span>
                  <span class="cell-muted">{{ row.online }} 在线 / {{ row.total }} 台</span>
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

      <div class="grid-2 mt-12">
        <div class="panel">
          <div class="panel-head">
            <div class="panel-title">企业私有市场</div>
            <span class="tag tag-info">只读索引</span>
          </div>
          <div class="panel-body">
            <p class="page-sub">客户端在“插件 → 发现”中添加该索引，即可浏览和安装已审核插件。</p>
            <div class="index-url">
              <span style="flex: 1">{{ data.indexUrl }}</span>
              <button type="button" class="btn btn-sm" @click="copyIndex">
                {{ copied ? '已复制' : '复制' }}
              </button>
            </div>
          </div>
        </div>
        <div class="panel">
          <div class="panel-head">
            <div class="panel-title">用量构成</div>
            <span class="tag">本月</span>
          </div>
          <div class="panel-body">
            <div class="list-stack">
              <div class="list-row">
                <div class="list-main">
                  <div class="list-title">输入 Token</div>
                  <div class="list-sub">对话、上下文与工具结果</div>
                </div>
                <strong>{{ formatNumber(data.usage.inputTokens) }}</strong>
              </div>
              <div class="list-row">
                <div class="list-main">
                  <div class="list-title">输出 Token</div>
                  <div class="list-sub">模型生成内容</div>
                </div>
                <strong>{{ formatNumber(data.usage.outputTokens) }}</strong>
              </div>
              <div class="list-row">
                <div class="list-main">
                  <div class="list-title">请求次数</div>
                  <div class="list-sub">含重试与工具轮次</div>
                </div>
                <strong>{{ formatNumber(data.usage.requests) }}</strong>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="panel mt-12">
        <div class="panel-head">
          <div class="panel-title">最近审计</div>
          <RouterLink to="/audit" class="btn btn-sm">查看全部</RouterLink>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>时间</th>
                <th>操作人</th>
                <th>动作</th>
                <th>目标</th>
                <th>结果</th>
                <th>详情</th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="data.recentAudit.length === 0">
                <td colspan="6" class="empty">还没有审计记录</td>
              </tr>
              <tr v-for="entry in data.recentAudit" :key="entry.id">
                <td class="cell-muted">{{ formatDate(entry.createdAt) }}</td>
                <td class="cell-strong">{{ entry.actor }}</td>
                <td class="cell-mono">{{ entry.action }}</td>
                <td>{{ entry.targetType ?? '—' }}</td>
                <td>
                  <span class="tag" :class="entry.outcome === 'SUCCESS' ? 'tag-ok' : 'tag-bad'">
                    {{ entry.outcome === 'SUCCESS' ? '成功' : '失败' }}
                  </span>
                </td>
                <td class="cell-muted">{{ entry.detail ?? '—' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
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
}
</style>
