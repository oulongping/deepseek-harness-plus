<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  fetchClients,
  fetchEnterpriseConfig,
  saveEnterpriseConfig,
  type ClientRow,
  type EnterpriseConfig,
} from '../api'
import { formatDate } from '../format'

const clients = ref<ClientRow[]>([])
const config = ref<EnterpriseConfig | null>(null)
const minVersion = ref('')
const updateChannel = ref('')
const telemetryEnabled = ref(true)
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const notice = ref('')
const query = ref('')
const departmentFilter = ref('')
const statusFilter = ref<'ALL' | 'ONLINE' | 'OFFLINE'>('ALL')
const complianceFilter = ref<'ALL' | 'COMPLIANT' | 'NONCOMPLIANT'>('ALL')
const versionFilter = ref('')

const departments = computed(() => [...new Set(clients.value.map((client) => client.department).filter((value): value is string => value !== null && value !== ''))].sort())
const versions = computed(() => [...new Set(clients.value.map((client) => client.version).filter((value): value is string => value !== null && value !== ''))].sort())

const filtered = computed(() => {
  const needle = query.value.trim().toLowerCase()
  return clients.value.filter((client) => {
    if (departmentFilter.value !== '' && client.department !== departmentFilter.value) return false
    if (statusFilter.value === 'ONLINE' && !client.online) return false
    if (statusFilter.value === 'OFFLINE' && client.online) return false
    if (complianceFilter.value === 'COMPLIANT' && !client.compliant) return false
    if (complianceFilter.value === 'NONCOMPLIANT' && client.compliant) return false
    if (versionFilter.value !== '' && client.version !== versionFilter.value) return false
    if (needle === '') return true
    return [client.displayName, client.username, client.deviceName ?? '', client.dshInstance, client.department ?? '', client.team ?? '']
      .some((value) => value.toLowerCase().includes(needle))
  })
})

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
    })
    config.value = saved
    notice.value = '客户端策略已保存'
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
        <button type="button" class="btn" :disabled="loading" @click="load">
          {{ loading ? '加载中…' : '刷新' }}
        </button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="notice" class="alert alert-success" role="status">{{ notice }}</div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">受管设备</div>
        <div class="kpi-value">{{ clients.length }}</div>
        <div class="kpi-foot">已上报心跳的客户端</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">在线</div>
        <div class="kpi-value">{{ clients.filter((client) => client.online).length }}</div>
        <div class="kpi-foot">最近 5 分钟有心跳</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">不合规</div>
        <div class="kpi-value">{{ clients.filter((client) => !client.compliant).length }}</div>
        <div class="kpi-foot">版本或平台不符合策略</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">最低版本</div>
        <div class="kpi-value" style="font-size: 18px">{{ minVersion || '—' }}</div>
        <div class="kpi-foot">低于该版本需要更新</div>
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
        </select>
      </div>
      <div class="field">
        <select v-model="complianceFilter" aria-label="合规状态">
          <option value="ALL">全部合规状态</option>
          <option value="COMPLIANT">合规</option>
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
      <div class="panel-head">
        <div class="panel-title">客户端列表</div>
        <span class="tag">实例绑定</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>成员</th>
              <th>设备</th>
              <th>实例</th>
              <th>部门 / 团队</th>
              <th>版本</th>
              <th>合规</th>
              <th>策略</th>
              <th>最近在线</th>
              <th>状态</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="filtered.length === 0"><td colspan="9" class="empty">没有匹配的客户端</td></tr>
            <tr v-for="client in filtered" :key="client.deviceId ?? client.userId">
              <td>
                <div class="cell-strong">{{ client.displayName }}</div>
                <div class="cell-muted">{{ client.username }}</div>
              </td>
              <td>
                <div>{{ client.deviceName ?? '未上报' }}</div>
                <div class="cell-muted">
                  {{ [client.platform, client.arch].filter(Boolean).join(' · ') || '—' }}
                </div>
              </td>
              <td class="cell-mono">{{ client.dshInstance }}</td>
              <td class="cell-muted">{{ client.department ?? '未分组' }} / {{ client.team ?? '未分组' }}</td>
              <td>
                {{ client.version ?? '—' }}
                <span v-if="client.updateStatus === 'PENDING'" class="tag tag-warn">待更新</span>
                <span v-else-if="client.updateStatus === 'PAUSED'" class="tag">灰度暂停</span>
              </td>
              <td>
                <span class="tag" :class="client.compliant ? 'tag-ok' : 'tag-bad'" :title="complianceLabel(client)">
                  {{ client.compliant ? '合规' : '不合规' }}
                </span>
              </td>
              <td>
                <span class="tag" :class="client.policyUpToDate ? 'tag-ok' : 'tag-bad'">
                  {{ client.policyUpToDate ? '已同步' : '待同步' }}
                </span>
              </td>
              <td>
                <span class="tag" :class="client.online ? 'tag-ok' : ''">
                  {{ client.online ? '在线' : '离线' }}
                </span>
                <span class="cell-muted"> {{ formatDate(client.lastSeenAt) }}</span>
              </td>
              <td>
                <span class="tag" :class="client.status === 'ACTIVE' ? 'tag-ok' : 'tag-bad'">
                  {{ client.status === 'ACTIVE' ? '启用' : '禁用' }}
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="panel mt-12">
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
  </section>
</template>
