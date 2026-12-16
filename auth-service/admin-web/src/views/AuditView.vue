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
  UPDATE_RELEASE_DELETED: '删除更新版本',
  DESKTOP_UPDATE_PACKAGE_UPLOADED: '上传客户端安装包',
  DESKTOP_UPDATE_PACKAGE_DELETED: '删除客户端安装包',
  CLIENT_DEVICE_DELETED: '清理客户端记录',
  ORG_DEPARTMENT_CREATED: '新建部门',
  ORG_DEPARTMENT_UPDATED: '重命名部门',
  ORG_DEPARTMENT_DELETED: '删除部门',
  ORG_TEAM_CREATED: '新建团队',
  ORG_TEAM_UPDATED: '重命名团队',
  ORG_TEAM_DELETED: '删除团队',
  SCIM_DIRECTORY_SYNCED: '目录同步',
  PLUGIN_CATALOG_CREATED: '新增插件',
  PLUGIN_CATALOG_UPDATED: '更新插件',
  PLUGIN_CATALOG_DELETED: '删除插件',
  PLUGIN_SUBMITTED: '插件提交',
  PLUGIN_ARTIFACT_UPLOADED: '插件包上传',
  QUOTA_UPDATED: '额度调整',
  AUDIT_EXPORTED: '审计导出',
  USAGE_EXPORTED: '用量导出',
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

function actionTone(action: string): string {
  if (
    action === 'USER_UPDATED' ||
    action === 'USER_DISABLED' ||
    action === 'USER_ENABLED' ||
    action === 'USER_DELETED' ||
    action === 'UPDATE_RELEASE_DELETED' ||
    action === 'DESKTOP_UPDATE_PACKAGE_DELETED' ||
    action === 'PASSWORD_RESET' ||
    action === 'SESSIONS_REVOKED' ||
    action === 'QUOTA_UPDATED'
  ) {
    return 'badge-warn'
  }
  if (
    action === 'ENTERPRISE_CONFIG_UPDATED' ||
    action === 'SCIM_DIRECTORY_SYNCED' ||
    action === 'USER_CREATED' ||
    action.startsWith('ORG_') ||
    action.startsWith('PLUGIN_')
  ) {
    return 'badge-info'
  }
  return ''
}

function formatTime(value: string): string {
  const date = new Date(value)
  const pad = (part: number): string => String(part).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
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
  <section class="page">
    <div class="page-head">
      <div>
        <h1 class="page-title">审计日志</h1>
        <p class="page-sub">登录、权限变更、配置下发、插件安装与数据导出均记录在案。</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn" @click="downloadExport">
          <svg viewBox="0 0 24 24"><use href="#i-download" /></svg>
          导出
        </button>
        <RouterLink to="/settings" class="btn">保留策略</RouterLink>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>

    <article class="card">
      <div class="filter-bar">
        <div class="field-search">
          <svg class="i"><use href="#i-search" /></svg>
          <input
            v-model="query"
            class="input"
            placeholder="搜索操作人 / 对象 / IP / 详情"
            aria-label="搜索审计日志"
            @keyup.enter="applyFilters"
          >
        </div>
        <select v-model="action" class="select" aria-label="动作类型" @change="applyFilters">
          <option value="">全部动作</option>
          <option v-for="name in actions" :key="name" :value="name">{{ ACTION_LABELS[name] }}</option>
        </select>
        <select v-model="outcome" class="select" aria-label="结果" @change="applyFilters">
          <option value="">全部结果</option>
          <option value="SUCCESS">成功</option>
          <option value="FAILURE">失败</option>
        </select>
        <button type="button" class="btn btn-sm" @click="resetFilters">重置</button>
        <span class="filter-count spacer tiny muted">共 {{ total }} 条</span>
      </div>

      <div class="table-wrap">
        <table v-table-labels class="audit-table">
          <thead>
            <tr>
              <th>时间</th>
              <th>操作人</th>
              <th>动作</th>
              <th>对象</th>
              <th>来源 IP</th>
              <th>结果</th>
              <th>详情</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="loading">
              <td colspan="7">
                <div class="loading-row"><span class="spinner" aria-hidden="true"></span>加载中…</div>
              </td>
            </tr>
            <tr v-else-if="items.length === 0">
              <td colspan="7">
                <div class="empty">
                  <span class="empty-icon">
                    <svg viewBox="0 0 24 24"><use href="#i-file" /></svg>
                  </span>
                  <span class="empty-title">暂无审计记录</span>
                  <span class="empty-sub">调整筛选条件，或等待新的操作写入日志。</span>
                </div>
              </td>
            </tr>
            <tr v-for="entry in items" :key="entry.id">
              <td class="cell-mono nowrap">{{ formatTime(entry.createdAt) }}</td>
              <td class="break-text">{{ entry.actor }}</td>
              <td>
                <span class="badge" :class="actionTone(entry.action)">{{ actionLabel(entry.action) }}</span>
              </td>
              <td class="cell-mono target-cell">
                <div class="cell-stack">
                  <span class="break-text">{{ entry.targetId ?? '—' }}</span>
                  <span v-if="entry.targetType" class="cell-sub break-text">{{ entry.targetType }}</span>
                </div>
              </td>
              <td class="cell-mono break-text">{{ entry.ipAddress ?? '—' }}</td>
              <td>
                <span
                  class="badge"
                  :class="entry.outcome === 'SUCCESS' ? 'badge-ok' : 'badge-bad'"
                >
                  <span class="dot"></span>{{ entry.outcome === 'SUCCESS' ? '成功' : '失败' }}
                </span>
              </td>
              <td class="cell-muted audit-detail-cell">
                <div class="audit-detail">{{ entry.detail ?? '—' }}</div>
              </td>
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
    </article>
  </section>
</template>

<style scoped>
.audit-table {
  min-width: 1000px;
  table-layout: fixed;
}

.audit-table th:nth-child(1) {
  width: 126px;
}

.audit-table th:nth-child(2) {
  width: 120px;
}

.audit-table th:nth-child(3) {
  width: 112px;
}

.audit-table th:nth-child(4) {
  width: 190px;
}

.audit-table th:nth-child(5) {
  width: 132px;
}

.audit-table th:nth-child(6) {
  width: 76px;
}

.audit-table .badge {
  max-width: 100%;
  overflow: hidden;
}

.target-cell,
.audit-detail-cell {
  min-width: 0;
}

.audit-detail {
  max-width: 360px;
  line-height: 1.55;
  overflow-wrap: anywhere;
  white-space: normal;
}

@media (max-width: 1100px) {
  .audit-table {
    min-width: 0;
    table-layout: auto;
  }

  .audit-detail {
    max-width: 100%;
  }
}
</style>
