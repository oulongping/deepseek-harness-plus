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
  <section>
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
        <table>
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
              <td>
                <div class="cell-strong">{{ instance.username }}</div>
                <div class="cell-muted">{{ instance.displayName }}</div>
              </td>
              <td class="cell-mono">{{ instance.dshInstance }}</td>
              <td class="cell-muted">
                <a v-if="instance.hostUrl" :href="instance.hostUrl" target="_blank" rel="noreferrer">
                  {{ instance.hostUrl }}
                </a>
                <template v-else>—</template>
              </td>
              <td>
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
