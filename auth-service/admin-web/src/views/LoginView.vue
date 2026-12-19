<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import AuthShell from '../components/AuthShell.vue'
import { getAccessToken, startLogin } from '../oidc'
import { t } from '../i18n'

const route = useRoute()
const router = useRouter()
const error = ref('')
const busy = ref(true)

const returnTo = typeof route.query.returnTo === 'string' ? route.query.returnTo : '/overview'

async function begin(): Promise<void> {
  busy.value = true
  error.value = ''
  try {
    if (await getAccessToken()) {
      await router.replace(returnTo)
      return
    }
    await startLogin(returnTo)
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    busy.value = false
  }
}

onMounted(begin)
</script>

<template>
  <AuthShell
    :title="t('登录管理控制台')"
    :description="t('使用组织分配的账号，通过统一身份认证进入管理控制台。')"
  >
    <div v-if="error" class="auth-flow">
      <div class="alert alert-error" role="alert">{{ error }}</div>
      <button type="button" class="btn btn-primary btn-block auth-action" @click="begin">
        {{ t('重新登录') }}
      </button>
      <RouterLink to="/" class="btn btn-ghost btn-block">{{ t('返回首页') }}</RouterLink>
    </div>
    <div v-else class="auth-flow" role="status" aria-live="polite">
      <div class="auth-loading">
        <span class="spinner" aria-hidden="true"></span>
        <div>
          <strong>{{ busy ? t('正在前往统一身份认证…') : t('正在确认登录状态…') }}</strong>
          <p>{{ t('验证通过后会自动进入管理控制台') }}</p>
        </div>
      </div>
      <RouterLink to="/" class="btn btn-ghost btn-block">{{ t('返回首页') }}</RouterLink>
    </div>
  </AuthShell>
</template>
