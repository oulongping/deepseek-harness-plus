<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getAccessToken, startLogin } from '../oidc'

const route = useRoute()
const router = useRouter()
const error = ref('')
const busy = ref(true)

const returnTo = typeof route.query.returnTo === 'string' ? route.query.returnTo : '/users'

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
  <main class="centered">
    <div class="auth-card">
      <div class="auth-brand">
        <span class="auth-mark">DS</span>
        <span>DeepSeek Harness</span>
      </div>
      <div class="auth-heading">
        <h1>管理控制台</h1>
        <p>统一管理成员、客户端、模型与企业额度</p>
      </div>
      <template v-if="error">
        <div class="alert alert-error" role="alert">{{ error }}</div>
        <button type="button" class="btn btn-primary" @click="begin">重新登录</button>
      </template>
      <template v-else>
        <div v-if="busy" class="spinner" aria-hidden="true"></div>
        <p>正在跳转到统一认证服务…</p>
      </template>
    </div>
  </main>
</template>
