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
  return row.reachable ? { label: '连接正常', tone: 'tag-ok' } : { label: '不可达', tone: 'tag-bad' }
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
  <section>
    <div class="page-head">
      <div>
        <h1 class="page-title">模型配置</h1>
        <p class="page-sub">供应商凭据、模型目录与下发策略。客户端只看到被授权的模型。</p>
      </div>
      <div class="page-actions">
        <span v-if="config" class="tag">配置版本 v{{ config.configVersion }}</span>
        <button type="button" class="btn btn-primary" :disabled="saving || loading" @click="save">
          {{ saving ? '保存中…' : '下发模型策略' }}
        </button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="notice" class="alert alert-success" role="status">{{ notice }}</div>
    <div v-if="loading" class="card empty">加载中…</div>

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

      <div v-if="tab === 'providers'">
        <div class="provider-toolbar">
          <span class="provider-hint">已配置 {{ providers.length }} 个供应商</span>
          <button type="button" class="btn btn-sm" @click="addProvider">+ 添加供应商</button>
        </div>
        <div class="grid-3">
          <div v-if="providers.length === 0" class="panel empty">还没有供应商</div>
          <div v-for="(provider, index) in providers" :key="provider.id || index" class="panel provider-card">
            <div class="provider-head">
              <div class="provider-name">{{ provider.name || '未命名供应商' }}</div>
              <span class="tag" :class="providerStatus(provider).tone">{{ providerStatus(provider).label }}</span>
            </div>
            <div class="provider-endpoint mono">{{ provider.endpoint || '未配置接口地址' }}</div>
            <div class="provider-metrics">
              <div>
                <div class="metric-label">P95 延迟</div>
                <div class="metric-value">{{ providerLatency(provider.id) }}</div>
              </div>
              <div>
                <div class="metric-label">模型数</div>
                <div class="metric-value">{{ modelCount(provider.id) }}</div>
              </div>
            </div>
            <div class="provider-foot">
              <span class="tag">{{ credentialLabel(provider) }}</span>
              <button type="button" class="link-btn" @click="startProviderEdit(index)">配置</button>
            </div>

            <div v-if="editingProvider === index && providerDraft" class="provider-editor">
              <div class="provider-field">
                <label>供应商 ID</label>
                <input v-model="providerDraft.id" class="table-input mono" placeholder="deepseek" />
              </div>
              <div class="provider-field">
                <label>显示名称</label>
                <input v-model="providerDraft.name" class="table-input" placeholder="DeepSeek 私有网关" />
              </div>
              <div class="provider-field">
                <label>接口地址</label>
                <input v-model="providerDraft.endpoint" class="table-input mono" placeholder="https://llm.example.com/v1" />
              </div>
              <div class="provider-field">
                <label>凭据引用</label>
                <input v-model="providerDraft.credentialRef" class="table-input mono" placeholder="DEEPSEEK_API_KEY" />
              </div>
              <label class="switch-line"><input v-model="providerDraft.enabled" type="checkbox" />启用该供应商</label>

              <div class="credential-head">
                <span>上游 API Key</span>
                <span class="tag" :class="credentialConfigured(providerDraft.id) ? 'tag-ok' : 'tag-warn'">
                  {{ credentialConfigured(providerDraft.id) ? '已配置' : '未配置' }}
                </span>
              </div>
              <div class="credential-row">
                <input v-model="credentialDrafts[providerDraft.id]"
                  :type="credentialFocused === providerDraft.id ? 'password' : 'text'" class="table-input mono"
                  :placeholder="credentialConfigured(providerDraft.id) ? '输入新的 API Key 以替换' : '仅保存到服务端'"
                  autocomplete="new-password"
                  @focus="beginCredentialEdit(providerDraft.id)"
                  @blur="endCredentialEdit(providerDraft.id)" />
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
              <p class="credential-note">密钥只保存在服务端，由企业网关调用上游；不会进入策略或下发给客户端。已保存的密钥以掩码显示，聚焦输入新值后保存可替换。</p>

              <div class="provider-editor-actions">
                <button type="button" class="btn btn-sm btn-danger" @click="removeProvider(index)">删除</button>
                <span class="grow"></span>
                <button type="button" class="btn btn-sm" @click="cancelProviderEdit">取消</button>
                <button type="button" class="btn btn-sm btn-primary" @click="finishProviderEdit">完成</button>
              </div>
            </div>
          </div>
          <button type="button" class="panel provider-card provider-add" @click="addProvider">
            <span class="provider-add-icon" aria-hidden="true">+</span>
            <span class="provider-add-title">添加供应商</span>
            <span class="provider-add-hint">接入新的模型提供方</span>
          </button>
        </div>

        <div class="panel mt-12">
          <div class="panel-head">
            <div>
              <div class="panel-title">健康检查</div>
              <div class="panel-sub">最近 24 小时</div>
            </div>
            <button type="button" class="btn btn-sm" :disabled="checkingHealth" @click="refreshHealth">
              {{ checkingHealth ? '探测中…' : '重新探测' }}
            </button>
          </div>
          <div class="table-wrap">
            <table v-table-labels>
              <thead>
                <tr><th>供应商</th><th>状态</th><th>凭据</th><th>P95 延迟</th><th>HTTP</th><th>最后检查</th></tr>
              </thead>
              <tbody>
                <tr v-if="health.length === 0"><td colspan="6" class="empty">还没有供应商</td></tr>
                <tr v-for="row in health" :key="row.providerId">
                  <td>
                    <div class="cell-strong">{{ row.name || row.providerId }}</div>
                    <div class="cell-muted mono">{{ row.endpoint || '未配置地址' }}</div>
                  </td>
                  <td>
                    <span class="tag" :class="row.reachable ? 'tag-ok' : 'tag-bad'">
                      {{ row.reachable ? '连接正常' : '不可达' }}
                    </span>
                    <div v-if="row.error" class="cell-muted">{{ row.error }}</div>
                  </td>
                  <td>
                    <span class="tag" :class="row.credentialConfigured ? 'tag-ok' : 'tag-warn'">
                      {{ row.credentialConfigured ? '已配置' : '未配置' }}
                    </span>
                  </td>
                  <td>{{ row.reachable ? `${row.latencyMs} ms` : '—' }}</td>
                  <td>{{ row.statusCode ?? '—' }}</td>
                  <td class="cell-muted">{{ new Date(row.checkedAt).toLocaleTimeString() }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div v-else-if="tab === 'catalog'" class="panel">
        <div class="panel-head">
          <div>
            <div class="panel-title">授权模型</div>
            <div class="panel-sub">客户端模型选择器只展示这里启用的模型</div>
          </div>
          <button type="button" class="btn btn-sm" @click="addModel">添加模型</button>
        </div>
        <div class="table-wrap">
          <table class="editor-table">
            <thead>
              <tr>
                <th>模型别名</th>
                <th>来源</th>
                <th>能力</th>
                <th>上下文</th>
                <th>价格 / 1M tokens</th>
                <th>状态</th>
                <th>默认</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="models.length === 0"><td colspan="8" class="empty">还没有模型</td></tr>
              <tr v-for="(model, index) in models" :key="index">
                <template v-if="editingModel === index">
                  <td>
                    <input v-model="model.name" class="table-input" placeholder="DeepSeek-V4.1" />
                    <input v-model="model.id" class="table-input mono mt-6" placeholder="deepseek-flash" />
                  </td>
                  <td>
                    <select v-model="model.providerId" class="table-input">
                      <option value="">未指定</option>
                      <option v-for="provider in providers" :key="provider.id" :value="provider.id">
                        {{ provider.name || provider.id }}
                      </option>
                    </select>
                  </td>
                  <td><input v-model="model.capabilitiesText" class="table-input" placeholder="推理、工具" /></td>
                  <td><input v-model.number="model.contextWindow" type="number" min="1" class="table-input" /></td>
                  <td class="price-cell">
                    <input v-model.number="model.inputPrice" type="number" min="0" step="0.01" class="table-input" />
                    <input v-model.number="model.outputPrice" type="number" min="0" step="0.01" class="table-input" />
                  </td>
                  <td><input v-model="model.enabled" type="checkbox" class="table-check" /></td>
                  <td>
                    <input type="radio" name="default-model" :checked="defaultModel === model.id"
                      @change="defaultModel = model.id" />
                  </td>
                  <td>
                    <div class="model-actions">
                      <button type="button" class="link-btn" @click="finishModelEdit">完成</button>
                      <button type="button" class="link-btn danger" @click="removeModel(index)">删除</button>
                    </div>
                  </td>
                </template>
                <template v-else>
                  <td>
                    <div class="cell-strong">{{ model.name || model.id || '未命名模型' }}</div>
                    <div class="cell-muted mono">{{ model.id || '未设置 ID' }}</div>
                  </td>
                  <td>{{ providerName(model.providerId) || '未指定' }}</td>
                  <td>{{ model.capabilitiesText || '—' }}</td>
                  <td class="mono">{{ contextLabel(model.contextWindow) }}</td>
                  <td>{{ priceLabel(model) }}</td>
                  <td>
                    <span class="tag" :class="model.enabled ? 'tag-ok' : ''">
                      {{ model.enabled ? '启用' : '停用' }}
                    </span>
                  </td>
                  <td>
                    <span v-if="defaultModel === model.id" class="tag tag-info">默认</span>
                    <span v-else class="cell-muted">—</span>
                  </td>
                  <td><button type="button" class="link-btn" @click="startModelEdit(index)">编辑</button></td>
                </template>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div v-else class="policy-pane">
        <div class="grid-2">
          <div class="panel">
            <div class="panel-head">
              <div>
                <div class="panel-title">默认选择</div>
                <div class="panel-sub">新会话与降级时使用的模型</div>
              </div>
            </div>
            <div class="panel-body">
              <div class="form-row">
                <label>默认模型</label>
                <select v-model="defaultModel">
                  <option value="">未设置</option>
                  <option v-for="model in models" :key="model.id" :value="model.id">{{ model.name || model.id }}</option>
                </select>
              </div>
              <div class="form-row">
                <label>推理强度</label>
                <select v-model="reasoningEffort">
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>
              <div class="form-row">
                <label>降级模型</label>
                <select v-model="degradeModel">
                  <option value="">无</option>
                  <option v-for="model in models" :key="model.id" :value="model.id">{{ model.name || model.id }}</option>
                </select>
              </div>
            </div>
          </div>
          <div class="panel">
            <div class="panel-head">
              <div>
                <div class="panel-title">客户端自定义模型</div>
                <div class="panel-sub">本地端点使用与上报策略</div>
              </div>
            </div>
            <div class="panel-body">
              <label class="switch-row">
                <span>
                  <span class="switch-title">允许使用本地自定义模型</span>
                  <span class="switch-sub">用户可添加 OpenAI 兼容端点</span>
                </span>
                <input v-model="allowCustomModels" type="checkbox" />
              </label>
              <label class="switch-row">
                <span>
                  <span class="switch-title">强制记录并上报使用量</span>
                  <span class="switch-sub">本地调用记录同步到控制台用于对账</span>
                </span>
                <input v-model="telemetryEnabled" type="checkbox" />
              </label>
              <label class="switch-row">
                <span>
                  <span class="switch-title">允许自定义端点访问外网</span>
                  <span class="switch-sub">默认只允许内网地址</span>
                </span>
                <input v-model="allowExternalEndpoints" type="checkbox" />
              </label>
              <p class="panel-hint">保存并下发后，客户端会在下次心跳读取新策略。</p>
            </div>
          </div>
        </div>

        <div class="panel mt-12">
          <div class="panel-head">
            <div>
              <div class="panel-title">按部门下发范围</div>
              <div class="panel-sub">按部门限制可见模型；范围填 ALL 表示全部组织</div>
            </div>
            <button type="button" class="btn btn-sm" @click="addScope">新增范围</button>
          </div>
          <div class="panel-body">
            <datalist id="model-scope-departments">
              <option value="ALL" />
              <option v-for="department in departments" :key="department" :value="department" />
            </datalist>
            <div class="table-wrap">
              <table class="editor-table">
                <thead>
                  <tr><th>范围</th><th>默认模型</th><th>可用模型</th><th></th></tr>
                </thead>
                <tbody>
                  <tr v-if="scopes.length === 0"><td colspan="4" class="empty">未设置范围，全部启用模型对所有组织可见</td></tr>
                  <tr v-for="(scope, index) in scopes" :key="index">
                    <td><input v-model="scope.scope" class="table-input" list="model-scope-departments" placeholder="ALL 或部门名称" /></td>
                    <td>
                      <select v-model="scope.defaultModel" class="table-input">
                        <option value="">全局默认</option>
                        <option v-for="model in models" :key="model.id" :value="model.id">{{ model.name || model.id }}</option>
                      </select>
                    </td>
                    <td>
                      <span class="scope-models">
                        <label v-for="model in models" :key="model.id" class="scope-model">
                          <input v-model="scope.modelIds" type="checkbox" :value="model.id" />
                          {{ model.name || model.id }}
                        </label>
                      </span>
                    </td>
                    <td><button type="button" class="link-btn danger" @click="removeScope(index)">删除</button></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.tabs {
  display: flex;
  gap: 2px;
  margin-bottom: 18px;
  border-bottom: 1px solid var(--border);
  overflow-x: auto;
}
.tab {
  height: 36px;
  margin-bottom: -1px;
  padding: 0 14px;
  border: 0;
  border-bottom: 2px solid transparent;
  border-radius: 0;
  background: transparent;
  color: var(--muted);
  font-size: 12.5px;
  font-weight: 500;
  font-family: inherit;
  cursor: pointer;
  white-space: nowrap;
}
.tab:hover {
  color: var(--text);
}
.tab.active {
  border-bottom-color: var(--primary);
  background: transparent;
  color: var(--primary);
  font-weight: 600;
}
.provider-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}
.provider-hint {
  color: var(--muted);
  font-size: 13px;
}
.provider-card {
  padding: 16px;
}
.provider-add {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 150px;
  border-style: dashed;
  background: transparent;
  text-align: center;
  cursor: pointer;
  font: inherit;
  color: var(--text);
}
.provider-add:hover {
  border-color: var(--primary);
  background: var(--primary-tint);
}
.provider-add-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: 1px dashed var(--border);
  border-radius: 50%;
  color: var(--primary);
  font-size: 20px;
  line-height: 1;
}
.provider-add-title {
  font-weight: 600;
}
.provider-add-hint {
  color: var(--muted);
  font-size: 12px;
}
.provider-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
}
.provider-name {
  font-size: 14px;
  font-weight: 600;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.provider-endpoint {
  margin-top: 6px;
  color: var(--muted);
  font-size: 11.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.provider-metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-top: 12px;
}
.metric-label {
  color: var(--muted);
  font-size: 11px;
}
.metric-value {
  margin-top: 2px;
  font-size: 17px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.provider-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
}
.provider-editor {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--border);
}
.provider-field {
  display: grid;
  grid-template-columns: 78px minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.provider-field label {
  color: var(--text-secondary);
  font-size: 12px;
}
.credential-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  margin: 10px 0 6px;
  color: var(--text-secondary);
  font-size: 12px;
}
.credential-row {
  display: flex;
  gap: 6px;
  align-items: center;
}
.credential-row .table-input {
  flex: 1;
}
.credential-note {
  margin: 6px 0 0;
  color: var(--muted);
  font-size: 11px;
  line-height: 1.5;
}
.provider-editor-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
}
.grow {
  flex: 1 1 auto;
}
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
.table-input.mt-6 {
  margin-top: 6px;
}
.table-check {
  width: 15px;
  height: 15px;
  accent-color: var(--primary);
}
.editor-table {
  min-width: 880px;
}

.price-cell {
  display: flex;
  gap: 6px;
  min-width: 170px;
}
.model-actions {
  display: flex;
  gap: 10px;
  white-space: nowrap;
}
.link-btn {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--primary);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.link-btn:hover {
  text-decoration: underline;
}
.link-btn.danger {
  color: var(--danger);
}
.panel-sub {
  margin-top: 3px;
  color: var(--muted);
  font-size: 11.5px;
}
.panel-hint {
  margin: 8px 0 0;
  color: var(--muted);
  font-size: 11.5px;
}
.switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 0;
  border-bottom: 1px solid #f0f1f3;
}
.switch-row:last-of-type {
  border-bottom: 0;
}
.switch-row input {
  position: relative;
  width: 36px;
  height: 21px;
  flex: 0 0 auto;
  margin: 0;
  border-radius: 999px;
  background: #d3dae2;
  appearance: none;
  -webkit-appearance: none;
  cursor: pointer;
  transition: background 150ms ease;
}
.switch-row input::after {
  content: "";
  position: absolute;
  top: 2px;
  left: 2px;
  width: 17px;
  height: 17px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.18);
  transition: left 150ms ease;
}
.switch-row input:checked {
  background: var(--primary);
}
.switch-row input:checked::after {
  left: 17px;
}
.switch-title {
  display: block;
  font-size: 12.5px;
  font-weight: 600;
}
.switch-sub {
  display: block;
  margin-top: 2px;
  color: var(--muted);
  font-size: 11px;
}
.scope-models {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
}
.scope-model {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--text-secondary);
}

@media (max-width: 1100px) {
  .provider-endpoint {
    white-space: normal;
    overflow-wrap: anywhere;
  }

  .provider-foot {
    align-items: flex-start;
    flex-wrap: wrap;
  }

  .credential-row {
    flex-wrap: wrap;
  }

  .credential-row .table-input {
    flex: 1 1 180px;
  }

  .credential-row .btn {
    flex: 0 0 auto;
  }

  .switch-row {
    align-items: flex-start;
  }
}

@media (max-width: 760px) {
  .page-actions .btn {
    flex: 1 1 auto;
  }

  .provider-toolbar,
  .provider-head,
  .panel-head {
    flex-wrap: wrap;
  }

  .provider-field {
    grid-template-columns: minmax(0, 1fr);
    gap: 5px;
  }

  .provider-editor-actions {
    flex-wrap: wrap;
  }

  .provider-editor-actions .grow {
    display: none;
  }

  .provider-editor-actions .btn {
    flex: 1;
  }

  .price-cell {
    min-width: 0;
    flex-direction: column;
  }

  .model-actions {
    flex-wrap: wrap;
  }

  .table-input {
    min-width: 0;
  }
}

@media (pointer: coarse) {
  .table-input {
    font-size: 16px;
  }
}
</style>
