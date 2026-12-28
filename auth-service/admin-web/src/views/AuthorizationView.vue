<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  bulkSetClientAuthorized,
  fetchLicenseStatus,
  fetchOrg,
  fetchOrgMembers,
  setClientAuthorizedScope,
  updateUser,
  type LicenseStatus,
  type OrgMember,
  type OrgMembersResponse,
  type OrgMembersSummary,
  type OrgResponse,
} from '../api'
import { confirmAction } from '../confirm'

type Filter = 'ALL' | 'AUTHORIZED' | 'UNAUTHORIZED'

const PAGE_SIZE = 20

const license = ref<LicenseStatus | null>(null)
const org = ref<OrgResponse | null>(null)
const members = ref<OrgMember[]>([])
const total = ref(0)
const page = ref(0)
const summary = ref<OrgMembersSummary>({
  total: 0,
  active: 0,
  disabled: 0,
  authorized: 0,
  unauthorized: 0,
})
const query = ref('')
const filter = ref<Filter>('ALL')
const selectedDepartment = ref('')
const selectedTeam = ref('')
const collapsed = ref<Record<string, boolean>>({})
const selectedIds = ref<string[]>([])
const loading = ref(false)
const toggling = ref<string | null>(null)
const bulkBusy = ref(false)
const error = ref('')
const notice = ref('')
let noticeTimer: number | undefined
let filterTimer: ReturnType<typeof setTimeout> | undefined
let loadSeq = 0

const authorizedCount = computed(() => summary.value.authorized)
const unauthorizedCount = computed(() => summary.value.unauthorized)
const memberTotal = computed(() => summary.value.total)
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)))

const scopeLabel = computed(() => {
  if (selectedDepartment.value === '') return '全部成员'
  return selectedTeam.value === ''
    ? selectedDepartment.value
    : `${selectedDepartment.value} / ${selectedTeam.value}`
})

function memberDepartment(member: OrgMember): string {
  return member.department ?? '未分组'
}

function memberTeam(member: OrgMember): string {
  return member.team ?? '未分组'
}

function countTone(authorized: number, totalCount: number): string {
  if (totalCount === 0 || authorized === 0) return 'none'
  return authorized === totalCount ? 'full' : 'partial'
}

const visibleIds = computed(() => members.value.map((member) => member.userId))
const selectedVisibleCount = computed(
  () => visibleIds.value.filter((id) => selectedIds.value.includes(id)).length,
)
const allVisibleSelected = computed(
  () => visibleIds.value.length > 0 && selectedVisibleCount.value === visibleIds.value.length,
)
const someVisibleSelected = computed(
  () => selectedVisibleCount.value > 0 && !allVisibleSelected.value,
)

function isSelected(member: OrgMember): boolean {
  return selectedIds.value.includes(member.userId)
}

function toggleMember(member: OrgMember, checked: boolean): void {
  if (checked) {
    if (!selectedIds.value.includes(member.userId)) selectedIds.value = [...selectedIds.value, member.userId]
  } else {
    selectedIds.value = selectedIds.value.filter((id) => id !== member.userId)
  }
}

function toggleAllVisible(checked: boolean): void {
  if (checked) {
    selectedIds.value = [...new Set([...selectedIds.value, ...visibleIds.value])]
  } else {
    selectedIds.value = selectedIds.value.filter((id) => !visibleIds.value.includes(id))
  }
}

function clearSelection(): void {
  selectedIds.value = []
}

const selectedMembers = computed(
  () => members.value.filter((member) => selectedIds.value.includes(member.userId)),
)
const selectedUnauthorized = computed(
  () => selectedMembers.value.filter((member) => !member.clientAuthorized),
)
const selectedAuthorized = computed(
  () => selectedMembers.value.filter((member) => member.clientAuthorized),
)

const scopeStats = computed(() => {
  const unit = org.value?.units.find((item) => item.department === selectedDepartment.value)
  if (selectedDepartment.value === '' || !unit) {
    return { members: 0, authorized: 0, unauthorized: 0 }
  }
  if (selectedTeam.value === '') {
    return {
      members: unit.members,
      authorized: unit.authorizedMembers,
      unauthorized: unit.members - unit.authorizedMembers,
    }
  }
  const team = unit.teams.find((item) => item.team === selectedTeam.value)
  if (!team) return { members: 0, authorized: 0, unauthorized: 0 }
  return {
    members: team.members,
    authorized: team.authorizedMembers,
    unauthorized: team.members - team.authorizedMembers,
  }
})

function toggleUnit(department: string): void {
  collapsed.value = { ...collapsed.value, [department]: !collapsed.value[department] }
}

function selectUnit(department: string, team = ''): void {
  if (selectedDepartment.value === department && selectedTeam.value === team) {
    clearScope()
    return
  }
  selectedDepartment.value = department
  selectedTeam.value = team
  clearSelection()
}

function clearScope(): void {
  selectedDepartment.value = ''
  selectedTeam.value = ''
  clearSelection()
}

function clearSearch(): void {
  query.value = ''
}

const status = computed(() => license.value?.status ?? 'UNLICENSED')
const statusLabel = computed(() => {
  switch (status.value) {
    case 'VALID': return '许可证有效'
    case 'WARNING': return '需要关注'
    case 'EXPIRED': return '已过期'
    case 'OVER_SEATS': return '席位超限'
    case 'INVALID': return '签名无效'
    default: return '未配置'
  }
})
const statusTone = computed(() => {
  if (status.value === 'VALID') return 'ok'
  if (status.value === 'WARNING') return 'warn'
  if (status.value === 'UNLICENSED') return 'outline'
  return 'bad'
})
const statusDescription = computed(() => {
  switch (status.value) {
    case 'VALID': return '当前许可证有效，部署内的已授权成员可正常使用客户端与模型网关。'
    case 'WARNING': return '许可证临近到期或席位接近上限，请尽快续期或扩容。'
    case 'EXPIRED': return '许可证已过期，启用强制校验后客户端与模型调用会被拒绝。'
    case 'OVER_SEATS': return '已用席位超过许可证上限，请调整授权成员或更新许可证。'
    case 'INVALID': return '签名许可证文件校验失败，请核对公钥与 license.json。'
    default: return '当前仅使用控制台配置展示许可证信息，尚未启用强制校验。'
  }
})
const unlimitedSeats = computed(() => !license.value || license.value.seats <= 0)
const seatPercent = computed(() => {
  if (!license.value || license.value.seats <= 0) return 0
  return Math.min(100, Math.round((license.value.usedSeats / license.value.seats) * 100))
})
const seatTone = computed(() => {
  if (status.value === 'EXPIRED' || status.value === 'OVER_SEATS' || status.value === 'INVALID') return 'bad'
  if (seatPercent.value >= 90) return 'warn'
  return 'brand'
})
const daysLabel = computed(() => {
  const days = license.value?.daysRemaining
  if (days === undefined || days === null) return ''
  if (days < 0) return `已过期 ${Math.abs(days)} 天`
  if (days === 0) return '今天到期'
  return `剩余 ${days} 天`
})

function roleTagClass(role: string): string {
  if (role.includes('ADMIN')) return 'blue'
  if (role.includes('MANAGER')) return 'amber'
  return ''
}

function messageOf(failure: unknown): string {
  return failure instanceof Error ? failure.message : String(failure)
}

function showNotice(message: string): void {
  notice.value = message
  if (noticeTimer !== undefined) window.clearTimeout(noticeTimer)
  noticeTimer = window.setTimeout(() => { notice.value = '' }, 3500)
}

function memberParams(pageIndex = page.value) {
  return {
    query: query.value.trim(),
    authorization: filter.value === 'ALL' ? '' : filter.value,
    department: selectedDepartment.value,
    team: selectedTeam.value,
    page: pageIndex,
    size: PAGE_SIZE,
  }
}

function applyMembers(response: OrgMembersResponse): void {
  members.value = response.items
  total.value = response.total
  page.value = response.page
  summary.value = response.summary
  const pageIds = new Set(response.items.map((member) => member.userId))
  selectedIds.value = selectedIds.value.filter((id) => pageIds.has(id))
}

async function loadMembers(): Promise<void> {
  const seq = ++loadSeq
  loading.value = true
  error.value = ''
  try {
    const response = await fetchOrgMembers(memberParams())
    if (seq !== loadSeq) return
    applyMembers(response)
    if (response.items.length === 0 && response.page > 0 && response.total > 0) {
      page.value = Math.max(0, Math.ceil(response.total / PAGE_SIZE) - 1)
      await loadMembers()
    }
  } catch (failure) {
    if (seq === loadSeq) error.value = messageOf(failure)
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

async function loadOrg(): Promise<void> {
  try {
    org.value = await fetchOrg()
  } catch (failure) {
    error.value = messageOf(failure)
  }
}

async function reloadData(): Promise<void> {
  await Promise.all([loadOrg(), loadMembers()])
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [licenseStatus, organization, response] = await Promise.all([
      fetchLicenseStatus(),
      fetchOrg(),
      fetchOrgMembers(memberParams()),
    ])
    license.value = licenseStatus
    org.value = organization
    applyMembers(response)
  } catch (failure) {
    error.value = messageOf(failure)
  } finally {
    loading.value = false
  }
}

function changePage(delta: number): void {
  const next = page.value + delta
  if (next < 0 || next >= pageCount.value) return
  page.value = next
  clearSelection()
  void loadMembers()
}

async function toggleMemberAuth(member: OrgMember): Promise<void> {
  if (bulkBusy.value || toggling.value !== null) return
  toggling.value = member.userId
  error.value = ''
  try {
    const updated = await updateUser(member.userId, { clientAuthorized: !member.clientAuthorized })
    showNotice(updated.clientAuthorized
      ? `已授予 ${updated.username} 客户端使用授权`
      : `已收回 ${updated.username} 客户端使用授权`)
    await reloadData()
  } catch (failure) {
    error.value = messageOf(failure)
  } finally {
    toggling.value = null
  }
}

async function applyAuthorization(targets: OrgMember[], clientAuthorized: boolean): Promise<void> {
  if (bulkBusy.value || targets.length === 0) return
  if (!clientAuthorized && targets.length > 1) {
    const confirmed = await confirmAction({
      title: '批量收回客户端授权',
      message: `确定收回 ${targets.length} 名成员的客户端使用授权？收回后其客户端会在下次读取策略时被拦截。`,
      confirmText: '收回授权',
      danger: true,
    })
    if (!confirmed) return
  }
  bulkBusy.value = true
  error.value = ''
  try {
    await bulkSetClientAuthorized(
      targets.map((target) => target.userId),
      clientAuthorized,
    )
    showNotice(
      clientAuthorized
        ? `已授予 ${targets.length} 名成员客户端使用授权`
        : `已收回 ${targets.length} 名成员客户端使用授权`,
    )
    clearSelection()
    await reloadData()
  } catch (failure) {
    error.value = messageOf(failure)
    await reloadData()
  } finally {
    bulkBusy.value = false
  }
}

async function applyScopeAuthorization(clientAuthorized: boolean): Promise<void> {
  if (bulkBusy.value || selectedDepartment.value === '') return
  const targets = clientAuthorized
    ? scopeStats.value.unauthorized
    : scopeStats.value.authorized
  if (targets === 0) return
  if (!clientAuthorized && targets > 1) {
    const confirmed = await confirmAction({
      title: '批量收回客户端授权',
      message: `确定收回 ${scopeLabel.value} ${targets} 名成员的客户端使用授权？收回后其客户端会在下次读取策略时被拦截。`,
      confirmText: '收回授权',
      danger: true,
    })
    if (!confirmed) return
  }
  bulkBusy.value = true
  error.value = ''
  try {
    const result = await setClientAuthorizedScope({
      department: selectedDepartment.value,
      team: selectedTeam.value,
      clientAuthorized,
    })
    showNotice(
      clientAuthorized
        ? `已授予 ${result.updated} 名成员客户端使用授权`
        : `已收回 ${result.updated} 名成员客户端使用授权`,
    )
    clearSelection()
    await reloadData()
  } catch (failure) {
    error.value = messageOf(failure)
    await reloadData()
  } finally {
    bulkBusy.value = false
  }
}

function bulkBusyLabel(): string {
  return '处理中…'
}

watch([query, filter, selectedDepartment, selectedTeam], () => {
  page.value = 0
  clearSelection()
  if (filterTimer !== undefined) clearTimeout(filterTimer)
  filterTimer = setTimeout(() => {
    filterTimer = undefined
    void loadMembers()
  }, 250)
})

onMounted(load)
onBeforeUnmount(() => {
  if (noticeTimer !== undefined) window.clearTimeout(noticeTimer)
  if (filterTimer !== undefined) clearTimeout(filterTimer)
})
</script>

<template>
  <section class="page authz-page">
    <div class="page-head">
      <div>
        <h1 class="page-title">授权管理</h1>
        <p class="page-sub">管理部署许可证与成员授权；可按组织范围或勾选多人批量授予、收回客户端使用权限。</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn" :disabled="loading" @click="load">
          <svg class="i" :class="{ spin: loading }"><use href="#i-refresh" /></svg>
          刷新
        </button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="notice" class="alert alert-success" role="status">{{ notice }}</div>

    <section class="license-card" aria-label="许可证概览">
      <div class="license-main">
        <div class="license-top">
          <span class="license-mark"><svg class="i"><use href="#i-award" /></svg></span>
          <div class="license-heading">
            <span class="license-eyebrow">部署许可证</span>
            <h2 class="license-subject">{{ license?.subject || '未设置授权主体' }}</h2>
          </div>
          <span class="badge license-badge" :class="`badge-${statusTone}`">
            <span class="dot" />{{ statusLabel }}
          </span>
        </div>

        <p class="license-desc">{{ statusDescription }}</p>

        <div class="license-meta">
          <div class="meta-item">
            <span class="meta-label"><svg class="i"><use href="#i-clock" /></svg>到期日期</span>
            <span class="meta-value">{{ license?.expiresAt || '未设置' }}</span>
            <span v-if="daysLabel" class="meta-note" :class="{ warn: (license?.daysRemaining ?? 1) <= 30 }">{{ daysLabel }}</span>
          </div>
          <div class="meta-item">
            <span class="meta-label"><svg class="i"><use href="#i-file" /></svg>许可来源</span>
            <span class="meta-value">{{ license?.source === 'signed-file' ? '签名许可证文件' : '控制台配置' }}</span>
            <span class="meta-note">{{ license?.source === 'signed-file' ? '挂载 license.json' : '仅用于展示' }}</span>
          </div>
          <div class="meta-item">
            <span class="meta-label"><svg class="i"><use href="#i-shield" /></svg>强制校验</span>
            <span class="meta-value">
              <span class="state-dot" :class="license?.enforced ? 'on' : 'off'" />
              {{ license?.enforced ? '已启用' : '未启用' }}
            </span>
            <span class="meta-note">{{ license?.enforced ? '未授权/过期即阻断' : '仅提示，不阻断使用' }}</span>
          </div>
        </div>
      </div>

      <aside class="license-side">
        <div class="seat-head">
          <span class="seat-title">席位使用</span>
          <span class="seat-count">
            <b>{{ license?.usedSeats ?? 0 }}</b>
            <span>/ {{ unlimitedSeats ? '不限' : license?.seats }}</span>
          </span>
        </div>

        <div v-if="unlimitedSeats" class="seat-bar unlimited">
          <span class="seat-unlimited">不限制席位数量</span>
        </div>
        <div v-else class="seat-bar" role="progressbar" :aria-valuenow="seatPercent" aria-valuemin="0" aria-valuemax="100">
          <span :class="seatTone" :style="{ width: `${seatPercent}%` }" />
        </div>

        <div class="seat-stats">
          <div class="seat-stat">
            <span class="seat-stat-label">已用席位</span>
            <b class="seat-stat-value">{{ license?.usedSeats ?? 0 }}</b>
          </div>
          <div class="seat-stat">
            <span class="seat-stat-label">成员总数</span>
            <b class="seat-stat-value">{{ memberTotal }}</b>
          </div>
          <div class="seat-stat">
            <span class="seat-stat-label">客户端已授权</span>
            <b class="seat-stat-value accent">{{ authorizedCount }}</b>
          </div>
        </div>

        <p class="seat-hint">已用席位按启用成员计算；客户端授权单独控制该成员能否使用客户端与模型。</p>
      </aside>
    </section>

    <div class="split authz-split">
      <aside class="card org-panel" aria-label="组织范围">
        <header class="card-head">
          <div>
            <div class="card-title">组织范围</div>
            <div class="card-sub">选择部门或团队筛选成员并批量授权</div>
          </div>
        </header>

        <div class="tree org-tree">
          <div
            class="tree-row"
            :class="{ active: selectedDepartment === '' }"
            role="button"
            tabindex="0"
            @click="clearScope"
            @keydown.enter="clearScope"
            @keydown.space.prevent="clearScope"
          >
            <svg class="i"><use href="#i-users" /></svg>
            <span>全部成员</span>
            <span
              class="tree-count tree-auth-count"
              :class="countTone(authorizedCount, memberTotal)"
              title="已授权 / 成员总数"
            >{{ authorizedCount }}/{{ memberTotal }}</span>
          </div>

          <div class="tree-label">部门与团队</div>
          <div v-for="unit in org?.units ?? []" :key="unit.department" class="tree-branch">
            <div
              class="tree-row"
              :class="{ active: selectedDepartment === unit.department && selectedTeam === '' }"
              role="button"
              tabindex="0"
              @click="selectUnit(unit.department)"
              @keydown.enter="selectUnit(unit.department)"
              @keydown.space.prevent="selectUnit(unit.department)"
            >
              <button
                v-if="unit.department !== '未分组' && unit.teams.length > 0"
                type="button"
                class="tree-chev"
                :class="{ collapsed: collapsed[unit.department] }"
                :aria-label="collapsed[unit.department] ? '展开团队' : '收起团队'"
                @click.stop="toggleUnit(unit.department)"
              >
                <svg class="i"><use href="#i-chevron-d" /></svg>
              </button>
              <span v-else class="tree-chev is-hidden" aria-hidden="true">
                <svg class="i"><use href="#i-chevron-d" /></svg>
              </span>
              <svg class="i"><use href="#i-folder" /></svg>
              <span class="truncate" :title="unit.department">{{ unit.department }}</span>
              <span
                class="tree-count tree-auth-count"
                :class="countTone(unit.authorizedMembers, unit.members)"
                title="已授权 / 成员总数"
              >{{ unit.authorizedMembers }}/{{ unit.members }}</span>
            </div>
            <div
              v-if="unit.department !== '未分组'"
              class="tree-teams"
              :class="{ collapsed: collapsed[unit.department] }"
            >
              <div
                v-for="team in unit.teams"
                :key="team.team"
                class="tree-row team"
                :class="{
                  active: selectedDepartment === unit.department && selectedTeam === team.team,
                }"
                role="button"
                tabindex="0"
                @click="selectUnit(unit.department, team.team)"
                @keydown.enter="selectUnit(unit.department, team.team)"
                @keydown.space.prevent="selectUnit(unit.department, team.team)"
              >
                <span class="truncate" :title="team.team">{{ team.team }}</span>
                <span
                  class="tree-count tree-auth-count"
                  :class="countTone(team.authorizedMembers, team.members)"
                  title="已授权 / 成员总数"
                >{{ team.authorizedMembers }}/{{ team.members }}</span>
              </div>
            </div>
          </div>
        </div>

        <div class="card-foot org-foot">
          <span>绿色为全部已授权，蓝色为部分已授权</span>
        </div>
      </aside>

      <article class="card members-card">
        <header class="members-head">
          <div class="members-heading">
            <div class="card-title">成员客户端授权</div>
            <div class="card-sub">
              {{ scopeLabel }} · 显示 {{ total }} 人 · 未授权成员仍可登录，但客户端会被拦截
            </div>
          </div>
          <div class="members-summary">
            <span class="summary-num">{{ authorizedCount }}</span>
            <span class="summary-text">/ {{ memberTotal }} 人已授权</span>
          </div>
        </header>

        <div v-if="selectedDepartment !== ''" class="scope-bar">
          <span class="scope-icon"><svg class="i"><use href="#i-folder" /></svg></span>
          <div class="scope-text">
            <span class="scope-title">{{ scopeLabel }}</span>
            <span class="scope-sub">{{ scopeStats.members }} 人 · 已授权 {{ scopeStats.authorized }} 人</span>
          </div>
          <div class="scope-actions">
            <button
              type="button"
              class="btn btn-sm btn-primary"
              :disabled="bulkBusy || scopeStats.unauthorized === 0"
              @click="applyScopeAuthorization(true)"
            >
              {{ bulkBusy ? bulkBusyLabel() : `授权本组织全部${scopeStats.unauthorized > 0 ? ` (${scopeStats.unauthorized})` : ''}` }}
            </button>
            <button
              type="button"
              class="btn btn-sm"
              :disabled="bulkBusy || scopeStats.authorized === 0"
              @click="applyScopeAuthorization(false)"
            >
              {{ bulkBusy ? bulkBusyLabel() : `收回本组织授权${scopeStats.authorized > 0 ? ` (${scopeStats.authorized})` : ''}` }}
            </button>
          </div>
        </div>

        <div class="toolbar members-toolbar">
          <div class="field-search">
            <svg><use href="#i-search" /></svg>
            <input
              v-model="query"
              class="input"
              placeholder="搜索姓名、用户名、实例或组织"
              aria-label="搜索成员"
            />
          </div>
          <button v-if="query !== ''" type="button" class="btn btn-sm btn-ghost" @click="clearSearch">清空</button>

          <div class="auth-tabs" role="tablist" aria-label="授权状态筛选">
            <button
              type="button"
              role="tab"
              class="auth-tab"
              :class="{ active: filter === 'ALL' }"
              :aria-selected="filter === 'ALL'"
              @click="filter = 'ALL'"
            >
              全部<span class="tab-count">{{ memberTotal }}</span>
            </button>
            <button
              type="button"
              role="tab"
              class="auth-tab"
              :class="{ active: filter === 'AUTHORIZED' }"
              :aria-selected="filter === 'AUTHORIZED'"
              @click="filter = 'AUTHORIZED'"
            >
              已授权<span class="tab-count">{{ authorizedCount }}</span>
            </button>
            <button
              type="button"
              role="tab"
              class="auth-tab"
              :class="{ active: filter === 'UNAUTHORIZED' }"
              :aria-selected="filter === 'UNAUTHORIZED'"
              @click="filter = 'UNAUTHORIZED'"
            >
              未授权<span class="tab-count">{{ unauthorizedCount }}</span>
            </button>
          </div>
        </div>

        <div class="table-wrap">
          <table class="data-table authz-table">
            <thead>
              <tr>
                <th class="check-cell">
                  <input
                    type="checkbox"
                    class="row-check"
                    :checked="allVisibleSelected"
                    :indeterminate.prop="someVisibleSelected"
                    :disabled="bulkBusy || members.length === 0"
                    aria-label="选择当前列表全部成员"
                    @change="toggleAllVisible(($event.target as HTMLInputElement).checked)"
                  >
                </th>
                <th>成员</th>
                <th>角色</th>
                <th>组织</th>
                <th>实例绑定</th>
                <th>账号状态</th>
                <th>客户端使用授权</th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="loading && members.length === 0">
                <td colspan="7">
                  <div class="loading-row"><span class="spinner" aria-hidden="true"></span>加载中…</div>
                </td>
              </tr>
              <tr v-else-if="members.length === 0">
                <td colspan="7">
                  <div class="empty">
                    <span class="empty-icon"><svg class="i"><use href="#i-award" /></svg></span>
                    <span class="empty-title">当前范围下没有成员</span>
                    <span class="empty-sub">切换组织范围或调整搜索与筛选条件。</span>
                  </div>
                </td>
              </tr>
              <tr
                v-for="member in members"
                :key="member.userId"
                class="authz-row"
                :class="{ denied: !member.clientAuthorized, selected: isSelected(member) }"
              >
                <td class="check-cell">
                  <input
                    type="checkbox"
                    class="row-check"
                    :checked="isSelected(member)"
                    :disabled="bulkBusy"
                    :aria-label="`选择 ${member.displayName}`"
                    @change="toggleMember(member, ($event.target as HTMLInputElement).checked)"
                  >
                </td>
                <td class="cell-main">
                  <div class="user-cell">
                    <span class="avatar" :class="{ inactive: member.status !== 'ACTIVE' }" aria-hidden="true">
                      {{ (member.displayName || member.username).slice(0, 1).toUpperCase() }}
                    </span>
                    <span class="cell-stack">
                      <span class="cell-title">{{ member.displayName }}</span>
                      <span class="cell-sub">{{ member.username }}</span>
                    </span>
                  </div>
                </td>
                <td>
                  <div class="role-list">
                    <span
                      v-for="role in member.roles"
                      :key="role"
                      class="tag"
                      :class="roleTagClass(role)"
                    >{{ role }}</span>
                  </div>
                </td>
                <td>
                  <div class="org-cell">
                    <span class="org-dept">{{ memberDepartment(member) }}</span>
                    <span v-if="memberDepartment(member) !== '未分组' && memberTeam(member) !== '未分组'" class="org-team">
                      {{ memberTeam(member) }}
                    </span>
                  </div>
                </td>
                <td>
                  <div class="cell-stack">
                    <span v-if="member.dshInstance" class="instance-id">{{ member.dshInstance }}</span>
                    <span v-else class="cell-sub">未绑定实例</span>
                    <span v-if="member.hostUrl" class="cell-sub truncate host" :title="member.hostUrl">{{ member.hostUrl }}</span>
                  </div>
                </td>
                <td>
                  <span class="badge" :class="member.status === 'ACTIVE' ? 'badge-ok' : 'badge-bad'">
                    <span class="dot" />{{ member.status === 'ACTIVE' ? '已启用' : '已禁用' }}
                  </span>
                </td>
                <td>
                  <div class="auth-control">
                    <label class="switch" :class="{ on: member.clientAuthorized, busy: toggling === member.userId || bulkBusy }">
                      <input
                        type="checkbox"
                        :checked="member.clientAuthorized"
                        :disabled="bulkBusy || toggling !== null"
                        :aria-label="`${member.clientAuthorized ? '收回' : '授予'} ${member.username} 客户端使用授权`"
                        @change="toggleMemberAuth(member)"
                      />
                      <span class="switch-track"><span class="switch-thumb" /></span>
                    </label>
                    <span class="auth-state" :class="{ on: member.clientAuthorized }">
                      <span class="state-dot" :class="member.clientAuthorized ? 'on' : 'off'" />
                      {{ member.clientAuthorized ? '已授权' : '未授权' }}
                    </span>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div v-if="total > 0" class="pagination">
          <span>第 {{ page + 1 }} / {{ pageCount }} 页 · 共 {{ total }} 人</span>
          <div class="pagination-actions">
            <button type="button" class="btn btn-sm" :disabled="page === 0 || loading" @click="changePage(-1)">
              上一页
            </button>
            <button type="button" class="btn btn-sm" :disabled="page + 1 >= pageCount || loading" @click="changePage(1)">
              下一页
            </button>
          </div>
        </div>

        <div class="table-foot authz-foot">
          <span>共 <b class="num">{{ memberTotal }}</b> 个成员 · <b class="num">{{ authorizedCount }}</b> 个已授权客户端使用</span>
          <span>变更在客户端下次读取策略时生效，模型网关立即生效。</span>
        </div>
      </article>
    </div>

    <div v-if="selectedIds.length > 0" class="bulk-bar" role="status">
      <span class="bulk-count">已选 {{ selectedIds.length }} 人</span>
      <button
        type="button"
        class="btn btn-sm btn-primary"
        :disabled="bulkBusy || selectedUnauthorized.length === 0"
        @click="applyAuthorization(selectedUnauthorized, true)"
      >
        {{ bulkBusy ? bulkBusyLabel() : `授予授权${selectedUnauthorized.length > 0 ? ` (${selectedUnauthorized.length})` : ''}` }}
      </button>
      <button
        type="button"
        class="btn btn-sm"
        :disabled="bulkBusy || selectedAuthorized.length === 0"
        @click="applyAuthorization(selectedAuthorized, false)"
      >
        {{ bulkBusy ? bulkBusyLabel() : `收回授权${selectedAuthorized.length > 0 ? ` (${selectedAuthorized.length})` : ''}` }}
      </button>
      <span class="bulk-sep" aria-hidden="true" />
      <button type="button" class="btn btn-sm btn-ghost" :disabled="bulkBusy" @click="clearSelection">取消选择</button>
    </div>
  </section>
</template>

<style scoped>
.authz-page {
  gap: 16px;
}

.spin {
  animation: authz-spin 0.9s linear infinite;
}

@keyframes authz-spin {
  to { transform: rotate(360deg); }
}

/* License overview */
.license-card {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(300px, 0.75fr);
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 14px;
  background:
    radial-gradient(120% 140% at 0% 0%, var(--brand-soft) 0%, transparent 46%),
    var(--surface);
  box-shadow: var(--shadow-sm);
}

.license-main {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
  padding: 22px 24px;
}

.license-top {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.license-mark {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: var(--surface);
  border: 1px solid var(--brand-line);
  color: var(--brand);
  box-shadow: var(--shadow-sm);
}

.license-mark .i {
  width: 20px;
  height: 20px;
}

.license-heading {
  min-width: 0;
}

.license-eyebrow {
  display: block;
  color: var(--ink-3);
  font-size: 11.5px;
  font-weight: 500;
  letter-spacing: 0.02em;
}

.license-subject {
  margin-top: 2px;
  color: var(--ink);
  font-size: 21px;
  font-weight: 650;
  letter-spacing: -0.02em;
  line-height: 1.25;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.license-badge {
  margin-left: auto;
  flex: 0 0 auto;
  height: 24px;
  padding: 0 10px;
  font-size: 12px;
}

.license-desc {
  margin: 0;
  max-width: 620px;
  color: var(--ink-2);
  font-size: 12.5px;
  line-height: 1.65;
}

.license-meta {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  padding-top: 14px;
  border-top: 1px solid var(--line);
}

.meta-item {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.meta-label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--ink-3);
  font-size: 11.5px;
  font-weight: 500;
}

.meta-label .i {
  width: 13px;
  height: 13px;
}

.meta-value {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--ink);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.meta-note {
  color: var(--ink-3);
  font-size: 11.5px;
  line-height: 1.45;
}

.meta-note.warn {
  color: var(--warn);
}

.state-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  flex: 0 0 auto;
  border-radius: 50%;
  background: var(--ink-4);
}

.state-dot.on {
  background: var(--ok);
}

.state-dot.off {
  background: var(--ink-4);
}

/* Seat panel */
.license-side {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  padding: 22px 24px;
  border-left: 1px solid var(--line);
  background: color-mix(in srgb, var(--surface-2) 78%, transparent);
}

.seat-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}

.seat-title {
  color: var(--ink-3);
  font-size: 11.5px;
  font-weight: 500;
}

.seat-count {
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  color: var(--ink-3);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.seat-count b {
  color: var(--ink);
  font-size: 22px;
  font-weight: 650;
  letter-spacing: -0.02em;
}

.seat-bar {
  height: 8px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--surface-3);
}

.seat-bar > span {
  display: block;
  height: 100%;
  border-radius: inherit;
  transition: width 0.25s ease;
}

.seat-bar > span.brand {
  background: linear-gradient(90deg, #6b84ff, var(--brand));
}

.seat-bar > span.warn {
  background: var(--warn);
}

.seat-bar > span.bad {
  background: var(--bad);
}

.seat-bar.unlimited {
  display: flex;
  align-items: center;
  height: 26px;
  padding: 0 10px;
  border: 1px dashed var(--brand-line);
  background: var(--brand-soft);
  border-radius: 8px;
}

.seat-unlimited {
  color: var(--brand-ink);
  font-size: 11.5px;
  font-weight: 500;
}

.seat-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.seat-stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: 9px;
  background: var(--surface);
}

.seat-stat-label {
  color: var(--ink-3);
  font-size: 10.5px;
  font-weight: 500;
  white-space: nowrap;
}

.seat-stat-value {
  color: var(--ink);
  font-size: 17px;
  font-weight: 650;
  line-height: 1.25;
  font-variant-numeric: tabular-nums;
}

.seat-stat-value.accent {
  color: var(--brand-ink);
}

.seat-hint {
  margin: 0;
  color: var(--ink-3);
  font-size: 11.5px;
  line-height: 1.55;
}

/* Org + members split */
.authz-split {
  align-items: start;
}

.org-panel {
  overflow: hidden;
  min-width: 0;
}

.org-tree {
  max-height: 520px;
  overflow-y: auto;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
}

.org-tree .tree-chev {
  display: grid;
  place-items: center;
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink-4);
  cursor: pointer;
  transition: transform 0.14s, color 0.12s;
}

.org-tree .tree-chev .i {
  width: 12px;
  height: 12px;
}

.org-tree .tree-chev.collapsed {
  transform: rotate(-90deg);
}

.org-tree .tree-chev.is-hidden {
  visibility: hidden;
}

.org-tree .tree-teams.collapsed {
  display: none;
}

.tree-auth-count {
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
}

.tree-auth-count.full {
  background: var(--ok-soft);
  color: var(--ok);
}

.tree-auth-count.partial {
  background: var(--brand-soft);
  color: var(--brand-ink);
}

.tree-auth-count.none {
  color: var(--ink-3);
}

.org-foot {
  border-top: 0;
  font-size: 11px;
}

.members-card {
  overflow: hidden;
  min-width: 0;
}

.members-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px 18px;
  padding: 16px 18px;
  border-bottom: 1px solid var(--line);
}

.members-heading {
  min-width: 0;
}

.members-summary {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  flex: 0 0 auto;
  padding: 6px 12px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--surface-2);
}

.summary-num {
  color: var(--ink);
  font-size: 16px;
  font-weight: 650;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}

.summary-text {
  color: var(--ink-3);
  font-size: 11.5px;
}

.scope-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px 12px;
  padding: 10px 18px;
  border-bottom: 1px solid var(--brand-line);
  background: color-mix(in srgb, var(--brand-soft) 55%, var(--surface));
}

.scope-icon {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: var(--surface);
  border: 1px solid var(--brand-line);
  color: var(--brand);
}

.scope-icon .i {
  width: 14px;
  height: 14px;
}

.scope-text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.scope-title {
  color: var(--ink);
  font-size: 12.5px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.scope-sub {
  color: var(--ink-3);
  font-size: 11.5px;
}

.scope-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-left: auto;
}

.members-toolbar {
  gap: 8px;
  padding: 11px 18px;
}

.members-toolbar .field-search {
  flex: 0 1 280px;
  max-width: 340px;
}

.auth-tabs {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-left: auto;
  padding: 3px;
  border-radius: 9px;
  background: var(--surface-3);
}

.auth-tab {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 10px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--ink-2);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.14s ease, color 0.14s ease, box-shadow 0.14s ease;
}

.auth-tab:hover {
  color: var(--ink);
}

.auth-tab.active {
  background: var(--surface);
  color: var(--ink);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(24, 24, 27, 0.1);
}

.auth-tab:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 1px;
}

.tab-count {
  color: var(--ink-3);
  font-size: 10.5px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}

.auth-tab.active .tab-count {
  color: var(--brand-ink);
}

.authz-table {
  min-width: 920px;
  font-size: 12.5px;
}

.authz-table thead th {
  padding: 9px 14px;
}

.authz-table thead th.check-cell {
  padding-left: 18px;
}

.authz-table tbody td {
  padding: 11px 14px;
}

.authz-table tbody td.check-cell {
  padding-left: 18px;
}

.authz-row.denied td:first-child {
  box-shadow: inset 2px 0 0 var(--line-2);
}

.authz-row.selected {
  background: color-mix(in srgb, var(--brand-soft) 55%, transparent);
}

.authz-row.selected:hover {
  background: color-mix(in srgb, var(--brand-soft) 75%, transparent);
}

.user-cell {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.user-cell .avatar {
  width: 30px;
  height: 30px;
  font-size: 12px;
}

.avatar.inactive {
  background: var(--surface-3);
  color: var(--ink-3);
}

.role-list {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.org-cell {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.org-dept {
  color: var(--ink);
  font-size: 12.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.org-team {
  color: var(--ink-3);
  font-size: 11.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.instance-id {
  display: inline-block;
  max-width: 190px;
  overflow: hidden;
  padding: 2px 6px;
  border-radius: 5px;
  background: var(--surface-3);
  color: var(--ink-2);
  font-family: var(--font-mono);
  font-size: 11px;
  line-height: 1.5;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.host {
  max-width: 190px;
}

.auth-control {
  display: inline-flex;
  align-items: center;
  gap: 9px;
}

.auth-state {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 46px;
  color: var(--ink-3);
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
}

.auth-state.on {
  color: var(--ok);
}

/* Switch */
.switch {
  position: relative;
  display: inline-flex;
  align-items: center;
  flex: 0 0 auto;
  cursor: pointer;
}

.switch.busy {
  cursor: wait;
  opacity: 0.65;
}

.switch input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  opacity: 0;
  cursor: inherit;
}

.switch-track {
  position: relative;
  display: block;
  width: 36px;
  height: 20px;
  border-radius: 999px;
  background: var(--line-3);
  transition: background 0.16s ease;
}

.switch-thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 2px rgba(24, 24, 27, 0.25);
  transition: transform 0.16s ease;
}

.switch.on .switch-track {
  background: var(--brand);
}

.switch.on .switch-thumb {
  transform: translateX(16px);
}

.switch input:focus-visible + .switch-track {
  box-shadow: var(--ring);
}

.switch input:disabled + .switch-track {
  cursor: wait;
}

.authz-foot {
  padding: 11px 18px;
}

@media (max-width: 1080px) {
  .license-card {
    grid-template-columns: minmax(0, 1fr);
  }

  .license-side {
    border-top: 1px solid var(--line);
    border-left: 0;
  }
}

@media (max-width: 720px) {
  .license-main,
  .license-side {
    padding: 18px;
  }

  .license-meta {
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
  }

  .license-top {
    flex-wrap: wrap;
  }

  .license-badge {
    margin-left: 0;
  }

  .members-head {
    align-items: flex-start;
  }

  .auth-tabs {
    width: 100%;
    margin-left: 0;
  }

  .auth-tab {
    flex: 1 1 0;
    justify-content: center;
  }

  .scope-actions {
    width: 100%;
    margin-left: 0;
  }

  .authz-table tbody td,
  .authz-table thead th {
    padding-right: 12px;
    padding-left: 12px;
  }
}
</style>
