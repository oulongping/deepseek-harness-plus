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
const policyVersions = computed(() => {
  const values = new Set<string>()
  for (const channel of config.value?.updates ?? []) {
    const version = channel.version.trim()
    if (version !== '') values.add(version)
  }
  if (minVersion.value.trim() !== '') values.add(minVersion.value.trim())
  for (const group of policyGroups.value) {
    if (group.minVersion.trim() !== '') values.add(group.minVersion.trim())
  }
  return [...values].sort((left, right) => left.localeCompare(right, undefined, { numeric: true }))
})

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
  if (!client.compliant) return { label: '不合规', tone: 'badge-bad' }
  if (client.updateStatus === 'PENDING') return { label: '待更新', tone: 'badge-warn' }
  if (client.updateStatus === 'PAUSED') return { label: '灰度暂停', tone: 'badge-warn' }
  if (client.online) return { label: '在线', tone: 'badge-ok' }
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
  <section class="page">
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

    <div class="stat-grid cols-4">
      <article class="stat">
        <div class="stat-head">
          <span class="stat-label">设备 / 安装实例</span>
          <span class="stat-icon">
            <svg viewBox="0 0 24 24"><use href="#i-monitor" /></svg>
          </span>
        </div>
        <div class="stat-value">
          {{ overviewGroups.length }}<span class="stat-unit"> / {{ totalInstallations }}</span>
        </div>
        <div class="stat-foot">按成员与设备合并展示</div>
      </article>

      <article class="stat">
        <div class="stat-head">
          <span class="stat-label">在线</span>
          <span class="stat-icon ok">
            <svg viewBox="0 0 24 24"><use href="#i-server" /></svg>
          </span>
        </div>
        <div class="stat-value">{{ onlineDevices }}</div>
        <div class="stat-foot">{{ offlineInstallations }} 个离线安装实例</div>
      </article>

      <article class="stat">
        <div class="stat-head">
          <span class="stat-label">待更新</span>
          <span class="stat-icon" :class="pendingUpdateDevices > 0 ? 'warn' : 'ok'">
            <svg viewBox="0 0 24 24"><use href="#i-download" /></svg>
          </span>
        </div>
        <div class="stat-value">{{ pendingUpdateDevices }}</div>
        <div class="stat-foot">当前要求 {{ minVersion || '—' }}</div>
      </article>

      <article class="stat">
        <div class="stat-head">
          <span class="stat-label">异常设备</span>
          <span class="stat-icon" :class="nonCompliantDevices > 0 ? 'bad' : 'ok'">
            <svg viewBox="0 0 24 24"><use href="#i-shield" /></svg>
          </span>
        </div>
        <div class="stat-value">{{ nonCompliantDevices }}</div>
        <div class="stat-foot">版本或平台不符合策略</div>
      </article>
    </div>

    <article class="card">
      <div class="filter-bar">
        <input
          v-model="query"
          class="input search"
          placeholder="搜索成员 / 设备 / 实例"
          aria-label="搜索客户端"
        >
        <select v-model="departmentFilter" class="select" aria-label="部门">
          <option value="">全部部门</option>
          <option v-for="department in departments" :key="department" :value="department">{{ department }}</option>
        </select>
        <select v-model="statusFilter" class="select" aria-label="在线状态">
          <option value="ALL">全部状态</option>
          <option value="ONLINE">在线</option>
          <option value="OFFLINE">离线</option>
          <option value="NONCOMPLIANT">不合规</option>
        </select>
        <select v-model="versionFilter" class="select" aria-label="版本">
          <option value="">全部版本</option>
          <option v-for="version in versions" :key="version" :value="version">{{ version }}</option>
        </select>
        <span class="filter-count">{{ filtered.length }} / {{ clients.length }} 台</span>
      </div>

      <header class="card-head">
        <div>
          <div class="card-title">设备与安装实例</div>
          <div class="card-sub">同一成员、设备名和系统合并展示；每次启动生成的安装 ID 保留在历史实例中</div>
        </div>
        <div class="device-tools">
          <label class="checkbox">
            <input v-model="showInstallations" type="checkbox">
            <span>显示全部安装实例</span>
          </label>
          <select v-model.number="cleanupDays" class="select select-sm cleanup-days" aria-label="离线清理天数">
            <option :value="7">7 天未活跃</option>
            <option :value="30">30 天未活跃</option>
            <option :value="90">90 天未活跃</option>
            <option :value="180">180 天未活跃</option>
          </select>
          <button type="button" class="btn btn-sm" :disabled="cleaningDevices" @click="removeStaleDevices">
            {{ cleaningDevices ? '清理中…' : '清理离线记录' }}
          </button>
        </div>
      </header>

      <div class="card-body flush">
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
                <th class="num">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="groups.length === 0">
                <td colspan="8">
                  <div class="empty">
                    <span class="empty-icon">
                      <svg viewBox="0 0 24 24"><use href="#i-monitor" /></svg>
                    </span>
                    <span class="empty-title">没有匹配的客户端</span>
                    <span class="empty-sub">调整上方的搜索与筛选条件，或等待客户端下次心跳上报。</span>
                  </div>
                </td>
              </tr>
              <template v-for="group in groups" :key="group.key">
                <tr class="device-group-row">
                  <td class="cell-main">
                    <div class="cell-stack">
                      <div class="cell-title device-name-line">
                        {{ group.primary.deviceName ?? '未上报' }}
                        <span
                          v-if="group.installationCount > 1"
                          class="badge badge-brand"
                          :title="`${group.installationCount} 个历史安装实例`"
                        >{{ group.installationCount }} 个实例</span>
                      </div>
                      <div class="cell-sub mono break-text">{{ shortDeviceId(group.primary) }}</div>
                    </div>
                  </td>
                  <td>
                    <div class="cell-stack">
                      <div class="cell-title device-name-line">
                        {{ group.primary.username }}
                        <span v-if="group.primary.status !== 'ACTIVE'" class="badge badge-bad">禁用</span>
                      </div>
                      <div class="cell-sub">
                        {{ group.primary.displayName }} · {{ group.primary.department ?? '未分组' }} / {{ group.primary.team ?? '未分组' }}
                      </div>
                    </div>
                  </td>
                  <td class="nowrap">
                    {{ [group.primary.platform, group.primary.arch].filter(Boolean).join(' · ') || '—' }}
                  </td>
                  <td class="cell-mono nowrap">{{ group.primary.version ?? '—' }}</td>
                  <td class="nowrap">
                    <span
                      class="badge"
                      :class="clientStatus(group.primary).tone"
                      :title="complianceLabel(group.primary)"
                    >
                      <span class="dot"></span>{{ clientStatus(group.primary).label }}
                    </span>
                  </td>
                  <td><span class="badge badge-outline">{{ group.primary.policyGroup ?? '默认' }}</span></td>
                  <td class="nowrap cell-muted">{{ formatRelative(group.primary.lastSeenAt) }}</td>
                  <td>
                    <div class="table-actions">
                      <button
                        v-if="group.installationCount > 1"
                        type="button"
                        class="btn-link"
                        :aria-expanded="isExpanded(group.key)"
                        @click="toggleGroup(group.key)"
                      >
                        {{ isExpanded(group.key) ? '收起' : '历史' }}
                      </button>
                      <button type="button" class="btn-link" @click="selectedClient = group.primary">查看</button>
                    </div>
                  </td>
                </tr>
                <tr v-if="isExpanded(group.key)" class="installation-row">
                  <td colspan="8">
                    <div class="installation-history">
                      <div class="installation-head">
                        <strong class="small">安装实例历史</strong>
                        <span class="muted tiny">删除旧记录不会注销账号，也不会删除用量数据；客户端下次心跳会重新登记</span>
                      </div>
                      <div v-for="row in group.rows" :key="row.deviceId ?? row.userId" class="installation-item">
                        <div class="installation-id">
                          <span class="installation-dot" :class="{ online: row.online }" />
                          <code :title="row.deviceId ?? ''">{{ row.deviceId ?? '—' }}</code>
                          <span v-if="row === group.primary" class="badge badge-info">最近活跃</span>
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
      </div>

      <div class="table-foot">
        <span>{{ groups.length }} 个设备组 · {{ totalInstallations }} 条安装实例</span>
        <span>在线状态以最近 5 分钟心跳为准；长期离线记录可按天数批量清理</span>
      </div>
    </article>

    <article id="client-policy" class="card">
      <header class="card-head">
        <div>
          <div class="card-title">客户端策略</div>
          <div class="card-sub">全局默认值；策略组可按部门覆盖</div>
        </div>
        <span class="badge badge-info">下发给客户端</span>
      </header>
      <div class="card-body">
        <div class="form-row">
          <label for="policy-min-version">最低版本</label>
          <div class="form-control">
            <select id="policy-min-version" v-model="minVersion" class="select">
              <option value="">不限制</option>
              <option v-for="version in policyVersions" :key="version" :value="version">{{ version }}</option>
            </select>
            <span class="field-hint">来自更新通道中已配置的版本</span>
          </div>
        </div>
        <div class="form-row">
          <label for="policy-update-channel">更新通道</label>
          <div class="form-control">
            <select id="policy-update-channel" v-model="updateChannel" class="select">
              <option v-for="channel in config?.updates ?? []" :key="channel.channel" :value="channel.channel">
                {{ channel.channel }}
              </option>
            </select>
          </div>
        </div>
        <div class="form-row">
          <label for="policy-telemetry">用量上报</label>
          <div class="form-control">
            <label class="switch">
              <input id="policy-telemetry" v-model="telemetryEnabled" type="checkbox">
              <span>允许客户端上报用量与成本</span>
            </label>
          </div>
        </div>
        <div class="form-row">
          <label>允许平台</label>
          <div class="form-control">
            <span class="muted">{{ config?.clientPolicy.allowedPlatforms.join('、') ?? '—' }}</span>
          </div>
        </div>
      </div>
      <div class="card-foot">
        <span class="grow"></span>
        <button type="button" class="btn btn-primary" :disabled="saving" @click="savePolicy">
          {{ saving ? '保存中…' : '保存策略' }}
        </button>
      </div>
    </article>

    <article class="card">
      <header class="card-head">
        <div>
          <div class="card-title">策略组</div>
          <div class="card-sub">按部门覆盖最低版本、更新通道与用量上报；未设置的项继承全局策略</div>
        </div>
        <button type="button" class="btn btn-sm" @click="addPolicyGroup">新增策略组</button>
      </header>
      <div class="card-body flush">
        <div class="table-wrap">
          <table v-table-labels class="policy-groups-table">
            <thead>
              <tr>
                <th>名称</th>
                <th>部门（逗号分隔，ALL 表示全部）</th>
                <th>最低版本</th>
                <th>更新通道</th>
                <th>用量上报</th>
                <th class="num">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="policyGroups.length === 0">
                <td colspan="6">
                  <div class="empty">
                    <span class="empty-icon">
                      <svg viewBox="0 0 24 24"><use href="#i-sliders" /></svg>
                    </span>
                    <span class="empty-title">未设置策略组</span>
                    <span class="empty-sub">全部客户端使用全局策略；点击“新增策略组”按部门覆盖。</span>
                  </div>
                </td>
              </tr>
              <tr v-for="(group, index) in policyGroups" :key="index">
                <td><input v-model="group.name" class="input input-sm" placeholder="研发-标准" aria-label="策略组名称"></td>
                <td>
                  <input
                    v-model="group.departmentsText"
                    class="input input-sm"
                    placeholder="研发中心, 平台组"
                    aria-label="策略组部门"
                  >
                </td>
                <td>
                  <select v-model="group.minVersion" class="select select-sm" aria-label="策略组最低版本">
                    <option value="">继承全局</option>
                    <option v-for="version in policyVersions" :key="version" :value="version">
                      {{ version }}
                    </option>
                  </select>
                </td>
                <td>
                  <select v-model="group.updateChannel" class="select select-sm" aria-label="策略组更新通道">
                    <option value="">继承全局</option>
                    <option v-for="channel in config?.updates ?? []" :key="channel.channel" :value="channel.channel">
                      {{ channel.channel }}
                    </option>
                  </select>
                </td>
                <td>
                  <select v-model="group.telemetry" class="select select-sm" aria-label="策略组用量上报">
                    <option value="inherit">继承全局</option>
                    <option value="on">允许</option>
                    <option value="off">禁止</option>
                  </select>
                </td>
                <td>
                  <div class="table-actions">
                    <button type="button" class="btn-link danger" @click="removePolicyGroup(index)">删除</button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <div class="card-foot">
        <span>与上方全局策略一起保存；客户端下次心跳读取新策略。</span>
        <button type="button" class="btn btn-primary" :disabled="saving" @click="savePolicy">
          {{ saving ? '保存中…' : '保存策略' }}
        </button>
      </div>
    </article>

    <div v-if="selectedClient" class="modal-backdrop" @click.self="selectedClient = null">
      <div class="modal" role="dialog" aria-modal="true" aria-label="客户端详情">
        <header class="modal-header">
          <div>
            <h2>客户端详情</h2>
            <p>{{ selectedClient.deviceName ?? '未上报' }} · {{ selectedClient.username }}</p>
          </div>
          <button type="button" class="modal-close" aria-label="关闭" @click="selectedClient = null">×</button>
        </header>
        <div class="modal-body">
          <div class="detail-group">
            <div class="section-title">设备与成员</div>
            <dl class="kv">
              <dt>设备</dt>
              <dd>{{ selectedClient.deviceName ?? '未上报' }}</dd>
              <dt>设备 ID</dt>
              <dd class="mono">{{ selectedClient.deviceId ?? '—' }}</dd>
              <dt>成员</dt>
              <dd>{{ selectedClient.displayName }} · {{ selectedClient.username }}</dd>
              <dt>组织</dt>
              <dd>{{ selectedClient.department ?? '未分组' }} / {{ selectedClient.team ?? '未分组' }}</dd>
              <dt>系统</dt>
              <dd>{{ [selectedClient.platform, selectedClient.arch].filter(Boolean).join(' · ') || '—' }}</dd>
              <dt>版本</dt>
              <dd class="mono">{{ selectedClient.version ?? '—' }}</dd>
            </dl>
          </div>
          <div class="detail-group">
            <div class="section-title">策略与状态</div>
            <dl class="kv">
              <dt>状态</dt>
              <dd>
                <span class="badge" :class="clientStatus(selectedClient).tone">
                  <span class="dot"></span>{{ clientStatus(selectedClient).label }}
                </span>
              </dd>
              <dt>策略组</dt>
              <dd>{{ selectedClient.policyGroup ?? '默认' }}</dd>
              <dt>策略同步</dt>
              <dd>
                <span class="badge" :class="selectedClient.policyUpToDate ? 'badge-ok' : 'badge-bad'">
                  <span class="dot"></span>{{ selectedClient.policyUpToDate ? '已同步' : '待同步' }}
                </span>
              </dd>
              <dt>实例</dt>
              <dd class="mono">{{ selectedClient.dshInstance }}</dd>
              <dt>最后活跃</dt>
              <dd>{{ formatRelative(selectedClient.lastSeenAt) }}</dd>
            </dl>
          </div>
          <div class="detail-group">
            <div class="section-title">合规检查</div>
            <div class="row-wrap">
              <span class="badge" :class="selectedClient.compliant ? 'badge-ok' : 'badge-bad'">
                <span class="dot"></span>{{ selectedClient.compliant ? '符合客户端策略' : '不符合客户端策略' }}
              </span>
              <span v-for="issue in selectedClient.complianceIssues" :key="issue" class="badge badge-bad">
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
.stat-unit {
  color: var(--ink-3);
  font-size: 13px;
  font-weight: 400;
  letter-spacing: 0;
}

.device-tools {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
}

.cleanup-days {
  width: auto;
  flex: 0 0 auto;
}

.device-name-line {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 7px;
}

.clients-table tr.installation-row > td {
  padding: 0;
  background: var(--surface-2);
}

.installation-history {
  padding: 13px 16px 14px;
}

.installation-head {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 10px;
  margin-bottom: 9px;
}

.installation-item {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(170px, 0.8fr) auto;
  align-items: center;
  gap: 12px;
  padding: 9px 0;
  border-top: 1px solid var(--line);
}

.installation-id {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.installation-id code {
  overflow: hidden;
  color: var(--ink-2);
  font-family: var(--font-mono);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.installation-dot {
  width: 6px;
  height: 6px;
  flex: 0 0 auto;
  border-radius: 50%;
  background: var(--ink-4);
}

.installation-dot.online {
  background: var(--ok);
}

.installation-time {
  color: var(--ink-3);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
}

.installation-item .btn {
  min-width: 78px;
}

.detail-group + .detail-group {
  margin-top: 16px;
}

.detail-group .section-title {
  margin-bottom: 10px;
}

@media (min-width: 1101px) {
  .clients-table td {
    max-width: 280px;
  }
}

@media (max-width: 1100px) {
  .clients-table tr.installation-row {
    grid-column: 1 / -1;
  }

  .clients-table tr.device-group-row {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0 24px;
  }

  .clients-table tr.device-group-row > td {
    grid-template-columns: 88px minmax(0, 1fr);
    align-content: center;
    padding: 8px 0;
  }

  .clients-table tr.device-group-row > td:first-child,
  .clients-table tr.device-group-row > td:nth-child(2),
  .clients-table tr.device-group-row > td:last-child {
    grid-column: 1 / -1;
  }

  .clients-table tr.device-group-row > td:first-child {
    display: block;
  }

  .clients-table tr.device-group-row > td:first-child::before,
  .clients-table tr.device-group-row > td:last-child::before {
    display: none;
  }

  .policy-groups-table td:last-child:not([colspan]) {
    display: block;
  }

  .policy-groups-table td:last-child::before {
    display: none;
  }
}

@media (max-width: 760px) {
  .device-tools {
    justify-content: flex-start;
    width: 100%;
  }

  .clients-table tr.device-group-row {
    grid-template-columns: minmax(0, 1fr);
  }

  .clients-table tr.device-group-row > td {
    grid-column: auto;
  }

  .installation-head {
    align-items: flex-start;
    flex-direction: column;
  }

  .installation-item {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 7px 10px;
  }

  .installation-id {
    grid-column: 1 / -1;
  }

  .installation-item .btn {
    grid-column: 2;
    grid-row: 2;
  }
}
</style>
