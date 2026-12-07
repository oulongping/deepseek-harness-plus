<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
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
  type PluginEntry,
  type PluginInput,
} from '../api'
import { formatBytes, formatDate } from '../format'

type PluginTab = 'ALL' | 'APPROVED' | 'REVIEW' | 'REJECTED' | 'DISABLED'

const plugins = ref<PluginEntry[]>([])
const departments = ref<string[]>([])
const indexUrl = ref('')
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const notice = ref('')
const editingId = ref('')
const editingEntry = ref<PluginEntry | null>(null)
const formOpen = ref(false)
const settingsOpen = ref(false)
const form = ref<PluginInput>(emptyForm())
const tab = ref<PluginTab>('ALL')
const route = useRoute()
const query = ref(typeof route.query.q === 'string' ? route.query.q : '')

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

const counts = computed(() => ({
  ALL: plugins.value.length,
  APPROVED: plugins.value.filter((entry) => entry.status === 'APPROVED').length,
  REVIEW: plugins.value.filter((entry) => entry.status === 'REVIEW').length,
  REJECTED: plugins.value.filter((entry) => entry.status === 'REJECTED').length,
  DISABLED: plugins.value.filter((entry) => entry.status === 'DISABLED').length,
}))

const filteredPlugins = computed(() => {
  const base =
    tab.value === 'ALL'
      ? plugins.value
      : plugins.value.filter((entry) => entry.status === tab.value)
  const needle = query.value.trim().toLowerCase()
  if (needle === '') return base
  return base.filter((entry) =>
    [entry.name, entry.title, entry.description, entry.tags]
      .filter((value): value is string => value !== null)
      .some((value) => value.toLowerCase().includes(needle)),
  )
})

const tabs: Array<{ id: PluginTab; label: string }> = [
  { id: 'ALL', label: '全部' },
  { id: 'APPROVED', label: '已上架' },
  { id: 'REVIEW', label: '审核中' },
  { id: 'REJECTED', label: '未通过' },
  { id: 'DISABLED', label: '已停用' },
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
  if (status === 'REJECTED') return '未通过'
  if (status === 'DISABLED') return '已停用'
  return '审核中'
}

function statusClass(status: PluginEntry['status']): string {
  if (status === 'APPROVED') return 'tag-ok'
  if (status === 'REJECTED' || status === 'DISABLED') return 'tag-bad'
  return 'tag-warn'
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
    await load()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  }
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [rows, overview, org] = await Promise.all([fetchPlugins(), fetchOverview(), fetchOrg()])
    plugins.value = rows
    indexUrl.value = overview.indexUrl
    departments.value = org.units.map((unit) => unit.department)
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    loading.value = false
  }
}

function startCreate(): void {
  editingId.value = ''
  editingEntry.value = null
  editingArtifact.value = null
  artifactFile.value = null
  form.value = emptyForm()
  formOpen.value = true
}

function startEdit(entry: PluginEntry): void {
  editingId.value = entry.id
  editingEntry.value = entry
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
    status: entry.status,
  }
  formOpen.value = true
}

function cancel(): void {
  formOpen.value = false
  editingId.value = ''
  editingEntry.value = null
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
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${entry.name.replace(/^@/u, '').replaceAll('/', '-')}-${entry.version}.tgz`
    anchor.click()
    URL.revokeObjectURL(url)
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
    await load()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    saving.value = false
  }
}

async function remove(entry: PluginEntry): Promise<void> {
  if (!window.confirm(`确定删除 ${entry.title || entry.name} ${entry.version}？`)) return
  error.value = ''
  notice.value = ''
  try {
    await deletePlugin(entry.id)
    notice.value = '插件已删除'
    await load()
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

onMounted(load)
</script>

<template>
  <section>
    <div class="page-head">
      <div>
        <h1 class="page-title">插件市场</h1>
        <p class="page-sub">发布企业私有插件；已发布的条目会进入客户端“插件 → 发现”的企业私有市场索引。</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn" @click="settingsOpen = true">仓库设置</button>
        <button type="button" class="btn btn-primary" @click="startCreate">上传插件</button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="notice" class="alert alert-success" role="status">{{ notice }}</div>

    <div class="plugin-toolbar">
      <div class="plugin-tabs">
        <button
          v-for="item in tabs"
          :key="item.id"
          type="button"
          class="plugin-tab"
          :class="{ active: tab === item.id }"
          @click="tab = item.id"
        >
          {{ item.label }} <span class="plugin-tab-count">{{ counts[item.id] }}</span>
        </button>
      </div>
      <div class="panel-tools">
        <input v-model="query" class="table-input" placeholder="搜索插件" aria-label="搜索插件" />
        <span class="tag">{{ filteredPlugins.length }} / {{ plugins.length }} 个版本</span>
        <div class="view-toggle" role="group" aria-label="切换插件显示方式">
          <button
            type="button"
            :class="{ active: viewMode === 'list' }"
            :aria-pressed="viewMode === 'list'"
            @click="setView('list')"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M3 4h10M3 8h10M3 12h10" />
            </svg>
            列表
          </button>
          <button
            type="button"
            :class="{ active: viewMode === 'cards' }"
            :aria-pressed="viewMode === 'cards'"
            @click="setView('cards')"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1" />
              <rect x="9" y="2.5" width="4.5" height="4.5" rx="1" />
              <rect x="2.5" y="9" width="4.5" height="4.5" rx="1" />
              <rect x="9" y="9" width="4.5" height="4.5" rx="1" />
            </svg>
            卡片
          </button>
        </div>
      </div>
    </div>

    <div v-if="formOpen" class="modal-backdrop" @click.self="cancel">
      <div class="modal plugin-modal" role="dialog" aria-modal="true" aria-label="插件条目">
        <header class="modal-header">
          <h2>{{ editingId ? '管理插件' : '上传插件' }}</h2>
          <button type="button" class="modal-close" aria-label="关闭" @click="cancel">×</button>
        </header>
        <div class="modal-body">
        <div class="grid-2">
          <div class="form-row">
            <label>包名</label>
            <input v-model="form.name" placeholder="@acme/dsh-plugin" />
          </div>
          <div class="form-row">
            <label>显示名称</label>
            <input v-model="form.title" placeholder="企业知识库连接器" />
          </div>
          <div class="form-row">
            <label>版本</label>
            <input v-model="form.version" placeholder="1.0.0" />
          </div>
          <div class="form-row">
            <label>安装 spec</label>
            <div class="spec-field">
              <input v-model="form.spec" placeholder="@acme/dsh-plugin@1.0.0" :disabled="editingArtifact !== null" />
              <button
                v-if="editingArtifact"
                type="button"
                class="btn btn-sm"
                @click="downloadArtifact(editingArtifact)"
              >下载插件包</button>
            </div>
            <div v-if="editingArtifact" class="artifact-note">
              当前插件包由管理端托管，安装 spec 不可修改；审核通过后其他客户端会按此地址安装。
            </div>
          </div>
          <div class="form-row">
            <label>插件包</label>
            <input type="file" accept=".tgz,application/gzip" @change="onArtifactChange" />
            <div class="artifact-note">
              可选。上传 .tgz 后会替换现有插件包并把条目置为待审核，审核通过后才对客户端分发。
            </div>
          </div>
          <div class="form-row">
            <label>注册表</label>
            <input v-model="form.registry" placeholder="https://npm.example.com" />
          </div>
          <div class="form-row">
            <label>状态</label>
            <select v-model="form.status">
              <option value="APPROVED">已上架</option>
              <option value="REVIEW">审核中</option>
              <option value="REJECTED">未通过</option>
              <option value="DISABLED">已停用</option>
            </select>
          </div>
          <div class="form-row">
            <label>可见范围</label>
            <select v-model="form.visibility">
              <option value="ALL">全部组织</option>
              <option v-for="department in departments" :key="department" :value="department">
                {{ department }}
              </option>
            </select>
          </div>
          <div class="form-row">
            <label>分发级别</label>
            <select v-model="form.distribution">
              <option value="OPTIONAL">可选安装</option>
              <option value="RECOMMENDED">推荐安装</option>
              <option value="REQUIRED">强制安装</option>
            </select>
          </div>
          <div class="form-row">
            <label>图标</label>
            <input v-model="form.icon" placeholder="KB 或 https://…" />
          </div>
          <div class="form-row">
            <label>标签</label>
            <input v-model="form.tags" placeholder="知识库,推荐" />
          </div>
        </div>
        <div class="form-row">
          <label>说明</label>
          <input v-model="form.description" placeholder="插件用途与权限说明" />
        </div>
        </div>
        <footer class="modal-footer plugin-modal-footer">
          <div class="plugin-manage-actions">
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
          </div>
          <div class="plugin-save-actions">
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
          </div>
        </footer>
      </div>
    </div>

    <div v-if="settingsOpen" class="modal-backdrop" @click.self="settingsOpen = false">
      <div class="modal" role="dialog" aria-modal="true" aria-label="私有插件仓库设置">
        <header class="modal-header">
          <h2>私有市场仓库</h2>
          <button type="button" class="modal-close" aria-label="关闭" @click="settingsOpen = false">×</button>
        </header>
        <div class="modal-body">
          <p class="page-sub">客户端“插件 → 发现”通过该索引读取企业私有插件。</p>
          <div class="index-url">{{ indexUrl || '加载中…' }}</div>
        </div>
        <footer class="modal-footer">
          <button type="button" class="btn" @click="settingsOpen = false">关闭</button>
          <button type="button" class="btn btn-primary" @click="copyIndex">复制地址</button>
        </footer>
      </div>
    </div>

    <div v-if="viewMode === 'list'" class="panel">
      <div class="table-wrap">
        <table v-table-labels>
          <thead>
            <tr>
              <th>插件</th>
              <th>版本</th>
              <th>状态</th>
              <th>分发</th>
              <th>可见范围</th>
              <th>标签</th>
              <th>安装数</th>
              <th>更新时间</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="loading && plugins.length === 0"><td colspan="9" class="empty">加载中…</td></tr>
            <tr v-else-if="filteredPlugins.length === 0"><td colspan="9" class="empty">没有匹配的插件</td></tr>
            <tr v-for="entry in filteredPlugins" :key="entry.id">
              <td>
                <div class="cell-strong">{{ entry.title || entry.name }}</div>
                <div class="cell-mono cell-muted">{{ entry.name }}</div>
                <div v-if="entry.submittedBy" class="submitted-line">
                  客户端提交 · {{ entry.submittedBy }} · {{ relativeTime(entry.submittedAt ?? entry.createdAt) }}
                </div>
              </td>
              <td>{{ entry.version }}</td>
              <td><span class="tag" :class="statusClass(entry.status)">{{ statusLabel(entry.status) }}</span></td>
              <td>
                <span class="tag" :class="entry.distribution === 'REQUIRED' ? 'tag-warn' : 'tag'">
                  {{ distributionLabel(entry.distribution) }}
                </span>
              </td>
              <td class="cell-muted">{{ entry.visibility === 'ALL' ? '全部组织' : entry.visibility }}</td>
              <td class="cell-muted">{{ entry.tags || '—' }}</td>
              <td>{{ entry.installs }}</td>
              <td class="cell-muted">{{ formatDate(entry.updatedAt) }}</td>
              <td>
                <div class="actions">
                  <template v-if="entry.status === 'REVIEW'">
                    <button
                      type="button"
                      class="btn btn-sm btn-primary"
                      @click="setStatus(entry, 'APPROVED')"
                    >通过</button>
                    <button
                      type="button"
                      class="btn btn-sm btn-danger"
                      @click="setStatus(entry, 'REJECTED')"
                    >不通过</button>
                  </template>
                  <button
                    v-else-if="entry.status === 'DISABLED'"
                    type="button"
                    class="btn btn-sm"
                    @click="setStatus(entry, 'APPROVED')"
                  >恢复</button>
                  <button
                    v-else-if="entry.status === 'REJECTED'"
                    type="button"
                    class="btn btn-sm"
                    @click="setStatus(entry, 'APPROVED')"
                  >通过</button>
                  <button
                    v-else
                    type="button"
                    class="btn btn-sm"
                    @click="setStatus(entry, 'DISABLED')"
                  >停用</button>
                  <button
                    v-if="entry.artifactSize !== null"
                    type="button"
                    class="btn btn-sm"
                    @click="downloadArtifact(entry)"
                  >下载包</button>
                  <button type="button" class="btn btn-sm" @click="startEdit(entry)">编辑</button>
                  <button type="button" class="btn btn-sm btn-danger" @click="remove(entry)">删除</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
    <div v-else class="plugin-cards">
        <div v-if="loading && plugins.length === 0" class="empty">加载中…</div>
        <div v-else-if="filteredPlugins.length === 0" class="empty">没有匹配的插件</div>
        <ul v-else class="plugin-card-grid">
          <li v-for="entry in filteredPlugins" :key="entry.id" class="plugin-card">
            <div class="plugin-card-head">
              <span class="plugin-icon" :class="`tone-${iconTone(entry)}`" aria-hidden="true">
                <img v-if="iconUrl(entry)" :src="iconUrl(entry)" alt="" @error="failIcon(entry)" />
                <template v-else>{{ iconText(entry) }}</template>
              </span>
              <div class="plugin-card-title">
                <div class="plugin-card-name">{{ entry.title || entry.name }}</div>
                <div class="plugin-card-sub">{{ entry.name }}</div>
              </div>
              <span class="tag" :class="statusClass(entry.status)">{{ statusLabel(entry.status) }}</span>
            </div>
            <p class="plugin-card-desc">{{ entry.description || '暂无说明' }}</p>
            <div class="plugin-card-meta">
              <span class="meta-pill">v{{ entry.version }}</span>
              <span class="meta-pill" :class="{ warn: entry.distribution === 'REQUIRED' }">
                {{ distributionLabel(entry.distribution) }}
              </span>
              <span class="meta-pill">{{ entry.visibility === 'ALL' ? '全部组织' : entry.visibility }}</span>
              <span v-if="entry.submittedBy" class="meta-pill meta-submitted">客户端提交</span>
              <span v-if="entry.artifactSize !== null" class="meta-pill">{{ formatBytes(entry.artifactSize) }}</span>
              <span v-for="tag in entryTags(entry)" :key="tag" class="meta-pill meta-tag">{{ tag }}</span>
            </div>
            <div class="plugin-card-foot">
              <div class="plugin-card-stats">
                <span>已安装 {{ entry.installs }} 台</span>
                <span class="stat-dot">·</span>
                <span>{{ entry.status === 'REVIEW' ? '提交于' : '更新于' }} {{ relativeTime(entry.updatedAt) }}</span>
              </div>
              <div class="plugin-card-actions">
                <button type="button" class="btn btn-sm" @click="startEdit(entry)">
                  {{ entry.status === 'REVIEW' ? '审核' : '管理' }}
                </button>
              </div>
            </div>
          </li>
        </ul>
      </div>
  </section>
</template>

<style scoped>
.plugin-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
  border-bottom: 1px solid var(--border);
}
.plugin-tabs {
  display: flex;
  gap: 2px;
  flex-wrap: wrap;
}
.plugin-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 36px;
  margin-bottom: -1px;
  padding: 0 14px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: none;
  color: var(--muted);
  font-size: 12.5px;
  font-weight: 500;
  font-family: inherit;
  cursor: pointer;
}
.plugin-tab:hover {
  color: var(--text);
}
.plugin-tab.active {
  border-bottom-color: var(--primary);
  color: var(--primary);
  font-weight: 600;
}
.plugin-tab-count {
  color: var(--muted);
  font-size: 11px;
}
.plugin-tab.active .plugin-tab-count {
  color: var(--primary);
}

.panel-tools {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding-bottom: 6px;
}

.view-toggle {
  display: inline-flex;
  padding: 2px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface-muted);
}

.view-toggle button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 9px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--muted);
  font-family: inherit;
  font-size: 11.5px;
  cursor: pointer;
}

.view-toggle button.active {
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 1px 2px rgba(16, 28, 36, 0.08);
}

.view-toggle svg {
  width: 13px;
  height: 13px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.plugin-card-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.plugin-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  padding: 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
  box-shadow: var(--shadow);
  transition: border-color 0.15s, box-shadow 0.15s, transform 0.15s;
}

.plugin-card:hover {
  border-color: var(--border-strong, #d2d8e0);
  box-shadow: var(--shadow), 0 14px 30px -18px rgba(16, 28, 36, 0.3);
  transform: translateY(-1px);
}

.plugin-card-head {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.plugin-card-head > .tag {
  flex: none;
}

.plugin-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 38px;
  height: 38px;
  border-radius: 10px;
  overflow: hidden;
  color: #fff;
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.25);
}

.plugin-icon img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.plugin-icon.tone-0 {
  background: #34557f;
}

.plugin-icon.tone-1 {
  background: #3b6f8a;
}

.plugin-icon.tone-2 {
  background: #8a5a3b;
}

.plugin-icon.tone-3 {
  background: #5b5f97;
}

.plugin-icon.tone-4 {
  background: #4b6a8a;
}

.plugin-icon.tone-5 {
  background: #6b5b95;
}

.plugin-card-title {
  flex: 1 1 auto;
  min-width: 0;
}

.plugin-card-name {
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.35;
}

.plugin-card-sub {
  margin-top: 2px;
  overflow: hidden;
  color: var(--muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.plugin-card-desc {
  display: -webkit-box;
  min-height: 36px;
  margin: 0;
  overflow: hidden;
  color: var(--muted);
  font-size: 11.5px;
  line-height: 1.6;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.plugin-card-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.meta-pill {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  padding: 2px 7px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--bg3, #f7f9fb);
  color: var(--muted);
  font-size: 10.5px;
  white-space: nowrap;
}

.meta-pill.warn {
  border-color: #f1d6b4;
  background: #fdf1e6;
  color: #a85a08;
}

.meta-tag {
  overflow: hidden;
  color: var(--muted);
  text-overflow: ellipsis;
}

.plugin-card-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: auto;
  padding-top: 6px;
}

.plugin-card-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  color: var(--muted);
  font-size: 11px;
}

.stat-dot {
  color: #c3c9d2;
}

.plugin-card-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

@media (max-width: 1100px) {
  .plugin-card-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 700px) {
  .plugin-card-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

.spec-field {
  display: flex;
  align-items: center;
  gap: 8px;
}

.spec-field input {
  flex: 1 1 auto;
}

.artifact-note {
  margin-top: 6px;
  color: var(--muted);
  font-size: 11.5px;
  line-height: 1.5;
}

.plugin-modal {
  width: min(760px, 100%);
}
.plugin-modal-footer {
  justify-content: space-between;
}
.plugin-manage-actions,
.plugin-save-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.plugin-save-actions {
  margin-left: auto;
}
.table-input {
  width: 180px;
  height: 30px;
  padding: 0 8px;
  border: 1px solid #d0d3d9;
  border-radius: 7px;
  background: var(--surface);
  color: var(--text);
  font-size: 12px;
  font-family: inherit;
}

.table-input:focus {
  outline: none;
  border-color: var(--primary);
  box-shadow: 0 0 0 3px rgba(31, 111, 235, 0.1);
}

.submitted-line {
  margin-top: 3px;
  color: var(--primary);
  font-size: 11px;
}

.meta-submitted {
  background: var(--primary-soft);
  color: var(--primary);
}

@media (max-width: 900px) {
  .plugin-toolbar {
    align-items: stretch;
    flex-direction: column;
    gap: 10px;
    padding-bottom: 12px;
  }

  .plugin-tabs {
    width: 100%;
    overflow-x: auto;
  }

  .plugin-tab {
    flex: 0 0 auto;
  }

  .panel-tools {
    width: 100%;
    padding-bottom: 0;
  }

  .panel-tools .table-input {
    flex: 1 1 180px;
    width: auto;
    min-width: 0;
  }

  .plugin-modal-footer {
    align-items: stretch;
    flex-direction: column;
  }

  .plugin-manage-actions,
  .plugin-save-actions {
    flex-wrap: wrap;
  }

  .plugin-save-actions {
    margin-left: 0;
  }

  .plugin-save-actions .btn {
    flex: 1 1 auto;
  }
}

@media (max-width: 560px) {
  .plugin-card {
    padding: 14px;
  }

  .plugin-card-head {
    flex-wrap: wrap;
  }

  .plugin-card-head > .tag {
    margin-left: 48px;
  }

  .spec-field {
    align-items: stretch;
    flex-direction: column;
  }

  .plugin-manage-actions .btn {
    flex: 1;
  }
}

@media (pointer: coarse) {
  .panel-tools .table-input {
    font-size: 16px;
  }
}
</style>
