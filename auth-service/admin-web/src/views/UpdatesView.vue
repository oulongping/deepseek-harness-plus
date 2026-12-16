<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  fetchClients,
  fetchDesktopUpdatePackages,
  fetchEnterpriseConfig,
  fetchUpdateHistory,
  fetchUpdateRollout,
  deleteDesktopUpdatePackage,
  deleteUpdateRelease,
  desktopUpdateDownloadUrl,
  publishUpdate,
  rollbackUpdate,
  saveEnterpriseConfig,
  uploadDesktopUpdatePackage,
  type ClientRow,
  type DesktopUpdatePackageRow,
  type EnterpriseConfig,
  type UpdateChannel,
  type UpdateCheck,
  type UpdateReleaseRow,
  type UpdateRollout,
} from '../api'
import { formatDate } from '../format'

interface EditableUpdate extends UpdateChannel {
  releaseNotesText: string
}

const HISTORY_PAGE_SIZE = 8

const config = ref<EnterpriseConfig | null>(null)
const updates = ref<EditableUpdate[]>([])
const clients = ref<ClientRow[]>([])
const history = ref<UpdateReleaseRow[]>([])
const rollout = ref<UpdateRollout | null>(null)
const loading = ref(false)
const saving = ref(false)
const publishing = ref('')
const rollingBack = ref('')
const deleting = ref('')
const pausing = ref(false)
const error = ref('')
const notice = ref('')
const historyChannel = ref('')
const historyQuery = ref('')
const historyPage = ref(1)
const packages = ref<DesktopUpdatePackageRow[]>([])
const uploadChannel = ref('stable')
const uploadVersion = ref('')
const uploadTarget = ref('win-x64')
const uploadFile = ref<File | null>(null)
const uploading = ref(false)
const deletingPackage = ref('')
const fileInput = ref<HTMLInputElement | null>(null)

const PACKAGE_TARGETS = ['win-x64', 'mac-arm64', 'mac-x64', 'linux-x64']

function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  if (size < 1024 * 1024 * 1024) return `${(size / 1024 / 1024).toFixed(1)} MB`
  return `${(size / 1024 / 1024 / 1024).toFixed(2)} GB`
}

function onFileChange(event: Event): void {
  const input = event.target as HTMLInputElement
  uploadFile.value = input.files?.[0] ?? null
}

async function uploadPackage(): Promise<void> {
  if (uploadFile.value === null) {
    error.value = '请选择安装包文件'
    return
  }
  if (uploadVersion.value.trim() === '') {
    error.value = '请填写版本号'
    return
  }
  uploading.value = true
  error.value = ''
  notice.value = ''
  try {
    await uploadDesktopUpdatePackage({
      file: uploadFile.value,
      channel: uploadChannel.value,
      version: uploadVersion.value.trim(),
      target: uploadTarget.value,
    })
    notice.value = `${uploadChannel.value} ${uploadVersion.value.trim()} 安装包已上传`
    uploadFile.value = null
    if (fileInput.value) fileInput.value.value = ''
    await load()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    uploading.value = false
  }
}

async function removePackage(entry: DesktopUpdatePackageRow): Promise<void> {
  if (!window.confirm(`确认删除 ${entry.channel} ${entry.version} (${entry.target}) 的安装包 ${entry.filename}？`)) return
  deletingPackage.value = entry.id
  error.value = ''
  notice.value = ''
  try {
    await deleteDesktopUpdatePackage(entry.id)
    notice.value = '安装包已删除'
    await load()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    deletingPackage.value = ''
  }
}

function feedUrl(target: string, channel: string): string {
  return desktopUpdateDownloadUrl(`/api/enterprise/updates/feed/${encodeURIComponent(target)}/${encodeURIComponent(channel)}.yml`)
}

function feedBaseUrl(target: string): string {
  return desktopUpdateDownloadUrl(`/api/enterprise/updates/feed/${encodeURIComponent(target)}/`)
}

const historyChannels = computed(() =>
  Array.from(new Set(history.value.map((entry) => entry.channel))).sort(),
)
const filteredHistory = computed(() => {
  const keyword = historyQuery.value.trim().toLowerCase()
  return history.value.filter((entry) => {
    if (historyChannel.value !== '' && entry.channel !== historyChannel.value) return false
    if (keyword === '') return true
    const haystack = [
      entry.channel,
      entry.version,
      entry.notes ?? '',
      entry.createdBy ?? '',
      ...entry.releaseNotes,
    ]
      .join('\n')
      .toLowerCase()
    return haystack.includes(keyword)
  })
})
const historyPageCount = computed(() =>
  Math.max(1, Math.ceil(filteredHistory.value.length / HISTORY_PAGE_SIZE)),
)
const currentHistoryPage = computed(() =>
  Math.min(historyPage.value, historyPageCount.value),
)
const pagedHistory = computed(() => {
  const start = (currentHistoryPage.value - 1) * HISTORY_PAGE_SIZE
  return filteredHistory.value.slice(start, start + HISTORY_PAGE_SIZE)
})

function resetHistoryFilters(): void {
  historyChannel.value = ''
  historyQuery.value = ''
  historyPage.value = 1
}

function changeHistoryPage(delta: number): void {
  const next = currentHistoryPage.value + delta
  if (next < 1 || next > historyPageCount.value) return
  historyPage.value = next
}

const channelCards = computed(() =>
  updates.value.map((row) => {
    const installed = clients.value.filter((client) => client.version === row.version).length
    const percent =
      clients.value.length === 0 ? 0 : Math.round((installed / clients.value.length) * 100)
    return { ...row, installed, percent }
  }),
)

function channelStatus(row: EditableUpdate): { label: string; tone: string } {
  if (row.paused) return { label: '已暂停', tone: 'badge-warn' }
  if (row.version.trim() === '') return { label: '未配置', tone: '' }
  if (config.value?.clientPolicy.updateChannel === row.channel) {
    return { label: '当前通道', tone: 'badge-ok' }
  }
  return { label: '已配置', tone: 'badge-info' }
}

const pendingClients = computed(() => clients.value.filter((client) => client.updateStatus === 'PENDING').length)

function scrollToHistory(): void {
  document.getElementById('update-history')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function scrollToChannels(): void {
  document.getElementById('update-channels')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function editable(row: UpdateChannel): EditableUpdate {
  return { ...row, releaseNotesText: (row.releaseNotes ?? []).join('\n') }
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [response, clientResponse, releases, rolloutResponse, packageRows] = await Promise.all([
      fetchEnterpriseConfig(),
      fetchClients(),
      fetchUpdateHistory(),
      fetchUpdateRollout(),
      fetchDesktopUpdatePackages(),
    ])
    config.value = response
    updates.value = response.updates.map(editable)
    clients.value = clientResponse.clients
    history.value = releases
    rollout.value = rolloutResponse
    packages.value = packageRows
    const channels = response.updates.map((row) => row.channel).filter((name) => name.trim() !== '')
    if (channels.length > 0 && !channels.includes(uploadChannel.value)) {
      uploadChannel.value = channels[0]!
    }
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    loading.value = false
  }
}

function addChannel(): void {
  updates.value.push({
    channel: '',
    version: '',
    rolloutPercent: 100,
    mandatory: false,
    paused: false,
    publishedAt: null,
    deadline: null,
    notes: '',
    releaseNotes: [],
    releaseNotesText: '',
  })
}

async function removeChannel(index: number): Promise<void> {
  const row = updates.value[index]
  if (!row) return
  if (!window.confirm(`确认删除通道 ${row.channel || '未命名'}？`)) return
  updates.value.splice(index, 1)
  await save('更新通道已删除')
}

function publishNow(row: EditableUpdate): void {
  row.publishedAt = new Date().toISOString().slice(0, 10)
}

function payload(row: EditableUpdate): UpdateChannel {
  return {
    channel: row.channel,
    version: row.version,
    rolloutPercent: Math.max(0, Math.min(100, Number(row.rolloutPercent) || 0)),
    mandatory: row.mandatory,
    paused: row.paused,
    publishedAt: row.publishedAt === '' ? null : row.publishedAt,
    deadline: row.deadline === '' ? null : row.deadline,
    notes: row.notes,
    releaseNotes: row.releaseNotesText.split('\n').map((line) => line.trim()).filter((line) => line !== ''),
  }
}

async function save(successNotice = '更新通道已保存'): Promise<void> {
  if (!config.value) return
  saving.value = true
  error.value = ''
  notice.value = ''
  try {
    config.value = await saveEnterpriseConfig({
      ...config.value,
      updates: updates.value.map(payload),
    })
    updates.value = config.value.updates.map(editable)
    notice.value = successNotice
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    saving.value = false
  }
}

async function publish(row: EditableUpdate): Promise<void> {
  publishing.value = `${row.channel}:${row.version}`
  error.value = ''
  notice.value = ''
  try {
    await publishUpdate(payload(row))
    notice.value = `${row.channel} ${row.version} 已发布`
    await load()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    publishing.value = ''
  }
}

async function rollback(entry: UpdateReleaseRow): Promise<void> {
  if (!window.confirm(`确认将 ${entry.channel} 回滚到 ${entry.version}？`)) return
  rollingBack.value = entry.id
  error.value = ''
  notice.value = ''
  try {
    await rollbackUpdate(entry.id)
    notice.value = `${entry.channel} 已回滚到 ${entry.version}`
    await load()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    rollingBack.value = ''
  }
}

async function removeHistory(entry: UpdateReleaseRow): Promise<void> {
  const active = config.value?.updates.some(
    (row) => row.channel === entry.channel && row.version === entry.version,
  )
  const message = active
    ? `确认删除 ${entry.channel} ${entry.version} 的发布记录？该版本当前仍配置在更新通道中，删除历史不会修改通道配置。`
    : `确认删除 ${entry.channel} ${entry.version} 的发布记录？删除后不可回滚到该版本。`
  if (!window.confirm(message)) return
  deleting.value = entry.id
  error.value = ''
  notice.value = ''
  try {
    await deleteUpdateRelease(entry.id)
    notice.value = `${entry.channel} ${entry.version} 发布记录已删除`
    await load()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    deleting.value = ''
  }
}

async function toggleRolloutPause(): Promise<void> {
  if (!config.value || !rollout.value) return
  pausing.value = true
  error.value = ''
  notice.value = ''
  try {
    const channel = rollout.value.update.channel
    const paused = !rollout.value.update.paused
    const nextUpdates = config.value.updates.map((row) =>
      row.channel === channel ? { ...row, paused } : row,
    )
    config.value = await saveEnterpriseConfig({ ...config.value, updates: nextUpdates })
    updates.value = config.value.updates.map(editable)
    notice.value = paused ? '灰度发布已暂停' : '灰度发布已继续'
    await load()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    pausing.value = false
  }
}

function batchLabel(status: string): string {
  if (status === 'COMPLETE') return '完成'
  if (status === 'IN_PROGRESS') return '进行中'
  if (status === 'PAUSED') return '已暂停'
  return '待开始'
}

function batchTone(status: string): string {
  if (status === 'COMPLETE') return 'badge-ok'
  if (status === 'IN_PROGRESS') return 'badge-warn'
  if (status === 'PAUSED') return 'badge-bad'
  return ''
}

function checkTone(status: UpdateCheck['status']): string {
  if (status === 'PASS') return 'badge-ok'
  if (status === 'FAIL') return 'badge-bad'
  return 'badge-warn'
}

function checkLabel(status: UpdateCheck['status']): string {
  if (status === 'PASS') return '通过'
  if (status === 'FAIL') return '未通过'
  return '注意'
}

function rolloutPercent(): number {
  if (!rollout.value || rollout.value.target === 0) return 0
  return Math.round((rollout.value.upgraded / rollout.value.target) * 100)
}

onMounted(load)
</script>

<template>
  <section class="page">
    <div class="page-head">
      <div>
        <h1 class="page-title">更新推送</h1>
        <p class="page-sub">发布版本、灰度比例与强制更新截止时间；客户端按“客户端策略”中的通道读取版本，并据设备 ID 判定是否进入灰度。</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn" @click="scrollToHistory">更新包历史</button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="notice" class="alert alert-success" role="status">{{ notice }}</div>
    <div v-if="loading" class="card">
      <div class="loading-row"><span class="spinner" aria-hidden="true"></span>加载中…</div>
    </div>

    <template v-else>
      <div class="stat-grid cols-3">
        <article v-for="card in channelCards" :key="card.channel" class="stat">
          <div class="stat-head">
            <span class="stat-label mono">{{ card.channel }}</span>
            <span class="badge" :class="channelStatus(card).tone">{{ channelStatus(card).label }}</span>
          </div>
          <div class="stat-value mono channel-version">{{ card.version || '—' }}</div>
          <div class="stat-foot">
            已安装 {{ card.installed }} / {{ clients.length }} 台 · {{ card.percent }}%
            <span v-if="pendingClients > 0"> · {{ pendingClients }} 台待更新</span>
          </div>
          <div class="progress"><span :style="{ width: `${card.percent}%` }" /></div>
          <div class="row-between">
            <span class="muted tiny num">{{ card.installed }} / {{ clients.length }} 台</span>
            <button type="button" class="btn-link" @click="scrollToChannels">详情</button>
          </div>
        </article>
      </div>

      <div v-if="rollout && updates.length > 0" class="grid-2-1">
        <article class="card">
          <header class="card-head">
            <div>
              <div class="card-title">{{ rollout.update.channel }} {{ rollout.update.version }} 灰度批次</div>
              <div class="card-sub">受管设备 {{ rollout.target }} 台 · 已升级 {{ rollout.upgraded }} 台</div>
            </div>
            <div class="row-wrap">
              <span class="badge" :class="rollout.update.paused ? 'badge-warn' : 'badge-ok'">
                <span class="dot"></span>{{ rollout.update.paused ? '已暂停' : `${rolloutPercent()}% 已升级` }}
              </span>
              <button type="button" class="btn btn-sm" :disabled="pausing" @click="toggleRolloutPause">
                {{ pausing ? '处理中…' : rollout.update.paused ? '继续灰度' : '暂停灰度' }}
              </button>
            </div>
          </header>
          <div class="card-body">
            <div class="row-between rollout-summary">
              <span class="muted small">受管设备 {{ rollout.target }} 台 · 已升级 {{ rollout.upgraded }} 台</span>
              <span class="muted small">目标灰度 {{ rollout.update.rolloutPercent }}%</span>
            </div>
            <div class="progress lg">
              <span :style="{ width: `${Math.max(2, rolloutPercent())}%` }" />
            </div>
          </div>
          <div class="card-body flush">
            <div class="table-wrap">
              <table v-table-labels class="rollout-table">
                <thead>
                  <tr>
                    <th>批次</th>
                    <th>部门</th>
                    <th class="num">目标</th>
                    <th class="num">已升级</th>
                    <th>状态</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-if="rollout.batches.length === 0">
                    <td colspan="5">
                      <div class="empty">
                        <span class="empty-icon">
                          <svg viewBox="0 0 24 24"><use href="#i-monitor" /></svg>
                        </span>
                        <span class="empty-title">还没有受管设备</span>
                        <span class="empty-sub">客户端登录并上报后，这里会按部门列出灰度批次。</span>
                      </div>
                    </td>
                  </tr>
                  <tr v-for="(batch, index) in rollout.batches" :key="batch.department">
                    <td class="cell-muted num">{{ index + 1 }}</td>
                    <td class="cell-strong">{{ batch.department }}</td>
                    <td class="num">{{ batch.target }}</td>
                    <td class="num">{{ batch.upgraded }}</td>
                    <td><span class="badge" :class="batchTone(batch.status)">{{ batchLabel(batch.status) }}</span></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </article>

        <article class="card">
          <header class="card-head">
            <div>
              <div class="card-title">发布前检查</div>
              <div class="card-sub">目标版本 {{ rollout.update.version }}</div>
            </div>
            <span class="badge badge-outline mono">{{ rollout.update.version }}</span>
          </header>
          <div class="card-body tight">
            <div class="list">
              <div v-for="check in rollout.checks" :key="check.id" class="list-row">
                <div class="list-main">
                  <div class="list-title">{{ check.title }}</div>
                  <div class="list-sub">{{ check.detail }}</div>
                </div>
                <span class="badge" :class="checkTone(check.status)">{{ checkLabel(check.status) }}</span>
              </div>
            </div>
          </div>
        </article>
      </div>

      <article id="update-channels" class="card">
        <header class="card-head">
          <div>
            <div class="card-title">更新通道</div>
            <div class="card-sub">每个通道一个版本；发布后客户端按灰度比例与设备 ID 升级</div>
          </div>
          <div class="row-wrap">
            <button type="button" class="btn btn-sm" @click="addChannel">新增通道</button>
            <button type="button" class="btn btn-sm btn-primary" :disabled="saving" @click="save()">
              {{ saving ? '保存中…' : '保存通道' }}
            </button>
          </div>
        </header>
        <div class="card-body">
          <div v-if="updates.length === 0" class="empty">
            <span class="empty-icon">
              <svg viewBox="0 0 24 24"><use href="#i-box" /></svg>
            </span>
            <span class="empty-title">还没有更新通道</span>
            <span class="empty-sub">点击“新增通道”开始配置。</span>
          </div>
          <div v-else class="stack">
            <div v-for="(row, index) in updates" :key="index" class="surface-inset channel-editor">
              <div class="channel-editor-head">
                <input v-model="row.channel" class="input input-sm channel-name" placeholder="stable" aria-label="通道名称">
                <input v-model="row.version" class="input input-sm channel-version-field" placeholder="0.2.4" aria-label="通道版本">
                <span class="badge" :class="channelStatus(row).tone">{{ channelStatus(row).label }}</span>
                <span class="grow"></span>
                <button
                  type="button"
                  class="btn btn-sm"
                  :disabled="publishing === `${row.channel}:${row.version}` || row.channel.trim() === '' || row.version.trim() === ''"
                  @click="publish(row)"
                >
                  {{ publishing === `${row.channel}:${row.version}` ? '发布中…' : '发布' }}
                </button>
                <button type="button" class="btn btn-sm btn-danger" :disabled="saving" @click="removeChannel(index)">删除</button>
              </div>
              <div class="form-grid">
                <label class="field">
                  <span class="field-label">灰度 %</span>
                  <input v-model.number="row.rolloutPercent" type="number" min="0" max="100" class="input input-sm">
                </label>
                <label class="checkbox field-check">
                  <input v-model="row.mandatory" type="checkbox">
                  <span>强制更新</span>
                </label>
                <label class="checkbox field-check">
                  <input v-model="row.paused" type="checkbox">
                  <span>暂停灰度</span>
                </label>
                <label class="field">
                  <span class="field-label">发布时间</span>
                  <span class="input-group">
                    <input v-model="row.publishedAt" type="date" class="input input-sm">
                    <button type="button" class="btn btn-sm" @click="publishNow(row)">今天</button>
                  </span>
                </label>
                <label class="field">
                  <span class="field-label">强制截止</span>
                  <input v-model="row.deadline" type="date" class="input input-sm">
                </label>
                <label class="field">
                  <span class="field-label">说明</span>
                  <input v-model="row.notes" class="input input-sm" placeholder="更新说明">
                </label>
              </div>
              <label class="field">
                <span class="field-label">更新要点（每行一条）</span>
                <textarea
                  v-model="row.releaseNotesText"
                  class="textarea"
                  rows="3"
                  placeholder="修复长时间会话的内存增长&#10;插件市场支持离线包导入"
                />
              </label>
            </div>
          </div>
        </div>
      </article>

      <article id="update-packages" class="card">
        <header class="card-head">
          <div>
            <div class="card-title">桌面客户端安装包</div>
            <div class="card-sub">上传各平台安装包后，桌面端可按通道与平台从更新源下载；electron-updater 元数据由服务端按已发布版本生成</div>
          </div>
          <span class="badge">{{ packages.length }} 个安装包</span>
        </header>
        <div class="card-body">
          <div class="package-upload">
            <label class="field">
              <span class="field-label">通道</span>
              <select v-model="uploadChannel" class="select select-sm" aria-label="安装包通道">
                <option v-for="channel in (config?.updates ?? []).map((row) => row.channel).filter((name) => name.trim() !== '')" :key="channel" :value="channel">
                  {{ channel }}
                </option>
              </select>
            </label>
            <label class="field">
              <span class="field-label">版本</span>
              <input v-model="uploadVersion" class="input input-sm" placeholder="0.2.4" aria-label="安装包版本">
            </label>
            <label class="field">
              <span class="field-label">平台</span>
              <select v-model="uploadTarget" class="select select-sm" aria-label="安装包平台">
                <option v-for="target in PACKAGE_TARGETS" :key="target" :value="target">{{ target }}</option>
              </select>
            </label>
            <label class="field package-file-field">
              <span class="field-label">安装包文件</span>
              <input ref="fileInput" type="file" class="input input-sm" aria-label="安装包文件" @change="onFileChange">
            </label>
            <button type="button" class="btn btn-sm btn-primary package-upload-btn" :disabled="uploading" @click="uploadPackage">
              {{ uploading ? '上传中…' : '上传安装包' }}
            </button>
          </div>
          <p class="field-hint">
            Windows 使用 x64 安装包；macOS 自动更新需要 zip 安装包；Linux 使用 AppImage。通道元数据地址：
            <code class="mono">{{ feedUrl(uploadTarget, uploadChannel) }}</code>；Desktop 打包时设置
            <code class="mono">DSH_DESKTOP_UPDATE_FEED_URL={{ feedBaseUrl(uploadTarget) }}</code> 与
            <code class="mono">DSH_DESKTOP_UPDATE_CHANNEL={{ uploadChannel }}</code>
          </p>
          <div v-if="packages.length === 0" class="empty">
            <span class="empty-icon">
              <svg viewBox="0 0 24 24"><use href="#i-download" /></svg>
            </span>
            <span class="empty-title">还没有上传安装包</span>
            <span class="empty-sub">选择通道、版本和平台后上传客户端安装包。</span>
          </div>
          <div v-else class="table-wrap">
            <table v-table-labels class="packages-table">
              <thead>
                <tr>
                  <th>文件</th>
                  <th>通道 / 版本</th>
                  <th>平台</th>
                  <th class="num">大小</th>
                  <th>上传</th>
                  <th class="num">操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="entry in packages" :key="entry.id">
                  <td class="cell-strong break-text">{{ entry.filename }}</td>
                  <td><span class="badge badge-outline mono">{{ entry.channel }}</span> <span class="mono">{{ entry.version }}</span></td>
                  <td class="mono">{{ entry.target }}</td>
                  <td class="num">{{ formatBytes(entry.size) }}</td>
                  <td class="cell-muted">{{ entry.uploadedBy }} · {{ formatDate(entry.uploadedAt) }}</td>
                  <td>
                    <div class="table-actions">
                      <a class="btn btn-sm" :href="desktopUpdateDownloadUrl(entry.downloadUrl)" target="_blank" rel="noopener">下载</a>
                      <button
                        type="button"
                        class="btn btn-sm btn-danger"
                        :disabled="deletingPackage === entry.id"
                        @click="removePackage(entry)"
                      >
                        {{ deletingPackage === entry.id ? '删除中…' : '删除' }}
                      </button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </article>

      <article id="update-history" class="card">
        <header class="card-head">
          <div>
            <div class="card-title">发布历史</div>
            <div class="card-sub">每次发布都会留档；可按通道筛选、搜索版本，并回滚或清理记录</div>
          </div>
          <span class="badge">{{ history.length }} 条</span>
        </header>
        <div v-if="history.length > 0" class="filter-bar">
          <input
            v-model="historyQuery"
            class="input search"
            placeholder="搜索版本 / 说明 / 发布人"
            aria-label="搜索发布历史"
            @input="historyPage = 1"
          >
          <select
            v-model="historyChannel"
            class="select"
            aria-label="按通道筛选"
            @change="historyPage = 1"
          >
            <option value="">全部通道</option>
            <option v-for="channel in historyChannels" :key="channel" :value="channel">
              {{ channel }}
            </option>
          </select>
          <button type="button" class="btn btn-sm" @click="resetHistoryFilters">重置</button>
          <span class="filter-count">当前显示 {{ filteredHistory.length }} 条</span>
        </div>
        <div class="card-body">
          <div v-if="history.length === 0" class="empty">
            <span class="empty-icon">
              <svg viewBox="0 0 24 24"><use href="#i-file" /></svg>
            </span>
            <span class="empty-title">还没有发布记录</span>
            <span class="empty-sub">在“更新通道”中发布一个版本后，这里会出现历史记录。</span>
          </div>
          <div v-else-if="filteredHistory.length === 0" class="empty">
            <span class="empty-icon">
              <svg viewBox="0 0 24 24"><use href="#i-file" /></svg>
            </span>
            <span class="empty-title">没有匹配的发布记录</span>
            <span class="empty-sub">调整搜索关键字或通道筛选后重试。</span>
          </div>
          <div v-else class="history-grid">
            <article v-for="entry in pagedHistory" :key="entry.id" class="surface-inset history-card">
              <div class="history-card-head">
                <div class="row-wrap">
                  <span class="history-version mono">{{ entry.version }}</span>
                  <span class="badge badge-outline mono">{{ entry.channel }}</span>
                  <span class="badge" :class="entry.mandatory ? 'badge-warn' : 'badge-outline'">
                    {{ entry.mandatory ? '强制' : '可选' }}
                  </span>
                  <span v-if="entry.paused" class="badge badge-warn">已暂停</span>
                </div>
                <div class="table-actions">
                  <button
                    type="button"
                    class="btn btn-sm"
                    :disabled="rollingBack === entry.id || deleting === entry.id"
                    @click="rollback(entry)"
                  >
                    {{ rollingBack === entry.id ? '回滚中…' : '回滚' }}
                  </button>
                  <button
                    type="button"
                    class="btn btn-sm btn-danger"
                    :disabled="deleting === entry.id || rollingBack === entry.id"
                    @click="removeHistory(entry)"
                  >
                    {{ deleting === entry.id ? '删除中…' : '删除' }}
                  </button>
                </div>
              </div>
              <div class="history-meta">
                <span>发布 {{ formatDate(entry.createdAt) }}</span>
                <span>灰度 {{ entry.rolloutPercent }}%</span>
                <span>截止 {{ entry.deadline ?? '—' }}</span>
                <span>发布人 {{ entry.createdBy ?? '—' }}</span>
              </div>
              <p class="history-notes">{{ entry.notes || '—' }}</p>
              <details v-if="entry.releaseNotes.length > 0" class="history-notes-details">
                <summary>更新要点（{{ entry.releaseNotes.length }}）</summary>
                <ul>
                  <li v-for="(note, noteIndex) in entry.releaseNotes" :key="noteIndex">
                    {{ note }}
                  </li>
                </ul>
              </details>
            </article>
          </div>
        </div>
        <div v-if="history.length > 0" class="pagination">
          <span>
            共 {{ filteredHistory.length }} 条 · 第 {{ currentHistoryPage }} / {{ historyPageCount }} 页
          </span>
          <div class="pagination-actions">
            <button
              type="button"
              class="btn btn-sm"
              :disabled="currentHistoryPage <= 1"
              @click="changeHistoryPage(-1)"
            >
              上一页
            </button>
            <button
              type="button"
              class="btn btn-sm"
              :disabled="currentHistoryPage >= historyPageCount"
              @click="changeHistoryPage(1)"
            >
              下一页
            </button>
          </div>
        </div>
      </article>
    </template>
  </section>
</template>

<style scoped>
.channel-version {
  white-space: normal;
  overflow-wrap: anywhere;
}

.rollout-summary {
  margin-bottom: 8px;
}

.channel-editor {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.channel-editor-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.channel-name {
  flex: 1 1 130px;
}

.channel-version-field {
  flex: 2 1 170px;
}

.field-check {
  align-self: end;
  align-items: center;
}

.package-upload {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 12px;
}

.package-file-field {
  flex: 1 1 220px;
  min-width: 0;
}

.package-upload-btn {
  margin-bottom: 1px;
}

.packages-table td {
  vertical-align: middle;
}

.history-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.history-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.history-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
}

.history-version {
  font-size: 14px;
  font-weight: 700;
  overflow-wrap: anywhere;
}

.history-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  color: var(--ink-3);
  font-size: 12px;
}

.history-notes {
  margin: 0;
  color: var(--ink-2);
  font-size: 12.5px;
  line-height: 1.55;
  overflow-wrap: anywhere;
}

.history-notes-details summary {
  cursor: pointer;
  color: var(--ink-3);
  font-size: 12px;
}

.history-notes-details ul {
  margin: 6px 0 0;
  padding-left: 1.1em;
  color: var(--ink-2);
  font-size: 12px;
  line-height: 1.6;
  overflow-wrap: anywhere;
}

@media (max-width: 1100px) {
  .rollout-table td:first-child:not([colspan]),
  .rollout-table td:last-child:not([colspan]) {
    display: block;
  }

  .rollout-table td:first-child::before,
  .rollout-table td:last-child::before {
    display: none;
  }
}

@media (max-width: 900px) {
  .history-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 760px) {
  .channel-editor-head > .channel-name,
  .channel-editor-head > .channel-version-field {
    flex: 1 1 100%;
  }

  .channel-editor-head > .btn {
    flex: 1 1 88px;
  }
}
</style>
