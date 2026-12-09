<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { listInstances, type InstanceInfo } from '../api'

const items = ref<InstanceInfo[]>([])
const loading = ref(false)
const error = ref('')

const activeCount = computed(() => items.value.filter((instance) => instance.status === 'ACTIVE').length)
const disabledCount = computed(() => items.value.filter((instance) => instance.status !== 'ACTIVE').length)
const hostUrlCount = computed(() => items.value.filter((instance) => instance.hostUrl !== null).length)

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    items.value = await listInstances()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<template>
  <section class="page">
    <div class="page-head">
      <div>
        <h1 class="page-title">实例绑定</h1>
        <p class="page-sub">查看账号与其专属 DSH Host 的绑定关系。实例标识必须与 Host 配置中的 audience 一致。</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn" @click="load">刷新</button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>

    <div class="stat-grid cols-4">
      <article class="stat">
        <div class="stat-head">
          <span class="stat-label">已绑定实例</span>
          <span class="stat-icon">
            <svg viewBox="0 0 24 24"><use href="#i-server" /></svg>
          </span>
        </div>
        <div class="stat-value">{{ items.length }}</div>
        <div class="stat-foot">账号与专属 Host 的绑定</div>
      </article>

      <article class="stat">
        <div class="stat-head">
          <span class="stat-label">启用</span>
          <span class="stat-icon ok">
            <svg viewBox="0 0 24 24"><use href="#i-shield" /></svg>
          </span>
        </div>
        <div class="stat-value">{{ activeCount }}</div>
        <div class="stat-foot">可正常连接 Host</div>
      </article>

      <article class="stat">
        <div class="stat-head">
          <span class="stat-label">禁用</span>
          <span class="stat-icon bad">
            <svg viewBox="0 0 24 24"><use href="#i-shield" /></svg>
          </span>
        </div>
        <div class="stat-value">{{ disabledCount }}</div>
        <div class="stat-foot">已停止实例访问</div>
      </article>

      <article class="stat">
        <div class="stat-head">
          <span class="stat-label">Host URL</span>
          <span class="stat-icon info">
            <svg viewBox="0 0 24 24"><use href="#i-monitor" /></svg>
          </span>
        </div>
        <div class="stat-value">{{ hostUrlCount }}</div>
        <div class="stat-foot">已配置访问地址</div>
      </article>
    </div>

    <article class="card">
      <header class="card-head">
        <div>
          <div class="card-title">实例列表</div>
          <div class="card-sub">账号、实例标识与 Host 访问地址</div>
        </div>
        <span class="badge">{{ items.length }} 个实例</span>
      </header>
      <div class="table-wrap">
        <table v-table-labels class="instances-table">
          <thead>
            <tr>
              <th>用户</th>
              <th>实例标识</th>
              <th>Host URL</th>
              <th>状态</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="loading">
              <td colspan="4">
                <div class="loading-row"><span class="spinner" aria-hidden="true"></span>加载中…</div>
              </td>
            </tr>
            <tr v-else-if="items.length === 0">
              <td colspan="4">
                <div class="empty">
                  <span class="empty-icon">
                    <svg viewBox="0 0 24 24"><use href="#i-server" /></svg>
                  </span>
                  <span class="empty-title">还没有绑定实例的账号</span>
                  <span class="empty-sub">在“用户管理”中为账号填写实例标识与 Host URL 后，这里会显示绑定关系。</span>
                </div>
              </td>
            </tr>
            <tr v-for="instance in items" :key="instance.userId">
              <td class="cell-main">
                <div class="cell-stack">
                  <span class="cell-title break-text">{{ instance.username }}</span>
                  <span class="cell-sub break-text">{{ instance.displayName }}</span>
                </div>
              </td>
              <td class="cell-mono break-text">{{ instance.dshInstance }}</td>
              <td class="cell-muted url-cell">
                <a
                  v-if="instance.hostUrl"
                  class="instance-link"
                  :href="instance.hostUrl"
                  target="_blank"
                  rel="noreferrer"
                >
                  {{ instance.hostUrl }}
                </a>
                <template v-else>—</template>
              </td>
              <td>
                <span
                  class="badge"
                  :class="instance.status === 'ACTIVE' ? 'badge-ok' : 'badge-bad'"
                >
                  <span class="dot"></span>{{ instance.status === 'ACTIVE' ? '启用' : '禁用' }}
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </article>
  </section>
</template>

<style scoped>
.instances-table {
  table-layout: fixed;
}

.instances-table th:nth-child(1) {
  width: 22%;
}

.instances-table th:nth-child(2) {
  width: 28%;
}

.instances-table th:nth-child(4) {
  width: 88px;
}

.url-cell {
  max-width: 380px;
}

.instance-link {
  min-width: 0;
  overflow-wrap: anywhere;
  word-break: break-word;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.instance-link:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 3px;
  border-radius: 2px;
}

@media (max-width: 1100px) {
  .instances-table {
    table-layout: auto;
  }

  .url-cell {
    max-width: 100%;
  }
}
</style>
