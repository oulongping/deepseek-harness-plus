<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { CSSProperties } from 'vue'
import fishLogoUrl from '../assets/fish-logo.svg'

interface DemoScene {
  id: 'login' | 'task' | 'approval' | 'report' | 'policy'
  label: string
  caption: string
  start: number
  end: number
}

interface CursorState {
  visible: boolean
  move: number
  pressed: boolean
  startX: number
  startY: number
}

const scenes: DemoScene[] = [
  { id: 'login', label: '统一登录', caption: '使用企业账号登录 DeepSeek Harness Plus 桌面端', start: 0, end: 6 },
  { id: 'task', label: '发起任务', caption: '在新会话中描述目标，Harness 自动拆解步骤', start: 6, end: 13 },
  { id: 'approval', label: '工具与审批', caption: '工具调用清晰可见，敏感命令确认后执行', start: 13, end: 22 },
  { id: 'report', label: '生成报告', caption: '自动汇总数据洞察，直接产出可交付报告', start: 22, end: 30 },
  { id: 'policy', label: '模型与策略', caption: '企业内置模型与策略统一配置，开箱即用', start: 30, end: 38 },
]

const DURATION = 38
const CANVAS_WIDTH = 1280
const PROMPT = '帮我分析 Q4 销售数据，找出增长最快的区域，并生成一份复盘报告。'

const viewportRef = ref<HTMLDivElement | null>(null)
const elapsed = ref(0)
const playing = ref(false)
const scale = ref(1)

let frameId = 0
let lastFrame = 0
let userInteracted = false
let pausedForVisibility = false
let resizeObserver: ResizeObserver | null = null
let intersectionObserver: IntersectionObserver | null = null

const lastScene = scenes[scenes.length - 1]
const activeScene = computed<DemoScene>(() => scenes.find((scene) => elapsed.value < scene.end) ?? lastScene)
const sceneIndex = computed(() => scenes.findIndex((scene) => scene.id === activeScene.value.id))
const sceneTime = computed(() => elapsed.value - activeScene.value.start)
const progressPercent = computed(() => (elapsed.value / DURATION) * 100)
const ended = computed(() => elapsed.value >= DURATION)
const overlayLabel = computed(() => (ended.value ? '重新播放' : elapsed.value > 0 ? '继续播放' : '播放演示'))
const typedPrompt = computed(() => {
  const progress = clamp((sceneTime.value - 0.5) / 2.3, 0, 1)
  return PROMPT.slice(0, Math.round(progress * PROMPT.length))
})
const chartProgress = computed(() => revealAt(sceneTime.value, 1.2, 1.4))
const isHero = computed(() => activeScene.value.id === 'task' && sceneTime.value < 3.35)
const activeTitle = computed(() => {
  if (activeScene.value.id === 'task' && sceneTime.value < 3.35) return '新会话'
  return 'Q4 销售复盘'
})

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function easeOut(value: number): number {
  return 1 - Math.pow(1 - clamp(value, 0, 1), 3)
}

function revealAt(time: number, start: number, duration = 0.45): number {
  return easeOut((time - start) / duration)
}

function fadeStyle(time: number, start: number, duration = 0.45): CSSProperties {
  const progress = revealAt(time, start, duration)
  return { opacity: progress, transform: `translateY(${(1 - progress) * 12}px)` }
}

function formatTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

const settingsStyle = computed<CSSProperties>(() => {
  const progress = revealAt(sceneTime.value, 0, 0.45)
  return { opacity: progress }
})

const endcardStyle = computed<CSSProperties>(() => {
  const progress = revealAt(sceneTime.value, 5.0, 0.7)
  return { opacity: progress }
})

const cursorState = computed<CursorState>(() => {
  const time = sceneTime.value
  switch (activeScene.value.id) {
    case 'login':
      return { visible: time > 0.6 && time < 3.05, move: easeOut((time - 0.8) / 1.3), pressed: time > 2.55 && time < 2.95, startX: 150, startY: 100 }
    case 'task':
      return { visible: time > 2.0 && time < 3.7, move: easeOut((time - 2.1) / 0.9), pressed: time > 3.05 && time < 3.4, startX: -90, startY: 110 }
    case 'approval':
      return { visible: time > 1.8 && time < 5.3, move: easeOut((time - 2.0) / 2.2), pressed: time > 4.45 && time < 4.85, startX: -180, startY: 100 }
    case 'report':
      return { visible: time > 4.4 && time < 6.0, move: easeOut((time - 4.6) / 0.75), pressed: time > 5.25 && time < 5.6, startX: -80, startY: 80 }
    case 'policy':
      return { visible: false, move: 1, pressed: false, startX: 0, startY: 0 }
  }
})

const cursorStyle = computed<CSSProperties>(() => {
  const state = cursorState.value
  const x = state.startX * (1 - state.move)
  const y = state.startY * (1 - state.move)
  return {
    opacity: state.visible ? 1 : 0,
    transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px)) scale(${state.pressed ? 0.84 : 1})`,
  }
})

function startPlayback(): void {
  if (playing.value) return
  if (elapsed.value >= DURATION) elapsed.value = 0
  playing.value = true
  lastFrame = 0
  cancelAnimationFrame(frameId)
  frameId = requestAnimationFrame(frame)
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
  elapsed.value = Math.min(DURATION, elapsed.value + delta)
  if (elapsed.value >= DURATION) {
    playing.value = false
    frameId = 0
    return
  }
  frameId = requestAnimationFrame(frame)
}

function togglePlayback(): void {
  userInteracted = true
  if (playing.value) pausePlayback()
  else startPlayback()
}

function jumpToScene(scene: DemoScene): void {
  userInteracted = true
  elapsed.value = scene.start
  startPlayback()
}

function seek(seconds: number): void {
  userInteracted = true
  elapsed.value = clamp(seconds, 0, DURATION)
  if (elapsed.value >= DURATION) pausePlayback()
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
    if (width > 0) scale.value = width / CANVAS_WIDTH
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
        if ((!userInteracted || pausedForVisibility) && elapsed.value < DURATION) {
          pausedForVisibility = false
          startPlayback()
        }
      } else if (playing.value) {
        pausedForVisibility = true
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
</script>

<template>
  <div class="demo">
    <div class="demo-player" :class="{ 'is-paused': !playing, 'is-playing': playing }">
      <div ref="viewportRef" class="demo-viewport">
        <div class="demo-canvas" :style="{ transform: `scale(${scale})` }" aria-hidden="true">
          <div class="wallpaper"></div>

          <!-- 登录场景 -->
          <template v-if="activeScene.id === 'login'">
            <div class="welcome-window">
              <div class="traffic">
                <i class="red"></i><i class="yellow"></i><i class="green"></i>
              </div>
              <div class="welcome-content">
                <div class="welcome-brand">
                  <img :src="fishLogoUrl" class="welcome-fish" alt="" />
                  <h2>DeepSeek Harness Plus <span class="preview-tag">预览版</span></h2>
                </div>
                <div class="welcome-tagline-wrap">
                  <p class="welcome-tagline">欢迎使用 <strong>DeepSeek Harness Plus</strong></p>
                  <p class="welcome-desc">组装无限可能，共探智能上限</p>
                </div>
                <div class="welcome-actions">
                  <div
                    class="welcome-btn primary cursor-host"
                    :class="{ loading: sceneTime >= 3.0 && sceneTime < 4.1, success: sceneTime >= 4.1 }"
                  >
                    <template v-if="sceneTime < 3.0">登录</template>
                    <template v-else-if="sceneTime < 4.1">
                      <span class="spinner"></span>正在打开登录…
                    </template>
                    <template v-else>
                      <svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                      登录成功
                    </template>
                    <span class="demo-cursor" :class="{ pressed: cursorState.pressed }" :style="cursorStyle">
                      <svg viewBox="0 0 24 24"><path d="M5 3l14 7.5-6.2 1.7L10 19.5 5 3z" /></svg>
                      <i v-if="cursorState.pressed" class="cursor-ring"></i>
                    </span>
                  </div>
                  <div class="welcome-btn">添加 API Key</div>
                </div>
              </div>
            </div>
          </template>

          <!-- 桌面端主界面 -->
          <template v-else>
            <div class="app-window">
              <aside class="sidebar">
                <div class="traffic sidebar-traffic">
                  <i class="red"></i><i class="yellow"></i><i class="green"></i>
                </div>
                <button class="side-toggle">
                  <svg viewBox="0 0 24 24"><path d="M4 6h16v12H4zM9 6v12" /></svg>
                </button>
                <div class="brand-row">
                  <img :src="fishLogoUrl" class="brand-fish" alt="" />
                  <div class="brand-copy">
                    <strong>DeepSeek Harness Plus <em>本地构建</em></strong>
                    <span class="brand-badge">预览版 PREVIEW</span>
                  </div>
                </div>
                <div class="new-session" :class="{ active: activeScene.id === 'task' && sceneTime < 3.35 }">
                  <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg>
                  新会话
                  <span class="shortcut">⌘ N</span>
                </div>
                <div class="panel-nav">
                  <div class="panel-item">
                    <svg viewBox="0 0 24 24"><path d="M10 4h4v3a2 2 0 002 2h3v4h-3a2 2 0 00-2 2v3h-4v-3a2 2 0 00-2-2H5v-4h3a2 2 0 002-2V4z" /></svg>
                    插件
                  </div>
                  <div class="panel-item">
                    <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" /></svg>
                    自动化任务
                  </div>
                  <div class="panel-item">
                    <svg viewBox="0 0 24 24"><circle cx="6" cy="6" r="2" /><circle cx="6" cy="18" r="2" /><circle cx="18" cy="9" r="2" /><path d="M8 6h4a4 4 0 004 4M8 18h4a4 4 0 014-4" /></svg>
                    代码评审
                  </div>
                  <div class="panel-item">
                    <svg viewBox="0 0 24 24"><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><path d="M14 16h6M17 13v6" /></svg>
                    更多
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
                    <span class="session-title">{{ isHero ? '新会话' : 'Q4 销售复盘' }}</span>
                    <span class="session-time">刚刚</span>
                  </div>
                  <div class="session-row">
                    <span class="session-title">管理端首页与登录页美化</span>
                    <span class="session-time">35分钟</span>
                  </div>
                  <div class="session-row">
                    <span class="session-title">查看后端管理页面设计视觉效果</span>
                    <span class="session-time">1小时</span>
                  </div>
                  <div class="project-row muted">
                    <svg viewBox="0 0 24 24"><path d="M4 7h6l2 2h8v10H4z" /></svg>
                    <span>默认工作区</span>
                  </div>
                  <div class="session-row">
                    <span class="session-title">查看启动动画插件设计</span>
                    <span class="session-time">1小时</span>
                  </div>
                  <div class="session-row">
                    <span class="session-title">创建客户端启动动画 DSH 插件</span>
                    <span class="session-time">2小时</span>
                  </div>
                  <div class="session-row">
                    <span class="session-title">浏览器插件支持询问</span>
                    <span class="session-time">2小时</span>
                  </div>
                  <div class="session-row">
                    <span class="session-title">变更请求与工作树插件配置</span>
                    <span class="session-time">1天</span>
                  </div>
                  <div class="session-row">
                    <span class="session-title">Greeting</span>
                    <span class="session-time">2天</span>
                  </div>
                  <div class="more-link">展开其余 8 个会话</div>
                </div>
                <div class="usage-card">
                  <div class="usage-head"><span>星云科技 · 企业版</span></div>
                  <div class="usage-bar"><i></i></div>
                  <div class="usage-foot">
                    <span>本月 169.8万 / 3000万 tokens</span>
                    <a>查看用量</a>
                  </div>
                </div>
                <div class="user-row">
                  <span class="user-avatar">A</span>
                  <span>Alice</span>
                </div>
              </aside>

              <main class="main">
                <header class="main-header" :class="{ blank: isHero }">
                  <template v-if="!isHero">
                    <div class="title-row">
                      <h1>{{ activeTitle }}</h1>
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
                  </template>
                  <template v-else>
                    <div class="header-actions blank-actions">
                      <svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
                      <svg viewBox="0 0 24 24"><circle cx="6" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="18" cy="12" r="1" /></svg>
                      <svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="14" rx="2" /><path d="M15 5v14" /></svg>
                    </div>
                  </template>
                </header>

                <div class="main-body">
                  <!-- 新会话 Hero -->
                  <template v-if="isHero">
                    <div class="hero">
                      <div class="hero-stack">
                        <div class="hero-title">
                          <img :src="fishLogoUrl" class="hero-fish" alt="" />
                          <span>探索未至之境</span>
                          <span class="preview-tag">预览版</span>
                        </div>
                        <div class="hero-toolbar">
                          <div class="hero-toolbar-left">
                            <div class="hero-workspace">
                              <svg viewBox="0 0 24 24"><path d="M4 7h6l2 2h8v10H4z" /></svg>
                              <span>deepseek-harness-plus</span>
                              <svg viewBox="0 0 24 24"><path d="M8 10l4 4 4-4" /></svg>
                            </div>
                            <span class="hero-mode">
                              <svg viewBox="0 0 24 24"><path d="M12 3l2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4z" /></svg>
                              标准模式
                              <svg viewBox="0 0 24 24"><path d="M8 10l4 4 4-4" /></svg>
                            </span>
                          </div>
                          <div class="hero-toolbar-right">
                            <span class="hero-branch">
                              <svg viewBox="0 0 24 24"><circle cx="7" cy="6" r="2" /><circle cx="7" cy="18" r="2" /><circle cx="17" cy="8" r="2" /><path d="M7 8v8M9 6h3a3 3 0 013 3v1" /></svg>
                              enterprise-v0.3.rc4
                            </span>
                            <span class="hero-worktree"><i></i>新建工作树</span>
                          </div>
                        </div>
                        <div class="composer-card hero-composer">
                          <div class="composer-text">
                            <template v-if="sceneTime < 0.5">
                              <span class="placeholder">描述你想要构建的内容, / 调用指令, @ 文件或对话</span>
                            </template>
                            <template v-else-if="sceneTime < 3.35">
                              <span>{{ typedPrompt }}</span>
                              <span class="caret"></span>
                            </template>
                            <span v-else class="placeholder">描述你想要构建的内容, / 调用指令, @ 文件或对话</span>
                          </div>
                          <div class="composer-row">
                            <span class="composer-add">
                              <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg>
                            </span>
                            <span class="composer-chip">
                              <svg viewBox="0 0 24 24"><path d="M6 4h9l3 3v13H6z" /></svg>
                              工作区内修改
                              <svg viewBox="0 0 24 24"><path d="M8 10l4 4 4-4" /></svg>
                            </span>
                            <span class="composer-model">
                              DeepSeek-V4.1-Flash <em>High</em>
                              <svg viewBox="0 0 24 24"><path d="M8 10l4 4 4-4" /></svg>
                            </span>
                            <div class="send-host cursor-host">
                              <span class="send-button" :class="{ ready: sceneTime >= 0.5 }">
                                <svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6" /></svg>
                              </span>
                              <span class="demo-cursor" :class="{ pressed: cursorState.pressed }" :style="cursorStyle">
                                <svg viewBox="0 0 24 24"><path d="M5 3l14 7.5-6.2 1.7L10 19.5 5 3z" /></svg>
                                <i v-if="cursorState.pressed" class="cursor-ring"></i>
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </template>

                  <template v-else>
                    <div class="chat-scroll">
                      <div class="chat-column">
                        <!-- 发起任务后的回复 -->
                        <template v-if="activeScene.id === 'task'">
                          <div class="user-row" :style="fadeStyle(sceneTime, 3.35)">
                            <div class="user-bubble">{{ PROMPT }}</div>
                            <div class="user-meta"><span>01:50</span><svg viewBox="0 0 24 24"><rect x="8" y="8" width="10" height="10" rx="2" /><path d="M6 15V6a2 2 0 012-2h9" /></svg></div>
                          </div>
                          <div class="process-row" :style="fadeStyle(sceneTime, 3.75)">
                            <span>已完成，用时 3 秒</span>
                            <svg viewBox="0 0 24 24"><path d="M8 10l4 4 4-4" /></svg>
                          </div>
                          <div class="assistant-copy" :style="fadeStyle(sceneTime, 4.0)">
                            <p>好的，我先读取 Q4 销售数据，并拆解分析步骤：</p>
                            <ul>
                              <li :style="fadeStyle(sceneTime, 4.4)">读取 q4-sales.xlsx 并校验字段</li>
                              <li :style="fadeStyle(sceneTime, 4.9)">按区域汇总同比增长</li>
                              <li :style="fadeStyle(sceneTime, 5.4)">生成复盘图表与报告</li>
                            </ul>
                          </div>
                          <div class="message-actions" :style="fadeStyle(sceneTime, 5.9)">
                            <span class="metric">用量 1.8K tok</span>
                            <span>01:50</span>
                          </div>
                        </template>

                        <!-- 工具与审批 -->
                        <template v-else-if="activeScene.id === 'approval'">
                          <div class="user-row">
                            <div class="user-bubble">帮我分析 Q4 销售数据，找出增长最快的区域，并生成一份复盘报告。</div>
                            <div class="user-meta"><span>01:50</span><svg viewBox="0 0 24 24"><rect x="8" y="8" width="10" height="10" rx="2" /><path d="M6 15V6a2 2 0 012-2h9" /></svg></div>
                          </div>
                          <div class="tool-line">
                            <span class="tool-label"><i class="tool-dot ok"></i>读取文件</span>
                            <code>q4-sales.xlsx</code>
                            <span class="tool-result">已读取 1,284 行 · 12 列</span>
                          </div>
                          <div class="approval-card" :style="fadeStyle(sceneTime, 1.1)">
                            <div class="approval-strip">
                              <i class="warn-dot"></i>{{ sceneTime >= 4.85 ? '已允许执行' : '等待确认' }}
                              <span class="approval-tool">terminal</span>
                            </div>
                            <div class="approval-body">
                              <div class="approval-title">执行本地分析脚本</div>
                              <p>读取 q4-sales.xlsx 并在本地终端汇总各区域营收数据。</p>
                              <div class="approval-command">python analyze.py --region</div>
                            </div>
                            <div v-if="sceneTime < 4.85" class="approval-actions">
                              <span class="approval-remember">敏感操作需确认后执行</span>
                              <span class="ghost-btn">拒绝</span>
                              <span class="primary-btn cursor-host" :class="{ pressed: cursorState.pressed }">
                                允许本次
                                <span class="demo-cursor" :class="{ pressed: cursorState.pressed }" :style="cursorStyle">
                                  <svg viewBox="0 0 24 24"><path d="M5 3l14 7.5-6.2 1.7L10 19.5 5 3z" /></svg>
                                  <i v-if="cursorState.pressed" class="cursor-ring"></i>
                                </span>
                              </span>
                            </div>
                            <div v-else class="approval-done">已记录审批并开始执行</div>
                          </div>
                          <div v-if="sceneTime >= 4.9" class="code-card" :style="fadeStyle(sceneTime, 4.95)">
                            <div class="code-card-head"><span><i class="tool-dot ok"></i>terminal</span><span>{{ sceneTime >= 7.3 ? '已完成' : '运行中' }}</span></div>
                            <div class="code-card-body">
                              <div class="code-line"><span class="code-prompt">$</span> python analyze.py --region</div>
                              <div class="code-line" :style="fadeStyle(sceneTime, 5.5)"><span>华东</span><span class="up">+32.4%</span></div>
                              <div class="code-line" :style="fadeStyle(sceneTime, 5.9)"><span>华南</span><span class="up">+18.1%</span></div>
                              <div class="code-line" :style="fadeStyle(sceneTime, 6.3)"><span>西南</span><span class="up">+14.8%</span></div>
                              <div class="code-line" :style="fadeStyle(sceneTime, 6.7)"><span>华北</span><span class="up">+9.6%</span></div>
                              <div class="code-line note" :style="fadeStyle(sceneTime, 7.2)">✓ 分析完成，增长最快区域：华东（+32.4%）</div>
                            </div>
                          </div>
                        </template>

                        <!-- 生成报告 -->
                        <template v-else-if="activeScene.id === 'report'">
                          <div class="process-row" :style="fadeStyle(sceneTime, 0)">
                            <span>已完成，用时 6 秒</span>
                            <svg viewBox="0 0 24 24"><path d="M8 10l4 4 4-4" /></svg>
                          </div>
                          <div class="assistant-copy report-copy" :style="fadeStyle(sceneTime, 0.25)">
                            <h3>2026 Q4 销售复盘报告</h3>
                            <p>
                              Q4 总营收 2,480 万元，同比增长 21.6%。华东区域增速领先，贡献了 42% 的增量营收；华南与西南保持稳健增长，华北增速放缓。
                            </p>
                            <div class="chart" :style="fadeStyle(sceneTime, 0.8)">
                              <div v-for="bar in [
                                { name: '华东', value: 32.4 },
                                { name: '华南', value: 18.1 },
                                { name: '西南', value: 14.8 },
                                { name: '华北', value: 9.6 },
                              ]" :key="bar.name" class="chart-row">
                                <span class="chart-name">{{ bar.name }}</span>
                                <span class="chart-track"><i :style="{ width: `${(bar.value / 34) * 100 * chartProgress}%` }"></i></span>
                                <span class="chart-value">+{{ (bar.value * chartProgress).toFixed(1) }}%</span>
                              </div>
                            </div>
                            <ul :style="fadeStyle(sceneTime, 1.8)">
                              <li>华东贡献 42% 增量营收，重点客户续约率 96%</li>
                              <li>华南客单价提升 8.7%，建议扩大团队覆盖</li>
                              <li>华北增速放缓，建议关注重点客户续约</li>
                            </ul>
                          </div>
                          <div class="message-actions" :style="fadeStyle(sceneTime, 3.2)">
                            <span class="cursor-host action-icon-host">
                              <svg viewBox="0 0 24 24" :class="{ copied: sceneTime >= 5.55 }">
                                <rect x="8" y="8" width="10" height="10" rx="2" /><path d="M6 15V6a2 2 0 012-2h9" />
                              </svg>
                              <span v-if="sceneTime >= 5.55" class="copied-tip">已复制</span>
                              <span class="demo-cursor" :class="{ pressed: cursorState.pressed }" :style="cursorStyle">
                                <svg viewBox="0 0 24 24"><path d="M5 3l14 7.5-6.2 1.7L10 19.5 5 3z" /></svg>
                                <i v-if="cursorState.pressed" class="cursor-ring"></i>
                              </span>
                            </span>
                            <svg viewBox="0 0 24 24"><path d="M7 11v8H4v-8h3zM7 11l4-7 2 1-1 6h6a2 2 0 012 2l-1 6H7" /></svg>
                            <svg viewBox="0 0 24 24"><path d="M17 13V5h3v8h-3zM17 13l-4 7-2-1 1-6H6a2 2 0 01-2-2l1-6h12" /></svg>
                            <span class="metric">用量 18.1K tok</span>
                            <span>01:50</span>
                          </div>
                        </template>

                        <!-- 设置弹层背景 -->
                        <template v-else>
                          <div class="user-row">
                            <div class="user-bubble">帮我分析 Q4 销售数据，找出增长最快的区域，并生成一份复盘报告。</div>
                          </div>
                          <div class="assistant-copy">
                            <h3>2026 Q4 销售复盘报告</h3>
                            <p>Q4 总营收 2,480 万元，同比增长 21.6%。华东区域增速领先，贡献了 42% 的增量营收。</p>
                          </div>
                        </template>
                      </div>
                    </div>

                    <div class="composer-dock">
                      <div class="composer-card">
                        <div class="composer-text">
                          <span class="placeholder">发消息或创建任务, / 调用指令, @ 文件或对话</span>
                        </div>
                        <div class="composer-row">
                          <span class="composer-add">
                            <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg>
                          </span>
                          <span class="composer-chip">
                            <svg viewBox="0 0 24 24"><path d="M6 4h9l3 3v13H6z" /></svg>
                            工作区内修改
                            <svg viewBox="0 0 24 24"><path d="M8 10l4 4 4-4" /></svg>
                          </span>
                          <span class="composer-model">
                            DeepSeek-V4.1-Flash <em>High</em>
                            <svg viewBox="0 0 24 24"><path d="M8 10l4 4 4-4" /></svg>
                          </span>
                          <span class="send-button">
                            <svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6" /></svg>
                          </span>
                        </div>
                      </div>
                      <div class="status-line">
                        <span>3 轮 3 步 · 12750 tok/s</span>
                        <span>36K tok · 缓存命中 81%</span>
                        <span>2%</span>
                      </div>
                    </div>
                  </template>
                </div>
              </main>
            </div>

            <!-- 设置弹层 -->
            <div v-if="activeScene.id === 'policy'" class="settings-overlay" :style="settingsStyle">
              <div class="settings-panel">
                <div class="settings-title">设置</div>
                <div class="settings-top-actions">
                  <button class="settings-config-btn">打开配置文件</button>
                  <button class="settings-close">
                    <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg>
                  </button>
                </div>
                <nav class="settings-nav">
                  <div
                    v-for="item in ['通用设置', '模型', '插件管理', 'Agent 预设', '账号与设备', '企业策略', '用量与额度', '更新', '诊断', '产品文档']"
                    :key="item"
                    class="settings-nav-item"
                    :class="{ active: item === '企业策略' }"
                  >
                    <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7" /><path d="M12 8v4l2.5 1.5" /></svg>
                    {{ item }}
                  </div>
                </nav>
                <div class="settings-options">
                  <h4>企业策略</h4>
                  <div class="settings-section" :style="fadeStyle(sceneTime, 0.35)">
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
                  <div class="settings-section" :style="fadeStyle(sceneTime, 1.0)">
                    <div class="settings-section-head">
                      <span>客户端策略</span>
                      <span class="locked-tag">管理员锁定</span>
                    </div>
                    <div class="settings-card">
                      <div class="settings-field"><span>更新通道</span><strong>stable</strong></div>
                      <div class="settings-field"><span>最低版本</span><strong>0.3.0-rc.3.20261216.1</strong></div>
                      <div class="settings-field"><span>支持平台</span><strong>macOS、Windows、Linux</strong></div>
                      <div class="settings-field"><span>用量上报</span><strong>用量上报已开启</strong></div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div v-if="activeScene.id === 'policy' && sceneTime >= 5.0" class="demo-endcard" :style="endcardStyle">
              <img :src="fishLogoUrl" class="endcard-fish" alt="" />
              <h3>DeepSeek Harness Plus</h3>
              <p>组装无限可能，共探智能上限</p>
              <div class="endcard-tags">
                <span>统一登录</span><span>工具审批</span><span>内置模型</span><span>全程审计</span>
              </div>
            </div>
          </template>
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
          <span class="demo-time">{{ formatTime(elapsed) }} / {{ formatTime(DURATION) }}</span>
          <input class="demo-scrub" type="range" min="0" :max="DURATION" step="0.1" :value="elapsed" :style="{ '--progress': `${progressPercent}%` }" aria-label="演示进度" @input="onScrub" />
          <span class="demo-scene-label">{{ activeScene.label }}</span>
        </div>
      </div>
      <div class="demo-caption-bar">
        <span class="demo-caption-index">0{{ sceneIndex + 1 }}</span>
        <span class="demo-caption-text">{{ activeScene.caption }}</span>
        <span class="demo-caption-badge">模拟演示</span>
      </div>
    </div>

    <div class="demo-chapters">
      <button v-for="(scene, index) in scenes" :key="scene.id" type="button" class="demo-chapter" :class="{ active: index === sceneIndex }" :aria-current="index === sceneIndex ? 'step' : undefined" @click="jumpToScene(scene)">
        <span class="demo-chapter-no">0{{ index + 1 }}</span>
        <span class="demo-chapter-copy"><strong>{{ scene.label }}</strong><small>{{ formatTime(scene.start) }} – {{ formatTime(scene.end) }}</small></span>
      </button>
    </div>
  </div>
</template>

<style scoped src="./desktop-demo.css"></style>
