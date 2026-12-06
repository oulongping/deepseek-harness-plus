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
}

function providerName(id: string): string {
  return providers.value.find((provider) => provider.id === id)?.name ?? ''
}

function modelCount(providerId: string): number {
  return models.value.filter((model) => model.providerId === providerId).length
}

function addProvider(): void {
  providers.value.push({ id: '', name: '', endpoint: '', credentialRef: '', enabled: true })
}

function removeProvider(index: number): void {
  const [removed] = providers.value.splice(index, 1)
  if (!removed) return
  for (const model of models.value) {
    if (model.providerId === removed.id) model.providerId = ''
  }
}

function credentialConfigured(providerId: string): boolean {
  return credentialStatuses.value[providerId]?.configured === true
}

async function saveCredential(provider: ModelProvider): Promise<void> {
  const value = (credentialDrafts.value[provider.id] ?? '').trim()
  if (provider.id === '' || value === '') return
  savingCredential.value = provider.id
  error.value = ''
  notice.value = ''
  try {
    const status = await saveProviderCredential(provider.id, value)
    credentialStatuses.value = { ...credentialStatuses.value, [provider.id]: status }
    credentialDrafts.value = { ...credentialDrafts.value, [provider.id]: '' }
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
      [provider.id]: { providerId: provider.id, configured: false, updatedAt: null },
    }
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
}

function addScope(): void {
  scopes.value.push({ scope: '', modelIds: [], defaultModel: '' })
}

function removeScope(index: number): void {
  scopes.value.splice(index, 1)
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
    notice.value = '模型配置已保存'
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
        <p class="page-sub">维护供应商、模型目录与按组织下发的可见范围；客户端只看到被授权且已启用的模型。</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn" :disabled="loading" @click="load">
          {{ loading ? '加载中…' : '重新加载' }}
        </button>
        <button type="button" class="btn btn-primary" :disabled="saving || loading" @click="save">
          {{ saving ? '保存中…' : '保存' }}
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
        <div class="page-actions page-actions-inline">
          <button type="button" class="btn" @click="addProvider">新增供应商</button>
        </div>
        <div v-if="providers.length === 0" class="card empty">还没有供应商</div>
        <div v-else class="provider-grid">
          <div v-for="(provider, index) in providers" :key="index" class="panel provider-card">
            <div class="provider-head">
              <div class="provider-name">
                <input v-model="provider.name" class="table-input" placeholder="DeepSeek 私有网关" />
                <span class="cell-muted mono">{{ provider.id || '未设置 ID' }}</span>
              </div>
              <label class="switch-line"><input v-model="provider.enabled" type="checkbox" />启用</label>
            </div>
            <div class="provider-field">
              <label>供应商 ID</label>
              <input v-model="provider.id" class="table-input mono" placeholder="deepseek" />
            </div>
            <div class="provider-field">
              <label>接口地址</label>
              <input v-model="provider.endpoint" class="table-input mono" placeholder="https://llm.example.com/v1" />
            </div>
            <div class="provider-field">
              <label>凭据引用</label>
              <input v-model="provider.credentialRef" class="table-input mono" placeholder="DEEPSEEK_API_KEY" />
            </div>
            <div class="provider-credential">
              <div class="credential-head">
                <span>上游 API Key</span>
                <span class="tag" :class="credentialConfigured(provider.id) ? 'tag-ok' : 'tag-warn'">
                  {{ credentialConfigured(provider.id) ? '已配置' : '未配置' }}
                </span>
              </div>
              <div class="credential-row">
                <input v-model="credentialDrafts[provider.id]" type="password" class="table-input"
                  placeholder="仅保存到服务端" autocomplete="new-password" />
                <button type="button" class="btn btn-sm"
                  :disabled="savingCredential === provider.id || provider.id === '' || (credentialDrafts[provider.id] ?? '').trim() === ''"
                  @click="saveCredential(provider)">
                  {{ savingCredential === provider.id ? '保存中…' : '保存' }}
                </button>
                <button v-if="credentialConfigured(provider.id)" type="button" class="btn btn-sm btn-danger"
                  :disabled="savingCredential === provider.id" @click="clearCredential(provider)">
                  清除
                </button>
              </div>
              <p class="cell-muted">密钥只保存在服务端，由企业网关调用上游；不会进入策略或下发给客户端。</p>
            </div>
            <div class="provider-foot">
              <span class="cell-muted">{{ modelCount(provider.id) }} 个模型</span>
              <button type="button" class="btn btn-sm btn-danger" @click="removeProvider(index)">删除</button>
            </div>
          </div>
        </div>

        <div class="panel mt-12">
          <div class="panel-head">
            <div class="panel-title">健康检查</div>
            <button type="button" class="btn btn-sm" :disabled="checkingHealth" @click="refreshHealth">
              {{ checkingHealth ? '探测中…' : '重新探测' }}
            </button>
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>供应商</th><th>凭据</th><th>连通性</th><th>HTTP</th><th>延迟</th><th>检查时间</th></tr></thead>
              <tbody>
                <tr v-if="health.length === 0"><td colspan="6" class="empty">还没有供应商</td></tr>
                <tr v-for="row in health" :key="row.providerId">
                  <td>
                    <div class="cell-strong">{{ row.name || row.providerId }}</div>
                    <div class="cell-muted mono">{{ row.endpoint || '未配置地址' }}</div>
                  </td>
                  <td>
                    <span class="tag" :class="row.credentialConfigured ? 'tag-ok' : 'tag-warn'">
                      {{ row.credentialConfigured ? '已配置' : '未配置' }}
                    </span>
                  </td>
                  <td>
                    <span class="tag" :class="row.reachable ? 'tag-ok' : 'tag-bad'">
                      {{ row.reachable ? '可达' : '不可达' }}
                    </span>
                    <div v-if="row.error" class="cell-muted">{{ row.error }}</div>
                  </td>
                  <td>{{ row.statusCode ?? '—' }}</td>
                  <td>{{ row.latencyMs }} ms</td>
                  <td class="cell-muted">{{ new Date(row.checkedAt).toLocaleTimeString() }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div v-else-if="tab === 'catalog'" class="panel">
        <div class="panel-head">
          <div class="panel-title">授权模型</div>
          <button type="button" class="btn btn-sm" @click="addModel">添加模型</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>模型 ID</th>
                <th>显示名称</th>
                <th>来源</th>
                <th>能力</th>
                <th>上下文</th>
                <th>输入 / 输出单价</th>
                <th>启用</th>
                <th>默认</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="models.length === 0"><td colspan="9" class="empty">还没有模型</td></tr>
              <tr v-for="(model, index) in models" :key="index">
                <td><input v-model="model.id" class="table-input" placeholder="deepseek-flash" /></td>
                <td><input v-model="model.name" class="table-input" placeholder="DeepSeek-V4.1" /></td>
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
                <td><input v-model="model.enabled" type="checkbox" /></td>
                <td>
                  <input type="radio" name="default-model" :checked="defaultModel === model.id"
                    @change="defaultModel = model.id" />
                </td>
                <td><button type="button" class="btn btn-sm btn-danger" @click="removeModel(index)">删除</button></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div v-else class="policy-pane">
        <div class="grid-2">
          <div class="panel">
            <div class="panel-head"><div class="panel-title">默认选择</div></div>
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
            <div class="panel-head"><div class="panel-title">客户端自定义模型</div></div>
            <div class="panel-body">
              <label class="switch-line locked"><input v-model="allowCustomModels" type="checkbox" />允许使用本地自定义模型</label>
              <label class="switch-line locked"><input v-model="telemetryEnabled" type="checkbox" />强制记录并上报使用量</label>
              <label class="switch-line"><input v-model="allowExternalEndpoints" type="checkbox" />允许自定义端点访问外网</label>
              <p class="page-sub">默认只允许内网端点；上报开关同时控制用量上报策略。</p>
            </div>
          </div>
        </div>

        <div class="panel mt-12">
          <div class="panel-head">
            <div class="panel-title">下发范围</div>
            <button type="button" class="btn btn-sm" @click="addScope">新增范围</button>
          </div>
          <div class="panel-body">
            <p class="page-sub">按部门限制可见模型；范围填 <span class="mono">ALL</span> 表示全部组织。没有匹配范围时下发全部启用模型。</p>
            <datalist id="model-scope-departments">
              <option value="ALL" />
              <option v-for="department in departments" :key="department" :value="department" />
            </datalist>
            <div class="table-wrap">
              <table>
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
                    <td><button type="button" class="btn btn-sm btn-danger" @click="removeScope(index)">删除</button></td>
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
  gap: 6px;
  margin-bottom: 12px;
  border-bottom: 1px solid var(--border);
  padding-bottom: 8px;
}
.tab {
  height: 30px;
  padding: 0 12px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: transparent;
  color: var(--text-secondary);
  font-size: 12.5px;
  font-family: inherit;
  cursor: pointer;
}
.tab.active {
  border-color: var(--border);
  background: var(--surface);
  color: var(--text);
  font-weight: 600;
}
.page-actions-inline {
  justify-content: flex-end;
  margin-bottom: 10px;
}
.provider-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 12px;
}
.provider-card {
  padding: 14px 16px;
}
.provider-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  margin-bottom: 10px;
}
.provider-name {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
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
.provider-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 10px;
}
.provider-credential {
  margin-top: 4px;
  padding-top: 10px;
  border-top: 1px solid #f0f1f3;
}
.credential-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
  font-size: 12px;
  color: var(--text-secondary);
}
.credential-row {
  display: flex;
  gap: 6px;
  align-items: center;
}
.credential-row .table-input {
  flex: 1;
}
.provider-credential p {
  margin: 6px 0 0;
  font-size: 11px;
  line-height: 1.5;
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
.price-cell {
  display: flex;
  gap: 6px;
  min-width: 170px;
}
.policy-pane .switch-line {
  padding: 8px 0;
  border-bottom: 1px solid #f0f1f3;
}
.policy-pane .switch-line:last-of-type {
  border-bottom: 0;
}
.policy-pane .switch-line.locked {
  font-weight: 600;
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
</style>
