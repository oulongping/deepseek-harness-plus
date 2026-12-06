<script setup lang="ts">
import { onMounted, ref } from 'vue'
import {
  fetchEnterpriseConfig,
  fetchQuotas,
  saveEnterpriseConfig,
  updateOrgQuota,
  updateQuota,
  type EnterpriseConfig,
  type ModelEntry,
  type OrgQuotaRow,
  type QuotaRow,
} from '../api'
import { formatCurrency, formatNumber } from '../format'

const rows = ref<QuotaRow[]>([])
const organizations = ref<OrgQuotaRow[]>([])
const newDepartment = ref('')
const defaults = ref<{ monthlyTokens: number; monthlyCost: number } | null>(null)
const config = ref<EnterpriseConfig | null>(null)
const models = ref<ModelEntry[]>([])
const overLimitAction = ref('WARN')
const degradeModel = ref('')
const loading = ref(false)
const savingId = ref('')
const savingOrg = ref('')
const savingPolicy = ref(false)
const error = ref('')
const notice = ref('')

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [response, policy] = await Promise.all([
      fetchQuotas(),
      fetchEnterpriseConfig(),
    ])
    rows.value = response.rows
    organizations.value = response.organizations.map((row) => ({ ...row }))
    defaults.value = response.defaults
    config.value = policy
    models.value = policy.models
    overLimitAction.value = policy.quotaDefaults.overLimitAction
    degradeModel.value = policy.quotaDefaults.degradeModel
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    loading.value = false
  }
}

async function save(row: QuotaRow): Promise<void> {
  savingId.value = row.userId
  error.value = ''
  notice.value = ''
  try {
    const updated = await updateQuota(row.userId, {
      monthlyTokens: Number(row.monthlyTokens) || 0,
      monthlyCost: Number(row.monthlyCost) || 0,
    })
    const index = rows.value.findIndex((item) => item.userId === row.userId)
    if (index >= 0) rows.value[index] = updated
    notice.value = `已更新 ${row.displayName} 的额度`
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    savingId.value = ''
  }
}

async function saveOrg(row: OrgQuotaRow): Promise<void> {
  savingOrg.value = row.department
  error.value = ''
  notice.value = ''
  try {
    const updated = await updateOrgQuota(row.department, {
      monthlyTokens: Number(row.monthlyTokens) || 0,
      monthlyCost: Number(row.monthlyCost) || 0,
      overLimitAction: row.overLimitAction,
      degradeModel: row.degradeModel,
    })
    const index = organizations.value.findIndex((item) => item.department === row.department)
    if (index >= 0) organizations.value[index] = updated
    notice.value = `已更新 ${row.department} 的部门额度`
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    savingOrg.value = ''
  }
}

async function addDepartment(): Promise<void> {
  const department = newDepartment.value.trim()
  if (department === '') return
  savingOrg.value = department
  error.value = ''
  try {
    const created = await updateOrgQuota(department, {
      monthlyTokens: defaults.value?.monthlyTokens ?? 0,
      monthlyCost: defaults.value?.monthlyCost ?? 0,
      overLimitAction: overLimitAction.value,
      degradeModel: degradeModel.value,
    })
    organizations.value.push(created)
    newDepartment.value = ''
    notice.value = `已创建 ${department} 的部门额度`
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    savingOrg.value = ''
  }
}

async function savePolicy(): Promise<void> {
  if (!config.value) return
  savingPolicy.value = true
  error.value = ''
  notice.value = ''
  try {
    const saved = await saveEnterpriseConfig({
      ...config.value,
      quotaDefaults: {
        ...config.value.quotaDefaults,
        overLimitAction: overLimitAction.value,
        degradeModel: degradeModel.value,
      },
    })
    config.value = saved
    overLimitAction.value = saved.quotaDefaults.overLimitAction
    degradeModel.value = saved.quotaDefaults.degradeModel
    notice.value = '超额策略已保存'
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    savingPolicy.value = false
  }
}

function exceeded(row: { tokenPercent: number; costPercent: number }): boolean {
  return row.tokenPercent >= 100 || row.costPercent >= 100
}

function nearLimit(row: { tokenPercent: number; costPercent: number }): boolean {
  return row.tokenPercent >= 80 || row.costPercent >= 80
}

function percentClass(value: number): string {
  if (value >= 100) return 'progress bad'
  if (value >= 80) return 'progress warn'
  return 'progress'
}

onMounted(load)
</script>

<template>
  <section>
    <div class="page-head">
      <div>
        <h1 class="page-title">额度与计费</h1>
        <p class="page-sub">为每个成员设置月度 Token 与成本额度；服务端按模型单价计量成本，超额动作下发给客户端提示。</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn" :disabled="loading" @click="load">
          {{ loading ? '加载中…' : '刷新' }}
        </button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="notice" class="alert alert-success" role="status">{{ notice }}</div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">成员额度</div>
        <div class="kpi-value">{{ rows.length }}</div>
        <div class="kpi-foot">按成员独立配置</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">默认 Token 额度</div>
        <div class="kpi-value">{{ formatNumber(defaults?.monthlyTokens ?? 0) }}</div>
        <div class="kpi-foot">未单独配置时使用</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">默认成本额度</div>
        <div class="kpi-value">{{ formatCurrency(defaults?.monthlyCost ?? 0) }}</div>
        <div class="kpi-foot">未单独配置时使用</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">本月已用</div>
        <div class="kpi-value">{{ formatNumber(rows.reduce((sum, row) => sum + row.usedTokens, 0)) }}</div>
        <div class="kpi-foot">所有成员合计</div>
      </div>
    </div>

    <div class="panel mt-12">
      <div class="panel-head"><div class="panel-title">超额策略</div><span class="tag">下发给客户端</span></div>
      <div class="panel-body">
        <div class="form-row">
          <label>超额动作</label>
          <select v-model="overLimitAction">
            <option value="WARN">仅告警</option>
            <option value="BLOCK">阻断</option>
            <option value="DEGRADE">降级</option>
          </select>
        </div>
        <div class="form-row">
          <label>降级模型</label>
          <select v-model="degradeModel">
            <option value="">无</option>
            <option v-for="model in models" :key="model.id" :value="model.id">{{ model.name || model.id }}</option>
          </select>
        </div>
        <div class="policy-actions">
          <button type="button" class="btn btn-primary" :disabled="savingPolicy" @click="savePolicy">
            {{ savingPolicy ? '保存中…' : '保存超额策略' }}
          </button>
        </div>
      </div>
    </div>

    <div class="panel mt-12">
      <div class="panel-head">
        <div class="panel-title">部门额度</div>
        <div class="row" style="display: flex; gap: 8px; align-items: center">
          <input v-model="newDepartment" class="table-input" placeholder="部门名称" />
          <button type="button" class="btn btn-sm" :disabled="newDepartment.trim() === '' || savingOrg !== ''" @click="addDepartment">
            新增部门额度
          </button>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>部门</th>
              <th>成员</th>
              <th>已用 Token</th>
              <th>月度 Token 额度</th>
              <th>已用成本</th>
              <th>月度成本额度</th>
              <th>超额动作</th>
              <th>降级模型</th>
              <th>状态</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="organizations.length === 0"><td colspan="10" class="empty">还没有部门</td></tr>
            <tr v-for="row in organizations" :key="row.department">
              <td class="cell-strong">{{ row.department }}</td>
              <td>{{ row.members }}</td>
              <td>{{ formatNumber(row.usedTokens) }}</td>
              <td><input v-model.number="row.monthlyTokens" type="number" min="0" class="table-input" /></td>
              <td>{{ formatCurrency(row.usedCost) }}</td>
              <td><input v-model.number="row.monthlyCost" type="number" min="0" class="table-input" /></td>
              <td>
                <select v-model="row.overLimitAction" class="table-input">
                  <option value="WARN">仅告警</option>
                  <option value="BLOCK">阻断</option>
                  <option value="DEGRADE">降级</option>
                </select>
              </td>
              <td>
                <select v-model="row.degradeModel" class="table-input">
                  <option value="">无</option>
                  <option v-for="model in models" :key="model.id" :value="model.id">{{ model.name || model.id }}</option>
                </select>
              </td>
              <td>
                <span v-if="exceeded(row)" class="tag tag-bad">已超额</span>
                <span v-else-if="nearLimit(row)" class="tag tag-warn">接近上限</span>
                <span v-else class="tag tag-ok">正常</span>
              </td>
              <td>
                <button type="button" class="btn btn-sm" :disabled="savingOrg === row.department" @click="saveOrg(row)">
                  {{ savingOrg === row.department ? '保存中…' : '保存' }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="panel mt-12">
      <div class="panel-head"><div class="panel-title">成员额度</div><span class="tag">按月重置</span></div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>成员</th>
              <th>部门</th>
              <th>已用 Token</th>
              <th>月度 Token 额度</th>
              <th>已用成本</th>
              <th>月度成本额度</th>
              <th>Token 使用率</th>
              <th>状态</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="loading && rows.length === 0"><td colspan="9" class="empty">加载中…</td></tr>
            <tr v-else-if="rows.length === 0"><td colspan="9" class="empty">还没有成员</td></tr>
            <tr v-for="row in rows" :key="row.userId">
              <td>
                <div class="cell-strong">{{ row.displayName }}</div>
                <div class="cell-muted">{{ row.username }}</div>
              </td>
              <td class="cell-muted">{{ row.department ?? '未分组' }}</td>
              <td>{{ formatNumber(row.usedTokens) }}</td>
              <td><input v-model.number="row.monthlyTokens" type="number" min="0" class="table-input" /></td>
              <td>{{ formatCurrency(row.usedCost) }}</td>
              <td><input v-model.number="row.monthlyCost" type="number" min="0" class="table-input" /></td>
              <td style="min-width: 130px">
                <div :class="percentClass(row.tokenPercent)">
                  <span :style="{ width: `${Math.min(100, row.tokenPercent)}%` }" />
                </div>
                <div class="cell-muted" style="margin-top: 4px">{{ row.tokenPercent }}%</div>
              </td>
              <td>
                <span v-if="exceeded(row)" class="tag tag-bad">已超额</span>
                <span v-else-if="nearLimit(row)" class="tag tag-warn">接近上限</span>
                <span v-else class="tag tag-ok">正常</span>
              </td>
              <td>
                <button type="button" class="btn btn-sm" :disabled="savingId === row.userId" @click="save(row)">
                  {{ savingId === row.userId ? '保存中…' : '保存' }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>
</template>

<style scoped>
.policy-actions {
  display: flex;
  justify-content: flex-end;
  padding-top: 12px;
}
.table-input {
  width: 120px;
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
</style>
