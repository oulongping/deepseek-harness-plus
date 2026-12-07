<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { listInstances, type InstanceInfo } from '../api'

const items = ref<InstanceInfo[]>([])
const loading = ref(false)
const error = ref('')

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
  <section class="instances-page">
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

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">已绑定实例</div>
        <div class="kpi-value">{{ items.length }}</div>
        <div class="kpi-foot">账号与专属 Host 的绑定</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">启用</div>
        <div class="kpi-value">{{ items.filter((instance) => instance.status === 'ACTIVE').length }}</div>
        <div class="kpi-foot">可正常连接 Host</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">禁用</div>
        <div class="kpi-value">{{ items.filter((instance) => instance.status !== 'ACTIVE').length }}</div>
        <div class="kpi-foot">已停止实例访问</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Host URL</div>
        <div class="kpi-value">{{ items.filter((instance) => instance.hostUrl !== null).length }}</div>
        <div class="kpi-foot">已配置访问地址</div>
      </div>
    </div>

    <div class="panel mt-12">
      <div class="panel-head">
        <div class="panel-title">实例列表</div>
        <span class="tag">{{ items.length }} 个实例</span>
      </div>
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
              <td colspan="4" class="empty">加载中…</td>
            </tr>
            <tr v-else-if="items.length === 0">
              <td colspan="4" class="empty">还没有绑定实例的账号</td>
            </tr>
            <tr v-for="instance in items" :key="instance.userId">
              <td class="cell-main">
                <div class="cell-stack">
                  <div class="cell-strong break-text">{{ instance.username }}</div>
                  <div class="cell-muted break-text">{{ instance.displayName }}</div>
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
              <td class="status-cell">
                <span
                  class="tag"
                  :class="instance.status === 'ACTIVE' ? 'tag-ok' : 'tag-bad'"
                >{{ instance.status === 'ACTIVE' ? '启用' : '禁用' }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>
</template>

<style scoped>
.panel-head {
  flex-wrap: wrap;
}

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

.cell-stack {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.break-text,
.instance-link {
  min-width: 0;
  overflow-wrap: anywhere;
  word-break: break-word;
}

.url-cell {
  max-width: 380px;
}

.instance-link {
  display: inline;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.instance-link:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 3px;
  border-radius: 2px;
}

@media (max-width: 1100px) {
  .instances-table {
    table-layout: auto;
  }

  .instances-table.data-table td.cell-main {
    display: block;
  }

  .instances-table.data-table td.cell-main::before {
    display: none;
  }

  .instances-table.data-table td.status-cell:last-child::before {
    display: block;
  }

  .url-cell {
    max-width: 100%;
  }
}

@media (max-width: 480px) {
  .instances-page .kpi-grid {
    gap: 9px;
  }

  .instances-page .kpi-card {
    padding: 13px;
  }

  .instances-page .kpi-foot {
    line-height: 1.45;
  }
}
</style>
