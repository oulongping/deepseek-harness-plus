<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  bulkUpdateOrg,
  createOrgDepartment,
  createOrgTeam,
  deleteOrgDepartment,
  deleteOrgTeam,
  fetchOrg,
  fetchOrgMembers,
  fetchScimStatus,
  renameOrgDepartment,
  renameOrgTeam,
  rotateScimToken,
  updateOrg,
  type OrgMember,
  type OrgMembersResponse,
  type OrgResponse,
  type ScimStatus,
} from '../api'
import { confirmAction } from '../confirm'
import { formatDate, formatRelative } from '../format'

const UNASSIGNED_VALUE = '__unassigned__'
const PAGE_SIZE = 20

const org = ref<OrgResponse | null>(null)
const members = ref<OrgMember[]>([])
const total = ref(0)
const page = ref(0)
const scim = ref<ScimStatus | null>(null)
const statusFilter = ref<'ALL' | 'ACTIVE' | 'DISABLED'>('ALL')
const memberQuery = ref('')
const scimOpen = ref(false)
const scimToken = ref('')
const scimBusy = ref(false)
const loading = ref(false)
const savingId = ref('')
const collapsed = ref<Record<string, boolean>>({})
const selectedMember = ref<OrgMember | null>(null)
const memberDraft = ref<{ department: string; team: string } | null>(null)
const selectedIds = ref<string[]>([])
const bulkDepartment = ref('')
const bulkBusy = ref(false)
const savedOwnership = ref<Record<string, string>>({})
let filterTimer: ReturnType<typeof setTimeout> | undefined
let loadSeq = 0

function ownershipKey(member: OrgMember): string {
  return `${member.department ?? ''}|${member.team ?? ''}`
}

function isOwnershipDirty(member: OrgMember): boolean {
  return savedOwnership.value[member.userId] !== ownershipKey(member)
}
const error = ref('')
const notice = ref('')
const selectedDepartment = ref('')
const selectedTeam = ref('')
const orgDialog = ref<{
  kind: 'department' | 'team'
  mode: 'create' | 'rename'
  department: string
  team: string
  value: string
} | null>(null)
const orgBusy = ref(false)

const pageCount = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)))

function memberParams(pageIndex = page.value) {
  return {
    query: memberQuery.value.trim(),
    status: statusFilter.value === 'ALL' ? '' : statusFilter.value,
    department: selectedDepartment.value,
    team: selectedTeam.value,
    page: pageIndex,
    size: PAGE_SIZE,
  }
}

function mapMembers(rows: OrgMember[]): OrgMember[] {
  return rows.map((row) => ({
    ...row,
    department: row.department ?? '',
    team: row.team ?? '',
  }))
}

function applyMembers(response: OrgMembersResponse): void {
  members.value = mapMembers(response.items)
  total.value = response.total
  page.value = response.page
  const pageIds = new Set(members.value.map((member) => member.userId))
  selectedIds.value = selectedIds.value.filter((id) => pageIds.has(id))
  savedOwnership.value = {
    ...savedOwnership.value,
    ...Object.fromEntries(members.value.map((member) => [member.userId, ownershipKey(member)])),
  }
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
    if (seq === loadSeq) error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

function changePage(delta: number): void {
  const next = page.value + delta
  if (next < 0 || next >= pageCount.value) return
  page.value = next
  clearSelection()
  void loadMembers()
}

function initials(value: string): string {
  return value.trim().slice(0, 2).toUpperCase()
}

const visibleIds = computed(() => members.value.map((member) => member.userId))
const allVisibleSelected = computed(
  () => visibleIds.value.length > 0 && visibleIds.value.every((id) => selectedIds.value.includes(id)),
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
    const merged = new Set([...selectedIds.value, ...visibleIds.value])
    selectedIds.value = [...merged]
  } else {
    selectedIds.value = selectedIds.value.filter((id) => !visibleIds.value.includes(id))
  }
}

function clearSelection(): void {
  selectedIds.value = []
  bulkDepartment.value = ''
}

function toggleUnit(department: string): void {
  collapsed.value = { ...collapsed.value, [department]: !collapsed.value[department] }
}

function openMember(member: OrgMember): void {
  selectedMember.value = member
  memberDraft.value = { department: member.department ?? '', team: member.team ?? '' }
}

function closeMemberDrawer(): void {
  if (savingId.value !== '') return
  selectedMember.value = null
  memberDraft.value = null
}

function onDraftDepartmentChange(): void {
  if (memberDraft.value) memberDraft.value.team = ''
}

async function applyBulkDepartment(): Promise<void> {
  if (bulkDepartment.value === '') return
  const targets = [...selectedIds.value]
  if (targets.length === 0) return
  const department = bulkDepartment.value === UNASSIGNED_VALUE ? '' : bulkDepartment.value
  if (
    !(await confirmAction({
      title: '批量调整组织归属',
      message: `确定将 ${targets.length} 名成员调整至 ${department || '未分组'}？其团队归属将被清空。`,
      confirmText: '调整',
    }))
  ) {
    return
  }
  bulkBusy.value = true
  error.value = ''
  notice.value = ''
  try {
    await bulkUpdateOrg(targets, department, '')
    notice.value = `已将 ${targets.length} 名成员调整至 ${department || '未分组'}`
    clearSelection()
    await load()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    bulkBusy.value = false
  }
}

const filterLabel = computed(() => {
  if (selectedDepartment.value === '') return '全部成员'
  return selectedTeam.value === ''
    ? selectedDepartment.value
    : `${selectedDepartment.value} / ${selectedTeam.value}`
})

function selectUnit(department: string, team = ''): void {
  if (selectedDepartment.value === department && selectedTeam.value === team) {
    selectedDepartment.value = ''
    selectedTeam.value = ''
    return
  }
  selectedDepartment.value = department
  selectedTeam.value = team
}

function clearFilter(): void {
  selectedDepartment.value = ''
  selectedTeam.value = ''
}

const dialogTitle = computed(() => {
  const dialog = orgDialog.value
  if (!dialog) return ''
  if (dialog.kind === 'department') {
    return dialog.mode === 'create' ? '新建部门' : '重命名部门'
  }
  return dialog.mode === 'create'
    ? `在 ${dialog.department} 下新建团队`
    : `重命名 ${dialog.department} / ${dialog.team}`
})

function teamsFor(department: string): string[] {
  const unit = org.value?.units.find((item) => item.department === department)
  return (unit?.teams ?? [])
    .map((team) => team.team)
    .filter((team) => team !== '未分组')
}

function onDepartmentChange(member: OrgMember): void {
  if (!teamsFor(member.department ?? '').includes(member.team ?? '')) {
    member.team = ''
  }
}

function openCreateDepartment(): void {
  orgDialog.value = {
    kind: 'department',
    mode: 'create',
    department: '',
    team: '',
    value: '',
  }
}

function openRenameDepartment(department: string): void {
  orgDialog.value = {
    kind: 'department',
    mode: 'rename',
    department,
    team: '',
    value: department,
  }
}

function openCreateTeam(department: string): void {
  orgDialog.value = {
    kind: 'team',
    mode: 'create',
    department,
    team: '',
    value: '',
  }
}

function openRenameTeam(department: string, team: string): void {
  orgDialog.value = {
    kind: 'team',
    mode: 'rename',
    department,
    team,
    value: team,
  }
}

async function submitOrgDialog(): Promise<void> {
  const dialog = orgDialog.value
  if (!dialog) return
  const value = dialog.value.trim()
  if (value === '') {
    error.value = '名称不能为空'
    return
  }
  orgBusy.value = true
  error.value = ''
  notice.value = ''
  try {
    if (dialog.kind === 'department') {
      if (dialog.mode === 'create') {
        await createOrgDepartment(value)
        notice.value = `已创建部门 ${value}`
      } else {
        await renameOrgDepartment(dialog.department, value)
        if (selectedDepartment.value === dialog.department) {
          selectedDepartment.value = value
        }
        notice.value = `已将部门 ${dialog.department} 重命名为 ${value}`
      }
    } else if (dialog.mode === 'create') {
      await createOrgTeam(dialog.department, value)
      notice.value = `已创建团队 ${value}`
    } else {
      await renameOrgTeam(dialog.department, dialog.team, value)
      if (selectedDepartment.value === dialog.department && selectedTeam.value === dialog.team) {
        selectedTeam.value = value
      }
      notice.value = `已将团队 ${dialog.team} 重命名为 ${value}`
    }
    orgDialog.value = null
    await load()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    orgBusy.value = false
  }
}

async function removeDepartment(department: string): Promise<void> {
  if (
    !(await confirmAction({
      title: '删除部门',
      message: `删除部门「${department}」后，成员会移到未分组，部门额度与策略组引用也会移除，继续？`,
      confirmText: '删除',
      danger: true,
    }))
  ) {
    return
  }
  error.value = ''
  notice.value = ''
  try {
    await deleteOrgDepartment(department)
    if (selectedDepartment.value === department) {
      clearFilter()
    }
    notice.value = `已删除部门 ${department}`
    await load()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  }
}

async function removeTeam(department: string, team: string): Promise<void> {
  if (
    !(await confirmAction({
      title: '删除团队',
      message: `删除团队「${team}」后，成员会保留部门但移到未分组团队，继续？`,
      confirmText: '删除',
      danger: true,
    }))
  ) {
    return
  }
  error.value = ''
  notice.value = ''
  try {
    await deleteOrgTeam(department, team)
    if (selectedDepartment.value === department && selectedTeam.value === team) {
      selectedTeam.value = ''
    }
    notice.value = `已删除团队 ${team}`
    await load()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  }
}

async function load(): Promise<void> {
  const seq = ++loadSeq
  loading.value = true
  error.value = ''
  try {
    const [summary, response, scimStatus] = await Promise.all([
      fetchOrg(),
      fetchOrgMembers(memberParams()),
      fetchScimStatus(),
    ])
    if (seq !== loadSeq) return
    org.value = summary
    applyMembers(response)
    scim.value = scimStatus
    selectedMember.value = null
  } catch (failure) {
    if (seq === loadSeq) error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

async function rotateScim(): Promise<void> {
  if (
    scim.value?.configured &&
    !(await confirmAction({
      title: '重新生成 SCIM 令牌',
      message: '重新生成后旧 SCIM 令牌会立即失效，继续？',
      confirmText: '重新生成',
      danger: true,
    }))
  ) {
    return
  }
  scimBusy.value = true
  error.value = ''
  notice.value = ''
  try {
    const rotated = await rotateScimToken()
    scim.value = rotated.status
    scimToken.value = rotated.token
    notice.value = '新的 SCIM 令牌已生成，仅显示这一次'
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    scimBusy.value = false
  }
}

async function copyScim(): Promise<void> {
  try {
    await navigator.clipboard.writeText(scimToken.value)
    notice.value = 'SCIM 令牌已复制'
  } catch {
    error.value = '复制失败，请手动选择令牌'
  }
}

async function saveMember(member: OrgMember): Promise<void> {
  savingId.value = member.userId
  error.value = ''
  notice.value = ''
  try {
    await updateOrg(member.userId, {
      department: member.department ?? '',
      team: member.team ?? '',
    })
    notice.value = `已更新 ${member.displayName} 的组织归属`
    selectedMember.value = null
    memberDraft.value = null
    await load()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    savingId.value = ''
  }
}

async function saveSelectedMember(): Promise<void> {
  const member = selectedMember.value
  const draft = memberDraft.value
  if (!member || !draft) return
  member.department = draft.department
  member.team = draft.team
  await saveMember(member)
}

watch([statusFilter, selectedDepartment, selectedTeam, memberQuery], () => {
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
  if (filterTimer !== undefined) clearTimeout(filterTimer)
})
</script>

<template>
  <section class="page">
    <div class="page-head">
      <div>
        <h1 class="page-title">组织与成员</h1>
        <p class="page-sub">维护部门与团队结构；每位成员只能归属一个部门和一个团队，更新即替换旧归属。</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn" @click="scimOpen = true">
          <span class="dot" :class="scim?.configured ? 'ok' : 'warn'"></span>
          {{ scim?.configured ? '已配置 · SCIM' : '配置 SCIM' }}
        </button>
        <RouterLink to="/users" class="btn btn-primary">
          <svg class="i"><use href="#i-plus" /></svg>
          新增成员
        </RouterLink>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="notice" class="alert alert-success" role="status">{{ notice }}</div>

    <div v-if="loading && !org" class="card">
      <div class="loading-row"><span class="spinner" aria-hidden="true"></span>正在加载组织结构…</div>
    </div>

    <div v-if="org" class="split">
      <aside class="card">
        <header class="card-head">
          <div>
            <div class="card-title">组织结构</div>
            <div class="card-sub">共 {{ org.totalMembers }} 名成员</div>
          </div>
          <button
            type="button"
            class="btn btn-ghost btn-sm btn-icon"
            title="新建部门"
            aria-label="新建部门"
            @click="openCreateDepartment"
          >
            <svg class="i"><use href="#i-plus" /></svg>
          </button>
        </header>
        <div class="tree">
          <div
            class="tree-row"
            :class="{ active: selectedDepartment === '' }"
            role="button"
            tabindex="0"
            @click="clearFilter"
            @keydown.enter="clearFilter"
            @keydown.space.prevent="clearFilter"
          >
            <span class="tree-chev is-hidden" aria-hidden="true">
              <svg class="i"><use href="#i-chevron-d" /></svg>
            </span>
            <svg class="i"><use href="#i-users" /></svg>
            <span>全部成员</span>
            <span class="tree-count">{{ org.totalMembers }}</span>
          </div>
          <div class="tree-label">部门与团队</div>
          <div v-for="unit in org.units" :key="unit.department" class="tree-branch">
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
              <span class="tree-count">{{ unit.members }}</span>
            </div>
            <template v-if="unit.department !== '未分组'">
              <div class="tree-teams" :class="{ collapsed: collapsed[unit.department] }">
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
                    v-if="team.team !== '未分组'"
                    class="tree-actions"
                  >
                    <button
                      type="button"
                      class="btn-link"
                      title="重命名团队"
                      @click.stop="openRenameTeam(unit.department, team.team)"
                    >改</button>
                    <button
                      type="button"
                      class="btn-link danger"
                      title="删除团队"
                      @click.stop="removeTeam(unit.department, team.team)"
                    >删</button>
                  </span>
                  <span class="tree-count">{{ team.members }}</span>
                </div>
                <div class="tree-row tree-manage">
                  <button type="button" class="btn-link" @click.stop="openCreateTeam(unit.department)">+ 团队</button>
                  <button type="button" class="btn-link" @click.stop="openRenameDepartment(unit.department)">重命名部门</button>
                  <button type="button" class="btn-link danger" @click.stop="removeDepartment(unit.department)">删除部门</button>
                </div>
              </div>
            </template>
            <template v-else>
              <div class="tree-teams">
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
                  <span class="truncate">{{ team.team }}</span>
                  <span class="tree-count">{{ team.members }}</span>
                </div>
              </div>
            </template>
          </div>
        </div>
        <div class="card-foot">
          <span>活跃 {{ org.units.reduce((sum, unit) => sum + unit.activeMembers, 0) }}</span>
          <span>未分组 {{ org.unassigned }}</span>
        </div>
      </aside>

      <article class="card">
        <header class="card-head">
          <div>
            <div class="card-title">成员</div>
            <div class="card-sub">{{ filterLabel }} · 显示 <b>{{ total }}</b> 人</div>
          </div>
          <div class="seg" role="group" aria-label="成员状态">
            <button
              type="button"
              :class="{ active: statusFilter === 'ALL' }"
              @click="statusFilter = 'ALL'"
            >全部</button>
            <button
              type="button"
              :class="{ active: statusFilter === 'ACTIVE' }"
              @click="statusFilter = 'ACTIVE'"
            >已启用</button>
            <button
              type="button"
              :class="{ active: statusFilter === 'DISABLED' }"
              @click="statusFilter = 'DISABLED'"
            >已禁用</button>
          </div>
        </header>
        <div class="toolbar">
          <div class="field-search">
            <svg class="i"><use href="#i-search" /></svg>
            <input
              v-model="memberQuery"
              class="input"
              placeholder="搜索姓名或用户名"
              aria-label="搜索成员"
            />
          </div>
          <span class="tiny muted">点击成员行查看详情；可直接在表格内调整部门与团队</span>
          <button
            v-if="selectedDepartment !== ''"
            type="button"
            class="btn btn-sm btn-ghost"
            @click="clearFilter"
          >全部成员</button>
          <button type="button" class="btn btn-sm spacer" :disabled="loading" @click="load">
            <svg class="i"><use href="#i-refresh" /></svg>
            {{ loading ? '加载中…' : '刷新' }}
          </button>
        </div>
        <div class="table-wrap">
          <table v-table-labels>
            <thead>
              <tr>
                <th class="check-cell">
                  <input
                    type="checkbox"
                    class="row-check"
                    :checked="allVisibleSelected"
                    aria-label="选择当前列表全部成员"
                    @change="toggleAllVisible(($event.target as HTMLInputElement).checked)"
                  >
                </th>
                <th>成员</th>
                <th>部门 / 团队</th>
                <th>角色</th>
                <th>实例标识</th>
                <th>状态</th>
                <th>最近登录</th>
                <th class="num">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="loading && members.length === 0">
                <td colspan="8">
                  <div class="loading-row"><span class="spinner" aria-hidden="true"></span>加载中…</div>
                </td>
              </tr>
              <tr v-else-if="members.length === 0">
                <td colspan="8">
                  <div class="empty">
                    <span class="empty-icon">
                      <svg viewBox="0 0 24 24"><use href="#i-users" /></svg>
                    </span>
                    <span class="empty-title">该组织下没有成员</span>
                    <span class="empty-sub">选择其他部门或团队，或切换状态筛选。</span>
                  </div>
                </td>
              </tr>
              <tr
                v-for="member in members"
                :key="member.userId"
                class="row-click"
                @click="openMember(member)"
              >
                <td class="check-cell" @click.stop>
                  <input
                    type="checkbox"
                    class="row-check"
                    :checked="isSelected(member)"
                    :aria-label="`选择 ${member.displayName}`"
                    @change="toggleMember(member, ($event.target as HTMLInputElement).checked)"
                  >
                </td>
                <td class="cell-main">
                  <div class="member-cell">
                    <span class="avatar" aria-hidden="true">{{ member.displayName.slice(0, 1).toUpperCase() }}</span>
                    <span class="cell-stack">
                      <span class="cell-title" :title="member.displayName">{{ member.displayName }}</span>
                      <span class="cell-sub">{{ member.username }}</span>
                    </span>
                  </div>
                </td>
                <td @click.stop>
                  <div class="org-inputs">
                    <select
                      v-model="member.department"
                      class="inline-select"
                      aria-label="部门"
                      @change="onDepartmentChange(member)"
                    >
                      <option value="">未分组</option>
                      <option
                        v-for="unit in org.units.filter((item) => item.department !== '未分组')"
                        :key="unit.department"
                        :value="unit.department"
                      >{{ unit.department }}</option>
                    </select>
                    <select v-model="member.team" class="inline-select sub" aria-label="团队">
                      <option value="">未分组</option>
                      <option v-for="team in teamsFor(member.department ?? '')" :key="team" :value="team">
                        {{ team }}
                      </option>
                    </select>
                  </div>
                </td>
                <td>
                  <div class="row-wrap" style="gap: 4px">
                    <span
                      v-for="role in member.roles"
                      :key="role"
                      class="tag"
                      :class="role.includes('ADMIN') ? 'blue' : ''"
                    >{{ role }}</span>
                  </div>
                </td>
                <td class="cell-mono nowrap">{{ member.dshInstance ?? '—' }}</td>
                <td>
                  <span class="badge" :class="member.status === 'ACTIVE' ? 'badge-ok' : 'badge-bad'">
                    <span class="dot"></span>{{ member.status === 'ACTIVE' ? '启用' : '禁用' }}
                  </span>
                </td>
                <td class="cell-muted nowrap">
                  {{ member.lastLoginAt ? formatRelative(member.lastLoginAt) : '未登录' }}
                </td>
                <td @click.stop>
                  <div class="table-actions">
                    <button
                      v-if="isOwnershipDirty(member)"
                      type="button"
                      class="btn-link"
                      :disabled="savingId === member.userId"
                      @click="saveMember(member)"
                    >{{ savingId === member.userId ? '保存中…' : '保存' }}</button>
                    <button
                      type="button"
                      class="btn btn-ghost btn-sm btn-icon"
                      aria-label="查看成员详情"
                      title="查看详情"
                      @click="openMember(member)"
                    >
                      <svg class="i"><use href="#i-chevron-r" /></svg>
                    </button>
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

        <div class="card-foot">
          <span>共 {{ org.totalMembers }} 名成员 · 当前筛选 {{ total }} 人</span>
          <span>成员归属变更后立即生效</span>
        </div>
      </article>
    </div>

    <div v-if="selectedIds.length > 0" class="bulk-bar">
      <span class="bulk-count">已选 <b class="num">{{ selectedIds.length }}</b> 人</span>
      <span class="bulk-sep" aria-hidden="true"></span>
      <select v-model="bulkDepartment" class="select select-sm" aria-label="批量调整部门">
        <option value="">调整部门…</option>
        <option
          v-for="unit in (org?.units ?? []).filter((item) => item.department !== '未分组')"
          :key="unit.department"
          :value="unit.department"
        >{{ unit.department }}</option>
        <option :value="UNASSIGNED_VALUE">未分组</option>
      </select>
      <button
        type="button"
        class="btn btn-sm btn-primary"
        :disabled="bulkDepartment === '' || bulkBusy"
        @click="applyBulkDepartment"
      >{{ bulkBusy ? '处理中…' : '移动' }}</button>
      <button type="button" class="btn btn-sm btn-ghost" @click="clearSelection">取消</button>
    </div>

    <template v-if="selectedMember && memberDraft">
      <div class="drawer-backdrop" @click="closeMemberDrawer"></div>
      <aside class="drawer" role="dialog" aria-modal="true" aria-label="成员详情">
        <header class="drawer-head">
          <div class="row">
            <span class="avatar lg" aria-hidden="true">
              {{ selectedMember.displayName.slice(0, 1).toUpperCase() }}
            </span>
            <div class="grow" style="min-width: 0">
              <div class="drawer-title truncate">{{ selectedMember.displayName }}</div>
              <div class="drawer-sub truncate">
                {{ selectedMember.username }} · {{ selectedMember.department || '未分组' }}
                <template v-if="selectedMember.team"> / {{ selectedMember.team }}</template>
              </div>
            </div>
            <span class="badge" :class="selectedMember.status === 'ACTIVE' ? 'badge-ok' : 'badge-bad'">
              <span class="dot"></span>{{ selectedMember.status === 'ACTIVE' ? '启用' : '禁用' }}
            </span>
          </div>
          <button type="button" class="modal-close" aria-label="关闭" @click="closeMemberDrawer">×</button>
        </header>
        <div class="drawer-body">
          <section class="drawer-section">
            <div class="sec-title">组织归属</div>
            <div class="form-grid">
              <label class="field">
                <span class="field-label">部门</span>
                <select
                  v-model="memberDraft.department"
                  class="select"
                  @change="onDraftDepartmentChange"
                >
                  <option value="">未分组</option>
                  <option
                    v-for="unit in (org?.units ?? []).filter((item) => item.department !== '未分组')"
                    :key="unit.department"
                    :value="unit.department"
                  >{{ unit.department }}</option>
                </select>
              </label>
              <label class="field">
                <span class="field-label">团队</span>
                <select v-model="memberDraft.team" class="select">
                  <option value="">未分组</option>
                  <option
                    v-for="team in teamsFor(memberDraft.department)"
                    :key="team"
                    :value="team"
                  >{{ team }}</option>
                </select>
              </label>
            </div>
            <p class="field-hint" style="margin-top: 8px">成员只能归属一个部门和一个团队；切换部门会清空原团队。</p>
          </section>
          <section class="drawer-section">
            <div class="sec-title">账号信息</div>
            <dl class="dl">
              <dt>用户名</dt>
              <dd class="mono">{{ selectedMember.username }}</dd>
              <dt>角色</dt>
              <dd>
                <div class="row-wrap" style="gap: 4px">
                  <span
                    v-for="role in selectedMember.roles"
                    :key="role"
                    class="tag"
                    :class="role.includes('ADMIN') ? 'blue' : ''"
                  >{{ role }}</span>
                </div>
              </dd>
              <dt>实例标识</dt>
              <dd class="mono">{{ selectedMember.dshInstance ?? '—' }}</dd>
              <dt>最近登录</dt>
              <dd>{{ selectedMember.lastLoginAt ? formatDate(selectedMember.lastLoginAt) : '未登录' }}</dd>
            </dl>
          </section>
        </div>
        <footer class="drawer-foot">
          <button type="button" class="btn" :disabled="savingId !== ''" @click="closeMemberDrawer">取消</button>
          <button
            type="button"
            class="btn btn-primary"
            :disabled="savingId !== ''"
            @click="saveSelectedMember"
          >{{ savingId === selectedMember.userId ? '保存中…' : '保存归属' }}</button>
        </footer>
      </aside>
    </template>

    <template v-if="scimOpen">
      <div class="drawer-backdrop" @click="scimOpen = false"></div>
      <aside class="drawer" role="dialog" aria-modal="true" aria-label="SCIM 目录同步">
        <header class="drawer-head">
          <div>
            <div class="drawer-title">SCIM 目录同步</div>
            <div class="drawer-sub">
              企业 IdP 使用 Bearer Token 调用 SCIM 2.0 的 Users / Groups 接口；Groups 的 displayName 映射为部门。
            </div>
          </div>
          <button type="button" class="modal-close" aria-label="关闭" @click="scimOpen = false">×</button>
        </header>
        <div class="drawer-body">
          <div class="drawer-section">
            <div class="sec-title">当前状态</div>
            <div class="row-wrap">
              <span class="badge" :class="scim?.configured ? 'badge-ok' : 'badge-warn'">
                <span class="dot"></span>{{ scim?.configured ? '已配置' : '未配置' }}
              </span>
            </div>
            <dl class="dl" style="margin-top: 12px">
              <dt>SCIM 地址</dt>
              <dd><div class="code-field">{{ scim?.endpoint || '—' }}</div></dd>
              <dt>最近同步</dt>
              <dd>{{ scim?.lastSyncAt ? formatDate(scim.lastSyncAt) : '尚未同步' }}</dd>
            </dl>
          </div>
          <div v-if="scimToken" class="drawer-section">
            <div class="sec-title">新令牌</div>
            <div class="row">
              <div class="code-field grow" aria-label="新 SCIM 令牌">{{ scimToken }}</div>
              <button type="button" class="btn btn-sm" @click="copyScim">复制</button>
            </div>
            <span class="field-hint" style="margin-top: 6px">令牌仅显示这一次；重新生成会使旧令牌立即失效。</span>
          </div>
        </div>
        <footer class="drawer-foot">
          <button type="button" class="btn" @click="scimOpen = false">关闭</button>
          <button type="button" class="btn btn-primary" :disabled="scimBusy" @click="rotateScim">
            {{ scimBusy ? '生成中…' : scim?.configured ? '重新生成令牌' : '生成 SCIM 令牌' }}
          </button>
        </footer>
      </aside>
    </template>

    <div v-if="orgDialog" class="modal-backdrop" @click.self="orgDialog = null">
      <div class="modal" role="dialog" aria-modal="true" :aria-label="dialogTitle">
        <header class="modal-header">
          <div>
            <h2>{{ dialogTitle }}</h2>
          </div>
          <button type="button" class="modal-close" aria-label="关闭" @click="orgDialog = null">×</button>
        </header>
        <div class="modal-body">
          <p v-if="orgDialog.kind === 'department' && orgDialog.mode === 'rename'" class="small muted">
            重命名后，成员、部门额度与客户端策略组中的部门引用会同步更新。
          </p>
          <p v-if="orgDialog.kind === 'team' && orgDialog.mode === 'rename'" class="small muted">
            重命名后，该团队下的成员会同步移动到新名称。
          </p>
          <div class="field">
            <label class="field-label" for="org-unit-name">
              {{ orgDialog.kind === 'department' ? '部门名称' : '团队名称' }} <span class="req">*</span>
            </label>
            <input
              id="org-unit-name"
              v-model="orgDialog.value"
              class="input"
              :placeholder="orgDialog.kind === 'department' ? '例如 研发中心' : '例如 平台组'"
              @keyup.enter="submitOrgDialog"
            >
          </div>
        </div>
        <footer class="modal-footer">
          <button type="button" class="btn" @click="orgDialog = null">取消</button>
          <button
            type="button"
            class="btn btn-primary"
            :disabled="orgBusy || orgDialog.value.trim() === ''"
            @click="submitOrgDialog"
          >
            {{ orgBusy ? '保存中…' : '保存' }}
          </button>
        </footer>
      </div>
    </div>
  </section>
</template>

<style scoped>
.tree-root {
  margin-bottom: 12px;
}

.tree-item {
  cursor: pointer;
}

.tree-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tree-actions {
  flex: 0 0 auto;
}

.dept-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 12px;
}

.dept-tile {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--surface-2);
  transition: border-color 0.14s ease, background 0.14s ease;
}

.dept-tile.active {
  border-color: var(--brand-line);
  background: var(--brand-soft);
}

.dept-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
}

.dept-select {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.dept-name {
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dept-teams {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.team-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 6px 8px;
  border: 1px solid transparent;
  border-radius: var(--r-sm);
  background: var(--surface);
  cursor: pointer;
  transition: border-color 0.14s ease, box-shadow 0.14s ease;
}

.team-row:hover {
  border-color: var(--line-2);
}

.team-row.active {
  border-color: var(--brand-line);
  box-shadow: inset 2px 0 0 var(--brand);
}

.team-name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  font-size: 12.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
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

.org-inputs {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0;
  min-width: 0;
}

.tree-branch {
  min-width: 0;
}

.tree-row .tree-actions {
  display: inline-flex;
  gap: 6px;
  opacity: 0;
  transition: opacity 0.12s;
}

.tree-row:hover .tree-actions,
.tree-row:focus-within .tree-actions {
  opacity: 1;
}

.tree-row .tree-actions .btn-link {
  font-size: 10.5px;
}

.tree-manage {
  min-height: 26px;
  padding-left: 34px;
  gap: 8px;
  background: transparent;
  opacity: 0;
  transition: opacity 0.12s;
}

.tree-branch:hover .tree-manage,
.tree-branch:focus-within .tree-manage {
  opacity: 1;
}

@media (hover: none) {
  .tree-manage {
    opacity: 1;
  }
}

.tree-chev {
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

.tree-chev .i {
  width: 12px;
  height: 12px;
}

.tree-chev.collapsed {
  transform: rotate(-90deg);
}

.tree-chev.is-hidden {
  visibility: hidden;
}

button.tree-chev:hover {
  color: var(--ink-2);
}

.tree-teams.collapsed {
  display: none;
}

.tree-manage .btn-link {
  font-size: 10.5px;
}

@media (hover: none) {
  .tree-row .tree-actions {
    opacity: 1;
  }
}

.role-head {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.role-icon {
  width: 15px;
  height: 15px;
  flex: 0 0 auto;
  fill: none;
  stroke: var(--brand);
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.role-desc {
  margin-top: 8px;
  color: var(--ink-3);
  font-size: 12.5px;
  line-height: 1.6;
  overflow-wrap: anywhere;
}

.scim-actions {
  justify-content: flex-end;
  margin-top: 14px;
}

@media (max-width: 760px) {
  .org-inputs .select {
    flex: 1 1 132px;
    width: 100%;
  }
}
</style>
