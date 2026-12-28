<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  createUser,
  deleteUser,
  fetchEnterpriseConfig,
  fetchRoleDefinitions,
  fetchUserSessions,
  inviteUser,
  listUsers,
  resetPassword,
  revokeSessions,
  revokeUserSession,
  updateUser,
  type RoleDefinition,
  type User,
  type UserSessionRow,
} from '../api'
import { confirmAction } from '../confirm'
import { downloadCsv } from '../download'
import { formatDate } from '../format'

const PAGE_SIZE = 20

const items = ref<User[]>([])
const total = ref(0)
const route = useRoute()
const page = ref(0)
const query = ref(typeof route.query.q === 'string' ? route.query.q : '')
const loading = ref(false)
const exporting = ref(false)
const error = ref('')
const notice = ref('')
const roleOptions = ref<RoleDefinition[]>([])
const roleFilter = ref('')
const statusFilter = ref<'ALL' | 'ACTIVE' | 'DISABLED'>('ALL')
const passwordPolicy = ref<{ minLength: number; requireComplexity: boolean } | null>(null)

const passwordHint = computed(() => {
  const policy = passwordPolicy.value
  if (policy === null) return '至少 8 位'
  if (policy.requireComplexity) {
    return `至少 ${policy.minLength} 位，需包含大写字母、小写字母、数字与特殊字符`
  }
  return `至少 ${policy.minLength} 位`
})

function validatePassword(value: string): string {
  const policy = passwordPolicy.value
  const minimum = policy?.minLength ?? 8
  if (value.length < minimum) return `密码至少需要 ${minimum} 个字符`
  if (value.length > 200) return '密码不能超过 200 个字符'
  if (
    policy?.requireComplexity &&
    !(/[A-Z]/.test(value) && /[a-z]/.test(value) && /\d/.test(value) && /[^A-Za-z0-9]/.test(value))
  ) {
    return '密码需同时包含大写字母、小写字母、数字与特殊字符'
  }
  return ''
}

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

const sessions = ref<UserSessionRow[]>([])
const sessionsLoading = ref(false)
const sessionBusy = ref('')
const sessionsError = ref('')

const pageCount = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)))

function messageOf(failure: unknown): string {
  return failure instanceof Error ? failure.message : String(failure)
}

function roleTagClass(role: string): string {
  if (role.includes('ADMIN')) return 'blue'
  if (role.includes('MANAGER')) return 'amber'
  return ''
}

async function exportCsv(): Promise<void> {
  if (exporting.value) return
  exporting.value = true
  error.value = ''
  try {
    const rows: Array<Array<string | number>> = [
      ['用户名', '显示名', '邮箱', '角色', '实例标识', 'Host URL', '状态', '创建时间'],
    ]
    let pageIndex = 0
    let collected = 0
    let expected = 0
    do {
      const result = await listUsers(
        query.value.trim(),
        pageIndex,
        100,
        roleFilter.value,
        statusFilter.value === 'ALL' ? '' : statusFilter.value,
      )
      expected = result.total
      for (const user of result.items) {
        rows.push([
          user.username,
          user.displayName,
          user.email ?? '',
          user.roles.join(' '),
          user.dshInstance ?? '',
          user.hostUrl ?? '',
          user.status,
          user.createdAt,
        ])
      }
      collected += result.items.length
      pageIndex += 1
      if (result.items.length === 0) break
    } while (collected < expected && pageIndex < 1000)
    downloadCsv(rows, `users-${new Date().toISOString().slice(0, 10)}.csv`)
  } catch (failure) {
    error.value = messageOf(failure)
  } finally {
    exporting.value = false
  }
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const result = await listUsers(
      query.value.trim(),
      page.value,
      PAGE_SIZE,
      roleFilter.value,
      statusFilter.value === 'ALL' ? '' : statusFilter.value,
    )
    items.value = result.items
    total.value = result.total
  } catch (failure) {
    error.value = messageOf(failure)
  } finally {
    loading.value = false
  }
}

async function loadRoleOptions(): Promise<void> {
  try {
    roleOptions.value = (await fetchRoleDefinitions()).roles
  } catch {
    // Role options are optional; the account list remains usable without them.
  }
}

async function loadPasswordPolicy(): Promise<void> {
  try {
    const system = (await fetchEnterpriseConfig()).system
    passwordPolicy.value = {
      minLength: system.passwordMinLength,
      requireComplexity: system.passwordRequireComplexity,
    }
  } catch {
    // Fall back to the default password hint when the policy cannot be read.
  }
}

watch([roleFilter, statusFilter], () => {
  page.value = 0
  void load()
})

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
  const passwordError = validatePassword(createForm.password)
  if (passwordError !== '') {
    createError.value = passwordError
    createBusy.value = false
    return
  }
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
  inviteMessage.value = ''
  void loadSessions(user.id)
}

async function loadSessions(userId: string): Promise<void> {
  sessionsLoading.value = true
  sessionsError.value = ''
  try {
    sessions.value = await fetchUserSessions(userId)
  } catch (failure) {
    sessionsError.value = messageOf(failure)
    sessions.value = []
  } finally {
    sessionsLoading.value = false
  }
}

async function revokeOneSession(session: UserSessionRow): Promise<void> {
  if (!editing.value) return
  sessionBusy.value = session.id
  sessionsError.value = ''
  try {
    await revokeUserSession(editing.value.id, session.id)
    await loadSessions(editing.value.id)
    notice.value = '会话已撤销'
  } catch (failure) {
    sessionsError.value = messageOf(failure)
  } finally {
    sessionBusy.value = ''
  }
}

function sessionClientLabel(clientId: string): string {
  if (clientId.includes('desktop')) return 'Desktop'
  if (clientId.includes('web')) return 'Web'
  return clientId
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
  if (
    next === 'DISABLED' &&
    !(await confirmAction({
      title: '禁用用户',
      message: `确定禁用用户 ${user.username}？其刷新令牌将被撤销。`,
      confirmText: '禁用',
      danger: true,
    }))
  ) {
    return
  }
  error.value = ''
  try {
    await updateUser(user.id, { status: next })
    notice.value = next === 'DISABLED' ? `用户 ${user.username} 已禁用` : `用户 ${user.username} 已启用`
    await load()
    if (editing.value?.id === user.id) {
      const refreshed = items.value.find((item) => item.id === user.id)
      if (refreshed) openEdit(refreshed)
      else editing.value = null
    }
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
  const passwordError = validatePassword(resetValue.value)
  if (passwordError !== '') {
    resetError.value = passwordError
    resetBusy.value = false
    return
  }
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

const inviting = ref(false)
const inviteMessage = ref('')

async function sendInvite(target: User): Promise<void> {
  inviting.value = true
  editError.value = ''
  inviteMessage.value = ''
  try {
    const result = await inviteUser(target.id)
    inviteMessage.value = result.delivered
      ? `邀请邮件已发送至 ${target.email}`
      : `${result.message}：${result.inviteUrl}`
    notice.value = result.delivered ? `已向 ${target.username} 发送邀请邮件` : result.message
  } catch (failure) {
    editError.value = messageOf(failure)
  } finally {
    inviting.value = false
  }
}

async function revoke(target: User): Promise<void> {
  if (
    !(await confirmAction({
      title: '撤销用户授权',
      message: `确定撤销 ${target.username} 的全部刷新令牌与授权？`,
      confirmText: '撤销',
      danger: true,
    }))
  ) {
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
  if (
    !(await confirmAction({
      title: '删除用户',
      message: `确定删除用户 ${user.username}？该操作不可撤销。`,
      confirmText: '删除',
      danger: true,
    }))
  ) {
    return
  }
  error.value = ''
  try {
    await deleteUser(user.id)
    notice.value = `用户 ${user.username} 已删除`
    if (editing.value?.id === user.id) editing.value = null
    if (items.value.length === 1 && page.value > 0) {
      page.value -= 1
    }
    await load()
  } catch (failure) {
    error.value = messageOf(failure)
  }
}

onMounted(() => {
  void loadRoleOptions()
  void loadPasswordPolicy()
  void load()
})
</script>

<template>
  <section class="page">
    <div class="page-head">
      <div>
        <h1 class="page-title">用户管理</h1>
        <p class="page-sub">管理本地账号、角色，以及每个用户绑定的 DSH 实例。</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn" :disabled="exporting || total === 0" @click="exportCsv">
          <svg class="i"><use href="#i-download" /></svg>
          {{ exporting ? '导出中…' : '导出' }}
        </button>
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
        <span class="spacer tiny muted">
          共 <b class="num">{{ total }}</b> 条 · 点击行查看账号详情
        </span>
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
              <th style="width: 44px"></th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="loading">
              <td colspan="6">
                <div class="loading-row"><span class="spinner" aria-hidden="true"></span>加载中…</div>
              </td>
            </tr>
            <tr v-else-if="items.length === 0">
              <td colspan="6">
                <div class="empty">
                  <span class="empty-icon"><svg class="i"><use href="#i-user" /></svg></span>
                  <span class="empty-title">没有匹配的用户</span>
                  <span class="empty-sub">调整搜索条件，或点击右上角“新建用户”创建账号。</span>
                </div>
              </td>
            </tr>
            <tr
              v-for="user in items"
              :key="user.id"
              class="row-click"
              @click="openEdit(user)"
            >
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
                <div class="row-wrap" style="gap: 4px">
                  <span
                    v-for="role in user.roles"
                    :key="role"
                    class="tag"
                    :class="roleTagClass(role)"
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
              <td @click.stop>
                <button
                  type="button"
                  class="btn btn-ghost btn-sm btn-icon"
                  aria-label="查看用户详情"
                  title="查看详情"
                  @click="openEdit(user)"
                >
                  <svg class="i"><use href="#i-chevron-r" /></svg>
                </button>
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
                <input id="create-password" v-model="createForm.password" class="input" type="password" :minlength="passwordPolicy?.minLength ?? 8" required autocomplete="new-password" />
                <span class="field-hint">{{ passwordHint }}</span>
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
      <aside class="drawer wide" role="dialog" aria-modal="true" aria-label="用户详情">
        <form class="drawer-form" @submit.prevent="submitEdit">
          <header class="drawer-head">
            <div class="row" style="min-width: 0">
              <span class="avatar lg" aria-hidden="true">
                {{ (editing.displayName || editing.username).slice(0, 1).toUpperCase() }}
              </span>
              <div class="grow" style="min-width: 0">
                <div class="drawer-title truncate">{{ editing.displayName }}</div>
                <div class="drawer-sub truncate">
                  {{ editing.username }}<template v-if="editing.email"> · {{ editing.email }}</template>
                </div>
              </div>
              <span class="badge" :class="editing.status === 'ACTIVE' ? 'badge-ok' : 'badge-bad'">
                <span class="dot"></span>{{ editing.status === 'ACTIVE' ? '启用' : '禁用' }}
              </span>
            </div>
            <button type="button" class="modal-close" aria-label="关闭" @click="editing = null">×</button>
          </header>
          <div class="drawer-body">
            <div v-if="editError" class="alert alert-error" role="alert">{{ editError }}</div>
            <section class="drawer-section">
              <div class="sec-title">基本信息</div>
              <div class="form-grid">
                <div class="field">
                  <label class="field-label" for="edit-display-name">显示名 <span class="req">*</span></label>
                  <input id="edit-display-name" v-model="editForm.displayName" class="input" required />
                </div>
                <div class="field">
                  <label class="field-label" for="edit-email">邮箱</label>
                  <input id="edit-email" v-model="editForm.email" class="input" type="email" />
                </div>
              </div>
            </section>
            <section class="drawer-section">
              <div class="sec-title">角色</div>
              <div class="role-options">
                <label v-for="role in roleOptions" :key="role.name" class="checkbox role-option">
                  <input v-model="editForm.roles" type="checkbox" :value="role.name" />
                  <span class="role-option-text">
                    <span class="role-option-name">{{ role.name }}</span>
                    <span class="role-option-desc">{{ role.description }}</span>
                  </span>
                </label>
              </div>
            </section>
            <section class="drawer-section">
              <div class="sec-title">DSH 实例绑定</div>
              <div class="form-grid">
                <div class="field span-2">
                  <label class="field-label" for="edit-instance">DSH 实例标识</label>
                  <input id="edit-instance" v-model="editForm.dshInstance" class="input mono" placeholder="dsh:instance-alice" />
                  <span class="field-hint">必须与 DSH Host 配置的 audience 完全一致</span>
                </div>
                <div class="field span-2">
                  <label class="field-label" for="edit-host">DSH Host URL</label>
                  <input id="edit-host" v-model="editForm.hostUrl" class="input" placeholder="https://dsh-alice.example.com" />
                </div>
              </div>
            </section>
            <section class="drawer-section">
              <div class="sec-title">在线会话</div>
              <div v-if="sessionsError" class="alert alert-error" role="alert">{{ sessionsError }}</div>
              <div v-if="sessionsLoading" class="muted tiny">加载中…</div>
              <div v-else-if="sessions.length === 0" class="muted tiny">暂无持久化会话</div>
              <div v-else class="session-list">
                <div v-for="session in sessions" :key="session.id" class="session-row">
                  <div>
                    <div class="tiny">
                      <b>{{ sessionClientLabel(session.clientId) }}</b>
                      <span class="badge" :class="session.active ? 'badge-info' : ''">
                        {{ session.active ? '活跃' : '已过期' }}
                      </span>
                    </div>
                    <div class="muted tiny">
                      签发 {{ formatDate(session.issuedAt) }} · 刷新令牌到期 {{ formatDate(session.refreshTokenExpiresAt) }}
                    </div>
                  </div>
                  <button
                    type="button"
                    class="btn btn-sm btn-danger"
                    :disabled="sessionBusy === session.id"
                    @click="revokeOneSession(session)"
                  >
                    {{ sessionBusy === session.id ? '撤销中…' : '撤销' }}
                  </button>
                </div>
              </div>
            </section>
            <section class="drawer-section">
              <div class="sec-title">账号状态与安全</div>
              <div class="switch-row">
                <div>
                  <div class="switch-title">账号启用</div>
                  <div class="switch-sub">停用后该账号无法登录，刷新令牌会被撤销。</div>
                </div>
                <label class="switch">
                  <input v-model="editForm.active" type="checkbox" aria-label="账号启用" />
                </label>
              </div>
              <div v-if="inviteMessage" class="alert" role="status" style="margin-top: 12px; word-break: break-all">
                {{ inviteMessage }}
              </div>
              <div class="row-wrap" style="margin-top: 12px">
                <button type="button" class="btn btn-sm" :disabled="inviting" @click="sendInvite(editing)">
                  {{ inviting ? '发送中…' : '发送邀请' }}
                </button>
                <button type="button" class="btn btn-sm" @click="openReset(editing)">重置密码</button>
                <button type="button" class="btn btn-sm" @click="revoke(editing)">撤销会话</button>
                <button type="button" class="btn btn-sm" @click="toggleStatus(editing)">
                  {{ editing.status === 'ACTIVE' ? '禁用账号' : '启用账号' }}
                </button>
                <span class="grow"></span>
                <button type="button" class="btn btn-sm btn-danger" @click="remove(editing)">删除用户</button>
              </div>
              <dl class="dl" style="margin-top: 14px">
                <dt>主体标识</dt>
                <dd class="mono">{{ editing.id }}</dd>
                <dt>创建时间</dt>
                <dd>{{ formatDate(editing.createdAt) }}</dd>
                <dt>更新时间</dt>
                <dd>{{ formatDate(editing.updatedAt) }}</dd>
              </dl>
            </section>
          </div>
          <footer class="drawer-foot">
            <span class="tiny muted">修改后点击保存生效</span>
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
              <input id="reset-password" v-model="resetValue" class="input" type="password" :minlength="passwordPolicy?.minLength ?? 8" required autocomplete="new-password" />
              <span class="field-hint">{{ passwordHint }}；已签发的访问令牌将在到期后失效。</span>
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
.session-list { display: grid; gap: 8px; }
.session-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 10px; border: 1px solid var(--line); border-radius: 10px; }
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
