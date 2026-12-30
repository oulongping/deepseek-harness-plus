<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { locale, t, toggleLocale } from '../i18n'

defineProps<{
  title: string
  description: string
}>()
</script>

<template>
  <main class="auth-page">
    <div class="auth-shell">
      <section class="auth-story">
        <RouterLink to="/" class="auth-story-brand" :aria-label="t('返回 DeepSeek Harness Plus 首页')">
          <span class="auth-mark">DS</span>
          <span>DeepSeek Harness Plus</span>
        </RouterLink>
        <div class="auth-story-copy">
          <span class="auth-kicker">{{ t('企业管理控制台') }}</span>
          <h2>{{ t('统一身份，连接企业 AI 工作空间。') }}</h2>
          <p>{{ t('面向私有化部署的 DeepSeek Harness Plus，集中管理组织成员、客户端分发、模型接入与额度。') }}</p>
          <ul class="auth-points">
            <li>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
              <span>{{ t('OIDC + PKCE 统一认证') }}</span>
            </li>
            <li>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
              <span>{{ t('角色权限与部门数据范围') }}</span>
            </li>
            <li>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
              <span>{{ t('客户端、模型与额度集中管理') }}</span>
            </li>
          </ul>
        </div>
        <span class="auth-story-foot">{{ t('私有化部署 · OIDC + PKCE') }}</span>
      </section>

      <section class="auth-panel">
        <RouterLink to="/" class="auth-back">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M19 12H5M11 6l-6 6 6 6" />
          </svg>
          {{ t('返回首页') }}
        </RouterLink>
        <button
          type="button"
          class="auth-back"
          style="margin-left: auto"
          :aria-label="t('切换语言')"
          @click="toggleLocale"
        >
          {{ locale === 'en' ? '中文' : 'EN' }}
        </button>
        <div class="auth-panel-main">
          <h1>{{ title }}</h1>
          <p class="auth-desc">{{ description }}</p>
          <div class="auth-slot">
            <slot />
          </div>
        </div>
        <p class="auth-panel-foot">{{ t('账号由组织管理员统一分配') }}</p>
      </section>
    </div>
  </main>
</template>

<style scoped>
.auth-page {
  display: grid;
  place-items: center;
  min-height: 100vh;
  padding: 24px;
  background:
    radial-gradient(800px 500px at 12% 8%, rgba(77, 107, 254, 0.13), transparent 62%),
    radial-gradient(640px 420px at 92% 92%, rgba(14, 165, 164, 0.08), transparent 66%),
    var(--canvas);
}

.auth-shell {
  display: grid;
  grid-template-columns: minmax(0, 1.04fr) minmax(0, 0.96fr);
  width: min(1060px, 100%);
  min-height: 600px;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 24px;
  background: var(--surface);
  box-shadow: var(--shadow-lg);
}

.auth-story {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 40px 42px;
  overflow: hidden;
  background: linear-gradient(155deg, #101426 0%, #18204a 55%, #2a3fc4 120%);
  color: #fff;
}

.auth-story::before {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(420px 280px at 88% 8%, rgba(77, 107, 254, 0.42), transparent 68%),
    linear-gradient(rgba(255, 255, 255, 0.04) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255, 255, 255, 0.04) 1px, transparent 1px);
  background-size: auto, 40px 40px, 40px 40px;
  content: '';
  pointer-events: none;
}

.auth-story > * {
  position: relative;
  z-index: 1;
}

.auth-story-brand {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: 10px;
  color: inherit;
  font-size: 13px;
  font-weight: 600;
  text-decoration: none;
}

.auth-mark {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 30px;
  height: 30px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 9px;
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.02em;
}

.auth-story-copy {
  margin: auto 0;
  padding: 40px 0;
}

.auth-kicker {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: #afbdff;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.05em;
}

.auth-kicker::before {
  width: 18px;
  height: 1.5px;
  border-radius: 1px;
  background: currentColor;
  content: '';
}

.auth-story-copy h2 {
  margin-top: 14px;
  font-size: clamp(28px, 3vw, 34px);
  font-weight: 600;
  line-height: 1.24;
  letter-spacing: -0.03em;
}

.auth-story-copy p {
  margin-top: 16px;
  color: rgba(255, 255, 255, 0.68);
  font-size: 14px;
  line-height: 1.8;
}

.auth-points {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 28px 0 0;
  padding: 0;
  list-style: none;
}

.auth-points li {
  display: flex;
  align-items: center;
  gap: 10px;
  color: rgba(255, 255, 255, 0.82);
  font-size: 12.5px;
}

.auth-points svg {
  width: 18px;
  height: 18px;
  flex: 0 0 auto;
  padding: 3px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.14);
  fill: none;
  stroke: #fff;
  stroke-width: 2.2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.auth-story-foot {
  color: rgba(255, 255, 255, 0.5);
  font-size: 11.5px;
  letter-spacing: 0.04em;
}

.auth-panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 38px 42px 32px;
  background: var(--surface);
}

.auth-back {
  display: inline-flex;
  align-items: center;
  align-self: flex-end;
  gap: 6px;
  color: var(--ink-3);
  font-size: 12px;
  font-weight: 500;
  text-decoration: none;
  transition: color 0.14s ease;
}

.auth-back svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.auth-back:hover {
  color: var(--ink);
}

.auth-panel-main {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  justify-content: center;
  width: 100%;
  max-width: 360px;
  margin: 0 auto;
  padding: 24px 0;
}

.auth-panel h1 {
  font-size: 26px;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.03em;
}

.auth-desc {
  margin-top: 10px;
  color: var(--ink-2);
  font-size: 13.5px;
  line-height: 1.7;
}

.auth-slot {
  margin-top: 24px;
}

.auth-slot :deep(a.btn) {
  text-decoration: none;
}

.auth-slot :deep(a.btn:hover) {
  text-decoration: none;
}

.auth-panel-foot {
  margin-top: 28px;
  padding-top: 18px;
  border-top: 1px solid var(--line);
  color: var(--ink-3);
  font-size: 11.5px;
  text-align: center;
}

@media (max-width: 860px) {
  .auth-page {
    padding: 16px;
  }

  .auth-shell {
    grid-template-columns: minmax(0, 1fr);
    min-height: 0;
  }

  .auth-story {
    padding: 22px 24px;
  }

  .auth-story-copy {
    margin: 0;
    padding: 18px 0 0;
  }

  .auth-story-copy h2 {
    font-size: 22px;
  }

  .auth-story-copy p,
  .auth-points,
  .auth-story-foot {
    display: none;
  }

  .auth-panel {
    padding: 24px;
  }

  .auth-panel-main {
    padding: 16px 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .auth-back {
    transition: none;
  }
}
</style>
