<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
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
  type ModelProviderProtocol,
  type ModelScope,
  type ProviderCredentialStatus,
  type ProviderHealth,
  type ToolScope,
} from '../api'
import { confirmAction } from '../confirm'
import { useUnsavedChanges } from '../unsaved'

interface EditableModel extends ModelEntry {
  capabilitiesText: string
}

interface EditableToolScope {
  scope: string
  allowedText: string
  deniedText: string
}

type Tab = 'providers' | 'catalog' | 'policy'

const tab = ref<Tab>('providers')
const config = ref<EnterpriseConfig | null>(null)
const providers = ref<ModelProvider[]>([])
const models = ref<EditableModel[]>([])
const scopes = ref<ModelScope[]>([])
const toolScopes = ref<EditableToolScope[]>([])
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
const savedSnapshot = ref('')
const editingProvider = ref<number | null>(null)
const providerDraft = ref<ModelProvider | null>(null)
const editingModel = ref<number | null>(null)
const modelQuery = ref('')
const modelProviderFilter = ref('')

const filteredModels = computed(() => {
  const needle = modelQuery.value.trim().toLowerCase()
  return models.value
    .map((model, index) => ({ model, index }))
    .filter(({ model }) => {
      if (modelProviderFilter.value === '__none__') return model.providerId === ''
      if (modelProviderFilter.value !== '' && model.providerId !== modelProviderFilter.value) return false
      if (needle === '') return true
      return [model.name, model.id, model.capabilitiesText]
        .some((value) => value.toLowerCase().includes(needle))
    })
})

function providerInitial(provider: ModelProvider): string {
  const source = (provider.name || provider.id || '?').trim()
  return source.slice(0, 2).toUpperCase()
}

function providerTone(index: number): string {
  return ['', 'tone-2', 'tone-3', 'tone-4'][index % 4] ?? ''
}

function providerProtocolLabel(value: ModelProviderProtocol | string): string {
  if (value === 'openai-chat') return 'OpenAI Chat Completions'
  if (value === 'openai-responses') return 'OpenAI Responses'
  return 'Anthropic Messages'
}

function editable(model: ModelEntry): EditableModel {
  return { ...model, capabilities: [...model.capabilities], capabilitiesText: model.capabilities.join('、') }
}

function splitCapabilities(value: string): string[] {
  return value.split(/[、,，]/u).map((entry) => entry.trim()).filter((entry) => entry !== '')
}

function snapshot(): string {
  return JSON.stringify({
    providers: providers.value,
    models: models.value,
    scopes: scopes.value,
    toolScopes: toolScopes.value,
    defaultModel: defaultModel.value,
    reasoningEffort: reasoningEffort.value,
    degradeModel: degradeModel.value,
    allowCustomModels: allowCustomModels.value,
    telemetryEnabled: telemetryEnabled.value,
    allowExternalEndpoints: allowExternalEndpoints.value,
  })
}

const dirty = computed(() => savedSnapshot.value !== '' && snapshot() !== savedSnapshot.value)
useUnsavedChanges(dirty)

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const policy = await fetchEnterpriseConfig()
    applyConfig(policy)
    savedSnapshot.value = snapshot()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
    loading.value = false
    return
  }
  loading.value = false
  const [orgResult, credentialResult] = await Promise.allSettled([
    fetchOrg(),
    fetchProviderCredentials(),
  ])
  if (orgResult.status === 'fulfilled') {
    departments.value = orgResult.value.units.map((unit) => unit.department)
  }
  if (credentialResult.status === 'fulfilled') {
    credentialStatuses.value = Object.fromEntries(
      credentialResult.value.map((status) => [status.providerId, status]),
    )
  }
  void refreshHealth()
}

function applyConfig(policy: EnterpriseConfig): void {
  config.value = policy
  providers.value = policy.providers.map((provider) => ({ ...provider }))
  models.value = policy.models.map(editable)
  scopes.value = policy.modelScopes.map((scope) => ({ ...scope, modelIds: [...scope.modelIds] }))
  toolScopes.value = (policy.toolScopes ?? []).map((scope) => ({
    scope: scope.scope,
    allowedText: (scope.allowed ?? []).join(', '),
    deniedText: (scope.denied ?? []).join(', '),
  }))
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

function healthStatus(row: ProviderHealth): { label: string; tone: string } {
  if (!row.reachable) return { label: '不可达', tone: 'badge-bad' }
  if (row.statusCode === null) return { label: '已响应', tone: 'badge-ok' }
  if (row.statusCode >= 500) return { label: '服务异常', tone: 'badge-bad' }
  if (row.statusCode === 401 || row.statusCode === 403) {
    return row.credentialConfigured
      ? { label: '鉴权失败', tone: 'badge-bad' }
      : { label: '需鉴权', tone: 'badge-warn' }
  }
  if (row.authenticated) return { label: '连接正常', tone: 'badge-ok' }
  if (row.statusCode >= 400) return { label: `HTTP ${row.statusCode}`, tone: 'badge-warn' }
  return { label: '连接正常', tone: 'badge-ok' }
}

function providerStatus(provider: ModelProvider): { label: string; tone: string } {
  if (!provider.enabled) return { label: '已停用', tone: '' }
  const row = providerHealth(provider.id)
  if (row === undefined) return { label: '未探测', tone: '' }
  const status = healthStatus(row)
  if (status.label === '连接正常' && row.latencyMs > 1000) {
    return { label: '响应缓慢', tone: 'badge-warn' }
  }
  return status
}

function isDefaultProvider(providerId: string): boolean {
  const model = models.value.find((entry) => entry.id !== '' && entry.id === defaultModel.value)
  return model?.providerId === providerId
}

function providerLatency(providerId: string): string {
  const row = providerHealth(providerId)
  return row !== undefined && row.reachable ? `${row.latencyMs} ms` : '—'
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
  providers.value.push({ id: '', name: '', endpoint: '', credentialRef: '', enabled: true, protocol: 'anthropic' })
  startProviderEdit(providers.value.length - 1)
}

function removeEditingProvider(): void {
  const index = editingProvider.value
  if (index === null) return
  removeProvider(index)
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
  if (
    provider.id === '' ||
    !(await confirmAction({
      title: '清除密钥',
      message: `清除 ${provider.name || provider.id} 的密钥？`,
      confirmText: '清除',
      danger: true,
    }))
  ) {
    return
  }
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

function addToolScope(): void {
  toolScopes.value.push({ scope: '', allowedText: '', deniedText: '' })
}

function removeToolScope(index: number): void {
  toolScopes.value.splice(index, 1)
}

function splitToolNames(value: string): string[] {
  return value
    .split(/[,，\n]/u)
    .map((name) => name.trim())
    .filter((name) => name !== '')
}

function toolScopePayload(): ToolScope[] {
  return toolScopes.value
    .filter((scope) => scope.scope.trim() !== '')
    .map((scope) => ({
      scope: scope.scope.trim(),
      allowed: splitToolNames(scope.allowedText),
      denied: splitToolNames(scope.deniedText),
    }))
}

function contextLabel(value: number): string {
  if (!(value > 0)) return '—'
  if (value >= 1_000_000) return `${Number((value / 1_000_000).toFixed(1))}M`
  return `${Number((value / 1000).toFixed(value % 1000 === 0 ? 0 : 1))}K`
}

function validate(): string {
  const providerIds = new Set<string>()
  for (const provider of providers.value) {
    const id = provider.id.trim()
    if (id === '') return '供应商 ID 不能为空'
    if (providerIds.has(id)) return `供应商 ID 重复：${id}`
    providerIds.add(id)
    if (provider.name.trim() === '') return `供应商 ${id} 的名称不能为空`
    const endpoint = provider.endpoint.trim()
    if (endpoint === '') return `供应商 ${id} 的接口地址不能为空`
    try {
      const url = new URL(endpoint)
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        return `供应商 ${id} 的接口地址需以 http:// 或 https:// 开头`
      }
    } catch {
      return `供应商 ${id} 的接口地址格式无效`
    }
  }
  const modelIds = new Set<string>()
  for (const model of models.value) {
    const id = model.id.trim()
    if (id === '') return '模型 ID 不能为空'
    if (modelIds.has(id)) return `模型 ID 重复：${id}`
    modelIds.add(id)
    if (model.name.trim() === '') return `模型 ${id} 的名称不能为空`
    if (!providerIds.has(model.providerId.trim())) return `模型 ${id} 未选择有效的供应商`
  }
  for (const scope of scopes.value) {
    const name = scope.scope.trim()
    if (name === '') return '模型范围的组织标识不能为空'
    if (scope.defaultModel !== '' && !modelIds.has(scope.defaultModel)) {
      return `范围 ${name} 的默认模型不存在`
    }
    for (const modelId of scope.modelIds) {
      if (!modelIds.has(modelId)) return `范围 ${name} 引用了不存在的模型 ${modelId}`
    }
  }
  if (defaultModel.value !== '' && !modelIds.has(defaultModel.value)) {
    return '默认模型不存在'
  }
  return ''
}

async function save(): Promise<void> {
  if (!config.value) return
  const invalid = validate()
  if (invalid !== '') {
    error.value = invalid
    return
  }
  saving.value = true
  error.value = ''
  notice.value = ''
  try {
    const saved = await saveEnterpriseConfig({
      ...config.value,
      providers: providers.value.map((provider) => ({
        ...provider,
        id: provider.id.trim(),
        name: provider.name.trim(),
        endpoint: provider.endpoint.trim(),
      })),
      models: models.value.map((model) => ({
        id: model.id.trim(),
        name: model.name.trim(),
        providerId: model.providerId.trim(),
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
      toolScopes: toolScopePayload(),
      system: { ...config.value.system, allowCustomModels: allowCustomModels.value },
      clientPolicy: {
        ...config.value.clientPolicy,
        telemetryEnabled: telemetryEnabled.value,
        allowExternalEndpoints: allowExternalEndpoints.value,
      },
      quotaDefaults: { ...config.value.quotaDefaults, degradeModel: degradeModel.value },
    })
    applyConfig(saved)
    savedSnapshot.value = snapshot()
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
        <p class="page-sub">维护模型供应商、授权模型目录与下发策略；模型白名单和默认选择会随配置同步到客户端。</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn" :disabled="checkingHealth || loading" @click="refreshHealth">
          <svg class="i"><use href="#i-activity" /></svg>
          {{ checkingHealth ? '探测中…' : '健康检查' }}
        </button>
        <button type="button" class="btn btn-primary" :disabled="saving || loading" @click="save">
          {{ saving ? '保存中…' : '保存策略' }}
        </button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="notice" class="alert alert-success" role="status">{{ notice }}</div>
    <div v-if="loading" class="card">
      <div class="loading-row"><span class="spinner" aria-hidden="true"></span>加载中…</div>
    </div>

    <template v-else>
      <div class="card models-tabbed">
      <div class="tabs">
        <button type="button" class="tab" :class="{ active: tab === 'providers' }" @click="tab = 'providers'">
          供应商<span class="count">{{ providers.length }}</span>
        </button>
        <button type="button" class="tab" :class="{ active: tab === 'catalog' }" @click="tab = 'catalog'">
          模型目录<span class="count">{{ models.length }}</span>
        </button>
        <button type="button" class="tab" :class="{ active: tab === 'policy' }" @click="tab = 'policy'">
          下发策略
        </button>
      </div>

      <div v-if="tab === 'providers'" class="stack">
        <div v-if="providers.length === 0" class="empty">
          <span class="empty-icon">
            <svg viewBox="0 0 24 24"><use href="#i-server" /></svg>
          </span>
          <span class="empty-title">还没有供应商</span>
          <span class="empty-sub">添加供应商并配置接口地址后，才能授权对应模型。</span>
        </div>
        <div v-else class="channel-grid">
          <article v-for="(provider, index) in providers" :key="provider.id || index" class="channel-card">
            <div class="channel-head">
              <div class="row" style="min-width: 0">
                <span class="provider-icon" :class="providerTone(index)">{{ providerInitial(provider) }}</span>
                <div class="grow" style="min-width: 0">
                  <div class="cell-title truncate" :title="provider.name">
                    {{ provider.name || '未命名供应商' }}
                  </div>
                </div>
              </div>
              <span class="badge" :class="providerStatus(provider).tone">
                <span v-if="providerStatus(provider).tone !== ''" class="dot"></span>
                {{ providerStatus(provider).label }}
              </span>
            </div>
            <div class="cell-sub mono break-text" :title="provider.endpoint">
              {{ provider.endpoint || '未配置接口地址' }}
            </div>
            <div class="cell-sub">协议：{{ providerProtocolLabel(provider.protocol) }}</div>
            <div class="policy-strip">
              <div class="policy-item">
                <span class="policy-label">模型</span>
                <span class="policy-value num">{{ modelCount(provider.id) }} 个</span>
              </div>
              <div class="policy-item">
                <span class="policy-label">延迟</span>
                <span class="policy-value num">{{ providerLatency(provider.id) }}</span>
              </div>
              <div class="policy-item">
                <span class="policy-label">默认供应商</span>
                <span class="policy-value">{{ isDefaultProvider(provider.id) ? '是' : '否' }}</span>
              </div>
            </div>
            <div class="code">
              <span class="truncate mono">
                {{ credentialStatuses[provider.id]?.maskedKey || provider.credentialRef || '未设置凭据' }}
              </span>
              <span class="badge" :class="credentialConfigured(provider.id) ? 'badge-ok' : 'badge-warn'">
                {{ credentialConfigured(provider.id) ? '已配置' : '未配置' }}
              </span>
            </div>
            <div class="channel-actions">
              <button type="button" class="btn btn-sm" @click="startProviderEdit(index)">编辑</button>
              <button
                type="button"
                class="btn btn-sm btn-ghost"
                :disabled="checkingHealth"
                @click="refreshHealth"
              >{{ checkingHealth ? '探测中…' : '测试连接' }}</button>
            </div>
          </article>
        </div>
        <button type="button" class="dropzone provider-add" @click="addProvider">
          <span class="row">
            <svg class="i"><use href="#i-plus" /></svg>
            <span class="strong">添加供应商</span>
          </span>
          <span class="tiny muted">支持 Anthropic Messages、OpenAI Chat / Responses 与内网网关</span>
        </button>

        <article class="health-block">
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
                      <span class="badge" :class="healthStatus(row).tone">
                        <span class="dot"></span>{{ healthStatus(row).label }}
                      </span>
                      <span v-if="row.error" class="cell-sub break-text">{{ row.error }}</span>
                      <span
                        v-else-if="row.statusCode === 401 || row.statusCode === 403"
                        class="cell-sub break-text"
                      >{{ row.credentialConfigured
                        ? '已携带保存的凭据探测，但被上游拒绝：请检查 Key 是否有效、过期或无权限'
                        : '未配置凭据，端点要求鉴权' }}</span>
                      <span
                        v-else-if="row.authenticated && (row.statusCode ?? 0) >= 400"
                        class="cell-sub break-text"
                      >模型列表接口不可用，已通过协议请求验证凭据有效（HTTP {{ row.statusCode }}）</span>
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
        <div class="toolbar">
          <div class="field-search">
            <svg class="i"><use href="#i-search" /></svg>
            <input v-model="modelQuery" class="input" placeholder="搜索模型名称或 ID" aria-label="搜索模型">
          </div>
          <select v-model="modelProviderFilter" class="select" aria-label="按供应商筛选">
            <option value="">全部供应商</option>
            <option v-for="provider in providers" :key="provider.id" :value="provider.id">
              {{ provider.name || provider.id }}
            </option>
            <option value="__none__">未指定供应商</option>
          </select>
          <span class="spacer"></span>
          <button type="button" class="btn btn-sm" @click="addModel">
            <svg class="i"><use href="#i-plus" /></svg>
            添加模型
          </button>
        </div>
        <div class="table-wrap">
          <table v-table-labels>
            <thead>
              <tr>
                <th>模型</th>
                <th>供应商</th>
                <th>能力</th>
                <th class="num">上下文</th>
                <th class="num">输入价格</th>
                <th class="num">输出价格</th>
                <th>默认</th>
                <th>启用</th>
                <th style="width: 48px"></th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="filteredModels.length === 0">
                <td colspan="9">
                  <div class="empty">
                    <span class="empty-icon">
                      <svg viewBox="0 0 24 24"><use href="#i-sparkles" /></svg>
                    </span>
                    <span class="empty-title">{{ models.length === 0 ? '还没有模型' : '没有匹配的模型' }}</span>
                    <span class="empty-sub">
                      {{ models.length === 0 ? '添加模型后，客户端模型选择器才会显示可选项。' : '调整搜索关键字或供应商筛选。' }}
                    </span>
                  </div>
                </td>
              </tr>
              <tr v-for="entry in filteredModels" :key="entry.index">
                <template v-if="editingModel === entry.index">
                  <td>
                    <div class="cell-fields">
                      <input v-model="entry.model.name" class="table-input" placeholder="DeepSeek-V4.1" aria-label="模型名称">
                      <input v-model="entry.model.id" class="table-input mono" placeholder="deepseek-flash" aria-label="模型 ID">
                    </div>
                  </td>
                  <td>
                    <select v-model="entry.model.providerId" class="select select-sm cell-select" aria-label="模型来源">
                      <option value="">未指定</option>
                      <option v-for="provider in providers" :key="provider.id" :value="provider.id">
                        {{ provider.name || provider.id }}
                      </option>
                    </select>
                  </td>
                  <td><input v-model="entry.model.capabilitiesText" class="table-input" placeholder="推理、工具" aria-label="模型能力"></td>
                  <td class="num">
                    <input v-model.number="entry.model.contextWindow" type="number" min="1" class="table-input num" aria-label="上下文窗口">
                  </td>
                  <td class="num">
                    <input v-model.number="entry.model.inputPrice" type="number" min="0" step="0.001" class="table-input num" aria-label="输入价格">
                  </td>
                  <td class="num">
                    <input v-model.number="entry.model.outputPrice" type="number" min="0" step="0.001" class="table-input num" aria-label="输出价格">
                  </td>
                  <td>
                    <input
                      type="radio"
                      name="default-model"
                      class="default-radio"
                      :checked="defaultModel === entry.model.id"
                      aria-label="设为默认模型"
                      @change="defaultModel = entry.model.id"
                    >
                  </td>
                  <td>
                    <label class="switch">
                      <input v-model="entry.model.enabled" type="checkbox" aria-label="启用该模型">
                    </label>
                  </td>
                  <td>
                    <div class="table-actions">
                      <button type="button" class="btn-link" @click="finishModelEdit">完成</button>
                      <button type="button" class="btn-link danger" @click="removeModel(entry.index)">删除</button>
                    </div>
                  </td>
                </template>
                <template v-else>
                  <td class="cell-main">
                    <div class="cell-stack">
                      <span class="cell-title">{{ entry.model.name || entry.model.id || '未命名模型' }}</span>
                      <span class="cell-sub mono">{{ entry.model.id || '未设置 ID' }}</span>
                    </div>
                  </td>
                  <td>{{ providerName(entry.model.providerId) || '未指定' }}</td>
                  <td>
                    <div v-if="splitCapabilities(entry.model.capabilitiesText).length > 0" class="row-wrap" style="gap: 4px">
                      <span v-for="capability in splitCapabilities(entry.model.capabilitiesText)" :key="capability" class="tag">
                        {{ capability }}
                      </span>
                    </div>
                    <span v-else class="cell-muted">—</span>
                  </td>
                  <td class="num mono">{{ contextLabel(entry.model.contextWindow) }}</td>
                  <td class="num">¥{{ entry.model.inputPrice }}</td>
                  <td class="num">¥{{ entry.model.outputPrice }}</td>
                  <td>
                    <input
                      type="radio"
                      name="default-model"
                      class="default-radio"
                      :checked="defaultModel === entry.model.id"
                      :aria-label="`设为默认模型 ${entry.model.name || entry.model.id}`"
                      @change="defaultModel = entry.model.id"
                    >
                  </td>
                  <td>
                    <label class="switch">
                      <input
                        v-model="entry.model.enabled"
                        type="checkbox"
                        :aria-label="`启用 ${entry.model.name || entry.model.id}`"
                      >
                    </label>
                  </td>
                  <td>
                    <button
                      type="button"
                      class="btn btn-ghost btn-sm btn-icon"
                      aria-label="编辑模型"
                      title="编辑"
                      @click="startModelEdit(entry.index)"
                    >
                      <svg class="i"><use href="#i-edit" /></svg>
                    </button>
                  </td>
                </template>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="card-foot">
          <span>价格单位：元 / 百万 Token</span>
          <span>停用模型后客户端不再展示</span>
        </div>
      </article>

      <div v-else class="stack">
        <div class="channel-grid">
          <article class="channel-card">
            <div class="channel-head">
              <div class="card-title">默认选择</div>
              <span class="badge badge-outline">全局</span>
            </div>
            <div class="card-sub" style="margin-top: -6px">新会话与降级时使用的模型</div>
            <div class="field">
              <label class="field-label" for="policy-default-model">默认模型</label>
              <select id="policy-default-model" v-model="defaultModel" class="select">
                <option value="">未设置</option>
                <option v-for="model in models" :key="model.id" :value="model.id">{{ model.name || model.id }}</option>
              </select>
            </div>
            <div class="field">
              <label class="field-label" for="policy-reasoning-effort">推理强度</label>
              <select id="policy-reasoning-effort" v-model="reasoningEffort" class="select">
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
            <div class="field">
              <label class="field-label" for="policy-degrade-model">降级模型</label>
              <select id="policy-degrade-model" v-model="degradeModel" class="select">
                <option value="">无</option>
                <option v-for="model in models" :key="model.id" :value="model.id">{{ model.name || model.id }}</option>
              </select>
            </div>
          </article>
          <article class="channel-card">
            <div class="channel-head">
              <div class="card-title">客户端自定义模型</div>
              <span class="badge" :class="allowCustomModels ? 'badge-ok' : ''">
                <span class="dot"></span>{{ allowCustomModels ? '允许' : '禁止' }}
              </span>
            </div>
            <div class="card-sub" style="margin-top: -6px">本地端点使用与上报策略</div>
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
          </article>
        </div>

        <div class="callout">
          <svg><use href="#i-info" /></svg>
          <span>模型与下发策略保存后，客户端下次同步配置时生效；正在进行的会话沿用当前模型。</span>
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

        <article class="card">
          <header class="card-head">
            <div>
              <div class="card-title">工具策略</div>
              <div class="card-sub">按组织范围限制客户端可用工具；留空表示不限制，ALL 表示全部组织</div>
            </div>
            <button type="button" class="btn btn-sm" @click="addToolScope">新增范围</button>
          </header>
          <div class="card-body">
            <datalist id="tool-scope-departments">
              <option value="ALL" />
              <option v-for="department in departments" :key="department" :value="department" />
            </datalist>
            <div v-if="toolScopes.length === 0" class="empty">
              <span class="empty-title">未设置工具策略</span>
              <span class="empty-sub">未设置时，全部工具对客户端可见。</span>
            </div>
            <div v-else class="scope-grid">
              <div v-for="(scope, index) in toolScopes" :key="index" class="surface-inset">
                <div class="form-grid">
                  <div class="field span-2">
                    <label class="field-label" :for="`tool-scope-name-${index}`">范围</label>
                    <input
                      :id="`tool-scope-name-${index}`"
                      v-model="scope.scope"
                      class="input input-sm"
                      list="tool-scope-departments"
                      placeholder="ALL 或部门名称"
                    >
                  </div>
                  <div class="field span-2">
                    <label class="field-label" :for="`tool-scope-allowed-${index}`">允许工具（逗号分隔，留空表示不限制）</label>
                    <input
                      :id="`tool-scope-allowed-${index}`"
                      v-model="scope.allowedText"
                      class="input input-sm mono"
                      placeholder="read_file, grep"
                    >
                  </div>
                  <div class="field span-2">
                    <label class="field-label" :for="`tool-scope-denied-${index}`">禁止工具（逗号分隔）</label>
                    <input
                      :id="`tool-scope-denied-${index}`"
                      v-model="scope.deniedText"
                      class="input input-sm mono"
                      placeholder="bash, write_file"
                    >
                  </div>
                </div>
                <div class="scope-item-foot">
                  <button type="button" class="btn-link danger" @click="removeToolScope(index)">删除</button>
                </div>
              </div>
            </div>
          </div>
        </article>
      </div>
      </div>
    </template>

    <template v-if="editingProvider !== null && providerDraft">
      <div class="drawer-backdrop" @click="cancelProviderEdit"></div>
      <aside class="drawer wide" role="dialog" aria-modal="true" aria-label="供应商配置">
        <header class="drawer-head">
          <div>
            <div class="drawer-title">
              {{ providerDraft.name || '供应商配置' }}
            </div>
            <div class="drawer-sub">接口地址、凭据引用与上游 API Key；密钥只保存在服务端</div>
          </div>
          <button type="button" class="modal-close" aria-label="关闭" @click="cancelProviderEdit">×</button>
        </header>
        <div class="drawer-body">
          <section class="drawer-section">
            <div class="sec-title">基本信息</div>
            <div class="form-grid">
              <div class="field">
                <label class="field-label" :for="`provider-id-${editingProvider}`">供应商 ID</label>
                <input
                  :id="`provider-id-${editingProvider}`"
                  v-model="providerDraft.id"
                  class="input mono"
                  placeholder="deepseek"
                >
              </div>
              <div class="field">
                <label class="field-label" :for="`provider-name-${editingProvider}`">显示名称</label>
                <input
                  :id="`provider-name-${editingProvider}`"
                  v-model="providerDraft.name"
                  class="input"
                  placeholder="DeepSeek 私有网关"
                >
              </div>
              <div class="field span-2">
                <label class="field-label" :for="`provider-endpoint-${editingProvider}`">接口地址</label>
                <input
                  :id="`provider-endpoint-${editingProvider}`"
                  v-model="providerDraft.endpoint"
                  class="input mono"
                  placeholder="https://llm.example.com/v1"
                >
              </div>
              <div class="field span-2">
                <label class="field-label" :for="`provider-protocol-${editingProvider}`">协议</label>
                <select
                  :id="`provider-protocol-${editingProvider}`"
                  v-model="providerDraft.protocol"
                  class="input"
                >
                  <option value="anthropic">Anthropic Messages</option>
                  <option value="openai-chat">OpenAI Chat Completions</option>
                  <option value="openai-responses">OpenAI Responses</option>
                </select>
                <p class="field-hint">
                  网关按协议注入 x-api-key 或 Bearer 鉴权头并解析对应用量；OpenAI Chat 流式会自动补充 stream_options.include_usage。
                </p>
              </div>
              <div class="field">
                <label class="field-label" :for="`provider-credential-ref-${editingProvider}`">凭据引用</label>
                <input
                  :id="`provider-credential-ref-${editingProvider}`"
                  v-model="providerDraft.credentialRef"
                  class="input mono"
                  placeholder="DEEPSEEK_API_KEY"
                >
              </div>
              <div class="field">
                <span class="field-label">状态</span>
                <label class="checkbox" style="height: 34px">
                  <input v-model="providerDraft.enabled" type="checkbox">
                  <span>启用该供应商</span>
                </label>
              </div>
            </div>
          </section>
          <section class="drawer-section">
            <div class="row-between" style="margin-bottom: 9px">
              <span class="sec-title" style="margin-bottom: 0">上游 API Key</span>
              <span class="badge" :class="credentialConfigured(providerDraft.id) ? 'badge-ok' : 'badge-warn'">
                {{ credentialConfigured(providerDraft.id) ? '已配置' : '未配置' }}
              </span>
            </div>
            <div class="input-group">
              <input
                v-model="credentialDrafts[providerDraft.id]"
                :type="credentialFocused === providerDraft.id ? 'password' : 'text'"
                class="input mono"
                :placeholder="credentialConfigured(providerDraft.id) ? '输入新的 API Key 以替换' : '仅保存到服务端'"
                autocomplete="new-password"
                aria-label="上游 API Key"
                @focus="beginCredentialEdit(providerDraft.id)"
                @blur="endCredentialEdit(providerDraft.id)"
              >
              <button type="button" class="btn"
                :disabled="savingCredential === providerDraft.id || providerDraft.id === ''
                  || credentialDraftValue(providerDraft.id).trim() === ''
                  || credentialUnchanged(providerDraft.id)"
                @click="saveCredential(providerDraft)">
                {{ savingCredential === providerDraft.id ? '保存中…' : '保存' }}
              </button>
              <button v-if="credentialConfigured(providerDraft.id)" type="button" class="btn btn-danger"
                :disabled="savingCredential === providerDraft.id" @click="clearCredential(providerDraft)">
                清除
              </button>
            </div>
            <p class="field-hint" style="margin-top: 8px">
              密钥只保存在服务端，由企业网关调用上游；不会进入策略或下发给客户端。已保存的密钥以掩码显示，聚焦输入新值后保存可替换。
            </p>
          </section>
        </div>
        <footer class="drawer-foot">
          <button type="button" class="btn btn-danger" @click="removeEditingProvider">删除</button>
          <span class="grow"></span>
          <button type="button" class="btn" @click="cancelProviderEdit">取消</button>
          <button type="button" class="btn btn-primary" @click="finishProviderEdit">完成</button>
        </footer>
      </aside>
    </template>
  </section>
</template>

<style scoped>
.models-tabbed {
  padding-bottom: 16px;
}

.models-tabbed > .stack,
.models-tabbed > .card {
  margin: 16px 16px 0;
}

.models-tabbed > .card {
  border-color: transparent;
  box-shadow: none;
}

.models-tabbed .tabs {
  padding: 4px 16px 0;
}

.provider-add {
  width: 100%;
}

.health-block {
  border-top: 1px solid var(--line);
}

.health-block .card-head {
  padding-top: 14px;
}

.health-block .table-wrap {
  border-top: 1px solid var(--line);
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
}

@media (pointer: coarse) {
  .table-input {
    font-size: 16px;
  }
}
</style>
