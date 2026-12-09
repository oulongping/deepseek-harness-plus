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
  <section class="page">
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

    <article v-if="creating || editing" class="card">
      <header class="card-head">
        <div>
          <div class="card-title">{{ editing ? `编辑角色 ${editing.name}` : '新建角色' }}</div>
        </div>
        <button type="button" class="btn btn-sm" @click="cancel">取消</button>
      </header>
      <div class="card-body">
        <div class="grid-2 editor-grid">
          <div class="form-grid">
            <div class="field">
              <label class="field-label" for="role-name">角色名 <span class="req">*</span></label>
              <input
                id="role-name"
                v-model="form.name"
                class="input mono"
                :disabled="editing !== null"
                placeholder="AUDITOR"
              >
            </div>
            <div class="field">
              <label class="field-label" for="role-scope">数据范围</label>
              <select id="role-scope" v-model="form.dataScope" class="select">
                <option v-for="scope in scopes" :key="scope.value" :value="scope.value">{{ scope.label }}</option>
              </select>
            </div>
            <div class="field span-2">
              <label class="field-label" for="role-description">说明</label>
              <input
                id="role-description"
                v-model="form.description"
                class="input"
                placeholder="只读访问审计与用量"
              >
            </div>
          </div>
          <div class="surface-inset permission-editor">
            <div class="section-title">权限</div>
            <div class="permission-options">
              <label v-for="permission in permissions" :key="permission.id" class="checkbox">
                <input v-model="form.permissions" type="checkbox" :value="permission.id">
                <span>{{ permission.label }}</span>
              </label>
            </div>
          </div>
        </div>
        <div class="row editor-actions">
          <button type="button" class="btn btn-primary" :disabled="saving" @click="save">
            {{ saving ? '保存中…' : '保存角色' }}
          </button>
        </div>
      </div>
    </article>

    <div v-if="loading && roles.length === 0" class="card">
      <div class="loading-row"><span class="spinner" aria-hidden="true"></span>加载中…</div>
    </div>
    <div v-else class="role-grid">
      <article v-for="role in roles" :key="role.name" class="card role-tile">
        <div class="card-body">
          <div class="row-top">
            <div class="grow">
              <div class="card-title" :title="role.name">{{ role.name }}</div>
              <div class="card-sub">{{ role.userCount }} 名成员 · {{ scopeLabel(role.dataScope) }}</div>
            </div>
            <span class="badge" :class="role.builtIn ? 'badge-info' : 'badge-ok'">
              {{ role.builtIn ? '内置' : '自定义' }}
            </span>
          </div>
          <p class="role-desc">{{ role.description || '未设置说明' }}</p>
          <div
            class="row-wrap"
            :title="role.permissions.length > VISIBLE_PERMISSIONS ? allPermissionLabels(role) : undefined"
          >
            <span
              v-for="permission in visiblePermissions(role)"
              :key="permission"
              class="chip"
              :title="permissionLabel(permission)"
            >
              {{ permissionLabel(permission) }}
            </span>
            <span v-if="role.permissions.length === 0" class="badge badge-warn">未授予管理权限</span>
            <span v-else-if="hiddenPermissionCount(role) > 0" class="chip">
              +{{ hiddenPermissionCount(role) }} 项
            </span>
          </div>
          <div v-if="!role.builtIn" class="row role-actions">
            <button type="button" class="btn btn-sm" @click="startEdit(role)">编辑</button>
            <button type="button" class="btn btn-sm btn-danger" @click="remove(role)">删除</button>
          </div>
        </div>
      </article>
    </div>

    <article class="card">
      <header class="card-head">
        <div>
          <div class="card-title">权限矩阵</div>
          <div class="card-sub">功能权限 × 角色</div>
        </div>
      </header>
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
                <span class="badge" :class="groupAccess(role, group.prefixes).tone">
                  {{ groupAccess(role, group.prefixes).label }}
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </article>
  </section>
</template>

<style scoped>
.role-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 16px;
}

.role-tile .card-body {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 10px;
}

.role-desc {
  color: var(--ink-3);
  font-size: 12.5px;
  line-height: 1.6;
  overflow-wrap: anywhere;
}

.role-actions {
  flex-wrap: wrap;
  margin-top: auto;
  padding-top: 4px;
}

.editor-grid {
  align-items: start;
}

.permission-editor {
  min-width: 0;
}

.permission-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 2px 12px;
  max-height: 320px;
  margin-top: 10px;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.editor-actions {
  justify-content: flex-end;
  margin-top: 16px;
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

.matrix-wrap .matrix-table thead th:first-child {
  left: 0;
  z-index: 3;
  background: var(--surface-2);
}

.matrix-wrap .matrix-table tbody td:first-child {
  position: sticky;
  left: 0;
  z-index: 1;
  background: var(--surface);
}

.matrix-wrap .matrix-table tbody tr:hover td:first-child {
  background: var(--surface-hover);
}

.matrix-wrap .matrix-table th:not(:first-child),
.matrix-wrap .matrix-table td:not(:first-child) {
  text-align: center;
  white-space: nowrap;
}

@media (max-width: 1100px) {
  .matrix-wrap .matrix-table {
    display: table;
    min-width: 100%;
  }

  .matrix-wrap .matrix-table thead {
    display: table-header-group;
  }

  .matrix-wrap .matrix-table tbody {
    display: table-row-group;
    padding: 0;
    background: transparent;
  }

  .matrix-wrap .matrix-table tr {
    display: table-row;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
  }

  .matrix-wrap .matrix-table th,
  .matrix-wrap .matrix-table td {
    display: table-cell;
    width: auto;
    padding: 10px 12px;
    border-bottom: 1px solid var(--line);
    text-align: center;
  }

  .matrix-wrap .matrix-table td {
    white-space: nowrap;
  }

  .matrix-wrap .matrix-table td::before {
    display: none;
    content: none;
  }

  .matrix-wrap .matrix-table td:first-child {
    padding-bottom: 10px;
    border-bottom: 1px solid var(--line);
    text-align: left;
  }

  .matrix-wrap .matrix-table td:last-child {
    padding-top: 10px;
  }

  .matrix-wrap .matrix-table tbody tr:hover {
    background: var(--surface-hover);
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
  }
}
</style>
