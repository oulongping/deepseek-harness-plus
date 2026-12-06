<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, RouterView } from 'vue-router'
import { currentClaims, logout } from '../oidc'

const claims = currentClaims()
const displayName = computed(
  () =>
    (typeof claims?.name === 'string' ? claims.name : undefined) ??
    (typeof claims?.preferred_username === 'string' ? claims.preferred_username : undefined) ??
    '管理员',
)
const username = computed(() =>
  typeof claims?.preferred_username === 'string' ? claims.preferred_username : '',
)

async function signOut(): Promise<void> {
  await logout()
}
</script>

<template>
  <div class="layout">
    <header class="layout-header">
      <div class="brand">
        <span class="brand-mark">DS</span>
        <span>DeepSeek Harness</span>
        <span class="brand-sub">管理控制台</span>
      </div>
      <nav class="layout-nav">
        <RouterLink to="/users">用户</RouterLink>
        <RouterLink to="/instances">实例</RouterLink>
        <RouterLink to="/audit">审计</RouterLink>
      </nav>
      <div class="layout-user">
        <div class="user-meta">
          <span class="user-name">{{ displayName }}</span>
          <span v-if="username" class="user-handle">@{{ username }}</span>
        </div>
        <button type="button" class="btn btn-ghost" @click="signOut">退出</button>
      </div>
    </header>
    <main class="layout-main">
      <RouterView />
    </main>
  </div>
</template>
