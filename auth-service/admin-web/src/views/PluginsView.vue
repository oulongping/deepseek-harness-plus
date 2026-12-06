<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  createPlugin,
  deletePlugin,
  fetchOrg,
  fetchOverview,
  fetchPlugins,
  updatePlugin,
  type PluginEntry,
  type PluginInput,
} from '../api'
import { formatDate } from '../format'

type PluginTab = 'ALL' | 'APPROVED' | 'REVIEW' | 'DISABLED'

const plugins = ref<PluginEntry[]>([])
const departments = ref<string[]>([])
const indexUrl = ref('')
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const notice = ref('')
const editingId = ref('')
const formOpen = ref(false)
const form = ref<PluginInput>(emptyForm())
const tab = ref<PluginTab>('ALL')

const counts = computed(() => ({
  ALL: plugins.value.length,
  APPROVED: plugins.value.filter((entry) => entry.status === 'APPROVED').length,
  REVIEW: plugins.value.filter((entry) => entry.status === 'REVIEW').length,
  DISABLED: plugins.value.filter((entry) => entry.status === 'DISABLED').length,
}))

const filteredPlugins = computed(() => tab.value === 'ALL'
  ? plugins.value
  : plugins.value.filter((entry) => entry.status === tab.value))

const tabs: Array<{ id: PluginTab; label: string }> = [
  { id: 'ALL', label: '全部' },
  { id: 'APPROVED', label: '已发布' },
  { id: 'REVIEW', label: '待审核' },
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
  if (status === 'APPROVED') return '已发布'
  if (status === 'DISABLED') return '已停用'
  return '待审核'
}

function statusClass(status: PluginEntry['status']): string {
  if (status === 'APPROVED') return 'tag-ok'
  if (status === 'DISABLED') return 'tag-bad'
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
    notice.value = status === 'APPROVED' ? `${entry.title || entry.name} 已发布` : `${entry.title || entry.name} 已停用`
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
  form.value = emptyForm()
  formOpen.value = true
}

function startEdit(entry: PluginEntry): void {
  editingId.value = entry.id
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
  form.value = emptyForm()
}

async function save(): Promise<void> {
  saving.value = true
  error.value = ''
  notice.value = ''
  try {
    if (editingId.value) {
      await updatePlugin(editingId.value, form.value)
      notice.value = '插件已更新'
    } else {
      await createPlugin(form.value)
      notice.value = '插件已创建'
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
        <button type="button" class="btn" :disabled="loading" @click="load">刷新</button>
        <button type="button" class="btn btn-primary" @click="startCreate">新增插件</button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="notice" class="alert alert-success" role="status">{{ notice }}</div>

    <div class="panel">
      <div class="panel-head">
        <div class="panel-title">私有市场索引</div>
        <button type="button" class="btn btn-sm" @click="copyIndex">复制地址</button>
      </div>
      <div class="panel-body">
        <div class="index-url">{{ indexUrl || '加载中…' }}</div>
      </div>
    </div>

    <div class="plugin-tabs mt-12">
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

    <div v-if="formOpen" class="panel mt-12">
      <div class="panel-head">
        <div class="panel-title">{{ editingId ? '编辑插件' : '新增插件' }}</div>
        <button type="button" class="btn btn-sm" @click="cancel">取消</button>
      </div>
      <div class="panel-body">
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
            <input v-model="form.spec" placeholder="@acme/dsh-plugin@1.0.0" />
          </div>
          <div class="form-row">
            <label>注册表</label>
            <input v-model="form.registry" placeholder="https://npm.example.com" />
          </div>
          <div class="form-row">
            <label>状态</label>
            <select v-model="form.status">
              <option value="APPROVED">已发布</option>
              <option value="REVIEW">待审核</option>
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
        <div style="display: flex; justify-content: flex-end; margin-top: 14px">
          <button type="button" class="btn btn-primary" :disabled="saving" @click="save">
            {{ saving ? '保存中…' : '保存插件' }}
          </button>
        </div>
      </div>
    </div>

    <div class="panel mt-12">
      <div class="panel-head">
        <div class="panel-title">已录入插件</div>
        <span class="tag">{{ filteredPlugins.length }} / {{ plugins.length }} 个版本</span>
      </div>
      <div class="table-wrap">
        <table>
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
                  <button
                    v-if="entry.status === 'REVIEW'"
                    type="button"
                    class="btn btn-sm btn-primary"
                    @click="setStatus(entry, 'APPROVED')"
                  >批准</button>
                  <button
                    v-else-if="entry.status === 'DISABLED'"
                    type="button"
                    class="btn btn-sm"
                    @click="setStatus(entry, 'APPROVED')"
                  >恢复</button>
                  <button
                    v-else
                    type="button"
                    class="btn btn-sm"
                    @click="setStatus(entry, 'DISABLED')"
                  >停用</button>
                  <button type="button" class="btn btn-sm" @click="startEdit(entry)">编辑</button>
                  <button type="button" class="btn btn-sm btn-danger" @click="remove(entry)">删除</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>
</template>

<style scoped>
.plugin-tabs {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.plugin-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface);
  color: var(--text-secondary);
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
}
.plugin-tab.active {
  border-color: var(--primary);
  background: var(--primary-soft);
  color: var(--primary);
}
.plugin-tab-count {
  color: var(--muted);
  font-size: 11px;
}
.plugin-tab.active .plugin-tab-count {
  color: var(--primary);
}
</style>
