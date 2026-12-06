<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { listAudit, type AuditEntry } from '../api'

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
}

const items = ref<AuditEntry[]>([])
const total = ref(0)
const page = ref(0)
const loading = ref(false)
const error = ref('')

const pageCount = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)))

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const result = await listAudit(page.value, PAGE_SIZE)
    items.value = result.items
    total.value = result.total
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    loading.value = false
  }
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
        <button type="button" class="btn" @click="load">刷新</button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>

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
