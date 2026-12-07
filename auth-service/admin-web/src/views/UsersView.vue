<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import {
  createUser,
  deleteUser,
  fetchRoleDefinitions,
  listUsers,
  resetPassword,
  revokeSessions,
  updateUser,
  type RoleDefinition,
  type User,
} from '../api'

const PAGE_SIZE = 20

const items = ref<User[]>([])
const total = ref(0)
const route = useRoute()
const page = ref(0)
const query = ref(typeof route.query.q === 'string' ? route.query.q : '')
const loading = ref(false)
const error = ref('')
const notice = ref('')
const roleOptions = ref<RoleDefinition[]>([])

const showCreate = ref(false)
const createBusy = ref(false)
const createError = ref('')
const createForm = reactive({
  username: '',
  displayName: '',
  email: '',
  password: '',
  roles: ['USER'] as string[],
  dshInstance: '',
  hostUrl: '',
})

const editing = ref<User | null>(null)
const editBusy = ref(false)
const editError = ref('')
const editForm = reactive({
  displayName: '',
  email: '',
  roles: [] as string[],
  dshInstance: '',
  hostUrl: '',
  active: true,
})

const resetTarget = ref<User | null>(null)
const resetValue = ref('')
const resetBusy = ref(false)
const resetError = ref('')

const pageCount = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)))

function messageOf(failure: unknown): string {
  return failure instanceof Error ? failure.message : String(failure)
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const result = await listUsers(query.value.trim(), page.value, PAGE_SIZE)
    items.value = result.items
    total.value = result.total
    roleOptions.value = (await fetchRoleDefinitions()).roles
  } catch (failure) {
    error.value = messageOf(failure)
  } finally {
    loading.value = false
  }
}

async function search(): Promise<void> {
  page.value = 0
  await load()
}

async function clearSearch(): Promise<void> {
  query.value = ''
  await search()
}

function changePage(delta: number): void {
  const next = page.value + delta
  if (next < 0 || next >= pageCount.value) {
    return
  }
  page.value = next
  void load()
}

function openCreate(): void {
  createForm.username = ''
  createForm.displayName = ''
  createForm.email = ''
  createForm.password = ''
  createForm.roles = ['USER']
  createForm.dshInstance = ''
  createForm.hostUrl = ''
  createError.value = ''
  showCreate.value = true
}

async function submitCreate(): Promise<void> {
  createBusy.value = true
  createError.value = ''
  try {
    const username = createForm.username.trim()
    await createUser({
      username,
      password: createForm.password,
      displayName: createForm.displayName.trim(),
      email: createForm.email.trim() || null,
      roles: createForm.roles,
      dshInstance: createForm.dshInstance.trim() || null,
      hostUrl: createForm.hostUrl.trim() || null,
    })
    showCreate.value = false
    notice.value = `用户 ${username.toLowerCase()} 已创建`
    page.value = 0
    await load()
  } catch (failure) {
    createError.value = messageOf(failure)
  } finally {
    createBusy.value = false
  }
}

function openEdit(user: User): void {
  editing.value = user
  editForm.displayName = user.displayName
  editForm.email = user.email ?? ''
  editForm.roles = [...user.roles]
  editForm.dshInstance = user.dshInstance ?? ''
  editForm.hostUrl = user.hostUrl ?? ''
  editForm.active = user.status === 'ACTIVE'
  editError.value = ''
}

async function submitEdit(): Promise<void> {
  const target = editing.value
  if (!target) {
    return
  }
  editBusy.value = true
  editError.value = ''
  try {
    await updateUser(target.id, {
      displayName: editForm.displayName.trim(),
      email: editForm.email.trim(),
      roles: editForm.roles,
      dshInstance: editForm.dshInstance.trim(),
      hostUrl: editForm.hostUrl.trim(),
      status: editForm.active ? 'ACTIVE' : 'DISABLED',
    })
    editing.value = null
    notice.value = `用户 ${target.username} 已更新`
    await load()
  } catch (failure) {
    editError.value = messageOf(failure)
  } finally {
    editBusy.value = false
  }
}

async function toggleStatus(user: User): Promise<void> {
  const next = user.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE'
  if (next === 'DISABLED' && !window.confirm(`确定禁用用户 ${user.username}？其刷新令牌将被撤销。`)) {
    return
  }
  error.value = ''
  try {
    await updateUser(user.id, { status: next })
    notice.value = next === 'DISABLED' ? `用户 ${user.username} 已禁用` : `用户 ${user.username} 已启用`
    await load()
  } catch (failure) {
    error.value = messageOf(failure)
  }
}

function openReset(user: User): void {
  resetTarget.value = user
  resetValue.value = ''
  resetError.value = ''
}

async function submitReset(): Promise<void> {
  const target = resetTarget.value
  if (!target) {
    return
  }
  resetBusy.value = true
  resetError.value = ''
  try {
    await resetPassword(target.id, resetValue.value)
    resetTarget.value = null
    notice.value = `已重置 ${target.username} 的密码，并撤销其刷新令牌`
  } catch (failure) {
    resetError.value = messageOf(failure)
  } finally {
    resetBusy.value = false
  }
}

async function revoke(target: User): Promise<void> {
  if (!window.confirm(`确定撤销 ${target.username} 的全部刷新令牌与授权？`)) {
    return
  }
  editError.value = ''
  try {
    await revokeSessions(target.id)
    notice.value = `已撤销 ${target.username} 的刷新令牌`
  } catch (failure) {
    editError.value = messageOf(failure)
  }
}

async function remove(user: User): Promise<void> {
  if (!window.confirm(`确定删除用户 ${user.username}？该操作不可撤销。`)) {
    return
  }
  error.value = ''
  try {
    await deleteUser(user.id)
    notice.value = `用户 ${user.username} 已删除`
    if (items.value.length === 1 && page.value > 0) {
      page.value -= 1
    }
    await load()
  } catch (failure) {
    error.value = messageOf(failure)
  }
}

onMounted(load)
</script>

<template>
  <section>
    <div class="page-head">
      <div>
        <h1 class="page-title">用户管理</h1>
        <p class="page-sub">管理本地账号、角色以及每个用户绑定的 DSH 实例。</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn btn-primary" @click="openCreate">新建用户</button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="notice" class="alert alert-success" role="status">{{ notice }}</div>

    <div class="filter-bar">
      <input
        v-model="query"
        placeholder="搜索用户名或显示名"
        aria-label="搜索用户"
        @keyup.enter="search"
      >
      <button type="button" class="btn btn-sm" @click="search">搜索</button>
      <button type="button" class="btn btn-sm" @click="clearSearch">清空</button>
      <span class="filter-count">共 {{ total }} 个用户</span>
    </div>

    <div class="panel">
      <div class="table-wrap">
        <table v-table-labels class="users-table">
          <thead>
            <tr>
              <th>用户</th>
              <th>邮箱</th>
              <th>角色</th>
              <th>DSH 实例</th>
              <th>状态</th>
              <th>创建时间</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="loading">
              <td colspan="7" class="empty">加载中…</td>
            </tr>
            <tr v-else-if="items.length === 0">
              <td colspan="7" class="empty">暂无用户</td>
            </tr>
            <tr v-for="user in items" :key="user.id">
              <td class="cell-main">
                <div class="user-cell">
                  <span class="user-avatar" aria-hidden="true">
                    {{ (user.displayName || user.username).slice(0, 1).toUpperCase() }}
                  </span>
                  <span class="user-identity">
                    <span class="cell-strong">{{ user.username }}</span>
                    <span class="cell-muted">{{ user.displayName }}</span>
                  </span>
                </div>
              </td>
              <td class="cell-muted break-text">{{ user.email ?? '—' }}</td>
              <td>
                <div class="role-list">
                  <span
                    v-for="role in user.roles"
                    :key="role"
                    class="tag"
                    :class="role === 'ADMIN' ? 'tag-info' : ''"
                  >{{ role }}</span>
                </div>
              </td>
              <td class="instance-cell">
                <div class="cell-stack">
                  <div v-if="user.dshInstance" class="cell-mono break-text">{{ user.dshInstance }}</div>
                  <div v-else class="cell-muted">未绑定</div>
                  <div v-if="user.hostUrl" class="cell-muted break-text">{{ user.hostUrl }}</div>
                </div>
              </td>
              <td>
                <span
                  class="tag"
                  :class="user.status === 'ACTIVE' ? 'tag-ok' : 'tag-bad'"
                >{{ user.status === 'ACTIVE' ? '启用' : '禁用' }}</span>
              </td>
              <td class="cell-muted break-text">{{ new Date(user.createdAt).toLocaleString('zh-CN') }}</td>
              <td class="row-action-cell">
                <div class="actions user-actions">
                  <button type="button" class="btn-link" @click="openEdit(user)">编辑</button>
                  <button type="button" class="btn-link" @click="openReset(user)">重置密码</button>
                  <button type="button" class="btn-link" @click="toggleStatus(user)">
                    {{ user.status === 'ACTIVE' ? '禁用' : '启用' }}
                  </button>
                  <button type="button" class="btn-link danger" @click="remove(user)">删除</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="pagination">
        <span>第 {{ page + 1 }} / {{ pageCount }} 页</span>
        <div class="pagination-actions">
          <button type="button" class="btn btn-sm" :disabled="page === 0" @click="changePage(-1)">
            上一页
          </button>
          <button
            type="button"
            class="btn btn-sm"
            :disabled="page + 1 >= pageCount"
            @click="changePage(1)"
          >
            下一页
          </button>
        </div>
      </div>
    </div>

    <div v-if="showCreate" class="modal-backdrop" @click.self="showCreate = false">
      <form class="modal" @submit.prevent="submitCreate">
        <header class="modal-header">
          <h2>新建用户</h2>
          <button type="button" class="modal-close" aria-label="关闭" @click="showCreate = false">×</button>
        </header>
        <div class="modal-body">
          <div v-if="createError" class="alert alert-error" role="alert">{{ createError }}</div>
          <div class="form-grid">
            <div class="field">
              <label for="create-username">用户名</label>
              <input id="create-username" v-model="createForm.username" required autocomplete="off">
              <span class="hint">3-64 位字母、数字或 . _ -，将以小写保存</span>
            </div>
            <div class="field">
              <label for="create-display-name">显示名</label>
              <input id="create-display-name" v-model="createForm.displayName" required>
            </div>
            <div class="field">
              <label for="create-email">邮箱</label>
              <input id="create-email" v-model="createForm.email" type="email" autocomplete="off">
            </div>
            <div class="field">
              <label for="create-password">初始密码</label>
              <input
                id="create-password"
                v-model="createForm.password"
                type="password"
                minlength="8"
                required
                autocomplete="new-password"
              >
            </div>
            <div class="field span-2">
              <label for="create-instance">DSH 实例标识</label>
              <input
                id="create-instance"
                v-model="createForm.dshInstance"
                placeholder="dsh:instance-alice"
                autocomplete="off"
              >
              <span class="hint">必须与 DSH Host 配置的 audience 完全一致；留空表示暂不绑定</span>
            </div>
            <div class="field span-2">
              <label for="create-host">DSH Host URL</label>
              <input
                id="create-host"
                v-model="createForm.hostUrl"
                placeholder="https://dsh-alice.example.com"
                autocomplete="off"
              >
            </div>
            <div class="field span-2">
              <label>角色</label>
              <div class="role-options">
                <label v-for="role in roleOptions" :key="role.name" class="checkbox role-option">
                  <input v-model="createForm.roles" type="checkbox" :value="role.name">
                  <span class="role-name">{{ role.name }}</span>
                  <span class="cell-muted role-description">{{ role.description }}</span>
                </label>
              </div>
            </div>
          </div>
        </div>
        <footer class="modal-footer">
          <button type="button" class="btn" @click="showCreate = false">取消</button>
          <button type="submit" class="btn btn-primary" :disabled="createBusy">
            {{ createBusy ? '创建中…' : '创建用户' }}
          </button>
        </footer>
      </form>
    </div>

    <div v-if="editing" class="modal-backdrop" @click.self="editing = null">
      <form class="modal" @submit.prevent="submitEdit">
        <header class="modal-header">
          <h2>编辑用户 · {{ editing.username }}</h2>
          <button type="button" class="modal-close" aria-label="关闭" @click="editing = null">×</button>
        </header>
        <div class="modal-body">
          <div v-if="editError" class="alert alert-error" role="alert">{{ editError }}</div>
          <dl class="readonly-grid">
            <dt>主体标识</dt>
            <dd class="cell-mono">{{ editing.id }}</dd>
            <dt>创建时间</dt>
            <dd>{{ new Date(editing.createdAt).toLocaleString('zh-CN') }}</dd>
          </dl>
          <div class="form-grid">
            <div class="field">
              <label for="edit-display-name">显示名</label>
              <input id="edit-display-name" v-model="editForm.displayName" required>
            </div>
            <div class="field">
              <label for="edit-email">邮箱</label>
              <input id="edit-email" v-model="editForm.email" type="email">
            </div>
            <div class="field span-2">
              <label for="edit-instance">DSH 实例标识</label>
              <input
                id="edit-instance"
                v-model="editForm.dshInstance"
                placeholder="dsh:instance-alice"
              >
            </div>
            <div class="field span-2">
              <label for="edit-host">DSH Host URL</label>
              <input id="edit-host" v-model="editForm.hostUrl" placeholder="https://dsh-alice.example.com">
            </div>
            <div class="field span-2">
              <label>角色</label>
              <div class="role-options">
                <label v-for="role in roleOptions" :key="role.name" class="checkbox role-option">
                  <input v-model="editForm.roles" type="checkbox" :value="role.name">
                  <span class="role-name">{{ role.name }}</span>
                </label>
              </div>
            </div>
            <label class="checkbox">
              <input v-model="editForm.active" type="checkbox">
              账号启用
            </label>
          </div>
        </div>
        <footer class="modal-footer edit-user-footer">
          <button type="button" class="btn btn-danger" @click="revoke(editing)">撤销会话</button>
          <div class="toolbar-spacer"></div>
          <button type="button" class="btn" @click="editing = null">取消</button>
          <button type="submit" class="btn btn-primary" :disabled="editBusy">
            {{ editBusy ? '保存中…' : '保存' }}
          </button>
        </footer>
      </form>
    </div>

    <div v-if="resetTarget" class="modal-backdrop" @click.self="resetTarget = null">
      <form class="modal" @submit.prevent="submitReset">
        <header class="modal-header">
          <h2>重置密码 · {{ resetTarget.username }}</h2>
          <button type="button" class="modal-close" aria-label="关闭" @click="resetTarget = null">×</button>
        </header>
        <div class="modal-body">
          <div v-if="resetError" class="alert alert-error" role="alert">{{ resetError }}</div>
          <p class="cell-muted" style="margin: 0">
            重置密码会同时撤销该用户的所有刷新令牌与授权，已签发的访问令牌将在到期后失效。
          </p>
          <div class="field">
            <label for="reset-password">新密码</label>
            <input
              id="reset-password"
              v-model="resetValue"
              type="password"
              minlength="8"
              required
              autocomplete="new-password"
            >
          </div>
        </div>
        <footer class="modal-footer">
          <button type="button" class="btn" @click="resetTarget = null">取消</button>
          <button type="submit" class="btn btn-primary" :disabled="resetBusy">
            {{ resetBusy ? '提交中…' : '重置密码' }}
          </button>
        </footer>
      </form>
    </div>
  </section>
</template>

<style scoped>
.filter-bar .btn {
  min-height: 33px;
}

.user-cell {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.user-avatar {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  flex: 0 0 auto;
  border-radius: 9px;
  background: var(--primary-soft);
  color: var(--primary);
  font-size: 12px;
  font-weight: 500;
}

.user-identity {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  line-height: 1.35;
}

.user-identity > span,
.break-text {
  min-width: 0;
  overflow-wrap: anywhere;
}

.cell-stack {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.instance-cell {
  max-width: 250px;
}

.role-list {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.role-list .tag {
  max-width: 100%;
  white-space: normal;
  overflow-wrap: anywhere;
}

.role-options {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 8px 16px;
  padding-top: 4px;
}

.role-option {
  align-items: flex-start;
  min-width: 0;
}

.role-option input {
  margin-top: 3px;
}

.role-name {
  flex: 0 0 auto;
}

.role-description {
  min-width: 0;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.user-actions .btn-link {
  display: inline-flex;
  align-items: center;
  min-height: 28px;
}

@media (max-width: 1100px) {
  .users-table.data-table td.cell-main,
  .users-table.data-table td.row-action-cell {
    display: block;
  }

  .users-table.data-table td.cell-main::before,
  .users-table.data-table td.row-action-cell::before {
    display: none;
  }

  .users-table.data-table td.row-action-cell {
    padding-top: 12px;
  }

  .user-actions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }

  .user-actions .btn-link {
    justify-content: center;
    min-height: 38px;
    padding: 7px 10px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--surface);
    white-space: nowrap;
  }
}

@media (max-width: 760px) {
  .filter-bar .btn {
    flex: 1 1 80px;
    min-height: 38px;
  }

  .modal-footer .btn {
    flex: 1 1 120px;
    min-height: 40px;
  }

  .edit-user-footer .toolbar-spacer {
    display: none;
  }

  .edit-user-footer .btn-danger {
    flex-basis: 100%;
  }
}

@media (max-width: 480px) {
  .role-options {
    grid-template-columns: minmax(0, 1fr);
  }

  .role-option {
    display: grid;
    grid-template-columns: 16px minmax(0, 1fr);
    gap: 2px 8px;
  }

  .role-option input {
    grid-row: 1;
    grid-column: 1;
  }

  .role-name,
  .role-description {
    grid-column: 2;
  }
}
</style>
