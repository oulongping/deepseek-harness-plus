<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'
import { changeOwnPassword, fetchEnterpriseConfig, searchAdmin, type SearchHit, type SearchResponse } from '../api'
import { currentClaims, logout, tokenRevision } from '../oidc'
import { locale, t, toggleLocale } from '../i18n'
import { pendingPlugins, refreshPendingPlugins } from '../nav-badge'
import { hasPermission } from '../session'

interface NavItem {
  to: string
  label: string
  icon: string
  permission?: string
}

const route = useRoute()
const router = useRouter()
const claims = computed(() => {
  tokenRevision.value
  return currentClaims()
})
const displayName = computed(
  () =>
    (typeof claims.value?.name === 'string' ? claims.value.name : undefined) ??
    (typeof claims.value?.preferred_username === 'string' ? claims.value.preferred_username : undefined) ??
    t('管理员'),
)
const username = computed(() =>
  typeof claims.value?.preferred_username === 'string' ? claims.value.preferred_username : '',
)
const avatarInitial = computed(() => (displayName.value || 'A').slice(0, 1).toUpperCase())
const roleLabel = computed(() => {
  const roles = Array.isArray(claims.value?.roles) ? claims.value.roles : []
  if (roles.length === 0) return username.value ? `@${username.value}` : t('管理员')
  const labels: Record<string, string> = { ADMIN: '系统管理员', USER: '成员', AUDITOR: '审计员' }
  if (roles.includes('ADMIN')) return t('系统管理员')
  if (roles.includes('AUDITOR')) return t('审计员')
  return roles.map((role) => t(labels[role] ?? role)).join(' · ')
})
const passwordOpen = ref(false)
const passwordBusy = ref(false)
const passwordError = ref('')
const passwordForm = ref({ current: '', next: '', confirm: '' })

function openPassword(): void {
  passwordForm.value = { current: '', next: '', confirm: '' }
  passwordError.value = ''
  passwordOpen.value = true
}

async function submitPassword(): Promise<void> {
  const form = passwordForm.value
  if (form.next !== form.confirm) {
    passwordError.value = t('两次输入的新密码不一致')
    return
  }
  passwordBusy.value = true
  passwordError.value = ''
  try {
    await changeOwnPassword(form.current, form.next)
    passwordOpen.value = false
    await logout()
  } catch (failure) {
    passwordError.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    passwordBusy.value = false
  }
}

const groups: Array<{ label: string; items: NavItem[] }> = [
  {
    label: '工作台',
    items: [
      { to: '/overview', label: '概览', icon: 'i-grid' },
      { to: '/usage', label: '使用分析', icon: 'i-chart', permission: 'usage.read' },
    ],
  },
  {
    label: '身份与权限',
    items: [
      { to: '/org', label: '组织与成员', icon: 'i-users', permission: 'org.read' },
      { to: '/users', label: '用户管理', icon: 'i-user', permission: 'org.read' },
      { to: '/authorization', label: '授权管理', icon: 'i-award', permission: 'org.read' },
      { to: '/roles', label: '角色与权限', icon: 'i-shield', permission: 'roles.read' },
      { to: '/federation', label: '联邦登录', icon: 'i-shield', permission: 'settings.read' },
      { to: '/tokens', label: '访问令牌', icon: 'i-key', permission: 'org.read' },
      { to: '/audit', label: '审计日志', icon: 'i-file', permission: 'audit.read' },
    ],
  },
  {
    label: '客户端与分发',
    items: [
      { to: '/clients', label: '客户端管理', icon: 'i-monitor', permission: 'clients.read' },
      { to: '/diagnostics', label: '客户端诊断', icon: 'i-activity', permission: 'clients.read' },
      { to: '/instances', label: '实例绑定', icon: 'i-server', permission: 'org.read' },
      { to: '/updates', label: '更新推送', icon: 'i-download', permission: 'updates.read' },
      { to: '/plugins', label: '插件市场', icon: 'i-box', permission: 'plugins.read' },
    ],
  },
  {
    label: '模型与额度',
    items: [
      { to: '/models', label: '模型配置', icon: 'i-sparkles', permission: 'models.read' },
      { to: '/quota', label: '额度与计费', icon: 'i-wallet', permission: 'quota.read' },
    ],
  },
  {
    label: '系统',
    items: [{ to: '/settings', label: '系统设置', icon: 'i-sliders', permission: 'settings.read' }],
  },
]

const visibleGroups = computed(() =>
  groups
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) => item.permission === undefined || hasPermission(item.permission),
      ),
    }))
    .filter((group) => group.items.length > 0),
)

const labels: Record<string, string> = {
  '/overview': '概览',
  '/usage': '使用分析',
  '/org': '组织与成员',
  '/users': '用户管理',
  '/authorization': '授权管理',
  '/roles': '角色与权限',
  '/federation': '联邦登录',
  '/tokens': '访问令牌',
  '/audit': '审计日志',
  '/clients': '客户端管理',
  '/diagnostics': '客户端诊断',
  '/instances': '实例绑定',
  '/updates': '更新推送',
  '/plugins': '插件市场',
  '/models': '模型配置',
  '/quota': '额度与计费',
  '/quota/ledger': '额度流水',
  '/settings': '系统设置',
}

const currentLabel = computed(() => t(labels[route.path] ?? '概览'))
const orgName = ref(t('企业空间'))
const sideOpen = ref(false)

const searchQuery = ref('')
const searchOpen = ref(false)
const searching = ref(false)
const searchResults = ref<SearchResponse | null>(null)
const searchInput = ref<HTMLInputElement | null>(null)
const searchBox = ref<HTMLElement | null>(null)
const activeSearchIndex = ref(-1)
let searchTimer: ReturnType<typeof setTimeout> | null = null
let searchSeq = 0

const shortcutLabel = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K'

function runSearch(): void {
  if (searchTimer !== null) clearTimeout(searchTimer)
  const query = searchQuery.value.trim()
  const seq = ++searchSeq
  activeSearchIndex.value = -1
  if (query === '') {
    searchResults.value = null
    searchOpen.value = false
    searching.value = false
    return
  }
  searchTimer = setTimeout(async () => {
    searching.value = true
    try {
      const result = await searchAdmin(query)
      if (seq !== searchSeq) return
      searchResults.value = result
      searchOpen.value = true
      activeSearchIndex.value = -1
    } catch {
      if (seq !== searchSeq) return
      searchResults.value = null
      searchOpen.value = false
    } finally {
      if (seq === searchSeq) searching.value = false
    }
  }, 220)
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

const flatHits = computed(() =>
  hitGroups.value.flatMap((group) =>
    group.items.map((hit) => ({ group: group.label, hit })),
  ),
)

function selectHit(hit: SearchHit): void {
  closeSearch()
  void router.push(hit.route)
}

function onSearchKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    searchOpen.value = false
    return
  }
  const hits = flatHits.value
  if (hits.length === 0) return
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    activeSearchIndex.value = (activeSearchIndex.value + 1) % hits.length
    searchOpen.value = true
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    activeSearchIndex.value =
      activeSearchIndex.value <= 0 ? hits.length - 1 : activeSearchIndex.value - 1
    searchOpen.value = true
  } else if (event.key === 'Enter') {
    const target = hits[activeSearchIndex.value] ?? hits[0]
    if (target) {
      event.preventDefault()
      selectHit(target.hit)
    }
  }
}

function closeSearch(): void {
  searchSeq += 1
  searchOpen.value = false
  searchQuery.value = ''
  searchResults.value = null
  activeSearchIndex.value = -1
  searching.value = false
}

function onDocumentPointerDown(event: MouseEvent): void {
  if (searchOpen.value && !searchBox.value?.contains(event.target as Node)) {
    searchOpen.value = false
  }
}

function onGlobalKeydown(event: KeyboardEvent): void {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    searchInput.value?.focus()
    searchInput.value?.select()
  }
}

async function signOut(): Promise<void> {
  await logout()
}

onMounted(async () => {
  document.addEventListener('mousedown', onDocumentPointerDown)
  document.addEventListener('keydown', onGlobalKeydown)
  if (hasPermission('settings.read') || hasPermission('models.read') || hasPermission('quota.read') || hasPermission('updates.read') || hasPermission('clients.read')) {
    try {
      orgName.value = (await fetchEnterpriseConfig()).system.orgName || t('企业空间')
    } catch {
      // The shell keeps a neutral label when the organization name is unavailable.
    }
  }
  if (hasPermission('plugins.read')) {
    void refreshPendingPlugins()
  }
})

const stopAfterEach = router.afterEach(() => {
  sideOpen.value = false
})

onBeforeUnmount(() => {
  document.removeEventListener('mousedown', onDocumentPointerDown)
  document.removeEventListener('keydown', onGlobalKeydown)
  if (searchTimer !== null) clearTimeout(searchTimer)
  stopAfterEach()
})
</script>

<template>
  <div class="app" :class="{ 'side-open': sideOpen }">
    <svg width="0" height="0" aria-hidden="true" style="position: absolute">
      <symbol id="i-home" viewBox="0 0 24 24">
        <path d="M3 11.5L12 4l9 7.5" />
        <path d="M5.5 10.5V20h13v-9.5" />
        <path d="M10 20v-5h4v5" />
      </symbol>
      <symbol id="i-grid" viewBox="0 0 24 24">
        <rect x="3" y="3" width="7" height="9" rx="1.8" />
        <rect x="14" y="3" width="7" height="5" rx="1.8" />
        <rect x="14" y="12" width="7" height="9" rx="1.8" />
        <rect x="3" y="16" width="7" height="5" rx="1.8" />
      </symbol>
      <symbol id="i-chart" viewBox="0 0 24 24">
        <path d="M3 3v18h18" />
        <path d="M8 16v-4M12.5 16V7M17 16v-6" />
      </symbol>
      <symbol id="i-users" viewBox="0 0 24 24">
        <circle cx="9" cy="8" r="3.4" />
        <path d="M3 20c.5-3.4 2.7-5.2 6-5.2s5.5 1.8 6 5.2" />
        <path d="M16.2 5.1a3.2 3.2 0 0 1 0 6.1" />
        <path d="M17.6 15.1c2 .6 3.2 2.3 3.6 4.9" />
      </symbol>
      <symbol id="i-user" viewBox="0 0 24 24">
        <circle cx="12" cy="8" r="3.8" />
        <path d="M4.5 20.5c.7-3.7 3.6-5.6 7.5-5.6s6.8 1.9 7.5 5.6" />
      </symbol>
      <symbol id="i-shield" viewBox="0 0 24 24">
        <path d="M12 3l7.5 3v5.4c0 4.4-2.9 7.9-7.5 9.6-4.6-1.7-7.5-5.2-7.5-9.6V6L12 3z" />
        <path d="M9 12.2l2.1 2.1L15.2 10" />
      </symbol>
      <symbol id="i-file" viewBox="0 0 24 24">
        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5z" />
        <path d="M14 3v5h5M9 13h6M9 17h4" />
      </symbol>
      <symbol id="i-monitor" viewBox="0 0 24 24">
        <rect x="3" y="4" width="18" height="12" rx="2.2" />
        <path d="M8.5 20h7M12 16v4" />
      </symbol>
      <symbol id="i-server" viewBox="0 0 24 24">
        <rect x="3" y="4" width="18" height="7" rx="2.2" />
        <rect x="3" y="13" width="18" height="7" rx="2.2" />
        <path d="M7 7.5h.01M7 16.5h.01M11 7.5h4M11 16.5h4" />
      </symbol>
      <symbol id="i-download" viewBox="0 0 24 24">
        <path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14" />
      </symbol>
      <symbol id="i-box" viewBox="0 0 24 24">
        <path d="M21 8.2L12 3 3 8.2v7.6L12 21l9-5.2V8.2z" />
        <path d="M3 8.2l9 5.2 9-5.2M12 13.4V21" />
      </symbol>
      <symbol id="i-sparkles" viewBox="0 0 24 24">
        <path d="M11 3.5l1.7 4.8 4.8 1.7-4.8 1.7L11 16.5l-1.7-4.8L4.5 10l4.8-1.7L11 3.5z" />
        <path d="M18.5 14.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2z" />
      </symbol>
      <symbol id="i-wallet" viewBox="0 0 24 24">
        <path d="M20 8.5V7a2 2 0 0 0-2-2H6a2.5 2.5 0 0 0 0 5h14a1 1 0 0 1 1 1v6a2 2 0 0 1-2 2H6a2.5 2.5 0 0 1-2.5-2.5V7.5" />
        <path d="M17.5 14.5h.01" />
      </symbol>
      <symbol id="i-sliders" viewBox="0 0 24 24">
        <path d="M4 7h9M17.5 7H20M4 17h2.5M11 17h9" />
        <circle cx="15.2" cy="7" r="2.2" />
        <circle cx="8.8" cy="17" r="2.2" />
      </symbol>
      <symbol id="i-search" viewBox="0 0 24 24">
        <circle cx="11" cy="11" r="6.8" />
        <path d="M16.2 16.2L21 21" />
      </symbol>
      <symbol id="i-menu" viewBox="0 0 24 24">
        <path d="M4 7h16M4 12h16M4 17h16" />
      </symbol>
      <symbol id="i-logout" viewBox="0 0 24 24">
        <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" />
        <path d="M10 8l-4 4 4 4M6 12h9" />
      </symbol>
      <symbol id="i-upload" viewBox="0 0 24 24">
        <path d="M12 16V5M7.5 9.5L12 5l4.5 4.5M5 20h14" />
      </symbol>
      <symbol id="i-plus" viewBox="0 0 24 24">
        <path d="M12 5v14M5 12h14" />
      </symbol>
      <symbol id="i-refresh" viewBox="0 0 24 24">
        <path d="M20 11a8 8 0 1 0-2.3 6.3" />
        <path d="M20 5v6h-6" />
      </symbol>
      <symbol id="i-chevron-r" viewBox="0 0 24 24">
        <path d="M9 6l6 6-6 6" />
      </symbol>
      <symbol id="i-chevron-d" viewBox="0 0 24 24">
        <path d="M6 9l6 6 6-6" />
      </symbol>
      <symbol id="i-close" viewBox="0 0 24 24">
        <path d="M6 6l12 12M18 6L6 18" />
      </symbol>
      <symbol id="i-check" viewBox="0 0 24 24">
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </symbol>
      <symbol id="i-copy" viewBox="0 0 24 24">
        <rect x="9" y="9" width="11" height="11" rx="2" />
        <path d="M5 15V5a2 2 0 0 1 2-2h10" />
      </symbol>
      <symbol id="i-trash" viewBox="0 0 24 24">
        <path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 13h10l1-13M10 11v6M14 11v6" />
      </symbol>
      <symbol id="i-edit" viewBox="0 0 24 24">
        <path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" />
      </symbol>
      <symbol id="i-clock" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </symbol>
      <symbol id="i-key" viewBox="0 0 24 24">
        <circle cx="7.5" cy="16.5" r="4" />
        <path d="M10.5 13.5L21 3M15 7l3 3M12.5 9.5l2.5 2.5" />
      </symbol>
      <symbol id="i-alert" viewBox="0 0 24 24">
        <path d="M12 4l9 16H3L12 4z" />
        <path d="M12 10v4M12 17h.01" />
      </symbol>
      <symbol id="i-folder" viewBox="0 0 24 24">
        <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
      </symbol>
      <symbol id="i-info" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 11v5M12 7.5h.01" />
      </symbol>
      <symbol id="i-building" viewBox="0 0 24 24">
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <path d="M8 7h2M14 7h2M8 11h2M14 11h2M8 15h2M14 15h2M10 21v-3h4v3" />
      </symbol>
      <symbol id="i-bell" viewBox="0 0 24 24">
        <path d="M18 9a6 6 0 1 0-12 0c0 5-2 6-2 6h16s-2-1-2-6" />
        <path d="M10 20a2 2 0 0 0 4 0" />
      </symbol>
      <symbol id="i-award" viewBox="0 0 24 24">
        <circle cx="12" cy="9" r="5.5" />
        <path d="M8.5 13.5L7 21l5-2.5L17 21l-1.5-7.5" />
      </symbol>
      <symbol id="i-activity" viewBox="0 0 24 24">
        <path d="M3 12h4l2.5-7 5 14 2.5-7h4" />
      </symbol>
    </svg>

    <aside class="side" :aria-label="t('主导航')">
      <div class="side-brand">
        <div class="side-brand-mark">DS</div>
        <div class="side-brand-text">
          <div class="side-brand-name">DeepSeek Harness Plus</div>
          <div class="side-brand-sub">{{ t('管理控制台') }}</div>
        </div>
      </div>

      <button type="button" class="side-org" :title="t('当前组织')">
        <span class="side-org-mark">{{ orgName.slice(0, 1) }}</span>
        <span class="side-org-text">
          <span class="side-org-name">{{ orgName }}</span>
          <span class="side-org-sub">{{ t('私有化部署') }}</span>
        </span>
      </button>

      <nav class="side-nav">
        <div v-for="group in visibleGroups" :key="group.label" class="nav-group">
          <div class="nav-group-label">{{ t(group.label) }}</div>
          <RouterLink v-for="item in group.items" :key="item.to" :to="item.to" class="nav-link">
            <svg class="nav-icon"><use :href="`#${item.icon}`" /></svg>
            {{ t(item.label) }}
            <span v-if="item.to === '/plugins' && pendingPlugins > 0" class="nav-tag warn">
              {{ pendingPlugins }}
            </span>
          </RouterLink>
        </div>
      </nav>

      <div class="side-foot">
        <span class="side-avatar">{{ avatarInitial }}</span>
        <span class="side-user">
          <span class="side-user-name">{{ displayName }}</span>
          <span class="side-user-role">{{ roleLabel }}</span>
        </span>
        <button type="button" class="side-logout" :aria-label="t('修改密码')" :title="t('修改密码')" @click="openPassword">
          <svg><use href="#i-key" /></svg>
        </button>
        <button type="button" class="side-logout" :aria-label="t('退出登录')" :title="t('退出登录')" @click="signOut">
          <svg><use href="#i-logout" /></svg>
        </button>
      </div>
    </aside>

    <div class="side-backdrop" @click="sideOpen = false"></div>

    <div class="main">
      <header class="topbar">
        <button
          type="button"
          class="side-toggle"
          :aria-label="t('打开导航')"
          @click="sideOpen = !sideOpen"
        >
          <svg><use href="#i-menu" /></svg>
        </button>
        <div class="crumb">
          <span class="crumb-org">{{ orgName }}</span>
          <span class="crumb-sep" aria-hidden="true">/</span>
          <span class="crumb-current">{{ currentLabel }}</span>
        </div>

        <div ref="searchBox" class="topbar-search">
          <svg><use href="#i-search" /></svg>
          <input
            ref="searchInput"
            v-model="searchQuery"
            :placeholder="t('搜索成员、客户端、插件…')"
            :aria-label="t('全局搜索')"
            role="combobox"
            aria-autocomplete="list"
            aria-controls="admin-search-results"
            :aria-expanded="searchOpen"
            :aria-activedescendant="activeSearchIndex >= 0 ? `admin-search-hit-${activeSearchIndex}` : undefined"
            @input="runSearch"
            @focus="searchQuery.trim() !== '' && (searchOpen = true)"
            @keydown="onSearchKeydown"
          />
          <span class="kbd" aria-hidden="true">{{ shortcutLabel }}</span>
          <div v-if="searchOpen" id="admin-search-results" class="search-pop" role="listbox">
            <div v-if="searching" class="search-empty">{{ t('搜索中…') }}</div>
            <template v-else-if="hitGroups.length > 0">
              <div v-for="group in hitGroups" :key="group.label" class="search-group">
                <div class="search-group-label">{{ t(group.label) }}</div>
                <button
                  v-for="hit in group.items"
                  :id="`admin-search-hit-${flatHits.findIndex((entry) => entry.hit === hit)}`"
                  :key="`${group.label}:${hit.id}`"
                  type="button"
                  class="search-hit"
                  :class="{
                    active:
                      flatHits.findIndex((entry) => entry.hit === hit) === activeSearchIndex,
                  }"
                  role="option"
                  :aria-selected="
                    flatHits.findIndex((entry) => entry.hit === hit) === activeSearchIndex
                  "
                  @mousedown.prevent="selectHit(hit)"
                >
                  <span class="search-hit-title">{{ hit.title }}</span>
                  <span class="search-hit-sub">{{ hit.subtitle }}</span>
                </button>
              </div>
            </template>
            <div v-else class="search-empty">{{ t('没有匹配结果') }}</div>
          </div>
        </div>

        <button type="button" class="btn btn-ghost" :title="t('切换语言')" :aria-label="t('切换语言')" @click="toggleLocale">{{ locale === 'en' ? '中文' : 'EN' }}</button>
        <RouterLink
          to="/"
          class="btn btn-ghost topbar-home"
          :aria-label="t('返回首页')"
          :title="t('返回首页')"
        >
          <svg><use href="#i-home" /></svg>
          <span class="topbar-home-label">{{ t('返回首页') }}</span>
        </RouterLink>
        <span class="avatar topbar-avatar" :title="displayName">{{ avatarInitial }}</span>
      </header>

      <main class="content">
        <div class="content-inner">
          <RouterView />
        </div>

        <template v-if="passwordOpen">
          <div class="drawer-backdrop" @click="passwordOpen = false"></div>
          <aside class="drawer" role="dialog" aria-modal="true" :aria-label="t('修改密码')">
            <form class="drawer-form" @submit.prevent="submitPassword">
              <header class="drawer-head">
                <div>
                  <div class="drawer-title">{{ t('修改密码') }}</div>
                  <div class="drawer-sub">{{ t('修改后所有会话将失效，需要使用新密码重新登录。') }}</div>
                </div>
                <button type="button" class="modal-close" :aria-label="t('关闭')" @click="passwordOpen = false">×</button>
              </header>
              <div class="drawer-body">
                <div v-if="passwordError" class="alert alert-error" role="alert">{{ passwordError }}</div>
                <div class="field">
                  <label class="field-label" for="pwd-current">{{ t('当前密码') }}</label>
                  <input id="pwd-current" v-model="passwordForm.current" class="input" type="password" autocomplete="current-password" required>
                </div>
                <div class="field">
                  <label class="field-label" for="pwd-next">{{ t('新密码') }}</label>
                  <input id="pwd-next" v-model="passwordForm.next" class="input" type="password" autocomplete="new-password" required>
                </div>
                <div class="field">
                  <label class="field-label" for="pwd-confirm">{{ t('确认新密码') }}</label>
                  <input id="pwd-confirm" v-model="passwordForm.confirm" class="input" type="password" autocomplete="new-password" required>
                </div>
              </div>
              <footer class="drawer-foot">
                <span class="grow"></span>
                <button type="button" class="btn" @click="passwordOpen = false">{{ t('取消') }}</button>
                <button type="submit" class="btn btn-primary" :disabled="passwordBusy">
                  {{ passwordBusy ? t('提交中…') : t('修改密码') }}
                </button>
              </footer>
            </form>
          </aside>
        </template>
      </main>
    </div>
  </div>
</template>
