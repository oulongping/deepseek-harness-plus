<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import AuthShell from '../components/AuthShell.vue'
import { currentClaims, logout } from '../oidc'
import { t } from '../i18n'
import { clearMeCache } from '../session'

const route = useRoute()
const router = useRouter()
const claims = currentClaims()
const unavailable = computed(() => route.query.reason === 'unavailable')
const accountName = computed(() => {
  const name = typeof claims?.name === 'string' ? claims.name.trim() : ''
  const username =
    typeof claims?.preferred_username === 'string' && claims.preferred_username.trim()
      ? `@${claims.preferred_username.trim()}`
      : ''
  if (name && username) return `${name}（${username}）`
  return name || username
})

function retry(): void {
  clearMeCache()
  void router.replace('/overview')
}
</script>

<template>
  <AuthShell
    :title="unavailable ? t('无法确认管理权限') : t('当前账号没有管理权限')"
    :description="
      unavailable
        ? t('暂时无法连接认证服务或读取账号权限，请稍后重试。')
        : t('该账号可以正常使用 DeepSeek Harness Plus 客户端，但不能访问企业管理控制台。如需管理权限，请联系组织管理员。')
    "
  >
    <div class="auth-flow">
      <div v-if="accountName" class="alert alert-warn" role="status">
        <span>{{ t('当前登录账号：') }}{{ accountName }}</span>
      </div>
      <button v-if="unavailable" type="button" class="btn btn-primary btn-block auth-action" @click="retry">
        {{ t('重试') }}
      </button>
      <button v-else type="button" class="btn btn-primary btn-block auth-action" @click="logout">
        {{ t('退出登录') }}
      </button>
      <RouterLink to="/" class="btn btn-ghost btn-block">{{ t('返回首页') }}</RouterLink>
    </div>
  </AuthShell>
</template>
