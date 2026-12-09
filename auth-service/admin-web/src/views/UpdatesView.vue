<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  fetchClients,
  fetchEnterpriseConfig,
  fetchUpdateHistory,
  fetchUpdateRollout,
  publishUpdate,
  rollbackUpdate,
  saveEnterpriseConfig,
  type ClientRow,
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

const config = ref<EnterpriseConfig | null>(null)
const updates = ref<EditableUpdate[]>([])
const clients = ref<ClientRow[]>([])
const history = ref<UpdateReleaseRow[]>([])
const rollout = ref<UpdateRollout | null>(null)
const loading = ref(false)
const saving = ref(false)
const publishing = ref('')
const rollingBack = ref('')
const pausing = ref(false)
const error = ref('')
const notice = ref('')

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

function startRelease(): void {
  addChannel()
  scrollToChannels()
}

function editable(row: UpdateChannel): EditableUpdate {
  return { ...row, releaseNotesText: (row.releaseNotes ?? []).join('\n') }
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [response, clientResponse, releases, rolloutResponse] = await Promise.all([
      fetchEnterpriseConfig(),
      fetchClients(),
      fetchUpdateHistory(),
      fetchUpdateRollout(),
    ])
    config.value = response
    updates.value = response.updates.map(editable)
    clients.value = clientResponse.clients
    history.value = releases
    rollout.value = rolloutResponse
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

function removeChannel(index: number): void {
  updates.value.splice(index, 1)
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

async function save(): Promise<void> {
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
    notice.value = '更新通道已保存'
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
        <button type="button" class="btn btn-primary" @click="startRelease">发布新版本</button>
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

      <div v-if="rollout" class="grid-2-1">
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
            <button type="button" class="btn btn-sm btn-primary" :disabled="saving" @click="save">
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
            <span class="empty-sub">点击“新增通道”或右上角“发布新版本”开始配置。</span>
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
                <button type="button" class="btn btn-sm btn-danger" @click="removeChannel(index)">删除</button>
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

      <article id="update-history" class="card">
        <header class="card-head">
          <div>
            <div class="card-title">更新历史</div>
            <div class="card-sub">每次发布都会留档；可回滚到任一历史版本</div>
          </div>
          <span class="badge">{{ history.length }} 条</span>
        </header>
        <div class="card-body flush">
          <div class="table-wrap">
            <table v-table-labels class="history-table">
              <thead>
                <tr>
                  <th>发布时间</th>
                  <th>通道</th>
                  <th>版本</th>
                  <th class="num">灰度 %</th>
                  <th>强制</th>
                  <th>强制截止</th>
                  <th>说明</th>
                  <th>发布人</th>
                  <th class="num">操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-if="history.length === 0">
                  <td colspan="9">
                    <div class="empty">
                      <span class="empty-icon">
                        <svg viewBox="0 0 24 24"><use href="#i-file" /></svg>
                      </span>
                      <span class="empty-title">还没有发布记录</span>
                      <span class="empty-sub">在“更新通道”中发布一个版本后，这里会出现历史记录。</span>
                    </div>
                  </td>
                </tr>
                <tr v-for="entry in history" :key="entry.id">
                  <td class="cell-muted nowrap">{{ formatDate(entry.createdAt) }}</td>
                  <td class="cell-mono">{{ entry.channel }}</td>
                  <td class="cell-strong">{{ entry.version }}</td>
                  <td class="num">{{ entry.rolloutPercent }}%</td>
                  <td>
                    <span class="badge" :class="entry.mandatory ? 'badge-warn' : 'badge-outline'">
                      {{ entry.mandatory ? '强制' : '可选' }}
                    </span>
                  </td>
                  <td class="cell-muted nowrap">{{ entry.deadline ?? '—' }}</td>
                  <td class="cell-muted">{{ entry.notes || '—' }}</td>
                  <td class="cell-muted">{{ entry.createdBy ?? '—' }}</td>
                  <td>
                    <div class="table-actions">
                      <button type="button" class="btn btn-sm" :disabled="rollingBack === entry.id" @click="rollback(entry)">
                        {{ rollingBack === entry.id ? '回滚中…' : '回滚' }}
                      </button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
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

.history-table td {
  overflow-wrap: anywhere;
}

@media (min-width: 1101px) {
  .history-table td {
    max-width: 300px;
  }
}

@media (max-width: 1100px) {
  .rollout-table td:first-child:not([colspan]),
  .rollout-table td:last-child:not([colspan]),
  .history-table td:first-child:not([colspan]),
  .history-table td:last-child:not([colspan]) {
    display: block;
  }

  .rollout-table td:first-child::before,
  .history-table td:first-child::before,
  .history-table td:last-child::before,
  .rollout-table td:last-child::before {
    display: none;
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
