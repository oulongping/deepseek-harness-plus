<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import AuthShell from '../components/AuthShell.vue'
import { currentClaims, logout } from '../oidc'
import { t } from '../i18n'

const claims = currentClaims()
const accountName = computed(() => {
  const name = typeof claims?.name === 'string' ? claims.name.trim() : ''
  const username =
    typeof claims?.preferred_username === 'string' && claims.preferred_username.trim()
      ? `@${claims.preferred_username.trim()}`
      : ''
  if (name && username) return `${name}（${username}）`
  return name || username
})
</script>

<template>
  <AuthShell
    :title="t('当前账号没有管理权限')"
    :description="t('该账号可以正常使用 DeepSeek Harness 客户端，但不能访问企业管理控制台。如需管理权限，请联系组织管理员。')"
  >
    <div class="auth-flow">
      <div v-if="accountName" class="alert alert-warn" role="status">
        <span>{{ t('当前登录账号：') }}{{ accountName }}</span>
      </div>
      <button type="button" class="btn btn-primary btn-block auth-action" @click="logout">
        {{ t('退出登录') }}
      </button>
      <RouterLink to="/" class="btn btn-ghost btn-block">{{ t('返回首页') }}</RouterLink>
    </div>
  </AuthShell>
</template>
