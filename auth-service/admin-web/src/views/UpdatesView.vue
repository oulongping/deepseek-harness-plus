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
  if (row.paused) return { label: '已暂停', tone: 'tag-warn' }
  if (row.version.trim() === '') return { label: '未配置', tone: '' }
  if (config.value?.clientPolicy.updateChannel === row.channel) {
    return { label: '当前通道', tone: 'tag-ok' }
  }
  return { label: '已配置', tone: 'tag-info' }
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
  if (status === 'COMPLETE') return 'tag-ok'
  if (status === 'IN_PROGRESS') return 'tag-warn'
  if (status === 'PAUSED') return 'tag-bad'
  return 'tag'
}

function checkTone(status: UpdateCheck['status']): string {
  if (status === 'PASS') return 'tag-ok'
  if (status === 'FAIL') return 'tag-bad'
  return 'tag-warn'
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
  <section>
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
    <div v-if="loading" class="card empty">加载中…</div>

    <template v-else>
      <div class="channel-grid">
        <div v-for="card in channelCards" :key="card.channel" class="panel channel-card">
          <div class="row-between">
            <span class="channel-title mono">{{ card.channel }}</span>
            <span class="tag" :class="channelStatus(card).tone">{{ channelStatus(card).label }}</span>
          </div>
          <div class="channel-version mono">{{ card.version || '—' }}</div>
          <div class="channel-sub">
            已安装 {{ card.installed }} / {{ clients.length }} 台 · {{ card.percent }}%
            <span v-if="pendingClients > 0"> · {{ pendingClients }} 台待更新</span>
          </div>
          <div class="progress mt-12"><span :style="{ width: `${card.percent}%` }" /></div>
          <div class="row-between channel-foot">
            <span>{{ card.installed }} / {{ clients.length }} 台</span>
            <button type="button" class="link-btn" @click="scrollToChannels">详情</button>
          </div>
        </div>
      </div>

      <div v-if="rollout" class="rollout-grid mt-12">
        <div class="panel">
          <div class="panel-head">
            <div class="panel-title">{{ rollout.update.channel }} {{ rollout.update.version }} 灰度批次</div>
            <div class="row" style="display: flex; gap: 8px; align-items: center">
              <span class="tag" :class="rollout.update.paused ? 'tag-warn' : 'tag-ok'">
                {{ rollout.update.paused ? '已暂停' : `${rolloutPercent()}% 已升级` }}
              </span>
              <button type="button" class="btn btn-sm" :disabled="pausing" @click="toggleRolloutPause">
                {{ pausing ? '处理中…' : rollout.update.paused ? '继续灰度' : '暂停灰度' }}
              </button>
            </div>
          </div>
          <div class="panel-body">
            <div class="row-between rollout-summary" style="margin-bottom: 8px">
              <span class="cell-muted">受管设备 {{ rollout.target }} 台 · 已升级 {{ rollout.upgraded }} 台</span>
              <span class="cell-muted">目标灰度 {{ rollout.update.rolloutPercent }}%</span>
            </div>
            <div class="progress">
              <span :style="{ width: `${Math.max(2, rolloutPercent())}%` }" />
            </div>
            <div class="table-wrap mt-12">
              <table v-table-labels>
                <thead><tr><th>批次</th><th>部门</th><th>目标</th><th>已升级</th><th>状态</th></tr></thead>
                <tbody>
                  <tr v-if="rollout.batches.length === 0"><td colspan="5" class="empty">还没有受管设备</td></tr>
                  <tr v-for="(batch, index) in rollout.batches" :key="batch.department">
                    <td class="cell-muted">{{ index + 1 }}</td>
                    <td class="cell-strong">{{ batch.department }}</td>
                    <td>{{ batch.target }}</td>
                    <td>{{ batch.upgraded }}</td>
                    <td><span class="tag" :class="batchTone(batch.status)">{{ batchLabel(batch.status) }}</span></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
        <div class="panel">
          <div class="panel-head">
            <div class="panel-title">发布前检查</div>
            <span class="tag">{{ rollout.update.version }}</span>
          </div>
          <div class="panel-body">
            <div v-for="check in rollout.checks" :key="check.id" class="row-between release-check"
              style="padding: 9px 0; border-bottom: 1px solid #f0f1f3">
              <div class="release-check-copy">
                <div class="cell-strong">{{ check.title }}</div>
                <div class="cell-muted">{{ check.detail }}</div>
              </div>
              <span class="tag" :class="checkTone(check.status)">{{ checkLabel(check.status) }}</span>
            </div>
          </div>
        </div>
      </div>

      <div id="update-channels" class="panel">
        <div class="panel-head channel-panel-head">
          <div class="panel-title">更新通道</div>
          <div class="row panel-actions" style="display: flex; gap: 8px; align-items: center">
            <button type="button" class="btn btn-sm" @click="addChannel">新增通道</button>
            <button type="button" class="btn btn-sm btn-primary" :disabled="saving" @click="save">
              {{ saving ? '保存中…' : '保存通道' }}
            </button>
          </div>
        </div>
        <div class="channel-list">
          <div v-if="updates.length === 0" class="empty">还没有更新通道</div>
          <div v-for="(row, index) in updates" :key="index" class="channel-editor">
            <div class="channel-editor-head">
              <input v-model="row.channel" class="table-input channel-name" placeholder="stable" />
              <input v-model="row.version" class="table-input channel-version" placeholder="0.2.4" />
              <span class="tag" :class="channelStatus(row).tone">{{ channelStatus(row).label }}</span>
              <span class="channel-spacer" />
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
            <div class="channel-editor-grid">
              <label class="field">
                <span>灰度 %</span>
                <input v-model.number="row.rolloutPercent" type="number" min="0" max="100" class="table-input" />
              </label>
              <label class="field checkbox">
                <span>强制更新</span>
                <input v-model="row.mandatory" type="checkbox" />
              </label>
              <label class="field checkbox">
                <span>暂停灰度</span>
                <input v-model="row.paused" type="checkbox" />
              </label>
              <label class="field">
                <span>发布时间</span>
                <span class="inline-field">
                  <input v-model="row.publishedAt" type="date" class="table-input" />
                  <button type="button" class="btn btn-sm" @click="publishNow(row)">今天</button>
                </span>
              </label>
              <label class="field">
                <span>强制截止</span>
                <input v-model="row.deadline" type="date" class="table-input" />
              </label>
              <label class="field">
                <span>说明</span>
                <input v-model="row.notes" class="table-input" placeholder="更新说明" />
              </label>
            </div>
            <label class="field release-notes">
              <span>更新要点（每行一条）</span>
              <textarea
                v-model="row.releaseNotesText"
                class="table-input table-textarea"
                rows="3"
                placeholder="修复长时间会话的内存增长&#10;插件市场支持离线包导入"
              />
            </label>
          </div>
        </div>
      </div>

      <div id="update-history" class="panel mt-12">
        <div class="panel-head">
          <div class="panel-title">更新历史</div>
          <span class="tag">{{ history.length }} 条</span>
        </div>
        <div class="table-wrap">
          <table v-table-labels class="history-table">
            <thead>
              <tr>
                <th>发布时间</th>
                <th>通道</th>
                <th>版本</th>
                <th>灰度 %</th>
                <th>强制</th>
                <th>强制截止</th>
                <th>说明</th>
                <th>发布人</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="history.length === 0"><td colspan="9" class="empty">还没有发布记录</td></tr>
              <tr v-for="entry in history" :key="entry.id">
                <td class="cell-muted">{{ formatDate(entry.createdAt) }}</td>
                <td>{{ entry.channel }}</td>
                <td class="cell-strong">{{ entry.version }}</td>
                <td>{{ entry.rolloutPercent }}%</td>
                <td>
                  <span class="tag" :class="entry.mandatory ? 'tag-warn' : 'tag'">
                    {{ entry.mandatory ? '强制' : '可选' }}
                  </span>
                </td>
                <td class="cell-muted">{{ entry.deadline ?? '—' }}</td>
                <td class="cell-muted">{{ entry.notes || '—' }}</td>
                <td class="cell-muted">{{ entry.createdBy ?? '—' }}</td>
                <td>
                  <button type="button" class="btn btn-sm" :disabled="rollingBack === entry.id"
                    @click="rollback(entry)">
                    {{ rollingBack === entry.id ? '回滚中…' : '回滚' }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.table-input {
  width: 100%;
  min-width: 90px;
  height: 30px;
  padding: 0 8px;
  border: 1px solid #d0d3d9;
  border-radius: 7px;
  font-size: 12px;
  font-family: inherit;
  background: var(--surface);
  color: var(--text);
}
.table-input:focus {
  outline: none;
  border-color: var(--primary);
  box-shadow: 0 0 0 3px rgba(31, 111, 235, 0.1);
}
.table-textarea {
  height: auto;
  min-height: 66px;
  padding: 6px 8px;
  resize: vertical;
}
.row-actions {
  display: flex;
  gap: 6px;
}
.channel-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}
.channel-card {
  padding: 16px;
}
.channel-title {
  min-width: 0;
  font-size: 13px;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.channel-card .row-between {
  align-items: flex-start;
}
.channel-card .channel-version {
  margin-top: 9px;
  font-size: 26px;
  font-weight: 700;
  letter-spacing: -0.02em;
  overflow-wrap: anywhere;
}
.channel-sub {
  margin-top: 2px;
  color: var(--muted);
  font-size: 11.5px;
  line-height: 1.5;
}
.channel-foot {
  margin-top: 5px;
  color: var(--muted);
  font-size: 11px;
}
.link-btn {
  border: 0;
  background: none;
  padding: 0;
  color: var(--primary);
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
}
.link-btn:hover {
  text-decoration: underline;
}
.rollout-grid {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
  gap: 12px;
  align-items: start;
}
.rollout-grid .panel-head,
.rollout-summary,
.release-check {
  flex-wrap: wrap;
}
.rollout-grid .panel-head > :first-child {
  min-width: 0;
  overflow-wrap: anywhere;
}
.release-check-copy {
  min-width: 0;
  flex: 1 1 220px;
}
.release-check-copy .cell-muted {
  margin-top: 3px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.history-table td {
  overflow-wrap: anywhere;
}
@media (min-width: 1101px) {
  .history-table td {
    max-width: 300px;
  }
}
@media (max-width: 1280px) {
  .channel-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 1100px) {
  .channel-editor-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .rollout-grid .data-table td:first-child:not([colspan]),
  .rollout-grid .data-table td:last-child:not([colspan]),
  .history-table.data-table td:first-child:not([colspan]),
  .history-table.data-table td:last-child:not([colspan]) {
    display: block;
  }
  .rollout-grid .data-table td:first-child {
    padding-bottom: 7px;
    border-bottom: 0;
  }
  .rollout-grid .data-table td:first-child::before {
    display: block;
  }
  .history-table.data-table td:first-child::before,
  .history-table.data-table td:last-child::before,
  .rollout-grid .data-table td:last-child::before {
    display: none;
  }
}
@media (max-width: 1000px) {
  .rollout-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
.channel-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px 16px;
}
.channel-editor {
  padding: 14px 16px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface);
}
.channel-editor-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.channel-name {
  flex: 1 1 130px;
  width: 130px;
}
.channel-editor-head > .channel-version {
  flex: 2 1 170px;
  width: 170px;
}
.channel-editor-head > .tag {
  flex: 0 0 auto;
}
.channel-spacer {
  flex: 1;
}
.channel-editor-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px 14px;
  margin-top: 12px;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  color: var(--muted);
  font-size: 11.5px;
}
.field.checkbox {
  flex-direction: row;
  align-items: center;
  justify-content: flex-start;
  gap: 8px;
  padding-top: 18px;
}
.field.checkbox input {
  width: 16px;
  height: 16px;
}
.inline-field {
  display: flex;
  align-items: center;
  gap: 6px;
}
.inline-field .table-input {
  flex: 1 1 auto;
}
.release-notes {
  margin-top: 10px;
}
.channel-editor .table-input {
  min-width: 0;
}
@media (max-width: 900px) {
  .channel-editor-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .field.checkbox {
    padding-top: 0;
  }
}
@media (max-width: 760px) {
  .channel-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .rollout-grid .panel-head,
  .channel-panel-head {
    align-items: flex-start;
    flex-wrap: wrap;
  }
  .panel-actions {
    width: 100%;
    flex-wrap: wrap;
  }
  .panel-actions .btn {
    flex: 1 1 auto;
  }
  .channel-editor,
  .channel-list {
    padding-left: 12px;
    padding-right: 12px;
  }
  .channel-editor-head > .channel-name,
  .channel-editor-head > .channel-version {
    flex: 1 1 100%;
    width: 100%;
  }
  .channel-spacer {
    display: none;
  }
  .channel-editor-head > .btn {
    flex: 1 1 88px;
  }
  .inline-field {
    flex-wrap: wrap;
  }
  .inline-field .table-input {
    flex-basis: 150px;
  }
  .history-table td:last-child .btn {
    width: 100%;
  }
}
@media (pointer: coarse) {
  .channel-editor .table-input {
    font-size: 16px;
  }
}
</style>
