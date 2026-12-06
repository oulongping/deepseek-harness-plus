<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  fetchEnterpriseConfig,
  fetchQuotaLedger,
  fetchQuotas,
  saveEnterpriseConfig,
  updateOrgQuota,
  updateQuota,
  type EnterpriseConfig,
  type ModelEntry,
  type OrgQuotaRow,
  type QuotaLedgerResponse,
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
const showLedger = ref(false)
const ledgerLoading = ref(false)
const ledgerMonth = ref(new Date().toISOString().slice(0, 7))
const ledger = ref<QuotaLedgerResponse | null>(null)
const editingMember = ref<QuotaRow | null>(null)
const showCreateQuota = ref(false)
const newDeptTokens = ref(0)
const newDeptCost = ref(0)
const newDeptAction = ref('WARN')
const newDeptDegrade = ref('')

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

function openCreateQuota(): void {
  newDepartment.value = ''
  newDeptTokens.value = defaults.value?.monthlyTokens ?? 0
  newDeptCost.value = defaults.value?.monthlyCost ?? 0
  newDeptAction.value = overLimitAction.value
  newDeptDegrade.value = degradeModel.value
  showCreateQuota.value = true
}

async function addDepartment(): Promise<void> {
  const department = newDepartment.value.trim()
  if (department === '') return
  savingOrg.value = department
  error.value = ''
  try {
    const created = await updateOrgQuota(department, {
      monthlyTokens: Number(newDeptTokens.value) || 0,
      monthlyCost: Number(newDeptCost.value) || 0,
      overLimitAction: newDeptAction.value,
      degradeModel: newDeptDegrade.value,
    })
    organizations.value.push(created)
    newDepartment.value = ''
    showCreateQuota.value = false
    notice.value = `已创建 ${department} 的部门额度`
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    savingOrg.value = ''
  }
}

function startMemberEdit(row: QuotaRow): void {
  editingMember.value = { ...row }
}

async function saveMemberEdit(): Promise<void> {
  if (!editingMember.value) return
  const target = editingMember.value
  savingId.value = target.userId
  error.value = ''
  notice.value = ''
  try {
    const updated = await updateQuota(target.userId, {
      monthlyTokens: Number(target.monthlyTokens) || 0,
      monthlyCost: Number(target.monthlyCost) || 0,
    })
    const index = rows.value.findIndex((item) => item.userId === target.userId)
    if (index >= 0) rows.value[index] = updated
    editingMember.value = null
    notice.value = `已更新 ${target.displayName} 的额度`
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    savingId.value = ''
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

function costPrecision(value: number): string {
  return new Intl.NumberFormat('zh-CN', {
    style: 'currency',
    currency: 'CNY',
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(Number.isFinite(value) ? value : 0)
}

function actionLabel(value: string): string {
  if (value === 'BLOCK') return '超额阻断'
  if (value === 'DEGRADE') return '超额降级'
  return '超额告警'
}

function remainingTokens(row: OrgQuotaRow): number {
  return Math.max(0, row.monthlyTokens - row.usedTokens)
}

const rankedRows = computed(() =>
  [...rows.value].sort((left, right) => right.usedTokens - left.usedTokens),
)

async function toggleLedger(): Promise<void> {
  if (showLedger.value) {
    showLedger.value = false
    return
  }
  showLedger.value = true
  await loadLedger()
}

async function loadLedger(): Promise<void> {
  ledgerLoading.value = true
  error.value = ''
  try {
    ledger.value = await fetchQuotaLedger(ledgerMonth.value)
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    ledgerLoading.value = false
  }
}

onMounted(load)
</script>

<template>
  <section>
    <div class="page-head">
      <div>
        <h1 class="page-title">额度与计费</h1>
        <p class="page-sub">按组织 / 用户设置 Token 与金额额度；超额可阻断、降级或仅告警。</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn" @click="toggleLedger">额度流水</button>
        <button type="button" class="btn btn-primary" @click="openCreateQuota">新建额度策略</button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="notice" class="alert alert-success" role="status">{{ notice }}</div>

    <div v-if="showLedger" class="panel">
      <div class="panel-head">
        <div class="panel-title">额度流水</div>
        <div class="row" style="display: flex; gap: 8px; align-items: center">
          <input v-model="ledgerMonth" type="month" class="table-input" @change="loadLedger" />
          <button type="button" class="btn btn-sm" :disabled="ledgerLoading" @click="loadLedger">
            {{ ledgerLoading ? '加载中…' : '查询' }}
          </button>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>日期</th><th>成员</th><th>模型</th><th>输入</th><th>输出</th><th>Token</th><th>请求</th><th>成本</th></tr>
          </thead>
          <tbody>
            <tr v-if="ledgerLoading"><td colspan="8" class="empty">加载中…</td></tr>
            <tr v-else-if="!ledger || ledger.rows.length === 0"><td colspan="8" class="empty">该月没有用量记录</td></tr>
            <tr v-for="row in ledger?.rows ?? []" :key="`${row.date}:${row.userId}:${row.model}`">
              <td class="mono">{{ row.date }}</td>
              <td>
                <div class="cell-strong">{{ row.displayName }}</div>
                <div class="cell-muted">{{ row.username }}</div>
              </td>
              <td class="mono">{{ row.model }}</td>
              <td>{{ formatNumber(row.inputTokens) }}</td>
              <td>{{ formatNumber(row.outputTokens) }}</td>
              <td>{{ formatNumber(row.tokens) }}</td>
              <td>{{ row.requests }}</td>
              <td>{{ costPrecision(row.cost) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-if="ledger" class="panel-body cell-muted">
        {{ ledger.month }} · 合计 {{ formatNumber(ledger.totalTokens) }} tokens ·
        {{ costPrecision(ledger.totalCost) }}
      </div>
    </div>

    <div class="org-quota-grid mt-12">
      <div class="panel org-quota-card">
        <div class="row-between">
          <div class="cell-strong">默认额度</div>
          <span class="tag">全局</span>
        </div>
        <div class="cell-muted" style="margin-top: 4px">
          {{ formatNumber(defaults?.monthlyTokens ?? 0) }} tokens / 月 · {{ actionLabel(overLimitAction) }}
        </div>
        <div class="cell-muted" style="margin-top: 12px">未单独配置的成员继承默认额度</div>
        <div class="cell-muted" style="margin-top: 4px">{{ rows.length }} 名成员 · {{ formatCurrency(defaults?.monthlyCost ?? 0) }}</div>
      </div>
      <div v-for="row in organizations" :key="row.department" class="panel org-quota-card">
        <div class="row-between">
          <div class="cell-strong">{{ row.department }}</div>
          <span class="tag" :class="exceeded(row) ? 'tag-bad' : nearLimit(row) ? 'tag-warn' : 'tag-ok'">
            {{ row.tokenPercent }}%
          </span>
        </div>
        <div class="cell-muted" style="margin-top: 4px">
          {{ formatNumber(row.monthlyTokens) }} tokens / 月 · {{ actionLabel(row.overLimitAction) }}
        </div>
        <div :class="percentClass(row.tokenPercent)" style="margin-top: 10px">
          <span :style="{ width: `${Math.min(100, row.tokenPercent)}%` }" />
        </div>
        <div class="row-between cell-muted" style="margin-top: 6px">
          <span>已用 {{ formatNumber(row.usedTokens) }}</span>
          <span>剩余 {{ formatNumber(remainingTokens(row)) }}</span>
        </div>
        <div class="cell-muted" style="margin-top: 4px">{{ row.members }} 名成员</div>
      </div>
      <button type="button" class="panel org-quota-card org-add-card" @click="openCreateQuota">
        <div class="org-add-mark">+</div>
        <div class="cell-strong">新建额度策略</div>
        <div class="cell-muted">按部门设置 Token 与成本额度</div>
      </button>
    </div>

    <div class="panel mt-12">
      <div class="panel-head"><div class="panel-title">用量最高的成员</div><span class="tag">本月 · 按 Token 排序</span></div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>成员</th>
              <th>组织</th>
              <th>Token</th>
              <th>额度使用</th>
              <th>主要模型</th>
              <th>状态</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="loading && rows.length === 0"><td colspan="7" class="empty">加载中…</td></tr>
            <tr v-else-if="rows.length === 0"><td colspan="7" class="empty">还没有成员</td></tr>
            <tr v-for="row in rankedRows" :key="row.userId">
              <td>
                <div class="cell-strong">{{ row.displayName }}</div>
                <div class="cell-muted">{{ row.username }}</div>
              </td>
              <td class="cell-muted">{{ row.department ?? '未分组' }}</td>
              <td class="mono num">{{ formatNumber(row.usedTokens) }}</td>
              <td class="usage-cell">
                <div :class="percentClass(row.tokenPercent)">
                  <span :style="{ width: `${Math.min(100, row.tokenPercent)}%` }" />
                </div>
                <div class="cell-muted" style="margin-top: 4px">{{ row.tokenPercent }}%</div>
              </td>
              <td class="mono">{{ row.mainModel || '—' }}</td>
              <td>
                <span v-if="exceeded(row)" class="tag tag-bad">已超额</span>
                <span v-else-if="nearLimit(row)" class="tag tag-warn">接近上限</span>
                <span v-else class="tag tag-ok">正常</span>
              </td>
              <td><button type="button" class="link-btn" @click="startMemberEdit(row)">调整</button></td>
            </tr>
          </tbody>
        </table>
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
        <button type="button" class="btn btn-sm" @click="openCreateQuota">新建部门额度</button>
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

    <div v-if="editingMember" class="modal-backdrop" @click.self="editingMember = null">
      <div class="modal" role="dialog" aria-modal="true" aria-label="调整成员额度">
        <header class="modal-header">
          <h2>调整 {{ editingMember.displayName }} 的额度</h2>
          <button type="button" class="modal-close" aria-label="关闭" @click="editingMember = null">×</button>
        </header>
        <div class="modal-body">
          <div class="form-row">
            <label>月度 Token 额度</label>
            <input v-model.number="editingMember.monthlyTokens" type="number" min="0" />
          </div>
          <div class="form-row">
            <label>月度成本额度</label>
            <input v-model.number="editingMember.monthlyCost" type="number" min="0" />
          </div>
          <p class="page-sub">本月已用 {{ formatNumber(editingMember.usedTokens) }} tokens · {{ costPrecision(editingMember.usedCost) }}</p>
        </div>
        <footer class="modal-footer">
          <button type="button" class="btn" @click="editingMember = null">取消</button>
          <button type="button" class="btn btn-primary" :disabled="savingId === editingMember.userId" @click="saveMemberEdit">
            {{ savingId === editingMember.userId ? '保存中…' : '保存额度' }}
          </button>
        </footer>
      </div>
    </div>

    <div v-if="showCreateQuota" class="modal-backdrop" @click.self="showCreateQuota = false">
      <div class="modal" role="dialog" aria-modal="true" aria-label="新建额度策略">
        <header class="modal-header">
          <h2>新建额度策略</h2>
          <button type="button" class="modal-close" aria-label="关闭" @click="showCreateQuota = false">×</button>
        </header>
        <div class="modal-body">
          <div class="form-row">
            <label>部门</label>
            <input v-model="newDepartment" placeholder="例如 研发中心" />
          </div>
          <div class="form-row">
            <label>月度 Token 额度</label>
            <input v-model.number="newDeptTokens" type="number" min="0" />
          </div>
          <div class="form-row">
            <label>月度成本额度</label>
            <input v-model.number="newDeptCost" type="number" min="0" />
          </div>
          <div class="form-row">
            <label>超额动作</label>
            <select v-model="newDeptAction">
              <option value="WARN">仅告警</option>
              <option value="BLOCK">阻断</option>
              <option value="DEGRADE">降级</option>
            </select>
          </div>
          <div class="form-row">
            <label>降级模型</label>
            <select v-model="newDeptDegrade">
              <option value="">无</option>
              <option v-for="model in models" :key="model.id" :value="model.id">{{ model.name || model.id }}</option>
            </select>
          </div>
        </div>
        <footer class="modal-footer">
          <button type="button" class="btn" @click="showCreateQuota = false">取消</button>
          <button type="button" class="btn btn-primary" :disabled="newDepartment.trim() === '' || savingOrg !== ''" @click="addDepartment">
            {{ savingOrg === newDepartment.trim() ? '创建中…' : '创建额度' }}
          </button>
        </footer>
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
  width: 108px;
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
.cell-strong {
  white-space: nowrap;
}
.table-wrap td {
  white-space: nowrap;
}
.org-quota-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}
.org-quota-card {
  padding: 16px;
}
.org-add-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  border-style: dashed;
  color: var(--text);
  text-align: left;
  cursor: pointer;
  background: transparent;
}
.org-add-card:hover {
  border-color: var(--primary);
  background: var(--primary-tint);
}
.org-add-mark {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  margin-bottom: 4px;
  border-radius: 8px;
  background: var(--primary-soft);
  color: var(--primary);
  font-size: 18px;
  line-height: 1;
}
.usage-cell {
  min-width: 150px;
}
.num {
  font-variant-numeric: tabular-nums;
}
.mono {
  font-family: var(--mono);
  font-size: 11.5px;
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
@media (max-width: 900px) {
  .org-quota-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
.table-wrap th:last-child,
.table-wrap td:last-child {
  position: sticky;
  right: 0;
  background: var(--surface);
  box-shadow: -6px 0 8px -8px rgba(16, 28, 36, 0.25);
}
.table-wrap th:last-child {
  background: var(--surface-muted);
}
</style>
