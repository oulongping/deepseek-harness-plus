<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import AuthShell from '../components/AuthShell.vue'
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
  <AuthShell
    title="正在完成登录"
    description="正在校验授权码并建立安全会话，请稍候。"
  >
    <div v-if="error" class="auth-flow">
      <div class="alert alert-error" role="alert">{{ error }}</div>
      <RouterLink to="/login" class="btn btn-primary btn-block auth-action">返回登录</RouterLink>
      <RouterLink to="/" class="btn btn-ghost btn-block">返回首页</RouterLink>
    </div>
    <div v-else class="auth-flow" role="status" aria-live="polite">
      <div class="auth-loading">
        <span class="spinner" aria-hidden="true"></span>
        <div>
          <strong>正在建立会话</strong>
          <p>验证完成后会自动进入管理控制台</p>
        </div>
      </div>
    </div>
  </AuthShell>
</template>
