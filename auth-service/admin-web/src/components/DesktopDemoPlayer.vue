<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { CSSProperties } from 'vue'
import fishLogoUrl from '../assets/fish-logo.svg'
import {
  EXPERTS_PROMPT,
  SESSION_PROMPT,
  navItems,
  settingsNav,
  type CursorStop,
  type DemoScenario,
} from './desktop-demo-scenarios'

const props = defineProps<{
  scenarios: DemoScenario[]
}>()

const emit = defineEmits<{
  (event: 'change', index: number): void
}>()

interface CursorState {
  visible: boolean
  x: number
  y: number
  pressed: boolean
}

const starts = computed<number[]>(() => {
  const result: number[] = []
  let total = 0
  for (const scenario of props.scenarios) {
    result.push(total)
    total += scenario.duration
  }
  return result
})

const totalDuration = computed<number>(() => {
  const list = props.scenarios
  if (list.length === 0) return 0
  return starts.value[list.length - 1]! + list[list.length - 1]!.duration
})

const elapsed = ref(props.scenarios[0]?.previewAt ?? 0)
const playing = ref(false)
const started = ref(false)
const userPaused = ref(false)
const scale = ref(1)
const viewportRef = ref<HTMLDivElement | null>(null)
const canvasRef = ref<HTMLDivElement | null>(null)

let frameId = 0
let lastFrame = 0
let resizeObserver: ResizeObserver | null = null
let intersectionObserver: IntersectionObserver | null = null

const scenarioIndex = computed(() => {
  let index = 0
  for (let i = 0; i < starts.value.length; i++) {
    if (elapsed.value >= starts.value[i]!) index = i
  }
  return index
})
const scenario = computed<DemoScenario>(
  () => props.scenarios[scenarioIndex.value] ?? props.scenarios[0]!,
)
const t = computed(() => elapsed.value - starts.value[scenarioIndex.value]!)
const stepIndex = computed(() => {
  const steps = scenario.value.steps
  let index = 0
  for (let i = 0; i < steps.length; i++) {
    if (t.value >= steps[i]!.at) index = i
  }
  return index
})
const activeStep = computed(() => scenario.value.steps[stepIndex.value]!)
const progressPercent = computed(() => (elapsed.value / totalDuration.value) * 100)
const ended = computed(() => elapsed.value >= totalDuration.value)
const overlayLabel = computed(() =>
  ended.value ? '重新播放' : !started.value ? '播放演示' : '继续播放',
)

watch(scenarioIndex, (index) => emit('change', index))

const activeNav = computed(() => {
  if (scenario.value.id === 'session' || scenario.value.id === 'policy') return ''
  return scenario.value.id
})

const chatHeaderTitle = computed(() => {
  if (scenario.value.id === 'session') return '企业认证流程梳理'
  if (scenario.value.id === 'experts') return '周报教练'
  return ''
})
const showChatHeader = computed(
  () =>
    (scenario.value.id === 'session' && t.value >= 7) ||
    (scenario.value.id === 'experts' && t.value >= 5),
)

const addMenuOpen = computed(() => t.value >= 4.6 && t.value < 6.3)
const expertPicked = computed(() => t.value >= 5.9)
const pluginTab = computed<'mine' | 'market'>(() => (t.value >= 2.4 ? 'market' : 'mine'))
const pluginInstalling = computed(() => t.value >= 6.1 && t.value < 7.4)
const pluginInstalled = computed(() => t.value >= 7.4)

const automationDrawerOpen = computed(() => t.value >= 2.5 && t.value < 9.9)
const automationScheduleOpen = computed(() => t.value >= 7.8 && t.value < 8.9)
const automationSaved = computed(() => t.value >= 9.9)
const automationRunning = computed(() => t.value >= 12.1 && t.value < 13.2)
const automationDone = computed(() => t.value >= 13.2)

const reviewSelected = computed(() => t.value >= 3.0)
const reviewGenerating = computed(() => t.value >= 6.8 && t.value < 8.0)
const reviewGenerated = computed(() => t.value >= 8.0)

const accountMenuOpen = computed(() => t.value >= 1.2 && t.value < 2.5)
const settingsOpen = computed(() => t.value >= 2.5)
const policyTabActive = computed(() => t.value >= 4.8)

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function easeOut(value: number): number {
  return 1 - Math.pow(1 - clamp(value, 0, 1), 3)
}

function reveal(time: number, start: number, length = 0.45): number {
  return easeOut((time - start) / length)
}

function fade(time: number, start: number, length = 0.45): CSSProperties {
  const progress = reveal(time, start, length)
  return { opacity: progress, transform: `translateY(${(1 - progress) * 12}px)` }
}

function typed(time: number, text: string, start: number, length: number): string {
  const progress = clamp((time - start) / length, 0, 1)
  return text.slice(0, Math.round(progress * text.length))
}

function formatTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

function cursorPoint(stop: CursorStop): { x: number; y: number } {
  const canvas = canvasRef.value
  if (stop.target && canvas) {
    const element = canvas.querySelector<HTMLElement>(`[data-cursor="${stop.target}"]`)
    if (element) {
      const rect = element.getBoundingClientRect()
      const canvasRect = canvas.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0 && canvasRect.width > 0) {
        return {
          x: (rect.left + rect.width / 2 - canvasRect.left) / scale.value,
          y: (rect.top + rect.height / 2 - canvasRect.top) / scale.value,
        }
      }
    }
  }
  return { x: stop.x, y: stop.y }
}

const cursorState = computed<CursorState>(() => {
  const keys = scenario.value.cursor
  if (keys.length === 0) return { visible: false, x: 0, y: 0, pressed: false }
  const time = t.value
  const first = keys[0]!
  const last = keys[keys.length - 1]!
  if (time < first.t - 0.25 || time > last.t + 0.7) {
    return { visible: false, x: first.x, y: first.y, pressed: false }
  }
  let from = first
  let to = first
  let progress = 1
  if (time >= last.t) {
    from = last
    to = last
  } else if (time > first.t) {
    for (let index = 0; index < keys.length - 1; index++) {
      const current = keys[index]!
      const next = keys[index + 1]!
      if (time >= current.t && time < next.t) {
        from = current
        to = next
        progress = easeOut((time - current.t) / (next.t - current.t))
        break
      }
    }
  }
  const startPoint = cursorPoint(from)
  const endPoint = cursorPoint(to)
  const pressed = keys.some((key) => key.click && Math.abs(time - key.t) < 0.16)
  return {
    visible: true,
    x: startPoint.x + (endPoint.x - startPoint.x) * progress,
    y: startPoint.y + (endPoint.y - startPoint.y) * progress,
    pressed,
  }
})

const cursorStyle = computed<CSSProperties>(() => ({
  opacity: cursorState.value.visible ? 1 : 0,
  left: `${cursorState.value.x}px`,
  top: `${cursorState.value.y}px`,
}))

function startPlayback(): void {
  if (playing.value) return
  if (!started.value || elapsed.value >= totalDuration.value) elapsed.value = 0
  started.value = true
  userPaused.value = false
  playing.value = true
  lastFrame = 0
  cancelAnimationFrame(frameId)
  frameId = requestAnimationFrame(frame)
}

function jumpToScenario(index: number): void {
  const list = props.scenarios
  if (list.length === 0) return
  const target = clamp(index, 0, list.length - 1)
  elapsed.value = starts.value[target] ?? 0
  started.value = true
  userPaused.value = false
  if (playing.value) {
    lastFrame = 0
    return
  }
  startPlayback()
}

function pausePlayback(): void {
  if (!playing.value) return
  playing.value = false
  cancelAnimationFrame(frameId)
  frameId = 0
}

function frame(now: number): void {
  if (!playing.value) return
  if (lastFrame === 0) lastFrame = now
  const delta = Math.min((now - lastFrame) / 1000, 0.12)
  lastFrame = now
  const total = totalDuration.value
  if (total > 0) elapsed.value = (elapsed.value + delta) % total
  frameId = requestAnimationFrame(frame)
}

function togglePlayback(): void {
  if (playing.value) {
    userPaused.value = true
    pausePlayback()
  } else {
    startPlayback()
  }
}

function seek(seconds: number): void {
  started.value = true
  elapsed.value = clamp(seconds, 0, totalDuration.value)
  if (elapsed.value >= totalDuration.value) pausePlayback()
}

function onScrub(event: Event): void {
  const target = event.target as HTMLInputElement
  seek(Number(target.value))
}

onMounted(() => {
  const viewport = viewportRef.value
  if (!viewport) return
  const updateScale = (): void => {
    const width = viewport.getBoundingClientRect().width
    if (width > 0) scale.value = width / 1280
  }
  updateScale()
  resizeObserver = new ResizeObserver(updateScale)
  resizeObserver.observe(viewport)
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  intersectionObserver = new IntersectionObserver(
    (entries) => {
      const entry = entries[0]
      if (!entry) return
      if (entry.isIntersecting && entry.intersectionRatio >= 0.35) {
        if (!userPaused.value && !playing.value) startPlayback()
      } else if (playing.value) {
        pausePlayback()
      }
    },
    { threshold: [0, 0.35] },
  )
  intersectionObserver.observe(viewport)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(frameId)
  resizeObserver?.disconnect()
  intersectionObserver?.disconnect()
})

defineExpose({ jumpToScenario })
</script>

<template>
  <div class="demo-player" :class="{ 'is-paused': !playing, 'is-playing': playing }">
      <div ref="viewportRef" class="demo-viewport">
        <div ref="canvasRef" class="demo-canvas" :style="{ transform: `scale(${scale})` }" aria-hidden="true">
          <div class="wallpaper"></div>

          <div class="app-window">
            <aside class="sidebar">
              <div class="brand-row">
                <img :src="fishLogoUrl" class="brand-fish" alt="" />
                <div class="brand-copy">
                  <strong>DeepSeek Harness Plus <em>本地构建</em></strong>
                  <span>0.4.0-alpha.1</span>
                </div>
                <button class="collapse-btn" tabindex="-1">
                  <svg viewBox="0 0 24 24"><path d="M4 5h16v14H4zM9 5v14" /></svg>
                </button>
              </div>

              <div class="new-session" :class="{ active: scenario.id === 'session' && t < 7 }">
                <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg>
                <span>新会话</span>
                <span class="shortcut">⌘ N</span>
              </div>

              <div class="panel-nav">
                <div
                  v-for="item in navItems"
                  :key="item.id"
                  class="panel-item"
                  :class="{ active: activeNav === item.id }"
                  :data-cursor="`nav-${item.id}`"
                >
                  <svg viewBox="0 0 24 24"><path :d="item.path" /></svg>
                  <span>{{ item.label }}</span>
                  <svg v-if="item.pinned" class="pin" viewBox="0 0 24 24">
                    <path d="M12 3l2.6 5.6 6.1.8-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6L3.3 9.4l6.1-.8z" />
                  </svg>
                </div>
              </div>

              <div class="workspace-head">
                <span>工作区</span>
                <div class="workspace-tools">
                  <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6" /><path d="M16 16l4 4" /></svg>
                  <svg viewBox="0 0 24 24"><path d="M4 7h16M7 12h10M10 17h4" /></svg>
                  <svg viewBox="0 0 24 24"><path d="M4 7h6l2 2h8v10H4zM12 12v4M10 14h4" /></svg>
                </div>
              </div>

              <div class="workspace-scroll">
                <div class="project-row">
                  <svg viewBox="0 0 24 24"><path d="M4 7h6l2 2h8v10H4z" /></svg>
                  <span>deepseek-harness-plus</span>
                </div>
                <div class="session-row selected">
                  <span>{{ scenario.id === 'session' && t < 7 ? '新会话' : chatHeaderTitle || '新会话' }}</span>
                  <small>刚刚</small>
                </div>
                <div class="session-row">
                  <span>这个功能有什么作用</span>
                  <small>1 小时</small>
                </div>
                <div class="session-row">
                  <span>插件兼容检查</span>
                  <small>12 小时</small>
                </div>
                <div class="session-row">
                  <span>查询企业用户与插件数量</span>
                  <small>4 天</small>
                </div>
                <div class="more-link">展开其余 4 个会话</div>
                <div class="project-row muted">
                  <svg viewBox="0 0 24 24"><path d="M4 7h6l2 2h8v10H4z" /></svg>
                  <span>默认工作区</span>
                </div>
              </div>

              <div class="sidebar-foot">
                <button class="status-toggle" tabindex="-1">
                  <span>星云科技 · 企业版</span>
                  <svg viewBox="0 0 24 24"><path d="M8 10l4 4 4-4" /></svg>
                </button>
                <button class="user-row" tabindex="-1" data-cursor="avatar">
                  <span class="avatar">A</span>
                  <span>Alice</span>
                </button>
              </div>

              <div v-if="scenario.id === 'policy' && accountMenuOpen" class="account-menu" :style="fade(t, 1.2, 0.25)">
                <div class="account-menu-item" data-cursor="account-settings">
                  <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4" /></svg>
                  设置
                </div>
                <div class="account-menu-item">帮助与反馈</div>
                <div class="account-menu-item">退出登录</div>
              </div>
            </aside>

            <main class="main">
              <header v-if="showChatHeader" class="main-header">
                <div class="title-row">
                  <h1>{{ chatHeaderTitle }}</h1>
                  <span class="mode-pill">
                    <svg viewBox="0 0 24 24"><path d="M12 3l2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4z" /></svg>
                    标准模式
                    <svg viewBox="0 0 24 24"><path d="M8 10l4 4 4-4" /></svg>
                  </span>
                  <div class="header-actions">
                    <svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
                    <svg viewBox="0 0 24 24"><circle cx="6" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="18" cy="12" r="1" /></svg>
                    <svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="14" rx="2" /><path d="M15 5v14" /></svg>
                  </div>
                </div>
                <div class="tabs">
                  <span class="tab active">对话</span>
                  <span class="tab">轨迹</span>
                  <span class="tab">···</span>
                </div>
              </header>

              <!-- 场景 1：智能会话 -->
              <div v-if="scenario.id === 'session'" class="main-body">
                <template v-if="t < 7">
                  <div class="home-hero">
                    <div class="hero-title">
                      <img :src="fishLogoUrl" class="hero-fish" alt="" />
                      <span>探索未至之境</span>
                      <span class="preview-tag">预览版</span>
                    </div>
                    <div class="hero-meta">
                      <span class="meta-pill">
                        <svg viewBox="0 0 24 24"><path d="M4 7h6l2 2h8v10H4z" /></svg>
                        deepseek-harness-plus
                        <svg viewBox="0 0 24 24"><path d="M8 10l4 4 4-4" /></svg>
                      </span>
                      <span class="meta-pill">
                        <svg viewBox="0 0 24 24"><path d="M12 3l2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4z" /></svg>
                        标准模式
                        <svg viewBox="0 0 24 24"><path d="M8 10l4 4 4-4" /></svg>
                      </span>
                      <span class="spacer"></span>
                      <span class="meta-text">
                        <svg viewBox="0 0 24 24"><circle cx="7" cy="6" r="2" /><circle cx="7" cy="18" r="2" /><circle cx="17" cy="8" r="2" /><path d="M7 8v8M9 6h3a3 3 0 013 3v1" /></svg>
                        enterprise-v0.4.alpha1
                      </span>
                      <span class="meta-text"><i class="worktree-dot"></i>新建工作树</span>
                    </div>
                    <div class="composer-card hero-composer" data-cursor="session-composer">
                      <div class="composer-text">
                        <template v-if="t < 1.3">
                          <span class="placeholder">描述你想要构建的内容, / 调用指令, @ 文件或对话</span>
                        </template>
                        <template v-else>
                          <span>{{ typed(t, SESSION_PROMPT, 1.4, 2.4) }}</span>
                          <span class="caret"></span>
                        </template>
                      </div>
                      <div class="composer-row">
                        <span class="composer-add" :class="{ active: addMenuOpen }" data-cursor="session-add">
                          <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg>
                        </span>
                        <span class="composer-chip">
                          <svg viewBox="0 0 24 24"><path d="M6 4h9l3 3v13H6z" /></svg>
                          工作区内修改
                          <svg viewBox="0 0 24 24"><path d="M8 10l4 4 4-4" /></svg>
                        </span>
                        <span v-if="expertPicked" class="composer-chip expert">
                          <svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3" /><path d="M6 20c.6-3 2.6-4.5 6-4.5s5.4 1.5 6 4.5" /></svg>
                          周报教练
                        </span>
                        <span class="composer-model">
                          DeepSeek-V4.1-Flash <em>High</em>
                          <svg viewBox="0 0 24 24"><path d="M8 10l4 4 4-4" /></svg>
                        </span>
                        <span class="send-button" :class="{ ready: t >= 1.4 }" data-cursor="session-send">
                          <svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6" /></svg>
                        </span>
                      </div>
                      <div v-if="addMenuOpen" class="capability-menu" :style="fade(t, 4.6, 0.25)">
                        <div class="capability-menu-title">添加专家、技能或 MCP</div>
                        <div class="capability-item" :class="{ selected: t >= 5.9 }" data-cursor="session-expert">
                          <span class="capability-icon"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3" /><path d="M6 20c.6-3 2.6-4.5 6-4.5s5.4 1.5 6 4.5" /></svg></span>
                          <strong>专家</strong>
                          <small>周报教练</small>
                        </div>
                        <div class="capability-item">
                          <span class="capability-icon"><svg viewBox="0 0 24 24"><path d="M4 7h16v10H4zM8 11h8M8 14h5" /></svg></span>
                          <strong>技能</strong>
                          <small>文档、图表</small>
                        </div>
                        <div class="capability-item">
                          <span class="capability-icon"><svg viewBox="0 0 24 24"><path d="M9 3v6M15 3v6M7 9h10v4a5 5 0 0 1-10 0zM12 18v3" /></svg></span>
                          <strong>MCP</strong>
                          <small>企业知识库</small>
                        </div>
                      </div>
                    </div>
                    <div class="hero-hint">Enter 发送 · Shift+Enter 换行 · / 调用指令 · @ 引用文件</div>
                  </div>
                </template>

                <template v-else>
                  <div class="chat-scroll">
                    <div class="chat-column">
                      <div class="user-row" :style="fade(t, 7.0)">
                        <div class="user-bubble">{{ SESSION_PROMPT }}</div>
                        <div class="user-meta"><span>01:50</span></div>
                      </div>
                      <div class="process-row" :style="fade(t, 7.6)">
                        <span>已完成，用时 4 秒</span>
                        <svg viewBox="0 0 24 24"><path d="M8 10l4 4 4-4" /></svg>
                      </div>
                      <div class="assistant-copy" :style="fade(t, 7.9)">
                        <p>我先读取工作区里的认证配置与相关文档，再梳理完整流程和风险点：</p>
                        <ul>
                          <li :style="fade(t, 8.3)">读取 README.md 与 enterprise-auth 配置</li>
                          <li :style="fade(t, 8.7)">梳理 OIDC 登录、令牌刷新与客户端授权链路</li>
                          <li :style="fade(t, 9.1)">检查数据范围、审计记录与异常分支</li>
                        </ul>
                      </div>
                      <div class="tool-stack">
                        <div class="tool-line" :style="fade(t, 8.4)">
                          <span class="tool-label"><i class="tool-dot ok"></i>读取文件</span>
                          <code>README.md</code>
                          <span class="tool-result">已读取 312 行</span>
                        </div>
                        <div class="tool-line" :style="fade(t, 8.9)">
                          <span class="tool-label"><i class="tool-dot ok"></i>检索代码</span>
                          <code>enterprise-auth</code>
                          <span class="tool-result">命中 18 处</span>
                        </div>
                        <div class="tool-line" :style="fade(t, 9.4)">
                          <span class="tool-label"><i class="tool-dot ok"></i>分析配置</span>
                          <code>policy.yml</code>
                          <span class="tool-result">3 个策略组</span>
                        </div>
                      </div>
                      <div class="result-card" :style="fade(t, 10.0)" data-cursor="session-result">
                        <div class="result-head">
                          <span>企业认证流程与风险清单</span>
                          <span class="badge-ok">已生成</span>
                        </div>
                        <div class="result-grid">
                          <div><strong>统一登录</strong><span>OIDC + PKCE，管理员与成员角色隔离</span></div>
                          <div><strong>客户端授权</strong><span>设备绑定与策略版本校验后放行</span></div>
                          <div><strong>风险提示</strong><span>确认回调白名单与令牌轮换密钥一致</span></div>
                        </div>
                      </div>
                      <div class="message-actions" :style="fade(t, 12.5)">
                        <span class="metric">用量 18.4K tok</span>
                        <span>01:54</span>
                      </div>
                    </div>
                  </div>
                  <div class="composer-dock">
                    <div class="composer-card compact">
                      <div class="composer-text"><span class="placeholder">发消息或创建任务, / 调用指令, @ 文件或对话</span></div>
                      <div class="composer-row">
                        <span class="composer-add"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg></span>
                        <span class="composer-chip"><svg viewBox="0 0 24 24"><path d="M6 4h9l3 3v13H6z" /></svg>工作区内修改</span>
                        <span class="composer-model">DeepSeek-V4.1-Flash <em>High</em></span>
                        <span class="send-button"><svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6" /></svg></span>
                      </div>
                    </div>
                    <div class="status-line">
                      <span>3 轮 3 步 · 12750 tok/s</span>
                      <span>36K tok · 缓存命中 81%</span>
                    </div>
                  </div>
                </template>
              </div>

              <!-- 场景 2：专家与技能 -->
              <div v-else-if="scenario.id === 'experts'" class="main-body">
                <template v-if="t < 5">
                  <div class="page-panel experts-page">
                    <div class="page-head-row">
                      <div>
                        <h2>专家</h2>
                        <p>添加本地专家角色并与之后开启新对话；添加的专家会作为 Agent 预设出现在模式选择中。</p>
                      </div>
                      <button class="dark-btn" tabindex="-1">+ 添加本地专家</button>
                    </div>
                    <div class="seg-tabs large">
                      <span class="active">专家</span>
                      <span>技能</span>
                      <span>MCP</span>
                    </div>
                    <div class="sub-tabs">
                      <span class="active">已安装 <b>1</b></span>
                      <span>发现源</span>
                    </div>
                    <div class="search-box">
                      <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6" /><path d="M16 16l4 4" /></svg>
                      搜索专家
                    </div>
                    <div class="expert-card" :style="fade(t, 0.7)">
                      <div class="expert-icon">
                        <svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3" /><path d="M6 20c.6-3 2.6-4.5 6-4.5s5.4 1.5 6 4.5" /></svg>
                      </div>
                      <div class="expert-info">
                        <div class="expert-title">周报教练</div>
                        <div class="expert-sub">办公协同 · 自定义</div>
                        <p>结合周报技能与记忆服务，把零散工作记录整理成结构清晰、有数据支撑的中文周报。</p>
                        <div class="expert-meta">
                          <span>1 个 MCP</span>
                          <span class="ok-text">✓ 已添加</span>
                          <span class="tag">已上架</span>
                        </div>
                        <div class="expert-actions">
                          <button class="dark-btn" tabindex="-1" data-cursor="expert-chat">和专家对话</button>
                          <button class="ghost-btn" tabindex="-1">编辑</button>
                          <button class="ghost-btn" tabindex="-1">删除</button>
                        </div>
                      </div>
                    </div>
                  </div>
                </template>

                <template v-else>
                  <div class="chat-scroll">
                    <div class="chat-column">
                      <div class="user-row" :style="fade(t, 5.8)">
                        <div class="user-bubble">{{ EXPERTS_PROMPT }}</div>
                        <div class="user-meta"><span>02:08</span></div>
                      </div>
                      <div class="process-row" :style="fade(t, 7.5)">
                        <span>周报教练已完成，用时 3 秒</span>
                        <svg viewBox="0 0 24 24"><path d="M8 10l4 4 4-4" /></svg>
                      </div>
                      <div class="report-card" :style="fade(t, 7.8)" data-cursor="experts-report">
                        <div class="report-card-head">
                          <div>
                            <strong>本周工作周报（10.28 – 11.01）</strong>
                            <small>周报教练 · 已结合本周 7 条工作记录</small>
                          </div>
                          <span class="badge-ok">已生成</span>
                        </div>
                        <div class="report-section" :style="fade(t, 8.2)">
                          <h5>本周成果</h5>
                          <ul>
                            <li>完成企业认证流程梳理，覆盖 OIDC、客户端授权与审计链路</li>
                            <li>插件兼容检查自动化上线，每日 10:00 自动巡检</li>
                          </ul>
                        </div>
                        <div class="report-section" :style="fade(t, 8.8)">
                          <h5>进行中</h5>
                          <ul>
                            <li>专家与技能库接入周报教练，已完成 2 个团队试点</li>
                          </ul>
                        </div>
                        <div class="report-section" :style="fade(t, 9.4)">
                          <h5>风险与需协调</h5>
                          <ul>
                            <li>回调白名单与令牌轮换密钥需在上线前统一确认</li>
                          </ul>
                        </div>
                      </div>
                      <div class="message-actions" :style="fade(t, 10.4)">
                        <span class="metric">用量 9.2K tok</span>
                        <span>02:11</span>
                      </div>
                    </div>
                  </div>
                  <div class="composer-dock">
                    <div class="composer-card compact" data-cursor="experts-composer">
                      <div class="composer-text">
                        <template v-if="t < 5.8">
                          <span class="placeholder">向周报教练发送消息…</span>
                        </template>
                        <template v-else>
                          <span>{{ typed(t, EXPERTS_PROMPT, 5.8, 1.0) }}</span>
                          <span class="caret"></span>
                        </template>
                      </div>
                      <div class="composer-row">
                        <span class="composer-add"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg></span>
                        <span class="composer-chip expert">
                          <svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3" /><path d="M6 20c.6-3 2.6-4.5 6-4.5s5.4 1.5 6 4.5" /></svg>
                          周报教练
                        </span>
                        <span class="composer-model">DeepSeek-V4.1-Flash <em>High</em></span>
                        <span class="send-button" :class="{ ready: t >= 6.8 }" data-cursor="experts-send">
                          <svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6" /></svg>
                        </span>
                      </div>
                    </div>
                  </div>
                </template>
              </div>

              <!-- 场景 3：企业插件 -->
              <div v-else-if="scenario.id === 'plugins'" class="main-body">
                <div class="page-panel plugins-page">
                  <div class="page-top">
                    <div class="seg-tabs large">
                      <span :class="{ active: pluginTab === 'mine' }" data-cursor="plugin-tab-mine">我的</span>
                      <span :class="{ active: pluginTab === 'market' }" data-cursor="plugin-tab-market">企业市场</span>
                      <span>发现</span>
                    </div>
                    <div class="page-actions">
                      <button class="ghost-btn" tabindex="-1">刷新</button>
                      <button class="dark-btn" tabindex="-1">+ 添加插件</button>
                    </div>
                  </div>

                  <div v-if="pluginTab === 'mine'" class="plugin-mine" :style="fade(t, 0.1, 0.25)">
                    <div class="plugin-mine-list">
                      <div class="search-box">
                        <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6" /><path d="M16 16l4 4" /></svg>
                        搜索插件名称
                      </div>
                      <div class="plugin-list">
                        <div class="list-label">已安装</div>
                        <div class="plugin-row"><i class="plugin-dot blue"></i><span>MCP: deepseek…</span><em class="tag">已上架</em></div>
                        <div class="plugin-row"><i class="plugin-dot purple"></i><span>@exper…</span><em class="tag">已上架</em><em class="tag amber">冲突</em></div>
                        <div class="plugin-row"><i class="plugin-dot blue"></i><span>MCP: memory</span><em class="tag">已上架</em></div>
                        <div class="plugin-row active"><i class="plugin-dot green"></i><span>插件兼容检查</span><em class="tag blue">已提交 · 审核中</em></div>
                        <div class="plugin-row"><i class="plugin-dot teal"></i><span>小鲸鱼</span></div>
                        <div class="plugin-row"><i class="plugin-dot purple"></i><span>@skills/p…</span><em class="tag">已上架</em><em class="tag amber">冲突</em></div>
                        <div class="plugin-row"><i class="plugin-dot green"></i><span>审核演示插件</span><em class="tag">已上架</em></div>
                        <div class="list-label">内置</div>
                        <div class="plugin-row"><i class="plugin-dot slate"></i><span>子智能体</span></div>
                        <div class="plugin-row"><i class="plugin-dot slate"></i><span>网页搜索与获取</span></div>
                        <div class="plugin-row"><i class="plugin-dot slate"></i><span>Agent 循环</span></div>
                        <div class="plugin-row"><i class="plugin-dot slate"></i><span>终端</span></div>
                        <div class="plugin-row"><i class="plugin-dot slate"></i><span>自动电脑操作</span></div>
                      </div>
                    </div>
                    <div class="plugin-empty">
                      <span class="plugin-empty-icon">
                        <svg viewBox="0 0 24 24"><path d="M9 3h6v4h4v6h-4v4H9v-4H5V7h4zM9 11h6" /></svg>
                      </span>
                      <strong>管理和配置你的插件</strong>
                      <span>在这里配置官方插件，安装和管理其他插件</span>
                    </div>
                  </div>

                  <div v-else class="plugin-market">
                    <div class="market-toolbar">
                      <div class="search-box">
                        <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6" /><path d="M16 16l4 4" /></svg>
                        搜索企业插件
                      </div>
                      <span class="market-hint">管理员上架 · 自动匹配客户端版本</span>
                    </div>
                    <div class="market-grid">
                      <article class="market-card" :style="fade(t, 2.6)">
                        <div class="market-head">
                          <span class="market-icon green">✓</span>
                          <div><strong>插件兼容检查</strong><small>开发工具 · v1.2.0</small></div>
                          <span class="tag ok">兼容 v0.4</span>
                        </div>
                        <p>检查企业插件与当前客户端、运行时及依赖版本的兼容性。</p>
                        <div class="market-foot"><span>星云科技</span><button class="ghost-btn" tabindex="-1">已安装</button></div>
                      </article>
                      <article class="market-card featured" :style="fade(t, 2.8)">
                        <div class="market-head">
                          <span class="market-icon blue">周</span>
                          <div><strong>周报教练</strong><small>办公协同 · v1.4.2</small></div>
                          <span class="tag ok">兼容 v0.4</span>
                        </div>
                        <p>结合技能与记忆服务，把零散工作记录整理成结构清晰的中文周报。</p>
                        <div class="market-foot">
                          <span>星云科技</span>
                          <button
                            class="install-btn"
                            :class="{ installed: pluginInstalled, installing: pluginInstalling }"
                            tabindex="-1"
                            data-cursor="plugin-install"
                          >
                            {{ pluginInstalled ? '已安装 · 启用' : pluginInstalling ? '安装中…' : '安装' }}
                          </button>
                        </div>
                      </article>
                      <article class="market-card" :style="fade(t, 3.0)">
                        <div class="market-head">
                          <span class="market-icon purple">评</span>
                          <div><strong>代码评审助手</strong><small>研发协作 · v1.1.0</small></div>
                          <span class="tag ok">兼容 v0.4</span>
                        </div>
                        <p>在桌面端查看变更请求，自动生成结构化评审意见与风险提示。</p>
                        <div class="market-foot"><span>星云科技</span><button class="ghost-btn" tabindex="-1">安装</button></div>
                      </article>
                      <article class="market-card" :style="fade(t, 3.2)">
                        <div class="market-head">
                          <span class="market-icon amber">知</span>
                          <div><strong>企业知识库</strong><small>知识管理 · v2.0.3</small></div>
                          <span class="tag ok">兼容 v0.4</span>
                        </div>
                        <p>把内部文档、制度与项目资料接入会话，随问随答并保留引用来源。</p>
                        <div class="market-foot"><span>星云科技</span><button class="ghost-btn" tabindex="-1">安装</button></div>
                      </article>
                    </div>
                    <div v-if="pluginInstalled" class="toast" :style="fade(t, 7.6, 0.3)" data-cursor="plugin-toast">
                      <i class="tool-dot ok"></i>
                      已安装「周报教练」并自动启用
                    </div>
                  </div>
                </div>
              </div>

              <!-- 场景 4：自动化任务 -->
              <div v-else-if="scenario.id === 'automation'" class="main-body">
                <div class="page-panel automation-page">
                  <div class="page-head-row">
                    <h2>自动化任务</h2>
                    <button class="dark-btn" tabindex="-1" data-cursor="automation-new">+ 新建</button>
                  </div>
                  <div class="seg-tabs">
                    <span class="active">已开启</span>
                    <span>已暂停</span>
                    <span>已结束</span>
                    <span>全部</span>
                  </div>
                  <div class="search-box">
                    <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6" /><path d="M16 16l4 4" /></svg>
                    搜索自动化任务
                  </div>
                  <div class="task-list">
                    <div class="task-row">
                      <span class="task-icon"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" /></svg></span>
                      <div class="task-copy">
                        <strong>插件兼容检查</strong>
                        <small>每天 10:00 · 下次计划时间：12 月 26 日 10:00（8 小时后）</small>
                      </div>
                      <span class="tag ok">已开启</span>
                    </div>
                    <div v-if="automationSaved" class="task-row highlight" :style="fade(t, 9.9, 0.35)">
                      <span class="task-icon"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" /></svg></span>
                      <div class="task-copy">
                        <strong>每周经营周报</strong>
                        <small>每周五 17:00 · 下次计划时间：周五 17:00 · 工作区 deepseek-harness-plus</small>
                      </div>
                      <span v-if="automationDone" class="tag ok">已完成</span>
                      <span v-else-if="automationRunning" class="tag blue">运行中…</span>
                      <button v-else class="ghost-btn" tabindex="-1" data-cursor="automation-run">立即运行</button>
                    </div>
                  </div>

                  <template v-if="automationDrawerOpen">
                    <div class="drawer-backdrop"></div>
                    <aside class="task-drawer" :style="fade(t, 2.5, 0.3)">
                      <div class="drawer-head">
                        <strong>新建自动化任务</strong>
                        <span class="drawer-close">×</span>
                      </div>
                      <div class="drawer-body">
                        <label class="field-label">任务名称</label>
                        <div class="field-input" data-cursor="automation-name">
                          <template v-if="t < 5.9"><span class="field-placeholder">例如：每周经营周报</span></template>
                          <template v-else><span>{{ typed(t, '每周经营周报', 5.9, 1.2) }}</span><span class="caret"></span></template>
                        </div>
                        <label class="field-label">执行计划</label>
                        <div class="field-input select" data-cursor="automation-schedule">
                          <span>{{ t >= 8.2 ? '每周五 17:00' : '每天 10:00' }}</span>
                          <svg viewBox="0 0 24 24"><path d="M8 10l4 4 4-4" /></svg>
                          <div v-if="automationScheduleOpen" class="select-menu" :style="fade(t, 7.8, 0.2)">
                            <div>每天 10:00</div>
                            <div class="selected">每周五 17:00</div>
                            <div>每月 1 日 09:00</div>
                          </div>
                        </div>
                        <label class="field-label">工作区</label>
                        <div class="field-input select">
                          <span>deepseek-harness-plus</span>
                          <svg viewBox="0 0 24 24"><path d="M8 10l4 4 4-4" /></svg>
                        </div>
                        <label class="field-label">任务说明</label>
                        <div class="field-textarea">
                          汇总本周工作记录与关键数据，生成中文经营周报并保存到工作区。
                        </div>
                      </div>
                      <div class="drawer-foot">
                        <button class="ghost-btn" tabindex="-1">取消</button>
                        <button class="dark-btn" tabindex="-1" data-cursor="automation-save">保存任务</button>
                      </div>
                    </aside>
                  </template>
                </div>
              </div>

              <!-- 场景 5：代码评审 -->
              <div v-else-if="scenario.id === 'review'" class="main-body review-body">
                <div class="review-list">
                  <div class="review-list-head">
                    <h2>代码评审</h2>
                    <div class="review-icons">
                      <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6" /><path d="M16 16l4 4" /></svg>
                      <svg viewBox="0 0 24 24"><path d="M4 7h16M7 12h10M10 17h4" /></svg>
                    </div>
                  </div>
                  <div class="search-box">
                    <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6" /><path d="M16 16l4 4" /></svg>
                    搜索，或粘贴变更请求链接
                  </div>
                  <div class="review-group">
                    <div class="review-group-title">待我评审 <b>2</b></div>
                    <div class="review-item" :class="{ active: reviewSelected }" data-cursor="review-item">
                      <div class="review-item-avatar">A</div>
                      <div class="review-item-copy">
                        <strong>feat: 企业认证策略同步</strong>
                        <small>#482 · enterprise-auth · 2 个文件</small>
                      </div>
                    </div>
                    <div class="review-item">
                      <div class="review-item-avatar blue">L</div>
                      <div class="review-item-copy">
                        <strong>fix: 插件市场兼容性检查</strong>
                        <small>#479 · plugin-market · 1 个文件</small>
                      </div>
                    </div>
                  </div>
                  <div class="review-group">
                    <div class="review-group-title">我创建的 <b>2</b></div>
                    <div class="review-item">
                      <div class="review-item-avatar green">A</div>
                      <div class="review-item-copy">
                        <strong>feat: 统一输入框能力提示</strong>
                        <small>#476 · desktop · 3 个文件</small>
                      </div>
                    </div>
                    <div class="review-item">
                      <div class="review-item-avatar green">A</div>
                      <div class="review-item-copy">
                        <strong>docs: 部署文档补充</strong>
                        <small>#471 · docs · 1 个文件</small>
                      </div>
                    </div>
                  </div>
                  <div class="review-group">
                    <div class="review-group-title">与我有关 <b>1</b></div>
                    <div class="review-item">
                      <div class="review-item-avatar amber">Z</div>
                      <div class="review-item-copy">
                        <strong>refactor: 插件生命周期整理</strong>
                        <small>#468 · plugins · 4 个文件</small>
                      </div>
                    </div>
                  </div>
                </div>

                <div class="review-detail">
                  <div v-if="!reviewSelected" class="review-empty">
                    <div class="review-empty-icon">
                      <svg viewBox="0 0 24 24"><path d="M6 4h9l3 3v13H6zM9 11h6M9 15h4" /></svg>
                    </div>
                    <strong>选择一个变更请求</strong>
                    <span>从左侧列表选择，或在搜索框粘贴变更请求链接。</span>
                  </div>
                  <template v-else>
                    <div class="review-detail-head">
                      <div>
                        <h3>feat: 企业认证策略同步</h3>
                        <div class="review-meta">
                          <span>#482</span>
                          <span>Alice 创建</span>
                          <span>feat/auth-policy → main</span>
                          <span>2 个文件</span>
                        </div>
                      </div>
                      <span class="tag blue">待评审</span>
                    </div>
                    <div class="review-content">
                      <div class="diff-card" :style="fade(t, 3.0)">
                        <div class="diff-head">
                          <span class="diff-file">src/enterprise/policy.ts</span>
                          <span class="diff-stat"><em>+18</em> <i>−4</i></span>
                        </div>
                        <div class="diff-line context"><span>12</span><code>export function applyPolicy(policy: Policy) {</code></div>
                        <div class="diff-line removed"><span>13</span><code>-  await store.save(policy)</code></div>
                        <div class="diff-line added"><span>13</span><code>+  const next = normalizePolicy(policy)</code></div>
                        <div class="diff-line added"><span>14</span><code>+  await store.save(next, { version: next.configVersion })</code></div>
                        <div class="diff-line added"><span>15</span><code>+  await clients.notify(next)</code></div>
                        <div class="diff-line context"><span>16</span><code>}</code></div>
                      </div>
                      <div class="ai-review-card" :style="fade(t, 4.4)">
                        <div class="ai-review-head">
                          <div class="ai-review-title">
                            <span class="ai-spark">✦</span>
                            <div>
                              <strong>AI 评审</strong>
                              <small>基于变更差异与仓库上下文生成</small>
                            </div>
                          </div>
                          <button
                            class="dark-btn"
                            :class="{ busy: reviewGenerating }"
                            tabindex="-1"
                            data-cursor="review-generate"
                          >
                            {{ reviewGenerated ? '重新生成' : reviewGenerating ? '分析中…' : '生成评审意见' }}
                          </button>
                        </div>
                        <div v-if="!reviewGenerated" class="ai-review-placeholder">
                          <div v-if="reviewGenerating" class="ai-loading">
                            <span class="spinner dark"></span>
                            正在分析改动范围与潜在风险…
                          </div>
                          <template v-else>点击「生成评审意见」，自动梳理改动风险与建议。</template>
                        </div>
                        <div v-else class="ai-findings" :style="fade(t, 8.0)" data-cursor="review-findings">
                          <div class="finding high">
                            <span class="finding-tag">高风险</span>
                            <div>
                              <strong>策略版本校验缺失</strong>
                              <p>保存前未确认 configVersion 与当前版本一致，并发保存可能覆盖管理员配置。</p>
                            </div>
                          </div>
                          <div class="finding">
                            <span class="finding-tag blue">建议</span>
                            <div>
                              <strong>补充回滚路径测试</strong>
                              <p>clients.notify 失败时应回滚存储写入，建议增加对应单测覆盖。</p>
                            </div>
                          </div>
                          <div class="finding-foot">
                            <span>已生成 2 条评审意见</span>
                            <button class="ghost-btn" tabindex="-1">复制评审意见</button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </template>
                </div>
              </div>

              <!-- 场景 6：企业策略（设置浮层） -->
              <div v-else class="main-body">
                <div class="home-hero dimmed">
                  <div class="hero-title">
                    <img :src="fishLogoUrl" class="hero-fish" alt="" />
                    <span>探索未至之境</span>
                    <span class="preview-tag">预览版</span>
                  </div>
                  <div class="hero-meta">
                    <span class="meta-pill">
                      <svg viewBox="0 0 24 24"><path d="M4 7h6l2 2h8v10H4z" /></svg>
                      deepseek-harness-plus
                    </span>
                    <span class="meta-pill">标准模式</span>
                  </div>
                  <div class="composer-card hero-composer">
                    <div class="composer-text"><span class="placeholder">描述你想要构建的内容, / 调用指令, @ 文件或对话</span></div>
                  </div>
                </div>
              </div>
            </main>
          </div>

          <div v-if="scenario.id === 'policy' && settingsOpen" class="settings-overlay" :style="fade(t, 2.5, 0.35)">
            <div class="settings-panel">
              <div class="settings-head">
                <strong>设置</strong>
                <div class="settings-head-actions">
                  <button class="ghost-btn" tabindex="-1">打开配置文件</button>
                  <button class="settings-close" tabindex="-1">×</button>
                </div>
              </div>
              <div class="settings-body">
                <nav class="settings-nav">
                  <div
                    v-for="item in settingsNav"
                    :key="item"
                    class="settings-nav-item"
                    :class="{ active: (policyTabActive ? '企业策略' : '通用设置') === item }"
                    :data-cursor="item === '企业策略' ? 'settings-nav-policy' : undefined"
                  >
                    <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7" /><path d="M12 8v4l2.5 1.5" /></svg>
                    {{ item }}
                  </div>
                </nav>
                <div class="settings-content">
                  <template v-if="!policyTabActive">
                    <h3>通用设置</h3>
                    <p class="settings-intro">管理桌面端的界面与启动偏好。</p>
                    <div class="settings-group">
                      <div class="settings-row"><div><strong>界面语言</strong><small>跟随系统或手动选择</small></div><span class="settings-value">简体中文</span></div>
                      <div class="settings-row"><div><strong>主题</strong><small>浅色、深色或跟随系统</small></div><span class="settings-value">跟随系统</span></div>
                      <div class="settings-row"><div><strong>启动时打开</strong><small>恢复上次工作状态</small></div><span class="settings-value">上次会话</span></div>
                    </div>
                  </template>
                  <template v-else>
                    <h3 :style="fade(t, 4.8, 0.35)">企业策略</h3>
                    <p class="settings-intro" :style="fade(t, 4.8, 0.35)">由管理员统一配置并锁定，成员无需手动设置。</p>
                    <div class="settings-section" :style="fade(t, 5.0, 0.35)" data-cursor="policy-models">
                      <div class="settings-section-head">
                        <span>模型</span>
                        <span class="locked-tag">管理员锁定</span>
                      </div>
                      <div class="settings-card">
                        <div class="settings-field"><span>默认模型</span><strong>deepseek-flash</strong></div>
                        <div class="settings-field"><span>推理强度</span><strong>high</strong></div>
                        <div class="settings-field models-field">
                          <span>可用模型</span>
                          <div class="model-tags">
                            <div><strong>DeepSeek-V4.1-Flash</strong><em>内置</em><small>DeepSeek 私有网关</small><i>推理 · 工具</i></div>
                            <div><strong>DeepSeek-V4-Pro</strong><em>内置</em><small>DeepSeek 私有网关</small><i>深度推理 · 工具</i></div>
                          </div>
                        </div>
                        <div class="settings-field"><span>本地模型</span><strong>允许添加本地模型</strong></div>
                        <div class="settings-field"><span>自定义端点</span><strong>仅限内网端点</strong></div>
                      </div>
                    </div>
                    <div class="settings-section" :style="fade(t, 5.6, 0.35)">
                      <div class="settings-section-head">
                        <span>客户端策略</span>
                        <span class="locked-tag">管理员锁定</span>
                      </div>
                      <div class="settings-card">
                        <div class="settings-field"><span>更新通道</span><strong>stable</strong></div>
                        <div class="settings-field"><span>最低版本</span><strong>0.4.0-alpha.1</strong></div>
                        <div class="settings-field"><span>支持平台</span><strong>macOS、Windows、Linux</strong></div>
                        <div class="settings-field"><span>用量上报</span><strong>用量上报已开启</strong></div>
                      </div>
                    </div>
                    <div class="settings-section" :style="fade(t, 6.2, 0.35)">
                      <div class="settings-section-head">
                        <span>用量与额度</span>
                        <span class="locked-tag">管理员锁定</span>
                      </div>
                      <div class="settings-card">
                        <div class="settings-field"><span>全局默认（每人 / 月）</span><strong>3000 万 tokens · ¥500</strong></div>
                        <div class="settings-field"><span>超额策略</span><strong>告警并记录</strong></div>
                      </div>
                    </div>
                    <div class="settings-notice" :style="fade(t, 6.8, 0.35)">
                      <span class="notice-icon">
                        <svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                      </span>
                      <div>
                        <strong>策略已生效</strong>
                        <p>保存后自动同步到受管客户端，客户端下次心跳读取最新策略，变更全程可审计。</p>
                      </div>
                    </div>
                  </template>
                </div>
              </div>
            </div>
          </div>

          <span
            class="demo-cursor"
            :class="{ pressed: cursorState.pressed }"
            :style="cursorStyle"
          >
            <svg viewBox="0 0 24 24"><path d="M5 3l14 7.5-6.2 1.7L10 19.5 5 3z" /></svg>
            <i v-if="cursorState.pressed" class="cursor-ring"></i>
          </span>
        </div>

        <button v-if="!playing" type="button" class="demo-overlay" :class="{ ended }" :aria-label="overlayLabel" @click="togglePlayback">
          <span class="demo-overlay-icon">
            <svg v-if="ended" viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 6.3M20 4v7h-7" /></svg>
            <svg v-else viewBox="0 0 24 24" class="play-triangle"><path d="M8 5.5l11 6.5-11 6.5z" /></svg>
          </span>
          <span class="demo-overlay-label">{{ overlayLabel }}</span>
        </button>

        <div class="demo-controls">
          <button type="button" class="demo-control-button" :aria-label="playing ? '暂停演示' : '播放演示'" @click="togglePlayback">
            <svg v-if="playing" viewBox="0 0 24 24"><path d="M8 5v14M16 5v14" /></svg>
            <svg v-else viewBox="0 0 24 24" class="play-triangle"><path d="M8 5.5l11 6.5-11 6.5z" /></svg>
          </button>
          <span class="demo-time">{{ formatTime(elapsed) }} / {{ formatTime(totalDuration) }}</span>
          <input
            class="demo-scrub"
            type="range"
            min="0"
            :max="totalDuration"
            step="0.1"
            :value="elapsed"
            :style="{ '--progress': `${progressPercent}%` }"
            aria-label="演示进度"
            @input="onScrub"
          />
          <span class="demo-scene-label">{{ activeStep.label }}</span>
        </div>
      </div>
      <div class="demo-caption-bar">
        <span class="demo-caption-index">{{ String(stepIndex + 1).padStart(2, '0') }}</span>
        <span class="demo-caption-text">{{ activeStep.caption }}</span>
        <span class="demo-caption-badge">
          自动循环 · {{ String(scenarioIndex + 1).padStart(2, '0') }}/{{ String(scenarios.length).padStart(2, '0') }} {{ scenario.title }}
        </span>
      </div>
    </div>
</template>

<style scoped src="./desktop-demo.css"></style>
