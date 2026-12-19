<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { fetchProvisionBundle, listInstances, type InstanceInfo } from '../api'

const items = ref<InstanceInfo[]>([])
const loading = ref(false)
const error = ref('')
const query = ref('')
const statusFilter = ref<'ALL' | 'ACTIVE' | 'DISABLED'>('ALL')
const selectedInstance = ref<InstanceInfo | null>(null)

const activeCount = computed(() => items.value.filter((instance) => instance.status === 'ACTIVE').length)
const disabledCount = computed(() => items.value.filter((instance) => instance.status !== 'ACTIVE').length)
const hostUrlCount = computed(() => items.value.filter((instance) => instance.hostUrl !== null).length)

const filteredItems = computed(() => {
  const needle = query.value.trim().toLowerCase()
  return items.value.filter((instance) => {
    if (statusFilter.value !== 'ALL' && instance.status !== statusFilter.value) return false
    if (needle === '') return true
    return [instance.username, instance.displayName, instance.dshInstance, instance.hostUrl ?? '']
      .some((value) => value.toLowerCase().includes(needle))
  })
})

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    items.value = await listInstances()
    if (selectedInstance.value) {
      selectedInstance.value =
        items.value.find((item) => item.userId === selectedInstance.value?.userId) ?? null
    }
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    loading.value = false
  }
}

async function copyHost(url: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(url)
  } catch {
    // Clipboard access can be unavailable in non-secure contexts.
  }
}

const provisioning = ref(false)

async function downloadBundle(instance: InstanceInfo): Promise<void> {
  provisioning.value = true
  error.value = ''
  try {
    const bundle = await fetchProvisionBundle(instance.userId)
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `dsh-provision-${instance.username}.json`
    anchor.click()
    URL.revokeObjectURL(url)
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    provisioning.value = false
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
        <button type="button" class="btn" :disabled="loading" @click="load">
          <svg class="i"><use href="#i-refresh" /></svg>
          {{ loading ? '刷新中…' : '刷新' }}
        </button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>

    <div class="metrics">
      <article class="metric">
        <div class="metric-label">
          <span class="metric-icon brand"><svg class="i"><use href="#i-server" /></svg></span>已绑定实例
        </div>
        <div class="metric-value">{{ items.length }}</div>
        <div class="metric-foot">账号与专属 Host 的绑定</div>
      </article>

      <article class="metric">
        <div class="metric-label">
          <span class="metric-icon ok"><svg class="i"><use href="#i-shield" /></svg></span>启用
        </div>
        <div class="metric-value">{{ activeCount }}</div>
        <div class="metric-foot">可正常连接 Host</div>
      </article>

      <article class="metric">
        <div class="metric-label">
          <span class="metric-icon bad"><svg class="i"><use href="#i-shield" /></svg></span>禁用
        </div>
        <div class="metric-value">{{ disabledCount }}</div>
        <div class="metric-foot">已停止实例访问</div>
      </article>

      <article class="metric">
        <div class="metric-label">
          <span class="metric-icon info"><svg class="i"><use href="#i-monitor" /></svg></span>Host URL
        </div>
        <div class="metric-value">{{ hostUrlCount }}</div>
        <div class="metric-foot">已配置访问地址</div>
      </article>
    </div>

    <div class="callout">
      <svg><use href="#i-info" /></svg>
      <span>
        实例标识为账号的专属 audience，客户端登录时用它换取访问令牌。修改实例标识后需要同步更新 Host 配置，否则会返回
        <span class="mono">invalid_audience</span>。
      </span>
    </div>

    <article class="card">
      <div class="toolbar">
        <div class="field-search">
          <svg class="i"><use href="#i-search" /></svg>
          <input v-model="query" class="input" placeholder="搜索账号、实例标识或 Host" aria-label="搜索实例" />
        </div>
        <div class="seg" role="group" aria-label="实例状态">
          <button type="button" :class="{ active: statusFilter === 'ALL' }" @click="statusFilter = 'ALL'">全部</button>
          <button type="button" :class="{ active: statusFilter === 'ACTIVE' }" @click="statusFilter = 'ACTIVE'">启用</button>
          <button type="button" :class="{ active: statusFilter === 'DISABLED' }" @click="statusFilter = 'DISABLED'">禁用</button>
        </div>
        <span class="spacer tiny muted">显示 <b class="num">{{ filteredItems.length }}</b> 个实例</span>
      </div>
      <div class="table-wrap">
        <table v-table-labels class="instances-table">
          <thead>
            <tr>
              <th>账号</th>
              <th>实例标识</th>
              <th>Host URL</th>
              <th>状态</th>
              <th style="width: 44px"></th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="loading">
              <td colspan="5">
                <div class="loading-row"><span class="spinner" aria-hidden="true"></span>加载中…</div>
              </td>
            </tr>
            <tr v-else-if="filteredItems.length === 0">
              <td colspan="5">
                <div class="empty">
                  <span class="empty-icon">
                    <svg viewBox="0 0 24 24"><use href="#i-server" /></svg>
                  </span>
                  <span class="empty-title">没有匹配的绑定实例</span>
                  <span class="empty-sub">调整筛选条件，或在“用户管理”中为账号填写实例标识与 Host URL。</span>
                </div>
              </td>
            </tr>
            <tr
              v-for="instance in filteredItems"
              :key="instance.userId"
              class="row-click"
              @click="selectedInstance = instance"
            >
              <td class="cell-main">
                <div class="cell-flex">
                  <span class="avatar" aria-hidden="true">
                    {{ (instance.displayName || instance.username).slice(0, 1).toUpperCase() }}
                  </span>
                  <span class="cell-stack">
                    <span class="cell-title break-text">{{ instance.displayName }}</span>
                    <span class="cell-sub break-text">{{ instance.username }}</span>
                  </span>
                </div>
              </td>
              <td class="cell-mono break-text">{{ instance.dshInstance }}</td>
              <td class="cell-muted url-cell">
                <span v-if="instance.hostUrl" class="row">
                  <span class="mono break-text">{{ instance.hostUrl }}</span>
                  <button
                    type="button"
                    class="btn btn-ghost btn-sm btn-icon"
                    aria-label="复制 Host URL"
                    title="复制 Host URL"
                    @click.stop="copyHost(instance.hostUrl)"
                  >
                    <svg class="i"><use href="#i-copy" /></svg>
                  </button>
                </span>
                <template v-else>—</template>
              </td>
              <td>
                <span class="badge" :class="instance.status === 'ACTIVE' ? 'badge-ok' : 'badge-bad'">
                  <span class="dot"></span>{{ instance.status === 'ACTIVE' ? '启用' : '禁用' }}
                </span>
              </td>
              <td>
                <button
                  type="button"
                  class="btn btn-ghost btn-sm btn-icon"
                  aria-label="查看实例详情"
                  title="查看详情"
                  @click.stop="selectedInstance = instance"
                >
                  <svg class="i"><use href="#i-chevron-r" /></svg>
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="card-foot">
        <span>共 {{ items.length }} 个绑定实例 · 当前筛选显示 {{ filteredItems.length }} 个</span>
        <span>点击行查看绑定详情与连通性测试</span>
      </div>
    </article>

    <template v-if="selectedInstance">
      <div class="drawer-backdrop" @click="selectedInstance = null"></div>
      <aside class="drawer" role="dialog" aria-modal="true" aria-label="实例绑定详情">
        <header class="drawer-head">
          <div>
            <div class="drawer-title">{{ selectedInstance.displayName }}</div>
            <div class="drawer-sub">{{ selectedInstance.username }} · {{ selectedInstance.dshInstance }}</div>
          </div>
          <button type="button" class="modal-close" aria-label="关闭" @click="selectedInstance = null">×</button>
        </header>
        <div class="drawer-body">
          <div class="drawer-section">
            <div class="sec-title">绑定关系</div>
            <dl class="dl">
              <dt>账号</dt>
              <dd>{{ selectedInstance.displayName }} · {{ selectedInstance.username }}</dd>
              <dt>实例标识</dt>
              <dd class="mono">{{ selectedInstance.dshInstance }}</dd>
              <dt>Host URL</dt>
              <dd>
                <span v-if="selectedInstance.hostUrl" class="row">
                  <a
                    class="instance-link mono grow"
                    :href="selectedInstance.hostUrl"
                    target="_blank"
                    rel="noreferrer"
                  >{{ selectedInstance.hostUrl }}</a>
                  <button
                    type="button"
                    class="btn btn-sm"
                    @click="copyHost(selectedInstance.hostUrl)"
                  >复制</button>
                </span>
                <template v-else>—</template>
              </dd>
              <dt>状态</dt>
              <dd>
                <span class="badge" :class="selectedInstance.status === 'ACTIVE' ? 'badge-ok' : 'badge-bad'">
                  <span class="dot"></span>{{ selectedInstance.status === 'ACTIVE' ? '启用' : '禁用' }}
                </span>
              </dd>
            </dl>
          </div>
          <div class="drawer-section">
            <div class="sec-title">配置提示</div>
            <div class="callout neutral">
              <svg><use href="#i-info" /></svg>
              <span>客户端登录时使用实例标识作为 audience。修改实例标识后需同步更新 Host 配置。</span>
            </div>
          </div>
        </div>
        <footer class="drawer-foot">
          <button type="button" class="btn" @click="selectedInstance = null">关闭</button>
          <span class="grow"></span>
          <button
            type="button"
            class="btn btn-primary"
            :disabled="provisioning"
            @click="downloadBundle(selectedInstance)"
          >
            {{ provisioning ? '生成中…' : '下载部署包' }}
          </button>
        </footer>
      </aside>
    </template>
  </section>
</template>

<style scoped>
.instances-table {
  table-layout: fixed;
}

.instances-table th:nth-child(1) {
  width: 24%;
}

.instances-table th:nth-child(2) {
  width: 26%;
}

.instances-table th:nth-child(4) {
  width: 88px;
}

.instances-table tbody tr {
  cursor: pointer;
}

.url-cell {
  max-width: 380px;
}

.instance-link {
  color: var(--brand);
  overflow-wrap: anywhere;
  word-break: break-word;
  text-decoration: underline;
  text-underline-offset: 2px;
}

@media (max-width: 1280px) {
  .instances-table {
    table-layout: auto;
  }

  .url-cell {
    max-width: 100%;
  }
}
</style>
