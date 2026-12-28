<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  createPlugin,
  deletePlugin,
  downloadPluginArtifact,
  fetchOrg,
  fetchOverview,
  fetchPlugins,
  updatePlugin,
  uploadPluginArtifact,
  type PluginCounts,
  type PluginEntry,
  type PluginGroup,
  type PluginInput,
} from '../api'
import { confirmAction } from '../confirm'
import { downloadBlob } from '../download'
import { formatBytes, formatDate } from '../format'
import { pendingPlugins } from '../nav-badge'

type PluginTab = 'ALL' | 'APPROVED' | 'REVIEW' | 'REJECTED' | 'DISABLED'

const PAGE_SIZE = 20

const groups = ref<PluginGroup[]>([])
const counts = ref<PluginCounts>({ ALL: 0, APPROVED: 0, REVIEW: 0, REJECTED: 0, DISABLED: 0 })
const total = ref(0)
const page = ref(0)
const departments = ref<string[]>([])
const indexUrl = ref('')
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const notice = ref('')
const editingId = ref('')
const editingEntry = ref<PluginEntry | null>(null)
const editingVersions = ref<PluginEntry[]>([])
const formOpen = ref(false)
const settingsOpen = ref(false)
const form = ref<PluginInput>(emptyForm())
const tab = ref<PluginTab>('ALL')
const typeFilter = ref('ALL')
const route = useRoute()
const query = ref(typeof route.query.q === 'string' ? route.query.q : '')
let filterTimer: ReturnType<typeof setTimeout> | undefined
let loadSeq = 0

type PluginView = 'list' | 'cards'
const VIEW_STORAGE_KEY = 'dsh-admin-plugins-view'

/** @returns the last view this browser chose, defaulting to cards. */
function initialView(): PluginView {
  try {
    return localStorage.getItem(VIEW_STORAGE_KEY) === 'list' ? 'list' : 'cards'
  } catch {
    return 'cards'
  }
}

const viewMode = ref<PluginView>(initialView())
const failedIcons = ref<string[]>([])
const editingArtifact = ref<PluginEntry | null>(null)
const artifactFile = ref<File | null>(null)

/** @param view - list or card layout. */
function setView(view: PluginView): void {
  viewMode.value = view
  try {
    localStorage.setItem(VIEW_STORAGE_KEY, view)
  } catch {
    // A browser that denies storage keeps the choice for this session only.
  }
}

/** @param entry - plugin row. @returns its remote icon URL, or an empty string for initials. */
function iconUrl(entry: PluginEntry): string {
  const value = entry.icon?.trim() ?? ''
  return /^https?:\/\//i.test(value) && !failedIcons.value.includes(value) ? value : ''
}

/** @param entry - plugin row whose remote icon failed to load. */
function failIcon(entry: PluginEntry): void {
  const value = entry.icon?.trim()
  if (value && !failedIcons.value.includes(value)) failedIcons.value = [...failedIcons.value, value]
}

/** @param entry - plugin row. @returns the icon text or the first characters of its title. */
function iconText(entry: PluginEntry): string {
  const icon = entry.icon?.trim() ?? ''
  if (icon && !/^https?:\/\//i.test(icon)) return icon.slice(0, 3).toUpperCase()
  const title = (entry.title || entry.name.split('/').pop() || entry.name).trim()
  const words = title.split(/[\s._-]+/).filter(Boolean)
  if (words.length > 1) return words.slice(0, 2).map(word => word[0]).join('').toUpperCase()
  return Array.from(title).slice(0, 2).join('').toUpperCase()
}

/** @param entry - plugin row. @returns a stable palette index for its icon. */
function iconTone(entry: PluginEntry): number {
  let hash = 0
  for (const character of entry.name) hash = (hash * 31 + (character.codePointAt(0) ?? 0)) % 6
  return hash
}

/** @param entry - plugin row. @returns its comma-separated tags. */
function entryTags(entry: PluginEntry): string[] {
  return (entry.tags ?? '').split(/[,，]/).map(tag => tag.trim()).filter(Boolean)
}

/** @param value - ISO timestamp. @returns compact Chinese relative time. */
function relativeTime(value: string): string {
  const time = new Date(value).getTime()
  if (Number.isNaN(time)) return '—'
  const minutes = Math.floor((Date.now() - time) / 60_000)
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return `${minutes} 分钟前`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} 小时前`
  const days = Math.floor(hours / 24)
  if (days === 1) return '昨天'
  if (days < 30) return `${days} 天前`
  return new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short' }).format(new Date(time))
}

const pluginTypes = [
  { value: 'PLUGIN', label: '插件' },
  { value: 'MCP', label: 'MCP' },
  { value: 'SKILL', label: 'Skill' },
  { value: 'CONNECTOR', label: '连接器' },
  { value: 'EXPERT_APP', label: '专家应用' },
  { value: 'OTHER', label: '其他' },
]

/** @param type - entry type code. @returns its display label. */
function typeLabel(type: string): string {
  return pluginTypes.find((item) => item.value === type)?.label ?? type
}

const filteredRows = computed(() =>
  groups.value.map((group) => ({ group, entry: group.primary })),
)

const pageCount = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)))

const tabs: Array<{ id: PluginTab; label: string }> = [
  { id: 'ALL', label: '全部' },
  { id: 'REVIEW', label: '待审核' },
  { id: 'APPROVED', label: '已上架' },
  { id: 'DISABLED', label: '已停用' },
  { id: 'REJECTED', label: '已驳回' },
]

function emptyForm(): PluginInput {
  return {
    name: '',
    title: '',
    version: '',
    spec: '',
    registry: '',
    description: '',
    icon: '',
    tags: '',
    visibility: 'ALL',
    distribution: 'OPTIONAL',
    type: 'PLUGIN',
    status: 'REVIEW',
  }
}

function distributionLabel(distribution: string): string {
  if (distribution === 'REQUIRED') return '必装'
  if (distribution === 'RECOMMENDED') return '推荐'
  return '可选'
}

function statusLabel(status: PluginEntry['status']): string {
  if (status === 'APPROVED') return '已上架'
  if (status === 'REJECTED') return '已驳回'
  if (status === 'DISABLED') return '已停用'
  return '待审核'
}

function statusClass(status: PluginEntry['status']): string {
  if (status === 'APPROVED') return 'badge-ok'
  if (status === 'REJECTED' || status === 'DISABLED') return 'badge-bad'
  return 'badge-warn'
}

function entryInput(entry: PluginEntry, status: PluginEntry['status'] = entry.status): PluginInput {
  return {
    name: entry.name,
    title: entry.title,
    version: entry.version,
    spec: entry.spec,
    registry: entry.registry ?? '',
    description: entry.description ?? '',
    icon: entry.icon ?? '',
    tags: entry.tags ?? '',
    visibility: entry.visibility,
    distribution: entry.distribution,
    type: entry.type,
    status,
  }
}

async function setStatus(entry: PluginEntry, status: PluginEntry['status']): Promise<void> {
  error.value = ''
  notice.value = ''
  try {
    await updatePlugin(entry.id, entryInput(entry, status))
    const name = entry.title || entry.name
    if (status === 'APPROVED') notice.value = `${name} 已上架`
    else if (status === 'REJECTED') notice.value = `${name} 已标记为未通过`
    else if (status === 'DISABLED') notice.value = `${name} 已停用`
    else notice.value = `${name} 已进入审核`
    await loadPlugins()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  }
}

async function loadPlugins(): Promise<void> {
  const seq = ++loadSeq
  loading.value = true
  error.value = ''
  try {
    const response = await fetchPlugins({
      query: query.value.trim(),
      status: tab.value,
      type: typeFilter.value,
      page: page.value,
      size: PAGE_SIZE,
    })
    if (seq !== loadSeq) return
    groups.value = response.items
    counts.value = response.counts
    total.value = response.total
    page.value = response.page
    pendingPlugins.value = response.counts.REVIEW
    if (response.items.length === 0 && response.page > 0 && response.total > 0) {
      page.value = Math.max(0, Math.ceil(response.total / PAGE_SIZE) - 1)
      await loadPlugins()
    }
  } catch (failure) {
    if (seq === loadSeq) {
      error.value = failure instanceof Error ? failure.message : String(failure)
    }
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

async function loadMeta(): Promise<void> {
  const [overviewResult, orgResult] = await Promise.allSettled([fetchOverview(), fetchOrg()])
  if (overviewResult.status === 'fulfilled') indexUrl.value = overviewResult.value.indexUrl
  if (orgResult.status === 'fulfilled') {
    departments.value = orgResult.value.units.map((unit) => unit.department)
  }
}

async function load(): Promise<void> {
  await loadPlugins()
  await loadMeta()
}

function changePage(delta: number): void {
  const next = page.value + delta
  if (next < 0 || next >= pageCount.value) return
  page.value = next
  void loadPlugins()
}

function startCreate(): void {
  editingId.value = ''
  editingEntry.value = null
  editingVersions.value = []
  editingArtifact.value = null
  artifactFile.value = null
  form.value = emptyForm()
  formOpen.value = true
}

function startEdit(entry: PluginEntry): void {
  editingId.value = entry.id
  editingEntry.value = entry
  editingVersions.value = groups.value.find((group) => group.name === entry.name)?.versions ?? [entry]
  editingArtifact.value = entry.artifactSize === null && entry.submittedBy === null ? null : entry
  artifactFile.value = null
  form.value = {
    name: entry.name,
    title: entry.title,
    version: entry.version,
    spec: entry.spec,
    registry: entry.registry ?? '',
    description: entry.description ?? '',
    icon: entry.icon ?? '',
    tags: entry.tags ?? '',
    visibility: entry.visibility,
    distribution: entry.distribution,
    type: entry.type,
    status: entry.status,
  }
  formOpen.value = true
}

function cancel(): void {
  formOpen.value = false
  editingId.value = ''
  editingEntry.value = null
  editingVersions.value = []
  editingArtifact.value = null
  artifactFile.value = null
  form.value = emptyForm()
}

function onArtifactChange(event: Event): void {
  const input = event.target as HTMLInputElement
  artifactFile.value = input.files?.[0] ?? null
}

async function downloadArtifact(entry: PluginEntry): Promise<void> {
  error.value = ''
  notice.value = ''
  try {
    const blob = await downloadPluginArtifact(entry.id)
    downloadBlob(
      blob,
      `${entry.name.replace(/^@/u, '').replaceAll('/', '-')}-${entry.version}.tgz`,
    )
    notice.value = '插件包已下载'
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  }
}

type PluginDecision = 'APPROVED' | 'REJECTED'

async function save(decision?: PluginDecision): Promise<void> {
  saving.value = true
  error.value = ''
  notice.value = ''
  const status = decision ?? form.value.status
  try {
    let saved: PluginEntry
    if (editingId.value) {
      saved = await updatePlugin(editingId.value, { ...form.value, status })
      if (decision === 'APPROVED') notice.value = '插件已通过并上架'
      else if (decision === 'REJECTED') notice.value = '插件已标记为未通过'
      else notice.value = '插件已更新'
    } else {
      saved = await createPlugin({ ...form.value, status })
      notice.value = '插件已创建'
    }
    if (artifactFile.value) {
      saved = await uploadPluginArtifact(saved.id, artifactFile.value)
      if (decision === undefined) {
        notice.value = '插件包已上传，条目进入待审核'
      } else {
        await updatePlugin(saved.id, entryInput(saved, decision))
      }
    }
    cancel()
    await loadPlugins()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    saving.value = false
  }
}

async function remove(entry: PluginEntry): Promise<void> {
  if (
    !(await confirmAction({
      title: '删除插件',
      message: `确定删除 ${entry.title || entry.name} ${entry.version}？`,
      confirmText: '删除',
      danger: true,
    }))
  ) {
    return
  }
  error.value = ''
  notice.value = ''
  try {
    await deletePlugin(entry.id)
    notice.value = '插件已删除'
    await loadPlugins()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  }
}

async function copyIndex(): Promise<void> {
  try {
    await navigator.clipboard.writeText(indexUrl.value)
    notice.value = '索引地址已复制'
  } catch {
    error.value = '复制失败，请手动选择地址'
  }
}

watch([tab, typeFilter], () => {
  page.value = 0
  if (filterTimer !== undefined) clearTimeout(filterTimer)
  void loadPlugins()
})

watch(query, () => {
  page.value = 0
  if (filterTimer !== undefined) clearTimeout(filterTimer)
  filterTimer = setTimeout(() => {
    filterTimer = undefined
    void loadPlugins()
  }, 250)
})

onMounted(() => {
  void load()
})
onBeforeUnmount(() => {
  if (filterTimer !== undefined) clearTimeout(filterTimer)
})
</script>

<template>
  <section class="page">
    <div class="page-head">
      <div>
        <h1 class="page-title">插件市场</h1>
        <p class="page-sub">发布企业私有插件；已发布的条目会进入客户端“插件 → 发现”的企业私有市场索引。</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn" @click="settingsOpen = true">仓库设置</button>
        <button type="button" class="btn btn-primary" @click="startCreate">
          <svg class="i"><use href="#i-upload" /></svg>
          上传插件
        </button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="notice" class="alert alert-success" role="status">{{ notice }}</div>

    <article class="card">
      <div class="toolbar">
        <div class="seg" role="group" aria-label="插件状态">
          <button
            v-for="item in tabs"
            :key="item.id"
            type="button"
            :class="{ active: tab === item.id }"
            @click="tab = item.id"
          >
            {{ item.label }} <span class="count">{{ counts[item.id] }}</span>
          </button>
        </div>
        <div class="field-search plugin-search">
          <svg class="i"><use href="#i-search" /></svg>
          <input v-model="query" class="input" placeholder="搜索插件名称或标识" aria-label="搜索插件" />
        </div>
        <select v-model="typeFilter" class="select plugin-type-filter" aria-label="按类型筛选">
          <option value="ALL">全部类型</option>
          <option v-for="item in pluginTypes" :key="item.value" :value="item.value">
            {{ item.label }}
          </option>
        </select>
        <div class="seg spacer" role="group" aria-label="切换插件显示方式">
          <button
            type="button"
            :class="{ active: viewMode === 'cards' }"
            :aria-pressed="viewMode === 'cards'"
            @click="setView('cards')"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-grid" /></svg>
            卡片
          </button>
          <button
            type="button"
            :class="{ active: viewMode === 'list' }"
            :aria-pressed="viewMode === 'list'"
            @click="setView('list')"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-menu" /></svg>
            列表
          </button>
        </div>
      </div>

      <div v-if="viewMode === 'list'" class="table-wrap">
        <table v-table-labels>
          <thead>
            <tr>
              <th>插件</th>
              <th>类型</th>
              <th>版本</th>
              <th>状态</th>
              <th>分发</th>
              <th>可见范围</th>
              <th>标签</th>
              <th class="num">安装数</th>
              <th class="num">下载次数</th>
              <th class="num">调用次数</th>
              <th>更新时间</th>
              <th class="num">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="loading && groups.length === 0">
              <td colspan="12">
                <div class="loading-row"><span class="spinner" aria-hidden="true"></span>加载中…</div>
              </td>
            </tr>
            <tr v-else-if="filteredRows.length === 0">
              <td colspan="12">
                <div class="empty">
                  <span class="empty-icon">
                    <svg viewBox="0 0 24 24"><use href="#i-box" /></svg>
                  </span>
                  <span class="empty-title">没有匹配的插件</span>
                  <span class="empty-sub">切换状态标签，或调整搜索关键词。</span>
                </div>
              </td>
            </tr>
            <tr v-for="row in filteredRows" :key="row.group.name">
              <td class="cell-main">
                <div class="cell-stack">
                  <span class="cell-title">{{ row.entry.title || row.entry.name }}</span>
                  <span class="cell-sub mono truncate" :title="row.entry.name">{{ row.entry.name }}</span>
                  <span v-if="row.entry.submittedBy" class="cell-sub submitted-line">
                    客户端提交 · {{ row.entry.submittedBy }} · {{ relativeTime(row.entry.submittedAt ?? row.entry.createdAt) }}
                  </span>
                </div>
              </td>
              <td>
                <span class="badge type-tag" :data-type="row.entry.type">{{ typeLabel(row.entry.type) }}</span>
              </td>
              <td class="cell-mono nowrap">
                {{ row.entry.version }}
                <span v-if="row.group.versions.length > 1" class="cell-sub version-count">
                  共 {{ row.group.versions.length }} 个版本
                </span>
              </td>
              <td>
                <span class="badge" :class="statusClass(row.entry.status)">{{ statusLabel(row.entry.status) }}</span>
              </td>
              <td>
                <span
                  class="badge"
                  :class="row.entry.distribution === 'REQUIRED' ? 'badge-warn' : 'badge-outline'"
                >
                  {{ distributionLabel(row.entry.distribution) }}
                </span>
              </td>
              <td class="cell-muted">{{ row.entry.visibility === 'ALL' ? '全部组织' : row.entry.visibility }}</td>
              <td class="cell-muted">{{ row.entry.tags || '—' }}</td>
              <td class="num">{{ row.entry.installs }}</td>
              <td class="num">{{ row.entry.downloads }}</td>
              <td class="num">{{ row.entry.calls }}</td>
              <td class="cell-muted nowrap">{{ formatDate(row.entry.updatedAt) }}</td>
              <td>
                <div class="table-actions">
                  <template v-if="row.entry.status === 'REVIEW'">
                    <button
                      type="button"
                      class="btn btn-sm btn-primary"
                      @click="setStatus(row.entry, 'APPROVED')"
                    >通过</button>
                    <button
                      type="button"
                      class="btn btn-sm btn-danger"
                      @click="setStatus(row.entry, 'REJECTED')"
                    >不通过</button>
                  </template>
                  <button
                    v-else-if="row.entry.status === 'DISABLED'"
                    type="button"
                    class="btn btn-sm"
                    @click="setStatus(row.entry, 'APPROVED')"
                  >恢复</button>
                  <button
                    v-else-if="row.entry.status === 'REJECTED'"
                    type="button"
                    class="btn btn-sm"
                    @click="setStatus(row.entry, 'APPROVED')"
                  >通过</button>
                  <button
                    v-else
                    type="button"
                    class="btn btn-sm"
                    @click="setStatus(row.entry, 'DISABLED')"
                  >停用</button>
                  <button
                    v-if="row.entry.artifactSize !== null"
                    type="button"
                    class="btn btn-sm"
                    @click="downloadArtifact(row.entry)"
                  >下载包</button>
                  <button type="button" class="btn btn-sm" @click="startEdit(row.entry)">编辑</button>
                  <button type="button" class="btn btn-sm btn-danger" @click="remove(row.entry)">删除</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-else class="card-body">
        <div v-if="loading && groups.length === 0" class="loading-row">
          <span class="spinner" aria-hidden="true"></span>加载中…
        </div>
        <div v-else-if="filteredRows.length === 0" class="empty">
          <span class="empty-icon">
            <svg viewBox="0 0 24 24"><use href="#i-box" /></svg>
          </span>
          <span class="empty-title">没有匹配的插件</span>
          <span class="empty-sub">切换状态标签，或调整搜索关键词。</span>
        </div>
        <ul v-else class="plugin-grid">
          <li
            v-for="row in filteredRows"
            :key="row.group.name"
            class="card plugin-card row-click"
            :class="{ 'is-review': row.entry.status === 'REVIEW' }"
            @click="startEdit(row.entry)"
          >
            <div class="card-body plugin-card-body">
              <div class="row-top">
                <span class="plugin-icon" :class="`tone-${iconTone(row.entry)}`" aria-hidden="true">
                  <img v-if="iconUrl(row.entry)" :src="iconUrl(row.entry)" alt="" @error="failIcon(row.entry)" />
                  <template v-else>{{ iconText(row.entry) }}</template>
                </span>
                <div class="grow">
                  <div class="cell-title">{{ row.entry.title || row.entry.name }}</div>
                  <div class="cell-sub mono truncate" :title="row.entry.name">{{ row.entry.name }}</div>
                </div>
                <span class="badge" :class="statusClass(row.entry.status)">{{ statusLabel(row.entry.status) }}</span>
              </div>
              <p class="plugin-card-desc">{{ row.entry.description || '暂无说明' }}</p>
              <div class="row-wrap" style="gap: 5px">
                <span class="tag type-tag" :data-type="row.entry.type">{{ typeLabel(row.entry.type) }}</span>
                <span class="tag">v{{ row.entry.version }}</span>
                <span v-if="row.group.versions.length > 1" class="tag">
                  共 {{ row.group.versions.length }} 个版本
                </span>
                <span class="tag" :class="row.entry.distribution === 'REQUIRED' ? 'amber' : 'blue'">
                  {{ distributionLabel(row.entry.distribution) }}
                </span>
                <span class="tag">{{ row.entry.visibility === 'ALL' ? '全部组织' : row.entry.visibility }}</span>
                <span v-if="row.entry.submittedBy" class="tag amber">客户端提交</span>
                <span v-for="tag in entryTags(row.entry)" :key="tag" class="tag">{{ tag }}</span>
              </div>
            </div>
            <div class="card-foot plugin-card-foot">
              <div class="meta-list">
                <template v-if="row.entry.status === 'REVIEW' && row.entry.submittedBy">
                  <span>{{ row.entry.submittedBy }} · {{ relativeTime(row.entry.submittedAt ?? row.entry.createdAt) }}提交</span>
                </template>
                <template v-else>
                  <span>已安装 {{ row.entry.installs }} 台 · 下载 {{ row.entry.downloads }} 次 · 调用 {{ row.entry.calls }} 次</span>
                  <span>{{ row.entry.status === 'REVIEW' ? '提交于' : '更新于' }} {{ relativeTime(row.entry.updatedAt) }}</span>
                </template>
              </div>
              <button
                v-if="row.entry.status === 'REVIEW'"
                type="button"
                class="btn-link"
                @click.stop="startEdit(row.entry)"
              >审核</button>
              <button
                v-else
                type="button"
                class="btn btn-sm"
                @click.stop="startEdit(row.entry)"
              >管理</button>
            </div>
          </li>
        </ul>
      </div>

      <div v-if="total > 0" class="pagination">
        <span>第 {{ page + 1 }} / {{ pageCount }} 页 · 共 {{ total }} 个插件包</span>
        <div class="pagination-actions">
          <button type="button" class="btn btn-sm" :disabled="page === 0 || loading" @click="changePage(-1)">
            上一页
          </button>
          <button type="button" class="btn btn-sm" :disabled="page + 1 >= pageCount || loading" @click="changePage(1)">
            下一页
          </button>
        </div>
      </div>
    </article>

    <template v-if="formOpen">
      <div class="drawer-backdrop" @click="cancel"></div>
      <aside class="drawer wide" role="dialog" aria-modal="true" aria-label="插件条目">
        <header class="drawer-head">
          <div>
            <div class="drawer-title">{{ editingId ? '管理插件' : '上传插件' }}</div>
            <div class="drawer-sub">打包为 .tgz 后可审核并分发给客户端</div>
          </div>
          <button type="button" class="modal-close" aria-label="关闭" @click="cancel">×</button>
        </header>
        <div class="drawer-body">
          <div v-if="editingEntry" class="profile">
            <span class="plugin-icon" :class="`tone-${iconTone(editingEntry)}`" aria-hidden="true">
              <img v-if="iconUrl(editingEntry)" :src="iconUrl(editingEntry)" alt="" @error="failIcon(editingEntry)" />
              <template v-else>{{ iconText(editingEntry) }}</template>
            </span>
            <div class="grow" style="min-width: 0">
              <div class="profile-name">
                <span class="truncate">{{ editingEntry.title || editingEntry.name }}</span>
                <span class="badge" :class="statusClass(editingEntry.status)">{{ statusLabel(editingEntry.status) }}</span>
              </div>
              <div class="profile-sub truncate">
                {{ editingEntry.name }} · {{ typeLabel(editingEntry.type) }} · v{{ editingEntry.version }}<template v-if="editingEntry.submittedBy"> · 客户端提交</template>
              </div>
            </div>
          </div>
          <section v-if="editingVersions.length > 1" class="drawer-section">
            <div class="sec-title">版本记录（{{ editingVersions.length }}）</div>
            <div class="version-list">
              <button
                v-for="version in editingVersions"
                :key="version.id"
                type="button"
                class="version-row"
                :class="{ active: version.id === editingId }"
                @click="startEdit(version)"
              >
                <span class="mono">v{{ version.version }}</span>
                <span class="badge" :class="statusClass(version.status)">{{ statusLabel(version.status) }}</span>
                <span class="version-meta">{{ relativeTime(version.updatedAt) }}</span>
              </button>
            </div>
          </section>
          <section class="drawer-section">
            <div class="sec-title">基本信息</div>
            <div class="form-grid">
              <div class="field">
                <label class="field-label" for="plugin-name">包名</label>
                <input id="plugin-name" v-model="form.name" class="input mono" placeholder="@acme/dsh-plugin" />
              </div>
              <div class="field">
                <label class="field-label" for="plugin-title">显示名称</label>
                <input id="plugin-title" v-model="form.title" class="input" placeholder="企业知识库连接器" />
              </div>
              <div class="field">
                <label class="field-label" for="plugin-version">版本</label>
                <input id="plugin-version" v-model="form.version" class="input mono" placeholder="1.0.0" />
              </div>
              <div class="field">
                <label class="field-label" for="plugin-registry">注册表</label>
                <input id="plugin-registry" v-model="form.registry" class="input" placeholder="https://npm.example.com" />
              </div>
              <div class="field span-2">
                <label class="field-label" for="plugin-spec">安装 spec</label>
                <div class="row">
                  <input
                    id="plugin-spec"
                    v-model="form.spec"
                    class="input grow"
                    placeholder="@acme/dsh-plugin@1.0.0"
                    :disabled="editingArtifact !== null"
                  />
                  <button
                    v-if="editingArtifact"
                    type="button"
                    class="btn"
                    @click="downloadArtifact(editingArtifact)"
                  >下载插件包</button>
                </div>
                <span v-if="editingArtifact" class="field-hint">
                  当前插件包由管理端托管，安装 spec 不可修改；审核通过后其他客户端会按此地址安装。
                </span>
              </div>
              <div class="field span-2">
                <label class="field-label" for="plugin-artifact">插件包</label>
                <input
                  id="plugin-artifact"
                  class="input"
                  type="file"
                  accept=".tgz,application/gzip"
                  @change="onArtifactChange"
                />
                <span class="field-hint">
                  可选。上传 .tgz 后会替换现有插件包并把条目置为待审核，审核通过后才对客户端分发。
                </span>
              </div>
              <div class="field">
                <label class="field-label" for="plugin-status">状态</label>
                <select id="plugin-status" v-model="form.status" class="select">
                  <option value="APPROVED">已上架</option>
                  <option value="REVIEW">待审核</option>
                  <option value="REJECTED">已驳回</option>
                  <option value="DISABLED">已停用</option>
                </select>
              </div>
            </div>
          </section>
          <section class="drawer-section">
            <div class="sec-title">市场信息</div>
            <div class="form-grid">
              <div class="field">
                <label class="field-label" for="plugin-type">类型</label>
                <select id="plugin-type" v-model="form.type" class="select">
                  <option v-for="item in pluginTypes" :key="item.value" :value="item.value">
                    {{ item.label }}
                  </option>
                </select>
              </div>
              <div class="field">
                <label class="field-label" for="plugin-distribution">分发级别</label>
                <select id="plugin-distribution" v-model="form.distribution" class="select">
                  <option value="OPTIONAL">可选安装</option>
                  <option value="RECOMMENDED">推荐安装</option>
                  <option value="REQUIRED">强制安装</option>
                </select>
              </div>
              <div class="field">
                <label class="field-label" for="plugin-visibility">可见范围</label>
                <select id="plugin-visibility" v-model="form.visibility" class="select">
                  <option value="ALL">全部组织</option>
                  <option v-for="department in departments" :key="department" :value="department">
                    {{ department }}
                  </option>
                </select>
              </div>
              <div class="field">
                <label class="field-label" for="plugin-icon">图标</label>
                <input id="plugin-icon" v-model="form.icon" class="input" placeholder="KB 或 https://…" />
              </div>
              <div class="field">
                <label class="field-label" for="plugin-tags">标签</label>
                <input id="plugin-tags" v-model="form.tags" class="input" placeholder="知识库,推荐" />
              </div>
              <div class="field span-2">
                <label class="field-label" for="plugin-description">说明</label>
                <textarea
                  id="plugin-description"
                  v-model="form.description"
                  class="textarea"
                  rows="5"
                  placeholder="插件用途与权限说明"
                />
              </div>
            </div>
          </section>
          <section v-if="editingEntry" class="drawer-section">
            <div class="sec-title">客户端介绍</div>
            <div v-if="editingEntry.detail" class="plugin-detail-doc">{{ editingEntry.detail }}</div>
            <div v-else class="field-hint">
              该条目未携带客户端详情介绍；从客户端重新提交的插件会自动带上 locale 说明与 README 内容。
            </div>
          </section>
          <section v-if="editingEntry" class="drawer-section">
            <div class="sec-title">提交信息</div>
            <dl class="dl">
              <dt>插件标识</dt>
              <dd class="mono">{{ editingEntry.name }}</dd>
              <template v-if="editingEntry.submittedBy">
                <dt>提交人</dt>
                <dd>{{ editingEntry.submittedBy }} · {{ relativeTime(editingEntry.submittedAt ?? editingEntry.createdAt) }}</dd>
              </template>
              <dt>安装包</dt>
              <dd>
                <template v-if="editingEntry.artifactSize !== null">
                  {{ formatBytes(editingEntry.artifactSize) }}
                </template>
                <template v-else>未上传</template>
              </dd>
              <dt>更新时间</dt>
              <dd>{{ formatDate(editingEntry.updatedAt) }}</dd>
            </dl>
          </section>
          <div class="callout neutral">
            <svg><use href="#i-info" /></svg>
            <span>通过审核后条目会立即进入客户端“插件 → 发现”的企业私有市场索引，可按可见范围分发。</span>
          </div>
        </div>
        <footer class="drawer-foot">
          <button
            v-if="editingEntry && editingEntry.artifactSize !== null"
            type="button"
            class="btn btn-sm"
            @click="downloadArtifact(editingEntry)"
          >下载插件包</button>
          <button
            v-if="editingEntry"
            type="button"
            class="btn btn-sm btn-danger"
            @click="remove(editingEntry)"
          >删除</button>
          <span class="grow"></span>
          <button type="button" class="btn" @click="cancel">取消</button>
          <template v-if="editingEntry && (editingEntry.status === 'REVIEW' || editingEntry.status === 'REJECTED')">
            <button
              v-if="editingEntry.status === 'REVIEW'"
              type="button"
              class="btn btn-danger"
              :disabled="saving"
              @click="save('REJECTED')"
            >{{ saving ? '处理中…' : '不通过' }}</button>
            <button
              type="button"
              class="btn btn-primary"
              :disabled="saving"
              @click="save('APPROVED')"
            >{{ saving ? '处理中…' : editingEntry.status === 'REVIEW' ? '通过并上架' : '通过' }}</button>
          </template>
          <button v-else type="button" class="btn btn-primary" :disabled="saving" @click="save()">
            {{ saving ? '保存中…' : '保存插件' }}
          </button>
        </footer>
      </aside>
    </template>

    <template v-if="settingsOpen">
      <div class="drawer-backdrop" @click="settingsOpen = false"></div>
      <aside class="drawer" role="dialog" aria-modal="true" aria-label="私有插件仓库设置">
        <header class="drawer-head">
          <div>
            <div class="drawer-title">仓库设置</div>
            <div class="drawer-sub">企业私有插件索引与客户端提交策略</div>
          </div>
          <button type="button" class="modal-close" aria-label="关闭" @click="settingsOpen = false">×</button>
        </header>
        <div class="drawer-body">
          <section class="drawer-section">
            <div class="sec-title">私有市场索引</div>
            <div class="code">
              <span class="truncate">{{ indexUrl || '加载中…' }}</span>
              <button
                type="button"
                class="icon-btn"
                aria-label="复制索引地址"
                title="复制"
                @click="copyIndex"
              >
                <svg class="i"><use href="#i-copy" /></svg>
              </button>
            </div>
            <p class="field-hint" style="margin-top: 8px">
              客户端“插件 → 发现”会读取该索引并展示可见范围内的已上架插件。
            </p>
          </section>
        </div>
        <footer class="drawer-foot">
          <button type="button" class="btn" @click="settingsOpen = false">关闭</button>
          <button type="button" class="btn btn-primary" @click="copyIndex">复制地址</button>
        </footer>
      </aside>
    </template>
  </section>
</template>

<style scoped>
.type-tag[data-type='PLUGIN'] {
  background: var(--brand-soft);
  border-color: var(--brand-line);
  color: var(--brand-ink);
}

.type-tag[data-type='MCP'] {
  background: #f3e8ff;
  border-color: #dcc8f7;
  color: #7e22ce;
}

.type-tag[data-type='SKILL'] {
  background: var(--ok-soft);
  border-color: var(--ok-line);
  color: var(--ok);
}

.type-tag[data-type='CONNECTOR'] {
  background: var(--info-soft);
  border-color: var(--info-line);
  color: var(--info);
}

.type-tag[data-type='EXPERT_APP'] {
  background: var(--warn-soft);
  border-color: var(--warn-line);
  color: var(--warn);
}

.type-tag[data-type='OTHER'] {
  background: var(--surface-3);
  border-color: var(--line-2);
  color: var(--ink-2);
}

.filter-bar .tab svg {
  width: 13px;
  height: 13px;
  flex: 0 0 auto;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.plugin-search {
  max-width: 240px;
  flex: 1 1 200px;
}

.plugin-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.plugin-card {
  transition: border-color 0.14s ease, box-shadow 0.14s ease;
}

.plugin-card:hover {
  border-color: var(--line-2);
  box-shadow: var(--shadow-md);
}

.plugin-card.is-review {
  border-color: var(--warn-line);
}

.plugin-card-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.plugin-card-foot {
  margin-top: auto;
}

.plugin-icon {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 36px;
  height: 36px;
  overflow: hidden;
  border-radius: 9px;
  background: #e8edff;
  color: #3146c9;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.plugin-icon img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.plugin-icon.tone-1 {
  background: #e6f6ef;
  color: #0b7a54;
}

.plugin-icon.tone-2 {
  background: #fdf1df;
  color: #a16000;
}

.plugin-icon.tone-3 {
  background: #fdeaf1;
  color: #b33068;
}

.plugin-icon.tone-4 {
  background: #f0ebfe;
  color: #6733c7;
}

.plugin-icon.tone-5 {
  background: #e4f5fa;
  color: #0b6f8a;
}

.profile {
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
  margin-bottom: 2px;
}

.profile-name {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font-size: 14px;
  font-weight: 650;
}

.profile-sub {
  margin-top: 2px;
  color: var(--ink-3);
  font-size: 11.5px;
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

.plugin-card-desc {
  display: -webkit-box;
  min-height: 38px;
  margin: 0;
  overflow: hidden;
  color: var(--ink-3);
  font-size: 12px;
  line-height: 1.6;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.submitted-line {
  color: var(--brand);
  font-size: 11px;
}

.version-count {
  display: block;
  margin-top: 2px;
}

.version-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.version-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 7px 9px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface);
  color: inherit;
  font: inherit;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}

.version-row:hover {
  border-color: var(--line-2);
}

.version-row.active {
  border-color: var(--brand-line);
  background: var(--brand-soft);
  color: var(--brand-ink);
}

.version-meta {
  margin-left: auto;
  color: var(--ink-3);
  font-size: 11.5px;
}

.plugin-detail-doc {
  max-height: 320px;
  overflow: auto;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface);
  color: var(--ink-2);
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}

@media (max-width: 1100px) {
  .plugin-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 700px) {
  .plugin-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
