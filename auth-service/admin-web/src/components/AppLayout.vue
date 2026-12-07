<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'
import { searchAdmin, type SearchHit, type SearchResponse } from '../api'
import { currentClaims, logout } from '../oidc'

const route = useRoute()
const router = useRouter()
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
    label: '工作台',
    items: [
      { to: '/overview', label: '概览', icon: 'i-grid' },
      { to: '/usage', label: '使用分析', icon: 'i-chart' },
    ],
  },
  {
    label: '身份与权限',
    items: [
      { to: '/org', label: '组织与成员', icon: 'i-users' },
      { to: '/users', label: '用户管理', icon: 'i-key' },
      { to: '/roles', label: '角色与权限', icon: 'i-shield' },
      { to: '/audit', label: '审计日志', icon: 'i-file' },
    ],
  },
  {
    label: '客户端与分发',
    items: [
      { to: '/clients', label: '客户端管理', icon: 'i-monitor' },
      { to: '/instances', label: '实例绑定', icon: 'i-cpu' },
      { to: '/updates', label: '更新推送', icon: 'i-download' },
      { to: '/plugins', label: '插件市场', icon: 'i-box' },
    ],
  },
  {
    label: '模型与额度',
    items: [
      { to: '/models', label: '模型配置', icon: 'i-sparkles' },
      { to: '/quota', label: '额度与计费', icon: 'i-wallet' },
    ],
  },
  {
    label: '系统',
    items: [
      { to: '/settings', label: '系统设置', icon: 'i-sliders' },
    ],
  },
]

const labels: Record<string, string> = {
  '/overview': '概览',
  '/usage': '使用分析',
  '/org': '组织与成员',
  '/users': '用户管理',
  '/roles': '角色与权限',
  '/audit': '审计日志',
  '/clients': '客户端管理',
  '/instances': '实例绑定',
  '/updates': '更新推送',
  '/plugins': '插件市场',
  '/models': '模型配置',
  '/quota': '额度与计费',
  '/quota/ledger': '额度流水',
  '/settings': '系统设置',
}

const currentLabel = computed(() => labels[route.path] ?? '概览')
const avatarInitial = computed(() => (displayName.value || '管').slice(0, 1).toUpperCase())

const searchQuery = ref('')
const searchOpen = ref(false)
const searching = ref(false)
const searchResults = ref<SearchResponse | null>(null)
let searchTimer: ReturnType<typeof setTimeout> | null = null

function runSearch(): void {
  if (searchTimer !== null) clearTimeout(searchTimer)
  const query = searchQuery.value.trim()
  if (query === '') {
    searchResults.value = null
    searchOpen.value = false
    return
  }
  searchTimer = setTimeout(async () => {
    searching.value = true
    try {
      searchResults.value = await searchAdmin(query)
      searchOpen.value = true
    } catch {
      searchResults.value = null
      searchOpen.value = false
    } finally {
      searching.value = false
    }
  }, 220)
}

function selectHit(hit: SearchHit): void {
  searchOpen.value = false
  searchQuery.value = ''
  searchResults.value = null
  void router.push(hit.route)
}

const hitGroups = computed(() => {
  const results = searchResults.value
  if (!results) return []
  return [
    { label: '成员', items: results.users },
    { label: '客户端', items: results.clients },
    { label: '插件', items: results.plugins },
  ].filter((group) => group.items.length > 0)
})

async function signOut(): Promise<void> {
  await logout()
}
</script>

<template>
  <div class="shell">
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
      <symbol id="i-search" viewBox="0 0 24 24">
        <circle cx="11" cy="11" r="7" />
        <path d="M16.5 16.5L21 21" />
      </symbol>
      <symbol id="i-chevron" viewBox="0 0 24 24">
        <path d="M9 6l6 6-6 6" />
      </symbol>
    </svg>

    <header class="shell-bar">
      <div class="shell-brand">
        <div class="shell-mark">DS</div>
        <div>
          <div class="shell-name">DeepSeek Harness</div>
          <div class="shell-sub">私有化部署 · 管理控制台</div>
        </div>
      </div>
      <div class="mode-switch">
        <span class="mode-btn active">管理控制台</span>
      </div>
      <div class="shell-right">
        <span class="env-chip"><span class="dot"></span>认证服务正常</span>
        <div class="shell-user">
          <span class="shell-avatar">{{ avatarInitial }}</span>
          <span class="shell-user-meta">
            <span class="shell-user-name">{{ displayName }}</span>
            <span v-if="username" class="shell-user-handle">@{{ username }}</span>
          </span>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" @click="signOut">退出</button>
      </div>
    </header>

    <div class="console">
      <aside class="console-side">
        <div class="console-org">
          <div class="console-org-mark">星</div>
          <div>
            <div>星云科技</div>
            <div class="console-org-sub">企业空间 · 总部</div>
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
        <div class="console-foot">私有部署 · 数据保存在本地身份服务</div>
      </aside>

    <div class="console-main">
      <header class="console-top">
        <div class="console-crumb">星云科技 / <strong>{{ currentLabel }}</strong></div>
        <div class="console-search">
          <svg class="console-search-icon"><use href="#i-search" /></svg>
          <input
            v-model="searchQuery"
            placeholder="搜索成员、客户端、插件…"
            aria-label="全局搜索"
            @input="runSearch"
            @focus="searchQuery.trim() !== '' && (searchOpen = true)"
            @keydown.esc="searchOpen = false"
          />
          <div v-if="searchOpen" class="console-search-pop">
            <div v-if="searching" class="search-empty">搜索中…</div>
            <template v-else-if="hitGroups.length > 0">
              <div v-for="group in hitGroups" :key="group.label" class="search-group">
                <div class="search-group-label">{{ group.label }}</div>
                <button
                  v-for="hit in group.items"
                  :key="`${group.label}:${hit.id}`"
                  type="button"
                  class="search-hit"
                  @mousedown.prevent="selectHit(hit)"
                >
                  <span class="search-hit-title">{{ hit.title }}</span>
                  <span class="search-hit-sub">{{ hit.subtitle }}</span>
                </button>
              </div>
            </template>
            <div v-else class="search-empty">没有匹配结果</div>
          </div>
        </div>
        <div class="console-top-right">
          <span class="header-env"><span class="dot"></span>认证服务正常</span>
        </div>
      </header>
      <main class="console-content">
        <div class="console-page">
          <RouterView />
        </div>
      </main>
    </div>
  </div>
  </div>
</template>

<style scoped>
.shell {
  height: 100vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--bg);
}

.shell-bar {
  flex: 0 0 56px;
  height: 56px;
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 0 20px;
  background: rgba(255, 255, 255, 0.88);
  border-bottom: 1px solid var(--border);
  backdrop-filter: saturate(180%) blur(14px);
  position: relative;
  z-index: 20;
}

.shell-brand {
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 230px;
}

.shell-mark {
  width: 32px;
  height: 32px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  background: linear-gradient(145deg, #2f4f7a, #1a3352);
  color: #fff;
  font-size: 15px;
  font-weight: 600;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.28), 0 2px 6px rgba(26, 51, 82, 0.28);
}

.shell-name {
  font-size: 15px;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.shell-sub {
  margin-top: 1px;
  color: var(--muted);
  font-size: 11px;
}

.mode-switch {
  display: flex;
  align-items: center;
  padding: 3px;
  border: 1px solid var(--border);
  border-radius: 11px;
  background: var(--bg);
}

.mode-btn {
  padding: 6px 14px;
  border: 0;
  border-radius: 8px;
  background: none;
  color: var(--muted);
  font-size: 13px;
  font-weight: 500;
}

.mode-btn.active {
  background: var(--surface);
  color: var(--primary);
  font-weight: 600;
  box-shadow: var(--shadow-sm), 0 0 0 1px rgba(16, 28, 36, 0.04);
}

.shell-right {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 10px;
}

.env-chip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 5px 12px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface-muted);
  color: var(--muted);
  font-size: 12px;
}

.dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--success);
  display: inline-block;
  flex: 0 0 auto;
}

.shell-user {
  display: flex;
  align-items: center;
  gap: 8px;
}

.shell-avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: linear-gradient(145deg, #3a5f8f, #1f3350);
  color: #fff;
  font-size: 12px;
  font-weight: 600;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.22);
}

.shell-user-meta {
  display: flex;
  flex-direction: column;
  line-height: 1.2;
}

.shell-user-name {
  font-size: 12px;
  font-weight: 600;
}

.shell-user-handle {
  color: var(--muted);
  font-size: 10.5px;
}

.header-env {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--muted);
  font-size: 11.5px;
}

.console-search {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  width: 268px;
  flex: 0 0 268px;
  height: 34px;
  margin-left: auto;
  padding: 0 11px;
  border: 1px solid var(--border);
  border-radius: 9px;
  background: var(--surface);
  color: var(--muted);
}

.console-search:focus-within {
  border-color: var(--primary);
  box-shadow: var(--ring);
}

.console-search-icon {
  width: 14px;
  height: 14px;
  flex: 0 0 auto;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.console-search input {
  width: 100%;
  height: auto;
  padding: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text);
  font-size: 12.5px;
  font-family: inherit;
}

.console-search input:focus {
  outline: none;
  box-shadow: none;
  background: transparent;
}

.console-search-pop {
  position: absolute;
  top: 38px;
  left: 0;
  right: 0;
  z-index: 30;
  max-height: 380px;
  overflow: auto;
  padding: 6px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
  box-shadow: 0 18px 40px rgba(16, 28, 36, 0.16);
}

.search-group {
  padding: 4px 0;
}

.search-group-label {
  padding: 4px 8px;
  color: var(--muted);
  font-size: 11px;
}

.search-hit {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  padding: 7px 8px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  text-align: left;
  font-family: inherit;
  cursor: pointer;
}

.search-hit:hover {
  background: var(--primary-soft, #eef4ff);
}

.search-hit-title {
  color: var(--text);
  font-size: 12.5px;
  font-weight: 600;
}

.search-hit-sub {
  color: var(--muted);
  font-size: 11.5px;
}

.search-empty {
  padding: 12px;
  color: var(--muted);
  font-size: 12px;
}

@media (max-width: 760px) {
  .shell-bar {
    gap: 10px;
    padding: 0 14px;
  }

  .shell-brand {
    min-width: 0;
    flex: 1;
  }

  .shell-name {
    overflow: hidden;
    font-size: 13px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .shell-sub,
  .mode-switch,
  .env-chip,
  .shell-user-meta {
    display: none;
  }

  .shell-right {
    margin-left: 0;
    gap: 6px;
  }

  .shell-avatar {
    width: 29px;
    height: 29px;
  }

  .console-top {
    height: auto;
    min-height: 52px;
    flex: 0 0 auto;
    flex-wrap: wrap;
    gap: 8px;
    padding: 8px 14px;
  }

  .console-crumb {
    flex: 1 0 100%;
    font-size: 11.5px;
  }

  .console-search {
    width: 100%;
    height: 32px;
    flex: 1 0 100%;
    margin-left: 0;
  }

  .console-top-right {
    display: none;
  }
}
</style>
