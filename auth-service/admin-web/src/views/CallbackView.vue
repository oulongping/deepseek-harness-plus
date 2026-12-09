<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { completeLogin } from '../oidc'

const router = useRouter()
const error = ref('')

onMounted(async () => {
  try {
    const returnTo = await completeLogin(window.location.search)
    await router.replace(returnTo)
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  }
})
</script>

<template>
  <main class="auth">
    <div class="auth-card">
      <div class="auth-brand">
        <span class="auth-mark">DS</span>
        <span>DeepSeek Harness</span>
      </div>
      <h1>正在完成登录</h1>
      <template v-if="error">
        <div class="alert alert-error" role="alert">{{ error }}</div>
        <a class="btn btn-primary btn-block" href="/login">返回登录</a>
      </template>
      <template v-else>
        <div class="spinner" aria-hidden="true"></div>
        <p>正在校验授权码并建立会话…</p>
      </template>
    </div>
  </main>
</template>
