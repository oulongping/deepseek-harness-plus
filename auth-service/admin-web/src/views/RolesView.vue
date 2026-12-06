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

const scopes = [
  { value: 'ALL', label: '全部组织' },
  { value: 'DEPARTMENT', label: '本部门' },
  { value: 'SELF', label: '仅本人' },
]

const matrixPermissions = computed(() => permissions.value)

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

    <div v-if="creating || editing" class="panel mt-12">
      <div class="panel-head">
        <div class="panel-title">{{ editing ? `编辑角色 ${editing.name}` : '新建角色' }}</div>
        <button type="button" class="btn btn-sm" @click="cancel">取消</button>
      </div>
      <div class="panel-body">
        <div class="grid-2">
          <div>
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
          <div>
            <div class="cell-strong" style="margin-bottom: 8px">权限</div>
            <label v-for="permission in permissions" :key="permission.id"
              style="display: flex; align-items: center; gap: 8px; padding: 3px 0; font-size: 12.5px">
              <input v-model="form.permissions" type="checkbox" :value="permission.id" />
              {{ permission.label }}
            </label>
          </div>
        </div>
        <div class="page-actions" style="justify-content: flex-end">
          <button type="button" class="btn btn-primary" :disabled="saving" @click="save">
            {{ saving ? '保存中…' : '保存角色' }}
          </button>
        </div>
      </div>
    </div>

    <div v-if="loading && roles.length === 0" class="card empty">加载中…</div>
    <div v-else class="grid-2 mt-12">
      <div v-for="role in roles" :key="role.name" class="role-card">
        <div class="row" style="display: flex; align-items: center; justify-content: space-between">
          <div>
            <div class="role-name">{{ role.name }}</div>
            <div class="role-count">{{ role.userCount }} 名成员 · {{ scopeLabel(role.dataScope) }}</div>
          </div>
          <span class="tag" :class="role.builtIn ? 'tag-info' : 'tag-ok'">
            {{ role.builtIn ? '内置' : '自定义' }}
          </span>
        </div>
        <div class="role-desc">{{ role.description }}</div>
        <div class="permission-list">
          <span v-for="permission in role.permissions" :key="permission" class="tag">
            {{ permissions.find((entry) => entry.id === permission)?.label ?? permission }}
          </span>
          <span v-if="role.permissions.length === 0" class="tag tag-warn">未授予管理权限</span>
        </div>
        <div v-if="!role.builtIn" class="row" style="display: flex; gap: 8px; margin-top: 10px">
          <button type="button" class="btn btn-sm" @click="startEdit(role)">编辑</button>
          <button type="button" class="btn btn-sm btn-danger" @click="remove(role)">删除</button>
        </div>
      </div>
    </div>

    <div class="panel mt-14">
      <div class="panel-head"><div class="panel-title">权限矩阵</div><span class="tag">功能权限 × 角色</span></div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>功能</th>
              <th v-for="role in roles" :key="role.name">{{ role.name }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="permission in matrixPermissions" :key="permission.id">
              <td class="cell-main">{{ permission.label }}</td>
              <td v-for="role in roles" :key="role.name">
                <span v-if="role.permissions.includes(permission.id)" class="tag tag-ok">允许</span>
                <span v-else class="tag">—</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>
</template>
