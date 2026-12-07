<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  createOrgDepartment,
  createOrgTeam,
  deleteOrgDepartment,
  deleteOrgTeam,
  fetchOrg,
  fetchOrgMembers,
  fetchRoleDefinitions,
  fetchScimStatus,
  renameOrgDepartment,
  renameOrgTeam,
  rotateScimToken,
  updateOrg,
  type OrgMember,
  type OrgResponse,
  type RoleDefinition,
  type ScimStatus,
} from '../api'
import { formatDate, formatRelative } from '../format'

const org = ref<OrgResponse | null>(null)
const members = ref<OrgMember[]>([])
const roles = ref<RoleDefinition[]>([])
const scim = ref<ScimStatus | null>(null)
const statusFilter = ref<'ALL' | 'ACTIVE' | 'DISABLED'>('ALL')
const scimToken = ref('')
const scimBusy = ref(false)
const loading = ref(false)
const savingId = ref('')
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

const filteredMembers = computed(() =>
  members.value.filter((member) => {
    if (statusFilter.value !== 'ALL' && member.status !== statusFilter.value) return false
    const department = member.department ?? '未分组'
    const team = member.team ?? '未分组'
    if (selectedDepartment.value !== '' && department !== selectedDepartment.value) return false
    if (selectedTeam.value !== '' && team !== selectedTeam.value) return false
    return true
  }),
)

const avatarPalette = ['#5b5f97', '#3b6f5e', '#8a5a3b', '#6b5b95', '#4b6a8a', '#24466f']

function avatarColor(value: string): string {
  let hash = 0
  for (const character of value) {
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0
  }
  return avatarPalette[hash % avatarPalette.length]
}

function initials(value: string): string {
  return value.trim().slice(0, 2).toUpperCase()
}

function roleIcon(name: string): string {
  if (name.includes('ADMIN') || name.includes('管理')) return 'i-shield'
  if (name.includes('审计')) return 'i-file'
  if (name.includes('USER') || name.includes('成员')) return 'i-users'
  return 'i-key'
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
    !window.confirm(
      `删除部门「${department}」后，成员会移到未分组，部门额度与策略组引用也会移除，继续？`,
    )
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
  if (!window.confirm(`删除团队「${team}」后，成员会保留部门但移到未分组团队，继续？`)) {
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
  loading.value = true
  error.value = ''
  try {
    const [summary, rows, scimStatus, roleDefinitions] = await Promise.all([
      fetchOrg(),
      fetchOrgMembers(),
      fetchScimStatus(),
      fetchRoleDefinitions(),
    ])
    org.value = summary
    members.value = rows.map((row) => ({
      ...row,
      department: row.department ?? '',
      team: row.team ?? '',
    }))
    scim.value = scimStatus
    roles.value = roleDefinitions.roles
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    loading.value = false
  }
}

async function rotateScim(): Promise<void> {
  if (scim.value?.configured && !window.confirm('重新生成后旧 SCIM 令牌会立即失效，继续？')) return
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
    await load()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    savingId.value = ''
  }
}

onMounted(load)
</script>

<template>
  <section>
    <div class="page-head">
      <div>
        <h1 class="page-title">组织与成员</h1>
        <p class="page-sub">维护部门与团队结构；每位成员只能归属一个部门和一个团队，更新即替换旧归属。</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn" :disabled="loading" @click="load">
          {{ loading ? '加载中…' : '刷新' }}
        </button>
        <RouterLink to="/users" class="btn btn-primary">新增成员</RouterLink>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="notice" class="alert alert-success" role="status">{{ notice }}</div>

    <div v-if="org" class="org-layout">
      <div class="panel org-tree-card">
        <div class="panel-head">
          <div class="panel-title">组织架构</div>
          <button type="button" class="btn btn-sm" @click="openCreateDepartment">新建部门</button>
        </div>
        <div class="panel-body">
          <div class="org-tree">
            <div
              class="tree-item"
              :class="{ active: selectedDepartment === '' }"
              role="button"
              tabindex="0"
              @click="clearFilter"
              @keydown.enter="clearFilter"
            >
              星云科技
              <span class="count">{{ org.totalMembers }}</span>
            </div>
            <template v-for="unit in org.units" :key="unit.department">
              <div
                class="tree-item tree-indent"
                :class="{ active: selectedDepartment === unit.department && selectedTeam === '' }"
                role="button"
                tabindex="0"
                @click="selectUnit(unit.department)"
                @keydown.enter="selectUnit(unit.department)"
              >
                <svg class="tree-icon"><use href="#i-chevron" /></svg>
                <span class="tree-label" :title="unit.department">{{ unit.department }}</span>
                <span class="count">{{ unit.members }}</span>
                <span v-if="unit.department !== '未分组'" class="tree-actions">
                  <button type="button" title="新建团队" @click.stop="openCreateTeam(unit.department)">+</button>
                  <button type="button" title="重命名部门" @click.stop="openRenameDepartment(unit.department)">✎</button>
                  <button type="button" title="删除部门" @click.stop="removeDepartment(unit.department)">×</button>
                </span>
              </div>
              <div
                v-for="team in unit.teams"
                :key="team.team"
                class="tree-item tree-indent-2"
                :class="{ active: selectedDepartment === unit.department && selectedTeam === team.team }"
                role="button"
                tabindex="0"
                @click.stop="selectUnit(unit.department, team.team)"
                @keydown.enter.stop="selectUnit(unit.department, team.team)"
              >
                <span class="tree-label" :title="team.team">{{ team.team }}</span>
                <span class="count">{{ team.members }}</span>
                <span v-if="unit.department !== '未分组' && team.team !== '未分组'" class="tree-actions">
                  <button type="button" title="重命名团队" @click.stop="openRenameTeam(unit.department, team.team)">✎</button>
                  <button type="button" title="删除团队" @click.stop="removeTeam(unit.department, team.team)">×</button>
                </span>
              </div>
            </template>
          </div>
          <div class="tree-summary">
            未分组 {{ org.unassigned }} · 活跃
            {{ org.units.reduce((sum, unit) => sum + unit.activeMembers, 0) }}
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <div class="panel-title">
            成员 <span class="muted">· {{ filteredMembers.length }} · {{ filterLabel }}</span>
          </div>
          <div class="filter-chips">
            <button type="button" class="chip" :class="{ active: statusFilter === 'ALL' }" @click="statusFilter = 'ALL'">
              全部
            </button>
            <button type="button" class="chip" :class="{ active: statusFilter === 'ACTIVE' }" @click="statusFilter = 'ACTIVE'">
              已启用
            </button>
            <button type="button" class="chip" :class="{ active: statusFilter === 'DISABLED' }" @click="statusFilter = 'DISABLED'">
              已禁用
            </button>
            <button v-if="selectedDepartment !== ''" type="button" class="btn btn-sm" @click="clearFilter">
              全部成员
            </button>
          </div>
        </div>
        <div class="table-wrap">
          <table v-table-labels>
            <thead>
              <tr>
                <th>成员</th>
                <th>组织</th>
                <th>角色</th>
                <th>实例</th>
                <th>状态</th>
                <th>最近登录</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="members.length === 0"><td colspan="7" class="empty">加载中…</td></tr>
              <tr v-else-if="filteredMembers.length === 0"><td colspan="7" class="empty">该组织下没有成员</td></tr>
              <tr v-for="member in filteredMembers" :key="member.userId">
                <td>
                  <div class="member-cell">
                    <span class="avatar-sm" :style="{ background: avatarColor(member.username) }">
                      {{ initials(member.displayName) }}
                    </span>
                    <div>
                      <div class="cell-strong" :title="member.displayName">{{ member.displayName }}</div>
                      <div class="cell-muted">{{ member.username }}</div>
                    </div>
                  </div>
                </td>
                <td>
                  <div class="org-inputs">
                    <select
                      v-model="member.department"
                      class="inline-input"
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
                    <select v-model="member.team" class="inline-input" aria-label="团队">
                      <option value="">未分组</option>
                      <option v-for="team in teamsFor(member.department ?? '')" :key="team" :value="team">
                        {{ team }}
                      </option>
                    </select>
                  </div>
                </td>
                <td>
                  <div class="role-tags">
                    <span v-for="role in member.roles" :key="role" class="tag">{{ role }}</span>
                  </div>
                </td>
                <td class="cell-mono nowrap">{{ member.dshInstance ?? '—' }}</td>
                <td>
                  <span class="tag" :class="member.status === 'ACTIVE' ? 'tag-ok' : 'tag-bad'">
                    {{ member.status === 'ACTIVE' ? '启用' : '禁用' }}
                  </span>
                </td>
                <td class="cell-muted nowrap">{{ member.lastLoginAt ? formatRelative(member.lastLoginAt) : '未登录' }}</td>
                <td>
                  <button
                    type="button"
                    class="btn btn-sm"
                    :disabled="savingId === member.userId"
                    @click="saveMember(member)"
                  >
                    {{ savingId === member.userId ? '保存中…' : '保存' }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <div v-if="roles.length > 0" class="role-grid mt-12">
      <div v-for="role in roles" :key="role.id" class="role-card">
        <div class="role-name">
          <svg class="role-icon"><use :href="`#${roleIcon(role.name)}`" /></svg>
          {{ role.name }}
          <span class="role-count">{{ role.userCount }} 人</span>
        </div>
        <div class="role-desc">{{ role.description || '未设置说明' }}</div>
      </div>
    </div>

    <div class="panel mt-12">
      <div class="panel-head">
        <div class="panel-title">SCIM 目录同步</div>
        <span class="tag" :class="scim?.configured ? 'tag-ok' : 'tag-warn'">
          {{ scim?.configured ? '已配置' : '未配置' }}
        </span>
      </div>
      <div class="panel-body">
        <p class="page-sub">
          企业 IdP 使用 Bearer Token 调用 SCIM 2.0 的 Users / Groups 接口；Groups 的 displayName 映射为部门。
        </p>
        <div class="form-row">
          <label>SCIM 地址</label>
          <input :value="scim?.endpoint ?? ''" readonly class="mono" />
        </div>
        <div class="form-row">
          <label>最近同步</label>
          <span class="cell-muted">{{ scim?.lastSyncAt ? formatDate(scim.lastSyncAt) : '尚未同步' }}</span>
        </div>
        <div v-if="scimToken" class="form-row">
          <label>新令牌</label>
          <div class="token-row">
            <input :value="scimToken" readonly class="mono scim-token-input" aria-label="新 SCIM 令牌" />
            <button type="button" class="btn btn-sm" @click="copyScim">复制</button>
          </div>
        </div>
        <p v-if="scimToken" class="cell-muted">令牌仅显示这一次；重新生成会使旧令牌立即失效。</p>
        <div class="page-actions scim-actions">
          <button type="button" class="btn btn-primary" :disabled="scimBusy" @click="rotateScim">
            {{ scimBusy ? '生成中…' : scim?.configured ? '重新生成令牌' : '生成 SCIM 令牌' }}
          </button>
        </div>
      </div>
    </div>

    <div v-if="orgDialog" class="modal-backdrop" @click.self="orgDialog = null">
      <div class="modal" role="dialog" aria-modal="true" :aria-label="dialogTitle">
        <header class="modal-header">
          <h2>{{ dialogTitle }}</h2>
          <button type="button" class="modal-close" aria-label="关闭" @click="orgDialog = null">×</button>
        </header>
        <div class="modal-body">
          <p v-if="orgDialog.kind === 'department' && orgDialog.mode === 'rename'" class="page-sub">
            重命名后，成员、部门额度与客户端策略组中的部门引用会同步更新。
          </p>
          <p v-if="orgDialog.kind === 'team' && orgDialog.mode === 'rename'" class="page-sub">
            重命名后，该团队下的成员会同步移动到新名称。
          </p>
          <div class="form-row">
            <label>{{ orgDialog.kind === 'department' ? '部门名称' : '团队名称' }}</label>
            <input
              v-model="orgDialog.value"
              :placeholder="orgDialog.kind === 'department' ? '例如 研发中心' : '例如 平台组'"
              @keyup.enter="submitOrgDialog"
            />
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
.form-row input,
.form-row select {
  min-width: 0;
}
.inline-input {
  width: 104px;
  min-width: 0;
  height: 32px;
  padding: 0 6px;
  border: 1px solid #d0d3d9;
  border-radius: 7px;
  font-size: 12px;
  font-family: inherit;
  background: var(--surface);
  color: var(--text);
}
.org-inputs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}
.org-layout > .panel,
.page-head > :first-child,
.panel-title,
.member-cell > div {
  min-width: 0;
}
.page-head > :first-child,
.panel-title {
  overflow-wrap: anywhere;
}
.panel-head {
  flex-wrap: wrap;
}
.inline-input:focus {
  outline: none;
  border-color: var(--primary);
  box-shadow: 0 0 0 3px rgba(31, 111, 235, 0.1);
}
.org-layout {
  display: grid;
  grid-template-columns: minmax(0, 0.62fr) minmax(0, 2fr);
  gap: 14px;
}
.org-tree {
  padding: 2px 0;
}
.tree-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 8px;
  color: var(--text);
  font-size: 12.5px;
  cursor: pointer;
  transition: background 120ms ease;
}
.tree-item:hover {
  background: var(--surface-muted);
}
.tree-item.active {
  background: var(--primary-soft);
  color: var(--primary);
  font-weight: 600;
}
.tree-item .count {
  margin-left: auto;
  color: var(--muted);
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
}
.tree-label {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tree-actions {
  display: flex;
  flex: 0 0 auto;
  gap: 2px;
  margin-left: 4px;
  opacity: 0.72;
  transition: opacity 120ms ease;
}
.tree-item:hover .tree-actions,
.tree-item:focus-within .tree-actions {
  opacity: 1;
}
.tree-actions button {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--muted);
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
}
.tree-actions button:hover {
  background: rgba(36, 70, 111, 0.12);
  color: var(--primary);
}
.tree-indent {
  padding-left: 28px;
}
.tree-indent-2 {
  padding-left: 50px;
}
.tree-icon {
  width: 14px;
  height: 14px;
  flex: 0 0 auto;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
  color: var(--muted);
}
.tree-summary {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid var(--border);
  color: var(--muted);
  font-size: 11px;
}
.role-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}
@media (max-width: 1100px) {
  .role-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 700px) {
  .role-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
.role-card {
  padding: 14px 15px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: linear-gradient(180deg, var(--surface), var(--surface-muted));
}
.role-name {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12.5px;
  font-weight: 600;
}
.role-count {
  margin-left: auto;
  color: var(--muted);
  font-size: 11px;
  font-weight: 500;
}
.role-desc {
  margin-top: 6px;
  color: var(--muted);
  font-size: 11.5px;
  line-height: 1.6;
}
.role-icon {
  width: 15px;
  height: 15px;
  fill: none;
  stroke: var(--primary);
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.filter-chips {
  display: flex;
  align-items: center;
  gap: 6px;
}
.chip {
  height: 25px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  color: var(--muted);
  font-size: 11px;
  font-family: inherit;
  cursor: pointer;
}
.chip:hover {
  color: var(--primary);
}
.chip.active {
  border-color: rgba(36, 70, 111, 0.28);
  background: var(--primary-soft);
  color: var(--primary);
  font-weight: 600;
}
.member-cell {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.member-cell .cell-strong,
.member-cell .cell-muted {
  overflow-wrap: anywhere;
}
.role-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  min-width: 0;
}
.token-row {
  display: flex;
  flex: 1 1 auto;
  gap: 8px;
  min-width: 0;
}
.scim-token-input {
  flex: 1 1 180px;
  width: auto;
  min-width: 0;
}
.token-row .btn {
  flex: 0 0 auto;
}
.scim-actions {
  justify-content: flex-end;
}
.avatar-sm {
  width: 27px;
  height: 27px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: #fff;
  font-size: 10px;
  font-weight: 600;
  flex: 0 0 auto;
}
.nowrap {
  white-space: nowrap;
}
.table-wrap th,
.table-wrap td {
  padding-left: 10px;
  padding-right: 10px;
}
.table-wrap th:last-child,
.table-wrap td:last-child {
  position: sticky;
  right: 0;
  background: var(--surface);
  box-shadow: -6px 0 8px -8px rgba(16, 28, 36, 0.25);
}
.table-wrap th:last-child {
  background: var(--surface-muted);
}
@media (max-width: 1100px) {
  .table-wrap th:last-child,
  .table-wrap td:last-child {
    position: static;
    box-shadow: none;
  }
  .table-wrap tbody tr:hover td:last-child {
    background: transparent;
  }
  .table-wrap td:last-child .btn {
    width: 100%;
    min-height: 34px;
  }
}
@media (max-width: 1000px) {
  .org-layout {
    grid-template-columns: minmax(0, 1fr);
  }
  .org-tree {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 6px;
  }
  .tree-item {
    flex: 1 1 220px;
    min-width: 0;
  }
  .tree-indent,
  .tree-indent-2 {
    padding-left: 10px;
  }
  .tree-summary {
    flex: 1 1 100%;
  }
}
@media (max-width: 760px) {
  .page-actions {
    width: 100%;
  }
  .page-actions .btn {
    flex: 1 1 auto;
  }
  .filter-chips {
    flex-wrap: wrap;
  }
  .org-inputs {
    width: 100%;
  }
  .inline-input {
    flex: 1 1 132px;
    width: 100%;
    min-height: 36px;
    font-size: 16px;
  }
  .token-row {
    flex-wrap: wrap;
  }
  .token-row .btn {
    min-height: 34px;
  }
  .scim-actions {
    justify-content: stretch;
  }
  .scim-actions .btn {
    width: 100%;
  }
}
@media (pointer: coarse) {
  .inline-input {
    font-size: 16px;
  }
}
</style>
