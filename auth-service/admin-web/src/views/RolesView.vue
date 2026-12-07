<script setup lang="ts">
import { onMounted, ref } from 'vue'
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

function permissionLabel(permissionId: string): string {
  return permissions.value.find((entry) => entry.id === permissionId)?.label ?? permissionId
}

const VISIBLE_PERMISSIONS = 5

function visiblePermissions(role: RoleDefinition): string[] {
  return role.permissions.slice(0, VISIBLE_PERMISSIONS)
}

function hiddenPermissionCount(role: RoleDefinition): number {
  return Math.max(0, role.permissions.length - VISIBLE_PERMISSIONS)
}

function allPermissionLabels(role: RoleDefinition): string {
  return role.permissions.map((permission) => permissionLabel(permission)).join('、')
}

function groupAccess(role: RoleDefinition, prefixes: string[]): { label: string; tone: string } {
  const canWrite = prefixes.some((prefix) => role.permissions.includes(`${prefix}.write`))
  if (canWrite) return { label: '管理', tone: 'tag-ok' }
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
  <section>
    <div class="page-head">
      <div>
        <h1 class="page-title">角色与权限</h1>
        <p class="page-sub">RBAC + 数据范围。角色决定“能做什么”，数据范围决定“能看哪些组织”。成员角色在“账号管理”中分配。</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn" :disabled="loading" @click="load">刷新</button>
        <button type="button" class="btn btn-primary" @click="startCreate">新建角色</button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="notice" class="alert alert-success" role="status">{{ notice }}</div>

    <div v-if="creating || editing" class="panel role-editor mt-12">
      <div class="panel-head">
        <div class="panel-title">{{ editing ? `编辑角色 ${editing.name}` : '新建角色' }}</div>
        <button type="button" class="btn btn-sm" @click="cancel">取消</button>
      </div>
      <div class="panel-body">
        <div class="grid-2 editor-grid">
          <div class="editor-fields">
            <div class="form-row">
              <label>角色名</label>
              <input v-model="form.name" :disabled="editing !== null" placeholder="AUDITOR" class="mono" />
            </div>
            <div class="form-row">
              <label>数据范围</label>
              <select v-model="form.dataScope">
                <option v-for="scope in scopes" :key="scope.value" :value="scope.value">{{ scope.label }}</option>
              </select>
            </div>
            <div class="form-row">
              <label>说明</label>
              <input v-model="form.description" placeholder="只读访问审计与用量" />
            </div>
          </div>
          <div class="permission-editor">
            <div class="cell-strong permission-editor-title">权限</div>
            <div class="permission-options">
              <label v-for="permission in permissions" :key="permission.id" class="permission-option">
                <input v-model="form.permissions" type="checkbox" :value="permission.id" />
                <span>{{ permission.label }}</span>
              </label>
            </div>
          </div>
        </div>
        <div class="page-actions editor-actions">
          <button type="button" class="btn btn-primary" :disabled="saving" @click="save">
            {{ saving ? '保存中…' : '保存角色' }}
          </button>
        </div>
      </div>
    </div>

    <div v-if="loading && roles.length === 0" class="card empty">加载中…</div>
    <div v-else class="role-grid mt-12">
      <div v-for="role in roles" :key="role.name" class="role-card">
        <div class="row role-card-head">
          <div class="role-heading">
            <div class="role-name" :title="role.name">{{ role.name }}</div>
            <div class="role-count">{{ role.userCount }} 名成员 · {{ scopeLabel(role.dataScope) }}</div>
          </div>
          <span class="tag" :class="role.builtIn ? 'tag-info' : 'tag-ok'">
            {{ role.builtIn ? '内置' : '自定义' }}
          </span>
        </div>
        <div class="role-desc">{{ role.description || '未设置说明' }}</div>
        <div
          class="permission-list"
          :title="role.permissions.length > VISIBLE_PERMISSIONS ? allPermissionLabels(role) : undefined"
        >
          <span
            v-for="permission in visiblePermissions(role)"
            :key="permission"
            class="tag"
            :title="permissionLabel(permission)"
          >
            {{ permissionLabel(permission) }}
          </span>
          <span v-if="role.permissions.length === 0" class="tag tag-warn">未授予管理权限</span>
          <span v-else-if="hiddenPermissionCount(role) > 0" class="tag">
            +{{ hiddenPermissionCount(role) }} 项
          </span>
        </div>
        <div v-if="!role.builtIn" class="row role-actions">
          <button type="button" class="btn btn-sm" @click="startEdit(role)">编辑</button>
          <button type="button" class="btn btn-sm btn-danger" @click="remove(role)">删除</button>
        </div>
      </div>
    </div>

    <div class="panel mt-12 matrix-panel">
      <div class="panel-head"><div class="panel-title">权限矩阵</div><span class="tag">功能权限 × 角色</span></div>
      <div class="table-wrap matrix-wrap">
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
                <span class="tag" :class="groupAccess(role, group.prefixes).tone">
                  {{ groupAccess(role, group.prefixes).label }}
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>
</template>

<style scoped>
.page-head > :first-child,
.panel-title,
.role-heading {
  min-width: 0;
}
.page-head > :first-child,
.panel-title {
  overflow-wrap: anywhere;
}
.panel-head {
  flex-wrap: wrap;
}
.role-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}
.role-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.role-card-head {
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}
.role-name,
.role-desc {
  overflow-wrap: anywhere;
}
.role-count {
  line-height: 1.5;
}
.role-card .permission-list {
  align-content: flex-start;
}
.permission-list .tag {
  max-width: 100%;
  line-height: 1.45;
  white-space: normal;
  overflow-wrap: anywhere;
}
.role-actions {
  flex-wrap: wrap;
  margin-top: auto;
  padding-top: 12px;
}
.editor-grid {
  align-items: start;
}
.editor-fields,
.permission-editor {
  min-width: 0;
}
.editor-fields .form-row input,
.editor-fields .form-row select {
  min-width: 0;
}
.permission-editor {
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface-muted);
}
.permission-editor-title {
  margin-bottom: 8px;
}
.permission-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 2px 12px;
  max-height: 320px;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.permission-option {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
  padding: 6px 0;
  font-size: 12.5px;
  line-height: 1.5;
  cursor: pointer;
}
.permission-option input {
  flex: 0 0 auto;
  width: 16px;
  height: 16px;
  margin: 2px 0 0;
  accent-color: var(--primary);
}
.permission-option span {
  min-width: 0;
  overflow-wrap: anywhere;
}
.editor-actions {
  justify-content: flex-end;
  margin-top: 14px;
}
.matrix-wrap {
  overscroll-behavior-x: contain;
}
.matrix-panel .matrix-table {
  width: max-content;
  min-width: 100%;
}
.matrix-panel .matrix-table th:first-child,
.matrix-panel .matrix-table td:first-child {
  min-width: 150px;
  border-right: 1px solid var(--border);
  text-align: left;
}
.matrix-panel .matrix-table th:first-child {
  left: 0;
  z-index: 3;
  background: var(--surface-muted);
}
.matrix-panel .matrix-table td:first-child {
  position: sticky;
  left: 0;
  z-index: 1;
  background: var(--surface);
}
.matrix-panel .matrix-table tbody tr:hover td:first-child {
  background: var(--primary-tint);
}
.matrix-panel .matrix-table th:not(:first-child),
.matrix-panel .matrix-table td:not(:first-child) {
  text-align: center;
  white-space: nowrap;
}
@media (max-width: 1100px) {
  .role-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .matrix-panel .matrix-table {
    display: table;
    min-width: 100%;
  }
  .matrix-panel .matrix-table thead {
    display: table-header-group;
  }
  .matrix-panel .matrix-table tbody {
    display: table-row-group;
    padding: 0;
    background: transparent;
  }
  .matrix-panel .matrix-table tr {
    display: table-row;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: transparent;
  }
  .matrix-panel .matrix-table th,
  .matrix-panel .matrix-table td {
    display: table-cell;
    width: auto;
    padding: 10px 12px;
    border-bottom: 1px solid var(--border);
    text-align: center;
  }
  .matrix-panel .matrix-table td {
    white-space: nowrap;
  }
  .matrix-panel .matrix-table td::before {
    display: none;
    content: none;
  }
  .matrix-panel .matrix-table td:first-child {
    padding-bottom: 10px;
    border-bottom: 1px solid var(--border);
  }
  .matrix-panel .matrix-table td:last-child {
    padding-top: 10px;
  }
  .matrix-panel .matrix-table tbody tr:hover {
    background: var(--primary-tint);
  }
}
@media (max-width: 760px) {
  .role-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .page-actions {
    width: 100%;
  }
  .page-actions .btn {
    flex: 1 1 auto;
  }
}
@media (max-width: 560px) {
  .permission-options {
    grid-template-columns: minmax(0, 1fr);
  }
  .editor-actions {
    justify-content: stretch;
  }
  .editor-actions .btn {
    width: 100%;
  }
  .role-actions .btn {
    flex: 1 1 auto;
    min-height: 34px;
  }
}
@media (pointer: coarse) {
  .permission-option input {
    width: 18px;
    height: 18px;
  }
}
</style>
