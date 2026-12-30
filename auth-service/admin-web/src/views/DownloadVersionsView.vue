<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import {
  desktopUpdateDownloadUrl,
  fetchPublicDesktopUpdatePackages,
  type PublicDesktopUpdatePackageRow,
} from '../api'
import {
  channelLabel,
  formatSize,
  targetArchLabel,
  targetLabel,
  targetPlatformName,
  targetSystemRequirement,
} from '../desktop-packages'
import { formatDate } from '../format'

const route = useRoute()
const packages = ref<PublicDesktopUpdatePackageRow[]>([])
const loading = ref(true)
const error = ref('')

const target = computed<string>(() => {
  const value = route.params.target
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '')
})

const versions = computed<PublicDesktopUpdatePackageRow[]>(() =>
  packages.value
    .filter((pkg) => pkg.target === target.value)
    .sort(
      (left, right) => new Date(right.uploadedAt).getTime() - new Date(left.uploadedAt).getTime(),
    ),
)

function changelogSummary(pkg: PublicDesktopUpdatePackageRow): string {
  return (pkg.notes ?? '').trim()
}

function changelogNotes(pkg: PublicDesktopUpdatePackageRow): string[] {
  return (pkg.releaseNotes ?? []).map((note) => note.trim()).filter((note) => note !== '')
}

async function loadPackages(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    packages.value = await fetchPublicDesktopUpdatePackages()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void loadPackages()
})
</script>

<template>
  <div class="versions-page">
    <header class="versions-header">
      <div class="page-shell header-inner">
        <RouterLink to="/" class="page-brand" aria-label="DeepSeek Harness Plus 首页">
          <span class="brand-logo">DS</span>
          <span class="brand-copy">
            <strong>DeepSeek Harness Plus</strong>
            <small>企业管理控制台</small>
          </span>
        </RouterLink>
        <RouterLink :to="{ path: '/', hash: '#downloads' }" class="back-link">
          返回安装包下载
          <svg aria-hidden="true"><use href="#versions-arrow" /></svg>
        </RouterLink>
      </div>
    </header>

    <svg class="page-symbols" width="0" height="0" aria-hidden="true">
      <symbol id="versions-arrow" viewBox="0 0 24 24">
        <path d="M5 12h14M13 6l6 6-6 6" />
      </symbol>
      <symbol id="versions-arrow-down" viewBox="0 0 24 24">
        <path d="M12 5v14M6 13l6 6 6-6" />
      </symbol>
    </svg>

    <main class="page-shell versions-main">
      <nav class="crumbs" aria-label="当前位置">
        <RouterLink to="/">首页</RouterLink>
        <span aria-hidden="true">/</span>
        <RouterLink :to="{ path: '/', hash: '#downloads' }">安装包下载</RouterLink>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{{ targetLabel(target) }}</span>
      </nav>

      <header class="versions-head">
        <span class="section-kicker">安装包下载</span>
        <h1>{{ targetLabel(target) }} 全部版本</h1>
        <p v-if="!loading && !error && versions.length > 0">
          共 {{ versions.length }} 个安装包，按上传时间从新到旧排列。
        </p>
      </header>

      <div v-if="loading" class="page-state" role="status">
        <span class="spinner" aria-hidden="true"></span>
        正在获取安装包…
      </div>
      <div v-else-if="error" class="page-state page-state-error" role="alert">
        <span>{{ error }}</span>
        <button type="button" class="retry" @click="loadPackages">重试</button>
      </div>
      <div v-else-if="versions.length === 0" class="page-state page-state-empty">
        <div>
          <strong>未找到 {{ targetLabel(target) }} 的安装包</strong>
          <p>该平台可能尚未发布安装包，或链接中的平台标识无效。</p>
          <RouterLink :to="{ path: '/', hash: '#downloads' }" class="empty-link">
            返回安装包下载
          </RouterLink>
        </div>
      </div>

      <ol v-else class="version-list">
        <li v-for="pkg in versions" :key="pkg.id" class="version-card">
          <div class="version-main">
            <div class="version-title">
              <strong>v{{ pkg.version }}</strong>
              <span class="channel-pill">{{ channelLabel(pkg.channel) }}</span>
            </div>
            <p class="version-filename">{{ pkg.filename }}</p>
            <div class="version-changelog">
              <span class="version-changelog-label">更新日志</span>
              <p v-if="changelogSummary(pkg)" class="version-changelog-summary">
                {{ changelogSummary(pkg) }}
              </p>
              <ul v-if="changelogNotes(pkg).length > 0" class="version-changelog-list">
                <li v-for="(note, index) in changelogNotes(pkg)" :key="index">{{ note }}</li>
              </ul>
              <p v-else-if="!changelogSummary(pkg)" class="version-changelog-empty">
                该版本暂未填写更新日志
              </p>
            </div>
            <dl class="version-meta">
              <div>
                <dt>平台</dt>
                <dd>{{ targetPlatformName(pkg.target) }} · {{ targetArchLabel(pkg.target) }}</dd>
              </div>
              <div>
                <dt>文件大小</dt>
                <dd>{{ formatSize(pkg.size) }}</dd>
              </div>
              <div>
                <dt>上传时间</dt>
                <dd>{{ formatDate(pkg.uploadedAt) }}</dd>
              </div>
              <div>
                <dt>支持的系统</dt>
                <dd>{{ targetSystemRequirement(pkg) || '未注明' }}</dd>
              </div>
            </dl>
            <div v-if="pkg.sha512" class="version-sha">
              <span>SHA-512</span>
              <code>{{ pkg.sha512 }}</code>
            </div>
          </div>
          <a
            class="version-download"
            :href="desktopUpdateDownloadUrl(pkg.downloadUrl)"
            :download="pkg.filename"
            :aria-label="`下载 ${targetLabel(pkg.target)} v${pkg.version}`"
          >
            下载
            <svg aria-hidden="true"><use href="#versions-arrow-down" /></svg>
          </a>
        </li>
      </ol>
    </main>

    <footer class="versions-footer">
      <div class="page-shell footer-inner">
        <span class="footer-brand">
          <span class="footer-mark">DS</span>
          DeepSeek Harness Plus 企业管理控制台
        </span>
        <span>私有化部署 · 统一身份 · 可审计</span>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.versions-page {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  background: var(--canvas);
}

.page-symbols {
  position: absolute;
}

.page-shell {
  width: min(960px, calc(100% - 48px));
  margin: 0 auto;
}

.versions-header {
  position: sticky;
  top: 0;
  z-index: 20;
  border-bottom: 1px solid rgba(232, 231, 226, 0.8);
  background: rgba(247, 247, 244, 0.84);
  backdrop-filter: blur(16px) saturate(1.4);
}

.header-inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  height: 68px;
}

.page-brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  flex: 0 0 auto;
  color: var(--ink);
  text-decoration: none;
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

.back-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
  height: 34px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface);
  color: var(--ink-2);
  font-size: 12.5px;
  font-weight: 500;
  text-decoration: none;
  transition: border-color 0.14s ease, color 0.14s ease;
}

.back-link:hover {
  border-color: var(--brand-line);
  color: var(--brand-ink);
}

.back-link svg {
  width: 13px;
  height: 13px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.versions-main {
  flex: 1 1 auto;
  padding: 34px 0 72px;
}

.crumbs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  color: var(--ink-3);
  font-size: 12px;
}

.crumbs a {
  color: var(--ink-2);
  text-decoration: none;
}

.crumbs a:hover {
  color: var(--brand-ink);
}

.crumbs [aria-current='page'] {
  color: var(--ink);
}

.versions-head {
  margin: 18px 0 26px;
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

.versions-head h1 {
  margin-top: 10px;
  font-size: clamp(26px, 4vw, 34px);
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: -0.03em;
}

.versions-head p {
  margin-top: 10px;
  color: var(--ink-2);
  font-size: 13.5px;
  line-height: 1.7;
}

.page-state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 140px;
  padding: 28px;
  border: 1px dashed var(--line-2);
  border-radius: 16px;
  background: var(--surface);
  color: var(--ink-2);
  font-size: 13.5px;
}

.page-state-error {
  border-color: var(--bad-line);
  background: var(--bad-soft);
  color: var(--bad);
}

.page-state-empty strong {
  color: var(--ink);
  font-size: 15px;
}

.page-state-empty p {
  margin-top: 8px;
  color: var(--ink-3);
  font-size: 12.5px;
}

.empty-link {
  display: inline-flex;
  align-items: center;
  height: 32px;
  margin-top: 16px;
  padding: 0 12px;
  border: 1px solid var(--brand-line);
  border-radius: 9px;
  background: var(--brand-soft);
  color: var(--brand-ink);
  font-size: 12.5px;
  font-weight: 500;
  text-decoration: none;
}

.spinner {
  width: 15px;
  height: 15px;
  border: 2px solid var(--line-3);
  border-top-color: var(--brand);
  border-radius: 50%;
  animation: versions-spin 0.8s linear infinite;
}

@keyframes versions-spin {
  to {
    transform: rotate(360deg);
  }
}

.retry {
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

.retry:hover {
  border-color: var(--brand-line);
  color: var(--brand-ink);
}

.version-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.version-card {
  display: flex;
  align-items: flex-start;
  gap: 24px;
  padding: 20px 22px;
  border: 1px solid var(--line);
  border-radius: 16px;
  background: var(--surface);
  box-shadow: var(--shadow-sm);
}

.version-main {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.version-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.version-title strong {
  font-family: var(--font-mono);
  font-size: 16px;
  font-weight: 600;
}

.channel-pill {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border: 1px solid var(--line);
  border-radius: var(--r-pill);
  background: var(--surface-2);
  color: var(--ink-2);
  font-size: 11px;
}

.version-filename {
  color: var(--ink-3);
  font-size: 12.5px;
  line-height: 1.5;
  word-break: break-all;
}

.version-changelog {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 11px 14px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface-2);
}

.version-changelog-label {
  color: var(--ink-3);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.06em;
}

.version-changelog-summary {
  color: var(--ink);
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1.55;
}

.version-changelog-list {
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin: 0;
  padding: 0 0 0 17px;
  color: var(--ink-2);
  font-size: 12.5px;
  line-height: 1.6;
}

.version-changelog-list li::marker {
  color: var(--brand);
}

.version-changelog-empty {
  color: var(--ink-3);
  font-size: 12px;
}

.version-meta {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 10px 18px;
  margin: 0;
}

.version-meta div {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.version-meta dt {
  color: var(--ink-3);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.06em;
}

.version-meta dd {
  margin: 0;
  color: var(--ink-2);
  font-size: 12.5px;
  line-height: 1.45;
}

.version-sha {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface-2);
  color: var(--ink-3);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.04em;
}

.version-sha code {
  color: var(--ink-2);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 400;
  letter-spacing: 0;
  word-break: break-all;
}

.version-download {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  flex: 0 0 auto;
  height: 38px;
  padding: 0 16px;
  border: 1px solid var(--brand);
  border-radius: 10px;
  background: var(--brand);
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  text-decoration: none;
  box-shadow: 0 6px 14px -8px rgba(77, 107, 254, 0.7);
  transition: background 0.14s ease, border-color 0.14s ease, transform 0.14s ease;
}

.version-download svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.version-download:hover {
  background: var(--brand-hover);
  border-color: var(--brand-hover);
  transform: translateY(-1px);
}

.versions-footer {
  padding: 26px 0;
  border-top: 1px solid var(--line);
  color: var(--ink-3);
  font-size: 12px;
}

.footer-inner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 24px;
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

@media (max-width: 720px) {
  .page-shell {
    width: calc(100% - 32px);
  }

  .versions-main {
    padding: 26px 0 56px;
  }

  .version-card {
    flex-direction: column;
    gap: 16px;
    padding: 18px;
  }

  .version-download {
    width: 100%;
  }

  .footer-inner {
    align-items: flex-start;
    flex-direction: column;
  }
}

@media (prefers-reduced-motion: reduce) {
  .back-link,
  .version-download {
    transition: none;
  }

  .version-download:hover {
    transform: none;
  }
}
</style>
