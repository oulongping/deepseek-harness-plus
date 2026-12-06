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
    <div class="page-header">
      <div>
        <h1>实例</h1>
        <p>查看账号与其专属 DSH Host 的绑定关系。实例标识必须与 Host 配置中的 audience 一致。</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn" @click="load">刷新</button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>

    <div class="card">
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
                  class="badge"
                  :class="instance.status === 'ACTIVE' ? 'badge-success' : 'badge-danger'"
                >{{ instance.status === 'ACTIVE' ? '启用' : '禁用' }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>
</template>
