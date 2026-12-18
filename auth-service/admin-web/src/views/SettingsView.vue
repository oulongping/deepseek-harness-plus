<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  fetchEnterpriseConfig,
  fetchIdentitySettings,
  fetchLicenseStatus,
  saveEnterpriseConfig,
  testWebhook,
  type EnterpriseConfig,
  type IdentitySettings,
  type LicenseStatus,
  type QuotaDefaults,
  type SystemSettings,
  type WebhookTestResult,
} from '../api'

const config = ref<EnterpriseConfig | null>(null)
const system = ref<SystemSettings | null>(null)
const quota = ref<QuotaDefaults | null>(null)
const license = ref<LicenseStatus | null>(null)
const identity = ref<IdentitySettings | null>(null)
const webhookResult = ref<WebhookTestResult | null>(null)
const testingWebhook = ref(false)
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const notice = ref('')
const activeSection = ref('general')
const savedSnapshot = ref('')

function snapshot(): string {
  return JSON.stringify({ system: system.value, quota: quota.value })
}

const dirty = computed(() => savedSnapshot.value !== '' && snapshot() !== savedSnapshot.value)

const sections = [
  { id: 'general', label: '组织信息', icon: 'i-building' },
  { id: 'license', label: '许可证', icon: 'i-award' },
  { id: 'session', label: '会话与审计', icon: 'i-clock' },
  { id: 'webhook', label: '通知与 Webhook', icon: 'i-bell' },
  { id: 'models', label: '模型与默认额度', icon: 'i-sparkles' },
  { id: 'identity', label: '身份服务', icon: 'i-key' },
]

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [response, licenseStatus, identitySettings] = await Promise.all([
      fetchEnterpriseConfig(),
      fetchLicenseStatus(),
      fetchIdentitySettings(),
    ])
    config.value = response
    system.value = { ...response.system }
    quota.value = { ...response.quotaDefaults }
    license.value = licenseStatus
    identity.value = identitySettings
    savedSnapshot.value = snapshot()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    loading.value = false
  }
}

async function runWebhookTest(): Promise<void> {
  testingWebhook.value = true
  error.value = ''
  notice.value = ''
  webhookResult.value = null
  try {
    webhookResult.value = await testWebhook()
    notice.value = webhookResult.value.delivered ? 'Webhook 测试发送成功' : 'Webhook 发送失败'
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    testingWebhook.value = false
  }
}

async function save(): Promise<void> {
  if (!config.value || !system.value || !quota.value) return
  saving.value = true
  error.value = ''
  notice.value = ''
  try {
    config.value = await saveEnterpriseConfig({
      ...config.value,
      system: { ...system.value },
      quotaDefaults: { ...quota.value },
    })
    system.value = { ...config.value.system }
    quota.value = { ...config.value.quotaDefaults }
    savedSnapshot.value = snapshot()
    license.value = await fetchLicenseStatus()
    notice.value = '系统设置已保存'
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    saving.value = false
  }
}

function licenseLabel(value: string): string {
  if (value === 'VALID') return '有效'
  if (value === 'WARNING') return '临近到期/席位'
  if (value === 'EXPIRED') return '已过期'
  if (value === 'OVER_SEATS') return '席位超限'
  if (value === 'INVALID') return '签名无效'
  return '未配置'
}

function licenseTone(value: string): string {
  if (value === 'VALID') return 'badge-ok'
  if (value === 'WARNING') return 'badge-warn'
  if (value === 'UNLICENSED') return 'badge-outline'
  return 'badge-bad'
}

function licensePercent(): number {
  if (!license.value || license.value.seats <= 0) return 0
  return Math.min(100, Math.round((license.value.usedSeats / license.value.seats) * 100))
}

function selectSection(id: string): void {
  activeSection.value = id
  document.getElementById(`settings-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

onMounted(load)
</script>

<template>
  <section class="page">
    <div class="page-head">
      <div>
        <h1 class="page-title">系统设置</h1>
        <p class="page-sub">组织信息、会话策略、审计保留与默认额度；保存后客户端下次同步生效。</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn btn-primary" :disabled="saving || !dirty" @click="save">
          <svg class="i"><use href="#i-check" /></svg>
          {{ saving ? '保存中…' : '保存设置' }}
        </button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="notice" class="alert alert-success" role="status">{{ notice }}</div>
    <div v-if="loading" class="card">
      <div class="loading-row"><span class="spinner" aria-hidden="true"></span>加载中…</div>
    </div>

    <template v-else-if="system && quota">
      <div class="settings-layout">
        <nav class="settings-nav" aria-label="设置分区">
          <a
            v-for="section in sections"
            :key="section.id"
            :href="`#settings-${section.id}`"
            :class="{ active: activeSection === section.id }"
            @click.prevent="selectSection(section.id)"
          >
            <svg><use :href="`#${section.icon}`" /></svg>
            {{ section.label }}
          </a>
        </nav>

        <div class="stack">
          <section id="settings-general" class="card settings-section">
            <header class="card-head">
              <div>
                <div class="card-title">组织信息</div>
                <div class="card-sub">显示在控制台与客户端中的企业名称与管理员联系方式</div>
              </div>
            </header>
            <div class="card-body">
              <div class="setting-row">
                <div>
                  <label class="setting-label" for="org-name">组织名称</label>
                  <div class="setting-desc">用于控制台标题、邮件与客户端组织展示。</div>
                </div>
                <div class="setting-control">
                  <input id="org-name" v-model="system.orgName" class="input">
                </div>
              </div>
              <div class="setting-row">
                <div>
                  <label class="setting-label" for="admin-email">管理员邮箱</label>
                  <div class="setting-desc">接收系统告警与许可证到期通知。</div>
                </div>
                <div class="setting-control">
                  <input id="admin-email" v-model="system.adminEmail" class="input" type="email">
                </div>
              </div>
              <div class="setting-row">
                <div>
                  <label class="setting-label" for="sso-issuer">SSO Issuer</label>
                  <div class="setting-desc">单点登录签发方的 issuer 标识。</div>
                </div>
                <div class="setting-control">
                  <input id="sso-issuer" v-model="system.ssoIssuer" class="input" placeholder="https://auth.example.com">
                </div>
              </div>
            </div>
          </section>

          <section id="settings-license" class="card settings-section">
            <header class="card-head">
              <div>
                <div class="card-title">许可证</div>
                <div class="card-sub">
                  授权主体、到期日期与席位上限
                  <template v-if="license">
                    · {{ license.source === 'signed-file' ? '签名许可证文件' : '控制台配置（仅展示）' }}
                    · {{ license.enforced ? '授权校验已启用' : '授权校验未启用' }}
                  </template>
                </div>
              </div>
              <span class="badge" :class="licenseTone(license?.status ?? 'UNLICENSED')">
                {{ licenseLabel(license?.status ?? 'UNLICENSED') }}
              </span>
            </header>
            <div class="card-body">
              <div class="setting-row">
                <div>
                  <label class="setting-label" for="license-subject">授权主体</label>
                  <div class="setting-desc">许可证中登记的企业主体名称。</div>
                </div>
                <div class="setting-control">
                  <input id="license-subject" v-model="system.licenseSubject" class="input" placeholder="星云科技有限公司" :disabled="license?.source === 'signed-file'">
                </div>
              </div>
              <div class="setting-row">
                <div>
                  <label class="setting-label" for="license-expires">到期日期</label>
                  <div class="setting-desc">到期后客户端在启用授权校验时会被阻断，请及时续期。</div>
                </div>
                <div class="setting-control">
                  <input id="license-expires" v-model="system.licenseExpiresAt" class="input" type="date" :disabled="license?.source === 'signed-file'">
                </div>
              </div>
              <div class="setting-row">
                <div>
                  <label class="setting-label" for="license-seats">席位数（0 为不限）</label>
                  <div class="setting-desc">按启用成员数计算已用席位。</div>
                </div>
                <div class="setting-control">
                  <input id="license-seats" v-model.number="system.licenseSeats" class="input num" type="number" min="0" :disabled="license?.source === 'signed-file'">
                </div>
              </div>
              <div v-if="license" class="license-usage">
                <div class="progress" :class="licensePercent() >= 90 ? 'warn' : 'ok'">
                  <span :style="{ width: `${licensePercent()}%` }" />
                </div>
                <div class="small muted license-foot">
                  已用 {{ license.usedSeats }} / {{ license.seats > 0 ? license.seats : '不限' }} 席位
                  <span v-if="license.expiresAt"> · {{ license.daysRemaining }} 天后到期</span>
                </div>
              </div>
            </div>
          </section>

          <section id="settings-session" class="card settings-section">
            <header class="card-head">
              <div>
                <div class="card-title">会话与审计</div>
                <div class="card-sub">令牌有效期、审计与用量明细保留周期</div>
              </div>
            </header>
            <div class="card-body">
              <div class="setting-row">
                <div>
                  <label class="setting-label" for="session-ttl">会话有效期（分钟）</label>
                  <div class="setting-desc">访问令牌签发有效期。</div>
                </div>
                <div class="setting-control">
                  <input id="session-ttl" v-model.number="system.sessionTtlMinutes" class="input num" type="number" min="1">
                </div>
              </div>
              <div class="setting-row">
                <div>
                  <label class="setting-label" for="audit-retention">审计保留（天）</label>
                  <div class="setting-desc">超过保留期的审计日志会被清理。</div>
                </div>
                <div class="setting-control">
                  <input id="audit-retention" v-model.number="system.auditRetentionDays" class="input num" type="number" min="1">
                </div>
              </div>
              <div class="setting-row">
                <div>
                  <label class="setting-label" for="usage-retention">用量明细保留（天）</label>
                  <div class="setting-desc">按日用量明细的保存时长。</div>
                </div>
                <div class="setting-control">
                  <input id="usage-retention" v-model.number="system.usageRetentionDays" class="input num" type="number" min="1">
                </div>
              </div>
              <div class="setting-row">
                <div>
                  <div class="setting-label">诊断日志上传</div>
                  <div class="setting-desc">允许客户端上传脱敏诊断日志。</div>
                </div>
                <div class="setting-control">
                  <label class="switch setting-inline">
                    <input v-model="system.diagnosticsUpload" type="checkbox" aria-label="诊断日志上传">
                  </label>
                </div>
              </div>
            </div>
          </section>

          <section id="settings-webhook" class="card settings-section">
            <header class="card-head">
              <div>
                <div class="card-title">通知与 Webhook</div>
                <div class="card-sub">更新发布、插件上架、额度超限会向该地址发送 JSON 事件</div>
              </div>
            </header>
            <div class="card-body">
              <div class="setting-row">
                <div>
                  <label class="setting-label" for="webhook-url">Webhook 地址</label>
                  <div class="setting-desc">保存后生效；可先发送测试验证连通性。</div>
                </div>
                <div class="setting-control">
                  <input
                    id="webhook-url"
                    v-model="system.webhookUrl"
                    class="input mono"
                    placeholder="https://hooks.example.com/dsh"
                  >
                </div>
              </div>
              <div class="setting-row">
                <div>
                  <div class="setting-label">告警类型</div>
                  <div class="setting-desc">选择需要推送的告警事件。</div>
                </div>
                <div class="setting-control">
                  <div class="checkbox-group">
                    <label class="checkbox">
                      <input v-model="system.webhookCrashAlerts" type="checkbox">
                      <span>客户端崩溃</span>
                    </label>
                    <label class="checkbox">
                      <input v-model="system.webhookQuotaAlerts" type="checkbox">
                      <span>额度预警</span>
                    </label>
                  </div>
                </div>
              </div>
              <div class="member-actions row-wrap webhook-test">
                <button type="button" class="btn btn-sm" :disabled="testingWebhook" @click="runWebhookTest">
                  {{ testingWebhook ? '发送中…' : '发送测试' }}
                </button>
                <span v-if="webhookResult" class="small subtle break-text webhook-result">
                  {{ webhookResult.delivered ? `成功 · HTTP ${webhookResult.statusCode} · ${webhookResult.latencyMs} ms` : webhookResult.error }}
                </span>
              </div>
            </div>
          </section>

          <section id="settings-models" class="card settings-section">
            <header class="card-head">
              <div>
                <div class="card-title">模型与默认额度</div>
                <div class="card-sub">成员单独配置的额度优先于默认值；模型白名单在“模型配置”中维护</div>
              </div>
            </header>
            <div class="card-body">
              <div class="setting-row">
                <div>
                  <div class="setting-label">允许自定义模型</div>
                  <div class="setting-desc">允许成员使用本地自定义模型。</div>
                </div>
                <div class="setting-control">
                  <label class="switch setting-inline">
                    <input v-model="system.allowCustomModels" type="checkbox" aria-label="允许自定义模型">
                  </label>
                </div>
              </div>
              <div class="setting-row">
                <div>
                  <label class="setting-label" for="monthly-tokens">月度 Token 额度</label>
                  <div class="setting-desc">每位成员每月默认可使用的 Token 上限。</div>
                </div>
                <div class="setting-control">
                  <input id="monthly-tokens" v-model.number="quota.monthlyTokens" class="input num" type="number" min="0">
                </div>
              </div>
              <div class="setting-row">
                <div>
                  <label class="setting-label" for="monthly-cost">月度成本额度</label>
                  <div class="setting-desc">每位成员每月默认可使用的成本上限。</div>
                </div>
                <div class="setting-control">
                  <input id="monthly-cost" v-model.number="quota.monthlyCost" class="input num" type="number" min="0">
                </div>
              </div>
            </div>
          </section>

          <section v-if="identity" id="settings-identity" class="card settings-section">
            <header class="card-head">
              <div>
                <div class="card-title">身份服务</div>
                <div class="card-sub">修改身份服务配置需调整部署环境变量并重启认证服务</div>
              </div>
              <span class="badge badge-outline">部署配置 · 只读</span>
            </header>
            <div class="card-body">
              <dl class="kv">
                <dt>Issuer</dt>
                <dd><div class="code-field">{{ identity.issuer }}</div></dd>
                <dt>Desktop 回调</dt>
                <dd>
                  <div class="code-field" :title="identity.dshRedirectUris.join('\n')">
                    {{ identity.dshRedirectUris.join(' · ') }}
                  </div>
                </dd>
                <dt>管理端回调</dt>
                <dd>
                  <div class="code-field" :title="identity.adminRedirectUris.join('\n')">
                    {{ identity.adminRedirectUris.join(' · ') }}
                  </div>
                </dd>
                <dt>CORS 来源</dt>
                <dd>
                  <div class="code-field" :title="identity.adminConsoleOrigins.join('\n')">
                    {{ identity.adminConsoleOrigins.join(' · ') }}
                  </div>
                </dd>
              </dl>
            </div>
          </section>
        </div>
      </div>

      <div class="settings-savebar">
        <span class="save-state" :class="{ dirty }" role="status">
          <span class="save-dot" aria-hidden="true"></span>
          {{ dirty ? '有未保存的更改' : '所有更改已保存' }}
        </span>
        <span class="tiny muted">保存后客户端下次同步生效</span>
        <span class="spacer"></span>
        <button type="button" class="btn btn-primary" :disabled="saving || !dirty" @click="save">
          <svg class="i"><use href="#i-check" /></svg>
          {{ saving ? '保存中…' : '保存设置' }}
        </button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.license-usage {
  margin-top: 14px;
  padding-top: 13px;
  border-top: 1px solid var(--line);
}

.license-foot {
  margin-top: 7px;
}

.webhook-test {
  margin-top: 12px;
}

.webhook-result {
  font-size: 12px;
}

.settings-savebar {
  position: sticky;
  bottom: 10px;
  z-index: 15;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  padding: 10px 14px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-md);
  background: rgba(255, 255, 255, 0.92);
  box-shadow: var(--shadow-md);
  backdrop-filter: blur(8px);
}

.save-state {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--ink-3);
  font-size: 12px;
  font-weight: 500;
}

.save-state.dirty {
  color: var(--warn);
}

.save-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

@media (max-width: 760px) {
  .webhook-test {
    align-items: flex-start;
  }
}
</style>
