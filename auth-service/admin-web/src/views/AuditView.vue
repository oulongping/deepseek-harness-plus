<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { exportAudit, listAudit, type AuditEntry } from '../api'
import { downloadBlob } from '../download'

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
  PASSWORD_CHANGED: '修改密码',
  USER_DELETED: '删除用户',
  USER_INVITED: '发送邀请',
  USER_ORG_UPDATED: '调整组织归属',
  SESSIONS_REVOKED: '撤销全部会话',
  SESSION_REVOKED: '撤销单个会话',
  MFA_TOTP_ENABLED: '启用动态口令',
  MFA_TOTP_DISABLED: '停用动态口令',
  MFA_WEBAUTHN_REGISTERED: '注册安全密钥',
  MFA_WEBAUTHN_REMOVED: '移除安全密钥',
  ENTERPRISE_CONFIG_UPDATED: '企业配置变更',
  FEDERATION_CONFIG_UPDATED: '联邦登录配置变更',
  ROLE_CREATED: '新建角色',
  ROLE_UPDATED: '更新角色',
  ROLE_DELETED: '删除角色',
  PROVIDER_CREDENTIAL_UPDATED: '更新供应商密钥',
  PROVIDER_CREDENTIAL_CLEARED: '清除供应商密钥',
  UPDATE_RELEASE_DELETED: '删除更新版本',
  DESKTOP_UPDATE_PACKAGE_UPLOADED: '上传客户端安装包',
  DESKTOP_UPDATE_PACKAGE_DELETED: '删除客户端安装包',
  CLIENT_DEVICE_DELETED: '清理客户端记录',
  CLIENT_DEVICE_REVOKED: '撤销客户端设备',
  CLIENT_DEVICE_RESTORED: '恢复客户端设备',
  CLIENT_DIAGNOSTIC_DELETED: '删除客户端诊断',
  TOKEN_CREATED: '签发访问令牌',
  TOKEN_REVOKED: '撤销访问令牌',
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
const selectedEntry = ref<AuditEntry | null>(null)

const exporting = ref(false)
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)))

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

function formatClock(value: string): string {
  const date = new Date(value)
  const pad = (part: number): string => String(part).padStart(2, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

function formatFull(value: string): string {
  const date = new Date(value)
  const pad = (part: number): string => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${formatClock(value)}`
}

function dateLabel(value: string): string {
  const date = new Date(value)
  const today = startOfDay(new Date())
  const day = startOfDay(date)
  const monthDay = `${date.getMonth() + 1} 月 ${date.getDate()} 日`
  if (day === today) return `今天 · ${monthDay}`
  if (day === today - 86400000) return `昨天 · ${monthDay}`
  if (date.getFullYear() === new Date().getFullYear()) return monthDay
  return `${date.getFullYear()} 年 ${monthDay}`
}

const groupedItems = computed(() => {
  const groups: Array<{ key: string; label: string; items: AuditEntry[] }> = []
  for (const entry of items.value) {
    const date = new Date(entry.createdAt)
    const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
    const last = groups[groups.length - 1]
    if (last && last.key === key) last.items.push(entry)
    else groups.push({ key, label: dateLabel(entry.createdAt), items: [entry] })
  }
  return groups
})

function setOutcome(value: '' | 'SUCCESS' | 'FAILURE'): void {
  if (outcome.value === value) return
  outcome.value = value
  applyFilters()
}

async function copyDetail(): Promise<void> {
  const detail = selectedEntry.value?.detail
  if (!detail) return
  try {
    await navigator.clipboard.writeText(detail)
  } catch {
    // Clipboard access can be unavailable in non-secure contexts.
  }
}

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

function shortTarget(value: string | null): string {
  if (value === null || value === '') return '—'
  if (value.length <= 18) return value
  return `${value.slice(0, 8)}…${value.slice(-4)}`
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
    action === 'PASSWORD_CHANGED' ||
    action === 'USER_INVITED' ||
    action === 'SESSIONS_REVOKED' ||
    action === 'SESSION_REVOKED' ||
    action === 'CLIENT_DEVICE_DELETED' ||
    action === 'CLIENT_DEVICE_REVOKED' ||
    action === 'CLIENT_DEVICE_RESTORED' ||
    action === 'CLIENT_DIAGNOSTIC_DELETED' ||
    action === 'TOKEN_CREATED' ||
    action === 'TOKEN_REVOKED' ||
    action === 'PROVIDER_CREDENTIAL_UPDATED' ||
    action === 'PROVIDER_CREDENTIAL_CLEARED' ||
    action === 'ROLE_DELETED' ||
    action === 'QUOTA_UPDATED'
  ) {
    return 'badge-warn'
  }
  if (
    action === 'ENTERPRISE_CONFIG_UPDATED' ||
    action === 'FEDERATION_CONFIG_UPDATED' ||
    action === 'SCIM_DIRECTORY_SYNCED' ||
    action === 'USER_CREATED' ||
    action === 'USER_ORG_UPDATED' ||
    action.startsWith('ROLE_') ||
    action.startsWith('MFA_') ||
    action.startsWith('ORG_') ||
    action.startsWith('PLUGIN_')
  ) {
    return 'badge-info'
  }
  return ''
}

async function downloadExport(): Promise<void> {
  if (exporting.value) return
  exporting.value = true
  error.value = ''
  try {
    const blob = await exportAudit(filters())
    downloadBlob(blob, `audit-${new Date().toISOString().slice(0, 10)}.csv`)
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    exporting.value = false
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
        <RouterLink to="/settings" class="btn">保留策略</RouterLink>
        <button type="button" class="btn" :disabled="exporting" @click="downloadExport">
          <svg class="i"><use href="#i-download" /></svg>
          {{ exporting ? '导出中…' : '导出' }}
        </button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>

    <article class="card">
      <div class="toolbar">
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
        <div class="seg" role="group" aria-label="结果筛选">
          <button type="button" :class="{ active: outcome === '' }" @click="setOutcome('')">全部</button>
          <button type="button" :class="{ active: outcome === 'SUCCESS' }" @click="setOutcome('SUCCESS')">成功</button>
          <button type="button" :class="{ active: outcome === 'FAILURE' }" @click="setOutcome('FAILURE')">失败</button>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" @click="resetFilters">重置</button>
        <span class="filter-count spacer tiny muted">
          共 <b class="num">{{ total }}</b> 条记录
        </span>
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
          <tbody v-if="loading">
            <tr>
              <td colspan="7">
                <div class="loading-row"><span class="spinner" aria-hidden="true"></span>加载中…</div>
              </td>
            </tr>
          </tbody>
          <tbody v-else-if="items.length === 0">
            <tr>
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
          </tbody>
          <template v-else>
            <tbody v-for="group in groupedItems" :key="group.key">
              <tr class="group-row">
                <td colspan="7">{{ group.label }}</td>
              </tr>
              <tr
                v-for="entry in group.items"
                :key="entry.id"
                class="row-click"
                @click="selectedEntry = entry"
              >
                <td class="cell-mono nowrap">{{ formatClock(entry.createdAt) }}</td>
                <td>
                  <div class="cell-flex">
                    <span class="avatar sm" aria-hidden="true">
                      {{ entry.actor.slice(0, 1).toUpperCase() }}
                    </span>
                    <span class="break-text">{{ entry.actor }}</span>
                  </div>
                </td>
                <td>
                  <span class="badge" :class="actionTone(entry.action)">{{ actionLabel(entry.action) }}</span>
                </td>
                <td
                  class="cell-mono target-cell"
                  :title="entry.targetId ? `${entry.targetId}${entry.targetType ? ` (${entry.targetType})` : ''}` : undefined"
                >
                  <span class="target-id">{{ shortTarget(entry.targetId) }}</span>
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
                  <div class="audit-detail" :title="entry.detail ?? undefined">{{ entry.detail ?? '—' }}</div>
                </td>
              </tr>
            </tbody>
          </template>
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

    <template v-if="selectedEntry">
      <div class="drawer-backdrop" @click="selectedEntry = null"></div>
      <aside class="drawer" role="dialog" aria-modal="true" aria-label="审计事件详情">
        <header class="drawer-head">
          <div>
            <div class="drawer-title">{{ actionLabel(selectedEntry.action) }} · {{ selectedEntry.actor }}</div>
            <div class="drawer-sub">
              {{ formatFull(selectedEntry.createdAt) }} · {{ selectedEntry.ipAddress ?? '未知 IP' }} ·
              {{ selectedEntry.outcome === 'SUCCESS' ? '成功' : '失败' }}
            </div>
          </div>
          <button type="button" class="modal-close" aria-label="关闭" @click="selectedEntry = null">×</button>
        </header>
        <div class="drawer-body">
          <section class="drawer-section">
            <div class="sec-title">事件信息</div>
            <dl class="dl">
              <dt>时间</dt>
              <dd>{{ formatFull(selectedEntry.createdAt) }}</dd>
              <dt>操作人</dt>
              <dd>{{ selectedEntry.actor }}</dd>
              <dt>动作</dt>
              <dd>
                <span class="badge" :class="actionTone(selectedEntry.action)">
                  {{ actionLabel(selectedEntry.action) }}
                </span>
              </dd>
              <dt>对象</dt>
              <dd class="mono">
                <template v-if="selectedEntry.targetId || selectedEntry.targetType">
                  {{ selectedEntry.targetId ?? '—' }}
                  <span v-if="selectedEntry.targetType" class="muted">（{{ selectedEntry.targetType }}）</span>
                </template>
                <template v-else>—</template>
              </dd>
              <dt>来源 IP</dt>
              <dd class="mono">{{ selectedEntry.ipAddress ?? '—' }}</dd>
              <dt>结果</dt>
              <dd>
                <span class="badge" :class="selectedEntry.outcome === 'SUCCESS' ? 'badge-ok' : 'badge-bad'">
                  <span class="dot"></span>{{ selectedEntry.outcome === 'SUCCESS' ? '成功' : '失败' }}
                </span>
              </dd>
            </dl>
          </section>
          <section class="drawer-section">
            <div class="sec-title">事件详情</div>
            <div class="code audit-code">
              <span>{{ selectedEntry.detail || '—' }}</span>
              <button
                v-if="selectedEntry.detail"
                type="button"
                class="icon-btn"
                aria-label="复制详情"
                title="复制详情"
                @click="copyDetail"
              >
                <svg class="i"><use href="#i-copy" /></svg>
              </button>
            </div>
          </section>
          <div class="callout neutral">
            <svg><use href="#i-info" /></svg>
            <span>审计记录只追加不可修改，保留期在“系统设置 → 会话与审计”中配置。</span>
          </div>
        </div>
        <footer class="drawer-foot">
          <button type="button" class="btn btn-primary" @click="selectedEntry = null">关闭</button>
        </footer>
      </aside>
    </template>
  </section>
</template>

<style scoped>
.audit-table {
  min-width: 960px;
  table-layout: fixed;
}

.audit-table th:nth-child(1) {
  width: 88px;
}

.audit-table th:nth-child(2) {
  width: 132px;
}

.audit-table th:nth-child(3) {
  width: 104px;
}

.audit-table th:nth-child(4) {
  width: 168px;
}

.audit-table th:nth-child(5) {
  width: 122px;
}

.audit-table th:nth-child(6) {
  width: 72px;
}

.audit-table .badge {
  max-width: 100%;
  overflow: hidden;
}

.target-cell,
.audit-detail-cell {
  min-width: 0;
}

.target-id {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.audit-detail {
  width: 100%;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cell-flex {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.group-row td {
  padding: 6px 14px !important;
  background: var(--surface-2) !important;
  color: var(--ink-3);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.audit-code {
  align-items: flex-start;
  min-height: 0;
}

.audit-code > span {
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.icon-btn {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  flex: 0 0 auto;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: 7px;
  background: var(--surface);
  color: var(--ink-2);
  cursor: pointer;
}

.icon-btn:hover {
  border-color: var(--line-2);
  color: var(--ink);
}

.icon-btn .i {
  width: 14px;
  height: 14px;
}

@media (max-width: 1280px) {
  .audit-table {
    min-width: 0;
    table-layout: auto;
  }

  .audit-detail {
    max-width: 100%;
  }
}
</style>
