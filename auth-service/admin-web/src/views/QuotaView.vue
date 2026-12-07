<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import {
  fetchEnterpriseConfig,
  fetchQuotas,
  saveEnterpriseConfig,
  updateOrgQuota,
  updateQuota,
  type EnterpriseConfig,
  type OrgQuotaRow,
  type QuotaRow,
} from '../api'
type WorkspaceTab = 'members' | 'departments'
type StatusFilter = 'all' | 'attention' | 'over' | 'healthy'
type SortOrder = 'usage' | 'cost' | 'risk' | 'name'
type MemberStatus = 'over' | 'near' | 'normal' | 'unlimited'
type PolicyEditorMode = 'create' | 'org' | 'global'

const UNASSIGNED = '未分组'
const ACTIONS = [
  { value: 'WARN', label: '超额告警', description: '达到上限后继续放行，并记录告警。' },
  { value: 'BLOCK', label: '超额阻断', description: '达到上限后拒绝新的模型请求。' },
  { value: 'DEGRADE', label: '超额降级', description: '达到上限后改用指定模型；模型不可用时会阻断。' },
] as const

const rows = ref<QuotaRow[]>([])
const organizations = ref<OrgQuotaRow[]>([])
const config = ref<EnterpriseConfig | null>(null)
const loading = ref(false)
const error = ref('')
const notice = ref('')
let noticeTimer: ReturnType<typeof setTimeout> | undefined

const tab = ref<WorkspaceTab>('members')
const search = ref('')
const departmentFilter = ref('all')
const statusFilter = ref<StatusFilter>('all')
const sortOrder = ref<SortOrder>('usage')

const editingMember = ref<QuotaRow | null>(null)
const memberForm = ref({ tokens: 0, cost: 0 })
const memberError = ref('')
const savingMember = ref(false)

interface PolicyEditorState {
  mode: PolicyEditorMode
  department: string
  tokens: number
  cost: number
  action: string
  degradeModel: string
}

const policyEditor = ref<PolicyEditorState | null>(null)
const policyError = ref('')
const savingPolicy = ref(false)

const currentMonth = new Date().toISOString().slice(0, 7)
const monthLabel = computed(() => {
  const [year, month] = currentMonth.split('-').map(Number)
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, 1)))
})

const defaults = computed(() => config.value?.quotaDefaults ?? null)
const models = computed(() => config.value?.models ?? [])

function exactTokens(value: number): string {
  return `${new Intl.NumberFormat('zh-CN').format(Number.isFinite(value) ? value : 0)} tokens`
}

function tokens(value: number): string {
  if (!Number.isFinite(value)) return '—'
  if (Math.abs(value) >= 100_000_000) {
    return `${new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 }).format(value / 100_000_000)} 亿`
  }
  if (Math.abs(value) >= 10_000) {
    return `${new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 }).format(value / 10_000)} 万`
  }
  return new Intl.NumberFormat('zh-CN').format(value)
}

function cost(value: number): string {
  return new Intl.NumberFormat('zh-CN', {
    style: 'currency',
    currency: 'CNY',
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(Number.isFinite(value) ? value : 0)
}

function parseLimit(value: number | string): number | null {
  const text = String(value).trim()
  if (text === '') return null
  const parsed = Number(text)
  return Number.isFinite(parsed) ? parsed : null
}

function validCostLimit(value: number): boolean {
  return value >= 0 && Math.abs(value * 100 - Math.round(value * 100)) < 1e-7
}

function actionLabel(value: string): string {
  return ACTIONS.find((action) => action.value === value)?.label ?? value
}

function modelName(id: string): string {
  if (!id) return '未选择'
  const model = models.value.find((entry) => entry.id === id)
  return model?.name || id
}

function overMetric(row: QuotaRow, metric: 'token' | 'cost'): boolean {
  const limit = limitOf(row, metric)
  return limit > 0 && usedOf(row, metric) >= limit
}

function nearMetric(row: QuotaRow, metric: 'token' | 'cost'): boolean {
  const limit = limitOf(row, metric)
  return limit > 0 && usedOf(row, metric) * 100 >= limit * 80
}

function statusOf(row: QuotaRow): MemberStatus {
  const tokenLimited = row.monthlyTokens > 0
  const costLimited = row.monthlyCost > 0
  if (!tokenLimited && !costLimited) return 'unlimited'
  if (overMetric(row, 'token') || overMetric(row, 'cost')) return 'over'
  if (nearMetric(row, 'token') || nearMetric(row, 'cost')) return 'near'
  return 'normal'
}

const STATUS_META: Record<MemberStatus, { label: string; tag: string }> = {
  over: { label: '已超额', tag: 'tag-bad' },
  near: { label: '接近上限', tag: 'tag-warn' },
  normal: { label: '使用正常', tag: 'tag-ok' },
  unlimited: { label: '未设上限', tag: 'tag-neutral' },
}

function sourceLabel(row: QuotaRow): string {
  if (row.quotaSource === 'USER') return '个人额度'
  if (row.quotaSource === 'DEPARTMENT') return '部门继承'
  return '全局默认'
}

function percent(row: QuotaRow, metric: 'token' | 'cost'): number {
  return metric === 'token' ? row.tokenPercent : row.costPercent
}

function limitOf(row: QuotaRow, metric: 'token' | 'cost'): number {
  return metric === 'token' ? row.monthlyTokens : row.monthlyCost
}

function usedOf(row: QuotaRow, metric: 'token' | 'cost'): number {
  return metric === 'token' ? row.usedTokens : row.usedCost
}

function remainingText(row: QuotaRow, metric: 'token' | 'cost'): string {
  const limit = limitOf(row, metric)
  const used = usedOf(row, metric)
  if (limit <= 0) return '该维度不限'
  const remaining = limit - used
  const format = metric === 'token' ? tokens : cost
  if (remaining < 0) return `超出 ${format(Math.abs(remaining))}`
  return `剩余 ${format(remaining)}`
}

function progressClass(row: QuotaRow, metric: 'token' | 'cost'): string {
  if (limitOf(row, metric) <= 0) return 'progress is-unlimited'
  if (overMetric(row, metric)) return 'progress bad'
  if (nearMetric(row, metric)) return 'progress warn'
  return 'progress'
}

function progressWidth(row: QuotaRow, metric: 'token' | 'cost'): string {
  if (limitOf(row, metric) <= 0) return '0%'
  return `${Math.min(100, Math.max(0, percent(row, metric)))}%`
}

function progressTitle(row: QuotaRow, metric: 'token' | 'cost'): string {
  const limit = limitOf(row, metric)
  const used = usedOf(row, metric)
  if (metric === 'token') {
    return `${exactTokens(used)} / ${limit > 0 ? exactTokens(limit) : '不限'}`
  }
  return `${cost(used)} / ${limit > 0 ? cost(limit) : '不限'}`
}

const totalTokens = computed(() => rows.value.reduce((sum, row) => sum + row.usedTokens, 0))
const totalCost = computed(() => rows.value.reduce((sum, row) => sum + row.usedCost, 0))
const activeMembers = computed(() => rows.value.filter((row) => row.usedTokens > 0 || row.usedCost > 0).length)
const personalCount = computed(() => rows.value.filter((row) => row.quotaSource === 'USER').length)
const configuredDepartments = computed(() => organizations.value.filter((row) => row.configured).length)
const overCount = computed(() => rows.value.filter((row) => statusOf(row) === 'over').length)
const nearCount = computed(() => rows.value.filter((row) => statusOf(row) === 'near').length)
const riskCount = computed(() => overCount.value + nearCount.value)

const departmentOptions = computed(() =>
  organizations.value
    .filter((row) => row.department !== UNASSIGNED)
    .map((row) => row.department),
)

const filteredRows = computed(() => {
  const needle = search.value.trim().toLocaleLowerCase('zh-CN')
  const filtered = rows.value.filter((row) => {
    if (departmentFilter.value !== 'all') {
      const department = row.department ?? UNASSIGNED
      if (department !== departmentFilter.value) return false
    }
    const status = statusOf(row)
    if (statusFilter.value === 'attention' && status !== 'over' && status !== 'near') return false
    if (statusFilter.value === 'over' && status !== 'over') return false
    if (statusFilter.value === 'healthy' && status !== 'normal' && status !== 'unlimited') return false
    if (needle === '') return true
    return [row.displayName, row.username, row.department, row.mainModel]
      .some((value) => value?.toLocaleLowerCase('zh-CN').includes(needle))
  })
  return filtered.sort((left, right) => {
    if (sortOrder.value === 'name') {
      return left.displayName.localeCompare(right.displayName, 'zh-CN')
    }
    if (sortOrder.value === 'cost') return right.usedCost - left.usedCost
    if (sortOrder.value === 'risk') {
      const leftRisk = Math.max(left.tokenPercent, left.costPercent)
      const rightRisk = Math.max(right.tokenPercent, right.costPercent)
      return rightRisk - leftRisk
    }
    return right.usedTokens - left.usedTokens
  })
})

const departmentCards = computed(() =>
  [...organizations.value].sort((left, right) => {
    const leftRisk = left.overLimitMembers + left.nearLimitMembers
    const rightRisk = right.overLimitMembers + right.nearLimitMembers
    if (leftRisk !== rightRisk) return rightRisk - leftRisk
    return left.department.localeCompare(right.department, 'zh-CN')
  }),
)

const hasFilters = computed(
  () => search.value.trim() !== '' || departmentFilter.value !== 'all' || statusFilter.value !== 'all',
)

function clearFilters(): void {
  search.value = ''
  departmentFilter.value = 'all'
  statusFilter.value = 'all'
}

function showRisk(): void {
  tab.value = 'members'
  statusFilter.value = 'attention'
  search.value = ''
  departmentFilter.value = 'all'
}

function notify(message: string): void {
  notice.value = message
  if (noticeTimer) clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => {
    notice.value = ''
  }, 4500)
}

function handleDialogKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return
  if (policyEditor.value) closePolicyEditor()
  else if (editingMember.value) closeMemberEditor()
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [quotaResponse, policy] = await Promise.all([fetchQuotas(), fetchEnterpriseConfig()])
    rows.value = quotaResponse.rows
    organizations.value = quotaResponse.organizations
    config.value = policy
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    loading.value = false
  }
}

function openMemberEditor(row: QuotaRow): void {
  editingMember.value = row
  memberForm.value = { tokens: row.monthlyTokens, cost: row.monthlyCost }
  memberError.value = ''
}

function closeMemberEditor(): void {
  if (savingMember.value) return
  editingMember.value = null
}

async function saveMember(): Promise<void> {
  const target = editingMember.value
  if (!target || savingMember.value) return
  const monthlyTokens = parseLimit(memberForm.value.tokens)
  const monthlyCost = parseLimit(memberForm.value.cost)
  if (monthlyTokens === null || !Number.isInteger(monthlyTokens) || monthlyTokens < 0) {
    memberError.value = 'Token 额度需为不小于 0 的整数'
    return
  }
  if (monthlyCost === null || !validCostLimit(monthlyCost)) {
    memberError.value = '成本额度需为不小于 0 的数字，最多保留两位小数'
    return
  }
  savingMember.value = true
  memberError.value = ''
  try {
    const updated = await updateQuota(target.userId, { monthlyTokens, monthlyCost })
    const index = rows.value.findIndex((row) => row.userId === target.userId)
    if (index >= 0) rows.value[index] = updated
    editingMember.value = null
    notify(`已更新 ${target.displayName} 的个人额度`)
    await refreshOrganizations()
  } catch (failure) {
    memberError.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    savingMember.value = false
  }
}

async function refreshOrganizations(): Promise<void> {
  try {
    const response = await fetchQuotas()
    organizations.value = response.organizations
  } catch (failure) {
    error.value = `个人额度已保存，但部门风险汇总刷新失败：${failure instanceof Error ? failure.message : String(failure)}`
  }
}

function openCreatePolicy(): void {
  policyError.value = ''
  policyEditor.value = {
    mode: 'create',
    department: '',
    tokens: defaults.value?.monthlyTokens ?? 0,
    cost: defaults.value?.monthlyCost ?? 0,
    action: defaults.value?.overLimitAction ?? 'WARN',
    degradeModel: defaults.value?.degradeModel ?? '',
  }
}

function openOrgPolicy(row: OrgQuotaRow): void {
  if (row.department === UNASSIGNED) return
  policyError.value = ''
  policyEditor.value = {
    mode: 'org',
    department: row.department,
    tokens: row.monthlyTokens,
    cost: row.monthlyCost,
    action: row.overLimitAction,
    degradeModel: row.degradeModel,
  }
}

function openGlobalPolicy(): void {
  if (!defaults.value) return
  policyError.value = ''
  policyEditor.value = {
    mode: 'global',
    department: '',
    tokens: defaults.value.monthlyTokens,
    cost: defaults.value.monthlyCost,
    action: defaults.value.overLimitAction,
    degradeModel: defaults.value.degradeModel,
  }
}

function closePolicyEditor(): void {
  if (savingPolicy.value) return
  policyEditor.value = null
}

const policyTitle = computed(() => {
  const editor = policyEditor.value
  if (!editor) return ''
  if (editor.mode === 'global') return '编辑全局默认策略'
  if (editor.mode === 'create') return '新建部门额度策略'
  return `编辑 ${editor.department} 的额度`
})

const policyActionDescription = computed(
  () => ACTIONS.find((action) => action.value === policyEditor.value?.action)?.description ?? '',
)

async function savePolicy(): Promise<void> {
  const editor = policyEditor.value
  if (!editor || savingPolicy.value) return
  const monthlyTokens = parseLimit(editor.tokens)
  const monthlyCost = parseLimit(editor.cost)
  if (monthlyTokens === null || !Number.isInteger(monthlyTokens) || monthlyTokens < 0) {
    policyError.value = 'Token 额度需为不小于 0 的整数'
    return
  }
  if (editor.mode === 'global' && monthlyTokens === 0) {
    policyError.value = '全局默认 Token 额度需大于 0；可在成员或部门策略中单独设置不限'
    return
  }
  if (monthlyCost === null || !validCostLimit(monthlyCost)) {
    policyError.value = '成本额度需为不小于 0 的数字，最多保留两位小数'
    return
  }
  const department = editor.department.trim()
  if (editor.mode === 'create' && department === '') {
    policyError.value = '请输入或选择部门名称'
    return
  }
  if (
    editor.mode === 'create'
    && organizations.value.some((row) => row.department === department)
  ) {
    policyError.value = '该部门已有额度卡片，请直接在对应卡片中配置'
    return
  }

  savingPolicy.value = true
  policyError.value = ''
  try {
    if (editor.mode === 'global') {
      if (!config.value) return
      const saved = await saveEnterpriseConfig({
        ...config.value,
        quotaDefaults: {
          ...config.value.quotaDefaults,
          monthlyTokens,
          monthlyCost,
          overLimitAction: editor.action,
          degradeModel: editor.degradeModel,
        },
      })
      config.value = saved
      notify('全局默认策略已保存')
    } else {
      const updated = await updateOrgQuota(department, {
        monthlyTokens,
        monthlyCost,
        overLimitAction: editor.action,
        degradeModel: editor.degradeModel,
      })
      const index = organizations.value.findIndex((row) => row.department === department)
      if (index >= 0) organizations.value[index] = updated
      else organizations.value.push(updated)
      notify(`已保存 ${department} 的部门策略`)
    }
    policyEditor.value = null
    if (editor.mode === 'global') await load()
    else {
      const response = await fetchQuotas()
      rows.value = response.rows
      organizations.value = response.organizations
    }
  } catch (failure) {
    policyError.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    savingPolicy.value = false
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleDialogKeydown)
  void load()
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleDialogKeydown)
  if (noticeTimer) clearTimeout(noticeTimer)
})
</script>

<template>
  <section class="quota-page">
    <div class="page-head">
      <div>
        <h1 class="page-title">额度与计费</h1>
        <p class="page-sub">按成员、部门和全局默认管理每月额度，及时发现超额风险。</p>
      </div>
      <div class="page-actions">
        <RouterLink to="/quota/ledger" class="btn">
          <svg class="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 3h8l4 4v14H6zM14 3v5h5M9 13h6M9 17h6" />
          </svg>
          额度流水
        </RouterLink>
        <button type="button" class="btn" :disabled="loading" @click="load">
          {{ loading ? '刷新中…' : '刷新' }}
        </button>
        <button type="button" class="btn btn-primary" @click="openCreatePolicy">新建部门策略</button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error load-error" role="alert">
      <span>{{ error }}</span>
      <button type="button" class="btn btn-sm" :disabled="loading" @click="load">重新加载</button>
    </div>
    <Transition name="notice">
      <div v-if="notice" class="success-toast" role="status">
        <span class="toast-check">✓</span>
        <span>{{ notice }}</span>
        <button type="button" aria-label="关闭提示" @click="notice = ''">×</button>
      </div>
    </Transition>

    <div v-if="loading && !defaults" class="panel loading-panel">
      <span class="spinner" aria-hidden="true" />
      <span>正在汇总本月额度与用量…</span>
    </div>

    <template v-else-if="defaults">
      <div class="period-caption">
        <span class="period-dot" />
        {{ monthLabel }}用量
        <span class="caption-divider">·</span>
        按 UTC 自然月统计，成本最多保留 4 位小数
      </div>

      <div class="metric-grid">
        <article class="metric-card">
          <div class="metric-label">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>
            本月 Token 消耗
          </div>
          <div class="metric-value" :title="exactTokens(totalTokens)">{{ tokens(totalTokens) }}</div>
          <div class="metric-foot">{{ activeMembers }} 名成员产生调用</div>
        </article>
        <article class="metric-card">
          <div class="metric-label">
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="14" rx="3" /><path d="M3 10h18" /><circle cx="17" cy="15" r="1" /></svg>
            本月模型成本
          </div>
          <div class="metric-value cost-value">{{ cost(totalCost) }}</div>
          <div class="metric-foot">按已上报用量与模型价格汇总</div>
        </article>
        <article class="metric-card" :class="{ 'metric-risk': riskCount > 0, 'metric-safe': riskCount === 0 }">
          <div class="metric-label">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l9 17H3L12 3z" /><path d="M12 9v5M12 17h.01" /></svg>
            需要关注的成员
          </div>
          <div class="metric-value">
            {{ riskCount }}<span class="metric-unit">人</span>
          </div>
          <div class="metric-foot">
            <span :class="{ 'danger-text': overCount > 0 }">{{ overCount }} 人已超额</span>
            <span class="foot-separator">·</span>
            <span :class="{ 'warn-text': nearCount > 0 }">{{ nearCount }} 人接近上限</span>
          </div>
        </article>
        <article class="metric-card">
          <div class="metric-label">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 21h18M5 21V7l7-4 7 4v14M9 9h.01M15 9h.01M9 13h.01M15 13h.01M10 21v-4h4v4" /></svg>
            独立额度配置
          </div>
          <div class="metric-value">
            {{ personalCount + configuredDepartments }}<span class="metric-unit">项</span>
          </div>
          <div class="metric-foot">{{ personalCount }} 人个人覆盖 · {{ configuredDepartments }} 个部门策略</div>
        </article>
      </div>

      <div v-if="riskCount > 0" class="health-strip health-warn">
        <span class="health-mark">!</span>
        <div class="health-copy">
          <strong>{{ riskCount }} 名成员达到 80% 预警线</strong>
          <span>其中 {{ overCount }} 人已达到 Token 或成本上限，建议检查额度或超额策略。</span>
        </div>
        <button type="button" class="btn btn-sm" @click="showRisk">查看风险成员</button>
      </div>
      <div v-else class="health-strip health-ok">
        <span class="health-mark">✓</span>
        <div class="health-copy">
          <strong>本月额度使用平稳</strong>
          <span>当前没有成员达到 80% 预警线。</span>
        </div>
      </div>

      <div class="panel workspace-panel">
        <div class="workspace-toolbar">
          <div class="view-tabs" role="group" aria-label="额度管理视图">
            <button
              type="button"
              :aria-pressed="tab === 'members'"
              :class="{ active: tab === 'members' }"
              @click="tab = 'members'"
            >
              成员额度 <span>{{ rows.length }}</span>
            </button>
            <button
              type="button"
              :aria-pressed="tab === 'departments'"
              :class="{ active: tab === 'departments' }"
              @click="tab = 'departments'"
            >
              部门策略 <span>{{ organizations.length }}</span>
            </button>
          </div>

          <div v-if="tab === 'members'" class="filter-controls">
            <label class="search-field">
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M16.5 16.5L21 21" /></svg>
              <input v-model="search" type="search" placeholder="搜索成员、部门或模型" aria-label="搜索成员额度" />
            </label>
            <select v-model="departmentFilter" aria-label="按部门筛选">
              <option value="all">全部部门</option>
              <option v-for="department in departmentOptions" :key="department" :value="department">
                {{ department }}
              </option>
              <option :value="UNASSIGNED">未分组</option>
            </select>
            <select v-model="statusFilter" aria-label="按额度状态筛选">
              <option value="all">全部状态</option>
              <option value="attention">超额与接近上限</option>
              <option value="over">仅已超额</option>
              <option value="healthy">正常与未设限</option>
            </select>
            <select v-model="sortOrder" aria-label="排序方式">
              <option value="usage">按 Token 用量</option>
              <option value="cost">按成本用量</option>
              <option value="risk">按使用比例</option>
              <option value="name">按成员名称</option>
            </select>
          </div>
        </div>

        <template v-if="tab === 'members'">
          <div class="table-wrap">
            <table class="quota-table">
              <thead>
                <tr>
                  <th>成员</th>
                  <th>部门</th>
                  <th>Token 使用</th>
                  <th>成本使用</th>
                  <th>额度来源</th>
                  <th>状态</th>
                  <th><span class="sr-only">操作</span></th>
                </tr>
              </thead>
              <tbody>
                <tr v-if="loading && rows.length === 0">
                  <td colspan="7" class="empty">正在加载成员额度…</td>
                </tr>
                <tr v-else-if="filteredRows.length === 0">
                  <td colspan="7" class="empty">
                    <div class="empty-copy">
                      <strong>{{ hasFilters ? '没有符合筛选条件的成员' : '还没有成员' }}</strong>
                      <span v-if="hasFilters">试试更换关键词或清除筛选条件。</span>
                      <button v-if="hasFilters" type="button" class="btn btn-sm" @click="clearFilters">清除筛选</button>
                    </div>
                  </td>
                </tr>
                <tr v-for="row in filteredRows" :key="row.userId">
                  <td data-label="成员">
                    <div class="member-cell">
                      <span class="member-avatar">{{ (row.displayName || row.username).slice(0, 1).toUpperCase() }}</span>
                      <span class="member-identity">
                        <strong>{{ row.displayName }}</strong>
                        <span>@{{ row.username }}</span>
                        <span v-if="row.mainModel" class="main-model" :title="`主要模型：${row.mainModel}`">
                          {{ row.mainModel }}
                        </span>
                      </span>
                    </div>
                  </td>
                  <td data-label="部门" class="department-cell">{{ row.department ?? UNASSIGNED }}</td>
                  <td data-label="Token 使用">
                    <div class="usage-cell" :title="progressTitle(row, 'token')">
                      <div class="usage-line">
                        <span class="usage-used">{{ tokens(row.usedTokens) }}</span>
                        <span class="usage-limit">/ {{ row.monthlyTokens > 0 ? tokens(row.monthlyTokens) : '不限' }}</span>
                        <span v-if="row.monthlyTokens > 0" class="usage-percent">{{ row.tokenPercent }}%</span>
                      </div>
                      <div :class="progressClass(row, 'token')" role="progressbar" :aria-valuenow="Math.min(100, row.tokenPercent)" aria-valuemin="0" aria-valuemax="100">
                        <span :style="{ width: progressWidth(row, 'token') }" />
                      </div>
                      <div class="usage-caption" :class="{ 'danger-text': row.monthlyTokens > 0 && row.usedTokens > row.monthlyTokens }">
                        {{ remainingText(row, 'token') }}
                      </div>
                    </div>
                  </td>
                  <td data-label="成本使用">
                    <div class="usage-cell cost-cell" :title="progressTitle(row, 'cost')">
                      <div class="usage-line">
                        <span class="usage-used">{{ cost(row.usedCost) }}</span>
                        <span class="usage-limit">/ {{ row.monthlyCost > 0 ? cost(row.monthlyCost) : '不限' }}</span>
                        <span v-if="row.monthlyCost > 0" class="usage-percent">{{ row.costPercent }}%</span>
                      </div>
                      <div :class="progressClass(row, 'cost')" role="progressbar" :aria-valuenow="Math.min(100, row.costPercent)" aria-valuemin="0" aria-valuemax="100">
                        <span :style="{ width: progressWidth(row, 'cost') }" />
                      </div>
                      <div class="usage-caption" :class="{ 'danger-text': row.monthlyCost > 0 && row.usedCost > row.monthlyCost }">
                        {{ remainingText(row, 'cost') }}
                      </div>
                    </div>
                  </td>
                  <td data-label="额度来源">
                    <span class="source-badge" :title="row.quotaSource === 'USER' ? '优先使用成员个人额度' : row.quotaSource === 'DEPARTMENT' ? '未设置个人额度，继承所在部门策略' : '未设置个人或部门额度，继承全局默认'">
                      {{ sourceLabel(row) }}
                    </span>
                  </td>
                  <td data-label="状态">
                    <span class="tag" :class="STATUS_META[statusOf(row)].tag">
                      <i class="status-dot" />{{ STATUS_META[statusOf(row)].label }}
                    </span>
                  </td>
                  <td class="row-action">
                    <button type="button" class="btn btn-sm" @click="openMemberEditor(row)">调整</button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="table-footer">
            <span>显示 {{ filteredRows.length }} / {{ rows.length }} 名成员</span>
            <span>0 表示对应维度不设上限；个人额度优先于部门与全局默认</span>
          </div>
        </template>

        <template v-else>
          <div class="department-grid">
            <article class="dept-card global-card">
              <div class="dept-head">
                <div>
                  <div class="dept-name">全局默认策略</div>
                  <div class="dept-sub">未配置个人或部门额度时生效</div>
                </div>
                <span class="tag tag-info">全局</span>
              </div>
              <div class="global-value">
                <strong>{{ tokens(defaults.monthlyTokens) }}</strong>
                <span>Tokens / 人 / 月</span>
              </div>
              <div class="dept-limits">
                <div class="limit-row"><span>成本上限</span><strong>{{ cost(defaults.monthlyCost) }} / 人</strong></div>
                <div class="limit-row"><span>超额动作</span><strong>{{ actionLabel(defaults.overLimitAction) }}</strong></div>
                <div class="limit-row"><span>降级模型</span><strong class="model-value">{{ defaults.degradeModel ? modelName(defaults.degradeModel) : '未配置' }}</strong></div>
              </div>
              <div class="dept-footer">
                <span class="dept-note">所有未覆盖成员适用</span>
                <button type="button" class="btn btn-sm" @click="openGlobalPolicy">编辑默认策略</button>
              </div>
            </article>

            <article v-for="row in departmentCards" :key="row.department" class="dept-card">
              <div class="dept-head">
                <div class="dept-title-wrap">
                  <div class="dept-name" :title="row.department">{{ row.department }}</div>
                  <div class="dept-sub">{{ row.members }} 名成员 · {{ row.configured ? '独立策略' : '继承全局默认' }}</div>
                </div>
                <span v-if="row.overLimitMembers > 0" class="tag tag-bad">{{ row.overLimitMembers }} 人超额</span>
                <span v-else-if="row.nearLimitMembers > 0" class="tag tag-warn">{{ row.nearLimitMembers }} 人预警</span>
                <span v-else class="tag tag-ok">平稳</span>
              </div>

              <div class="dept-usage-grid">
                <div>
                  <div class="dept-stat-label">本月成员 Token 合计</div>
                  <div class="dept-stat-value" :title="exactTokens(row.usedTokens)">{{ tokens(row.usedTokens) }}</div>
                </div>
                <div>
                  <div class="dept-stat-label">本月成本合计</div>
                  <div class="dept-stat-value">{{ cost(row.usedCost) }}</div>
                </div>
              </div>

              <div class="dept-limits">
                <div class="limit-row">
                  <span>每人 Token / 月</span>
                  <strong>{{ row.monthlyTokens > 0 ? tokens(row.monthlyTokens) : '不限' }}</strong>
                </div>
                <div class="limit-row">
                  <span>每人成本 / 月</span>
                  <strong>{{ row.monthlyCost > 0 ? cost(row.monthlyCost) : '不限' }}</strong>
                </div>
                <div class="limit-row">
                  <span>超额动作</span>
                  <strong>{{ actionLabel(row.overLimitAction) }}</strong>
                </div>
                <div class="limit-row">
                  <span>降级模型</span>
                  <strong class="model-value">{{ row.degradeModel ? modelName(row.degradeModel) : '未配置' }}</strong>
                </div>
              </div>

              <div class="dept-footer">
                <span class="dept-note">
                  {{ row.department === UNASSIGNED
                    ? '未分配部门的成员使用全局默认'
                    : row.overLimitMembers + row.nearLimitMembers > 0
                      ? `${row.overLimitMembers} 人超额 · ${row.nearLimitMembers} 人接近上限`
                      : '暂无成员达到预警线' }}
                </span>
                <button
                  v-if="row.department !== UNASSIGNED"
                  type="button"
                  class="btn btn-sm"
                  @click="openOrgPolicy(row)"
                >
                  {{ row.configured ? '编辑策略' : '配置部门' }}
                </button>
                <RouterLink v-else to="/org" class="btn btn-sm">分配部门</RouterLink>
              </div>
            </article>

            <button type="button" class="dept-card add-department" @click="openCreatePolicy">
              <span class="add-mark">+</span>
              <strong>新建部门策略</strong>
              <span>为部门内未单独配置额度的成员设置每人每月上限</span>
            </button>
          </div>
          <div class="table-footer">
            <span>部门用量为全部成员的本月合计，不与个人月度限额直接相除</span>
            <span>个人额度优先于部门策略</span>
          </div>
        </template>
      </div>
    </template>

    <div v-if="editingMember" class="modal-backdrop" @click.self="closeMemberEditor">
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="member-dialog-title">
        <header class="modal-header">
          <div>
            <h2 id="member-dialog-title">调整成员额度</h2>
            <p class="modal-subtitle">
              {{ editingMember.displayName }} · {{ editingMember.department ?? UNASSIGNED }} · 当前{{ sourceLabel(editingMember) }}
            </p>
          </div>
          <button type="button" class="modal-close" aria-label="关闭" :disabled="savingMember" @click="closeMemberEditor">×</button>
        </header>
        <form @submit.prevent="saveMember">
          <div class="modal-body">
            <div v-if="memberError" class="form-error" role="alert">{{ memberError }}</div>
            <div class="current-usage-grid">
              <div>
                <span>本月已用 Token</span>
                <strong :title="exactTokens(editingMember.usedTokens)">{{ tokens(editingMember.usedTokens) }}</strong>
              </div>
              <div>
                <span>本月已用成本</span>
                <strong>{{ cost(editingMember.usedCost) }}</strong>
              </div>
            </div>
            <div class="form-field">
              <label for="member-token-limit">月度 Token 额度</label>
              <div class="input-with-suffix">
                <input id="member-token-limit" v-model.number="memberForm.tokens" type="number" min="0" step="1" />
                <span>Tokens</span>
              </div>
              <p>0 表示不限制 Token 使用量；修改后仅影响后续额度判断，不会清空本月用量。</p>
            </div>
            <div class="form-field">
              <label for="member-cost-limit">月度成本额度</label>
              <div class="input-with-suffix">
                <input id="member-cost-limit" v-model.number="memberForm.cost" type="number" min="0" step="0.01" />
                <span>元</span>
              </div>
              <p>0 表示不限制成本。任一维度达到上限都会触发超额策略。</p>
            </div>
            <button
              type="button"
              class="unlimited-action"
              @click="memberForm.tokens = 0; memberForm.cost = 0"
            >
              将两个维度都设为不限
            </button>
          </div>
          <footer class="modal-footer">
            <button type="button" class="btn" :disabled="savingMember" @click="closeMemberEditor">取消</button>
            <button type="submit" class="btn btn-primary" :disabled="savingMember">
              {{ savingMember ? '保存中…' : '保存个人额度' }}
            </button>
          </footer>
        </form>
      </div>
    </div>

    <div v-if="policyEditor" class="modal-backdrop" @click.self="closePolicyEditor">
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="policy-dialog-title">
        <header class="modal-header">
          <div>
            <h2 id="policy-dialog-title">{{ policyTitle }}</h2>
            <p class="modal-subtitle">
              {{ policyEditor.mode === 'global' ? '作为未配置部门或个人额度时的默认值' : '应用于部门内未设置个人额度的成员' }}
            </p>
          </div>
          <button type="button" class="modal-close" aria-label="关闭" :disabled="savingPolicy" @click="closePolicyEditor">×</button>
        </header>
        <form @submit.prevent="savePolicy">
          <div class="modal-body">
            <div v-if="policyError" class="form-error" role="alert">{{ policyError }}</div>
            <div v-if="policyEditor.mode === 'create'" class="form-field">
              <label for="policy-department">部门名称</label>
              <input id="policy-department" v-model="policyEditor.department" list="quota-departments" placeholder="选择已有部门或输入新部门" />
              <datalist id="quota-departments">
                <option v-for="department in departmentOptions" :key="department" :value="department" />
              </datalist>
              <p>新部门会同步加入组织目录；已有独立策略的部门请直接编辑。</p>
            </div>
            <div class="form-grid-two">
              <div class="form-field">
                <label for="policy-token-limit">每人每月 Token</label>
                <div class="input-with-suffix">
                  <input id="policy-token-limit" v-model.number="policyEditor.tokens" type="number" min="0" step="1" />
                  <span>Tokens</span>
                </div>
              </div>
              <div class="form-field">
                <label for="policy-cost-limit">每人每月成本</label>
                <div class="input-with-suffix">
                  <input id="policy-cost-limit" v-model.number="policyEditor.cost" type="number" min="0" step="0.01" />
                  <span>元</span>
                </div>
              </div>
            </div>
            <p class="field-help">{{ policyEditor.mode === 'global' ? '成本额度为 0 表示不限成本；全局 Token 默认值需大于 0，成员与部门可单独设为不限。' : '两个维度相互独立，0 表示该维度不限；任一维度达到上限即视为超额。' }}</p>
            <div class="form-field">
              <label for="policy-action">超额动作</label>
              <select id="policy-action" v-model="policyEditor.action">
                <option v-for="action in ACTIONS" :key="action.value" :value="action.value">{{ action.label }}</option>
              </select>
              <p>{{ policyActionDescription }}</p>
            </div>
            <div v-if="policyEditor.action === 'DEGRADE'" class="form-field">
              <label for="policy-degrade-model">降级模型</label>
              <select id="policy-degrade-model" v-model="policyEditor.degradeModel">
                <option value="">未选择模型（超额时阻断）</option>
                <option v-for="model in models" :key="model.id" :value="model.id">
                  {{ model.name || model.id }}
                </option>
              </select>
              <p>仅可选择模型目录中的模型；实际降级还会经过成员的模型授权检查。</p>
            </div>
            <div class="inheritance-note">
              <span>生效顺序</span>
              <strong>个人额度 → 部门策略 → 全局默认</strong>
            </div>
          </div>
          <footer class="modal-footer">
            <button type="button" class="btn" :disabled="savingPolicy" @click="closePolicyEditor">取消</button>
            <button type="submit" class="btn btn-primary" :disabled="savingPolicy">
              {{ savingPolicy ? '保存中…' : '保存策略' }}
            </button>
          </footer>
        </form>
      </div>
    </div>
  </section>
</template>

<style scoped>
.quota-page {
  --quota-border: var(--border);
}

.btn-icon {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.load-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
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
  color: var(--text);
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

.success-toast button:hover {
  background: var(--surface-muted);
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

.loading-panel {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  min-height: 220px;
  color: var(--muted);
  font-size: 13px;
}

.loading-panel .spinner {
  width: 20px;
  height: 20px;
  margin: 0;
}

.period-caption {
  display: flex;
  align-items: center;
  gap: 7px;
  margin: -4px 0 12px;
  color: var(--muted);
  font-size: 11.5px;
}

.period-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--success);
}

.caption-divider {
  margin: 0 2px;
}

.metric-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.metric-card {
  min-width: 0;
  padding: 15px 16px 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
  box-shadow: var(--shadow-sm);
}

.metric-label {
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--text-secondary);
  font-size: 11.5px;
}

.metric-label svg {
  width: 14px;
  height: 14px;
  flex: 0 0 auto;
  fill: none;
  stroke: var(--muted);
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.metric-value {
  min-width: 0;
  margin-top: 9px;
  color: var(--text);
  font-size: 25px;
  font-weight: 600;
  line-height: 1.15;
  letter-spacing: -0.025em;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.cost-value {
  font-size: 23px;
}

.metric-unit {
  margin-left: 5px;
  color: var(--text-secondary);
  font-size: 12px;
  font-weight: 400;
  letter-spacing: 0;
}

.metric-foot {
  display: flex;
  align-items: center;
  gap: 5px;
  min-height: 17px;
  margin-top: 6px;
  color: var(--muted);
  font-size: 10.5px;
  white-space: nowrap;
}

.metric-risk {
  border-color: #efd7b5;
  background: linear-gradient(180deg, #fffdf9, #fffaf2);
}

.metric-risk .metric-label svg {
  stroke: var(--warn);
}

.metric-safe .metric-label svg {
  stroke: var(--success);
}

.foot-separator {
  color: var(--border);
}

.danger-text {
  color: var(--danger);
}

.warn-text {
  color: var(--warn);
}

.health-strip {
  display: flex;
  align-items: center;
  gap: 11px;
  margin-top: 12px;
  padding: 10px 13px;
  border: 1px solid var(--border);
  border-radius: 11px;
  font-size: 12px;
}

.health-warn {
  border-color: #f0dcc0;
  background: #fffaf2;
}

.health-ok {
  border-color: #d6ebde;
  background: #f8fcf9;
}

.health-mark {
  display: grid;
  place-items: center;
  width: 21px;
  height: 21px;
  flex: 0 0 auto;
  border-radius: 50%;
  font-size: 11px;
  font-weight: 600;
}

.health-warn .health-mark {
  background: var(--warn-soft);
  color: var(--warn);
}

.health-ok .health-mark {
  background: var(--success-soft);
  color: var(--success);
}

.health-copy {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  flex: 1;
}

.health-copy strong {
  flex: 0 0 auto;
  color: var(--text);
  font-size: 12px;
  font-weight: 600;
}

.health-copy span {
  color: var(--text-secondary);
}

.workspace-panel {
  margin-top: 16px;
  overflow: hidden;
}

.workspace-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--border);
}

.view-tabs {
  display: inline-flex;
  flex: 0 0 auto;
  gap: 2px;
  padding: 3px;
  border-radius: 9px;
  background: var(--surface-muted);
}

.view-tabs button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 29px;
  padding: 0 11px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--text-secondary);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}

.view-tabs button span {
  color: var(--muted);
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
}

.view-tabs button.active {
  background: var(--surface);
  color: var(--primary);
  font-weight: 600;
  box-shadow: var(--shadow-sm), 0 0 0 1px rgba(16, 28, 36, 0.04);
}

.view-tabs button.active span {
  color: var(--primary);
}

.filter-controls {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 7px;
  min-width: 0;
  flex: 1;
  flex-wrap: wrap;
}

.filter-controls select,
.form-field input,
.form-field select {
  height: 33px;
  padding: 0 9px;
  border: 1px solid #d0d7df;
  border-radius: 8px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 11.5px;
}

.filter-controls select {
  max-width: 142px;
}

.filter-controls select:focus,
.search-field:focus-within,
.form-field input:focus,
.form-field select:focus {
  outline: none;
  border-color: var(--primary);
  box-shadow: var(--ring);
}

.search-field {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 196px;
  height: 33px;
  padding: 0 9px;
  border: 1px solid #d0d7df;
  border-radius: 8px;
  background: var(--surface);
  color: var(--muted);
}

.search-field svg {
  width: 13px;
  height: 13px;
  flex: 0 0 auto;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
}

.search-field input {
  width: 100%;
  min-width: 0;
  height: 100%;
  padding: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 11.5px;
}

.search-field input::-webkit-search-cancel-button {
  cursor: pointer;
}

.quota-table {
  min-width: 1050px;
}

.quota-table th {
  padding: 10px 13px;
}

.quota-table td {
  padding: 12px 13px;
  white-space: nowrap;
}

.quota-table th:nth-child(3),
.quota-table th:nth-child(4) {
  min-width: 184px;
}

.member-cell {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 184px;
}

.member-avatar {
  display: grid;
  place-items: center;
  width: 31px;
  height: 31px;
  flex: 0 0 auto;
  border-radius: 9px;
  background: var(--primary-soft);
  color: var(--primary);
  font-size: 12px;
  font-weight: 600;
}

.member-identity {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.3;
}

.member-identity strong {
  max-width: 150px;
  overflow: hidden;
  color: var(--text);
  font-size: 12.5px;
  font-weight: 600;
  text-overflow: ellipsis;
}

.member-identity > span {
  margin-top: 2px;
  color: var(--muted);
  font-size: 10.5px;
}

.member-identity .main-model {
  max-width: 168px;
  margin-top: 3px;
  overflow: hidden;
  color: var(--text-secondary);
  font-family: var(--mono);
  font-size: 9.5px;
  text-overflow: ellipsis;
}

.department-cell {
  color: var(--text-secondary);
  font-size: 12px;
}

.usage-cell {
  min-width: 174px;
}

.usage-line {
  display: flex;
  align-items: baseline;
  gap: 4px;
  font-variant-numeric: tabular-nums;
}

.usage-used {
  color: var(--text);
  font-size: 12px;
  font-weight: 600;
}

.usage-limit {
  color: var(--muted);
  font-size: 10.5px;
}

.usage-percent {
  min-width: 42px;
  margin-left: auto;
  color: var(--text-secondary);
  font-size: 10.5px;
  text-align: right;
}

.usage-cell :deep(.progress) {
  height: 5px;
  margin-top: 7px;
}

.usage-cell :deep(.progress.is-unlimited) {
  background: repeating-linear-gradient(90deg, #edf0f3 0 5px, #f7f9fb 5px 9px);
}

.usage-cell :deep(.progress.is-unlimited > span) {
  display: none;
}

.usage-caption {
  margin-top: 5px;
  color: var(--muted);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
}

.source-badge {
  display: inline-flex;
  align-items: center;
  padding: 3px 8px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface-muted);
  color: var(--text-secondary);
  font-size: 10.5px;
  white-space: nowrap;
}

.status-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: currentColor;
}

.tag-neutral {
  background: var(--surface-muted);
  color: var(--text-secondary);
}

.row-action {
  width: 66px;
  text-align: right;
}

.row-action .btn {
  min-width: 50px;
}

.quota-table th:last-child,
.quota-table td:last-child {
  position: sticky;
  right: 0;
  z-index: 2;
  background: var(--surface);
  box-shadow: -8px 0 10px -12px rgba(16, 28, 36, 0.35);
}

.quota-table th:last-child {
  background: var(--surface-muted);
}

.quota-table tbody tr:hover td:last-child {
  background: var(--primary-tint);
}

.table-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 11px 16px;
  border-top: 1px solid var(--border);
  color: var(--muted);
  font-size: 10.5px;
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

.empty-copy .btn {
  margin-top: 4px;
}

.department-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  padding: 16px;
}

.dept-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 286px;
  padding: 15px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface);
}

.global-card {
  border-color: #d4e0ed;
  background: var(--primary-tint);
}

.dept-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.dept-title-wrap {
  min-width: 0;
}

.dept-name {
  overflow: hidden;
  color: var(--text);
  font-size: 13.5px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dept-sub {
  margin-top: 4px;
  color: var(--muted);
  font-size: 10.5px;
  line-height: 1.45;
}

.dept-head .tag {
  flex: 0 0 auto;
}

.global-value {
  display: flex;
  align-items: baseline;
  gap: 7px;
  margin: 15px 0 12px;
}

.global-value strong {
  color: var(--primary);
  font-size: 25px;
  font-weight: 600;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
}

.global-value span {
  color: var(--muted);
  font-size: 10.5px;
}

.dept-usage-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: 14px;
  padding: 10px 11px;
  border-radius: 9px;
  background: var(--surface-muted);
}

.global-card .dept-usage-grid {
  display: none;
}

.dept-stat-label {
  color: var(--muted);
  font-size: 10px;
}

.dept-stat-value {
  margin-top: 4px;
  overflow: hidden;
  color: var(--text);
  font-size: 13px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dept-limits {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 13px 0 15px;
}

.limit-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
  color: var(--muted);
  font-size: 11px;
}

.limit-row strong {
  min-width: 0;
  overflow: hidden;
  color: var(--text-secondary);
  font-size: 11.5px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.limit-row .model-value {
  font-family: var(--mono);
  font-size: 10.5px;
}

.dept-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: auto;
  padding-top: 12px;
  border-top: 1px solid var(--border);
}

.dept-note {
  min-width: 0;
  color: var(--muted);
  font-size: 10px;
  line-height: 1.45;
}

.dept-footer .btn {
  flex: 0 0 auto;
}

.add-department {
  align-items: flex-start;
  justify-content: center;
  gap: 7px;
  border-style: dashed;
  background: transparent;
  color: var(--text);
  text-align: left;
  cursor: pointer;
}

.add-department:hover {
  border-color: var(--primary);
  background: var(--primary-tint);
}

.add-mark {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  margin-bottom: 5px;
  border-radius: 9px;
  background: var(--primary-soft);
  color: var(--primary);
  font-size: 19px;
  line-height: 1;
}

.add-department strong {
  font-size: 13px;
  font-weight: 600;
}

.add-department > span:last-child {
  max-width: 230px;
  color: var(--muted);
  font-size: 11px;
  line-height: 1.6;
}

.modal-subtitle {
  margin: 5px 0 0;
  color: var(--muted);
  font-size: 11.5px;
}

.modal-header > div {
  min-width: 0;
}

.modal-header h2 {
  overflow-wrap: anywhere;
}

.modal-close:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.form-error {
  padding: 9px 11px;
  border: 1px solid #f3c4c0;
  border-radius: 8px;
  background: var(--danger-soft);
  color: var(--danger);
  font-size: 12px;
}

.current-usage-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.current-usage-grid > div {
  padding: 11px 12px;
  border: 1px solid var(--border);
  border-radius: 9px;
  background: var(--surface-muted);
}

.current-usage-grid span {
  display: block;
  color: var(--muted);
  font-size: 10.5px;
}

.current-usage-grid strong {
  display: block;
  margin-top: 5px;
  color: var(--text);
  font-size: 16px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.form-field {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.form-field label {
  color: var(--text-secondary);
  font-size: 12px;
  font-weight: 500;
}

.form-field input,
.form-field select {
  width: 100%;
  height: 37px;
  font-size: 12.5px;
}

.form-field p,
.field-help {
  margin: 0;
  color: var(--muted);
  font-size: 10.5px;
  line-height: 1.55;
}

.form-grid-two {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.input-with-suffix {
  position: relative;
}

.input-with-suffix input {
  padding-right: 66px;
}

.input-with-suffix > span {
  position: absolute;
  top: 50%;
  right: 11px;
  transform: translateY(-50%);
  color: var(--muted);
  font-size: 10.5px;
  pointer-events: none;
}

.unlimited-action {
  align-self: flex-start;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--primary);
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
}

.unlimited-action:hover {
  text-decoration: underline;
}

.inheritance-note {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--primary-tint);
  font-size: 11px;
}

.inheritance-note span {
  color: var(--muted);
}

.inheritance-note strong {
  color: var(--primary);
  font-weight: 500;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@media (max-width: 1280px) {
  .filter-controls .search-field {
    width: 170px;
  }

  .filter-controls select {
    max-width: 128px;
  }
}

@media (max-width: 1180px) {
  .metric-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .department-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .workspace-toolbar {
    align-items: flex-start;
    flex-direction: column;
  }

  .filter-controls {
    justify-content: flex-start;
    width: 100%;
  }

  .search-field {
    flex: 1 1 210px;
  }
}

@media (max-width: 1100px) {
  .period-caption {
    align-items: flex-start;
    flex-wrap: wrap;
    line-height: 1.5;
  }

  .health-strip {
    align-items: flex-start;
    flex-wrap: wrap;
  }

  .health-copy {
    align-items: flex-start;
    flex-direction: column;
    gap: 3px;
  }

  .health-strip .btn {
    margin-left: 32px;
  }

  .table-footer {
    align-items: flex-start;
    flex-direction: column;
    gap: 5px;
    line-height: 1.5;
  }

  .department-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    padding: 12px;
  }

  .dept-card {
    min-height: 0;
  }

  .quota-table {
    min-width: 0;
  }

  .quota-table thead {
    display: none;
  }

  .quota-table,
  .quota-table tbody,
  .quota-table tr,
  .quota-table td {
    display: block;
    width: 100%;
  }

  .quota-table tbody {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
    padding: 12px;
    background: var(--bg);
  }

  .quota-table tr {
    padding: 12px;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--surface);
  }

  .quota-table td {
    display: grid;
    grid-template-columns: 88px minmax(0, 1fr);
    align-items: center;
    gap: 10px;
    padding: 7px 0;
    border: 0;
    white-space: normal;
  }

  .quota-table td::before {
    content: attr(data-label);
    color: var(--muted);
    font-size: 11px;
  }

  .quota-table td:first-child,
  .quota-table td.row-action {
    display: block;
  }

  .quota-table td:first-child::before {
    display: none;
  }

  .quota-table td:first-child {
    padding-bottom: 11px;
    border-bottom: 1px solid var(--border);
  }

  .quota-table td.row-action {
    padding-top: 12px;
  }

  .quota-table td.row-action::before {
    display: none;
  }

  .quota-table th:last-child,
  .quota-table td:last-child {
    position: static;
    box-shadow: none;
  }

  .quota-table tbody tr:hover td:last-child {
    background: transparent;
  }

  .member-cell {
    min-width: 0;
  }

  .member-identity strong,
  .member-identity .main-model {
    max-width: 100%;
  }

  .usage-cell {
    min-width: 0;
  }

  .usage-line {
    flex-wrap: wrap;
  }

  .usage-percent {
    margin-left: auto;
  }

  .row-action {
    width: auto;
    text-align: left;
  }

  .row-action .btn {
    width: 100%;
    height: 33px;
  }

  .filter-controls {
    gap: 8px;
  }

  .success-toast {
    top: 66px;
    right: 16px;
    left: 16px;
    max-width: none;
  }
}

@media (max-width: 760px) {
  .department-grid,
  .quota-table tbody {
    grid-template-columns: minmax(0, 1fr);
  }

  .filter-controls .search-field {
    flex: 1 1 100%;
    width: 100%;
  }

  .filter-controls select {
    flex: 1 1 calc(50% - 4px);
    max-width: none;
    min-width: 0;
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
    font-size: 22px;
  }

  .cost-value {
    font-size: 19px;
  }

  .metric-foot {
    white-space: normal;
    line-height: 1.45;
  }

  .page-actions {
    width: 100%;
  }

  .page-actions .btn {
    flex: 1 1 auto;
  }

  .workspace-toolbar {
    padding: 11px 12px;
  }

  .view-tabs {
    width: 100%;
  }

  .view-tabs button {
    flex: 1;
    justify-content: center;
  }

  .form-grid-two {
    grid-template-columns: minmax(0, 1fr);
  }

  .modal-backdrop {
    align-items: flex-end;
    padding: 0;
  }

  .modal {
    width: 100%;
    max-height: 92vh;
    border-radius: 16px 16px 0 0;
  }

  .modal-header,
  .modal-body,
  .modal-footer {
    padding-left: 16px;
    padding-right: 16px;
  }

  .inheritance-note {
    align-items: flex-start;
    flex-direction: column;
    gap: 4px;
  }
}

@media (pointer: coarse) {
  .search-field input,
  .filter-controls select,
  .form-field input,
  .form-field select {
    font-size: 16px;
  }
}
</style>
