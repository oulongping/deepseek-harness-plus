<script setup lang="ts">
import { onMounted, ref } from 'vue'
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
  return '未配置'
}

function licenseTone(value: string): string {
  if (value === 'VALID') return 'tag-ok'
  if (value === 'WARNING') return 'tag-warn'
  if (value === 'UNLICENSED') return 'tag'
  return 'tag-bad'
}

function licensePercent(): number {
  if (!license.value || license.value.seats <= 0) return 0
  return Math.min(100, Math.round((license.value.usedSeats / license.value.seats) * 100))
}

onMounted(load)
</script>

<template>
  <section class="settings-page">
    <div class="page-head">
      <div>
        <h1 class="page-title">系统设置</h1>
        <p class="page-sub">组织信息、会话策略、审计保留与默认额度；保存后客户端下次同步生效。</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn btn-primary" :disabled="saving" @click="save">
          {{ saving ? '保存中…' : '保存设置' }}
        </button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="notice" class="alert alert-success" role="status">{{ notice }}</div>
    <div v-if="loading" class="card empty">加载中…</div>

    <template v-else-if="system && quota">
      <div class="grid-2">
        <div v-if="identity" class="panel">
          <div class="panel-head">
            <div class="panel-title">身份服务</div>
            <span class="tag">部署配置 · 只读</span>
          </div>
          <div class="panel-body">
            <div class="form-row">
              <label>Issuer</label>
              <input :value="identity.issuer" readonly class="mono" />
            </div>
            <div class="form-row">
              <label>Desktop 回调</label>
              <span class="cell-muted identity-value" :title="identity.dshRedirectUris.join('\n')">{{ identity.dshRedirectUris.join(' · ') }}</span>
            </div>
            <div class="form-row">
              <label>管理端回调</label>
              <span class="cell-muted identity-value" :title="identity.adminRedirectUris.join('\n')">{{ identity.adminRedirectUris.join(' · ') }}</span>
            </div>
            <div class="form-row">
              <label>CORS 来源</label>
              <span class="cell-muted identity-value" :title="identity.adminConsoleOrigins.join('\n')">{{ identity.adminConsoleOrigins.join(' · ') }}</span>
            </div>
            <p class="page-sub">修改身份服务配置需调整部署环境变量并重启认证服务。</p>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head">
            <div class="panel-title">通知与 Webhook</div>
          </div>
          <div class="panel-body">
            <div class="form-row">
              <label>Webhook 地址</label>
              <input v-model="system.webhookUrl" placeholder="https://hooks.example.com/dsh" class="mono" />
            </div>
            <div class="form-row">
              <label>告警类型</label>
              <div class="checkbox-group webhook-alerts">
                <label class="switch-line"><input v-model="system.webhookCrashAlerts" type="checkbox" />客户端崩溃</label>
                <label class="switch-line"><input v-model="system.webhookQuotaAlerts" type="checkbox" />额度预警</label>
              </div>
            </div>
            <p class="page-sub">更新发布、插件上架、额度超限会向该地址发送 JSON 事件；保存后生效。</p>
            <div class="row webhook-test-row">
              <button type="button" class="btn btn-sm" :disabled="testingWebhook" @click="runWebhookTest">
                {{ testingWebhook ? '发送中…' : '发送测试' }}
              </button>
              <span v-if="webhookResult" class="cell-muted webhook-result">
                {{ webhookResult.delivered ? `成功 · HTTP ${webhookResult.statusCode} · ${webhookResult.latencyMs} ms` : webhookResult.error }}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div class="grid-2 mt-12">
        <div class="panel">
          <div class="panel-head">
            <div class="panel-title">许可证</div>
            <span class="tag" :class="licenseTone(license?.status ?? 'UNLICENSED')">
              {{ licenseLabel(license?.status ?? 'UNLICENSED') }}
            </span>
          </div>
          <div class="panel-body">
            <div class="form-row">
              <label>授权主体</label>
              <input v-model="system.licenseSubject" placeholder="星云科技有限公司" />
            </div>
            <div class="form-row">
              <label>到期日期</label>
              <input v-model="system.licenseExpiresAt" type="date" />
            </div>
            <div class="form-row">
              <label>席位数（0 为不限）</label>
              <input v-model.number="system.licenseSeats" type="number" min="0" />
            </div>
            <div v-if="license" class="mt-12">
              <div class="progress">
                <span :style="{ width: `${licensePercent()}%` }" />
              </div>
              <div class="cell-muted" style="margin-top: 6px">
                已用 {{ license.usedSeats }} / {{ license.seats > 0 ? license.seats : '不限' }} 席位
                <span v-if="license.expiresAt"> · {{ license.daysRemaining }} 天后到期</span>
              </div>
            </div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head"><div class="panel-title">会话与审计</div></div>
          <div class="panel-body">
            <div class="form-row">
              <label>会话有效期（分钟）</label>
              <input v-model.number="system.sessionTtlMinutes" type="number" min="1" />
            </div>
            <div class="form-row">
              <label>审计保留（天）</label>
              <input v-model.number="system.auditRetentionDays" type="number" min="1" />
            </div>
            <div class="form-row">
              <label>用量明细保留（天）</label>
              <input v-model.number="system.usageRetentionDays" type="number" min="1" />
            </div>
            <div class="form-row">
              <label>诊断日志上传</label>
              <label class="switch-line">
                <input v-model="system.diagnosticsUpload" type="checkbox" />
                允许客户端上传脱敏诊断日志
              </label>
            </div>
          </div>
        </div>
      </div>

      <div class="grid-2 mt-12">
        <div class="panel">
          <div class="panel-head"><div class="panel-title">组织信息</div></div>
          <div class="panel-body">
            <div class="form-row">
              <label>组织名称</label>
              <input v-model="system.orgName" />
            </div>
            <div class="form-row">
              <label>管理员邮箱</label>
              <input v-model="system.adminEmail" type="email" />
            </div>
            <div class="form-row">
              <label>SSO Issuer</label>
              <input v-model="system.ssoIssuer" placeholder="https://auth.example.com" />
            </div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head"><div class="panel-title">模型与默认额度</div></div>
          <div class="panel-body">
            <div class="form-row">
              <label>允许自定义模型</label>
              <label class="switch-line">
                <input v-model="system.allowCustomModels" type="checkbox" />
                允许成员使用本地自定义模型
              </label>
            </div>
            <div class="form-row">
              <label>月度 Token 额度</label>
              <input v-model.number="quota.monthlyTokens" type="number" min="0" />
            </div>
            <div class="form-row">
              <label>月度成本额度</label>
              <input v-model.number="quota.monthlyCost" type="number" min="0" />
            </div>
            <p class="page-sub">成员单独配置的额度优先于默认值；模型白名单在“模型配置”中维护。</p>
          </div>
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.settings-page .panel-head {
  flex-wrap: wrap;
}

.settings-page .form-row > * {
  min-width: 0;
}

.settings-page .form-row > input,
.settings-page .form-row > select {
  width: 100%;
  min-width: 0;
  max-width: 100%;
}

.identity-value {
  display: block;
  min-width: 0;
  font-family: var(--mono);
  font-size: 11px;
  line-height: 1.55;
  overflow-wrap: anywhere;
  white-space: normal;
}

.checkbox-group {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 18px;
  min-width: 0;
}

.webhook-alerts .switch-line {
  min-height: 32px;
}

.webhook-test-row {
  flex-wrap: wrap;
  margin-top: 10px;
}

.webhook-test-row .btn {
  min-height: 33px;
}

.webhook-result {
  flex: 1 1 200px;
  min-width: 0;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

@media (max-width: 1100px) {
  .settings-page .grid-2 {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (pointer: coarse) {
  .settings-page .form-row > input,
  .settings-page .form-row > select {
    font-size: 16px;
  }
}

@media (max-width: 760px) {
  .settings-page .page-actions {
    width: 100%;
  }

  .settings-page .page-actions .btn {
    flex: 1 1 160px;
    min-height: 40px;
  }

  .settings-page .form-row > input,
  .settings-page .form-row > select,
  .webhook-test-row .btn {
    min-height: 38px;
  }

  .webhook-alerts {
    flex-direction: column;
    gap: 2px;
  }

  .webhook-alerts .switch-line {
    min-height: 38px;
  }

  .webhook-test-row .btn {
    flex: 0 0 auto;
  }

  .webhook-result {
    flex-basis: 100%;
  }
}
</style>
