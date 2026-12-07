<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import {
  cleanupClientDevices,
  deleteClientDevice,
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
const showInstallations = ref(false)
const expandedGroups = ref<string[]>([])
const deletingDevice = ref('')
const cleanupDays = ref(30)
const cleaningDevices = ref(false)

interface ClientGroup {
  key: string
  primary: ClientRow
  rows: ClientRow[]
  installationCount: number
}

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
    return [client.displayName, client.username, client.deviceName ?? '', client.deviceId ?? '', client.dshInstance, client.department ?? '', client.team ?? '']
      .some((value) => value.toLowerCase().includes(needle))
  })
})

const groups = computed<ClientGroup[]>(() => {
  if (showInstallations.value) {
    return filtered.value.map((row) => ({
      key: row.deviceId ?? row.userId,
      primary: row,
      rows: [row],
      installationCount: 1,
    }))
  }
  const byDevice = new Map<string, ClientRow[]>()
  for (const row of filtered.value) {
    const key = `${row.userId}:${row.deviceName ?? '未上报'}:${row.platform ?? ''}`
    const rows = byDevice.get(key) ?? []
    rows.push(row)
    byDevice.set(key, rows)
  }
  return [...byDevice.entries()].map(([key, rows]) => {
    const sorted = [...rows].sort((left, right) =>
      Date.parse(right.lastSeenAt ?? '') - Date.parse(left.lastSeenAt ?? ''))
    return { key, primary: sorted[0]!, rows: sorted, installationCount: rows.length }
  })
})

const overviewGroups = computed(() => {
  const byDevice = new Map<string, ClientRow[]>()
  for (const row of clients.value) {
    const key = `${row.userId}:${row.deviceName ?? '未上报'}:${row.platform ?? ''}`
    const rows = byDevice.get(key) ?? []
    rows.push(row)
    byDevice.set(key, rows)
  }
  return [...byDevice.values()].map((rows) =>
    [...rows].sort((left, right) => Date.parse(right.lastSeenAt ?? '') - Date.parse(left.lastSeenAt ?? ''))[0]!)
})
const totalInstallations = computed(() => clients.value.length)
const offlineInstallations = computed(() => clients.value.filter((client) => !client.online).length)
const onlineDevices = computed(() => overviewGroups.value.filter((client) => client.online).length)
const pendingUpdateDevices = computed(() => overviewGroups.value.filter((client) => client.updateStatus === 'PENDING').length)
const nonCompliantDevices = computed(() => overviewGroups.value.filter((client) => !client.compliant).length)

function isExpanded(key: string): boolean {
  return expandedGroups.value.includes(key)
}

function toggleGroup(key: string): void {
  expandedGroups.value = isExpanded(key)
    ? expandedGroups.value.filter((item) => item !== key)
    : [...expandedGroups.value, key]
}

async function removeInstallation(row: ClientRow): Promise<void> {
  if (!window.confirm(`删除 ${row.deviceName ?? row.username} 的这条历史安装记录？账号和用量数据不会被删除。`)) return
  if (!row.deviceId) return
  deletingDevice.value = row.deviceId
  error.value = ''
  notice.value = ''
  try {
    await deleteClientDevice(row.userId, row.deviceId)
    clients.value = clients.value.filter((client) =>
      !(client.userId === row.userId && client.deviceId === row.deviceId))
    if (selectedClient.value?.deviceId === row.deviceId) selectedClient.value = null
    notice.value = '离线安装记录已删除'
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    deletingDevice.value = ''
  }
}

async function removeStaleDevices(): Promise<void> {
  if (!window.confirm(`清理超过 ${cleanupDays.value} 天未活跃的安装记录？在线设备和账号数据不会受影响。`)) return
  cleaningDevices.value = true
  error.value = ''
  notice.value = ''
  try {
    const result = await cleanupClientDevices(cleanupDays.value)
    notice.value = result.deleted > 0 ? `已清理 ${result.deleted} 条长期离线安装记录` : '没有符合条件的离线记录'
    await load()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    cleaningDevices.value = false
  }
}

function scrollToPolicy(): void {
  document.getElementById('client-policy')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function exportCsv(): void {
  const header = ['成员', '账号', '部门', '团队', '设备', '最近设备ID', '历史实例数', '系统', '架构', '版本', '实例', '合规', '在线', '最近在线']
  const lines = groups.value.map((group) => {
    const client = group.primary
    return [
      client.displayName,
      client.username,
      client.department ?? '',
      client.team ?? '',
      client.deviceName ?? '',
      client.deviceId ?? '',
      group.installationCount,
      client.platform ?? '',
      client.arch ?? '',
      client.version ?? '',
      client.dshInstance,
      client.compliant ? '合规' : '不合规',
      client.online ? '在线' : '离线',
      client.lastSeenAt === null ? '' : formatDate(client.lastSeenAt),
    ]
  })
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
        <div class="kpi-label">设备 / 安装实例</div>
        <div class="kpi-value">{{ overviewGroups.length }}<small class="kpi-unit"> / {{ totalInstallations }}</small></div>
        <div class="kpi-foot">按成员与设备合并展示</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">在线</div>
        <div class="kpi-value">{{ onlineDevices }}</div>
        <div class="kpi-foot">{{ offlineInstallations }} 个离线安装实例</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">待更新</div>
        <div class="kpi-value">{{ pendingUpdateDevices }}</div>
        <div class="kpi-foot">当前要求 {{ minVersion || '—' }}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">异常设备</div>
        <div class="kpi-value">{{ nonCompliantDevices }}</div>
        <div class="kpi-foot">版本或平台不符合策略</div>
      </div>
    </div>

    <div class="toolbar filter-bar clients-filters mt-12">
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
      <span class="muted filter-count">{{ filtered.length }} / {{ clients.length }} 台</span>
    </div>

    <div class="panel mt-12 device-panel">
      <div class="panel-head device-panel-head">
        <div>
          <div class="panel-title">设备与安装实例</div>
          <div class="panel-sub">同一成员、设备名和系统合并展示；每次启动生成的安装 ID 保留在历史实例中</div>
        </div>
        <div class="device-tools">
          <label class="show-installations">
            <input v-model="showInstallations" type="checkbox" />
            显示全部安装实例
          </label>
          <select v-model.number="cleanupDays" aria-label="离线清理天数" class="cleanup-days">
            <option :value="7">7 天未活跃</option>
            <option :value="30">30 天未活跃</option>
            <option :value="90">90 天未活跃</option>
            <option :value="180">180 天未活跃</option>
          </select>
          <button type="button" class="btn btn-sm" :disabled="cleaningDevices" @click="removeStaleDevices">
            {{ cleaningDevices ? '清理中…' : '清理离线记录' }}
          </button>
        </div>
      </div>
      <div class="table-wrap">
        <table v-table-labels class="clients-table">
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
            <tr v-if="groups.length === 0"><td colspan="8" class="empty">没有匹配的客户端</td></tr>
            <template v-for="group in groups" :key="group.key">
              <tr class="device-group-row">
                <td class="nowrap">
                  <div class="cell-stack">
                    <div class="cell-main device-name-line">
                      {{ group.primary.deviceName ?? '未上报' }}
                      <span v-if="group.installationCount > 1" class="installation-count" :title="`${group.installationCount} 个历史安装实例`">
                        {{ group.installationCount }} 个实例
                      </span>
                    </div>
                    <div class="cell-sub mono">{{ shortDeviceId(group.primary) }}</div>
                  </div>
                </td>
                <td class="nowrap">
                  <div class="cell-stack">
                    <div class="cell-main">
                      {{ group.primary.username }}
                      <span v-if="group.primary.status !== 'ACTIVE'" class="tag tag-bad">禁用</span>
                    </div>
                    <div class="cell-sub">
                      {{ group.primary.displayName }} · {{ group.primary.department ?? '未分组' }} / {{ group.primary.team ?? '未分组' }}
                    </div>
                  </div>
                </td>
                <td class="nowrap">
                  {{ [group.primary.platform, group.primary.arch].filter(Boolean).join(' · ') || '—' }}
                </td>
                <td class="mono nowrap">{{ group.primary.version ?? '—' }}</td>
                <td class="nowrap">
                  <span class="tag" :class="clientStatus(group.primary).tone" :title="complianceLabel(group.primary)">
                    {{ clientStatus(group.primary).label }}
                  </span>
                </td>
                <td><span class="tag">{{ group.primary.policyGroup ?? '默认' }}</span></td>
                <td class="nowrap cell-muted">{{ formatRelative(group.primary.lastSeenAt) }}</td>
                <td class="nowrap">
                  <div class="row-actions">
                    <button
                      v-if="group.installationCount > 1"
                      type="button"
                      class="link-btn history-toggle"
                      :aria-expanded="isExpanded(group.key)"
                      @click="toggleGroup(group.key)"
                    >
                      {{ isExpanded(group.key) ? '收起' : '历史' }}
                    </button>
                    <button type="button" class="link-btn" @click="selectedClient = group.primary">查看</button>
                  </div>
                </td>
              </tr>
              <tr v-if="isExpanded(group.key)" class="installation-row">
                <td colspan="8">
                  <div class="installation-panel">
                    <div class="installation-head">
                      <strong>安装实例历史</strong>
                      <span>删除旧记录不会注销账号，也不会删除用量数据；客户端下次心跳会重新登记</span>
                    </div>
                    <div v-for="row in group.rows" :key="row.deviceId ?? row.userId" class="installation-item">
                      <div class="installation-id">
                        <span class="installation-dot" :class="{ online: row.online }" />
                        <code :title="row.deviceId ?? ''">{{ row.deviceId ?? '—' }}</code>
                        <span v-if="row === group.primary" class="tag tag-info">最近活跃</span>
                      </div>
                      <div class="installation-time">
                        最后活跃 {{ row.lastSeenAt ? formatDate(row.lastSeenAt) : '—' }}
                      </div>
                      <button
                        type="button"
                        class="btn btn-sm btn-danger"
                        :disabled="row.online || deletingDevice === row.deviceId || row.deviceId === null"
                        :title="row.online ? '在线设备不能删除' : '删除这条离线安装记录'"
                        @click="removeInstallation(row)"
                      >
                        {{ deletingDevice === row.deviceId ? '删除中…' : '删除记录' }}
                      </button>
                    </div>
                  </div>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
      <div class="table-footer device-footer">
        <span>{{ groups.length }} 个设备组 · {{ totalInstallations }} 条安装实例</span>
        <span>在线状态以最近 5 分钟心跳为准；长期离线记录可按天数批量清理</span>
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
        <div class="policy-save">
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
        <table v-table-labels class="policy-groups-table">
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
      <div class="panel-body policy-groups-foot">
        <span class="cell-muted">与上方全局策略一起保存；客户端下次心跳读取新策略。</span>
        <button type="button" class="btn btn-primary" :disabled="saving" @click="savePolicy">
          {{ saving ? '保存中…' : '保存策略' }}
        </button>
      </div>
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
  max-width: 100%;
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
.cell-stack {
  min-width: 0;
}

.cell-main {
  font-size: 12.5px;
  font-weight: 500;
  overflow-wrap: anywhere;
  white-space: normal;
}
.cell-sub {
  margin-top: 2px;
  color: var(--muted);
  font-size: 11px;
  line-height: 1.5;
  overflow-wrap: anywhere;
  white-space: normal;
}
.clients-table td.mono {
  overflow-wrap: anywhere;
  white-space: normal;
}
.clients-filters {
  margin-bottom: 0;
}
.clients-filters .field {
  flex: 0 1 160px;
  min-width: 0;
}
.clients-filters .field:first-child {
  flex: 1 1 220px;
}
.clients-filters input,
.clients-filters select {
  width: 100%;
  height: 36px;
  min-width: 0;
  padding: 0 10px;
  border: 1px solid #d0d7df;
  border-radius: 8px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 12.5px;
}
@media (min-width: 1101px) {
  .clients-table td {
    max-width: 280px;
  }
}
.panel-head {
  flex-wrap: wrap;
}
.panel-head > div {
  min-width: 0;
}
.policy-save {
  display: flex;
  justify-content: flex-end;
  margin-top: 14px;
}
.policy-groups-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.policy-groups-foot > span {
  min-width: 0;
  line-height: 1.5;
}
.detail-grid strong {
  min-width: 0;
  overflow-wrap: anywhere;
  white-space: normal;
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
  min-width: 0;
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
@media (max-width: 1100px) {
  .clients-table.data-table tbody {
    grid-template-columns: minmax(0, 1fr);
  }

  .clients-table.data-table .device-group-row {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0 24px;
  }

  .clients-table.data-table .device-group-row > td {
    grid-template-columns: 88px minmax(0, 1fr);
    align-content: center;
    padding: 8px 0;
  }

  .clients-table.data-table .device-group-row > td:first-child {
    display: block;
    grid-column: 1 / -1;
  }

  .clients-table.data-table .device-group-row > td:nth-child(2) {
    grid-column: 1 / -1;
  }

  .clients-table.data-table .device-group-row > td:last-child {
    grid-column: 1 / -1;
    display: flex;
    justify-content: flex-end;
    padding-top: 11px;
  }

  .clients-table.data-table .device-group-row > td:last-child::before {
    display: none;
  }

  .clients-table .tag {
    justify-self: start;
    width: auto;
  }

  .policy-groups-table.data-table td:last-child:not([colspan]) {
    display: block;
  }

  .policy-groups-table.data-table td:last-child::before {
    display: none;
  }

  .policy-groups-table.data-table td:first-child:not([colspan]) {
    display: grid;
    grid-template-columns: minmax(84px, 0.72fr) minmax(0, 1.6fr);
    align-items: center;
    gap: 10px;
    border-bottom: 0;
    padding-bottom: 7px;
  }

  .policy-groups-table.data-table td:first-child::before {
    display: block;
  }

  .policy-groups-table td {
    min-width: 0;
  }

  .policy-groups-table .table-input,
  .policy-groups-table .table-input.wide {
    width: 100%;
  }
}
@media (max-width: 760px) {
  .clients-filters .field,
  .clients-filters .field:first-child {
    flex: 1 1 calc(50% - 8px);
  }
  .clients-filters .field:first-child {
    flex-basis: 100%;
  }
  .clients-filters .toolbar-spacer {
    display: none;
  }

  .clients-table.data-table .device-group-row {
    grid-template-columns: minmax(0, 1fr);
  }

  .clients-table.data-table .device-group-row > td {
    grid-template-columns: 88px minmax(0, 1fr);
  }

  .clients-table.data-table .device-group-row > td:first-child,
  .clients-table.data-table .device-group-row > td:nth-child(2),
  .clients-table.data-table .device-group-row > td:last-child {
    grid-column: auto;
  }

  .clients-table.data-table .device-group-row > td:first-child::before {
    display: none;
  }

  .clients-table.data-table .device-group-row > td:last-child .row-actions {
    justify-content: flex-start;
  }

  .clients-table.data-table .device-group-row .cell-sub {
    margin-top: 3px;
  }

  .policy-groups-table.data-table td:first-child:not([colspan]),
  .policy-groups-table.data-table td:not(:first-child):not([colspan]) {
    display: block;
    padding: 7px 0;
  }
  .policy-groups-table.data-table td::before {
    display: block;
    margin-bottom: 5px;
  }
  .policy-groups-table .table-input {
    height: 36px;
  }
  .policy-save .btn,
  .policy-groups-foot .btn {
    width: 100%;
  }
  .policy-groups-foot {
    align-items: stretch;
    flex-direction: column;
  }
}
@media (max-width: 700px) {
  .detail-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 560px) {
  .page-head > div:first-child {
    flex: 1 1 100%;
  }
  .page-actions {
    width: 100%;
  }
  .page-actions .btn {
    flex: 1 1 auto;
  }
}
@media (pointer: coarse) {
  .clients-filters input,
  .clients-filters select,
  .policy-groups-table .table-input {
    font-size: 16px;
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

.kpi-unit {
  color: var(--muted);
  font-size: 13px;
  font-weight: 400;
  letter-spacing: 0;
}

.device-panel-head {
  align-items: flex-start;
}

.device-tools {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
}

.show-installations {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 30px;
  color: var(--text-secondary);
  font-size: 11.5px;
  white-space: nowrap;
}

.show-installations input {
  width: 15px;
  height: 15px;
  accent-color: var(--primary);
}

.cleanup-days {
  height: 30px;
  padding: 0 8px;
  border: 1px solid #d0d7df;
  border-radius: 8px;
  background: var(--surface);
  color: var(--text-secondary);
  font: inherit;
  font-size: 11.5px;
}

.device-name-line {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}

.installation-count {
  display: inline-flex;
  align-items: center;
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--primary-soft);
  color: var(--primary);
  font-size: 10px;
  font-weight: 500;
  white-space: nowrap;
}

.row-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
}

.history-toggle {
  color: var(--text-secondary);
}

.installation-row > td {
  padding: 0;
  border-bottom: 1px solid var(--border);
  background: var(--surface-muted);
  white-space: normal;
}

.installation-panel {
  padding: 13px 16px 14px;
}

.installation-head {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin-bottom: 9px;
}

.installation-head strong {
  flex: 0 0 auto;
  font-size: 12px;
  font-weight: 600;
}

.installation-head span {
  color: var(--muted);
  font-size: 10.5px;
  line-height: 1.5;
}

.installation-item {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(170px, 0.8fr) auto;
  align-items: center;
  gap: 12px;
  padding: 9px 0;
  border-top: 1px solid var(--border);
}

.installation-id {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.installation-id code {
  overflow: hidden;
  color: var(--text-secondary);
  font-family: var(--mono);
  font-size: 10.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.installation-dot {
  width: 6px;
  height: 6px;
  flex: 0 0 auto;
  border-radius: 50%;
  background: var(--muted);
}

.installation-dot.online {
  background: var(--success);
}

.installation-time {
  color: var(--muted);
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
}

.installation-item .btn {
  min-width: 78px;
}

.device-footer {
  justify-content: flex-start;
  gap: 8px 18px;
  padding: 12px 16px;
  border-top: 1px solid var(--border);
  line-height: 1.5;
}

.device-footer span + span::before {
  margin-right: 18px;
  color: var(--border);
  content: '·';
}

@media (max-width: 1100px) {
  .installation-row.data-table td[colspan] {
    display: block;
    width: 100%;
    padding: 0;
    border: 0;
    border-radius: 0;
  }

  .installation-row.data-table td[colspan]::before {
    display: none;
  }
}

@media (max-width: 760px) {
  .device-tools {
    justify-content: flex-start;
    width: 100%;
  }

  .show-installations {
    flex: 1 1 100%;
  }

  .cleanup-days {
    flex: 1 1 130px;
    height: 36px;
  }

  .device-tools .btn {
    flex: 1 1 130px;
    min-height: 36px;
  }

  .installation-head {
    align-items: flex-start;
    flex-direction: column;
    gap: 4px;
  }

  .installation-item {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 7px 10px;
  }

  .installation-id {
    grid-column: 1 / -1;
  }

  .installation-time {
    min-width: 0;
  }

  .installation-item .btn {
    grid-column: 2;
    grid-row: 2;
  }

  .device-footer {
    flex-direction: column;
    gap: 5px;
  }
}
</style>
