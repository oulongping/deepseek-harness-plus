<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import {
  fetchClients,
  fetchEnterpriseConfig,
  saveEnterpriseConfig,
  type ClientRow,
  type EnterpriseConfig,
  type PolicyGroup,
} from '../api'
import { formatDate, formatRelative } from '../format'

interface EditablePolicyGroup {
  name: string
  departmentsText: string
  minVersion: string
  updateChannel: string
  telemetry: 'inherit' | 'on' | 'off'
}

const clients = ref<ClientRow[]>([])
const config = ref<EnterpriseConfig | null>(null)
const minVersion = ref('')
const updateChannel = ref('')
const telemetryEnabled = ref(true)
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const notice = ref('')
const route = useRoute()
const query = ref(typeof route.query.q === 'string' ? route.query.q : '')
const departmentFilter = ref('')
const statusFilter = ref<'ALL' | 'ONLINE' | 'OFFLINE' | 'NONCOMPLIANT'>('ALL')
const versionFilter = ref('')
const policyGroups = ref<EditablePolicyGroup[]>([])
const selectedClient = ref<ClientRow | null>(null)

function editableGroup(group: PolicyGroup): EditablePolicyGroup {
  return {
    name: group.name,
    departmentsText: (group.departments ?? []).join(', '),
    minVersion: group.minVersion ?? '',
    updateChannel: group.updateChannel ?? '',
    telemetry:
      group.telemetryEnabled === null ? 'inherit' : group.telemetryEnabled ? 'on' : 'off',
  }
}

function addPolicyGroup(): void {
  policyGroups.value.push({
    name: '',
    departmentsText: '',
    minVersion: '',
    updateChannel: '',
    telemetry: 'inherit',
  })
}

function removePolicyGroup(index: number): void {
  policyGroups.value.splice(index, 1)
}

function groupPayload(): PolicyGroup[] {
  return policyGroups.value
    .filter((group) => group.name.trim() !== '')
    .map((group) => ({
      name: group.name.trim(),
      departments: group.departmentsText
        .split(/[,，]/u)
        .map((value) => value.trim())
        .filter((value) => value !== ''),
      minVersion: group.minVersion.trim(),
      updateChannel: group.updateChannel,
      telemetryEnabled:
        group.telemetry === 'inherit' ? null : group.telemetry === 'on',
    }))
}

const departments = computed(() => [...new Set(clients.value.map((client) => client.department).filter((value): value is string => value !== null && value !== ''))].sort())
const versions = computed(() => [...new Set(clients.value.map((client) => client.version).filter((value): value is string => value !== null && value !== ''))].sort())

const filtered = computed(() => {
  const needle = query.value.trim().toLowerCase()
  return clients.value.filter((client) => {
    if (departmentFilter.value !== '' && client.department !== departmentFilter.value) return false
    if (statusFilter.value === 'ONLINE' && !client.online) return false
    if (statusFilter.value === 'OFFLINE' && client.online) return false
    if (statusFilter.value === 'NONCOMPLIANT' && client.compliant) return false
    if (versionFilter.value !== '' && client.version !== versionFilter.value) return false
    if (needle === '') return true
    return [client.displayName, client.username, client.deviceName ?? '', client.dshInstance, client.department ?? '', client.team ?? '']
      .some((value) => value.toLowerCase().includes(needle))
  })
})

const pendingUpdates = computed(
  () => clients.value.filter((client) => client.updateStatus === 'PENDING').length,
)

function scrollToPolicy(): void {
  document.getElementById('client-policy')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function exportCsv(): void {
  const header = ['成员', '账号', '部门', '团队', '设备', '设备ID', '系统', '架构', '版本', '实例', '合规', '在线', '最近在线']
  const lines = filtered.value.map((client) => [
    client.displayName,
    client.username,
    client.department ?? '',
    client.team ?? '',
    client.deviceName ?? '',
    client.deviceId ?? '',
    client.platform ?? '',
    client.arch ?? '',
    client.version ?? '',
    client.dshInstance,
    client.compliant ? '合规' : '不合规',
    client.online ? '在线' : '离线',
    client.lastSeenAt === null ? '' : formatDate(client.lastSeenAt),
  ])
  const csv = [header, ...lines]
    .map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(','))
    .join('\n')
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `clients-${new Date().toISOString().slice(0, 10)}.csv`
  anchor.click()
  URL.revokeObjectURL(url)
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [response, policy] = await Promise.all([fetchClients(), fetchEnterpriseConfig()])
    clients.value = response.clients
    config.value = policy
    minVersion.value = policy.clientPolicy.minVersion
    updateChannel.value = policy.clientPolicy.updateChannel
    telemetryEnabled.value = policy.clientPolicy.telemetryEnabled
    policyGroups.value = (policy.policyGroups ?? []).map(editableGroup)
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    loading.value = false
  }
}

function complianceLabel(client: ClientRow): string {
  if (client.complianceIssues.length === 0) {
    return client.compliant ? '符合客户端策略' : '尚未上报设备信息'
  }
  return client.complianceIssues
    .map((issue) => issue === 'VERSION' ? '版本低于最低要求' : issue === 'PLATFORM' ? '平台不受支持' : issue)
    .join('、')
}

function clientStatus(client: ClientRow): { label: string; tone: string } {
  if (!client.compliant) return { label: '不合规', tone: 'tag-bad' }
  if (client.updateStatus === 'PENDING') return { label: '待更新', tone: 'tag-warn' }
  if (client.updateStatus === 'PAUSED') return { label: '灰度暂停', tone: 'tag-warn' }
  if (client.online) return { label: '在线', tone: 'tag-ok' }
  return { label: '离线', tone: '' }
}

function shortDeviceId(client: ClientRow): string {
  const value = client.deviceId ?? client.dshInstance
  if (value.length <= 18) return value
  return `${value.slice(0, 8)}…${value.slice(-4)}`
}

async function savePolicy(): Promise<void> {
  if (!config.value) return
  saving.value = true
  error.value = ''
  notice.value = ''
  try {
    const saved = await saveEnterpriseConfig({
      ...config.value,
      clientPolicy: {
        ...config.value.clientPolicy,
        minVersion: minVersion.value,
        updateChannel: updateChannel.value,
        telemetryEnabled: telemetryEnabled.value,
      },
      policyGroups: groupPayload(),
    })
    config.value = saved
    policyGroups.value = (saved.policyGroups ?? []).map(editableGroup)
    notice.value = '客户端策略已保存并下发'
    await load()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>

<template>
  <section>
    <div class="page-head">
      <div>
        <h1 class="page-title">客户端管理</h1>
        <p class="page-sub">查看已绑定实例的客户端，并下发最低版本、更新通道与用量上报策略。</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn" @click="exportCsv">导出清单</button>
        <button type="button" class="btn btn-primary" @click="scrollToPolicy">批量下发策略</button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="notice" class="alert alert-success" role="status">{{ notice }}</div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">已注册客户端</div>
        <div class="kpi-value">{{ clients.length }}</div>
        <div class="kpi-foot">已上报心跳的客户端</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">在线</div>
        <div class="kpi-value">{{ clients.filter((client) => client.online).length }}</div>
        <div class="kpi-foot">最近 5 分钟有心跳</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">待更新</div>
        <div class="kpi-value">{{ pendingUpdates }}</div>
        <div class="kpi-foot">当前要求 {{ minVersion || '—' }}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">异常设备</div>
        <div class="kpi-value">{{ clients.filter((client) => !client.compliant).length }}</div>
        <div class="kpi-foot">版本或平台不符合策略</div>
      </div>
    </div>

    <div class="toolbar mt-12">
      <div class="field">
        <input v-model="query" placeholder="搜索成员 / 设备 / 实例" aria-label="搜索客户端" />
      </div>
      <div class="field">
        <select v-model="departmentFilter" aria-label="部门">
          <option value="">全部部门</option>
          <option v-for="department in departments" :key="department" :value="department">{{ department }}</option>
        </select>
      </div>
      <div class="field">
        <select v-model="statusFilter" aria-label="在线状态">
          <option value="ALL">全部状态</option>
          <option value="ONLINE">在线</option>
          <option value="OFFLINE">离线</option>
          <option value="NONCOMPLIANT">不合规</option>
        </select>
      </div>
      <div class="field">
        <select v-model="versionFilter" aria-label="版本">
          <option value="">全部版本</option>
          <option v-for="version in versions" :key="version" :value="version">{{ version }}</option>
        </select>
      </div>
      <span class="toolbar-spacer" />
      <span class="muted">{{ filtered.length }} / {{ clients.length }} 台</span>
    </div>

    <div class="panel mt-12">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>设备</th>
              <th>用户 / 组织</th>
              <th>系统</th>
              <th>版本</th>
              <th>状态</th>
              <th>策略组</th>
              <th>最后活跃</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="filtered.length === 0"><td colspan="8" class="empty">没有匹配的客户端</td></tr>
            <tr v-for="client in filtered" :key="client.deviceId ?? client.userId">
              <td class="nowrap">
                <div class="cell-main">{{ client.deviceName ?? '未上报' }}</div>
                <div class="cell-sub mono">{{ shortDeviceId(client) }}</div>
              </td>
              <td class="nowrap">
                <div class="cell-main">
                  {{ client.username }}
                  <span v-if="client.status !== 'ACTIVE'" class="tag tag-bad">禁用</span>
                </div>
                <div class="cell-sub">
                  {{ client.displayName }} · {{ client.department ?? '未分组' }} / {{ client.team ?? '未分组' }}
                </div>
              </td>
              <td class="nowrap">
                {{ [client.platform, client.arch].filter(Boolean).join(' · ') || '—' }}
              </td>
              <td class="mono nowrap">{{ client.version ?? '—' }}</td>
              <td class="nowrap">
                <span class="tag" :class="clientStatus(client).tone" :title="complianceLabel(client)">
                  {{ clientStatus(client).label }}
                </span>
              </td>
              <td><span class="tag">{{ client.policyGroup ?? '默认' }}</span></td>
              <td class="nowrap cell-muted">{{ formatRelative(client.lastSeenAt) }}</td>
              <td class="nowrap">
                <button type="button" class="link-btn" @click="selectedClient = client">查看</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div id="client-policy" class="panel mt-12">
      <div class="panel-head">
        <div class="panel-title">客户端策略</div>
        <span class="tag tag-info">下发给客户端</span>
      </div>
      <div class="panel-body">
        <div class="form-row">
          <label>最低版本</label>
          <input v-model="minVersion" placeholder="例如 0.2.3" />
        </div>
        <div class="form-row">
          <label>更新通道</label>
          <select v-model="updateChannel">
            <option v-for="channel in config?.updates ?? []" :key="channel.channel" :value="channel.channel">
              {{ channel.channel }}
            </option>
          </select>
        </div>
        <div class="form-row">
          <label>用量上报</label>
          <label class="switch-line">
            <input v-model="telemetryEnabled" type="checkbox" />
            允许客户端上报用量与成本
          </label>
        </div>
        <div class="form-row">
          <label>允许平台</label>
          <span class="muted">{{ config?.clientPolicy.allowedPlatforms.join('、') ?? '—' }}</span>
        </div>
        <div style="display: flex; justify-content: flex-end; margin-top: 14px">
          <button type="button" class="btn btn-primary" :disabled="saving" @click="savePolicy">
            {{ saving ? '保存中…' : '保存策略' }}
          </button>
        </div>
      </div>
    </div>

    <div class="panel mt-12">
      <div class="panel-head">
        <div>
          <div class="panel-title">策略组</div>
          <div class="panel-sub">按部门覆盖最低版本、更新通道与用量上报；未设置的项继承全局策略</div>
        </div>
        <button type="button" class="btn btn-sm" @click="addPolicyGroup">新增策略组</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>名称</th>
              <th>部门（逗号分隔，ALL 表示全部）</th>
              <th>最低版本</th>
              <th>更新通道</th>
              <th>用量上报</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="policyGroups.length === 0">
              <td colspan="6" class="empty">未设置策略组，全部客户端使用全局策略</td>
            </tr>
            <tr v-for="(group, index) in policyGroups" :key="index">
              <td><input v-model="group.name" class="table-input" placeholder="研发-标准" /></td>
              <td><input v-model="group.departmentsText" class="table-input wide" placeholder="研发中心, 平台组" /></td>
              <td><input v-model="group.minVersion" class="table-input" placeholder="继承全局" /></td>
              <td>
                <select v-model="group.updateChannel" class="table-input">
                  <option value="">继承全局</option>
                  <option v-for="channel in config?.updates ?? []" :key="channel.channel" :value="channel.channel">
                    {{ channel.channel }}
                  </option>
                </select>
              </td>
              <td>
                <select v-model="group.telemetry" class="table-input">
                  <option value="inherit">继承全局</option>
                  <option value="on">允许</option>
                  <option value="off">禁止</option>
                </select>
              </td>
              <td><button type="button" class="link-btn danger" @click="removePolicyGroup(index)">删除</button></td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="panel-body cell-muted">与上方全局策略一起保存；客户端下次心跳读取新策略。</div>
    </div>

    <div v-if="selectedClient" class="modal-backdrop" @click.self="selectedClient = null">
      <div class="modal" role="dialog" aria-modal="true" aria-label="客户端详情">
        <header class="modal-header">
          <h2>客户端详情</h2>
          <button type="button" class="modal-close" aria-label="关闭" @click="selectedClient = null">×</button>
        </header>
        <div class="modal-body">
          <div class="detail-grid">
            <div><span>设备</span><strong>{{ selectedClient.deviceName ?? '未上报' }}</strong></div>
            <div><span>设备 ID</span><strong class="mono">{{ selectedClient.deviceId ?? '—' }}</strong></div>
            <div><span>成员</span><strong>{{ selectedClient.displayName }} · {{ selectedClient.username }}</strong></div>
            <div><span>组织</span><strong>{{ selectedClient.department ?? '未分组' }} / {{ selectedClient.team ?? '未分组' }}</strong></div>
            <div><span>系统</span><strong>{{ [selectedClient.platform, selectedClient.arch].filter(Boolean).join(' · ') || '—' }}</strong></div>
            <div><span>版本</span><strong class="mono">{{ selectedClient.version ?? '—' }}</strong></div>
            <div><span>状态</span><strong>
              <span class="tag" :class="clientStatus(selectedClient).tone">{{ clientStatus(selectedClient).label }}</span>
            </strong></div>
            <div><span>策略组</span><strong>{{ selectedClient.policyGroup ?? '默认' }}</strong></div>
            <div><span>策略同步</span><strong>
              <span class="tag" :class="selectedClient.policyUpToDate ? 'tag-ok' : 'tag-bad'">
                {{ selectedClient.policyUpToDate ? '已同步' : '待同步' }}
              </span>
            </strong></div>
            <div><span>实例</span><strong class="mono">{{ selectedClient.dshInstance }}</strong></div>
            <div><span>最后活跃</span><strong>{{ formatRelative(selectedClient.lastSeenAt) }}</strong></div>
          </div>
          <div class="detail-checks">
            <div class="detail-label">合规检查</div>
            <div class="checks">
              <span class="tag" :class="selectedClient.compliant ? 'tag-ok' : 'tag-bad'">
                {{ selectedClient.compliant ? '符合客户端策略' : '不符合客户端策略' }}
              </span>
              <span v-for="issue in selectedClient.complianceIssues" :key="issue" class="tag tag-bad">
                {{ issue === 'VERSION' ? '版本低于最低要求' : issue === 'PLATFORM' ? '平台不受支持' : issue }}
              </span>
            </div>
          </div>
        </div>
        <footer class="modal-footer">
          <button type="button" class="btn" @click="selectedClient = null">关闭</button>
        </footer>
      </div>
    </div>
  </section>
</template>

<style scoped>
.table-input {
  width: 130px;
  height: 30px;
  padding: 0 8px;
  border: 1px solid #d0d3d9;
  border-radius: 7px;
  background: var(--surface);
  color: var(--text);
  font-size: 12px;
  font-family: inherit;
}
.table-input.wide {
  width: 220px;
}
.table-input:focus {
  outline: none;
  border-color: var(--primary);
  box-shadow: 0 0 0 3px rgba(31, 111, 235, 0.1);
}
.link-btn.danger {
  color: var(--danger, #c0392b);
}
.link-btn {
  border: 0;
  background: none;
  padding: 0;
  color: var(--primary);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.link-btn:hover {
  text-decoration: underline;
}
.cell-main {
  font-size: 12.5px;
  font-weight: 500;
}
.cell-sub {
  margin-top: 2px;
  color: var(--muted);
  font-size: 11px;
}
.mono {
  font-family: var(--mono);
  font-size: 11.5px;
}
.detail-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 18px;
}
.detail-grid > div {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.detail-grid span {
  color: var(--muted);
  font-size: 11.5px;
}
.detail-grid strong {
  font-size: 12.5px;
  font-weight: 500;
}
.detail-checks {
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px solid var(--border);
}
.detail-label {
  margin-bottom: 8px;
  color: var(--muted);
  font-size: 11.5px;
}
.checks {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
@media (max-width: 700px) {
  .detail-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
.table-wrap th,
.table-wrap td {
  padding-left: 10px;
  padding-right: 10px;
}
.nowrap {
  white-space: nowrap;
}
</style>
