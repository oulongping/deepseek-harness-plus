<script setup lang="ts">
import { computed, ref } from 'vue'
import DesktopDemoPlayer from './DesktopDemoPlayer.vue'
import { scenarios } from './desktop-demo-scenarios'

const playerRef = ref<InstanceType<typeof DesktopDemoPlayer> | null>(null)
const activeIndex = ref(0)
const activeScenario = computed(() => scenarios[activeIndex.value] ?? scenarios[0]!)

function formatTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

function selectScenario(index: number): void {
  activeIndex.value = index
  playerRef.value?.jumpToScenario(index)
}
</script>

<template>
  <div class="demo">
    <DesktopDemoPlayer ref="playerRef" :scenarios="scenarios" @change="activeIndex = $event" />

    <div class="demo-scenes" aria-label="演示场景">
      <button
        v-for="(scenario, index) in scenarios"
        :key="scenario.id"
        type="button"
        class="demo-scene"
        :class="{ active: index === activeIndex }"
        :aria-pressed="index === activeIndex"
        @click="selectScenario(index)"
      >
        <span class="demo-scene-index">{{ String(index + 1).padStart(2, '0') }}</span>
        <span class="demo-scene-body">
          <strong>{{ scenario.title }}</strong>
          <small>{{ formatTime(scenario.duration) }}</small>
        </span>
      </button>
    </div>

    <div class="demo-detail">
      <div class="demo-detail-copy">
        <span class="demo-copy-kicker">
          场景 {{ String(activeIndex + 1).padStart(2, '0') }} · {{ activeScenario.title }}
        </span>
        <p>{{ activeScenario.summary }}</p>
      </div>
      <ol class="demo-copy-steps">
        <li v-for="(step, stepIndex) in activeScenario.steps" :key="step.at">
          <span>{{ String(stepIndex + 1).padStart(2, '0') }}</span>
          {{ step.label }}
        </li>
      </ol>
    </div>
  </div>
</template>

<style scoped>
.demo {
  font-family: inherit;
}

.demo-scenes {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 10px;
  margin-top: 18px;
}

.demo-scene {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 11px 12px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--surface);
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    border-color 0.14s ease,
    box-shadow 0.14s ease,
    transform 0.14s ease,
    background 0.14s ease;
}

.demo-scene:hover {
  border-color: var(--brand-line);
  box-shadow: var(--shadow-sm);
  transform: translateY(-1px);
}

.demo-scene.active {
  border-color: var(--brand);
  background: linear-gradient(155deg, var(--brand-soft) 0%, var(--surface) 72%);
  box-shadow:
    0 0 0 1px var(--brand),
    var(--shadow-sm);
}

.demo-scene-index {
  display: inline-grid;
  place-items: center;
  flex: none;
  width: 26px;
  height: 26px;
  border-radius: 8px;
  background: var(--surface-3);
  color: var(--ink-3);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 600;
}

.demo-scene.active .demo-scene-index {
  background: var(--brand);
  color: #fff;
}

.demo-scene-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.demo-scene-body strong {
  overflow: hidden;
  font-size: 12.5px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.demo-scene-body small {
  color: var(--ink-3);
  font-family: var(--font-mono);
  font-size: 10px;
}

.demo-detail {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
  align-items: start;
  gap: 32px;
  margin-top: 14px;
  padding: 20px 24px;
  border: 1px solid var(--line);
  border-radius: 16px;
  background: var(--surface);
  box-shadow: var(--shadow-sm);
}

.demo-detail-copy {
  min-width: 0;
}

.demo-copy-kicker {
  color: var(--brand-ink);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
}

.demo-detail-copy p {
  margin: 8px 0 0;
  color: var(--ink-2);
  font-size: 13.5px;
  line-height: 1.7;
}

.demo-copy-steps {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.demo-copy-steps li {
  display: flex;
  align-items: center;
  gap: 9px;
  color: var(--ink-2);
  font-size: 13px;
}

.demo-copy-steps li span {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 6px;
  background: var(--surface-3);
  color: var(--ink-3);
  font-family: var(--font-mono);
  font-size: 9.5px;
  font-weight: 600;
}

@media (max-width: 1100px) {
  .demo-scenes {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 860px) {
  .demo-detail {
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
  }
}

@media (max-width: 560px) {
  .demo-scenes {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (prefers-reduced-motion: reduce) {
  .demo-scene {
    transition: none;
  }

  .demo-scene:hover {
    transform: none;
  }
}
</style>
