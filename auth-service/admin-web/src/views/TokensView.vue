<script setup lang="ts">
import { onMounted, ref } from 'vue'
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
const users = ref<User[]>([])
const userId = ref('')
const name = ref('')
const expiresAt = ref('')
const loading = ref(false)
const creating = ref(false)
const error = ref('')
const notice = ref('')
const created = ref<CreatedToken | null>(null)
const revoking = ref('')

async function loadTokens(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    tokens.value = await fetchTokens(userId.value === '' ? undefined : userId.value)
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    loading.value = false
  }
}

async function loadUsers(): Promise<void> {
  try {
    const result = await listUsers('', 0, 200)
    users.value = result.items
  } catch {
    // The token list still loads when the account picker cannot be read.
  }
}

async function create(): Promise<void> {
  if (userId.value === '' || name.value.trim() === '') {
    error.value = t('请选择账号并填写令牌名称')
    return
  }
  creating.value = true
  error.value = ''
  notice.value = ''
  try {
    created.value = await createToken(
      userId.value,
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
  void loadUsers()
  void loadTokens()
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
        <label class="field">
          <span class="field-label">{{ t('账号') }}</span>
          <select v-model="userId" class="select" :aria-label="t('选择账号')">
            <option value="">{{ t('全部账号') }}</option>
            <option v-for="user in users" :key="user.id" :value="user.id">
              {{ user.displayName }} ({{ user.username }})
            </option>
          </select>
        </label>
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
        <div class="filter-count spacer tiny muted">
          {{ t('共 {count} 个令牌', { count: tokens.length }) }}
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
            <tr v-if="!tokens.length">
              <td colspan="8" class="muted">{{ loading ? t('加载中…') : t('暂无访问令牌') }}</td>
            </tr>
            <tr v-for="row in tokens" :key="row.id">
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
