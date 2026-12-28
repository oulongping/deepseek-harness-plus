<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  createToken,
  fetchTokens,
  listUsers,
  revokeToken,
  type CreatedToken,
  type TokenRow,
  type User,
} from '../api'
import { confirmAction } from '../confirm'
import { t } from '../i18n'

const tokens = ref<TokenRow[]>([])
const tokenQuery = ref('')
const selectedUser = ref<User | null>(null)
const userQuery = ref('')
const userOptions = ref<User[]>([])
const userSearching = ref(false)
const userPickerOpen = ref(false)
const userActiveIndex = ref(-1)
const userPicker = ref<HTMLElement | null>(null)
let userSearchTimer: ReturnType<typeof setTimeout> | null = null
let userSearchSeq = 0
const name = ref('')
const expiresAt = ref('')
const loading = ref(false)
const creating = ref(false)
const error = ref('')
const notice = ref('')
const created = ref<CreatedToken | null>(null)
const revoking = ref('')

const filteredTokens = computed(() => {
  const needle = tokenQuery.value.trim().toLowerCase()
  if (needle === '') return tokens.value
  return tokens.value.filter((row) =>
    [row.displayName, row.username, row.name, row.prefix].some((value) =>
      value.toLowerCase().includes(needle),
    ),
  )
})

async function loadTokens(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    tokens.value = await fetchTokens()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    loading.value = false
  }
}

function runUserSearch(): void {
  if (userSearchTimer !== null) clearTimeout(userSearchTimer)
  const query = userQuery.value.trim()
  const seq = ++userSearchSeq
  userActiveIndex.value = -1
  userSearchTimer = setTimeout(async () => {
    userSearching.value = true
    try {
      const result = await listUsers(query, 0, 20)
      if (seq !== userSearchSeq) return
      userOptions.value = result.items
      userPickerOpen.value = true
    } catch {
      if (seq !== userSearchSeq) return
      userOptions.value = []
      userPickerOpen.value = true
    } finally {
      if (seq === userSearchSeq) userSearching.value = false
    }
  }, 200)
}

function openUserPicker(): void {
  userPickerOpen.value = true
  if (userOptions.value.length === 0) runUserSearch()
}

function selectUser(user: User): void {
  selectedUser.value = user
  userPickerOpen.value = false
  userQuery.value = ''
  userOptions.value = []
  userActiveIndex.value = -1
}

function clearSelectedUser(): void {
  selectedUser.value = null
}

function onUserKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    userPickerOpen.value = false
    return
  }
  const options = userOptions.value
  if (options.length === 0) return
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    userActiveIndex.value = (userActiveIndex.value + 1) % options.length
    userPickerOpen.value = true
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    userActiveIndex.value =
      userActiveIndex.value <= 0 ? options.length - 1 : userActiveIndex.value - 1
    userPickerOpen.value = true
  } else if (event.key === 'Enter') {
    const target = options[userActiveIndex.value] ?? options[0]
    if (target) {
      event.preventDefault()
      selectUser(target)
    }
  }
}

function onDocumentPointerDown(event: MouseEvent): void {
  if (userPickerOpen.value && !userPicker.value?.contains(event.target as Node)) {
    userPickerOpen.value = false
  }
}

async function create(): Promise<void> {
  if (selectedUser.value === null || name.value.trim() === '') {
    error.value = t('请选择账号并填写令牌名称')
    return
  }
  creating.value = true
  error.value = ''
  notice.value = ''
  try {
    created.value = await createToken(
      selectedUser.value.id,
      name.value.trim(),
      expiresAt.value === '' ? null : new Date(`${expiresAt.value}T23:59:59`).toISOString(),
    )
    name.value = ''
    expiresAt.value = ''
    notice.value = t('令牌已创建，密钥只显示这一次，请立即保存')
    await loadTokens()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    creating.value = false
  }
}

async function copySecret(): Promise<void> {
  if (created.value === null) return
  try {
    await navigator.clipboard.writeText(created.value.value)
    notice.value = t('令牌密钥已复制')
  } catch {
    error.value = t('无法访问剪贴板，请手动复制')
  }
}

async function revoke(row: TokenRow): Promise<void> {
  if (!await confirmAction({
    title: t('撤销访问令牌'),
    message: t('撤销 {user} 的令牌「{name}」？使用该令牌的 CLI 或脚本会立即失效。', { user: row.username, name: row.name }),
    confirmText: t('撤销'),
  })) return
  revoking.value = row.id
  error.value = ''
  try {
    await revokeToken(row.id)
    notice.value = t('访问令牌已撤销')
    await loadTokens()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    revoking.value = ''
  }
}

function formatTime(value: string | null): string {
  if (value === null) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

function statusLabel(row: TokenRow): string {
  if (row.revokedAt !== null) return t('已撤销')
  if (row.expiresAt !== null && new Date(row.expiresAt).getTime() <= Date.now()) return t('已过期')
  return t('有效')
}

onMounted(() => {
  document.addEventListener('mousedown', onDocumentPointerDown)
  void loadTokens()
})

onBeforeUnmount(() => {
  document.removeEventListener('mousedown', onDocumentPointerDown)
  if (userSearchTimer !== null) clearTimeout(userSearchTimer)
})
</script>

<template>
  <section class="page">
    <div class="page-head">
      <div>
        <h1 class="page-title">{{ t('访问令牌') }}</h1>
        <p class="page-sub">{{ t('为 CLI 与脚本签发个人访问令牌（PAT），作为 Bearer 令牌调用企业接口与模型网关。') }}</p>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="notice" class="alert" role="status">{{ notice }}</div>
    <div v-if="created" class="alert" role="status">
      <div>
        <b>{{ created.token.name }}</b> {{ t('的令牌密钥（仅显示一次）：') }}
        <code class="code">{{ created.value }}</code>
      </div>
      <button type="button" class="btn btn-sm" @click="copySecret">{{ t('复制密钥') }}</button>
    </div>

    <article class="card">
      <div class="card-head">
        <h2 class="card-title">{{ t('签发令牌') }}</h2>
      </div>
      <div class="form-row">
        <div class="field token-user-field">
          <span class="field-label">{{ t('选择账号') }}</span>
          <div v-if="selectedUser" class="token-selected">
            <span class="truncate">{{ selectedUser.displayName }} ({{ selectedUser.username }})</span>
            <button type="button" class="btn btn-sm btn-ghost" @click="clearSelectedUser">
              {{ t('清除') }}
            </button>
          </div>
          <div v-else ref="userPicker" class="token-picker">
            <input
              v-model="userQuery"
              class="input"
              :placeholder="t('搜索账号')"
              :aria-label="t('搜索账号')"
              role="combobox"
              aria-autocomplete="list"
              aria-controls="token-user-options"
              :aria-expanded="userPickerOpen"
              @input="runUserSearch"
              @focus="openUserPicker"
              @keydown="onUserKeydown"
            />
            <div
              v-if="userPickerOpen"
              id="token-user-options"
              class="token-picker-pop"
              role="listbox"
            >
              <div v-if="userSearching" class="token-picker-empty">{{ t('搜索中…') }}</div>
              <div v-else-if="userOptions.length === 0" class="token-picker-empty">
                {{ t('没有匹配结果') }}
              </div>
              <button
                v-for="(user, index) in userOptions"
                :key="user.id"
                type="button"
                class="token-picker-option"
                :class="{ active: index === userActiveIndex }"
                role="option"
                :aria-selected="index === userActiveIndex"
                @mousedown.prevent="selectUser(user)"
              >
                <span>{{ user.displayName }}</span>
                <span class="muted tiny">{{ user.username }}</span>
              </button>
            </div>
          </div>
        </div>
        <label class="field">
          <span class="field-label">{{ t('令牌名称') }}</span>
          <input v-model="name" class="input" :placeholder="t('例如：ci-pipeline')" :aria-label="t('令牌名称')">
        </label>
        <label class="field">
          <span class="field-label">{{ t('过期日期（可选）') }}</span>
          <input v-model="expiresAt" class="input" type="date" :aria-label="t('过期日期')">
        </label>
        <button type="button" class="btn btn-primary" :disabled="creating" @click="create">
          {{ creating ? t('签发中…') : t('签发令牌') }}
        </button>
      </div>
    </article>

    <article class="card">
      <div class="toolbar">
        <div class="field-search">
          <svg><use href="#i-search" /></svg>
          <input
            v-model="tokenQuery"
            class="input"
            :placeholder="t('搜索令牌')"
            :aria-label="t('搜索令牌')"
          />
        </div>
        <div class="filter-count spacer tiny muted">
          {{ t('共 {count} 个令牌', { count: filteredTokens.length }) }}
        </div>
        <button type="button" class="btn btn-sm" :disabled="loading" @click="loadTokens">{{ t('刷新') }}</button>
      </div>
      <div class="table-wrap">
        <table v-table-labels>
          <thead>
            <tr>
              <th>{{ t('账号') }}</th>
              <th>{{ t('名称') }}</th>
              <th>{{ t('前缀') }}</th>
              <th>{{ t('创建时间') }}</th>
              <th>{{ t('过期时间') }}</th>
              <th>{{ t('最近使用') }}</th>
              <th>{{ t('状态') }}</th>
              <th class="num">{{ t('操作') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="!filteredTokens.length">
              <td colspan="8" class="muted">{{ loading ? t('加载中…') : t('暂无访问令牌') }}</td>
            </tr>
            <tr v-for="row in filteredTokens" :key="row.id">
              <td>
                <div>{{ row.displayName || row.username }}</div>
                <div class="muted tiny">{{ row.username }}</div>
              </td>
              <td>{{ row.name }}</td>
              <td><code class="code">dsh_pat_{{ row.prefix }}_…</code></td>
              <td class="nowrap">{{ formatTime(row.createdAt) }}</td>
              <td class="nowrap">{{ formatTime(row.expiresAt) }}</td>
              <td class="nowrap">{{ formatTime(row.lastUsedAt) }}</td>
              <td>
                <span class="badge" :class="row.revokedAt !== null ? 'badge-warn' : ''">{{ statusLabel(row) }}</span>
              </td>
              <td class="num">
                <button
                  v-if="row.revokedAt === null"
                  type="button"
                  class="btn-link danger"
                  :disabled="revoking === row.id"
                  @click="revoke(row)"
                >
                  {{ revoking === row.id ? t('撤销中…') : t('撤销') }}
                </button>
                <span v-else class="muted">—</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </article>
  </section>
</template>

<style scoped>
.token-user-field {
  position: relative;
  min-width: 240px;
}

.token-picker {
  position: relative;
}

.token-picker-pop {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: 30;
  width: 100%;
  max-height: 240px;
  padding: 4px;
  overflow-y: auto;
  border: 1px solid var(--line-2);
  border-radius: var(--r-sm);
  background: var(--surface);
  box-shadow: var(--shadow-md, 0 10px 24px rgba(24, 24, 27, 0.12));
}

.token-picker-empty {
  padding: 10px 8px;
  color: var(--ink-3);
  font-size: 12px;
}

.token-picker-option {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 7px 8px;
  border: 0;
  border-radius: var(--r-xs);
  background: transparent;
  color: var(--ink);
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}

.token-picker-option:hover,
.token-picker-option.active {
  background: var(--brand-soft);
}

.token-selected {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 34px;
  padding: 4px 4px 4px 10px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-sm);
  background: var(--surface-2);
  font-size: 13px;
}
</style>
