<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  createRole,
  deleteRole,
  fetchRoleDefinitions,
  updateRole,
  type PermissionDescriptor,
  type RoleDefinition,
} from '../api'

const roles = ref<RoleDefinition[]>([])
const permissions = ref<PermissionDescriptor[]>([])
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const notice = ref('')
const editing = ref<RoleDefinition | null>(null)
const creating = ref(false)
const form = ref({ name: '', description: '', dataScope: 'SELF', permissions: [] as string[] })
const selectedName = ref('')
const detailTab = ref<'permissions' | 'matrix'>('permissions')

const scopes = [
  { value: 'ALL', label: '全部组织' },
  { value: 'DEPARTMENT', label: '本部门' },
  { value: 'SELF', label: '仅本人' },
]

const featureGroups: Array<{ label: string; prefixes: string[] }> = [
  { label: '成员与组织', prefixes: ['org', 'roles'] },
  { label: '客户端与更新', prefixes: ['clients', 'updates'] },
  { label: '插件市场', prefixes: ['plugins'] },
  { label: '模型配置', prefixes: ['models'] },
  { label: '额度与计费', prefixes: ['quota'] },
  { label: '审计与用量', prefixes: ['audit', 'usage'] },
  { label: '系统设置', prefixes: ['settings'] },
]

const selectedRole = computed(
  () => roles.value.find((role) => role.name === selectedName.value) ?? roles.value[0] ?? null,
)

const builtInCount = computed(() => roles.value.filter((role) => role.builtIn).length)

function permissionLabel(permissionId: string): string {
  return permissions.value.find((entry) => entry.id === permissionId)?.label ?? permissionId
}

function groupPermissions(prefixes: string[]): PermissionDescriptor[] {
  return permissions.value.filter((permission) =>
    prefixes.some((prefix) => permission.id === prefix || permission.id.startsWith(`${prefix}.`)),
  )
}

function groupAccess(role: RoleDefinition, prefixes: string[]): { label: string; tone: string } {
  const canWrite = prefixes.some((prefix) => role.permissions.includes(`${prefix}.write`))
  if (canWrite) return { label: '管理', tone: 'badge-ok' }
  const canRead = prefixes.some((prefix) => role.permissions.includes(`${prefix}.read`))
  if (canRead) return { label: '只读', tone: '' }
  return { label: '—', tone: '' }
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const response = await fetchRoleDefinitions()
    roles.value = response.roles
    permissions.value = response.permissions
    if (!selectedName.value || !response.roles.some((role) => role.name === selectedName.value)) {
      selectedName.value = response.roles[0]?.name ?? ''
    }
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    loading.value = false
  }
}

function startCreate(): void {
  creating.value = true
  editing.value = null
  form.value = { name: '', description: '', dataScope: 'SELF', permissions: [] }
}

function startEdit(role: RoleDefinition): void {
  creating.value = false
  editing.value = role
  form.value = {
    name: role.name,
    description: role.description,
    dataScope: role.dataScope,
    permissions: [...role.permissions],
  }
}

function cancel(): void {
  creating.value = false
  editing.value = null
}

async function save(): Promise<void> {
  saving.value = true
  error.value = ''
  notice.value = ''
  try {
    const input = {
      name: form.value.name.trim().toUpperCase(),
      description: form.value.description,
      dataScope: form.value.dataScope,
      permissions: [...form.value.permissions],
    }
    if (editing.value) {
      await updateRole(editing.value.id, input)
      notice.value = `已更新角色 ${editing.value.name}`
    } else {
      await createRole(input)
      selectedName.value = input.name
      notice.value = `已创建角色 ${input.name}`
    }
    cancel()
    await load()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    saving.value = false
  }
}

async function remove(role: RoleDefinition): Promise<void> {
  if (!window.confirm(`删除角色 ${role.name}？已分配该角色的成员会失去它。`)) return
  error.value = ''
  notice.value = ''
  try {
    await deleteRole(role.id)
    notice.value = `已删除角色 ${role.name}`
    await load()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  }
}

function scopeLabel(value: string): string {
  return scopes.find((scope) => scope.value === value)?.label ?? value
}

onMounted(load)
</script>

<template>
  <section class="page">
    <div class="page-head">
      <div>
        <h1 class="page-title">角色与权限</h1>
        <p class="page-sub">RBAC + 数据范围。角色决定“能做什么”，数据范围决定“能看哪些组织”。成员角色在“用户管理”中分配。</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn" :disabled="loading" @click="load">
          <svg class="i"><use href="#i-refresh" /></svg>
          刷新
        </button>
        <button type="button" class="btn btn-primary" @click="startCreate">
          <svg class="i"><use href="#i-plus" /></svg>
          新建角色
        </button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="notice" class="alert alert-success" role="status">{{ notice }}</div>

    <div v-if="loading && roles.length === 0" class="card">
      <div class="loading-row"><span class="spinner" aria-hidden="true"></span>加载中…</div>
    </div>

    <div v-else class="split wide-left">
      <aside class="card">
        <header class="card-head">
          <div>
            <div class="card-title">角色</div>
            <div class="card-sub">{{ roles.length }} 个角色 · {{ builtInCount }} 个内置</div>
          </div>
        </header>
        <div class="role-list">
          <button
            v-for="role in roles"
            :key="role.name"
            type="button"
            class="role-item"
            :class="{ active: selectedRole?.name === role.name }"
            @click="selectedName = role.name"
          >
            <span class="role-item-top">
              <span class="role-item-name">{{ role.name }}</span>
              <span class="badge" :class="role.builtIn ? 'badge-info' : 'badge-ok'">
                {{ role.builtIn ? '内置' : '自定义' }}
              </span>
            </span>
            <span class="role-item-meta">
              {{ role.description || '未设置说明' }} · {{ scopeLabel(role.dataScope) }} · {{ role.userCount }} 名成员
            </span>
          </button>
        </div>
        <div class="card-foot">
          <span>数据范围决定可见部门</span>
        </div>
      </aside>

      <article v-if="selectedRole" class="card role-detail">
        <div class="role-detail-head">
          <div class="grow">
            <div class="role-name">
              {{ selectedRole.name }}
              <span class="badge" :class="selectedRole.builtIn ? 'badge-info' : 'badge-ok'">
                {{ selectedRole.builtIn ? '内置' : '自定义' }}
              </span>
            </div>
            <p class="role-desc">{{ selectedRole.description || '未设置说明' }}</p>
            <div class="role-meta-row">
              <div class="role-meta-item">
                <span class="role-meta-label">成员数</span>
                <span class="role-meta-value">{{ selectedRole.userCount }} 人</span>
              </div>
              <div class="role-meta-item">
                <span class="role-meta-label">数据范围</span>
                <span class="role-meta-value">{{ scopeLabel(selectedRole.dataScope) }}</span>
              </div>
              <div class="role-meta-item">
                <span class="role-meta-label">已授予权限</span>
                <span class="role-meta-value">{{ selectedRole.permissions.length }} 项</span>
              </div>
            </div>
          </div>
          <div v-if="!selectedRole.builtIn" class="row-wrap">
            <button type="button" class="btn btn-sm" @click="startEdit(selectedRole)">编辑</button>
            <button type="button" class="btn btn-sm btn-danger" @click="remove(selectedRole)">删除</button>
          </div>
        </div>

        <div class="tabs" role="tablist" aria-label="角色详情">
          <button
            type="button"
            class="tab"
            :class="{ active: detailTab === 'permissions' }"
            @click="detailTab = 'permissions'"
          >权限明细</button>
          <button
            type="button"
            class="tab"
            :class="{ active: detailTab === 'matrix' }"
            @click="detailTab = 'matrix'"
          >权限矩阵</button>
        </div>

        <template v-if="detailTab === 'permissions'">
          <div v-if="selectedRole.permissions.length === 0" class="empty">
            <span class="empty-title">未授予管理权限</span>
            <span class="empty-sub">该角色仅能使用基础功能；可在编辑中勾选权限。</span>
          </div>
          <div v-else class="perm-groups">
            <section v-for="group in featureGroups" :key="group.label" class="perm-group">
              <div class="perm-group-title">
                {{ group.label }}
                <span class="tiny muted">{{ groupAccess(selectedRole, group.prefixes).label }}</span>
              </div>
              <div class="perm-grid">
                <span
                  v-for="permission in groupPermissions(group.prefixes)"
                  :key="permission.id"
                  class="perm-item"
                  :class="{ granted: selectedRole.permissions.includes(permission.id) }"
                >
                  <span class="perm-mark">
                    <svg v-if="selectedRole.permissions.includes(permission.id)" class="i"><use href="#i-check" /></svg>
                  </span>
                  <span class="grow truncate">{{ permissionLabel(permission.id) }}</span>
                </span>
              </div>
            </section>
          </div>
        </template>

        <div v-else class="table-wrap matrix-wrap">
          <table v-table-labels class="matrix-table">
            <thead>
              <tr>
                <th>功能</th>
                <th v-for="role in roles" :key="role.name">{{ role.name }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="group in featureGroups" :key="group.label">
                <td class="cell-main">{{ group.label }}</td>
                <td v-for="role in roles" :key="role.name">
                  <span class="badge" :class="groupAccess(role, group.prefixes).tone">
                    {{ groupAccess(role, group.prefixes).label }}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </article>
    </div>

    <template v-if="creating || editing">
      <div class="drawer-backdrop" @click="cancel"></div>
      <aside class="drawer wide" role="dialog" aria-modal="true" aria-label="角色编辑">
        <div class="drawer-form">
          <header class="drawer-head">
            <div>
              <div class="drawer-title">{{ editing ? `编辑角色 ${editing.name}` : '新建角色' }}</div>
              <div class="drawer-sub">定义角色可执行的管理操作与数据范围</div>
            </div>
            <button type="button" class="modal-close" aria-label="关闭" @click="cancel">×</button>
          </header>
          <div class="drawer-body">
            <div class="form-grid">
              <div class="field">
                <label class="field-label" for="role-name">角色名 <span class="req">*</span></label>
                <input
                  id="role-name"
                  v-model="form.name"
                  class="input mono"
                  :disabled="editing !== null"
                  placeholder="AUDITOR"
                />
              </div>
              <div class="field">
                <label class="field-label" for="role-scope">数据范围</label>
                <select id="role-scope" v-model="form.dataScope" class="select">
                  <option v-for="scope in scopes" :key="scope.value" :value="scope.value">{{ scope.label }}</option>
                </select>
              </div>
              <div class="field span-2">
                <label class="field-label" for="role-description">说明</label>
                <input id="role-description" v-model="form.description" class="input" placeholder="只读访问审计与用量" />
              </div>
            </div>
            <div class="surface-inset permission-editor">
              <div class="sec-title">权限</div>
              <div class="permission-options">
                <label v-for="permission in permissions" :key="permission.id" class="checkbox">
                  <input v-model="form.permissions" type="checkbox" :value="permission.id" />
                  <span>{{ permission.label }}</span>
                </label>
              </div>
            </div>
          </div>
          <footer class="drawer-foot">
            <button type="button" class="btn" @click="cancel">取消</button>
            <button type="button" class="btn btn-primary" :disabled="saving" @click="save">
              {{ saving ? '保存中…' : '保存角色' }}
            </button>
          </footer>
        </div>
      </aside>
    </template>
  </section>
</template>

<style scoped>
.drawer-form {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
}

.role-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px;
}

.role-item {
  display: flex;
  flex-direction: column;
  gap: 3px;
  width: 100%;
  padding: 9px 10px;
  border: 1px solid transparent;
  border-radius: 10px;
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: background 0.12s, border-color 0.12s;
}

.role-item:hover {
  background: var(--surface-2);
}

.role-item.active {
  border-color: var(--brand-line);
  background: var(--brand-soft);
}

.role-item-top {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.role-item-name {
  overflow: hidden;
  font-size: 12.5px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.role-item-meta {
  overflow: hidden;
  color: var(--ink-3);
  font-size: 11.5px;
  line-height: 1.5;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.role-detail-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px 16px;
  padding: 16px 18px;
}

.role-name {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  font-family: var(--font-mono);
  font-size: 15px;
  font-weight: 650;
  letter-spacing: -0.01em;
}

.role-desc {
  max-width: 72ch;
  margin-top: 5px;
  color: var(--ink-3);
  font-size: 12.5px;
  line-height: 1.6;
}

.role-meta-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 22px;
  margin-top: 14px;
  padding-top: 13px;
  border-top: 1px solid var(--line);
}

.role-meta-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.role-meta-label {
  color: var(--ink-3);
  font-size: 11px;
}

.role-meta-value {
  font-size: 12.5px;
  font-weight: 600;
}

.perm-group {
  padding: 13px 18px;
  border-bottom: 1px solid var(--line);
}

.perm-group:last-child {
  border-bottom: 0;
}

.perm-group-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 5px;
  font-size: 12px;
  font-weight: 600;
}

.perm-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 2px 10px;
}

.perm-item {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  padding: 4px 0;
  color: var(--ink-3);
  font-size: 12px;
}

.perm-item.granted {
  color: var(--ink);
}

.perm-mark {
  display: grid;
  place-items: center;
  width: 17px;
  height: 17px;
  flex: 0 0 auto;
  border: 1px solid var(--line-2);
  border-radius: 5px;
  color: transparent;
}

.perm-item.granted .perm-mark {
  border-color: var(--brand-line);
  background: var(--brand-soft);
  color: var(--brand);
}

.perm-mark svg {
  width: 11px;
  height: 11px;
  stroke-width: 2.4;
}

.permission-editor {
  min-width: 0;
}

.permission-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 2px 8px;
  max-height: 320px;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.matrix-wrap .matrix-table {
  width: max-content;
  min-width: 100%;
}

.matrix-wrap .matrix-table th:first-child,
.matrix-wrap .matrix-table td:first-child {
  min-width: 150px;
  border-right: 1px solid var(--line);
  text-align: left;
}

.matrix-wrap .matrix-table th:not(:first-child),
.matrix-wrap .matrix-table td:not(:first-child) {
  text-align: center;
  white-space: nowrap;
}

@media (max-width: 760px) {
  .perm-grid,
  .permission-options {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
