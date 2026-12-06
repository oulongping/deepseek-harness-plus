<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { exportAudit, listAudit, type AuditEntry } from '../api'

const PAGE_SIZE = 30

const ACTION_LABELS: Record<string, string> = {
  LOGIN_SUCCESS: '登录成功',
  LOGIN_FAILURE: '登录失败',
  LOGOUT: '退出登录',
  USER_CREATED: '创建用户',
  USER_UPDATED: '更新用户',
  USER_DISABLED: '禁用用户',
  USER_ENABLED: '启用用户',
  PASSWORD_RESET: '重置密码',
  USER_DELETED: '删除用户',
  SESSIONS_REVOKED: '撤销会话',
  ENTERPRISE_CONFIG_UPDATED: '企业配置变更',
  SCIM_DIRECTORY_SYNCED: '目录同步',
  PLUGIN_CATALOG_CREATED: '新增插件',
  PLUGIN_CATALOG_UPDATED: '更新插件',
  PLUGIN_CATALOG_DELETED: '删除插件',
  QUOTA_UPDATED: '额度调整',
}

const items = ref<AuditEntry[]>([])
const total = ref(0)
const page = ref(0)
const loading = ref(false)
const error = ref('')
const query = ref('')
const action = ref('')
const outcome = ref('')
const actions = Object.keys(ACTION_LABELS)

const pageCount = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)))

function filters(): { query?: string; action?: string; outcome?: string } {
  return {
    ...query.value.trim() === '' ? {} : { query: query.value.trim() },
    ...action.value === '' ? {} : { action: action.value },
    ...outcome.value === '' ? {} : { outcome: outcome.value },
  }
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const result = await listAudit(page.value, PAGE_SIZE, filters())
    items.value = result.items
    total.value = result.total
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    loading.value = false
  }
}

function applyFilters(): void {
  page.value = 0
  void load()
}

function resetFilters(): void {
  query.value = ''
  action.value = ''
  outcome.value = ''
  applyFilters()
}

function changePage(delta: number): void {
  const next = page.value + delta
  if (next < 0 || next >= pageCount.value) {
    return
  }
  page.value = next
  void load()
}

function actionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action
}

function formatTime(value: string): string {
  return new Date(value).toLocaleString('zh-CN', { hour12: false })
}

async function downloadExport(): Promise<void> {
  error.value = ''
  try {
    const blob = await exportAudit(filters())
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `audit-${new Date().toISOString().slice(0, 10)}.csv`
    anchor.click()
    URL.revokeObjectURL(url)
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  }
}

onMounted(load)
</script>

<template>
  <section>
    <div class="page-header">
      <div>
        <h1>审计</h1>
        <p>登录、账号变更与权限操作的追加式记录，按时间倒序排列。</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn" @click="downloadExport">导出 CSV</button>
        <button type="button" class="btn" @click="load">刷新</button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>

    <div class="card" style="display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 10px 12px; margin-bottom: 12px">
      <input v-model="query" placeholder="搜索操作人 / 对象 / IP / 详情" style="flex: 1 1 220px"
        aria-label="搜索审计日志" @keyup.enter="applyFilters" />
      <select v-model="action" aria-label="动作类型" style="min-width: 180px">
        <option value="">全部动作</option>
        <option v-for="name in actions" :key="name" :value="name">{{ ACTION_LABELS[name] }}</option>
      </select>
      <select v-model="outcome" aria-label="结果" style="min-width: 120px">
        <option value="">全部结果</option>
        <option value="SUCCESS">成功</option>
        <option value="FAILURE">失败</option>
      </select>
      <button type="button" class="btn btn-sm btn-primary" @click="applyFilters">筛选</button>
      <button type="button" class="btn btn-sm" @click="resetFilters">重置</button>
    </div>

    <div class="card">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>时间</th>
              <th>操作人</th>
              <th>事件</th>
              <th>对象</th>
              <th>结果</th>
              <th>来源 IP</th>
              <th>详情</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="loading">
              <td colspan="7" class="empty">加载中…</td>
            </tr>
            <tr v-else-if="items.length === 0">
              <td colspan="7" class="empty">暂无审计记录</td>
            </tr>
            <tr v-for="entry in items" :key="entry.id">
              <td class="cell-muted">{{ formatTime(entry.createdAt) }}</td>
              <td>{{ entry.actor }}</td>
              <td>{{ actionLabel(entry.action) }}</td>
              <td>
                <div class="cell-mono">{{ entry.targetId ?? '—' }}</div>
                <div v-if="entry.targetType" class="cell-muted">{{ entry.targetType }}</div>
              </td>
              <td>
                <span
                  class="badge"
                  :class="entry.outcome === 'SUCCESS' ? 'badge-success' : 'badge-danger'"
                >{{ entry.outcome === 'SUCCESS' ? '成功' : '失败' }}</span>
              </td>
              <td class="cell-mono">{{ entry.ipAddress ?? '—' }}</td>
              <td class="cell-muted">{{ entry.detail ?? '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="pagination">
        <span>共 {{ total }} 条记录 · 第 {{ page + 1 }} / {{ pageCount }} 页</span>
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
  </section>
</template>
