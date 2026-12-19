<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { deleteDiagnostic, fetchDiagnostics, type DiagnosticRow } from '../api'
import { confirmAction } from '../confirm'
import { t } from '../i18n'

const PAGE_SIZE = 30

const items = ref<DiagnosticRow[]>([])
const total = ref(0)
const page = ref(0)
const loading = ref(false)
const error = ref('')
const notice = ref('')
const query = ref('')
const selected = ref<DiagnosticRow | null>(null)
const deleting = ref('')

const pageCount = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)))

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const result = await fetchDiagnostics(query.value.trim(), page.value, PAGE_SIZE)
    items.value = result.items
    total.value = result.total
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    loading.value = false
  }
}

function search(): void {
  page.value = 0
  void load()
}

function goPage(next: number): void {
  page.value = Math.max(0, Math.min(pageCount.value - 1, next))
  void load()
}

async function remove(row: DiagnosticRow): Promise<void> {
  if (!await confirmAction({
    title: t('删除诊断记录'),
    message: t('删除 {target} 的这条诊断记录？删除后不可恢复。', { target: row.username || row.deviceName || row.deviceId }),
    confirmText: t('删除'),
  })) return
  deleting.value = row.id
  error.value = ''
  try {
    await deleteDiagnostic(row.id)
    if (selected.value?.id === row.id) selected.value = null
    notice.value = t('诊断记录已删除')
    await load()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    deleting.value = ''
  }
}

function formatTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString()
}

onMounted(load)
</script>

<template>
  <section class="page">
    <div class="page-head">
      <div>
        <h1 class="page-title">{{ t('客户端诊断') }}</h1>
        <p class="page-sub">{{ t('查看客户端上传的脱敏诊断报告，用于排查版本、策略与运行环境问题。') }}</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn" :disabled="loading" @click="load">
          <svg class="i"><use href="#i-download" /></svg>
          {{ t('刷新') }}
        </button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="notice" class="alert" role="status">{{ notice }}</div>

    <article class="card">
      <div class="toolbar">
        <div class="field-search">
          <svg class="i"><use href="#i-search" /></svg>
          <input
            v-model="query"
            class="input"
            :placeholder="t('搜索账号')"
            :aria-label="t('搜索诊断记录')"
            @keyup.enter="search"
          >
        </div>
        <button type="button" class="btn btn-sm" @click="search">{{ t('搜索') }}</button>
        <span class="filter-count spacer tiny muted">
          {{ t('共 {count} 条记录', { count: total }) }}
        </span>
      </div>

      <div class="table-wrap">
        <table v-table-labels>
          <thead>
            <tr>
              <th>{{ t('时间') }}</th>
              <th>{{ t('账号') }}</th>
              <th>{{ t('设备') }}</th>
              <th>{{ t('平台 / 版本') }}</th>
              <th>{{ t('类型') }}</th>
              <th>{{ t('摘要') }}</th>
              <th class="num">{{ t('操作') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="!items.length">
              <td colspan="7" class="muted">{{ loading ? t('加载中…') : t('暂无诊断记录') }}</td>
            </tr>
            <tr v-for="row in items" :key="row.id">
              <td class="nowrap">{{ formatTime(row.createdAt) }}</td>
              <td>
                <div>{{ row.displayName || row.username }}</div>
                <div class="muted tiny">{{ row.username }}</div>
              </td>
              <td>
                <div>{{ row.deviceName || '—' }}</div>
                <div class="muted tiny">{{ row.deviceId || '—' }}</div>
              </td>
              <td>
                <div>{{ row.platform || '—' }} / {{ row.arch || '—' }}</div>
                <div class="muted tiny">{{ row.appVersion || '—' }}</div>
              </td>
              <td><span class="badge">{{ row.kind }}</span></td>
              <td>{{ row.message || '—' }}</td>
              <td class="num">
                <button type="button" class="btn-link" @click="selected = row">{{ t('查看') }}</button>
                <button
                  type="button"
                  class="btn-link danger"
                  :disabled="deleting === row.id"
                  @click="remove(row)"
                >
                  {{ deleting === row.id ? t('删除中…') : t('删除') }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-if="pageCount > 1" class="toolbar">
        <button type="button" class="btn btn-sm" :disabled="page <= 0" @click="goPage(page - 1)">{{ t('上一页') }}</button>
        <span class="tiny muted">{{ t('第 {page} / {pages} 页', { page: page + 1, pages: pageCount }) }}</span>
        <button type="button" class="btn btn-sm" :disabled="page >= pageCount - 1" @click="goPage(page + 1)">{{ t('下一页') }}</button>
      </div>
    </article>

    <template v-if="selected">
      <div class="drawer-backdrop" @click="selected = null"></div>
      <aside class="drawer wide" role="dialog" aria-modal="true" :aria-label="t('诊断详情')">
        <div class="drawer-form">
          <header class="drawer-head">
            <div>
              <div class="drawer-title">{{ t('诊断详情') }} · {{ selected.deviceName || selected.username }}</div>
              <div class="drawer-sub">
                {{ formatTime(selected.createdAt) }} · {{ selected.platform }} {{ selected.arch }} · {{ selected.appVersion }}
              </div>
            </div>
            <button type="button" class="modal-close" :aria-label="t('关闭')" @click="selected = null">×</button>
          </header>
          <div class="drawer-body">
            <p>{{ selected.message }}</p>
            <pre class="code">{{ selected.detail || t('（无详情）') }}</pre>
          </div>
        </div>
      </aside>
    </template>
  </section>
</template>
