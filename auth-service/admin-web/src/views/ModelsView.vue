<script setup lang="ts">
import { onMounted, ref } from 'vue'
import {
  clearProviderCredential,
  fetchEnterpriseConfig,
  fetchOrg,
  fetchProviderCredentials,
  fetchProviderHealth,
  saveEnterpriseConfig,
  saveProviderCredential,
  type EnterpriseConfig,
  type ModelEntry,
  type ModelProvider,
  type ModelScope,
  type ProviderCredentialStatus,
  type ProviderHealth,
} from '../api'

interface EditableModel extends ModelEntry {
  capabilitiesText: string
}

type Tab = 'providers' | 'catalog' | 'policy'

const tab = ref<Tab>('providers')
const config = ref<EnterpriseConfig | null>(null)
const providers = ref<ModelProvider[]>([])
const models = ref<EditableModel[]>([])
const scopes = ref<ModelScope[]>([])
const departments = ref<string[]>([])
const credentialStatuses = ref<Record<string, ProviderCredentialStatus>>({})
const credentialDrafts = ref<Record<string, string>>({})
const credentialFocused = ref('')
const health = ref<ProviderHealth[]>([])
const checkingHealth = ref(false)
const savingCredential = ref('')
const defaultModel = ref('')
const reasoningEffort = ref('')
const degradeModel = ref('')
const allowCustomModels = ref(true)
const telemetryEnabled = ref(true)
const allowExternalEndpoints = ref(false)
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const notice = ref('')
const editingProvider = ref<number | null>(null)
const providerDraft = ref<ModelProvider | null>(null)
const editingModel = ref<number | null>(null)

function editable(model: ModelEntry): EditableModel {
  return { ...model, capabilities: [...model.capabilities], capabilitiesText: model.capabilities.join('、') }
}

function splitCapabilities(value: string): string[] {
  return value.split(/[、,，]/u).map((entry) => entry.trim()).filter((entry) => entry !== '')
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [policy, org, credentials, providerHealth] = await Promise.all([
      fetchEnterpriseConfig(),
      fetchOrg(),
      fetchProviderCredentials(),
      fetchProviderHealth(),
    ])
    applyConfig(policy)
    departments.value = org.units.map((unit) => unit.department)
    credentialStatuses.value = Object.fromEntries(
      credentials.map((status) => [status.providerId, status]),
    )
    health.value = providerHealth
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    loading.value = false
  }
}

function applyConfig(policy: EnterpriseConfig): void {
  config.value = policy
  providers.value = policy.providers.map((provider) => ({ ...provider }))
  models.value = policy.models.map(editable)
  scopes.value = policy.modelScopes.map((scope) => ({ ...scope, modelIds: [...scope.modelIds] }))
  defaultModel.value = policy.defaultModel
  reasoningEffort.value = policy.reasoningEffort
  degradeModel.value = policy.quotaDefaults.degradeModel
  allowCustomModels.value = policy.system.allowCustomModels
  telemetryEnabled.value = policy.clientPolicy.telemetryEnabled
  allowExternalEndpoints.value = policy.clientPolicy.allowExternalEndpoints
  editingProvider.value = null
  providerDraft.value = null
  editingModel.value = null
}

function providerName(id: string): string {
  return providers.value.find((provider) => provider.id === id)?.name ?? ''
}

function modelCount(providerId: string): number {
  return models.value.filter((model) => model.providerId === providerId).length
}

function providerHealth(providerId: string): ProviderHealth | undefined {
  return health.value.find((row) => row.providerId === providerId)
}

function providerStatus(provider: ModelProvider): { label: string; tone: string } {
  if (!provider.enabled) return { label: '已停用', tone: '' }
  const row = providerHealth(provider.id)
  if (row === undefined) return { label: '未探测', tone: '' }
  return row.reachable ? { label: '连接正常', tone: 'badge-ok' } : { label: '不可达', tone: 'badge-bad' }
}

function providerLatency(providerId: string): string {
  const row = providerHealth(providerId)
  return row !== undefined && row.reachable ? `${row.latencyMs} ms` : '—'
}

function credentialLabel(provider: ModelProvider): string {
  if (credentialConfigured(provider.id)) return '凭据：已保存'
  return provider.credentialRef !== '' ? `凭据：${provider.credentialRef}` : '凭据：未配置'
}

function credentialConfigured(providerId: string): boolean {
  return credentialStatuses.value[providerId]?.configured === true
}

function credentialDraftValue(providerId: string): string {
  return credentialDrafts.value[providerId] ?? ''
}

function credentialUnchanged(providerId: string): boolean {
  const status = credentialStatuses.value[providerId]
  return status?.configured === true
    && status.maskedKey !== null
    && credentialDraftValue(providerId) === status.maskedKey
}

function beginCredentialEdit(providerId: string): void {
  credentialFocused.value = providerId
  if (credentialUnchanged(providerId)) {
    credentialDrafts.value = { ...credentialDrafts.value, [providerId]: '' }
  }
}

function endCredentialEdit(providerId: string): void {
  if (credentialFocused.value === providerId) credentialFocused.value = ''
  if (credentialDraftValue(providerId).trim() !== '') return
  const status = credentialStatuses.value[providerId]
  if (status?.configured === true && status.maskedKey !== null) {
    credentialDrafts.value = { ...credentialDrafts.value, [providerId]: status.maskedKey }
  }
}

function startProviderEdit(index: number): void {
  const provider = providers.value[index]
  if (provider === undefined) return
  editingProvider.value = index
  providerDraft.value = { ...provider }
  credentialDrafts.value = {
    ...credentialDrafts.value,
    [provider.id]: credentialStatuses.value[provider.id]?.maskedKey ?? '',
  }
}

function cancelProviderEdit(): void {
  editingProvider.value = null
  providerDraft.value = null
}

function finishProviderEdit(): void {
  const index = editingProvider.value
  const draft = providerDraft.value
  if (index === null || draft === null) return
  const previous = providers.value[index]
  providers.value[index] = { ...draft }
  if (previous !== undefined && previous.id !== draft.id) {
    for (const model of models.value) {
      if (model.providerId === previous.id) model.providerId = draft.id
    }
  }
  editingProvider.value = null
  providerDraft.value = null
}

function addProvider(): void {
  providers.value.push({ id: '', name: '', endpoint: '', credentialRef: '', enabled: true })
  startProviderEdit(providers.value.length - 1)
}

function removeProvider(index: number): void {
  const [removed] = providers.value.splice(index, 1)
  if (!removed) return
  for (const model of models.value) {
    if (model.providerId === removed.id) model.providerId = ''
  }
  if (editingProvider.value === index) cancelProviderEdit()
  else if (editingProvider.value !== null && editingProvider.value > index) editingProvider.value -= 1
}

async function saveCredential(provider: ModelProvider): Promise<void> {
  const value = credentialDraftValue(provider.id).trim()
  if (provider.id === '' || value === '' || credentialUnchanged(provider.id)) return
  savingCredential.value = provider.id
  error.value = ''
  notice.value = ''
  try {
    const status = await saveProviderCredential(provider.id, value)
    credentialStatuses.value = { ...credentialStatuses.value, [provider.id]: status }
    credentialDrafts.value = { ...credentialDrafts.value, [provider.id]: status.maskedKey ?? '' }
    notice.value = `${provider.name || provider.id} 的密钥已保存（仅服务端可见）`
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    savingCredential.value = ''
  }
}

async function clearCredential(provider: ModelProvider): Promise<void> {
  if (provider.id === '' || !window.confirm(`清除 ${provider.name || provider.id} 的密钥？`)) return
  savingCredential.value = provider.id
  error.value = ''
  notice.value = ''
  try {
    await clearProviderCredential(provider.id)
    credentialStatuses.value = {
      ...credentialStatuses.value,
      [provider.id]: { providerId: provider.id, configured: false, updatedAt: null, maskedKey: null },
    }
    credentialDrafts.value = { ...credentialDrafts.value, [provider.id]: '' }
    notice.value = `${provider.name || provider.id} 的密钥已清除`
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    savingCredential.value = ''
  }
}

function addModel(): void {
  models.value.push({
    id: '',
    name: '',
    providerId: providers.value[0]?.id ?? '',
    provider: providers.value[0]?.name ?? '',
    capabilities: [],
    capabilitiesText: '',
    enabled: true,
    contextWindow: 128000,
    inputPrice: 0,
    outputPrice: 0,
  })
  editingModel.value = models.value.length - 1
}

function startModelEdit(index: number): void {
  editingModel.value = index
}

function finishModelEdit(): void {
  editingModel.value = null
}

function removeModel(index: number): void {
  const [removed] = models.value.splice(index, 1)
  if (removed && defaultModel.value === removed.id) defaultModel.value = ''
  if (removed) {
    for (const scope of scopes.value) {
      scope.modelIds = scope.modelIds.filter((id) => id !== removed.id)
      if (scope.defaultModel === removed.id) scope.defaultModel = ''
    }
  }
  if (editingModel.value === index) editingModel.value = null
  else if (editingModel.value !== null && editingModel.value > index) editingModel.value -= 1
}

function addScope(): void {
  scopes.value.push({ scope: '', modelIds: [], defaultModel: '' })
}

function removeScope(index: number): void {
  scopes.value.splice(index, 1)
}

function contextLabel(value: number): string {
  if (!(value > 0)) return '—'
  if (value >= 1_000_000) return `${Number((value / 1_000_000).toFixed(1))}M`
  return `${Number((value / 1000).toFixed(value % 1000 === 0 ? 0 : 1))}K`
}

function priceLabel(model: EditableModel): string {
  return `¥${model.inputPrice} / ¥${model.outputPrice}`
}

async function save(): Promise<void> {
  if (!config.value) return
  saving.value = true
  error.value = ''
  notice.value = ''
  try {
    const saved = await saveEnterpriseConfig({
      ...config.value,
      providers: providers.value.map((provider) => ({ ...provider })),
      models: models.value.map((model) => ({
        id: model.id,
        name: model.name,
        providerId: model.providerId,
        provider: providerName(model.providerId),
        capabilities: splitCapabilities(model.capabilitiesText),
        enabled: model.enabled,
        contextWindow: Number(model.contextWindow) || 0,
        inputPrice: Number(model.inputPrice) || 0,
        outputPrice: Number(model.outputPrice) || 0,
      })),
      modelScopes: scopes.value.map((scope) => ({
        scope: scope.scope.trim(),
        modelIds: [...scope.modelIds],
        defaultModel: scope.defaultModel,
      })),
      defaultModel: defaultModel.value,
      reasoningEffort: reasoningEffort.value,
      system: { ...config.value.system, allowCustomModels: allowCustomModels.value },
      clientPolicy: {
        ...config.value.clientPolicy,
        telemetryEnabled: telemetryEnabled.value,
        allowExternalEndpoints: allowExternalEndpoints.value,
      },
      quotaDefaults: { ...config.value.quotaDefaults, degradeModel: degradeModel.value },
    })
    applyConfig(saved)
    notice.value = '模型配置已保存并下发，客户端将在下次心跳读取新策略'
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    saving.value = false
  }
}

async function refreshHealth(): Promise<void> {
  checkingHealth.value = true
  error.value = ''
  try {
    health.value = await fetchProviderHealth()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    checkingHealth.value = false
  }
}

onMounted(load)
</script>

<template>
  <section class="page">
    <div class="page-head">
      <div>
        <h1 class="page-title">模型配置</h1>
        <p class="page-sub">供应商凭据、模型目录与下发策略。客户端只看到被授权的模型。</p>
      </div>
      <div class="page-actions">
        <span v-if="config" class="badge badge-outline num">配置版本 v{{ config.configVersion }}</span>
        <button type="button" class="btn btn-primary" :disabled="saving || loading" @click="save">
          {{ saving ? '保存中…' : '下发模型策略' }}
        </button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="notice" class="alert alert-success" role="status">{{ notice }}</div>
    <div v-if="loading" class="card">
      <div class="loading-row"><span class="spinner" aria-hidden="true"></span>加载中…</div>
    </div>

    <template v-else>
      <div class="tabs">
        <button type="button" class="tab" :class="{ active: tab === 'providers' }" @click="tab = 'providers'">
          供应商
        </button>
        <button type="button" class="tab" :class="{ active: tab === 'catalog' }" @click="tab = 'catalog'">
          模型目录
        </button>
        <button type="button" class="tab" :class="{ active: tab === 'policy' }" @click="tab = 'policy'">
          下发策略
        </button>
      </div>

      <div v-if="tab === 'providers'" class="stack">
        <div class="row-between">
          <span class="muted small">已配置 {{ providers.length }} 个供应商</span>
          <button type="button" class="btn btn-sm" @click="addProvider">添加供应商</button>
        </div>
        <div class="grid-3">
          <div v-if="providers.length === 0" class="card">
            <div class="empty">
              <span class="empty-icon">
                <svg viewBox="0 0 24 24"><use href="#i-server" /></svg>
              </span>
              <span class="empty-title">还没有供应商</span>
              <span class="empty-sub">添加供应商并配置接口地址后，才能授权对应模型。</span>
            </div>
          </div>
          <article v-for="(provider, index) in providers" :key="provider.id || index" class="card">
            <header class="card-head">
              <div class="provider-head-main">
                <div class="card-title truncate">{{ provider.name || '未命名供应商' }}</div>
                <div class="card-sub mono truncate" :title="provider.endpoint">
                  {{ provider.endpoint || '未配置接口地址' }}
                </div>
              </div>
              <span class="badge" :class="providerStatus(provider).tone">{{ providerStatus(provider).label }}</span>
            </header>
            <div class="card-body tight">
              <div class="provider-metrics">
                <div>
                  <div class="metric-label">P95 延迟</div>
                  <div class="metric-value num">{{ providerLatency(provider.id) }}</div>
                </div>
                <div>
                  <div class="metric-label">模型数</div>
                  <div class="metric-value num">{{ modelCount(provider.id) }}</div>
                </div>
              </div>
            </div>

            <div v-if="editingProvider === index && providerDraft" class="card-body provider-editor">
              <div class="stack-sm">
                <div class="field">
                  <label class="field-label" :for="`provider-id-${index}`">供应商 ID</label>
                  <input
                    :id="`provider-id-${index}`"
                    v-model="providerDraft.id"
                    class="input input-sm mono"
                    placeholder="deepseek"
                  >
                </div>
                <div class="field">
                  <label class="field-label" :for="`provider-name-${index}`">显示名称</label>
                  <input
                    :id="`provider-name-${index}`"
                    v-model="providerDraft.name"
                    class="input input-sm"
                    placeholder="DeepSeek 私有网关"
                  >
                </div>
                <div class="field">
                  <label class="field-label" :for="`provider-endpoint-${index}`">接口地址</label>
                  <input
                    :id="`provider-endpoint-${index}`"
                    v-model="providerDraft.endpoint"
                    class="input input-sm mono"
                    placeholder="https://llm.example.com/v1"
                  >
                </div>
                <div class="field">
                  <label class="field-label" :for="`provider-credential-ref-${index}`">凭据引用</label>
                  <input
                    :id="`provider-credential-ref-${index}`"
                    v-model="providerDraft.credentialRef"
                    class="input input-sm mono"
                    placeholder="DEEPSEEK_API_KEY"
                  >
                </div>
                <label class="switch">
                  <input v-model="providerDraft.enabled" type="checkbox">
                  <span>启用该供应商</span>
                </label>
              </div>

              <div class="credential-box">
                <div class="row-between">
                  <span class="field-label">上游 API Key</span>
                  <span class="badge" :class="credentialConfigured(providerDraft.id) ? 'badge-ok' : 'badge-warn'">
                    {{ credentialConfigured(providerDraft.id) ? '已配置' : '未配置' }}
                  </span>
                </div>
                <div class="input-group">
                  <input
                    v-model="credentialDrafts[providerDraft.id]"
                    :type="credentialFocused === providerDraft.id ? 'password' : 'text'"
                    class="input input-sm mono"
                    :placeholder="credentialConfigured(providerDraft.id) ? '输入新的 API Key 以替换' : '仅保存到服务端'"
                    autocomplete="new-password"
                    aria-label="上游 API Key"
                    @focus="beginCredentialEdit(providerDraft.id)"
                    @blur="endCredentialEdit(providerDraft.id)"
                  >
                  <button type="button" class="btn btn-sm"
                    :disabled="savingCredential === providerDraft.id || providerDraft.id === ''
                      || credentialDraftValue(providerDraft.id).trim() === ''
                      || credentialUnchanged(providerDraft.id)"
                    @click="saveCredential(providerDraft)">
                    {{ savingCredential === providerDraft.id ? '保存中…' : '保存' }}
                  </button>
                  <button v-if="credentialConfigured(providerDraft.id)" type="button" class="btn btn-sm btn-danger"
                    :disabled="savingCredential === providerDraft.id" @click="clearCredential(providerDraft)">
                    清除
                  </button>
                </div>
                <p class="field-hint">密钥只保存在服务端，由企业网关调用上游；不会进入策略或下发给客户端。已保存的密钥以掩码显示，聚焦输入新值后保存可替换。</p>
              </div>

              <div class="row provider-editor-actions">
                <button type="button" class="btn btn-sm btn-danger" @click="removeProvider(index)">删除</button>
                <span class="grow"></span>
                <button type="button" class="btn btn-sm" @click="cancelProviderEdit">取消</button>
                <button type="button" class="btn btn-sm btn-primary" @click="finishProviderEdit">完成</button>
              </div>
            </div>
            <footer class="card-foot">
              <span class="badge badge-outline">{{ credentialLabel(provider) }}</span>
              <button type="button" class="btn-link" @click="startProviderEdit(index)">配置</button>
            </footer>
          </article>
          <button type="button" class="card provider-add" @click="addProvider">
            <span class="provider-add-icon" aria-hidden="true">+</span>
            <span class="provider-add-title">添加供应商</span>
            <span class="provider-add-hint">接入新的模型提供方</span>
          </button>
        </div>

        <article class="card">
          <header class="card-head">
            <div>
              <div class="card-title">健康检查</div>
              <div class="card-sub">最近 24 小时</div>
            </div>
            <button type="button" class="btn btn-sm" :disabled="checkingHealth" @click="refreshHealth">
              {{ checkingHealth ? '探测中…' : '重新探测' }}
            </button>
          </header>
          <div class="table-wrap">
            <table v-table-labels>
              <thead>
                <tr>
                  <th>供应商</th>
                  <th>状态</th>
                  <th>凭据</th>
                  <th class="num">P95 延迟</th>
                  <th class="num">HTTP</th>
                  <th>最后检查</th>
                </tr>
              </thead>
              <tbody>
                <tr v-if="health.length === 0">
                  <td colspan="6">
                    <div class="empty">
                      <span class="empty-icon">
                        <svg viewBox="0 0 24 24"><use href="#i-server" /></svg>
                      </span>
                      <span class="empty-title">还没有供应商</span>
                      <span class="empty-sub">添加供应商后，这里会显示连通性与延迟探测结果。</span>
                    </div>
                  </td>
                </tr>
                <tr v-for="row in health" :key="row.providerId">
                  <td class="cell-main">
                    <div class="cell-stack">
                      <span class="cell-title">{{ row.name || row.providerId }}</span>
                      <span class="cell-sub mono break-text">{{ row.endpoint || '未配置地址' }}</span>
                    </div>
                  </td>
                  <td>
                    <div class="health-status">
                      <span class="badge" :class="row.reachable ? 'badge-ok' : 'badge-bad'">
                        <span class="dot"></span>{{ row.reachable ? '连接正常' : '不可达' }}
                      </span>
                      <span v-if="row.error" class="cell-sub break-text">{{ row.error }}</span>
                    </div>
                  </td>
                  <td>
                    <span class="badge" :class="row.credentialConfigured ? 'badge-ok' : 'badge-warn'">
                      {{ row.credentialConfigured ? '已配置' : '未配置' }}
                    </span>
                  </td>
                  <td class="num">{{ row.reachable ? `${row.latencyMs} ms` : '—' }}</td>
                  <td class="num">{{ row.statusCode ?? '—' }}</td>
                  <td class="cell-muted nowrap num">{{ new Date(row.checkedAt).toLocaleTimeString() }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </article>
      </div>

      <article v-else-if="tab === 'catalog'" class="card">
        <header class="card-head">
          <div>
            <div class="card-title">授权模型</div>
            <div class="card-sub">客户端模型选择器只展示这里启用的模型</div>
          </div>
          <button type="button" class="btn btn-sm" @click="addModel">添加模型</button>
        </header>
        <div class="table-wrap">
          <table v-table-labels>
            <thead>
              <tr>
                <th>模型别名</th>
                <th>来源</th>
                <th>能力</th>
                <th class="num">上下文</th>
                <th class="num">价格 / 1M tokens</th>
                <th>状态</th>
                <th>默认</th>
                <th class="num">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="models.length === 0">
                <td colspan="8">
                  <div class="empty">
                    <span class="empty-icon">
                      <svg viewBox="0 0 24 24"><use href="#i-sparkles" /></svg>
                    </span>
                    <span class="empty-title">还没有模型</span>
                    <span class="empty-sub">添加模型后，客户端模型选择器才会显示可选项。</span>
                  </div>
                </td>
              </tr>
              <tr v-for="(model, index) in models" :key="index">
                <template v-if="editingModel === index">
                  <td>
                    <div class="cell-fields">
                      <input v-model="model.name" class="table-input" placeholder="DeepSeek-V4.1" aria-label="模型名称">
                      <input v-model="model.id" class="table-input mono" placeholder="deepseek-flash" aria-label="模型 ID">
                    </div>
                  </td>
                  <td>
                    <select v-model="model.providerId" class="select select-sm cell-select" aria-label="模型来源">
                      <option value="">未指定</option>
                      <option v-for="provider in providers" :key="provider.id" :value="provider.id">
                        {{ provider.name || provider.id }}
                      </option>
                    </select>
                  </td>
                  <td><input v-model="model.capabilitiesText" class="table-input" placeholder="推理、工具" aria-label="模型能力"></td>
                  <td class="num">
                    <input v-model.number="model.contextWindow" type="number" min="1" class="table-input num" aria-label="上下文窗口">
                  </td>
                  <td class="num">
                    <div class="price-cell">
                      <input v-model.number="model.inputPrice" type="number" min="0" step="0.01" class="table-input num" aria-label="输入价格">
                      <input v-model.number="model.outputPrice" type="number" min="0" step="0.01" class="table-input num" aria-label="输出价格">
                    </div>
                  </td>
                  <td>
                    <label class="switch">
                      <input v-model="model.enabled" type="checkbox" aria-label="启用该模型">
                    </label>
                  </td>
                  <td>
                    <input
                      type="radio"
                      name="default-model"
                      class="default-radio"
                      :checked="defaultModel === model.id"
                      aria-label="设为默认模型"
                      @change="defaultModel = model.id"
                    >
                  </td>
                  <td>
                    <div class="table-actions">
                      <button type="button" class="btn-link" @click="finishModelEdit">完成</button>
                      <button type="button" class="btn-link danger" @click="removeModel(index)">删除</button>
                    </div>
                  </td>
                </template>
                <template v-else>
                  <td class="cell-main">
                    <div class="cell-stack">
                      <span class="cell-title">{{ model.name || model.id || '未命名模型' }}</span>
                      <span class="cell-sub mono">{{ model.id || '未设置 ID' }}</span>
                    </div>
                  </td>
                  <td>{{ providerName(model.providerId) || '未指定' }}</td>
                  <td class="cell-muted">{{ model.capabilitiesText || '—' }}</td>
                  <td class="num mono">{{ contextLabel(model.contextWindow) }}</td>
                  <td class="num">{{ priceLabel(model) }}</td>
                  <td>
                    <span class="badge" :class="model.enabled ? 'badge-ok' : 'badge-outline'">
                      <span class="dot"></span>{{ model.enabled ? '启用' : '停用' }}
                    </span>
                  </td>
                  <td>
                    <span v-if="defaultModel === model.id" class="badge badge-brand">默认</span>
                    <span v-else class="cell-muted">—</span>
                  </td>
                  <td>
                    <div class="table-actions">
                      <button type="button" class="btn-link" @click="startModelEdit(index)">编辑</button>
                    </div>
                  </td>
                </template>
              </tr>
            </tbody>
          </table>
        </div>
      </article>

      <div v-else class="stack">
        <div class="grid-2">
          <article class="card">
            <header class="card-head">
              <div>
                <div class="card-title">默认选择</div>
                <div class="card-sub">新会话与降级时使用的模型</div>
              </div>
            </header>
            <div class="card-body">
              <div class="form-row">
                <label for="policy-default-model">默认模型</label>
                <div class="form-control">
                  <select id="policy-default-model" v-model="defaultModel" class="select">
                    <option value="">未设置</option>
                    <option v-for="model in models" :key="model.id" :value="model.id">{{ model.name || model.id }}</option>
                  </select>
                </div>
              </div>
              <div class="form-row">
                <label for="policy-reasoning-effort">推理强度</label>
                <div class="form-control">
                  <select id="policy-reasoning-effort" v-model="reasoningEffort" class="select">
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>
              </div>
              <div class="form-row">
                <label for="policy-degrade-model">降级模型</label>
                <div class="form-control">
                  <select id="policy-degrade-model" v-model="degradeModel" class="select">
                    <option value="">无</option>
                    <option v-for="model in models" :key="model.id" :value="model.id">{{ model.name || model.id }}</option>
                  </select>
                </div>
              </div>
            </div>
          </article>
          <article class="card">
            <header class="card-head">
              <div>
                <div class="card-title">客户端自定义模型</div>
                <div class="card-sub">本地端点使用与上报策略</div>
              </div>
            </header>
            <div class="card-body">
              <div class="switch-row">
                <div>
                  <div class="switch-title">允许使用本地自定义模型</div>
                  <div class="switch-sub">用户可添加 OpenAI 兼容端点</div>
                </div>
                <label class="switch">
                  <input v-model="allowCustomModels" type="checkbox" aria-label="允许使用本地自定义模型">
                </label>
              </div>
              <div class="switch-row">
                <div>
                  <div class="switch-title">强制记录并上报使用量</div>
                  <div class="switch-sub">本地调用记录同步到控制台用于对账</div>
                </div>
                <label class="switch">
                  <input v-model="telemetryEnabled" type="checkbox" aria-label="强制记录并上报使用量">
                </label>
              </div>
              <div class="switch-row">
                <div>
                  <div class="switch-title">允许自定义端点访问外网</div>
                  <div class="switch-sub">默认只允许内网地址</div>
                </div>
                <label class="switch">
                  <input v-model="allowExternalEndpoints" type="checkbox" aria-label="允许自定义端点访问外网">
                </label>
              </div>
              <p class="field-hint policy-hint">保存并下发后，客户端会在下次心跳读取新策略。</p>
            </div>
          </article>
        </div>

        <article class="card">
          <header class="card-head">
            <div>
              <div class="card-title">按部门下发范围</div>
              <div class="card-sub">按部门限制可见模型；范围填 ALL 表示全部组织</div>
            </div>
            <button type="button" class="btn btn-sm" @click="addScope">新增范围</button>
          </header>
          <div class="card-body">
            <datalist id="model-scope-departments">
              <option value="ALL" />
              <option v-for="department in departments" :key="department" :value="department" />
            </datalist>
            <div v-if="scopes.length === 0" class="empty">
              <span class="empty-icon">
                <svg viewBox="0 0 24 24"><use href="#i-users" /></svg>
              </span>
              <span class="empty-title">未设置范围</span>
              <span class="empty-sub">未设置范围时，全部启用模型对所有组织可见。</span>
            </div>
            <div v-else class="scope-grid">
              <div v-for="(scope, index) in scopes" :key="index" class="surface-inset">
                <div class="form-grid">
                  <div class="field">
                    <label class="field-label" :for="`scope-name-${index}`">范围</label>
                    <input
                      :id="`scope-name-${index}`"
                      v-model="scope.scope"
                      class="input input-sm"
                      list="model-scope-departments"
                      placeholder="ALL 或部门名称"
                    >
                  </div>
                  <div class="field">
                    <label class="field-label" :for="`scope-default-${index}`">默认模型</label>
                    <select :id="`scope-default-${index}`" v-model="scope.defaultModel" class="select select-sm">
                      <option value="">全局默认</option>
                      <option v-for="model in models" :key="model.id" :value="model.id">{{ model.name || model.id }}</option>
                    </select>
                  </div>
                  <div class="field span-2">
                    <span class="field-label">可用模型</span>
                    <div v-if="models.length === 0" class="field-hint">还没有模型可选择。</div>
                    <div v-else class="scope-models">
                      <label v-for="model in models" :key="model.id" class="checkbox scope-model">
                        <input v-model="scope.modelIds" type="checkbox" :value="model.id">
                        <span>{{ model.name || model.id }}</span>
                      </label>
                    </div>
                  </div>
                </div>
                <div class="scope-item-foot">
                  <button type="button" class="btn-link danger" @click="removeScope(index)">删除</button>
                </div>
              </div>
            </div>
          </div>
        </article>
      </div>
    </template>
  </section>
</template>

<style scoped>
.provider-head-main {
  min-width: 0;
  flex: 1 1 auto;
}
.provider-metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.metric-label {
  color: var(--ink-3);
  font-size: 11.5px;
}
.metric-value {
  margin-top: 2px;
  font-size: 17px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.provider-editor {
  border-top: 1px solid var(--line);
}
.credential-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px solid var(--line);
}
.provider-editor-actions {
  margin-top: 14px;
}
.provider-add {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 150px;
  padding: 16px;
  border-style: dashed;
  background: transparent;
  color: var(--ink);
  font: inherit;
  text-align: center;
  cursor: pointer;
  transition: border-color 0.14s ease, background 0.14s ease;
}
.provider-add:hover {
  border-color: var(--brand-line);
  background: var(--brand-soft);
}
.provider-add-icon {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 1px dashed var(--line-2);
  border-radius: 50%;
  color: var(--brand);
  font-size: 18px;
  line-height: 1;
}
.provider-add-title {
  font-size: 13px;
  font-weight: 600;
}
.provider-add-hint {
  color: var(--ink-3);
  font-size: 12px;
}
.health-status {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
}
.cell-fields {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.cell-select {
  max-width: 168px;
}
.price-cell {
  display: flex;
  gap: 6px;
}
.price-cell .table-input {
  max-width: 92px;
}
.default-radio {
  width: 16px;
  height: 16px;
  margin: 0;
  accent-color: var(--brand);
  cursor: pointer;
}
.policy-hint {
  margin-top: 12px;
}
.scope-models {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
}
.scope-model {
  min-height: 26px;
  font-size: 12.5px;
}
.scope-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(380px, 1fr));
  gap: 12px;
  align-items: start;
}

.scope-item-foot {
  display: flex;
  justify-content: flex-end;
  margin-top: 10px;
}

@media (max-width: 820px) {
  .provider-editor-actions {
    flex-wrap: wrap;
  }

  .provider-editor-actions .grow {
    display: none;
  }

  .provider-editor-actions .btn {
    flex: 1 1 auto;
  }

  .price-cell {
    flex-direction: column;
  }
}

@media (pointer: coarse) {
  .table-input {
    font-size: 16px;
  }
}
</style>
