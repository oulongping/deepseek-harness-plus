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
import { formatDate } from '../format'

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
const roleFilter = ref('')
const statusFilter = ref<'ALL' | 'ACTIVE' | 'DISABLED'>('ALL')

const visibleItems = computed(() =>
  items.value.filter((user) => {
    if (roleFilter.value !== '' && !user.roles.includes(roleFilter.value)) return false
    if (statusFilter.value !== 'ALL' && user.status !== statusFilter.value) return false
    return true
  }),
)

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
  <section class="page">
    <div class="page-head">
      <div>
        <h1 class="page-title">用户管理</h1>
        <p class="page-sub">管理本地账号、角色，以及每个用户绑定的 DSH 实例。</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn btn-primary" @click="openCreate">
          <svg class="i"><use href="#i-plus" /></svg>
          新建用户
        </button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="notice" class="alert alert-success" role="status">{{ notice }}</div>

    <article class="card">
      <div class="toolbar">
        <div class="field-search">
          <svg class="i"><use href="#i-search" /></svg>
          <input
            v-model="query"
            class="input"
            placeholder="搜索用户名或显示名"
            aria-label="搜索用户"
            @keyup.enter="search"
          />
        </div>
        <select v-model="roleFilter" class="select" aria-label="角色筛选">
          <option value="">全部角色</option>
          <option v-for="role in roleOptions" :key="role.name" :value="role.name">{{ role.name }}</option>
        </select>
        <select v-model="statusFilter" class="select" aria-label="状态筛选">
          <option value="ALL">全部状态</option>
          <option value="ACTIVE">已启用</option>
          <option value="DISABLED">已禁用</option>
        </select>
        <button type="button" class="btn btn-sm" @click="search">搜索</button>
        <button v-if="query !== ''" type="button" class="btn btn-sm btn-ghost" @click="clearSearch">清空</button>
        <span class="spacer tiny muted">共 <b class="num">{{ total }}</b> 个用户</span>
      </div>

      <div class="table-wrap">
        <table v-table-labels>
          <thead>
            <tr>
              <th>用户</th>
              <th>角色</th>
              <th>实例绑定</th>
              <th>状态</th>
              <th>创建时间</th>
              <th class="num">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="loading">
              <td colspan="6">
                <div class="loading-row"><span class="spinner" aria-hidden="true"></span>加载中…</div>
              </td>
            </tr>
            <tr v-else-if="visibleItems.length === 0">
              <td colspan="6">
                <div class="empty">
                  <span class="empty-icon"><svg class="i"><use href="#i-user" /></svg></span>
                  <span class="empty-title">没有匹配的用户</span>
                  <span class="empty-sub">调整搜索条件，或点击右上角“新建用户”创建账号。</span>
                </div>
              </td>
            </tr>
            <tr v-for="user in visibleItems" :key="user.id">
              <td class="cell-main">
                <div class="user-cell">
                  <span class="avatar" aria-hidden="true">
                    {{ (user.displayName || user.username).slice(0, 1).toUpperCase() }}
                  </span>
                  <span class="cell-stack">
                    <span class="cell-title">{{ user.displayName }}</span>
                    <span class="cell-sub">{{ user.username }}<template v-if="user.email"> · {{ user.email }}</template></span>
                  </span>
                </div>
              </td>
              <td>
                <div class="row-wrap">
                  <span
                    v-for="role in user.roles"
                    :key="role"
                    class="tag"
                    :class="role.includes('ADMIN') ? 'blue' : ''"
                  >{{ role }}</span>
                </div>
              </td>
              <td class="instance-cell">
                <div class="cell-stack">
                  <span v-if="user.dshInstance" class="mono">{{ user.dshInstance }}</span>
                  <span v-else class="cell-muted">未绑定</span>
                  <span v-if="user.hostUrl" class="cell-sub truncate" :title="user.hostUrl">{{ user.hostUrl }}</span>
                </div>
              </td>
              <td>
                <span class="badge" :class="user.status === 'ACTIVE' ? 'badge-ok' : 'badge-bad'">
                  <span class="dot"></span>{{ user.status === 'ACTIVE' ? '启用' : '禁用' }}
                </span>
              </td>
              <td class="cell-muted nowrap">{{ formatDate(user.createdAt) }}</td>
              <td>
                <div class="table-actions">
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
        <span>第 {{ page + 1 }} / {{ pageCount }} 页 · 共 {{ total }} 条</span>
        <div class="pagination-actions">
          <button type="button" class="btn btn-sm" :disabled="page === 0" @click="changePage(-1)">上一页</button>
          <button type="button" class="btn btn-sm" :disabled="page + 1 >= pageCount" @click="changePage(1)">下一页</button>
        </div>
      </div>
    </article>

    <template v-if="showCreate">
      <div class="drawer-backdrop" @click="showCreate = false"></div>
      <aside class="drawer wide" role="dialog" aria-modal="true" aria-label="新建用户">
        <form class="drawer-form" @submit.prevent="submitCreate">
          <header class="drawer-head">
            <div>
              <div class="drawer-title">新建用户</div>
              <div class="drawer-sub">创建本地账号并分配角色；实例标识可稍后在编辑中补充。</div>
            </div>
            <button type="button" class="modal-close" aria-label="关闭" @click="showCreate = false">×</button>
          </header>
          <div class="drawer-body">
            <div v-if="createError" class="alert alert-error" role="alert">{{ createError }}</div>
            <div class="form-grid">
              <div class="field">
                <label class="field-label" for="create-username">用户名 <span class="req">*</span></label>
                <input id="create-username" v-model="createForm.username" class="input" required autocomplete="off" />
                <span class="field-hint">3-64 位字母、数字或 . _ -，将以小写保存</span>
              </div>
              <div class="field">
                <label class="field-label" for="create-display-name">显示名 <span class="req">*</span></label>
                <input id="create-display-name" v-model="createForm.displayName" class="input" required />
              </div>
              <div class="field">
                <label class="field-label" for="create-email">邮箱</label>
                <input id="create-email" v-model="createForm.email" class="input" type="email" autocomplete="off" />
              </div>
              <div class="field">
                <label class="field-label" for="create-password">初始密码 <span class="req">*</span></label>
                <input id="create-password" v-model="createForm.password" class="input" type="password" minlength="8" required autocomplete="new-password" />
                <span class="field-hint">至少 8 位</span>
              </div>
              <div class="field span-2">
                <label class="field-label" for="create-instance">DSH 实例标识</label>
                <input id="create-instance" v-model="createForm.dshInstance" class="input mono" placeholder="dsh:instance-alice" autocomplete="off" />
                <span class="field-hint">必须与 DSH Host 配置的 audience 完全一致；留空表示暂不绑定</span>
              </div>
              <div class="field span-2">
                <label class="field-label" for="create-host">DSH Host URL</label>
                <input id="create-host" v-model="createForm.hostUrl" class="input" placeholder="https://dsh-alice.example.com" autocomplete="off" />
              </div>
              <div class="field span-2">
                <span class="field-label">角色</span>
                <div class="role-options">
                  <label v-for="role in roleOptions" :key="role.name" class="checkbox role-option">
                    <input v-model="createForm.roles" type="checkbox" :value="role.name" />
                    <span class="role-option-text">
                      <span class="role-option-name">{{ role.name }}</span>
                      <span class="role-option-desc">{{ role.description }}</span>
                    </span>
                  </label>
                </div>
              </div>
            </div>
          </div>
          <footer class="drawer-foot">
            <button type="button" class="btn" @click="showCreate = false">取消</button>
            <button type="submit" class="btn btn-primary" :disabled="createBusy">
              {{ createBusy ? '创建中…' : '创建用户' }}
            </button>
          </footer>
        </form>
      </aside>
    </template>

    <template v-if="editing">
      <div class="drawer-backdrop" @click="editing = null"></div>
      <aside class="drawer wide" role="dialog" aria-modal="true" aria-label="编辑用户">
        <form class="drawer-form" @submit.prevent="submitEdit">
          <header class="drawer-head">
            <div>
              <div class="drawer-title">编辑用户 · {{ editing.username }}</div>
              <div class="drawer-sub">主体标识 {{ editing.id }}</div>
            </div>
            <button type="button" class="modal-close" aria-label="关闭" @click="editing = null">×</button>
          </header>
          <div class="drawer-body">
            <div v-if="editError" class="alert alert-error" role="alert">{{ editError }}</div>
            <div class="form-grid">
              <div class="field">
                <label class="field-label" for="edit-display-name">显示名 <span class="req">*</span></label>
                <input id="edit-display-name" v-model="editForm.displayName" class="input" required />
              </div>
              <div class="field">
                <label class="field-label" for="edit-email">邮箱</label>
                <input id="edit-email" v-model="editForm.email" class="input" type="email" />
              </div>
              <div class="field span-2">
                <label class="field-label" for="edit-instance">DSH 实例标识</label>
                <input id="edit-instance" v-model="editForm.dshInstance" class="input mono" placeholder="dsh:instance-alice" />
              </div>
              <div class="field span-2">
                <label class="field-label" for="edit-host">DSH Host URL</label>
                <input id="edit-host" v-model="editForm.hostUrl" class="input" placeholder="https://dsh-alice.example.com" />
              </div>
              <div class="field span-2">
                <span class="field-label">角色</span>
                <div class="role-options">
                  <label v-for="role in roleOptions" :key="role.name" class="checkbox role-option">
                    <input v-model="editForm.roles" type="checkbox" :value="role.name" />
                    <span class="role-option-text">
                      <span class="role-option-name">{{ role.name }}</span>
                      <span class="role-option-desc">{{ role.description }}</span>
                    </span>
                  </label>
                </div>
              </div>
              <div class="switch-row span-2">
                <div>
                  <div class="switch-title">账号启用</div>
                  <div class="switch-sub">停用后该账号无法登录，刷新令牌会被撤销。</div>
                </div>
                <label class="switch">
                  <input v-model="editForm.active" type="checkbox" aria-label="账号启用" />
                </label>
              </div>
            </div>
          </div>
          <footer class="drawer-foot">
            <button type="button" class="btn btn-danger" @click="revoke(editing)">撤销会话</button>
            <span class="grow"></span>
            <button type="button" class="btn" @click="editing = null">取消</button>
            <button type="submit" class="btn btn-primary" :disabled="editBusy">
              {{ editBusy ? '保存中…' : '保存' }}
            </button>
          </footer>
        </form>
      </aside>
    </template>

    <template v-if="resetTarget">
      <div class="drawer-backdrop" @click="resetTarget = null"></div>
      <aside class="drawer" role="dialog" aria-modal="true" aria-label="重置密码">
        <form class="drawer-form" @submit.prevent="submitReset">
          <header class="drawer-head">
            <div>
              <div class="drawer-title">重置密码 · {{ resetTarget.username }}</div>
              <div class="drawer-sub">该操作会立即撤销该用户的所有刷新令牌与授权。</div>
            </div>
            <button type="button" class="modal-close" aria-label="关闭" @click="resetTarget = null">×</button>
          </header>
          <div class="drawer-body">
            <div v-if="resetError" class="alert alert-error" role="alert">{{ resetError }}</div>
            <div class="field">
              <label class="field-label" for="reset-password">新密码 <span class="req">*</span></label>
              <input id="reset-password" v-model="resetValue" class="input" type="password" minlength="8" required autocomplete="new-password" />
              <span class="field-hint">至少 8 位；已签发的访问令牌将在到期后失效。</span>
            </div>
          </div>
          <footer class="drawer-foot">
            <button type="button" class="btn" @click="resetTarget = null">取消</button>
            <button type="submit" class="btn btn-primary" :disabled="resetBusy">
              {{ resetBusy ? '提交中…' : '重置密码' }}
            </button>
          </footer>
        </form>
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

.user-cell {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.instance-cell {
  max-width: 210px;
}

.role-options {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 4px 12px;
}

.role-option {
  min-width: 0;
}

.role-option-text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.role-option-name {
  color: var(--ink);
  font-size: 12.5px;
  font-weight: 500;
}

.role-option-desc {
  color: var(--ink-3);
  font-size: 11.5px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

@media (max-width: 820px) {
  .instance-cell {
    max-width: none;
  }
}
</style>
