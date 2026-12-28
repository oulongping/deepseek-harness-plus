<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  cleanupClientDevices,
  deleteClientDevice,
  restoreClientDevice,
  revokeClientDevice,
  fetchClientHistory,
  fetchClients,
  fetchEnterpriseConfig,
  fetchOrg,
  saveEnterpriseConfig,
  type ClientGroup,
  type ClientRow,
  type ClientSummary,
  type EnterpriseConfig,
  type PolicyGroup,
} from '../api'
import { confirmAction } from '../confirm'
import { downloadCsv } from '../download'
import { formatDate, formatRelative } from '../format'
import { useUnsavedChanges } from '../unsaved'

const PAGE_SIZE = 20

interface EditablePolicyGroup {
  name: string
  departmentsText: string
  minVersion: string
  updateChannel: string
  telemetry: 'inherit' | 'on' | 'off'
}

const groups = ref<ClientGroup[]>([])
const total = ref(0)
const page = ref(0)
const summary = ref<ClientSummary | null>(null)
const departments = ref<string[]>([])
const versions = ref<string[]>([])
const config = ref<EnterpriseConfig | null>(null)
const minVersion = ref('')
const updateChannel = ref('')
const telemetryEnabled = ref(true)
const loading = ref(false)
const exporting = ref(false)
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
const selectedHistory = ref<ClientRow[]>([])
const policyOpen = ref(false)
const showInstallations = ref(false)
const expandedGroups = ref<string[]>([])
const deletingDevice = ref('')
const revokingDevice = ref('')
const cleanupDays = ref(30)
const cleaningDevices = ref(false)
const orgDepartments = ref<string[]>([])
const savedPolicySnapshot = ref('')

let filterTimer: ReturnType<typeof setTimeout> | undefined
let loadSeq = 0

function policySnapshot(): string {
  return JSON.stringify({
    minVersion: minVersion.value,
    updateChannel: updateChannel.value,
    telemetryEnabled: telemetryEnabled.value,
    policyGroups: policyGroups.value,
  })
}

const policyDirty = computed(
  () => savedPolicySnapshot.value !== '' && policySnapshot() !== savedPolicySnapshot.value,
)
useUnsavedChanges(policyDirty)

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

const pageCount = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)))
const deviceCount = computed(() => summary.value?.devices ?? 0)
const totalInstallations = computed(() => summary.value?.installations ?? 0)
const offlineInstallations = computed(() => summary.value?.offlineInstallations ?? 0)
const onlineDevices = computed(() => summary.value?.onlineDevices ?? 0)
const pendingUpdateDevices = computed(() => summary.value?.pendingUpdateDevices ?? 0)
const nonCompliantDevices = computed(() => summary.value?.nonCompliantDevices ?? 0)

function filterParams() {
  return {
    query: query.value.trim(),
    department: departmentFilter.value,
    status: statusFilter.value === 'ALL' ? '' : statusFilter.value,
    version: versionFilter.value,
    groupBy: showInstallations.value ? ('installation' as const) : ('user' as const),
  }
}

function applyConfig(policy: EnterpriseConfig): void {
  config.value = policy
  minVersion.value = policy.clientPolicy.minVersion
  updateChannel.value = policy.clientPolicy.updateChannel
  telemetryEnabled.value = policy.clientPolicy.telemetryEnabled
  policyGroups.value = (policy.policyGroups ?? []).map(editableGroup)
  savedPolicySnapshot.value = policySnapshot()
}

function applyResponse(response: Awaited<ReturnType<typeof fetchClients>>): void {
  groups.value = response.items
  total.value = response.total
  page.value = response.page
  summary.value = response.summary
  departments.value = response.facets.departments
  versions.value = response.facets.versions
}

async function loadClients(): Promise<void> {
  const seq = ++loadSeq
  loading.value = true
  error.value = ''
  try {
    const response = await fetchClients({
      ...filterParams(),
      page: page.value,
      size: PAGE_SIZE,
    })
    if (seq !== loadSeq) return
    applyResponse(response)
    if (response.items.length === 0 && response.page > 0 && response.total > 0) {
      page.value = Math.max(0, Math.ceil(response.total / PAGE_SIZE) - 1)
      await loadClients()
    }
  } catch (failure) {
    if (seq === loadSeq) {
      error.value = failure instanceof Error ? failure.message : String(failure)
    }
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

function changePage(delta: number): void {
  const next = page.value + delta
  if (next < 0 || next >= pageCount.value) return
  page.value = next
  void loadClients()
}

function isExpanded(key: string): boolean {
  return expandedGroups.value.includes(key)
}

function toggleGroup(key: string): void {
  expandedGroups.value = isExpanded(key)
    ? expandedGroups.value.filter((item) => item !== key)
    : [...expandedGroups.value, key]
}

function isCurrentRow(row: ClientRow): boolean {
  const current = selectedClient.value
  return current !== null && row.userId === current.userId && row.deviceId === current.deviceId
}

async function selectClient(row: ClientRow): Promise<void> {
  selectedClient.value = row
  selectedHistory.value = []
  try {
    selectedHistory.value = await fetchClientHistory(row.userId)
  } catch {
    selectedHistory.value = [row]
  }
}

async function removeInstallation(row: ClientRow): Promise<void> {
  if (
    !(await confirmAction({
      title: '删除安装记录',
      message: `删除 ${row.deviceName ?? row.username} 的这条历史安装记录？账号和用量数据不会被删除。`,
      confirmText: '删除',
      danger: true,
    }))
  ) {
    return
  }
  if (!row.deviceId) return
  deletingDevice.value = row.deviceId
  error.value = ''
  notice.value = ''
  try {
    await deleteClientDevice(row.userId, row.deviceId)
    if (selectedClient.value?.deviceId === row.deviceId) {
      selectedClient.value = null
      selectedHistory.value = []
    } else if (selectedClient.value !== null) {
      selectedHistory.value = await fetchClientHistory(selectedClient.value.userId).catch(
        () => selectedHistory.value,
      )
    }
    notice.value = '离线安装记录已删除'
    await loadClients()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    deletingDevice.value = ''
  }
}

function applyRevoked(userId: string, deviceId: string, revoked: boolean): void {
  groups.value = groups.value.map((group) => {
    if (group.primary.userId !== userId || !group.rows.some((row) => row.deviceId === deviceId)) {
      return group
    }
    const rows = group.rows.map((row) =>
      row.userId === userId && row.deviceId === deviceId ? { ...row, revoked } : row)
    const primary = rows.find((row) => row.deviceId === group.primary.deviceId) ?? rows[0]!
    return { ...group, primary, rows }
  })
  selectedHistory.value = selectedHistory.value.map((row) =>
    row.userId === userId && row.deviceId === deviceId ? { ...row, revoked } : row)
  if (selectedClient.value?.userId === userId && selectedClient.value.deviceId === deviceId) {
    selectedClient.value = { ...selectedClient.value, revoked }
  }
}

async function toggleDeviceRevoked(row: ClientRow): Promise<void> {
  if (!row.deviceId) return
  const revoke = !row.revoked
  if (
    !(await confirmAction({
      title: revoke ? '撤销设备' : '恢复设备',
      message: revoke
        ? `撤销 ${row.deviceName ?? row.username} 的安装实例？该设备的模型调用会被暂停，直到恢复。`
        : `恢复 ${row.deviceName ?? row.username} 的安装实例？该设备可以继续使用企业模型。`,
      confirmText: revoke ? '撤销' : '恢复',
      danger: revoke,
    }))
  ) {
    return
  }
  revokingDevice.value = row.deviceId
  error.value = ''
  notice.value = ''
  try {
    if (revoke) await revokeClientDevice(row.userId, row.deviceId)
    else await restoreClientDevice(row.userId, row.deviceId)
    applyRevoked(row.userId, row.deviceId, revoke)
    notice.value = revoke ? '设备已撤销' : '设备已恢复'
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    revokingDevice.value = ''
  }
}

async function removeStaleDevices(): Promise<void> {
  if (
    !(await confirmAction({
      title: '清理离线安装记录',
      message: `清理超过 ${cleanupDays.value} 天未活跃的安装记录？在线设备和账号数据不会受影响。`,
      confirmText: '清理',
      danger: true,
    }))
  ) {
    return
  }
  cleaningDevices.value = true
  error.value = ''
  notice.value = ''
  try {
    const result = await cleanupClientDevices(cleanupDays.value)
    notice.value = result.deleted > 0 ? `已清理 ${result.deleted} 条长期离线安装记录` : '没有符合条件的离线记录'
    await loadClients()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    cleaningDevices.value = false
  }
}

async function exportCsv(): Promise<void> {
  if (exporting.value) return
  exporting.value = true
  error.value = ''
  try {
    const collected: ClientGroup[] = []
    let pageIndex = 0
    let expected = 0
    do {
      const response = await fetchClients({
        ...filterParams(),
        page: pageIndex,
        size: 200,
      })
      expected = response.total
      collected.push(...response.items)
      pageIndex += 1
      if (response.items.length === 0) break
    } while (collected.length < expected && pageIndex < 1000)
    const header = ['成员', '账号', '部门', '团队', '设备', '最近设备ID', '历史实例数', '系统', '架构', '版本', '实例', '合规', '在线', '最近在线']
    const lines = collected.map((group) => {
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
    downloadCsv([header, ...lines], `clients-${new Date().toISOString().slice(0, 10)}.csv`)
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    exporting.value = false
  }
}

async function loadDepartments(): Promise<void> {
  try {
    const org = await fetchOrg()
    orgDepartments.value = org.units
      .map((unit) => unit.department)
      .filter((name) => name !== '未分组')
  } catch {
    // Department validation is skipped when the organization directory is unavailable.
  }
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [response, policy] = await Promise.all([
      fetchClients({ ...filterParams(), page: 0, size: PAGE_SIZE }),
      fetchEnterpriseConfig(),
    ])
    applyConfig(policy)
    applyResponse(response)
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    loading.value = false
  }
  void loadDepartments()
}

function hasIssue(client: ClientRow, issue: string): boolean {
  return client.complianceIssues.includes(issue)
}

function clientMinVersion(client: ClientRow): string {
  const group = (config.value?.policyGroups ?? []).find((row) => row.name === (client.policyGroup ?? ''))
  return group?.minVersion?.trim() || minVersion.value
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
  const groups = groupPayload()
  if (orgDepartments.value.length > 0) {
    const known = new Set(orgDepartments.value)
    const unknown = groups
      .flatMap((group) => group.departments)
      .filter((department) => !known.has(department))
    if (unknown.length > 0) {
      error.value = `策略组引用了不存在的部门：${[...new Set(unknown)].join('、')}`
      return
    }
  }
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
      policyGroups: groups,
    })
    applyConfig(saved)
    notice.value = '客户端策略已保存并下发'
    policyOpen.value = false
    await loadClients()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    saving.value = false
  }
}

watch([query, departmentFilter, statusFilter, versionFilter, showInstallations], () => {
  page.value = 0
  if (filterTimer !== undefined) clearTimeout(filterTimer)
  filterTimer = setTimeout(() => {
    filterTimer = undefined
    void loadClients()
  }, 250)
})

onMounted(load)
onBeforeUnmount(() => {
  if (filterTimer !== undefined) clearTimeout(filterTimer)
})
</script>

<template>
  <section class="page">
    <div class="page-head">
      <div>
        <h1 class="page-title">客户端管理</h1>
        <p class="page-sub">查看已绑定实例的客户端，并下发最低版本、更新通道与用量上报策略。</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn" :disabled="exporting" @click="exportCsv">
          <svg class="i"><use href="#i-download" /></svg>
          {{ exporting ? '导出中…' : '导出清单' }}
        </button>
        <button type="button" class="btn btn-primary" @click="policyOpen = true">编辑策略</button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="notice" class="alert alert-success" role="status">{{ notice }}</div>

    <div class="metrics">
      <article class="metric">
        <div class="metric-label">
          <span class="metric-icon brand"><svg class="i"><use href="#i-monitor" /></svg></span>设备 / 安装实例
        </div>
        <div class="metric-value">
          {{ deviceCount }}<small> / {{ totalInstallations }}</small>
        </div>
        <div class="metric-foot">按成员与设备合并展示</div>
      </article>

      <article class="metric">
        <div class="metric-label">
          <span class="metric-icon ok"><svg class="i"><use href="#i-server" /></svg></span>在线
        </div>
        <div class="metric-value">{{ onlineDevices }}</div>
        <div class="metric-foot">{{ offlineInstallations }} 个离线安装实例</div>
      </article>

      <article class="metric">
        <div class="metric-label">
          <span class="metric-icon" :class="pendingUpdateDevices > 0 ? 'warn' : 'info'">
            <svg class="i"><use href="#i-download" /></svg>
          </span>待更新
        </div>
        <div class="metric-value">{{ pendingUpdateDevices }}</div>
        <div class="metric-foot">当前要求 {{ minVersion || '—' }}</div>
      </article>

      <article class="metric">
        <div class="metric-label">
          <span class="metric-icon" :class="nonCompliantDevices > 0 ? 'bad' : 'ok'">
            <svg class="i"><use href="#i-shield" /></svg>
          </span>异常设备
        </div>
        <div class="metric-value">{{ nonCompliantDevices }}</div>
        <div class="metric-foot">版本或平台不符合策略</div>
      </article>
    </div>

    <article class="card">
      <div class="card-body" style="padding: 13px 18px">
        <div class="row-between">
          <div class="policy-strip">
            <div class="policy-item">
              <span class="policy-label">最低版本</span>
              <span class="policy-value mono">{{ minVersion || '不限制' }}</span>
            </div>
            <div class="policy-item">
              <span class="policy-label">更新通道</span>
              <span class="policy-value">{{ updateChannel || '—' }}</span>
            </div>
            <div class="policy-item">
              <span class="policy-label">用量上报</span>
              <span class="policy-value">
                <span class="badge" :class="telemetryEnabled ? 'badge-ok' : 'badge-bad'">
                  <span class="dot"></span>{{ telemetryEnabled ? '开启' : '关闭' }}
                </span>
              </span>
            </div>
            <div class="policy-item">
              <span class="policy-label">策略组</span>
              <span class="policy-value">
                {{ policyGroups.length > 0 ? policyGroups.map((group) => group.name || '未命名').join(' / ') : '仅全局默认' }}
              </span>
            </div>
          </div>
          <button type="button" class="btn btn-sm" @click="policyOpen = true">调整</button>
        </div>
      </div>
    </article>

    <article class="card">
      <div class="toolbar">
        <div class="field-search">
          <svg class="i"><use href="#i-search" /></svg>
          <input
            v-model="query"
            class="input"
            placeholder="搜索成员、设备或实例标识"
            aria-label="搜索客户端"
          >
        </div>
        <select v-model="statusFilter" class="select" aria-label="在线状态">
          <option value="ALL">全部状态</option>
          <option value="ONLINE">在线</option>
          <option value="OFFLINE">离线</option>
          <option value="NONCOMPLIANT">不合规</option>
        </select>
        <select v-model="departmentFilter" class="select" aria-label="部门">
          <option value="">全部部门</option>
          <option v-for="department in departments" :key="department" :value="department">{{ department }}</option>
        </select>
        <select v-model="versionFilter" class="select" aria-label="版本">
          <option value="">全部版本</option>
          <option v-for="version in versions" :key="version" :value="version">{{ version }}</option>
        </select>
        <span class="filter-count spacer tiny muted">{{ total }} 个分组</span>
      </div>

      <div class="device-bar">
        <label class="checkbox">
          <input v-model="showInstallations" type="checkbox">
          <span>显示全部安装实例</span>
        </label>
        <span class="tiny muted">同一成员、设备名和系统合并展示；每次启动生成的安装 ID 保留在历史实例中</span>
        <span class="spacer"></span>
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
                <tr
                  class="device-group-row row-click"
                  @click="selectClient(group.primary)"
                >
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
                  <td @click.stop>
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
                      <button
                        type="button"
                        class="btn btn-ghost btn-sm btn-icon"
                        aria-label="查看客户端"
                        title="查看详情"
                        @click="selectClient(group.primary)"
                      >
                        <svg class="i"><use href="#i-chevron-r" /></svg>
                      </button>
                    </div>
                  </td>
                </tr>
                <tr v-if="isExpanded(group.key)" class="installation-row" @click.stop>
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
                          <span v-if="row.revoked" class="badge badge-warn">已撤销</span>
                        </div>
                        <div class="installation-time">
                          最后活跃 {{ row.lastSeenAt ? formatDate(row.lastSeenAt) : '—' }}
                        </div>
                        <button
                          type="button"
                          class="btn btn-sm"
                          :class="{ 'btn-danger': !row.revoked }"
                          :disabled="revokingDevice === row.deviceId || row.deviceId === null"
                          :title="row.revoked ? '恢复该设备的企业模型访问' : '暂停该设备的企业模型访问'"
                          @click="toggleDeviceRevoked(row)"
                        >
                          {{ revokingDevice === row.deviceId ? '处理中…' : row.revoked ? '恢复设备' : '撤销设备' }}
                        </button>
                        <button
                          v-if="row.online"
                          type="button"
                          class="btn btn-sm"
                          disabled
                          title="在线设备不能删除"
                        >在线</button>
                        <button
                          v-else
                          type="button"
                          class="btn btn-sm btn-danger"
                          :disabled="deletingDevice === row.deviceId || row.deviceId === null"
                          title="删除这条离线安装记录"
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

      <div v-if="total > 0" class="pagination">
        <span>第 {{ page + 1 }} / {{ pageCount }} 页 · 共 {{ total }} 组</span>
        <div class="pagination-actions">
          <button type="button" class="btn btn-sm" :disabled="page === 0 || loading" @click="changePage(-1)">
            上一页
          </button>
          <button type="button" class="btn btn-sm" :disabled="page + 1 >= pageCount || loading" @click="changePage(1)">
            下一页
          </button>
        </div>
      </div>

      <div class="table-foot">
        <span>本页 {{ groups.length }} 组 · 全部 {{ totalInstallations }} 条安装实例</span>
        <span>在线状态以最近 5 分钟心跳为准；长期离线记录可按天数批量清理</span>
      </div>
    </article>

    <template v-if="policyOpen">
      <div class="drawer-backdrop" @click="policyOpen = false"></div>
      <aside class="drawer wide" role="dialog" aria-modal="true" aria-label="客户端策略">
        <header class="drawer-head">
          <div>
            <div class="drawer-title">客户端策略</div>
            <div class="drawer-sub">全局默认值；策略组可按部门覆盖</div>
          </div>
          <button type="button" class="modal-close" aria-label="关闭" @click="policyOpen = false">×</button>
        </header>
        <div class="drawer-body">
          <section class="drawer-section">
            <div class="sec-title">全局策略</div>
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
          </section>
          <section class="drawer-section">
            <div class="row-between" style="margin-bottom: 9px">
              <div class="sec-title" style="margin-bottom: 0">策略组</div>
              <button type="button" class="btn btn-sm" @click="addPolicyGroup">新增策略组</button>
            </div>
            <div class="table-wrap policy-table-wrap">
              <table v-table-labels class="policy-groups-table">
                <thead>
                  <tr>
                    <th>名称</th>
                    <th>部门（ALL 表示全部）</th>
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
            <div class="field-hint" style="margin-top: 8px">与全局策略一起保存；客户端下次心跳读取新策略。</div>
          </section>
        </div>
        <footer class="drawer-foot">
          <button type="button" class="btn" @click="policyOpen = false">取消</button>
          <button type="button" class="btn btn-primary" :disabled="saving" @click="savePolicy">
            {{ saving ? '保存中…' : '保存策略' }}
          </button>
        </footer>
      </aside>
    </template>

    <template v-if="selectedClient">
      <div class="drawer-backdrop" @click="selectedClient = null"></div>
      <aside class="drawer" role="dialog" aria-modal="true" aria-label="客户端详情">
        <header class="drawer-head">
          <div style="min-width: 0">
            <div class="drawer-title truncate">{{ selectedClient.deviceName ?? '未上报设备' }}</div>
            <div class="drawer-sub truncate">{{ selectedClient.deviceId ?? '—' }} · {{ selectedClient.displayName }}</div>
          </div>
          <div class="row">
            <span class="badge" :class="clientStatus(selectedClient).tone">
              <span class="dot"></span>{{ clientStatus(selectedClient).label }}
            </span>
            <button type="button" class="modal-close" aria-label="关闭" @click="selectedClient = null">×</button>
          </div>
        </header>
        <div class="drawer-body">
          <div class="drawer-section">
            <div class="sec-title">设备信息</div>
            <dl class="dl">
              <dt>成员</dt>
              <dd>{{ selectedClient.displayName }} · {{ selectedClient.username }}</dd>
              <dt>组织</dt>
              <dd>{{ selectedClient.department ?? '未分组' }} / {{ selectedClient.team ?? '未分组' }}</dd>
              <dt>系统</dt>
              <dd>{{ [selectedClient.platform, selectedClient.arch].filter(Boolean).join(' · ') || '—' }}</dd>
              <dt>客户端版本</dt>
              <dd class="mono">{{ selectedClient.version ?? '—' }}</dd>
              <dt>策略组</dt>
              <dd>{{ selectedClient.policyGroup ?? '默认' }}</dd>
              <dt>最后活跃</dt>
              <dd>{{ formatRelative(selectedClient.lastSeenAt) }}</dd>
              <dt>实例标识</dt>
              <dd class="mono">{{ selectedClient.dshInstance }}</dd>
              <dt>Host URL</dt>
              <dd class="mono break-text">{{ selectedClient.hostUrl ?? '—' }}</dd>
            </dl>
          </div>
          <div class="drawer-section">
            <div class="sec-title">策略合规检查</div>
            <div class="checklist">
              <div class="check-item" :class="hasIssue(selectedClient, 'VERSION') ? 'bad' : 'ok'">
                <span class="check-dot" />
                <span class="grow">
                  <template v-if="hasIssue(selectedClient, 'VERSION')">
                    版本低于最低要求（当前 {{ selectedClient.version ?? '未上报' }}，要求 {{ clientMinVersion(selectedClient) || '—' }}）
                  </template>
                  <template v-else>
                    最低版本 {{ clientMinVersion(selectedClient) || '不限制' }} 已满足
                  </template>
                </span>
              </div>
              <div class="check-item" :class="hasIssue(selectedClient, 'PLATFORM') ? 'bad' : 'ok'">
                <span class="check-dot" />
                <span class="grow">
                  <template v-if="hasIssue(selectedClient, 'PLATFORM')">
                    平台与架构不在允许范围内（{{ [selectedClient.platform, selectedClient.arch].filter(Boolean).join(' · ') || '未上报' }}）
                  </template>
                  <template v-else>平台与架构在允许范围内</template>
                </span>
              </div>
              <div class="check-item" :class="selectedClient.policyUpToDate ? 'ok' : 'warn'">
                <span class="check-dot" />
                <span class="grow">
                  {{ selectedClient.policyUpToDate ? '策略已同步到最新版本' : '策略尚未同步到最新版本' }}
                </span>
              </div>
              <div
                v-for="issue in selectedClient.complianceIssues.filter((item) => item !== 'VERSION' && item !== 'PLATFORM')"
                :key="issue"
                class="check-item bad"
              >
                <span class="check-dot" />
                <span class="grow">{{ issue }}</span>
              </div>
            </div>
          </div>
          <div class="drawer-section">
            <div class="sec-title">安装实例历史</div>
            <div v-if="selectedHistory.length === 0" class="tiny muted">暂无安装记录</div>
            <div v-for="row in selectedHistory" :key="row.deviceId ?? row.userId" class="history-item">
              <span class="installation-dot" :class="{ online: row.online }" />
              <code class="mono grow truncate" :title="row.deviceId ?? ''">{{ row.deviceId ?? '—' }}</code>
              <span v-if="isCurrentRow(row)" class="badge badge-info">最近活跃</span>
              <span class="tiny muted nowrap">{{ row.lastSeenAt ? formatDate(row.lastSeenAt) : '—' }}</span>
            </div>
          </div>
        </div>
        <footer class="drawer-foot">
          <button
            type="button"
            class="btn"
            @click="selectedClient = null; policyOpen = true"
          >下发策略</button>
          <span class="grow"></span>
          <button type="button" class="btn btn-primary" @click="selectedClient = null">关闭</button>
        </footer>
      </aside>
    </template>
  </section>
</template>

<style scoped>
.stat-unit {
  color: var(--ink-3);
  font-size: 13px;
  font-weight: 400;
  letter-spacing: 0;
}

.device-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 8px 18px;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
  background: var(--surface-2);
}

.checklist {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.check-item {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 12px;
  line-height: 1.55;
  color: var(--ink-2);
}

.check-dot {
  width: 7px;
  height: 7px;
  flex: 0 0 auto;
  margin-top: 5px;
  border-radius: 50%;
  background: var(--ink-4);
}

.check-item.ok .check-dot {
  background: var(--ok);
}

.check-item.warn .check-dot {
  background: var(--warn);
}

.check-item.bad .check-dot {
  background: var(--bad);
}

.history-item {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 7px 0;
  border-top: 1px solid var(--line);
  font-size: 12px;
}

.history-item:first-of-type {
  border-top: 0;
}

.history-item code {
  color: var(--ink-2);
  font-size: 11px;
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

.clients-table tr.device-group-row:hover {
  background: var(--surface-hover);
}

.detail-group + .detail-group {
  margin-top: 16px;
}

.detail-group .section-title {
  margin-bottom: 10px;
}

@media (min-width: 1281px) {
  .clients-table td {
    max-width: 280px;
  }
}

@media (max-width: 1280px) {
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
