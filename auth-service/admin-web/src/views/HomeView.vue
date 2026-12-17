<script setup lang="ts">
import { RouterLink } from 'vue-router'
import DesktopDemo from '../components/DesktopDemo.vue'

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
          <a href="#capabilities">核心能力</a>
          <a href="#workflow">工作方式</a>
        </nav>

        <RouterLink to="/login" class="header-login">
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
              <RouterLink to="/login" class="hero-login">
                登录管理控制台
                <svg aria-hidden="true"><use href="#hl-arrow" /></svg>
              </RouterLink>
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
              <RouterLink to="/login" class="workflow-link">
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
            <RouterLink to="/login" class="cta-button">
              登录管理控制台
              <svg aria-hidden="true"><use href="#hl-arrow" /></svg>
            </RouterLink>
          </div>
        </div>
      </section>
    </main>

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

.header-login svg,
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

  .header-login {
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
  .cta-button {
    transition: none;
  }

  .header-login:hover,
  .hero-login:hover,
  .feature-card:hover,
  .cta-button:hover {
    transform: none;
  }
}
</style>
