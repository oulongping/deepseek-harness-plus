<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, RouterView, useRoute } from 'vue-router'
import { currentClaims, logout } from '../oidc'

const route = useRoute()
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

const groups = [
  {
    label: '运营',
    items: [
      { to: '/overview', label: '概览', icon: 'i-grid' },
      { to: '/usage', label: '使用分析', icon: 'i-chart' },
    ],
  },
  {
    label: '组织',
    items: [
      { to: '/org', label: '组织与成员', icon: 'i-users' },
      { to: '/users', label: '用户管理', icon: 'i-key' },
      { to: '/roles', label: '角色权限', icon: 'i-shield' },
      { to: '/audit', label: '审计日志', icon: 'i-file' },
    ],
  },
  {
    label: '客户端',
    items: [
      { to: '/clients', label: '客户端管理', icon: 'i-monitor' },
      { to: '/instances', label: '实例绑定', icon: 'i-cpu' },
      { to: '/updates', label: '更新推送', icon: 'i-download' },
    ],
  },
  {
    label: '配置',
    items: [
      { to: '/plugins', label: '插件市场', icon: 'i-box' },
      { to: '/models', label: '模型配置', icon: 'i-sparkles' },
      { to: '/quota', label: '额度与计费', icon: 'i-wallet' },
      { to: '/settings', label: '系统设置', icon: 'i-sliders' },
    ],
  },
]

const labels: Record<string, string> = {
  '/overview': '概览',
  '/usage': '使用分析',
  '/org': '组织与成员',
  '/users': '用户管理',
  '/roles': '角色权限',
  '/audit': '审计日志',
  '/clients': '客户端管理',
  '/instances': '实例绑定',
  '/updates': '更新推送',
  '/plugins': '插件市场',
  '/models': '模型配置',
  '/quota': '额度与计费',
  '/settings': '系统设置',
}

const currentLabel = computed(() => labels[route.path] ?? '概览')

async function signOut(): Promise<void> {
  await logout()
}
</script>

<template>
  <div class="console">
    <svg width="0" height="0" aria-hidden="true" style="position: absolute">
      <symbol id="i-grid" viewBox="0 0 24 24">
        <rect x="3" y="3" width="7" height="7" rx="1.6" />
        <rect x="14" y="3" width="7" height="7" rx="1.6" />
        <rect x="3" y="14" width="7" height="7" rx="1.6" />
        <rect x="14" y="14" width="7" height="7" rx="1.6" />
      </symbol>
      <symbol id="i-chart" viewBox="0 0 24 24">
        <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
      </symbol>
      <symbol id="i-users" viewBox="0 0 24 24">
        <circle cx="9" cy="8" r="3.2" />
        <path d="M3.5 20c.5-3.2 2.6-5 5.5-5s5 1.8 5.5 5" />
        <path d="M16 5.2a3 3 0 0 1 0 5.6" />
        <path d="M17.5 15.2c2 .5 3.3 2.2 3.7 4.8" />
      </symbol>
      <symbol id="i-key" viewBox="0 0 24 24">
        <circle cx="8.5" cy="8.5" r="4.5" />
        <path d="M12 12l9 9M17 17l2-2M20 20l2-2" />
      </symbol>
      <symbol id="i-shield" viewBox="0 0 24 24">
        <path d="M12 3l7 3v5.5c0 4.3-2.7 7.7-7 9.5-4.3-1.8-7-5.2-7-9.5V6l7-3z" />
        <path d="M9 12l2 2 4-4" />
      </symbol>
      <symbol id="i-file" viewBox="0 0 24 24">
        <path d="M6 3h8l4 4v14H6z" />
        <path d="M14 3v5h5M9 13h6M9 17h6" />
      </symbol>
      <symbol id="i-monitor" viewBox="0 0 24 24">
        <rect x="3" y="4" width="18" height="12" rx="2" />
        <path d="M8 20h8M12 16v4" />
      </symbol>
      <symbol id="i-cpu" viewBox="0 0 24 24">
        <rect x="7" y="7" width="10" height="10" rx="2" />
        <rect x="4" y="4" width="16" height="16" rx="3" />
      </symbol>
      <symbol id="i-download" viewBox="0 0 24 24">
        <path d="M12 4v12M7 11l5 5 5-5M5 20h14" />
      </symbol>
      <symbol id="i-box" viewBox="0 0 24 24">
        <path d="M21 8l-9-5-9 5 9 5 9-5z" />
        <path d="M3 8v8l9 5 9-5V8" />
        <path d="M12 13v8" />
      </symbol>
      <symbol id="i-sparkles" viewBox="0 0 24 24">
        <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z" />
        <path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z" />
      </symbol>
      <symbol id="i-wallet" viewBox="0 0 24 24">
        <rect x="3" y="6" width="18" height="14" rx="3" />
        <path d="M3 10h18" />
        <circle cx="17" cy="15" r="1.3" fill="currentColor" stroke="none" />
      </symbol>
      <symbol id="i-sliders" viewBox="0 0 24 24">
        <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
        <circle cx="16" cy="7" r="2" />
        <circle cx="8" cy="17" r="2" />
      </symbol>
    </svg>

    <aside class="console-side">
      <div class="console-brand">
        <div class="console-brand-mark">DS</div>
        <div>
          <div class="console-brand-name">DeepSeek Harness</div>
          <div class="console-brand-sub">管理控制台</div>
        </div>
      </div>
      <div class="console-org">
        <div class="console-org-mark">星</div>
        <div>
          <div>星云科技</div>
          <div class="console-org-sub">企业私有化部署</div>
        </div>
      </div>
      <nav class="console-nav" aria-label="管理控制台导航">
        <div v-for="group in groups" :key="group.label" class="nav-group">
          <div class="nav-group-label">{{ group.label }}</div>
          <RouterLink v-for="item in group.items" :key="item.to" :to="item.to" class="nav-link">
            <svg class="nav-icon"><use :href="`#${item.icon}`" /></svg>
            {{ item.label }}
          </RouterLink>
        </div>
      </nav>
      <div class="console-foot">企业私有化部署 · 数据保存在本地身份服务</div>
    </aside>

    <div class="console-main">
      <header class="console-top">
        <div class="console-crumb">星云科技 / <strong>{{ currentLabel }}</strong></div>
        <div class="console-top-right">
          <span class="badge badge-success">服务正常</span>
          <div class="console-user">
            <span class="console-user-name">{{ displayName }}</span>
            <span v-if="username" class="console-user-handle">@{{ username }}</span>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" @click="signOut">退出</button>
        </div>
      </header>
      <main class="console-content">
        <div class="console-page">
          <RouterView />
        </div>
      </main>
    </div>
  </div>
</template>
