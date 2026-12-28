<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import {
  fetchEnterpriseConfig,
  fetchQuotas,
  saveEnterpriseConfig,
  updateOrgQuota,
  updateQuota,
  type EnterpriseConfig,
  type OrgQuotaRow,
  type QuotaResponse,
  type QuotaRow,
  type QuotaSummary,
} from '../api'
type WorkspaceTab = 'members' | 'departments'
type StatusFilter = 'all' | 'near' | 'over' | 'healthy'
type SortOrder = 'usage' | 'cost' | 'risk' | 'name'
type MemberStatus = 'over' | 'near' | 'normal' | 'unlimited'
type PolicyEditorMode = 'create' | 'org' | 'global'

const PAGE_SIZE = 20
const UNASSIGNED = '未分组'
const ACTIONS = [
  { value: 'WARN', label: '超额告警', description: '达到上限后继续放行，并记录告警。' },
  { value: 'BLOCK', label: '超额阻断', description: '达到上限后拒绝新的模型请求。' },
  { value: 'DEGRADE', label: '超额降级', description: '达到上限后改用指定模型；模型不可用时会阻断。' },
] as const

const rows = ref<QuotaRow[]>([])
const total = ref(0)
const page = ref(0)
const summary = ref<QuotaSummary | null>(null)
const organizations = ref<OrgQuotaRow[]>([])
const config = ref<EnterpriseConfig | null>(null)
const loading = ref(false)
const error = ref('')
const notice = ref('')
let noticeTimer: ReturnType<typeof setTimeout> | undefined
let filterTimer: ReturnType<typeof setTimeout> | undefined
let pickerTimer: ReturnType<typeof setTimeout> | undefined
let loadSeq = 0
let pickerSeq = 0

const tab = ref<WorkspaceTab>('members')
const search = ref('')
const departmentFilter = ref('all')
const statusFilter = ref<StatusFilter>('all')
const sortOrder = ref<SortOrder>('usage')

const editingMember = ref<QuotaRow | null>(null)
const memberForm = ref({ tokens: 0, cost: 0 })
const memberError = ref('')
const savingMember = ref(false)
const pickerOpen = ref(false)
const pickerQuery = ref('')
const pickerRows = ref<QuotaRow[]>([])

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

const currentMonth = ref('')
const monthLabel = computed(() => {
  const [year, month] = currentMonth.value.split('-').map(Number)
  if (!year || !month) return ''
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, 1)))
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
  over: { label: '超额', tag: 'badge-bad' },
  near: { label: '预警', tag: 'badge-warn' },
  normal: { label: '正常', tag: 'badge-ok' },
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

function maxPercent(row: QuotaRow): number {
  return Math.max(row.tokenPercent, row.costPercent)
}

function usageProgressClass(row: QuotaRow): string {
  const status = statusOf(row)
  if (status === 'unlimited') return 'progress is-unlimited'
  if (status === 'over') return 'progress bad'
  if (status === 'near') return 'progress warn'
  return 'progress'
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

const totalTokens = computed(() => summary.value?.totalTokens ?? 0)
const totalCost = computed(() => summary.value?.totalCost ?? 0)
const activeMembers = computed(() => summary.value?.activeMembers ?? 0)
const personalCount = computed(() => summary.value?.personalCount ?? 0)
const configuredDepartments = computed(() => organizations.value.filter((row) => row.configured).length)
const overCount = computed(() => summary.value?.overCount ?? 0)
const nearCount = computed(() => summary.value?.nearCount ?? 0)
const riskCount = computed(() => overCount.value + nearCount.value)
const totalCostLimit = computed(() => summary.value?.totalCostLimit ?? 0)
const memberCount = computed(() => summary.value?.members ?? 0)
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)))
const budgetPercent = computed(() =>
  totalCostLimit.value > 0
    ? Math.min(100, Math.round((totalCost.value / totalCostLimit.value) * 100))
    : 0,
)

const departmentOptions = computed(() =>
  organizations.value
    .filter((row) => row.department !== UNASSIGNED)
    .map((row) => row.department),
)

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

function quotaParams(pageIndex = page.value) {
  return {
    query: search.value.trim(),
    department: departmentFilter.value === 'all' ? '' : departmentFilter.value,
    status: statusFilter.value === 'all' ? '' : statusFilter.value,
    sort: sortOrder.value,
    page: pageIndex,
    size: PAGE_SIZE,
  }
}

function applyResponse(response: QuotaResponse): void {
  rows.value = response.items
  total.value = response.total
  page.value = response.page
  summary.value = response.summary
  organizations.value = response.organizations
  currentMonth.value = response.month
}

async function loadQuotas(): Promise<void> {
  const seq = ++loadSeq
  loading.value = true
  error.value = ''
  try {
    const response = await fetchQuotas(quotaParams())
    if (seq !== loadSeq) return
    applyResponse(response)
    if (response.items.length === 0 && response.page > 0 && response.total > 0) {
      page.value = Math.max(0, Math.ceil(response.total / PAGE_SIZE) - 1)
      await loadQuotas()
    }
  } catch (failure) {
    if (seq === loadSeq) {
      error.value = failure instanceof Error ? failure.message : String(failure)
    }
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

function changePage(delta: number): void {
  const next = page.value + delta
  if (next < 0 || next >= pageCount.value) return
  page.value = next
  void loadQuotas()
}

async function loadPicker(): Promise<void> {
  const seq = ++pickerSeq
  try {
    const response = await fetchQuotas({
      query: pickerQuery.value.trim(),
      sort: 'risk',
      page: 0,
      size: 50,
    })
    if (seq === pickerSeq) pickerRows.value = response.items
  } catch {
    if (seq === pickerSeq) pickerRows.value = []
  }
}

function openPicker(): void {
  pickerQuery.value = ''
  pickerRows.value = []
  pickerOpen.value = true
  void loadPicker()
}

function closePicker(): void {
  pickerOpen.value = false
}

function pickMember(row: QuotaRow): void {
  pickerOpen.value = false
  openMemberEditor(row)
}

function clearFilters(): void {
  search.value = ''
  departmentFilter.value = 'all'
  statusFilter.value = 'all'
}

function showRisk(): void {
  tab.value = 'members'
  statusFilter.value = 'all'
  search.value = ''
  departmentFilter.value = 'all'
  sortOrder.value = 'risk'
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
  else if (pickerOpen.value) closePicker()
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [quotaResponse, policy] = await Promise.all([
      fetchQuotas(quotaParams(0)),
      fetchEnterpriseConfig(),
    ])
    applyResponse(quotaResponse)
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
    await updateQuota(target.userId, { monthlyTokens, monthlyCost })
    editingMember.value = null
    notify(`已更新 ${target.displayName} 的个人额度`)
    await loadQuotas()
  } catch (failure) {
    memberError.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    savingMember.value = false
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
    await loadQuotas()
  } catch (failure) {
    policyError.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    savingPolicy.value = false
  }
}

watch([search, departmentFilter, statusFilter, sortOrder], () => {
  page.value = 0
  if (filterTimer !== undefined) clearTimeout(filterTimer)
  filterTimer = setTimeout(() => {
    filterTimer = undefined
    void loadQuotas()
  }, 250)
})

watch(pickerQuery, () => {
  if (!pickerOpen.value) return
  if (pickerTimer !== undefined) clearTimeout(pickerTimer)
  pickerTimer = setTimeout(() => {
    pickerTimer = undefined
    void loadPicker()
  }, 250)
})

onMounted(() => {
  window.addEventListener('keydown', handleDialogKeydown)
  void load()
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleDialogKeydown)
  if (noticeTimer) clearTimeout(noticeTimer)
  if (filterTimer !== undefined) clearTimeout(filterTimer)
  if (pickerTimer !== undefined) clearTimeout(pickerTimer)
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
        <button
          type="button"
          class="btn btn-ghost btn-icon"
          aria-label="刷新额度数据"
          title="刷新"
          :disabled="loading"
          @click="load"
        >
          <svg class="i"><use href="#i-refresh" /></svg>
        </button>
        <RouterLink to="/quota/ledger" class="btn">额度流水</RouterLink>
        <button type="button" class="btn btn-primary" @click="openPicker">调整额度</button>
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
      <div class="metrics">
        <article class="metric">
          <div class="metric-label">
            <span class="metric-icon brand"><svg class="i"><use href="#i-sparkles" /></svg></span>本月 Token 消耗
          </div>
          <div class="metric-value" :title="exactTokens(totalTokens)">{{ tokens(totalTokens) }}</div>
          <div class="metric-foot">{{ activeMembers }} 名成员产生调用</div>
        </article>

        <article class="metric">
          <div class="metric-label">
            <span class="metric-icon ok"><svg class="i"><use href="#i-wallet" /></svg></span>本月模型成本
          </div>
          <div class="metric-value">{{ cost(totalCost) }}</div>
          <div class="metric-foot">按已上报用量与模型价格汇总</div>
        </article>

        <article class="metric">
          <div class="metric-label">
            <span class="metric-icon" :class="riskCount > 0 ? 'warn' : 'ok'">
              <svg class="i"><use href="#i-shield" /></svg>
            </span>需要关注的成员
          </div>
          <div class="metric-value">{{ riskCount }}<small>人</small></div>
          <div class="metric-foot">
            <span :class="{ 'bad-text': overCount > 0 }">{{ overCount }} 人已超额</span>
            <span>·</span>
            <span :class="{ 'warn-text': nearCount > 0 }">{{ nearCount }} 人接近上限</span>
          </div>
        </article>

        <article class="metric">
          <div class="metric-label">
            <span class="metric-icon info"><svg class="i"><use href="#i-sliders" /></svg></span>独立额度配置
          </div>
          <div class="metric-value">{{ personalCount + configuredDepartments }}<small>项</small></div>
          <div class="metric-foot">
            {{ personalCount }} 人个人覆盖 · {{ configuredDepartments }} 个部门策略
          </div>
        </article>
      </div>

      <article class="card">
        <div class="card-body budget-body">
          <div class="row-between">
            <div class="policy-strip">
              <div class="policy-item">
                <span class="policy-label">本月总预算</span>
                <span class="policy-value num" title="按成员已配置的成本额度合计估算">
                  {{ totalCostLimit > 0 ? cost(totalCostLimit) : '未设上限' }}
                </span>
              </div>
              <div class="policy-item">
                <span class="policy-label">已消耗</span>
                <span class="policy-value num">{{ cost(totalCost) }}</span>
              </div>
              <div class="policy-item">
                <span class="policy-label">超额成员</span>
                <span class="policy-value num" :class="{ 'bad-text': overCount > 0 }">{{ overCount }} 人</span>
              </div>
              <div class="policy-item">
                <span class="policy-label">预警成员</span>
                <span class="policy-value num" :class="{ 'warn-text': nearCount > 0 }">{{ nearCount }} 人</span>
              </div>
            </div>
            <div class="row-wrap">
              <span class="badge" :class="riskCount > 0 ? 'badge-warn' : 'badge-ok'">
                <span class="dot"></span>
                {{ totalCostLimit > 0 ? `${budgetPercent}% 已使用` : '未设置成本上限' }}
              </span>
              <button v-if="riskCount > 0" type="button" class="btn btn-sm" @click="showRisk">
                查看风险成员
              </button>
            </div>
          </div>
          <div
            v-if="totalCostLimit > 0"
            class="progress lg budget-progress"
            :class="budgetPercent >= 100 ? 'bad' : budgetPercent >= 80 ? 'warn' : ''"
          >
            <span :style="{ width: `${Math.max(2, budgetPercent)}%` }" />
          </div>
          <div class="row-between" style="margin-top: 10px">
            <span class="tiny muted">
              {{ monthLabel }}用量 · 按服务端时区自然月统计，成本最多保留 4 位小数
            </span>
            <span class="tiny muted">按成员已配置的成本额度合计估算</span>
          </div>
        </div>
      </article>

      <article class="card">
        <div class="tabs" role="group" aria-label="额度管理视图">
          <button
            type="button"
            class="tab"
            :class="{ active: tab === 'members' }"
            :aria-pressed="tab === 'members'"
            @click="tab = 'members'"
          >
            成员额度 <span class="tab-count">{{ memberCount }}</span>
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

        <template v-if="tab === 'members'">
          <div class="toolbar">
            <div class="field-search">
              <svg class="i"><use href="#i-search" /></svg>
              <input
                v-model="search"
                class="input"
                type="search"
                placeholder="搜索成员或部门"
                aria-label="搜索成员额度"
              />
            </div>
            <div class="seg" role="group" aria-label="按额度状态筛选">
              <button type="button" :class="{ active: statusFilter === 'all' }" @click="statusFilter = 'all'">
                全部
              </button>
              <button type="button" :class="{ active: statusFilter === 'healthy' }" @click="statusFilter = 'healthy'">
                正常
              </button>
              <button type="button" :class="{ active: statusFilter === 'near' }" @click="statusFilter = 'near'">
                预警
              </button>
              <button type="button" :class="{ active: statusFilter === 'over' }" @click="statusFilter = 'over'">
                超额
              </button>
            </div>
            <span class="spacer tiny muted">
              显示 <b class="num">{{ total }}</b> / {{ memberCount }} 名成员
            </span>
            <button v-if="hasFilters" type="button" class="btn-link" @click="clearFilters">清除筛选</button>
          </div>

          <div class="subbar">
            <select v-model="departmentFilter" class="select select-sm" aria-label="按部门筛选">
              <option value="all">全部部门</option>
              <option v-for="department in departmentOptions" :key="department" :value="department">
                {{ department }}
              </option>
              <option :value="UNASSIGNED">未分组</option>
            </select>
            <select v-model="sortOrder" class="select select-sm" aria-label="排序方式">
              <option value="usage">按 Token 用量</option>
              <option value="cost">按成本用量</option>
              <option value="risk">按使用比例</option>
              <option value="name">按成员名称</option>
            </select>
            <span class="tiny muted">成员单独额度优先于部门与全局默认值</span>
          </div>

          <div class="table-wrap">
            <table v-table-labels class="quota-table">
              <thead>
                <tr>
                  <th>成员</th>
                  <th>部门</th>
                  <th class="num">本月用量</th>
                  <th class="num">额度</th>
                  <th style="width: 190px">使用率</th>
                  <th>状态</th>
                  <th style="width: 66px"></th>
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
                <tr v-else-if="rows.length === 0">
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
                <tr v-for="row in rows" :key="row.userId">
                  <td>
                    <div class="member-cell">
                      <span class="member-avatar" aria-hidden="true">
                        {{ (row.displayName || row.username).slice(0, 1).toUpperCase() }}
                      </span>
                      <span class="cell-stack">
                        <span class="cell-title truncate" :title="row.displayName">{{ row.displayName }}</span>
                        <span class="cell-sub">@{{ row.username }}</span>
                      </span>
                    </div>
                  </td>
                  <td class="cell-muted">{{ row.department ?? UNASSIGNED }}</td>
                  <td class="num">
                    <div class="cell-stack usage-figures">
                      <span class="cell-title num">{{ cost(row.usedCost) }}</span>
                      <span class="cell-sub num" :title="exactTokens(row.usedTokens)">
                        {{ tokens(row.usedTokens) }} Token
                      </span>
                    </div>
                  </td>
                  <td class="num" :title="`额度来源：${sourceLabel(row)}`">
                    <div class="cell-stack usage-figures">
                      <span class="cell-title num">
                        {{ row.monthlyCost > 0 ? cost(row.monthlyCost) : '不限' }}
                      </span>
                      <span class="cell-sub num">
                        {{ row.monthlyTokens > 0 ? `${tokens(row.monthlyTokens)} Token` : '不限 Token' }}
                      </span>
                    </div>
                  </td>
                  <td>
                    <div
                      class="usage-rate"
                      :title="`${progressTitle(row, 'token')} · ${progressTitle(row, 'cost')}`"
                    >
                      <div
                        :class="usageProgressClass(row)"
                        role="progressbar"
                        :aria-valuenow="Math.min(100, maxPercent(row))"
                        aria-valuemin="0"
                        aria-valuemax="100"
                      >
                        <span
                          :style="{
                            width: statusOf(row) === 'unlimited' ? '0%' : `${Math.min(100, maxPercent(row))}%`,
                          }"
                        />
                      </div>
                      <span class="tiny muted num usage-rate-value">
                        {{ statusOf(row) === 'unlimited' ? '不限' : `${maxPercent(row)}%` }}
                      </span>
                    </div>
                    <div
                      class="quota-caption"
                      :class="{ 'bad-text': statusOf(row) === 'over' }"
                    >
                      {{ remainingText(row, 'cost') }} · {{ remainingText(row, 'token') }}
                    </div>
                  </td>
                  <td>
                    <span class="badge" :class="STATUS_META[statusOf(row)].tag">
                      {{ STATUS_META[statusOf(row)].label }}
                    </span>
                  </td>
                  <td>
                    <button type="button" class="btn-link" @click="openMemberEditor(row)">调整</button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div v-if="total > 0" class="pagination">
            <span>第 {{ page + 1 }} / {{ pageCount }} 页 · 共 {{ total }} 名成员</span>
            <div class="pagination-actions">
              <button type="button" class="btn btn-sm" :disabled="page === 0 || loading" @click="changePage(-1)">
                上一页
              </button>
              <button type="button" class="btn btn-sm" :disabled="page + 1 >= pageCount || loading" @click="changePage(1)">
                下一页
              </button>
            </div>
          </div>

          <div class="table-foot">
            <span>成员单独额度优先于部门与全局默认值</span>
            <span>达到 80% 触发预警，达到上限按超额策略处理</span>
          </div>
        </template>

        <template v-else>
          <div class="toolbar">
            <div class="policy-strip">
              <div class="policy-item">
                <span class="policy-label">全局默认（每人 / 月）</span>
                <span class="policy-value num">
                  {{ tokens(defaults.monthlyTokens) }} Token · {{ cost(defaults.monthlyCost) }}
                </span>
              </div>
              <div class="policy-item">
                <span class="policy-label">超额策略</span>
                <span class="policy-value">{{ actionLabel(defaults.overLimitAction) }}</span>
              </div>
              <div class="policy-item">
                <span class="policy-label">降级模型</span>
                <span class="policy-value mono">
                  {{ defaults.degradeModel ? modelName(defaults.degradeModel) : '未配置' }}
                </span>
              </div>
            </div>
            <span class="spacer"></span>
            <button type="button" class="btn btn-sm" @click="openGlobalPolicy">编辑默认策略</button>
            <button type="button" class="btn btn-sm btn-primary" @click="openCreatePolicy">
              <svg class="i"><use href="#i-plus" /></svg>
              新增部门策略
            </button>
          </div>

          <div class="table-wrap">
            <table v-table-labels class="dept-table">
              <thead>
                <tr>
                  <th>部门</th>
                  <th class="num">成员数</th>
                  <th class="num">默认额度</th>
                  <th class="num">超额 / 预警</th>
                  <th>超额策略</th>
                  <th style="width: 88px"></th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in departmentCards" :key="row.department">
                  <td class="cell-main">
                    <div class="cell-stack">
                      <span class="cell-title">{{ row.department }}</span>
                      <span class="cell-sub">
                        {{ row.configured ? '独立策略' : '继承全局默认' }} ·
                        本月 {{ cost(row.usedCost) }}
                      </span>
                    </div>
                  </td>
                  <td class="num">{{ row.members }}</td>
                  <td class="num">
                    <div class="cell-stack usage-figures">
                      <span class="cell-title num">
                        {{ row.monthlyCost > 0 ? cost(row.monthlyCost) : '不限' }}
                      </span>
                      <span class="cell-sub num">
                        {{ row.monthlyTokens > 0 ? `${tokens(row.monthlyTokens)} Token` : '不限 Token' }}
                      </span>
                    </div>
                  </td>
                  <td
                    class="num"
                    :title="`${row.overLimitMembers} 人超额 · ${row.nearLimitMembers} 人预警`"
                  >
                    <span class="num" :class="{ 'bad-text': row.overLimitMembers > 0 }">
                      {{ row.overLimitMembers }}
                    </span>
                    <span class="muted"> / </span>
                    <span class="num" :class="{ 'warn-text': row.nearLimitMembers > 0 }">
                      {{ row.nearLimitMembers }}
                    </span>
                  </td>
                  <td>
                    <span class="badge badge-outline">{{ actionLabel(row.overLimitAction) }}</span>
                  </td>
                  <td>
                    <button
                      v-if="row.department !== UNASSIGNED"
                      type="button"
                      class="btn-link"
                      @click="openOrgPolicy(row)"
                    >
                      {{ row.configured ? '编辑' : '配置' }}
                    </button>
                    <RouterLink v-else to="/org" class="btn-link">分配部门</RouterLink>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="table-foot">
            <span>部门用量为全部成员的本月合计，不与个人月度限额直接相除</span>
            <span>个人额度优先于部门策略</span>
          </div>
        </template>
      </article>
    </template>

    <template v-if="pickerOpen">
      <div class="drawer-backdrop" @click="closePicker"></div>
      <aside class="drawer drawer-form" role="dialog" aria-modal="true" aria-label="调整额度">
        <header class="drawer-head">
          <div>
            <div class="drawer-title">调整额度</div>
            <div class="drawer-sub">选择成员后设置本月个人额度</div>
          </div>
          <button type="button" class="modal-close" aria-label="关闭" @click="closePicker">×</button>
        </header>
        <div class="drawer-body">
          <div class="field-search">
            <svg class="i"><use href="#i-search" /></svg>
            <input
              v-model="pickerQuery"
              class="input"
              placeholder="搜索成员或部门"
              aria-label="搜索成员"
            />
          </div>
          <div v-if="pickerRows.length === 0" class="empty">
            <span class="empty-title">没有匹配的成员</span>
            <span class="empty-sub">调整搜索关键字后重试。</span>
          </div>
          <div v-else class="picker-list">
            <button
              v-for="row in pickerRows"
              :key="row.userId"
              type="button"
              class="picker-row"
              @click="pickMember(row)"
            >
              <span class="member-avatar" aria-hidden="true">
                {{ (row.displayName || row.username).slice(0, 1).toUpperCase() }}
              </span>
              <span class="cell-stack grow">
                <span class="cell-title">{{ row.displayName }}</span>
                <span class="cell-sub">{{ row.department ?? UNASSIGNED }} · @{{ row.username }}</span>
              </span>
              <span class="badge" :class="STATUS_META[statusOf(row)].tag">
                {{ STATUS_META[statusOf(row)].label }}
              </span>
            </button>
          </div>
        </div>
        <footer class="drawer-foot">
          <button type="button" class="btn" @click="closePicker">关闭</button>
        </footer>
      </aside>
    </template>

    <template v-if="editingMember">
      <div class="drawer-backdrop" @click="closeMemberEditor"></div>
      <form
        class="drawer drawer-form"
        role="dialog"
        aria-modal="true"
        aria-label="调整成员额度"
        @submit.prevent="saveMember"
      >
        <header class="drawer-head">
          <div>
            <div class="drawer-title">调整额度 · {{ editingMember.displayName }}</div>
            <div class="drawer-sub">
              {{ editingMember.department ?? UNASSIGNED }} · {{ sourceLabel(editingMember) }}
            </div>
          </div>
          <button
            type="button"
            class="modal-close"
            aria-label="关闭"
            :disabled="savingMember"
            @click="closeMemberEditor"
          >×</button>
        </header>
        <div class="drawer-body">
          <div v-if="memberError" class="alert alert-error" role="alert">{{ memberError }}</div>
          <div class="profile">
            <span class="avatar lg" aria-hidden="true">
              {{ (editingMember.displayName || editingMember.username).slice(0, 1).toUpperCase() }}
            </span>
            <div class="grow" style="min-width: 0">
              <div class="profile-name">
                <span class="truncate">{{ editingMember.displayName }}</span>
                <span class="badge" :class="STATUS_META[statusOf(editingMember)].tag">
                  {{ STATUS_META[statusOf(editingMember)].label }}
                </span>
              </div>
              <div class="profile-sub truncate">
                @{{ editingMember.username }} · {{ editingMember.department ?? UNASSIGNED }}
              </div>
            </div>
          </div>
          <section class="drawer-section">
            <div class="sec-title">当前用量</div>
            <div class="row-between" style="margin-bottom: 6px">
              <span class="small muted">
                已用 {{ cost(editingMember.usedCost) }} /
                {{ editingMember.monthlyCost > 0 ? cost(editingMember.monthlyCost) : '不限' }}
              </span>
              <span
                class="small num"
                :class="
                  statusOf(editingMember) === 'over'
                    ? 'bad-text'
                    : statusOf(editingMember) === 'near'
                      ? 'warn-text'
                      : ''
                "
              >
                {{ statusOf(editingMember) === 'unlimited' ? '不限' : `${maxPercent(editingMember)}%` }}
              </span>
            </div>
            <div :class="progressClass(editingMember, 'cost')">
              <span :style="{ width: progressWidth(editingMember, 'cost') }" />
            </div>
            <div class="row-wrap" style="margin-top: 10px">
              <span class="tag" :title="exactTokens(editingMember.usedTokens)">
                {{ tokens(editingMember.usedTokens) }} Token
              </span>
              <span class="tag">本月 {{ monthLabel }} 起</span>
            </div>
          </section>
          <section class="drawer-section">
            <div class="sec-title">额度设置</div>
            <div class="form-grid">
              <div class="field">
                <label class="field-label" for="member-cost-limit">月度成本额度（元）</label>
                <input
                  id="member-cost-limit"
                  v-model.number="memberForm.cost"
                  class="input"
                  type="number"
                  min="0"
                  step="0.01"
                />
                <span class="field-hint">0 表示不限制成本；达到上限会触发超额策略。</span>
              </div>
              <div class="field">
                <label class="field-label" for="member-token-limit">月度 Token 额度</label>
                <input
                  id="member-token-limit"
                  v-model.number="memberForm.tokens"
                  class="input"
                  type="number"
                  min="0"
                  step="1"
                />
                <span class="field-hint">0 表示不限制 Token 使用量。</span>
              </div>
            </div>
            <button
              type="button"
              class="btn-link"
              style="margin-top: 10px"
              @click="memberForm.tokens = 0; memberForm.cost = 0"
            >
              将两个维度都设为不限
            </button>
          </section>
          <div class="callout neutral">
            <svg><use href="#i-info" /></svg>
            <span>调整后立即生效；已产生的用量不会清零，超额成员恢复请求前请确认新额度足够。</span>
          </div>
        </div>
        <footer class="drawer-foot">
          <button type="button" class="btn" :disabled="savingMember" @click="closeMemberEditor">取消</button>
          <button type="submit" class="btn btn-primary" :disabled="savingMember">
            {{ savingMember ? '保存中…' : '保存额度' }}
          </button>
        </footer>
      </form>
    </template>

    <template v-if="policyEditor">
      <div class="drawer-backdrop" @click="closePolicyEditor"></div>
      <form
        class="drawer drawer-form"
        role="dialog"
        aria-modal="true"
        aria-labelledby="policy-dialog-title"
        @submit.prevent="savePolicy"
      >
        <header class="drawer-head">
          <div>
            <div id="policy-dialog-title" class="drawer-title">{{ policyTitle }}</div>
            <div class="drawer-sub">
              {{ policyEditor.mode === 'global' ? '作为未配置部门或个人额度时的默认值' : '应用于部门内未设置个人额度的成员' }}
            </div>
          </div>
          <button
            type="button"
            class="modal-close"
            aria-label="关闭"
            :disabled="savingPolicy"
            @click="closePolicyEditor"
          >×</button>
        </header>
        <div class="drawer-body">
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
        <footer class="drawer-foot">
          <button type="button" class="btn" :disabled="savingPolicy" @click="closePolicyEditor">取消</button>
          <button type="submit" class="btn btn-primary" :disabled="savingPolicy">
            {{ savingPolicy ? '保存中…' : '保存策略' }}
          </button>
        </footer>
      </form>
    </template>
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
  min-width: 960px;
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

@media (max-width: 1280px) {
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

.budget-body {
  padding: 16px 18px;
}

.budget-body .policy-value {
  font-size: 16px;
}

.budget-progress {
  margin-top: 13px;
}

.usage-figures {
  align-items: flex-end;
  gap: 2px;
}

.usage-rate {
  display: flex;
  align-items: center;
  gap: 8px;
}

.usage-rate .progress {
  flex: 1 1 auto;
}

.usage-rate-value {
  width: 34px;
  flex: 0 0 auto;
  text-align: right;
}

.profile {
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
}

.profile-name {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font-size: 14px;
  font-weight: 650;
}

.profile-sub {
  margin-top: 2px;
  color: var(--ink-3);
  font-size: 11.5px;
}

.subbar .select {
  width: auto;
  flex: 0 0 auto;
  min-width: 150px;
}

.drawer-body .field-search {
  flex: 0 0 auto;
}

.picker-list {
  display: flex;
  flex-direction: column;
  margin-top: 12px;
}

.picker-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 9px 4px;
  border: 0;
  border-top: 1px solid var(--line);
  background: none;
  text-align: left;
  cursor: pointer;
}

.picker-row:first-child {
  border-top: 0;
}

.picker-row:hover {
  background: var(--surface-hover);
}

.subbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 9px 16px;
  border-bottom: 1px solid var(--line);
  background: var(--surface-2);
}

.dept-table {
  min-width: 860px;
}
</style>
