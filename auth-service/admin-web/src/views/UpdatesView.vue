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
const error = ref('')
const notice = ref('')

const pendingClients = computed(() => clients.value.filter((client) => client.updateStatus === 'PENDING').length)
const currentClients = computed(() => clients.value.filter((client) => client.updateStatus === 'CURRENT').length)
const pausedClients = computed(() => clients.value.filter((client) => client.updateStatus === 'PAUSED').length)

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
    channel: 'stable',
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
        <button type="button" class="btn" @click="addChannel">新增通道</button>
        <button type="button" class="btn btn-primary" :disabled="saving" @click="save">
          {{ saving ? '保存中…' : '保存' }}
        </button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="notice" class="alert alert-success" role="status">{{ notice }}</div>
    <div v-if="loading" class="card empty">加载中…</div>

    <template v-else>
      <div class="stat-grid">
        <div class="stat-card">
          <div class="stat-label">待更新设备</div>
          <div class="stat-value">{{ pendingClients }}</div>
          <div class="stat-foot">低于当前通道版本的在线客户端</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">已是最新</div>
          <div class="stat-value">{{ currentClients }}</div>
          <div class="stat-foot">版本已达到或超过当前通道版本</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">灰度暂停</div>
          <div class="stat-value">{{ pausedClients }}</div>
          <div class="stat-foot">因发布暂停而停留在旧版本的设备</div>
        </div>
      </div>

      <div v-if="rollout" class="grid-2 mt-12">
        <div class="panel">
          <div class="panel-head">
            <div class="panel-title">{{ rollout.update.channel }} {{ rollout.update.version }} 灰度批次</div>
            <span class="tag" :class="rollout.update.paused ? 'tag-warn' : 'tag-ok'">
              {{ rollout.update.paused ? '已暂停' : `${rolloutPercent()}% 已升级` }}
            </span>
          </div>
          <div class="panel-body">
            <div class="row-between" style="margin-bottom: 8px">
              <span class="cell-muted">受管设备 {{ rollout.target }} 台 · 已升级 {{ rollout.upgraded }} 台</span>
              <span class="cell-muted">目标灰度 {{ rollout.update.rolloutPercent }}%</span>
            </div>
            <div class="progress">
              <span :style="{ width: `${Math.max(2, rolloutPercent())}%` }" />
            </div>
            <div class="table-wrap mt-12">
              <table>
                <thead><tr><th>部门</th><th>目标</th><th>已升级</th><th>状态</th></tr></thead>
                <tbody>
                  <tr v-if="rollout.batches.length === 0"><td colspan="4" class="empty">还没有受管设备</td></tr>
                  <tr v-for="batch in rollout.batches" :key="batch.department">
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
            <div v-for="check in rollout.checks" :key="check.id" class="row-between"
              style="padding: 9px 0; border-bottom: 1px solid #f0f1f3">
              <div>
                <div class="cell-strong">{{ check.title }}</div>
                <div class="cell-muted">{{ check.detail }}</div>
              </div>
              <span class="tag" :class="checkTone(check.status)">{{ checkLabel(check.status) }}</span>
            </div>
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <div class="panel-title">更新通道</div>
          <span class="tag">灰度按设备 ID 稳定分配</span>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>通道</th>
                <th>版本</th>
                <th>灰度 %</th>
                <th>强制</th>
                <th>暂停</th>
                <th>发布时间</th>
                <th>强制截止</th>
                <th>说明</th>
                <th>更新要点（每行一条）</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="updates.length === 0"><td colspan="10" class="empty">还没有更新通道</td></tr>
              <tr v-for="(row, index) in updates" :key="index">
                <td><input v-model="row.channel" class="table-input" placeholder="stable" /></td>
                <td><input v-model="row.version" class="table-input" placeholder="0.2.4" /></td>
                <td><input v-model.number="row.rolloutPercent" type="number" min="0" max="100" class="table-input" /></td>
                <td><input v-model="row.mandatory" type="checkbox" /></td>
                <td><input v-model="row.paused" type="checkbox" /></td>
                <td>
                  <input v-model="row.publishedAt" type="date" class="table-input" />
                  <button type="button" class="btn btn-sm" @click="publishNow(row)">今天</button>
                </td>
                <td><input v-model="row.deadline" type="date" class="table-input" /></td>
                <td><input v-model="row.notes" class="table-input" placeholder="更新说明" /></td>
                <td>
                  <textarea v-model="row.releaseNotesText" class="table-input table-textarea" rows="3"
                    placeholder="修复长时间会话的内存增长&#10;插件市场支持离线包导入" />
                </td>
                <td>
                  <div class="row-actions">
                    <button type="button" class="btn btn-sm"
                      :disabled="publishing === `${row.channel}:${row.version}` || row.version.trim() === ''"
                      @click="publish(row)">
                      {{ publishing === `${row.channel}:${row.version}` ? '发布中…' : '发布' }}
                    </button>
                    <button type="button" class="btn btn-sm btn-danger" @click="removeChannel(index)">删除</button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="panel mt-12">
        <div class="panel-head">
          <div class="panel-title">更新历史</div>
          <span class="tag">{{ history.length }} 条</span>
        </div>
        <div class="table-wrap">
          <table>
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
.stat-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 12px;
}
.stat-card {
  padding: 14px 16px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
}
.stat-label {
  font-size: 12px;
  color: var(--muted);
}
.stat-value {
  margin-top: 4px;
  font-size: 24px;
  font-weight: 700;
}
.stat-foot {
  margin-top: 2px;
  font-size: 11px;
  color: var(--muted);
}
</style>
