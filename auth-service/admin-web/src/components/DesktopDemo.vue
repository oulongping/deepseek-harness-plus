<script setup lang="ts">
import DesktopDemoPlayer from './DesktopDemoPlayer.vue'
import { scenarios } from './desktop-demo-scenarios'

function formatTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}
</script>

<template>
  <div class="demo">
    <div class="demo-list">
      <article
        v-for="(scenario, index) in scenarios"
        :key="scenario.id"
        class="demo-row"
        :class="{ reverse: index % 2 === 1 }"
      >
        <div class="demo-copy">
          <span class="demo-copy-kicker">场景 {{ String(index + 1).padStart(2, '0') }}</span>
          <h3>{{ scenario.title }}</h3>
          <p>{{ scenario.summary }}</p>
          <ol class="demo-copy-steps">
            <li v-for="(step, stepIndex) in scenario.steps" :key="step.at">
              <span>{{ String(stepIndex + 1).padStart(2, '0') }}</span>
              {{ step.label }}
            </li>
          </ol>
          <div class="demo-copy-foot">
            <span class="demo-copy-duration">{{ formatTime(scenario.duration) }}</span>
            <span>独立场景演示 · 自动循环播放</span>
          </div>
        </div>
        <div class="demo-video">
          <DesktopDemoPlayer :scenario="scenario" />
        </div>
      </article>
    </div>
  </div>
</template>

<style scoped>
.demo {
  font-family: inherit;
}

.demo-list {
  display: flex;
  flex-direction: column;
  gap: 64px;
}

.demo-row {
  display: grid;
  grid-template-columns: minmax(0, 330px) minmax(0, 1fr);
  align-items: center;
  gap: 44px;
}

.demo-row.reverse {
  grid-template-columns: minmax(0, 1fr) minmax(0, 330px);
}

.demo-row.reverse .demo-copy {
  order: 2;
}

.demo-row.reverse .demo-video {
  order: 1;
}

.demo-copy {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-width: 0;
}

.demo-copy-kicker {
  color: var(--brand-ink);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
}

.demo-copy h3 {
  margin: 10px 0 0;
  color: var(--ink);
  font-size: 24px;
  font-weight: 600;
  letter-spacing: -0.02em;
}

.demo-copy p {
  margin: 10px 0 0;
  color: var(--ink-2);
  font-size: 14px;
  line-height: 1.75;
}

.demo-copy-steps {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 18px 0 0;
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

.demo-copy-foot {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 18px;
  color: var(--ink-3);
  font-size: 11.5px;
}

.demo-copy-duration {
  padding: 3px 8px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--ink-2);
  font-family: var(--font-mono);
  font-size: 10px;
}

.demo-video {
  min-width: 0;
}

@media (max-width: 960px) {
  .demo-list {
    gap: 44px;
  }

  .demo-row,
  .demo-row.reverse {
    grid-template-columns: minmax(0, 1fr);
    gap: 20px;
  }

  .demo-row.reverse .demo-copy {
    order: 0;
  }

  .demo-row.reverse .demo-video {
    order: 1;
  }

  .demo-copy h3 {
    font-size: 21px;
  }
}
</style>
