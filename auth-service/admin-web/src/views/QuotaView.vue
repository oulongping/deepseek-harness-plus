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
  over: { label: '已超额', tag: 'badge-bad' },
  near: { label: '接近上限', tag: 'badge-warn' },
  normal: { label: '使用正常', tag: 'badge-ok' },
  unlimited: { label: '未设上限', tag: 'badge-outline' },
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
  <section class="page">
    <div class="page-head">
      <div>
        <h1 class="page-title">额度与计费</h1>
        <p class="page-sub">按成员、部门和全局默认管理每月额度，及时发现超额风险。</p>
      </div>
      <div class="page-actions">
        <RouterLink to="/quota/ledger" class="btn">
          <svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-file" /></svg>
          额度流水
        </RouterLink>
        <button type="button" class="btn" :disabled="loading" @click="load">
          {{ loading ? '刷新中…' : '刷新' }}
        </button>
        <button type="button" class="btn btn-primary" @click="openCreatePolicy">新建部门策略</button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error load-error" role="alert">
      <span class="grow">{{ error }}</span>
      <button type="button" class="btn btn-sm" :disabled="loading" @click="load">重新加载</button>
    </div>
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

    <div v-if="loading && !defaults" class="card">
      <div class="loading-row">
        <span class="spinner" aria-hidden="true"></span>
        <span>正在汇总本月额度与用量…</span>
      </div>
    </div>

    <template v-else-if="defaults">
      <div class="row-wrap period-caption">
        <span class="status-dot" aria-hidden="true"></span>
        <strong class="subtle">{{ monthLabel }}用量</strong>
        <span class="small muted">按 UTC 自然月统计，成本最多保留 4 位小数</span>
      </div>

      <div class="stat-grid cols-4">
        <article class="stat">
          <div class="stat-head">
            <span class="stat-label">本月 Token 消耗</span>
            <span class="stat-icon">
              <svg viewBox="0 0 24 24"><use href="#i-sparkles" /></svg>
            </span>
          </div>
          <div class="stat-value" :title="exactTokens(totalTokens)">{{ tokens(totalTokens) }}</div>
          <div class="stat-foot">{{ activeMembers }} 名成员产生调用</div>
        </article>

        <article class="stat">
          <div class="stat-head">
            <span class="stat-label">本月模型成本</span>
            <span class="stat-icon ok">
              <svg viewBox="0 0 24 24"><use href="#i-wallet" /></svg>
            </span>
          </div>
          <div class="stat-value sm">{{ cost(totalCost) }}</div>
          <div class="stat-foot">按已上报用量与模型价格汇总</div>
        </article>

        <article class="stat">
          <div class="stat-head">
            <span class="stat-label">需要关注的成员</span>
            <span class="stat-icon" :class="riskCount > 0 ? 'warn' : 'ok'">
              <svg viewBox="0 0 24 24"><use href="#i-shield" /></svg>
            </span>
          </div>
          <div class="stat-value">{{ riskCount }}<span class="stat-unit">人</span></div>
          <div class="stat-foot">
            <span :class="{ 'bad-text': overCount > 0 }">{{ overCount }} 人已超额</span>
            <span>·</span>
            <span :class="{ 'warn-text': nearCount > 0 }">{{ nearCount }} 人接近上限</span>
          </div>
        </article>

        <article class="stat">
          <div class="stat-head">
            <span class="stat-label">独立额度配置</span>
            <span class="stat-icon info">
              <svg viewBox="0 0 24 24"><use href="#i-sliders" /></svg>
            </span>
          </div>
          <div class="stat-value">
            {{ personalCount + configuredDepartments }}<span class="stat-unit">项</span>
          </div>
          <div class="stat-foot">
            {{ personalCount }} 人个人覆盖 · {{ configuredDepartments }} 个部门策略
          </div>
        </article>
      </div>

      <div v-if="riskCount > 0" class="alert alert-warn health-strip">
        <span class="health-mark" aria-hidden="true">!</span>
        <div class="health-copy">
          <strong>{{ riskCount }} 名成员达到 80% 预警线</strong>
          <span>其中 {{ overCount }} 人已达到 Token 或成本上限，建议检查额度或超额策略。</span>
        </div>
        <button type="button" class="btn btn-sm" @click="showRisk">查看风险成员</button>
      </div>
      <div v-else class="alert alert-success health-strip">
        <span class="health-mark" aria-hidden="true">✓</span>
        <div class="health-copy">
          <strong>本月额度使用平稳</strong>
          <span>当前没有成员达到 80% 预警线。</span>
        </div>
      </div>

      <article class="card">
        <header class="card-head">
          <div class="tabs" role="group" aria-label="额度管理视图">
            <button
              type="button"
              class="tab"
              :class="{ active: tab === 'members' }"
              :aria-pressed="tab === 'members'"
              @click="tab = 'members'"
            >
              成员额度 <span class="tab-count">{{ rows.length }}</span>
            </button>
            <button
              type="button"
              class="tab"
              :class="{ active: tab === 'departments' }"
              :aria-pressed="tab === 'departments'"
              @click="tab = 'departments'"
            >
              部门策略 <span class="tab-count">{{ organizations.length }}</span>
            </button>
          </div>
        </header>

        <template v-if="tab === 'members'">
          <div class="filter-bar">
            <input
              v-model="search"
              class="input search"
              type="search"
              placeholder="搜索成员、部门或模型"
              aria-label="搜索成员额度"
            />
            <select v-model="departmentFilter" class="select" aria-label="按部门筛选">
              <option value="all">全部部门</option>
              <option v-for="department in departmentOptions" :key="department" :value="department">
                {{ department }}
              </option>
              <option :value="UNASSIGNED">未分组</option>
            </select>
            <select v-model="statusFilter" class="select" aria-label="按额度状态筛选">
              <option value="all">全部状态</option>
              <option value="attention">超额与接近上限</option>
              <option value="over">仅已超额</option>
              <option value="healthy">正常与未设限</option>
            </select>
            <select v-model="sortOrder" class="select" aria-label="排序方式">
              <option value="usage">按 Token 用量</option>
              <option value="cost">按成本用量</option>
              <option value="risk">按使用比例</option>
              <option value="name">按成员名称</option>
            </select>
          </div>

          <div class="table-wrap">
            <table v-table-labels class="quota-table">
              <thead>
                <tr>
                  <th>成员</th>
                  <th>部门</th>
                  <th>Token 使用</th>
                  <th>成本使用</th>
                  <th>额度来源</th>
                  <th>状态</th>
                  <th class="num">操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-if="loading && rows.length === 0">
                  <td colspan="7">
                    <div class="loading-row">
                      <span class="spinner" aria-hidden="true"></span>正在加载成员额度…
                    </div>
                  </td>
                </tr>
                <tr v-else-if="filteredRows.length === 0">
                  <td colspan="7">
                    <div class="empty">
                      <span class="empty-icon">
                        <svg viewBox="0 0 24 24"><use href="#i-users" /></svg>
                      </span>
                      <span class="empty-title">
                        {{ hasFilters ? '没有符合筛选条件的成员' : '还没有成员' }}
                      </span>
                      <span v-if="hasFilters" class="empty-sub">试试更换关键词或清除筛选条件。</span>
                      <button
                        v-if="hasFilters"
                        type="button"
                        class="btn btn-sm"
                        @click="clearFilters"
                      >清除筛选</button>
                    </div>
                  </td>
                </tr>
                <tr v-for="row in filteredRows" :key="row.userId">
                  <td class="cell-main">
                    <div class="member-cell">
                      <span class="member-avatar" aria-hidden="true">
                        {{ (row.displayName || row.username).slice(0, 1).toUpperCase() }}
                      </span>
                      <span class="cell-stack">
                        <span class="cell-title truncate" :title="row.displayName">{{ row.displayName }}</span>
                        <span class="cell-sub">@{{ row.username }}</span>
                        <span
                          v-if="row.mainModel"
                          class="cell-sub mono truncate main-model"
                          :title="`主要模型：${row.mainModel}`"
                        >{{ row.mainModel }}</span>
                      </span>
                    </div>
                  </td>
                  <td class="cell-muted">{{ row.department ?? UNASSIGNED }}</td>
                  <td>
                    <div class="quota-usage" :title="progressTitle(row, 'token')">
                      <div class="quota-usage-head">
                        <span class="quota-used">{{ tokens(row.usedTokens) }}</span>
                        <span class="quota-limit">
                          / {{ row.monthlyTokens > 0 ? tokens(row.monthlyTokens) : '不限' }}
                        </span>
                        <span v-if="row.monthlyTokens > 0" class="quota-percent">{{ row.tokenPercent }}%</span>
                      </div>
                      <div
                        :class="progressClass(row, 'token')"
                        role="progressbar"
                        :aria-valuenow="Math.min(100, row.tokenPercent)"
                        aria-valuemin="0"
                        aria-valuemax="100"
                      >
                        <span :style="{ width: progressWidth(row, 'token') }" />
                      </div>
                      <div
                        class="quota-caption"
                        :class="{ 'bad-text': row.monthlyTokens > 0 && row.usedTokens > row.monthlyTokens }"
                      >
                        {{ remainingText(row, 'token') }}
                      </div>
                    </div>
                  </td>
                  <td>
                    <div class="quota-usage" :title="progressTitle(row, 'cost')">
                      <div class="quota-usage-head">
                        <span class="quota-used">{{ cost(row.usedCost) }}</span>
                        <span class="quota-limit">
                          / {{ row.monthlyCost > 0 ? cost(row.monthlyCost) : '不限' }}
                        </span>
                        <span v-if="row.monthlyCost > 0" class="quota-percent">{{ row.costPercent }}%</span>
                      </div>
                      <div
                        :class="progressClass(row, 'cost')"
                        role="progressbar"
                        :aria-valuenow="Math.min(100, row.costPercent)"
                        aria-valuemin="0"
                        aria-valuemax="100"
                      >
                        <span :style="{ width: progressWidth(row, 'cost') }" />
                      </div>
                      <div
                        class="quota-caption"
                        :class="{ 'bad-text': row.monthlyCost > 0 && row.usedCost > row.monthlyCost }"
                      >
                        {{ remainingText(row, 'cost') }}
                      </div>
                    </div>
                  </td>
                  <td>
                    <span
                      class="badge badge-outline"
                      :title="row.quotaSource === 'USER' ? '优先使用成员个人额度' : row.quotaSource === 'DEPARTMENT' ? '未设置个人额度，继承所在部门策略' : '未设置个人或部门额度，继承全局默认'"
                    >{{ sourceLabel(row) }}</span>
                  </td>
                  <td>
                    <span class="badge" :class="STATUS_META[statusOf(row)].tag">
                      <span class="dot"></span>{{ STATUS_META[statusOf(row)].label }}
                    </span>
                  </td>
                  <td>
                    <div class="table-actions">
                      <button type="button" class="btn btn-sm" @click="openMemberEditor(row)">调整</button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="table-foot">
            <span>显示 {{ filteredRows.length }} / {{ rows.length }} 名成员</span>
            <span>0 表示对应维度不设上限；个人额度优先于部门与全局默认</span>
          </div>
        </template>

        <template v-else>
          <div class="card-body">
            <div class="dept-grid">
              <article class="dept-tile global-tile">
                <div class="row-top">
                  <div class="grow">
                    <div class="dept-name">全局默认策略</div>
                    <div class="dept-sub">未配置个人或部门额度时生效</div>
                  </div>
                  <span class="badge badge-brand">全局</span>
                </div>
                <div class="global-value">
                  <strong>{{ tokens(defaults.monthlyTokens) }}</strong>
                  <span>Tokens / 人 / 月</span>
                </div>
                <dl class="kv dept-kv">
                  <dt>成本上限</dt>
                  <dd class="num">{{ cost(defaults.monthlyCost) }} / 人</dd>
                  <dt>超额动作</dt>
                  <dd>{{ actionLabel(defaults.overLimitAction) }}</dd>
                  <dt>降级模型</dt>
                  <dd class="mono">{{ defaults.degradeModel ? modelName(defaults.degradeModel) : '未配置' }}</dd>
                </dl>
                <div class="dept-foot">
                  <span class="dept-note">所有未覆盖成员适用</span>
                  <button type="button" class="btn btn-sm" @click="openGlobalPolicy">编辑默认策略</button>
                </div>
              </article>

              <article v-for="row in departmentCards" :key="row.department" class="dept-tile">
                <div class="row-top">
                  <div class="grow">
                    <div class="dept-name" :title="row.department">{{ row.department }}</div>
                    <div class="dept-sub">
                      {{ row.members }} 名成员 · {{ row.configured ? '独立策略' : '继承全局默认' }}
                    </div>
                  </div>
                  <span v-if="row.overLimitMembers > 0" class="badge badge-bad">{{ row.overLimitMembers }} 人超额</span>
                  <span v-else-if="row.nearLimitMembers > 0" class="badge badge-warn">{{ row.nearLimitMembers }} 人预警</span>
                  <span v-else class="badge badge-ok">平稳</span>
                </div>

                <div class="dept-usage">
                  <div>
                    <div class="dept-stat-label">本月成员 Token 合计</div>
                    <div class="dept-stat-value" :title="exactTokens(row.usedTokens)">{{ tokens(row.usedTokens) }}</div>
                  </div>
                  <div>
                    <div class="dept-stat-label">本月成本合计</div>
                    <div class="dept-stat-value">{{ cost(row.usedCost) }}</div>
                  </div>
                </div>

                <dl class="kv dept-kv">
                  <dt>每人 Token / 月</dt>
                  <dd class="num">{{ row.monthlyTokens > 0 ? tokens(row.monthlyTokens) : '不限' }}</dd>
                  <dt>每人成本 / 月</dt>
                  <dd class="num">{{ row.monthlyCost > 0 ? cost(row.monthlyCost) : '不限' }}</dd>
                  <dt>超额动作</dt>
                  <dd>{{ actionLabel(row.overLimitAction) }}</dd>
                  <dt>降级模型</dt>
                  <dd class="mono">{{ row.degradeModel ? modelName(row.degradeModel) : '未配置' }}</dd>
                </dl>

                <div class="dept-foot">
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

              <button type="button" class="dept-tile dept-add" @click="openCreatePolicy">
                <span class="dept-add-icon" aria-hidden="true">+</span>
                <span class="dept-add-title">新建部门策略</span>
                <span class="dept-add-hint">为部门内未单独配置额度的成员设置每人每月上限</span>
              </button>
            </div>
          </div>

          <div class="table-foot">
            <span>部门用量为全部成员的本月合计，不与个人月度限额直接相除</span>
            <span>个人额度优先于部门策略</span>
          </div>
        </template>
      </article>
    </template>

    <div v-if="editingMember" class="modal-backdrop" @click.self="closeMemberEditor">
      <form
        class="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="member-dialog-title"
        @submit.prevent="saveMember"
      >
        <header class="modal-header">
          <div>
            <h2 id="member-dialog-title">调整成员额度</h2>
            <p>
              {{ editingMember.displayName }} · {{ editingMember.department ?? UNASSIGNED }} · 当前{{ sourceLabel(editingMember) }}
            </p>
          </div>
          <button
            type="button"
            class="modal-close"
            aria-label="关闭"
            :disabled="savingMember"
            @click="closeMemberEditor"
          >×</button>
        </header>
        <div class="modal-body">
          <div v-if="memberError" class="alert alert-error" role="alert">{{ memberError }}</div>
          <div class="grid-2">
            <div class="surface-inset">
              <span class="tiny muted">本月已用 Token</span>
              <strong class="current-figure" :title="exactTokens(editingMember.usedTokens)">
                {{ tokens(editingMember.usedTokens) }}
              </strong>
            </div>
            <div class="surface-inset">
              <span class="tiny muted">本月已用成本</span>
              <strong class="current-figure">{{ cost(editingMember.usedCost) }}</strong>
            </div>
          </div>
          <div class="field">
            <label class="field-label" for="member-token-limit">月度 Token 额度</label>
            <div class="input-group">
              <input
                id="member-token-limit"
                v-model.number="memberForm.tokens"
                class="input"
                type="number"
                min="0"
                step="1"
              />
              <span class="input-suffix">Tokens</span>
            </div>
            <span class="field-hint">0 表示不限制 Token 使用量；修改后仅影响后续额度判断，不会清空本月用量。</span>
          </div>
          <div class="field">
            <label class="field-label" for="member-cost-limit">月度成本额度</label>
            <div class="input-group">
              <input
                id="member-cost-limit"
                v-model.number="memberForm.cost"
                class="input"
                type="number"
                min="0"
                step="0.01"
              />
              <span class="input-suffix">元</span>
            </div>
            <span class="field-hint">0 表示不限制成本。任一维度达到上限都会触发超额策略。</span>
          </div>
          <button
            type="button"
            class="btn-link link-action"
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

    <div v-if="policyEditor" class="modal-backdrop" @click.self="closePolicyEditor">
      <form
        class="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="policy-dialog-title"
        @submit.prevent="savePolicy"
      >
        <header class="modal-header">
          <div>
            <h2 id="policy-dialog-title">{{ policyTitle }}</h2>
            <p>
              {{ policyEditor.mode === 'global' ? '作为未配置部门或个人额度时的默认值' : '应用于部门内未设置个人额度的成员' }}
            </p>
          </div>
          <button
            type="button"
            class="modal-close"
            aria-label="关闭"
            :disabled="savingPolicy"
            @click="closePolicyEditor"
          >×</button>
        </header>
        <div class="modal-body">
          <div v-if="policyError" class="alert alert-error" role="alert">{{ policyError }}</div>
          <div class="form-grid">
            <div v-if="policyEditor.mode === 'create'" class="field span-2">
              <label class="field-label" for="policy-department">部门名称</label>
              <input
                id="policy-department"
                v-model="policyEditor.department"
                class="input"
                list="quota-departments"
                placeholder="选择已有部门或输入新部门"
              />
              <datalist id="quota-departments">
                <option v-for="department in departmentOptions" :key="department" :value="department" />
              </datalist>
              <span class="field-hint">新部门会同步加入组织目录；已有独立策略的部门请直接编辑。</span>
            </div>
            <div class="field">
              <label class="field-label" for="policy-token-limit">每人每月 Token</label>
              <div class="input-group">
                <input
                  id="policy-token-limit"
                  v-model.number="policyEditor.tokens"
                  class="input"
                  type="number"
                  min="0"
                  step="1"
                />
                <span class="input-suffix">Tokens</span>
              </div>
            </div>
            <div class="field">
              <label class="field-label" for="policy-cost-limit">每人每月成本</label>
              <div class="input-group">
                <input
                  id="policy-cost-limit"
                  v-model.number="policyEditor.cost"
                  class="input"
                  type="number"
                  min="0"
                  step="0.01"
                />
                <span class="input-suffix">元</span>
              </div>
            </div>
            <p class="field-hint span-2">
              {{ policyEditor.mode === 'global' ? '成本额度为 0 表示不限成本；全局 Token 默认值需大于 0，成员与部门可单独设为不限。' : '两个维度相互独立，0 表示该维度不限；任一维度达到上限即视为超额。' }}
            </p>
            <div class="field span-2">
              <label class="field-label" for="policy-action">超额动作</label>
              <select id="policy-action" v-model="policyEditor.action" class="select">
                <option v-for="action in ACTIONS" :key="action.value" :value="action.value">{{ action.label }}</option>
              </select>
              <span class="field-hint">{{ policyActionDescription }}</span>
            </div>
            <div v-if="policyEditor.action === 'DEGRADE'" class="field span-2">
              <label class="field-label" for="policy-degrade-model">降级模型</label>
              <select id="policy-degrade-model" v-model="policyEditor.degradeModel" class="select">
                <option value="">未选择模型（超额时阻断）</option>
                <option v-for="model in models" :key="model.id" :value="model.id">
                  {{ model.name || model.id }}
                </option>
              </select>
              <span class="field-hint">仅可选择模型目录中的模型；实际降级还会经过成员的模型授权检查。</span>
            </div>
            <div class="callout callout-brand inheritance span-2">
              <span>生效顺序</span>
              <strong>个人额度 → 部门策略 → 全局默认</strong>
            </div>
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
  </section>
</template>

<style scoped>
.load-error {
  align-items: center;
  justify-content: space-between;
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

.period-caption .status-dot {
  background: var(--ok);
}

.stat-unit {
  margin-left: 5px;
  color: var(--ink-3);
  font-size: 12px;
  font-weight: 400;
  letter-spacing: 0;
}

.bad-text {
  color: var(--bad);
}

.warn-text {
  color: var(--warn);
}

.health-strip {
  align-items: center;
}

.health-mark {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--surface);
  font-size: 11px;
  font-weight: 600;
}

.alert-warn .health-mark {
  color: var(--warn);
}

.alert-success .health-mark {
  color: var(--ok);
}

.health-copy {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.health-copy strong {
  font-weight: 600;
}

.health-copy span {
  font-size: 12px;
}

.quota-table {
  min-width: 1040px;
}

.member-cell {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.member-avatar {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 30px;
  height: 30px;
  border-radius: 9px;
  background: var(--brand-soft);
  color: var(--brand-ink);
  font-size: 11px;
  font-weight: 600;
}

.main-model {
  max-width: 168px;
}

.quota-usage {
  min-width: 176px;
}

.quota-usage-head {
  display: flex;
  align-items: baseline;
  gap: 4px;
  font-variant-numeric: tabular-nums;
}

.quota-used {
  color: var(--ink);
  font-size: 12.5px;
  font-weight: 600;
}

.quota-limit {
  color: var(--ink-3);
  font-size: 11px;
}

.quota-percent {
  margin-left: auto;
  color: var(--ink-2);
  font-size: 11px;
  text-align: right;
}

.quota-usage .progress {
  margin-top: 7px;
}

.quota-usage .progress.is-unlimited {
  background: repeating-linear-gradient(90deg, var(--line) 0 5px, var(--surface-3) 5px 9px);
}

.quota-usage .progress.is-unlimited > span {
  display: none;
}

.quota-caption {
  margin-top: 5px;
  color: var(--ink-3);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.dept-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

.dept-tile {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--surface-2);
}

.global-tile {
  border-color: var(--brand-line);
  background: var(--brand-soft);
}

.dept-name {
  overflow: hidden;
  color: var(--ink);
  font-size: 13.5px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dept-sub {
  margin-top: 3px;
  color: var(--ink-3);
  font-size: 11.5px;
  line-height: 1.5;
}

.global-value {
  display: flex;
  align-items: baseline;
  gap: 7px;
}

.global-value strong {
  color: var(--brand-ink);
  font-size: 24px;
  font-weight: 600;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
}

.global-value span {
  color: var(--ink-3);
  font-size: 11.5px;
}

.dept-usage {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  background: var(--surface);
}

.dept-stat-label {
  color: var(--ink-3);
  font-size: 11px;
}

.dept-stat-value {
  margin-top: 3px;
  overflow: hidden;
  color: var(--ink);
  font-size: 13px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dept-kv {
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 8px 12px;
  font-size: 12px;
}

.dept-kv dd {
  text-align: right;
}

.dept-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: auto;
  padding-top: 12px;
  border-top: 1px solid var(--line);
}

.dept-note {
  min-width: 0;
  color: var(--ink-3);
  font-size: 11.5px;
  line-height: 1.5;
}

.dept-add {
  align-items: center;
  justify-content: center;
  gap: 6px;
  border-style: dashed;
  background: transparent;
  color: var(--ink);
  font: inherit;
  text-align: center;
  cursor: pointer;
  transition: border-color 0.14s ease, background 0.14s ease;
}

.dept-add:hover {
  border-color: var(--brand-line);
  background: var(--brand-soft);
}

.dept-add-icon {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 1px dashed var(--line-2);
  border-radius: 50%;
  color: var(--brand);
  font-size: 18px;
  line-height: 1;
}

.dept-add-title {
  font-size: 13px;
  font-weight: 600;
}

.dept-add-hint {
  max-width: 24ch;
  color: var(--ink-3);
  font-size: 12px;
  line-height: 1.5;
}

.current-figure {
  display: block;
  margin-top: 4px;
  color: var(--ink);
  font-size: 16px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.link-action {
  align-self: flex-start;
}

.inheritance {
  align-items: center;
  justify-content: space-between;
}

@media (max-width: 1180px) {
  .dept-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 1100px) {
  .quota-table {
    min-width: 0;
  }

  .quota-usage {
    min-width: 0;
  }

  .main-model {
    max-width: 100%;
  }
}

@media (max-width: 820px) {
  .health-strip {
    align-items: flex-start;
    flex-wrap: wrap;
  }

  .notice-toast {
    top: 66px;
    right: 16px;
    left: 16px;
    max-width: none;
  }
}
</style>
