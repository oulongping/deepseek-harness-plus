<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { fetchFederation, samlMetadataUrl, saveFederation, testFederation, type FederationTestResult, type FederationView } from '../api'
import { t } from '../i18n'
import { useUnsavedChanges } from '../unsaved'

const view = ref<FederationView | null>(null)
const oidcSecret = ref('')
const ldapPassword = ref('')
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const notice = ref('')
const savedSnapshot = ref('')
const testing = ref('')
const testResults = ref<Record<'oidc' | 'ldap' | 'saml', FederationTestResult | null>>({
  oidc: null,
  ldap: null,
  saml: null,
})

function snapshot(): string {
  if (!view.value) return ''
  return JSON.stringify({
    oidc: view.value.oidc,
    ldap: view.value.ldap,
    saml: view.value.saml,
    oidcSecret: oidcSecret.value,
    ldapPassword: ldapPassword.value,
  })
}

const dirty = computed(() => savedSnapshot.value !== '' && snapshot() !== savedSnapshot.value)
useUnsavedChanges(dirty)

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    view.value = await fetchFederation()
    savedSnapshot.value = snapshot()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    loading.value = false
  }
}

async function runTest(provider: 'oidc' | 'ldap' | 'saml'): Promise<void> {
  testing.value = provider
  testResults.value[provider] = null
  try {
    testResults.value[provider] = await testFederation(provider)
  } catch (failure) {
    testResults.value[provider] = {
      ok: false,
      message: failure instanceof Error ? failure.message : String(failure),
    }
  } finally {
    testing.value = ''
  }
}

async function save(): Promise<void> {
  if (!view.value) return
  saving.value = true
  error.value = ''
  notice.value = ''
  try {
    view.value = await saveFederation({
      oidc: { ...view.value.oidc, clientSecret: oidcSecret.value },
      ldap: { ...view.value.ldap, bindPassword: ldapPassword.value },
      saml: { ...view.value.saml },
    })
    oidcSecret.value = ''
    ldapPassword.value = ''
    savedSnapshot.value = snapshot()
    notice.value = t('联邦登录配置已保存，新登录立即生效')
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>

<template>
  <section class="page">
    <div class="page-head">
      <div>
        <h1 class="page-title">{{ t('联邦登录') }}</h1>
        <p class="page-sub">{{ t('配置 OIDC、LDAP/AD 与 SAML 2.0 企业身份源；保存后无需重启即可生效，留空的密钥会保留原值。') }}</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn btn-primary" :disabled="saving || !dirty" @click="save">
          <svg class="i"><use href="#i-check" /></svg>
          {{ saving ? t('保存中…') : t('保存配置') }}
        </button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="notice" class="alert alert-success" role="status">{{ notice }}</div>
    <div v-if="loading" class="card">
      <div class="loading-row"><span class="spinner" aria-hidden="true"></span>{{ t('加载中…') }}</div>
    </div>

    <div v-else-if="view" class="stack">
      <section class="card settings-section">
        <header class="card-head">
          <div>
            <div class="card-title">{{ t('OIDC / OAuth 2.0') }}</div>
            <div class="card-sub">{{ t('授权码 + PKCE 登录；回调地址为 {issuer}/login/oidc/callback') }}</div>
          </div>
          <label class="switch">
            <input v-model="view.oidc.enabled" type="checkbox">
            <span>{{ t('启用') }}</span>
          </label>
        </header>
        <div class="card-body">
          <div class="setting-row">
            <div><label class="setting-label" for="oidc-issuer">{{ t('Issuer') }}</label></div>
            <div class="setting-control"><input id="oidc-issuer" v-model="view.oidc.issuer" class="input" placeholder="https://idp.example.com"></div>
          </div>
          <div class="setting-row">
            <div><label class="setting-label" for="oidc-client">{{ t('Client ID') }}</label></div>
            <div class="setting-control"><input id="oidc-client" v-model="view.oidc.clientId" class="input"></div>
          </div>
          <div class="setting-row">
            <div>
              <label class="setting-label" for="oidc-secret">{{ t('Client Secret') }}</label>
              <div class="setting-desc">{{ view.oidc.clientSecretConfigured ? t('已配置，留空保持不变') : t('尚未配置') }}</div>
            </div>
            <div class="setting-control"><input id="oidc-secret" v-model="oidcSecret" class="input" type="password" autocomplete="new-password"></div>
          </div>
          <div class="setting-row">
            <div><label class="setting-label" for="oidc-scopes">{{ t('Scopes') }}</label></div>
            <div class="setting-control"><input id="oidc-scopes" :value="view.oidc.scopes.join(' ')" class="input" @input="view.oidc.scopes = ($event.target as HTMLInputElement).value.split(/\s+/).filter(Boolean)"></div>
          </div>
          <div class="setting-row">
            <div><label class="setting-label" for="oidc-name">{{ t('登录按钮文案') }}</label></div>
            <div class="setting-control"><input id="oidc-name" v-model="view.oidc.displayName" class="input"></div>
          </div>
          <div class="setting-row">
            <div><div class="setting-label">{{ t('自动开通账号') }}</div><div class="setting-desc">{{ t('首次登录时自动创建本地成员账号并占用席位。') }}</div></div>
            <div class="setting-control"><input v-model="view.oidc.provisionUsers" type="checkbox"></div>
          </div>
          <div class="member-actions row-wrap webhook-test">
            <button type="button" class="btn btn-sm" :disabled="testing === 'oidc'" @click="runTest('oidc')">
              {{ testing === 'oidc' ? t('测试中…') : t('测试连接') }}
            </button>
            <span v-if="testResults.oidc" class="small subtle break-text">{{ testResults.oidc.message }}</span>
          </div>
        </div>
      </section>

      <section class="card settings-section">
        <header class="card-head">
          <div>
            <div class="card-title">{{ t('LDAP / Active Directory') }}</div>
            <div class="card-sub">{{ t('使用目录服务校验账号密码，支持用户 DN 模板或绑定账号搜索。') }}</div>
          </div>
          <label class="switch">
            <input v-model="view.ldap.enabled" type="checkbox">
            <span>{{ t('启用') }}</span>
          </label>
        </header>
        <div class="card-body">
          <div class="setting-row">
            <div><label class="setting-label" for="ldap-url">{{ t('服务地址') }}</label></div>
            <div class="setting-control"><input id="ldap-url" v-model="view.ldap.url" class="input" placeholder="ldaps://ldap.example.com:636"></div>
          </div>
          <div class="setting-row">
            <div><label class="setting-label" for="ldap-base">{{ t('Base DN') }}</label></div>
            <div class="setting-control"><input id="ldap-base" v-model="view.ldap.baseDn" class="input" placeholder="dc=example,dc=com"></div>
          </div>
          <div class="setting-row">
            <div><label class="setting-label" for="ldap-filter">{{ t('用户过滤器') }}</label></div>
            <div class="setting-control"><input id="ldap-filter" v-model="view.ldap.userFilter" class="input" placeholder="(uid={0})"></div>
          </div>
          <div class="setting-row">
            <div><label class="setting-label" for="ldap-pattern">{{ t('用户 DN 模板') }}</label><div class="setting-desc">{{ t('填写后直接以用户 DN 绑定，留空则使用绑定账号搜索。') }}</div></div>
            <div class="setting-control"><input id="ldap-pattern" v-model="view.ldap.userDnPattern" class="input" placeholder="uid={0},ou=people,dc=example,dc=com"></div>
          </div>
          <div class="setting-row">
            <div><label class="setting-label" for="ldap-bind">{{ t('绑定 DN') }}</label></div>
            <div class="setting-control"><input id="ldap-bind" v-model="view.ldap.bindDn" class="input" placeholder="cn=readonly,dc=example,dc=com"></div>
          </div>
          <div class="setting-row">
            <div>
              <label class="setting-label" for="ldap-password">{{ t('绑定密码') }}</label>
              <div class="setting-desc">{{ view.ldap.bindPasswordConfigured ? t('已配置，留空保持不变') : t('尚未配置') }}</div>
            </div>
            <div class="setting-control"><input id="ldap-password" v-model="ldapPassword" class="input" type="password" autocomplete="new-password"></div>
          </div>
          <div class="setting-row">
            <div><label class="setting-label" for="ldap-email">{{ t('邮箱属性') }}</label></div>
            <div class="setting-control"><input id="ldap-email" v-model="view.ldap.emailAttribute" class="input"></div>
          </div>
          <div class="setting-row">
            <div><label class="setting-label" for="ldap-name">{{ t('姓名属性') }}</label></div>
            <div class="setting-control"><input id="ldap-name" v-model="view.ldap.displayNameAttribute" class="input"></div>
          </div>
          <div class="setting-row">
            <div><label class="setting-label" for="ldap-dept">{{ t('部门属性') }}</label></div>
            <div class="setting-control"><input id="ldap-dept" v-model="view.ldap.departmentAttribute" class="input"></div>
          </div>
          <div class="setting-row">
            <div><div class="setting-label">{{ t('StartTLS') }}</div><div class="setting-desc">{{ t('在 ldap:// 连接上协商 StartTLS。') }}</div></div>
            <div class="setting-control"><input v-model="view.ldap.useStartTls" type="checkbox"></div>
          </div>
          <div class="setting-row">
            <div><div class="setting-label">{{ t('自动开通账号') }}</div><div class="setting-desc">{{ t('首次目录登录时自动创建本地成员账号并占用席位。') }}</div></div>
            <div class="setting-control"><input v-model="view.ldap.provisionUsers" type="checkbox"></div>
          </div>
          <div class="member-actions row-wrap webhook-test">
            <button type="button" class="btn btn-sm" :disabled="testing === 'ldap'" @click="runTest('ldap')">
              {{ testing === 'ldap' ? t('测试中…') : t('测试连接') }}
            </button>
            <span v-if="testResults.ldap" class="small subtle break-text">{{ testResults.ldap.message }}</span>
          </div>
        </div>
      </section>

      <section class="card settings-section">
        <header class="card-head">
          <div>
            <div class="card-title">{{ t('SAML 2.0') }}</div>
            <div class="card-sub">{{ t('SP 发起登录，ACS 地址为 {issuer}/login/saml/acs，SP Entity ID 为 {issuer}/saml。') }}</div>
          </div>
          <label class="switch">
            <input v-model="view.saml.enabled" type="checkbox">
            <span>{{ t('启用') }}</span>
          </label>
        </header>
        <div class="card-body">
          <div class="setting-row">
            <div><label class="setting-label" for="saml-metadata">{{ t('Metadata 地址') }}</label><div class="setting-desc">{{ t('可选；填写后自动解析 IdP Entity ID、SSO 地址与签名证书。') }}</div></div>
            <div class="setting-control"><input id="saml-metadata" v-model="view.saml.metadataUrl" class="input" placeholder="https://idp.example.com/metadata"></div>
          </div>
          <div class="setting-row">
            <div><label class="setting-label" for="saml-entity">{{ t('IdP Entity ID') }}</label></div>
            <div class="setting-control"><input id="saml-entity" v-model="view.saml.idpEntityId" class="input" placeholder="https://idp.example.com/saml"></div>
          </div>
          <div class="setting-row">
            <div><label class="setting-label" for="saml-sso">{{ t('SSO 地址') }}</label></div>
            <div class="setting-control"><input id="saml-sso" v-model="view.saml.ssoUrl" class="input" placeholder="https://idp.example.com/sso"></div>
          </div>
          <div class="setting-row">
            <div><label class="setting-label" for="saml-cert">{{ t('签名证书') }}</label><div class="setting-desc">{{ t('PEM 或 Base64 DER 格式的 X.509 证书。') }}</div></div>
            <div class="setting-control"><textarea id="saml-cert" v-model="view.saml.certificate" class="input" rows="4" placeholder="-----BEGIN CERTIFICATE-----"></textarea></div>
          </div>
          <div class="setting-row">
            <div><label class="setting-label" for="saml-name">{{ t('登录按钮文案') }}</label></div>
            <div class="setting-control"><input id="saml-name" v-model="view.saml.displayName" class="input"></div>
          </div>
          <div class="setting-row">
            <div><label class="setting-label" for="saml-email">{{ t('邮箱属性') }}</label></div>
            <div class="setting-control"><input id="saml-email" v-model="view.saml.emailAttribute" class="input"></div>
          </div>
          <div class="setting-row">
            <div><label class="setting-label" for="saml-display">{{ t('姓名属性') }}</label></div>
            <div class="setting-control"><input id="saml-display" v-model="view.saml.displayNameAttribute" class="input"></div>
          </div>
          <div class="setting-row">
            <div><label class="setting-label" for="saml-dept">{{ t('部门属性') }}</label></div>
            <div class="setting-control"><input id="saml-dept" v-model="view.saml.departmentAttribute" class="input"></div>
          </div>
          <div class="setting-row">
            <div><div class="setting-label">{{ t('自动开通账号') }}</div><div class="setting-desc">{{ t('首次 SAML 登录时自动创建本地成员账号并占用席位。') }}</div></div>
            <div class="setting-control"><input v-model="view.saml.provisionUsers" type="checkbox"></div>
          </div>
          <div class="member-actions row-wrap webhook-test">
            <button type="button" class="btn btn-sm" :disabled="testing === 'saml'" @click="runTest('saml')">
              {{ testing === 'saml' ? t('测试中…') : t('测试连接') }}
            </button>
            <a class="btn btn-sm" :href="samlMetadataUrl()" target="_blank" rel="noopener">{{ t('下载 SP Metadata') }}</a>
            <span v-if="testResults.saml" class="small subtle break-text">{{ testResults.saml.message }}</span>
          </div>
        </div>
      </section>
    </div>
  </section>
</template>
