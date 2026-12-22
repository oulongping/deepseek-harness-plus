<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import DesktopDemo from '../components/DesktopDemo.vue'
import { markdownToText, renderMarkdown } from '../markdown'
import { currentClaims, getAccessToken, type IdTokenClaims } from '../oidc'
import {
  desktopUpdateDownloadUrl,
  fetchPublicDesktopUpdatePackages,
  fetchPublicPlugins,
  type PublicDesktopUpdatePackageRow,
  type PublicPluginRow,
} from '../api'

const features = [
  {
    icon: 'lock',
    tone: 'brand',
    title: '统一身份认证',
    text: 'OIDC 与 PKCE 授权，管理员、成员与审计角色分级管理，登录与授权全程可追踪。',
  },
  {
    icon: 'users',
    tone: 'teal',
    title: '组织与权限',
    text: '按部门与团队组织成员，自定义角色并限定数据范围，权限变更即时生效。',
  },
  {
    icon: 'monitor',
    tone: 'amber',
    title: '客户端与分发',
    text: '统一查看客户端策略、在线状态与版本分布，按批次推送更新和插件。',
  },
  {
    icon: 'sparkles',
    tone: 'violet',
    title: '模型与额度',
    text: '集中配置模型供应商，按成员或部门设置额度，实时核对用量与账单。',
  },
  {
    icon: 'shield',
    tone: 'green',
    title: '审计与合规',
    text: '记录关键管理操作、登录授权与导出行为，支持筛选与 CSV 导出留档。',
  },
  {
    icon: 'server',
    tone: 'slate',
    title: '私有化部署',
    text: 'Docker Compose 一键编排，账号、令牌与业务数据全部留在企业内网。',
  },
]

const chartBars = [42, 58, 48, 70, 62, 84, 76]
const year = new Date().getFullYear()

interface PlatformGroup {
  target: string
  versions: PublicDesktopUpdatePackageRow[]
}

const signedIn = ref(false)
const account = ref<IdTokenClaims | null>(null)
const consoleTarget = computed(() => (signedIn.value ? '/overview' : '/login'))
const accountName = computed(
  () =>
    (typeof account.value?.name === 'string' ? account.value.name : undefined) ??
    (typeof account.value?.preferred_username === 'string'
      ? account.value.preferred_username
      : undefined) ??
    '管理员',
)
const avatarInitial = computed(() => (accountName.value || 'A').slice(0, 1).toUpperCase())
const accountRole = computed(() => {
  const roles = Array.isArray(account.value?.roles) ? account.value.roles : []
  const labels: Record<string, string> = { ADMIN: '系统管理员', USER: '成员', AUDITOR: '审计员' }
  if (roles.includes('ADMIN')) return '系统管理员'
  if (roles.includes('AUDITOR')) return '审计员'
  if (roles.length > 0) return roles.map((role) => labels[role] ?? role).join(' · ')
  return typeof account.value?.preferred_username === 'string'
    ? `@${account.value.preferred_username}`
    : '管理员'
})

const packages = ref<PublicDesktopUpdatePackageRow[]>([])
const packagesLoading = ref(true)
const packagesError = ref('')
const selectedTarget = ref('')
const currentPlatform = ref('')
const plugins = ref<PublicPluginRow[]>([])
const pluginsLoading = ref(true)
const pluginsError = ref('')
const pluginPageSize = 9
const visiblePluginCount = ref(pluginPageSize)
const selectedPlugin = ref<PublicPluginRow | null>(null)
const failedIcons = ref<string[]>([])

const visiblePlugins = computed<PublicPluginRow[]>(() =>
  plugins.value.slice(0, visiblePluginCount.value),
)

const pluginsScrollable = computed<boolean>(() => plugins.value.length > pluginPageSize)
const hasMorePlugins = computed<boolean>(() => visiblePluginCount.value < plugins.value.length)

function onPluginScroll(event: Event): void {
  const container = event.target
  if (!(container instanceof HTMLElement) || !hasMorePlugins.value) return
  if (container.scrollTop + container.clientHeight >= container.scrollHeight - 80) {
    visiblePluginCount.value = Math.min(
      visiblePluginCount.value + pluginPageSize,
      plugins.value.length,
    )
  }
}

const platformGroups = computed<PlatformGroup[]>(() => {
  const byTarget = new Map<string, PublicDesktopUpdatePackageRow[]>()
  for (const pkg of packages.value) {
    const versions = byTarget.get(pkg.target)
    if (versions) versions.push(pkg)
    else byTarget.set(pkg.target, [pkg])
  }
  return [...byTarget.entries()].map(([target, versions]) => ({
    target,
    versions: [...versions].sort(
      (left, right) => new Date(right.uploadedAt).getTime() - new Date(left.uploadedAt).getTime(),
    ),
  }))
})

const selectedPlatformGroup = computed<PlatformGroup | null>(
  () => platformGroups.value.find((group) => group.target === selectedTarget.value) ?? null,
)

const currentTarget = computed<string>(() => {
  const platform = currentPlatform.value
  if (!platform) return ''
  const matches = platformGroups.value.filter((group) => group.target.startsWith(platform))
  if (matches.length === 0) return ''
  if (platform === 'mac') {
    return (matches.find((group) => group.target === 'mac-arm64') ?? matches[0]!).target
  }
  return matches[0]!.target
})

function isCurrentTarget(target: string): boolean {
  return currentTarget.value === target
}

function detectPlatform(): string {
  const agent = navigator.userAgent.toLowerCase()
  if (agent.includes('windows')) return 'win'
  if (agent.includes('macintosh') || agent.includes('mac os')) return 'mac'
  if (agent.includes('linux')) return 'linux'
  return ''
}

async function loadPackages(): Promise<void> {
  packagesLoading.value = true
  packagesError.value = ''
  try {
    packages.value = await fetchPublicDesktopUpdatePackages()
  } catch (failure) {
    packagesError.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    packagesLoading.value = false
  }
}

async function loadPlugins(): Promise<void> {
  pluginsLoading.value = true
  pluginsError.value = ''
  visiblePluginCount.value = pluginPageSize
  try {
    plugins.value = await fetchPublicPlugins()
  } catch (failure) {
    pluginsError.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    pluginsLoading.value = false
  }
}

onMounted(() => {
  currentPlatform.value = detectPlatform()
  void loadPackages()
  void loadPlugins()
  getAccessToken()
    .then((token) => {
      signedIn.value = token !== null
      account.value = token !== null ? currentClaims() : null
    })
    .catch(() => {
      signedIn.value = false
      account.value = null
    })
})

function targetLabel(target: string): string {
  if (target === 'win-x64') return 'Windows · x64'
  if (target === 'mac-arm64') return 'macOS · arm64'
  if (target === 'mac-x64') return 'macOS · x64'
  if (target === 'linux-x64') return 'Linux · x64'
  return target
}

function targetFamily(target: string): string {
  if (target.startsWith('win')) return 'win'
  if (target.startsWith('mac')) return 'mac'
  if (target.startsWith('linux')) return 'linux'
  return 'other'
}

function targetSystemRequirement(pkg: PublicDesktopUpdatePackageRow): string {
  return (pkg.supportedSystems ?? []).join(' · ')
}

function targetPlatformName(target: string): string {
  if (target.startsWith('win')) return 'Windows'
  if (target.startsWith('mac')) return 'macOS'
  if (target.startsWith('linux')) return 'Linux'
  return target
}

function targetArchLabel(target: string): string {
  if (target === 'mac-arm64') return 'Apple 芯片 · arm64'
  if (target === 'mac-x64') return 'Intel 芯片 · x64'
  if (target === 'win-x64' || target === 'linux-x64') return 'x64'
  return target
}

function targetIcon(target: string): string {
  if (target.startsWith('win')) return 'windows'
  if (target.startsWith('mac')) return 'apple'
  if (target.startsWith('linux')) return 'linux'
  return 'monitor'
}

function channelLabel(channel: string): string {
  const value = channel.trim().toLowerCase()
  if (value === 'stable') return '稳定版'
  if (value === 'beta') return '测试版'
  return channel || '稳定版'
}

function formatSize(size: number): string {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  if (size < 1024 * 1024 * 1024) return `${(size / 1024 / 1024).toFixed(1)} MB`
  return `${(size / 1024 / 1024 / 1024).toFixed(2)} GB`
}

function formatDay(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short' }).format(date)
}

function distributionLabel(distribution: string): string {
  if (distribution === 'REQUIRED') return '必装'
  if (distribution === 'RECOMMENDED') return '推荐'
  return '可选'
}

function pluginTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    PLUGIN: '插件',
    MCP: 'MCP',
    SKILL: 'Skill',
    CONNECTOR: '连接器',
    EXPERT_APP: '专家应用',
    OTHER: '其他',
  }
  return labels[type] ?? type
}

function pluginTags(plugin: PublicPluginRow): string[] {
  return (plugin.tags ?? '')
    .split(/[,，]/)
    .map((tag) => tag.trim())
    .filter(Boolean)
}

function pluginIconUrl(plugin: PublicPluginRow): string {
  const value = plugin.icon?.trim() ?? ''
  return /^https?:\/\//i.test(value) && !failedIcons.value.includes(value) ? value : ''
}

function failIcon(plugin: PublicPluginRow): void {
  const value = plugin.icon?.trim() ?? ''
  if (value && !failedIcons.value.includes(value)) {
    failedIcons.value = [...failedIcons.value, value]
  }
}

function pluginIconText(plugin: PublicPluginRow): string {
  const icon = plugin.icon?.trim() ?? ''
  if (icon && !/^https?:\/\//i.test(icon)) return icon.slice(0, 3).toUpperCase()
  const title = (plugin.title || plugin.name.split('/').pop() || plugin.name).trim()
  const words = title.split(/[\s._-]+/).filter(Boolean)
  if (words.length > 1) {
    return words
      .slice(0, 2)
      .map((word) => word[0])
      .join('')
      .toUpperCase()
  }
  return Array.from(title).slice(0, 2).join('').toUpperCase()
}

function pluginTone(plugin: PublicPluginRow): number {
  let hash = 0
  for (const character of plugin.name) {
    hash = (hash * 31 + (character.codePointAt(0) ?? 0)) % 6
  }
  return hash
}
</script>

<template>
  <div class="home">
    <svg class="home-symbols" width="0" height="0" aria-hidden="true">
      <symbol id="hl-arrow" viewBox="0 0 24 24">
        <path d="M5 12h14M13 6l6 6-6 6" />
      </symbol>
      <symbol id="hl-arrow-down" viewBox="0 0 24 24">
        <path d="M12 5v14M6 13l6 6 6-6" />
      </symbol>
      <symbol id="hl-lock" viewBox="0 0 24 24">
        <rect x="5" y="10" width="14" height="10" rx="2.2" />
        <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v2" />
      </symbol>
      <symbol id="hl-users" viewBox="0 0 24 24">
        <circle cx="9" cy="8" r="3.4" />
        <path d="M3 20c.5-3.4 2.7-5.2 6-5.2s5.5 1.8 6 5.2" />
        <path d="M16.2 5.1a3.2 3.2 0 0 1 0 6.1M17.6 15.1c2 .6 3.2 2.3 3.6 4.9" />
      </symbol>
      <symbol id="hl-monitor" viewBox="0 0 24 24">
        <rect x="3" y="4" width="18" height="12" rx="2.2" />
        <path d="M8.5 20h7M12 16v4" />
      </symbol>
      <symbol id="hl-sparkles" viewBox="0 0 24 24">
        <path d="M11 3.5l1.7 4.8 4.8 1.7-4.8 1.7L11 16.5l-1.7-4.8L4.5 10l4.8-1.7L11 3.5z" />
        <path d="M18.5 14.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2z" />
      </symbol>
      <symbol id="hl-shield" viewBox="0 0 24 24">
        <path d="M12 3l7.5 3v5.4c0 4.4-2.9 7.9-7.5 9.6-4.6-1.7-7.5-5.2-7.5-9.6V6L12 3z" />
        <path d="M9 12.2l2.1 2.1L15.2 10" />
      </symbol>
      <symbol id="hl-server" viewBox="0 0 24 24">
        <rect x="3" y="4" width="18" height="7" rx="2.2" />
        <rect x="3" y="13" width="18" height="7" rx="2.2" />
        <path d="M7 7.5h.01M7 16.5h.01M11 7.5h4M11 16.5h4" />
      </symbol>
      <symbol id="hl-check" viewBox="0 0 24 24">
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </symbol>
      <symbol id="hl-play" viewBox="0 0 24 24">
        <path d="M8 5.5l11 6.5-11 6.5z" />
      </symbol>
      <symbol id="hl-apple" viewBox="0 0 24 24">
        <path
          fill="currentColor"
          stroke="none"
          d="M16.7 12.6c0-2.2 1.8-3.3 1.9-3.4-1-1.5-2.6-1.7-3.2-1.7-1.4-.1-2.7.8-3.4.8-.7 0-1.8-.8-3-.8-1.5 0-2.9.9-3.7 2.3-1.6 2.7-.4 6.8 1.1 9 .7 1.1 1.6 2.3 2.8 2.3 1.1 0 1.5-.7 2.9-.7 1.3 0 1.7.7 2.9.7 1.2 0 2-1.1 2.7-2.2.8-1.2 1.2-2.4 1.2-2.5-.1 0-2.3-.9-2.3-3.5z"
        />
        <path
          fill="currentColor"
          stroke="none"
          d="M14.6 5.9c.6-.7 1-1.7.9-2.7-.9 0-2 .6-2.6 1.3-.6.7-1.1 1.7-.9 2.7 1 .1 2-.6 2.6-1.3z"
        />
      </symbol>
      <symbol id="hl-windows" viewBox="0 0 24 24">
        <path
          fill="currentColor"
          stroke="none"
          d="M3 5.4l7.6-1.1v7.3H3V5.4zm8.8-1.3L21 2.8v8.8h-9.2V4.1zM3 12.8h7.6V20L3 18.9v-6.1zm8.8 0H21v8.8l-9.2-1.3v-7.5z"
        />
      </symbol>
      <symbol id="hl-linux" viewBox="0 0 24 24">
        <path
          fill="currentColor"
          stroke="none"
          d="M12 2.8c-2 0-3.4 1.6-3.4 3.6 0 1 .3 1.8.8 2.5-1.5.9-2.5 2.8-3 5-.4 1.9-1.4 2.6-1.4 3.9 0 1.1.9 1.6 2 1.4 1.2-.2 2.1-.8 3-.8h4c.9 0 1.8.6 3 .8 1.1.2 2-.3 2-1.4 0-1.3-1-2-1.4-3.9-.5-2.2-1.5-4.1-3-5 .5-.7.8-1.5.8-2.5 0-2-1.4-3.6-3.4-3.6z"
        />
      </symbol>
    </svg>

    <header class="home-header">
      <div class="home-shell header-inner">
        <RouterLink to="/" class="home-brand" aria-label="DeepSeek Harness 首页">
          <span class="brand-logo">DS</span>
          <span class="brand-copy">
            <strong>DeepSeek Harness</strong>
            <small>企业管理控制台</small>
          </span>
        </RouterLink>

        <nav class="home-nav" aria-label="页面导航">
          <a href="#demo">产品演示</a>
          <a href="#downloads">安装包下载</a>
          <a href="#plugins">企业插件</a>
          <a href="#capabilities">核心能力</a>
          <a href="#workflow">工作方式</a>
        </nav>

        <RouterLink
          v-if="signedIn"
          :to="consoleTarget"
          class="header-account"
          :title="`${accountName} · 进入管理控制台`"
        >
          <span class="header-account-avatar">{{ avatarInitial }}</span>
          <span class="header-account-text">
            <strong>{{ accountName }}</strong>
            <small>{{ accountRole }}</small>
          </span>
          <svg aria-hidden="true"><use href="#hl-arrow" /></svg>
        </RouterLink>
        <RouterLink v-else to="/login" class="header-login">
          登录
          <svg aria-hidden="true"><use href="#hl-arrow" /></svg>
        </RouterLink>
      </div>
    </header>

    <main>
      <section class="hero">
        <div class="home-shell hero-grid">
          <div class="hero-copy">
            <span class="hero-eyebrow">
              <span class="eyebrow-dot" aria-hidden="true"></span>
              企业管理控制台 · 私有化部署
            </span>
            <h1>让 DeepSeek Harness<br /><span>在企业内安心运转。</span></h1>
            <p class="hero-lead">
              统一管理组织成员、身份认证、客户端分发与模型额度，让企业 AI 工作空间可控、可审计、可持续。
            </p>
            <div class="hero-actions">
              <RouterLink :to="consoleTarget" class="hero-login">
                {{ signedIn ? '进入管理控制台' : '登录管理控制台' }}
                <svg aria-hidden="true"><use href="#hl-arrow" /></svg>
              </RouterLink>
              <a href="#downloads" class="hero-more">
                下载安装包
                <svg aria-hidden="true"><use href="#hl-arrow-down" /></svg>
              </a>
              <a href="#demo" class="hero-more">
                观看产品演示
                <svg class="hero-play-icon" aria-hidden="true"><use href="#hl-play" /></svg>
              </a>
            </div>
            <ul class="hero-trust">
              <li>
                <svg aria-hidden="true"><use href="#hl-check" /></svg>
                OIDC + PKCE
              </li>
              <li>
                <svg aria-hidden="true"><use href="#hl-check" /></svg>
                私有化部署
              </li>
              <li>
                <svg aria-hidden="true"><use href="#hl-check" /></svg>
                全链路审计
              </li>
              <li>
                <svg aria-hidden="true"><use href="#hl-check" /></svg>
                按部门治理额度
              </li>
            </ul>
          </div>

          <div class="hero-visual" aria-hidden="true">
            <div class="console-window">
              <div class="console-bar">
                <span class="console-dots"><i></i><i></i><i></i></span>
                <span class="console-address">admin.console / overview</span>
              </div>
              <div class="console-body">
                <aside class="console-side">
                  <div class="mini-brand">
                    <span class="mini-logo">DS</span>
                    控制台
                  </div>
                  <div class="mini-nav-item active">概览</div>
                  <div class="mini-nav-item">组织</div>
                  <div class="mini-nav-item">用户</div>
                  <div class="mini-nav-item">客户端</div>
                  <div class="mini-nav-item">模型</div>
                  <div class="mini-nav-item">额度</div>
                </aside>
                <div class="console-main">
                  <div class="mini-head">
                    <strong>企业概览</strong>
                    <span class="mini-status"><i></i>运行正常</span>
                  </div>
                  <div class="mini-stats">
                    <div>
                      <small>成员</small>
                      <b>128</b>
                    </div>
                    <div>
                      <small>在线客户端</small>
                      <b>96</b>
                    </div>
                    <div>
                      <small>本月用量</small>
                      <b>4.2M</b>
                    </div>
                  </div>
                  <div class="mini-chart">
                    <div class="mini-chart-head">
                      <span>近 7 天用量</span>
                      <em>+18%</em>
                    </div>
                    <div class="mini-bars">
                      <span
                        v-for="(height, index) in chartBars"
                        :key="index"
                        class="mini-bar"
                        :style="{ height: `${height}%` }"
                      ></span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div class="float-card float-auth">
              <span class="float-icon"><svg><use href="#hl-lock" /></svg></span>
              <span class="float-copy">
                <strong>统一认证</strong>
                <small>OIDC + PKCE</small>
              </span>
            </div>
            <div class="float-card float-policy">
              <span class="float-icon ok"><svg><use href="#hl-check" /></svg></span>
              <span class="float-copy">
                <strong>策略已生效</strong>
                <small>96 台客户端在线</small>
              </span>
            </div>
          </div>
        </div>
      </section>

      <section id="demo" class="home-section">
        <div class="home-shell">
          <div class="section-head">
            <span class="section-kicker">产品演示</span>
            <h2>半分钟看懂桌面端工作流</h2>
            <p>
              从企业统一登录、自然语言发起任务，到工具审批与报告生成，一段模拟演示带你走完 DeepSeek Harness Plus 桌面端的典型工作流。
            </p>
          </div>
          <DesktopDemo />
        </div>
      </section>

      <section id="downloads" class="home-section">
        <div class="home-shell">
          <div class="section-head">
            <span class="section-kicker">安装包下载</span>
            <h2>下载桌面端安装包</h2>
            <p>选择适合你设备的平台安装包，已自动标记当前设备；安装后使用企业账号统一登录并自动获取策略与插件。</p>
          </div>
          <div v-if="packagesLoading" class="home-state" role="status">
            <span class="home-spinner" aria-hidden="true"></span>
            正在获取安装包…
          </div>
          <div v-else-if="packagesError" class="home-state home-state-error" role="alert">
            <span>{{ packagesError }}</span>
            <button type="button" class="home-retry" @click="loadPackages">重试</button>
          </div>
          <div v-else-if="packages.length === 0" class="home-state">
            暂未发布安装包，请联系组织管理员。
          </div>
          <div v-else class="download-grid">
            <article
              v-for="group in platformGroups"
              :key="group.target"
              class="download-tile"
              :class="[`family-${targetFamily(group.target)}`, { current: isCurrentTarget(group.target) }]"
            >
              <header class="download-tile-head">
                <span class="download-platform-icon" aria-hidden="true">
                  <svg><use :href="`#hl-${targetIcon(group.target)}`" /></svg>
                </span>
                <span class="download-tile-title">
                  <strong>{{ targetPlatformName(group.target) }}</strong>
                  <small>{{ targetArchLabel(group.target) }}</small>
                </span>
                <span v-if="isCurrentTarget(group.target)" class="download-current">当前设备</span>
              </header>

              <div class="download-tile-badges">
                <span class="download-version-pill">v{{ group.versions[0]!.version }}</span>
                <span class="download-channel-pill">{{ channelLabel(group.versions[0]!.channel) }}</span>
              </div>

              <div
                class="download-requirement"
                :class="{ 'is-muted': targetSystemRequirement(group.versions[0]!) === '' }"
              >
                <span class="download-requirement-label">系统要求</span>
                <span class="download-requirement-value">
                  {{ targetSystemRequirement(group.versions[0]!) || '未注明' }}
                </span>
              </div>

              <div class="download-tile-meta">
                <span>{{ formatSize(group.versions[0]!.size) }}</span>
                <span aria-hidden="true">·</span>
                <span>{{ formatDay(group.versions[0]!.uploadedAt) }}</span>
              </div>

              <div class="download-tile-actions">
                <a
                  class="download-primary"
                  :href="desktopUpdateDownloadUrl(group.versions[0]!.downloadUrl)"
                  :download="group.versions[0]!.filename"
                  :aria-label="`下载 ${targetLabel(group.target)} v${group.versions[0]!.version}`"
                >
                  <svg aria-hidden="true"><use href="#hl-arrow-down" /></svg>
                  下载安装包
                </a>
                <button
                  v-if="group.versions.length > 1"
                  type="button"
                  class="download-more"
                  @click="selectedTarget = group.target"
                >
                  更多版本
                  <span>{{ group.versions.length }}</span>
                </button>
              </div>
            </article>
          </div>
        </div>
      </section>

      <section id="plugins" class="home-section">
        <div class="home-shell">
          <div class="section-head">
            <span class="section-kicker">企业插件</span>
            <h2>已上架的插件</h2>
            <p>管理员审核通过的企业插件，向下滚动可继续加载，点击卡片可查看详细介绍。</p>
          </div>
          <div v-if="pluginsLoading" class="home-state" role="status">
            <span class="home-spinner" aria-hidden="true"></span>
            正在获取插件…
          </div>
          <div v-else-if="pluginsError" class="home-state home-state-error" role="alert">
            <span>{{ pluginsError }}</span>
            <button type="button" class="home-retry" @click="loadPlugins">重试</button>
          </div>
          <div v-else-if="plugins.length === 0" class="home-state">
            暂未上架插件，管理员可在控制台插件市场中发布。
          </div>
          <div
            v-else
            class="home-plugin-scroll"
            :class="{ scrollable: pluginsScrollable }"
            @scroll.passive="onPluginScroll"
          >
            <div class="home-plugin-grid">
              <button
                v-for="plugin in visiblePlugins"
                :key="plugin.id"
                type="button"
                class="home-plugin-card"
                @click="selectedPlugin = plugin"
              >
              <span class="home-plugin-icon" :class="`tone-${pluginTone(plugin)}`" aria-hidden="true">
                <img
                  v-if="pluginIconUrl(plugin)"
                  :src="pluginIconUrl(plugin)"
                  alt=""
                  @error="failIcon(plugin)"
                />
                <template v-else>{{ pluginIconText(plugin) }}</template>
              </span>
                <span class="home-plugin-body">
                  <span class="home-plugin-head">
                    <strong>{{ plugin.title || plugin.name }}</strong>
                    <span class="home-plugin-version">v{{ plugin.version }}</span>
                  </span>
                  <span class="home-plugin-name">{{ plugin.name }}</span>
                  <span class="home-plugin-desc">{{ markdownToText(plugin.description) || '暂无说明' }}</span>
                  <span class="home-plugin-tags">
                    <span class="home-tag type-tag" :data-type="plugin.type">{{ pluginTypeLabel(plugin.type) }}</span>
                    <span class="home-tag" :class="{ amber: plugin.distribution === 'REQUIRED' }">
                      {{ distributionLabel(plugin.distribution) }}
                    </span>
                    <span v-for="tag in pluginTags(plugin)" :key="tag" class="home-tag">{{ tag }}</span>
                  </span>
                </span>
              </button>
            </div>
            <div v-if="hasMorePlugins" class="home-plugin-more">向下滚动加载更多…</div>
            <div v-else-if="pluginsScrollable" class="home-plugin-more">
              已显示全部 {{ plugins.length }} 个插件
            </div>
          </div>
        </div>
      </section>

      <section id="capabilities" class="home-section">
        <div class="home-shell">
          <div class="section-head">
            <span class="section-kicker">核心能力</span>
            <h2>从身份到用量，一处掌控</h2>
            <p>覆盖企业 AI 工作空间的日常管理链路，减少分散工具带来的重复配置与盲区。</p>
          </div>
          <div class="feature-grid">
            <article
              v-for="feature in features"
              :key="feature.title"
              class="feature-card"
              :class="`tone-${feature.tone}`"
            >
              <span class="feature-icon">
                <svg aria-hidden="true"><use :href="`#hl-${feature.icon}`" /></svg>
              </span>
              <h3>{{ feature.title }}</h3>
              <p>{{ feature.text }}</p>
            </article>
          </div>
        </div>
      </section>

      <section id="workflow" class="home-section workflow-section">
        <div class="home-shell">
          <div class="workflow-panel">
            <div class="workflow-copy">
              <span class="section-kicker">工作方式</span>
              <h2>一个控制面，连接认证、终端与用量</h2>
              <p>
                管理员在控制台完成配置，认证服务签发令牌，DSH Host 与客户端按策略运行，行为与用量沉淀为可查记录。
              </p>
              <RouterLink :to="consoleTarget" class="workflow-link">
                进入管理控制台
                <svg aria-hidden="true"><use href="#hl-arrow" /></svg>
              </RouterLink>
            </div>
            <ol class="workflow-steps">
              <li>
                <span class="step-index">01</span>
                <div>
                  <strong>身份核验</strong>
                  <p>OIDC + PKCE 完成登录，账号与实例一对一绑定。</p>
                </div>
              </li>
              <li>
                <span class="step-index">02</span>
                <div>
                  <strong>终端受控</strong>
                  <p>客户端策略、版本更新与插件分发统一管理。</p>
                </div>
              </li>
              <li>
                <span class="step-index">03</span>
                <div>
                  <strong>用量可管</strong>
                  <p>模型配置与成员、部门额度联动，用量账单实时核对。</p>
                </div>
              </li>
            </ol>
          </div>
        </div>
      </section>

      <section class="home-cta">
        <div class="home-shell">
          <div class="cta-card">
            <div>
              <span class="section-kicker">开始管理</span>
              <h2>登录管理控制台，开始配置你的工作空间</h2>
              <p>使用组织管理员分配的账号，通过统一身份认证进入。</p>
            </div>
            <RouterLink :to="consoleTarget" class="cta-button">
              {{ signedIn ? '进入管理控制台' : '登录管理控制台' }}
              <svg aria-hidden="true"><use href="#hl-arrow" /></svg>
            </RouterLink>
          </div>
        </div>
      </section>
    </main>

    <div v-if="selectedPlugin" class="modal-backdrop" @click.self="selectedPlugin = null">
      <div
        class="modal modal-lg plugin-modal"
        role="dialog"
        aria-modal="true"
        :aria-label="selectedPlugin.title || selectedPlugin.name"
      >
        <header class="modal-header">
          <div class="plugin-modal-head">
            <span
              class="home-plugin-icon"
              :class="`tone-${pluginTone(selectedPlugin)}`"
              aria-hidden="true"
            >
              <img
                v-if="pluginIconUrl(selectedPlugin)"
                :src="pluginIconUrl(selectedPlugin)"
                alt=""
                @error="failIcon(selectedPlugin)"
              />
              <template v-else>{{ pluginIconText(selectedPlugin) }}</template>
            </span>
            <div>
              <h2>{{ selectedPlugin.title || selectedPlugin.name }}</h2>
              <p class="modal-subtitle">{{ selectedPlugin.name }} · v{{ selectedPlugin.version }}</p>
            </div>
          </div>
          <button type="button" class="modal-close" aria-label="关闭" @click="selectedPlugin = null">×</button>
        </header>
        <div class="modal-body">
          <div
            v-if="selectedPlugin.description"
            class="plugin-modal-desc"
            v-html="renderMarkdown(selectedPlugin.description)"
          ></div>
          <div
            v-if="selectedPlugin.detail"
            class="plugin-detail-doc"
            v-html="renderMarkdown(selectedPlugin.detail)"
          ></div>
          <p v-else class="plugin-detail-empty">该插件暂无详细说明。</p>
          <div class="home-plugin-tags">
            <span class="home-tag type-tag" :data-type="selectedPlugin.type">{{ pluginTypeLabel(selectedPlugin.type) }}</span>
            <span class="home-tag" :class="{ amber: selectedPlugin.distribution === 'REQUIRED' }">
              {{ distributionLabel(selectedPlugin.distribution) }}
            </span>
            <span class="home-tag">{{ selectedPlugin.visibility === 'ALL' ? '全部组织' : selectedPlugin.visibility }}</span>
            <span v-for="tag in pluginTags(selectedPlugin)" :key="tag" class="home-tag">{{ tag }}</span>
          </div>
        </div>
        <footer class="modal-footer">
          <span class="plugin-modal-meta">
            已安装 {{ selectedPlugin.installs }} 台 · 下载 {{ selectedPlugin.downloads }} 次 · 调用 {{ selectedPlugin.calls }} 次 · 更新于 {{ formatDay(selectedPlugin.updatedAt) }}
          </span>
          <button type="button" class="home-retry" @click="selectedPlugin = null">关闭</button>
        </footer>
      </div>
    </div>

    <div v-if="selectedPlatformGroup" class="modal-backdrop" @click.self="selectedTarget = ''">
      <div
        class="modal modal-lg package-modal"
        role="dialog"
        aria-modal="true"
        :aria-label="`${targetLabel(selectedPlatformGroup.target)} 全部版本`"
      >
        <header class="modal-header">
          <div>
            <h2>{{ targetLabel(selectedPlatformGroup.target) }} 全部版本</h2>
            <p class="modal-subtitle">
              共 {{ selectedPlatformGroup.versions.length }} 个安装包，按上传时间从新到旧排列。
            </p>
          </div>
          <button type="button" class="modal-close" aria-label="关闭" @click="selectedTarget = ''">×</button>
        </header>
        <div class="modal-body">
          <ul class="package-version-list">
            <li v-for="pkg in selectedPlatformGroup.versions" :key="pkg.id" class="package-version-row">
              <div class="package-version-copy">
                <div class="download-head">
                  <strong>v{{ pkg.version }}</strong>
                  <span class="download-version">{{ channelLabel(pkg.channel) }}</span>
                </div>
                <p class="download-file" :title="pkg.filename">{{ pkg.filename }}</p>
                <div class="download-meta">
                  <span>{{ formatSize(pkg.size) }}</span>
                  <span>{{ formatDay(pkg.uploadedAt) }}</span>
                  <span v-if="pkg.supportedSystems?.length">
                    支持 {{ pkg.supportedSystems.join(' / ') }}
                  </span>
                </div>
              </div>
              <a
                class="download-button"
                :href="desktopUpdateDownloadUrl(pkg.downloadUrl)"
                :download="pkg.filename"
              >
                下载
                <svg aria-hidden="true"><use href="#hl-arrow-down" /></svg>
              </a>
            </li>
          </ul>
        </div>
        <footer class="modal-footer">
          <button type="button" class="home-retry" @click="selectedTarget = ''">关闭</button>
        </footer>
      </div>
    </div>

    <footer class="home-footer">
      <div class="home-shell footer-inner">
        <span class="footer-brand">
          <span class="footer-mark">DS</span>
          DeepSeek Harness 企业管理控制台
        </span>
        <span>私有化部署 · 统一身份 · 可审计</span>
        <span>© {{ year }} DeepSeek Harness</span>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.home {
  min-height: 100vh;
  overflow-x: clip;
  background: var(--canvas);
}

.home-symbols {
  position: absolute;
}

.home-shell {
  width: min(1160px, calc(100% - 48px));
  margin: 0 auto;
}

.home a {
  text-decoration: none;
}

#demo,
#downloads,
#plugins,
#capabilities,
#workflow {
  scroll-margin-top: 88px;
}

.home-header {
  position: sticky;
  top: 0;
  z-index: 20;
  background: rgba(247, 247, 244, 0.84);
  border-bottom: 1px solid rgba(232, 231, 226, 0.8);
  backdrop-filter: blur(16px) saturate(1.4);
}

.header-inner {
  display: flex;
  align-items: center;
  gap: 24px;
  height: 68px;
}

.home-brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  flex: 0 0 auto;
  color: var(--ink);
}

.brand-logo {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 9px;
  background: #18181b;
  color: #fff;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.02em;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
}

.brand-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.15;
}

.brand-copy strong {
  font-size: 13.5px;
  font-weight: 650;
  letter-spacing: -0.01em;
}

.brand-copy small {
  margin-top: 2px;
  color: var(--ink-3);
  font-size: 10.5px;
}

.home-nav {
  display: flex;
  align-items: center;
  gap: 28px;
  margin-left: auto;
}

.home-nav a {
  color: var(--ink-2);
  font-size: 13px;
  font-weight: 500;
  transition: color 0.14s ease;
}

.home-nav a:hover {
  color: var(--brand-ink);
}

.header-login {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  flex: 0 0 auto;
  height: 36px;
  padding: 0 15px;
  border: 1px solid var(--brand);
  border-radius: 9px;
  background: var(--brand);
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(42, 63, 196, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.18);
  transition: background 0.14s ease, border-color 0.14s ease, transform 0.14s ease;
}

.header-account {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex: 0 0 auto;
  height: 40px;
  padding: 0 12px 0 6px;
  border: 1px solid var(--line);
  border-radius: 11px;
  background: var(--surface);
  color: var(--ink);
  box-shadow: var(--shadow-sm);
  transition: border-color 0.14s ease, box-shadow 0.14s ease;
}

.header-account:hover {
  border-color: var(--brand-line);
  box-shadow: var(--shadow-md);
}

.header-account-avatar {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: var(--brand-soft);
  color: var(--brand-ink);
  font-size: 11px;
  font-weight: 600;
}

.header-account-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.2;
  text-align: left;
}

.header-account-text strong {
  max-width: 140px;
  overflow: hidden;
  font-size: 12.5px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.header-account-text small {
  margin-top: 2px;
  color: var(--ink-3);
  font-size: 10.5px;
}

.header-login svg,
.header-account svg,
.hero-login svg,
.hero-more svg,
.workflow-link svg,
.cta-button svg {
  width: 15px;
  height: 15px;
  flex: 0 0 auto;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.header-login:hover {
  background: var(--brand-hover);
  border-color: var(--brand-hover);
  transform: translateY(-1px);
}

.hero {
  position: relative;
  overflow: hidden;
  padding: 84px 0 96px;
}

.hero::before {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(720px 420px at 82% 18%, rgba(77, 107, 254, 0.16), transparent 66%),
    radial-gradient(520px 320px at 8% 92%, rgba(14, 165, 164, 0.08), transparent 70%);
  content: '';
  pointer-events: none;
}

.hero-grid {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1.03fr) minmax(0, 0.97fr);
  align-items: center;
  gap: 56px;
}

.hero-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 30px;
  padding: 0 12px;
  border: 1px solid var(--brand-line);
  border-radius: var(--r-pill);
  background: var(--brand-soft);
  color: var(--brand-ink);
  font-size: 12px;
  font-weight: 500;
}

.eyebrow-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--brand);
  box-shadow: 0 0 0 3px rgba(77, 107, 254, 0.12);
}

.hero h1 {
  margin-top: 22px;
  font-size: clamp(36px, 5vw, 58px);
  font-weight: 600;
  line-height: 1.12;
  letter-spacing: -0.035em;
}

.hero h1 span {
  color: var(--brand);
}

.hero-lead {
  max-width: 56ch;
  margin-top: 22px;
  color: var(--ink-2);
  font-size: 16px;
  line-height: 1.8;
}

.hero-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 30px;
}

.hero-login {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 46px;
  padding: 0 20px;
  border: 1px solid var(--brand);
  border-radius: 12px;
  background: var(--brand);
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  box-shadow: 0 10px 22px -12px rgba(77, 107, 254, 0.75);
  transition: background 0.14s ease, border-color 0.14s ease, transform 0.14s ease;
}

.hero-login:hover {
  background: var(--brand-hover);
  border-color: var(--brand-hover);
  transform: translateY(-1px);
}

.hero-more {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 46px;
  padding: 0 16px;
  border-radius: 12px;
  color: var(--ink);
  font-size: 14px;
  font-weight: 500;
  transition: background 0.14s ease, color 0.14s ease;
}

.hero-more:hover {
  background: var(--surface);
  color: var(--brand-ink);
}

.hero-more .hero-play-icon {
  fill: currentColor;
  stroke: none;
}

.hero-trust {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 20px;
  margin: 32px 0 0;
  padding: 0;
  list-style: none;
}

.hero-trust li {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: var(--ink-2);
  font-size: 12.5px;
}

.hero-trust svg {
  width: 15px;
  height: 15px;
  padding: 2px;
  border-radius: 50%;
  background: var(--brand-soft);
  fill: none;
  stroke: var(--brand);
  stroke-width: 2.2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.hero-visual {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 0;
  min-height: 430px;
}

.console-window {
  width: min(100%, 520px);
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 18px;
  background: var(--surface);
  box-shadow: var(--shadow-lg);
}

.console-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  height: 38px;
  padding: 0 14px;
  border-bottom: 1px solid var(--line);
  background: var(--surface-2);
}

.console-dots {
  display: inline-flex;
  gap: 5px;
}

.console-dots i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--line-3);
}

.console-address {
  flex: 1 1 auto;
  min-width: 0;
  padding: 3px 10px;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--surface);
  color: var(--ink-3);
  font-family: var(--font-mono);
  font-size: 9.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.console-body {
  display: grid;
  grid-template-columns: 112px minmax(0, 1fr);
  min-height: 306px;
}

.console-side {
  padding: 14px 9px;
  border-right: 1px solid var(--line);
  background: #fbfbf9;
}

.mini-brand {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 14px;
  padding: 0 4px;
  color: var(--ink);
  font-size: 10px;
  font-weight: 600;
}

.mini-logo {
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border-radius: 6px;
  background: #18181b;
  color: #fff;
  font-size: 7px;
  font-weight: 700;
}

.mini-nav-item {
  height: 28px;
  margin-bottom: 2px;
  padding: 0 8px;
  border-radius: 7px;
  color: var(--ink-3);
  font-size: 10px;
  line-height: 28px;
}

.mini-nav-item.active {
  background: var(--brand-soft);
  color: var(--brand-ink);
  font-weight: 600;
}

.console-main {
  min-width: 0;
  padding: 16px;
}

.mini-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.mini-head strong {
  font-size: 13px;
  font-weight: 600;
}

.mini-status {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 7px;
  border: 1px solid var(--ok-line);
  border-radius: var(--r-pill);
  background: var(--ok-soft);
  color: var(--ok);
  font-size: 8.5px;
  font-weight: 500;
  white-space: nowrap;
}

.mini-status i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: currentColor;
}

.mini-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin-top: 14px;
}

.mini-stats > div {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface-2);
}

.mini-stats small {
  overflow: hidden;
  color: var(--ink-3);
  font-size: 8.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mini-stats b {
  font-size: 16px;
  font-weight: 600;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
}

.mini-chart {
  margin-top: 12px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
}

.mini-chart-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  color: var(--ink-2);
  font-size: 9.5px;
  font-weight: 500;
}

.mini-chart-head em {
  color: var(--ok);
  font-style: normal;
  font-weight: 600;
}

.mini-bars {
  display: flex;
  align-items: flex-end;
  gap: 7px;
  height: 84px;
  margin-top: 12px;
}

.mini-bar {
  flex: 1 1 0;
  min-width: 0;
  border-radius: 4px 4px 2px 2px;
  background: linear-gradient(180deg, #7186ff, var(--brand));
  opacity: 0.92;
}

.float-card {
  position: absolute;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.94);
  box-shadow: var(--shadow-md);
  backdrop-filter: blur(8px);
}

.float-auth {
  top: 26px;
  right: -8px;
}

.float-policy {
  bottom: 12px;
  left: -18px;
}

.float-icon {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 30px;
  height: 30px;
  border-radius: 9px;
  background: var(--brand-soft);
  color: var(--brand);
}

.float-icon.ok {
  background: var(--ok-soft);
  color: var(--ok);
}

.float-icon svg {
  width: 15px;
  height: 15px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.float-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  line-height: 1.25;
}

.float-copy strong {
  color: var(--ink);
  font-size: 11px;
  font-weight: 600;
}

.float-copy small {
  color: var(--ink-3);
  font-size: 10px;
}

.home-section {
  padding: 76px 0 0;
}

.section-head {
  max-width: 640px;
  margin: 0 auto 36px;
  text-align: center;
}

.section-kicker {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--brand-ink);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.05em;
}

.section-kicker::before {
  width: 18px;
  height: 1.5px;
  border-radius: 1px;
  background: currentColor;
  content: '';
}

.section-head h2 {
  margin-top: 12px;
  font-size: clamp(28px, 3.4vw, 38px);
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: -0.03em;
}

.section-head p {
  margin-top: 14px;
  color: var(--ink-2);
  font-size: 14.5px;
  line-height: 1.75;
}

.home-state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 96px;
  padding: 24px;
  border: 1px dashed var(--line-2);
  border-radius: 16px;
  background: var(--surface);
  color: var(--ink-2);
  font-size: 13.5px;
}

.home-state-error {
  border-color: var(--bad-line);
  background: var(--bad-soft);
  color: var(--bad);
}

.home-spinner {
  width: 15px;
  height: 15px;
  border: 2px solid var(--line-3);
  border-top-color: var(--brand);
  border-radius: 50%;
  animation: home-spin 0.8s linear infinite;
}

@keyframes home-spin {
  to {
    transform: rotate(360deg);
  }
}

.home-retry {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 30px;
  padding: 0 12px;
  border: 1px solid var(--line-2);
  border-radius: 8px;
  background: var(--surface);
  color: var(--ink);
  font: inherit;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  transition: border-color 0.14s ease, color 0.14s ease;
}

.home-retry:hover {
  border-color: var(--brand-line);
  color: var(--brand-ink);
}

.download-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
}

.download-tile {
  --tile-accent: var(--brand-ink);
  --tile-soft: var(--brand-soft);
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 20px;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 18px;
  background:
    radial-gradient(circle at 100% 0%, var(--tile-soft), transparent 56%),
    var(--surface);
  box-shadow: var(--shadow-sm);
  transition: border-color 0.16s ease, box-shadow 0.16s ease, transform 0.16s ease;
}

.download-tile::before {
  content: '';
  position: absolute;
  inset: 0 0 auto;
  height: 3px;
  background: linear-gradient(90deg, var(--tile-accent), transparent);
  opacity: 0.78;
}

.download-tile:hover {
  border-color: var(--brand-line);
  transform: translateY(-3px);
  box-shadow: var(--shadow-md);
}

.download-tile.current {
  border-color: var(--brand);
  background:
    radial-gradient(circle at 100% 0%, var(--brand-soft), transparent 58%),
    linear-gradient(155deg, var(--brand-soft) 0%, var(--surface) 58%);
  box-shadow:
    0 0 0 1px var(--brand),
    0 16px 34px -20px rgba(79, 70, 229, 0.5),
    var(--shadow-sm);
}

.download-tile.current::before {
  height: 4px;
  background: var(--brand);
  opacity: 1;
}

.download-tile.current:hover {
  box-shadow:
    0 0 0 1px var(--brand),
    0 20px 40px -20px rgba(79, 70, 229, 0.55),
    var(--shadow-md);
}

.download-tile.current .download-requirement {
  border-color: var(--brand-line);
  background: rgba(255, 255, 255, 0.78);
}

.download-tile.current .download-channel-pill {
  border-color: var(--brand-line);
  background: rgba(255, 255, 255, 0.82);
}

.download-tile.family-win {
  --tile-accent: #2563eb;
  --tile-soft: rgba(37, 99, 235, 0.1);
}

.download-tile.family-mac {
  --tile-accent: #475569;
  --tile-soft: rgba(71, 85, 105, 0.1);
}

.download-tile.family-linux {
  --tile-accent: #d97706;
  --tile-soft: rgba(217, 119, 6, 0.1);
}

.download-tile-head {
  display: flex;
  align-items: center;
  gap: 12px;
}

.download-platform-icon {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 48px;
  height: 48px;
  border-radius: 14px;
  background: var(--tile-soft);
  color: var(--tile-accent);
}

.download-platform-icon svg {
  width: 26px;
  height: 26px;
  fill: currentColor;
  stroke: none;
}

.download-tile-title {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.download-tile-title strong {
  font-size: 16px;
  font-weight: 600;
  line-height: 1.25;
}

.download-tile-title small {
  color: var(--ink-3);
  font-size: 11.5px;
}

.download-current {
  display: inline-flex;
  align-items: center;
  flex: 0 0 auto;
  margin-left: auto;
  height: 22px;
  padding: 0 9px;
  border-radius: var(--r-pill);
  background: var(--brand);
  color: #fff;
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
  box-shadow: 0 4px 12px -6px rgba(79, 70, 229, 0.7);
}

.download-current::before {
  content: '';
  width: 6px;
  height: 6px;
  margin-right: 5px;
  border-radius: 50%;
  background: currentColor;
  opacity: 0.85;
}

.download-tile-badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.download-version-pill,
.download-channel-pill {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 9px;
  border-radius: var(--r-pill);
  font-size: 11px;
}

.download-version-pill {
  background: var(--tile-soft);
  color: var(--tile-accent);
  font-family: var(--font-mono);
  font-weight: 600;
}

.download-channel-pill {
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--ink-2);
}

.download-requirement {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface-2);
}

.download-requirement-label {
  color: var(--ink-3);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.08em;
}

.download-requirement-value {
  color: var(--ink-2);
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1.45;
}

.download-requirement.is-muted .download-requirement-value {
  color: var(--ink-3);
  font-weight: 400;
}

.download-tile-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  color: var(--ink-3);
  font-size: 11.5px;
}

.download-tile-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: auto;
  padding-top: 2px;
}

.download-primary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  flex: 1 1 auto;
  height: 38px;
  padding: 0 12px;
  border-radius: 11px;
  background: var(--brand);
  color: #fff;
  font-size: 12.5px;
  font-weight: 600;
  text-decoration: none;
  transition: filter 0.14s ease, transform 0.14s ease;
}

.download-primary:hover,
.download-primary:focus-visible {
  filter: brightness(0.94);
}

.download-primary svg {
  width: 15px;
  height: 15px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.download-more {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: 0 0 auto;
  height: 38px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: 11px;
  background: var(--surface);
  color: var(--ink-2);
  font-size: 12px;
  cursor: pointer;
  transition: border-color 0.14s ease, color 0.14s ease;
}

.download-more:hover {
  border-color: var(--brand-line);
  color: var(--brand-ink);
}

.download-more span {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 17px;
  height: 17px;
  padding: 0 4px;
  border-radius: var(--r-pill);
  background: var(--surface-3);
  color: var(--ink-2);
  font-size: 10px;
  font-weight: 600;
}

.download-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.download-head h3 {
  font-size: 14.5px;
  font-weight: 600;
}

.download-version {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 7px;
  border-radius: var(--r-pill);
  background: var(--surface-3);
  color: var(--ink-2);
  font-family: var(--font-mono);
  font-size: 11px;
}

.download-file {
  margin-top: 4px;
  overflow: hidden;
  color: var(--ink-3);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.download-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 14px;
  margin-top: 8px;
  color: var(--ink-3);
  font-size: 11.5px;
}

.download-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  flex: 0 0 auto;
  height: 38px;
  padding: 0 14px;
  border: 1px solid var(--brand);
  border-radius: 10px;
  background: var(--brand);
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  box-shadow: 0 6px 14px -8px rgba(77, 107, 254, 0.7);
  transition: background 0.14s ease, border-color 0.14s ease, transform 0.14s ease;
}

.download-button svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.download-button:hover {
  background: var(--brand-hover);
  border-color: var(--brand-hover);
  transform: translateY(-1px);
}

.download-more {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--brand-ink);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}

.download-more:hover {
  text-decoration: underline;
}

.package-version-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.package-version-row {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface-2);
}

.package-version-copy {
  flex: 1 1 auto;
  min-width: 0;
}

.package-version-copy strong {
  font-family: var(--font-mono);
  font-size: 13px;
  font-weight: 600;
}

.home-plugin-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

.home-plugin-scroll.scrollable {
  max-height: 680px;
  padding-right: 6px;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.home-plugin-more {
  display: flex;
  justify-content: center;
  margin-top: 18px;
  color: var(--ink-3);
  font-size: 12px;
}

.home-plugin-card {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  width: 100%;
  padding: 18px;
  border: 1px solid var(--line);
  border-radius: 16px;
  background: var(--surface);
  box-shadow: var(--shadow-sm);
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease;
}

.home-plugin-card:hover {
  border-color: var(--brand-line);
  box-shadow: var(--shadow-md);
  transform: translateY(-2px);
}

.home-plugin-icon {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 38px;
  height: 38px;
  overflow: hidden;
  border-radius: 10px;
  background: #e8edff;
  color: #3146c9;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.home-plugin-icon img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.home-plugin-icon.tone-1 {
  background: #e6f6ef;
  color: #0b7a54;
}

.home-plugin-icon.tone-2 {
  background: #fdf1df;
  color: #a16000;
}

.home-plugin-icon.tone-3 {
  background: #fdeaf1;
  color: #b33068;
}

.home-plugin-icon.tone-4 {
  background: #f0ebfe;
  color: #6733c7;
}

.home-plugin-icon.tone-5 {
  background: #e4f5fa;
  color: #0b6f8a;
}

.home-plugin-body {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.home-plugin-head {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.home-plugin-head strong {
  overflow: hidden;
  font-size: 14px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.home-plugin-version {
  flex: 0 0 auto;
  color: var(--ink-3);
  font-family: var(--font-mono);
  font-size: 11px;
}

.home-plugin-name {
  overflow: hidden;
  color: var(--ink-3);
  font-family: var(--font-mono);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.home-plugin-desc {
  display: -webkit-box;
  min-height: 36px;
  margin-top: 2px;
  overflow: hidden;
  color: var(--ink-2);
  font-size: 12.5px;
  line-height: 1.6;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.home-plugin-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 4px;
}

.home-tag {
  display: inline-flex;
  align-items: center;
  height: 21px;
  padding: 0 7px;
  border-radius: 6px;
  background: var(--surface-3);
  color: var(--ink-2);
  font-family: var(--font-mono);
  font-size: 11px;
  white-space: nowrap;
}

.home-tag.amber {
  background: var(--warn-soft);
  color: var(--warn);
}

.home-tag.type-tag[data-type='PLUGIN'] {
  background: var(--brand-soft);
  color: var(--brand-ink);
}

.home-tag.type-tag[data-type='MCP'] {
  background: #f3e8ff;
  color: #7e22ce;
}

.home-tag.type-tag[data-type='SKILL'] {
  background: var(--ok-soft);
  color: var(--ok);
}

.home-tag.type-tag[data-type='CONNECTOR'] {
  background: var(--info-soft);
  color: var(--info);
}

.home-tag.type-tag[data-type='EXPERT_APP'] {
  background: var(--warn-soft);
  color: var(--warn);
}

.home-tag.type-tag[data-type='OTHER'] {
  background: var(--surface-3);
  color: var(--ink-2);
}

.plugin-modal .modal-header {
  align-items: center;
}

.plugin-modal-head {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.plugin-modal-head > div {
  min-width: 0;
}

.plugin-modal-head h2 {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.plugin-modal-desc {
  color: var(--ink-2);
  font-size: 13.5px;
  line-height: 1.75;
  word-break: break-word;
}

.plugin-detail-doc {
  max-height: 46vh;
  padding: 14px 16px;
  overflow: auto;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface-2);
  color: var(--ink-2);
  font-size: 13px;
  line-height: 1.7;
  word-break: break-word;
}

.plugin-modal-desc > :first-child,
.plugin-detail-doc > :first-child {
  margin-top: 0;
}

.plugin-modal-desc > :last-child,
.plugin-detail-doc > :last-child {
  margin-bottom: 0;
}

.plugin-modal-desc p,
.plugin-detail-doc p {
  margin: 0 0 10px;
}

.plugin-modal-desc h1,
.plugin-detail-doc h1,
.plugin-modal-desc h2,
.plugin-detail-doc h2,
.plugin-modal-desc h3,
.plugin-detail-doc h3,
.plugin-modal-desc h4,
.plugin-detail-doc h4 {
  margin: 16px 0 8px;
  color: var(--ink);
  font-weight: 600;
  line-height: 1.4;
}

.plugin-modal-desc h1,
.plugin-detail-doc h1 {
  font-size: 18px;
}

.plugin-modal-desc h2,
.plugin-detail-doc h2 {
  font-size: 16px;
}

.plugin-modal-desc h3,
.plugin-detail-doc h3 {
  font-size: 14.5px;
}

.plugin-modal-desc h4,
.plugin-detail-doc h4 {
  font-size: 13.5px;
}

.plugin-modal-desc ul,
.plugin-detail-doc ul,
.plugin-modal-desc ol,
.plugin-detail-doc ol {
  margin: 0 0 10px;
  padding-left: 20px;
}

.plugin-modal-desc li,
.plugin-detail-doc li {
  margin: 4px 0;
}

.plugin-modal-desc a,
.plugin-detail-doc a {
  color: var(--brand-ink);
  text-decoration: underline;
}

.plugin-modal-desc code,
.plugin-detail-doc code {
  padding: 1px 5px;
  border-radius: 5px;
  background: var(--surface-3);
  font-family: var(--font-mono);
  font-size: 12px;
}

.plugin-modal-desc pre,
.plugin-detail-doc pre {
  margin: 0 0 10px;
  padding: 12px 14px;
  overflow-x: auto;
  border-radius: 10px;
  background: var(--surface-3);
}

.plugin-modal-desc pre code,
.plugin-detail-doc pre code {
  padding: 0;
  background: transparent;
}

.plugin-modal-desc blockquote,
.plugin-detail-doc blockquote {
  margin: 0 0 10px;
  padding: 6px 12px;
  border-left: 3px solid var(--brand-line);
  color: var(--ink-3);
}

.plugin-modal-desc table,
.plugin-detail-doc table {
  width: 100%;
  margin: 0 0 10px;
  border-collapse: collapse;
}

.plugin-modal-desc th,
.plugin-detail-doc th,
.plugin-modal-desc td,
.plugin-detail-doc td {
  padding: 6px 10px;
  border: 1px solid var(--line);
  text-align: left;
}

.plugin-modal-desc th,
.plugin-detail-doc th {
  background: var(--surface-3);
}

.plugin-modal-desc img,
.plugin-detail-doc img {
  max-width: 100%;
  border-radius: 8px;
}

.plugin-modal-desc hr,
.plugin-detail-doc hr {
  margin: 14px 0;
  border: 0;
  border-top: 1px solid var(--line);
}

.plugin-detail-empty {
  color: var(--ink-3);
  font-size: 13px;
}

.plugin-modal-meta {
  margin-right: auto;
  color: var(--ink-3);
  font-size: 12px;
}

.feature-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}

.feature-card {
  display: flex;
  flex-direction: column;
  min-height: 208px;
  padding: 26px;
  border: 1px solid var(--line);
  border-radius: 18px;
  background: var(--surface);
  box-shadow: var(--shadow-sm);
  transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
}

.feature-icon {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  margin-bottom: 20px;
  border-radius: 12px;
  background: var(--brand-soft);
  color: var(--brand);
}

.feature-icon svg {
  width: 20px;
  height: 20px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.tone-teal .feature-icon {
  background: var(--ok-soft);
  color: var(--ok);
}

.tone-amber .feature-icon {
  background: var(--warn-soft);
  color: var(--warn);
}

.tone-violet .feature-icon {
  background: #f1ecff;
  color: var(--series-6);
}

.tone-green .feature-icon {
  background: var(--info-soft);
  color: var(--info);
}

.tone-slate .feature-icon {
  background: var(--surface-3);
  color: var(--ink-2);
}

.feature-card h3 {
  font-size: 16px;
  font-weight: 600;
  line-height: 1.4;
}

.feature-card p {
  margin-top: 8px;
  color: var(--ink-2);
  font-size: 13.5px;
  line-height: 1.7;
}

@media (hover: hover) {
  .feature-card:hover {
    border-color: var(--brand-line);
    box-shadow: var(--shadow-md);
    transform: translateY(-2px);
  }
}

.workflow-section {
  padding-top: 76px;
}

.workflow-panel {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr);
  gap: 56px;
  padding: 56px;
  overflow: hidden;
  border-radius: 24px;
  background: linear-gradient(145deg, #101426 0%, #171d3a 55%, #1c2c68 100%);
  box-shadow: var(--shadow-lg);
  color: #fff;
}

.workflow-panel::before {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(500px 300px at 90% 10%, rgba(77, 107, 254, 0.38), transparent 70%),
    linear-gradient(rgba(255, 255, 255, 0.04) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255, 255, 255, 0.04) 1px, transparent 1px);
  background-size: auto, 40px 40px, 40px 40px;
  content: '';
  pointer-events: none;
}

.workflow-copy,
.workflow-steps {
  position: relative;
  z-index: 1;
}

.workflow-copy .section-kicker {
  color: #afbdff;
}

.workflow-copy h2 {
  margin-top: 14px;
  font-size: clamp(28px, 3vw, 40px);
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: -0.03em;
}

.workflow-copy p {
  margin-top: 16px;
  color: rgba(255, 255, 255, 0.7);
  font-size: 14.5px;
  line-height: 1.8;
}

.workflow-link {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-top: 28px;
  color: #fff;
  font-size: 14px;
  font-weight: 500;
  transition: color 0.14s ease;
}

.workflow-link:hover {
  color: #dbe2ff;
}

.workflow-steps {
  display: flex;
  flex-direction: column;
  justify-content: center;
  margin: 0;
  padding: 0;
  list-style: none;
}

.workflow-steps li {
  display: grid;
  grid-template-columns: 42px minmax(0, 1fr);
  gap: 16px;
  padding: 20px 0;
  border-top: 1px solid rgba(255, 255, 255, 0.12);
}

.workflow-steps li:first-child {
  padding-top: 0;
  border-top: 0;
}

.workflow-steps li:last-child {
  padding-bottom: 0;
}

.step-index {
  padding-top: 2px;
  color: #9ab0ff;
  font-family: var(--font-mono);
  font-size: 12px;
}

.workflow-steps strong {
  color: #fff;
  font-size: 15px;
  font-weight: 600;
}

.workflow-steps p {
  margin-top: 6px;
  color: rgba(255, 255, 255, 0.62);
  font-size: 13px;
  line-height: 1.65;
}

.home-cta {
  padding: 76px 0 88px;
}

.cta-card {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 32px;
  padding: 44px 48px;
  overflow: hidden;
  border: 1px solid var(--brand-line);
  border-radius: 24px;
  background: linear-gradient(135deg, #eef2ff 0%, #ffffff 55%, #f7f9ff 100%);
  box-shadow: var(--shadow-sm);
}

.cta-card::after {
  position: absolute;
  top: -80px;
  right: -60px;
  width: 240px;
  height: 240px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(77, 107, 254, 0.14), transparent 68%);
  content: '';
  pointer-events: none;
}

.cta-card > * {
  position: relative;
  z-index: 1;
}

.cta-card h2 {
  margin-top: 10px;
  font-size: clamp(24px, 3vw, 32px);
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.03em;
}

.cta-card p {
  margin-top: 10px;
  color: var(--ink-2);
  font-size: 14px;
  line-height: 1.7;
}

.cta-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  flex: 0 0 auto;
  height: 48px;
  padding: 0 22px;
  border: 1px solid var(--brand);
  border-radius: 12px;
  background: var(--brand);
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  box-shadow: 0 8px 20px -8px rgba(77, 107, 254, 0.65);
  transition: background 0.14s ease, border-color 0.14s ease, transform 0.14s ease;
}

.cta-button:hover {
  background: var(--brand-hover);
  border-color: var(--brand-hover);
  transform: translateY(-1px);
}

.home-footer {
  padding: 28px 0;
  border-top: 1px solid var(--line);
  color: var(--ink-3);
  font-size: 12px;
}

.footer-inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px 24px;
}

.footer-brand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--ink-2);
  font-weight: 500;
}

.footer-mark {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: 7px;
  background: #18181b;
  color: #fff;
  font-size: 8.5px;
  font-weight: 700;
}

@media (max-width: 980px) {
  .home-nav {
    display: none;
  }

  .header-login,
  .header-account {
    margin-left: auto;
  }

  .hero-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 48px;
  }

  .hero-copy {
    max-width: 680px;
  }

  .hero-visual {
    min-height: 380px;
  }

  .feature-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .download-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .home-plugin-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .workflow-panel {
    grid-template-columns: minmax(0, 1fr);
    gap: 36px;
    padding: 40px;
  }
}

@media (max-width: 720px) {
  .home-shell {
    width: calc(100% - 32px);
  }

  .hero {
    padding: 56px 0 72px;
  }

  .hero h1 {
    font-size: clamp(32px, 9vw, 42px);
  }

  .hero-lead {
    font-size: 14.5px;
  }

  .hero-visual {
    min-height: 320px;
  }

  .feature-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .feature-card {
    min-height: 0;
    padding: 22px;
  }

  .home-plugin-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .download-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .download-tile-main {
    min-height: 118px;
  }

  .download-button {
    width: 100%;
  }

  .package-version-row {
    flex-wrap: wrap;
  }

  .workflow-section {
    padding-top: 64px;
  }

  .workflow-panel {
    padding: 32px 24px;
  }

  .home-cta {
    padding: 56px 0 64px;
  }

  .cta-card {
    align-items: flex-start;
    flex-direction: column;
    padding: 32px 24px;
  }

  .cta-button {
    width: 100%;
  }

  .footer-inner {
    align-items: flex-start;
    flex-direction: column;
    gap: 8px;
  }
}

@media (max-width: 520px) {
  .brand-copy small {
    display: none;
  }

  .header-account-text {
    display: none;
  }

  .brand-copy strong {
    font-size: 12.5px;
  }

  .header-inner {
    gap: 14px;
  }

  .console-body {
    grid-template-columns: minmax(0, 1fr);
  }

  .console-side {
    display: none;
  }

  .float-auth {
    top: 8px;
    right: 2px;
  }

  .float-policy {
    bottom: 4px;
    left: 2px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .header-login,
  .hero-login,
  .hero-more,
  .feature-card,
  .workflow-link,
  .cta-button,
  .download-button,
  .download-tile,
  .download-tile-hover,
  .home-plugin-card {
    transition: none;
  }

  .header-login:hover,
  .hero-login:hover,
  .feature-card:hover,
  .cta-button:hover,
  .download-button:hover,
  .download-tile:hover,
  .home-plugin-card:hover {
    transform: none;
  }
}
</style>
