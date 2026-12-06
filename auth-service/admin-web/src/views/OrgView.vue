<script setup lang="ts">
import { onMounted, ref } from 'vue'
import {
  fetchOrg,
  fetchOrgMembers,
  fetchScimStatus,
  rotateScimToken,
  updateOrg,
  type OrgMember,
  type OrgResponse,
  type ScimStatus,
} from '../api'
import { formatDate } from '../format'

const org = ref<OrgResponse | null>(null)
const members = ref<OrgMember[]>([])
const scim = ref<ScimStatus | null>(null)
const scimToken = ref('')
const scimBusy = ref(false)
const loading = ref(false)
const savingId = ref('')
const error = ref('')
const notice = ref('')

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [summary, rows, scimStatus] = await Promise.all([
      fetchOrg(),
      fetchOrgMembers(),
      fetchScimStatus(),
    ])
    org.value = summary
    members.value = rows
    scim.value = scimStatus
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    loading.value = false
  }
}

async function rotateScim(): Promise<void> {
  if (scim.value?.configured && !window.confirm('重新生成后旧 SCIM 令牌会立即失效，继续？')) return
  scimBusy.value = true
  error.value = ''
  notice.value = ''
  try {
    const rotated = await rotateScimToken()
    scim.value = rotated.status
    scimToken.value = rotated.token
    notice.value = '新的 SCIM 令牌已生成，仅显示这一次'
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    scimBusy.value = false
  }
}

async function copyScim(): Promise<void> {
  try {
    await navigator.clipboard.writeText(scimToken.value)
    notice.value = 'SCIM 令牌已复制'
  } catch {
    error.value = '复制失败，请手动选择令牌'
  }
}

async function saveMember(member: OrgMember): Promise<void> {
  savingId.value = member.userId
  error.value = ''
  notice.value = ''
  try {
    await updateOrg(member.userId, {
      department: member.department ?? '',
      team: member.team ?? '',
    })
    notice.value = `已更新 ${member.displayName} 的组织归属`
    org.value = await fetchOrg()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    savingId.value = ''
  }
}

onMounted(load)
</script>

<template>
  <section>
    <div class="page-head">
      <div>
        <h1 class="page-title">组织与成员</h1>
        <p class="page-sub">按部门和团队组织成员；这里只新增归属信息，不改变账号、角色和登录方式。</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn" :disabled="loading" @click="load">
          {{ loading ? '加载中…' : '刷新' }}
        </button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="notice" class="alert alert-success" role="status">{{ notice }}</div>

    <div v-if="org" class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">成员总数</div>
        <div class="kpi-value">{{ org.totalMembers }}</div>
        <div class="kpi-foot">含未分组账号</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">部门</div>
        <div class="kpi-value">{{ org.units.length }}</div>
        <div class="kpi-foot">按部门聚合</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">未分组</div>
        <div class="kpi-value">{{ org.unassigned }}</div>
        <div class="kpi-foot">可在下方表格中补齐</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">活跃成员</div>
        <div class="kpi-value">{{ org.units.reduce((sum, unit) => sum + unit.activeMembers, 0) }}</div>
        <div class="kpi-foot">状态为启用</div>
      </div>
    </div>

    <div v-if="org" class="grid-3 mt-12">
      <div v-for="unit in org.units" :key="unit.department" class="org-card">
        <div class="org-name">{{ unit.department }}</div>
        <div class="org-meta">{{ unit.members }} 名成员 · {{ unit.activeMembers }} 名活跃</div>
        <div style="margin-top: 10px">
          <div v-for="team in unit.teams" :key="team.team" class="team-row">
            <span>{{ team.team }}</span>
            <span class="muted">{{ team.members }} 人</span>
          </div>
        </div>
      </div>
    </div>

    <div class="panel mt-12">
      <div class="panel-head">
        <div class="panel-title">成员归属</div>
        <span class="tag">只新增归属字段</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>成员</th>
              <th>账号</th>
              <th>角色</th>
              <th>状态</th>
              <th>部门</th>
              <th>团队</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="members.length === 0"><td colspan="7" class="empty">加载中…</td></tr>
            <tr v-for="member in members" :key="member.userId">
              <td class="cell-strong">{{ member.displayName }}</td>
              <td class="cell-muted">{{ member.username }}</td>
              <td>
                <span v-for="role in member.roles" :key="role" class="tag" style="margin-right: 4px">{{ role }}</span>
              </td>
              <td>
                <span class="tag" :class="member.status === 'ACTIVE' ? 'tag-ok' : 'tag-bad'">
                  {{ member.status === 'ACTIVE' ? '启用' : '禁用' }}
                </span>
              </td>
              <td>
                <input v-model="member.department" class="inline-input" placeholder="未分组" />
              </td>
              <td>
                <input v-model="member.team" class="inline-input" placeholder="未分组" />
              </td>
              <td>
                <button
                  type="button"
                  class="btn btn-sm"
                  :disabled="savingId === member.userId"
                  @click="saveMember(member)"
                >
                  {{ savingId === member.userId ? '保存中…' : '保存' }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
    <div class="panel mt-12">
      <div class="panel-head">
        <div class="panel-title">SCIM 目录同步</div>
        <span class="tag" :class="scim?.configured ? 'tag-ok' : 'tag-warn'">
          {{ scim?.configured ? '已配置' : '未配置' }}
        </span>
      </div>
      <div class="panel-body">
        <p class="page-sub">
          企业 IdP 使用 Bearer Token 调用 SCIM 2.0 的 Users / Groups 接口；Groups 的 displayName 映射为部门。
        </p>
        <div class="form-row">
          <label>SCIM 地址</label>
          <input :value="scim?.endpoint ?? ''" readonly class="mono" />
        </div>
        <div class="form-row">
          <label>最近同步</label>
          <span class="cell-muted">{{ scim?.lastSyncAt ? formatDate(scim.lastSyncAt) : '尚未同步' }}</span>
        </div>
        <div v-if="scimToken" class="form-row">
          <label>新令牌</label>
          <div style="display: flex; gap: 8px; flex: 1">
            <input :value="scimToken" readonly class="mono" />
            <button type="button" class="btn btn-sm" @click="copyScim">复制</button>
          </div>
        </div>
        <p v-if="scimToken" class="cell-muted">令牌仅显示这一次；重新生成会使旧令牌立即失效。</p>
        <div class="page-actions" style="justify-content: flex-end">
          <button type="button" class="btn btn-primary" :disabled="scimBusy" @click="rotateScim">
            {{ scimBusy ? '生成中…' : scim?.configured ? '重新生成令牌' : '生成 SCIM 令牌' }}
          </button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.inline-input {
  width: 130px;
  height: 30px;
  padding: 0 8px;
  border: 1px solid #d0d3d9;
  border-radius: 7px;
  font-size: 12px;
  font-family: inherit;
  background: var(--surface);
  color: var(--text);
}
.inline-input:focus {
  outline: none;
  border-color: var(--primary);
  box-shadow: 0 0 0 3px rgba(31, 111, 235, 0.1);
}
</style>
