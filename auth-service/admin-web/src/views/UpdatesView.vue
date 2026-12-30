<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import {
  fetchClientSummary,
  fetchDesktopUpdatePackages,
  fetchEnterpriseConfig,
  fetchUpdateHistory,
  fetchUpdateRollout,
  deleteDesktopUpdatePackage,
  deleteUpdateRelease,
  desktopUpdateDownloadUrl,
  publishUpdate,
  rollbackUpdate,
  saveEnterpriseConfig,
  uploadDesktopUpdatePackage,
  type ClientSummary,
  type DesktopUpdatePackageRow,
  type EnterpriseConfig,
  type UpdateChannel,
  type UpdateCheck,
  type UpdateReleaseRow,
  type UpdateRollout,
} from '../api'
import { confirmAction } from '../confirm'
import { formatDate } from '../format'
import { useUnsavedChanges } from '../unsaved'

interface EditableUpdate extends UpdateChannel {
  releaseNotesText: string
}

const HISTORY_PAGE_SIZE = 8

const config = ref<EnterpriseConfig | null>(null)
const updates = ref<EditableUpdate[]>([])
const summary = ref<ClientSummary | null>(null)
const history = ref<UpdateReleaseRow[]>([])
const rollout = ref<UpdateRollout | null>(null)
const loading = ref(false)
const activeTab = ref<'channels' | 'installers' | 'history'>('channels')
const saving = ref(false)
const publishing = ref('')
const rollingBack = ref('')
const rollbackEntry = ref<UpdateReleaseRow | null>(null)
const rollbackReason = ref('')
const rollbackError = ref('')
const deleting = ref('')
const pausing = ref(false)
const error = ref('')
const notice = ref('')
const historyChannel = ref('')
const historyQuery = ref('')
const historyPage = ref(1)
const packages = ref<DesktopUpdatePackageRow[]>([])
const CUSTOM_VERSION = '__custom__'
const uploadChannel = ref('stable')
const uploadVersion = ref('')
const uploadCustomVersion = ref('')
const uploadTarget = ref('win-x64')
const platformFilter = ref('win-x64')
const historyPlatform = ref('')
const uploadFile = ref<File | null>(null)
const uploading = ref(false)
const deletingPackage = ref('')
const fileInput = ref<HTMLInputElement | null>(null)
const dragActive = ref(false)
const editingChannel = ref<number | null>(null)
const channelDraft = ref<EditableUpdate | null>(null)
const channelIsNew = ref(false)
const draftFiles = ref<Record<string, File>>({})
const draftFileInput = ref<HTMLInputElement | null>(null)
const draftFileTarget = ref<string | null>(null)
const draftDragTarget = ref<string | null>(null)
const installerUploadOpen = ref(false)
const rolloutHighlight = ref(false)
const rolloutTarget = ref('')
let rolloutHighlightTimer: number | undefined

const hasUnsavedEdits = computed(
  () => channelDraft.value !== null || (installerUploadOpen.value && uploadFile.value !== null),
)
useUnsavedChanges(hasUnsavedEdits)

const uploadChannelOptions = computed(() => {
  const channels = new Map<string, string>()
  for (const row of config.value?.updates ?? []) {
    const channel = row.channel.trim()
    if (channel === '') continue
    const key = channel.toLowerCase()
    if (!channels.has(key)) channels.set(key, channel)
  }
  return [...channels.values()].sort((left, right) => left.localeCompare(right))
})

function uploadVersionsForChannel(channelName: string): string[] {
  const channel = channelName.trim().toLowerCase()
  const versions = new Set<string>()
  if (channel !== '') {
    const collect = (rowChannel: string, version: string): void => {
      if (rowChannel.trim().toLowerCase() !== channel) return
      const normalized = version.trim()
      if (normalized !== '') versions.add(normalized)
    }
    for (const row of config.value?.updates ?? []) collect(row.channel, row.version)
    for (const row of history.value) collect(row.channel, row.version)
    for (const row of packages.value) collect(row.channel, row.version)
  }
  return [...versions].sort((left, right) => right.localeCompare(left, undefined, { numeric: true }))
}

const uploadVersionOptions = computed(() => uploadVersionsForChannel(uploadChannel.value))

const resolvedUploadVersion = computed(() =>
  uploadVersion.value === CUSTOM_VERSION ? uploadCustomVersion.value.trim() : uploadVersion.value.trim(),
)

function syncUploadSelection(): void {
  const channels = uploadChannelOptions.value
  if (channels.length > 0) {
    const current = channels.find(
      (channel) => channel.toLowerCase() === uploadChannel.value.trim().toLowerCase(),
    )
    uploadChannel.value = current ?? channels[0]!
  }
  if (uploadVersion.value === CUSTOM_VERSION) return
  const versions = uploadVersionOptions.value
  if (!versions.includes(uploadVersion.value)) {
    uploadVersion.value = versions[0] ?? ''
  }
}

function onUploadChannelChange(event: Event): void {
  const channel = (event.target as HTMLSelectElement).value
  uploadVersion.value = uploadVersionsForChannel(channel)[0] ?? ''
  uploadCustomVersion.value = ''
}

function openInstallerUpload(): void {
  syncUploadSelection()
  installerUploadOpen.value = true
}

function targetLabel(target: string): string {
  if (target === 'win-x64') return 'Windows · x64'
  if (target === 'win-arm64') return 'Windows · arm64'
  if (target === 'mac-arm64') return 'macOS · arm64'
  if (target === 'mac-x64') return 'macOS · x64'
  if (target === 'linux-x64') return 'Linux · x64'
  return target
}

function channelBadgeTone(channel: string): string {
  if (channel === 'stable') return 'badge-ok'
  if (channel === 'beta') return 'badge-warn'
  return 'badge-outline'
}

const currentReleaseIds = computed(() => {
  const ids = new Set<string>()
  for (const [index, row] of updates.value.entries()) {
    if (currentTargetsForIndex(index).length === 0) continue
    const entry = history.value.find(
      (item) =>
        item.channel === row.channel &&
        item.version === row.version &&
        (item.target ?? '') === (row.target ?? ''),
    )
    if (entry !== undefined) ids.add(entry.id)
  }
  return ids
})

function isCurrentRelease(entry: UpdateReleaseRow): boolean {
  return currentReleaseIds.value.has(entry.id)
}

function historyState(entry: UpdateReleaseRow): { label: string; tone: string } {
  if (!isCurrentRelease(entry)) return { label: '历史', tone: '' }
  const index = updates.value.findIndex(
    (row) =>
      row.channel === entry.channel &&
      row.version === entry.version &&
      (row.target ?? '') === (entry.target ?? ''),
  )
  const current = index >= 0 ? updates.value[index] : undefined
  if (current?.paused) return { label: '已暂停', tone: 'badge-warn' }
  return { label: '当前版本', tone: 'badge-ok' }
}

function releaseSummary(entry: UpdateReleaseRow): string {
  const summary = (entry.notes ?? '').trim()
  if (summary !== '') return summary
  return (entry.releaseNotes ?? [])
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .join(' · ')
}

function entryProgress(entry: UpdateReleaseRow): string {
  if (
    isCurrentRelease(entry) &&
    rollout.value &&
    rollout.value.update.channel === entry.channel &&
    rollout.value.update.version === entry.version &&
    (rollout.value.update.target ?? '') === (entry.target ?? '')
  ) {
    return `${rollout.value.upgraded} / ${rollout.value.target}`
  }
  return '—'
}

function releaseTargets(row: { channel: string; version: string; target: string }): string[] {
  const target = (row.target ?? '').trim()
  if (target !== '') return [target]
  const channel = row.channel.trim().toLowerCase()
  const version = row.version.trim().toLowerCase()
  return Array.from(
    new Set(
      packages.value
        .filter(
          (entry) =>
            entry.channel.trim().toLowerCase() === channel &&
            entry.version.trim().toLowerCase() === version,
        )
        .map((entry) => entry.target),
    ),
  )
}

const rolloutPlatform = computed(() => {
  if (!rollout.value) return ''
  return releaseTargets(rollout.value.update)
    .map((target) => targetLabel(target))
    .join(' / ')
})

function platformSummary(targets: string[]): string {
  if (targets.length === 0) return ''
  const families = new Set(targets.map((target) => target.split('-')[0]))
  if (families.has('win') && families.has('mac') && families.has('linux')) {
    return 'Windows、macOS、Linux'
  }
  return targets.map((target) => targetLabel(target)).join(' · ')
}

function rowPlatformText(row: { channel: string; version: string; target: string }): string {
  const targets = releaseTargets(row)
  return targets.length > 0 ? targets.map((target) => targetLabel(target)).join(' / ') : '未指定平台'
}

function selectedCurrentIndex(channel: string, target: string): number {
  const normalizedChannel = channel.trim().toLowerCase()
  const normalizedTarget = target.trim().toLowerCase()
  const published = (row: EditableUpdate): boolean =>
    row.publishedAt !== null &&
    row.version.trim() !== '' &&
    row.channel.trim().toLowerCase() === normalizedChannel
  if (normalizedTarget !== '') {
    const scoped = updates.value.findIndex(
      (row) => published(row) && row.target.trim().toLowerCase() === normalizedTarget,
    )
    if (scoped >= 0) return scoped
  }
  const legacy = updates.value.findIndex((row) => published(row) && row.target.trim() === '')
  if (legacy >= 0) return legacy
  return normalizedTarget === '' ? updates.value.findIndex(published) : -1
}

function currentTargetsForIndex(index: number): string[] {
  const policyChannel = (config.value?.clientPolicy.updateChannel ?? '').trim().toLowerCase()
  if (policyChannel === '') return []
  const row = updates.value[index]
  if (!row) return []
  let targets = PACKAGE_TARGETS.filter((target) => selectedCurrentIndex(policyChannel, target) === index)
  if ((row.target ?? '').trim() === '') {
    const packageTargets = releaseTargets(row)
    if (packageTargets.length > 0) {
      targets = targets.filter((target) => packageTargets.includes(target))
    }
  }
  return targets
}

function shortPublished(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const pad = (part: number): string => String(part).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} 发布`
}

const PACKAGE_TARGETS = ['win-x64', 'win-arm64', 'mac-arm64', 'mac-x64', 'linux-x64']
const PACKAGE_ACCEPT = '.exe,.msi,.dmg,.zip,.pkg,.AppImage,.deb,.rpm'

let dragDepth = 0

function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  if (size < 1024 * 1024 * 1024) return `${(size / 1024 / 1024).toFixed(1)} MB`
  return `${(size / 1024 / 1024 / 1024).toFixed(2)} GB`
}

function openFilePicker(): void {
  if (uploading.value) return
  fileInput.value?.click()
}

function acceptFile(files: File[]): void {
  const file = files[0]
  if (file === undefined) {
    error.value = '没有读取到文件，请重新选择安装包'
    return
  }
  // Browsers surface a dropped directory as a zero-byte entry.
  if (file.size === 0) {
    error.value = '无法读取该文件，请选择安装包文件而不是文件夹'
    return
  }
  uploadTarget.value = inferTargetFromFilename(file.name, uploadTarget.value)
  uploadFile.value = file
  error.value = ''
}

function onFileChange(event: Event): void {
  const input = event.target as HTMLInputElement
  const picked = Array.from(input.files ?? [])
  // Closing the picker without choosing keeps the current selection.
  if (picked.length === 0) return
  acceptFile(picked)
}

function onDragEnter(): void {
  if (uploading.value) return
  dragDepth += 1
  dragActive.value = true
}

function onDragOver(event: DragEvent): void {
  if (event.dataTransfer) event.dataTransfer.dropEffect = uploading.value ? 'none' : 'copy'
}

function onDragLeave(): void {
  dragDepth = Math.max(0, dragDepth - 1)
  if (dragDepth === 0) dragActive.value = false
}

function onDrop(event: DragEvent): void {
  dragDepth = 0
  dragActive.value = false
  if (uploading.value) return
  acceptFile(Array.from(event.dataTransfer?.files ?? []))
}

async function uploadPackage(): Promise<void> {
  if (uploadFile.value === null) {
    error.value = '请选择安装包文件'
    return
  }
  const version = resolvedUploadVersion.value
  if (version === '') {
    error.value = uploadVersion.value === CUSTOM_VERSION ? '请填写版本号' : '请选择版本'
    return
  }
  uploading.value = true
  error.value = ''
  notice.value = ''
  try {
    await uploadDesktopUpdatePackage({
      file: uploadFile.value,
      channel: uploadChannel.value,
      version,
      target: uploadTarget.value,
    })
    notice.value = `${uploadChannel.value} ${version} 安装包已上传`
    uploadFile.value = null
    if (fileInput.value) fileInput.value.value = ''
    installerUploadOpen.value = false
    await load()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    uploading.value = false
  }
}

async function removePackage(entry: DesktopUpdatePackageRow): Promise<void> {
  if (
    !(await confirmAction({
      title: '删除安装包',
      message: `确认删除 ${entry.channel} ${entry.version} (${entry.target}) 的安装包 ${entry.filename}？`,
      confirmText: '删除',
      danger: true,
    }))
  ) {
    return
  }
  deletingPackage.value = entry.id
  error.value = ''
  notice.value = ''
  try {
    await deleteDesktopUpdatePackage(entry.id)
    notice.value = '安装包已删除'
    await load()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    deletingPackage.value = ''
  }
}

function feedUrl(target: string, channel: string): string {
  return desktopUpdateDownloadUrl(`/api/enterprise/updates/feed/${encodeURIComponent(target)}/${encodeURIComponent(channel)}.yml`)
}

function feedBaseUrl(target: string): string {
  return desktopUpdateDownloadUrl(`/api/enterprise/updates/feed/${encodeURIComponent(target)}/`)
}

const historyChannels = computed(() =>
  Array.from(new Set(history.value.map((entry) => entry.channel))).sort(),
)
function entryMatchesPlatform(entry: UpdateReleaseRow, target: string): boolean {
  if (target === '') return true
  const entryTarget = (entry.target ?? '').trim()
  if (entryTarget !== '') return entryTarget === target
  return releaseTargets(entry).includes(target)
}

const filteredHistory = computed(() => {
  const keyword = historyQuery.value.trim().toLowerCase()
  return history.value.filter((entry) => {
    if (historyChannel.value !== '' && entry.channel !== historyChannel.value) return false
    if (!entryMatchesPlatform(entry, historyPlatform.value)) return false
    if (keyword === '') return true
    const haystack = [
      entry.channel,
      entry.version,
      rowPlatformText(entry),
      entry.notes ?? '',
      entry.rollbackReason ?? '',
      entry.createdBy ?? '',
      ...entry.releaseNotes,
    ]
      .join('\n')
      .toLowerCase()
    return haystack.includes(keyword)
  })
})
const historyPageCount = computed(() =>
  Math.max(1, Math.ceil(filteredHistory.value.length / HISTORY_PAGE_SIZE)),
)
const currentHistoryPage = computed(() =>
  Math.min(historyPage.value, historyPageCount.value),
)
const pagedHistory = computed(() => {
  const start = (currentHistoryPage.value - 1) * HISTORY_PAGE_SIZE
  return filteredHistory.value.slice(start, start + HISTORY_PAGE_SIZE)
})

function resetHistoryFilters(): void {
  historyChannel.value = ''
  historyPlatform.value = ''
  historyQuery.value = ''
  historyPage.value = 1
}

function changeHistoryPage(delta: number): void {
  const next = currentHistoryPage.value + delta
  if (next < 1 || next > historyPageCount.value) return
  historyPage.value = next
}

const channelCards = computed(() =>
  updates.value.map((row, index) => {
    const releasePlatforms = releaseTargets(row)
    const rowTarget = row.target.trim()
    const targets = summary.value?.targets ?? []
    const pool = targets.filter((entry) =>
      rowTarget !== ''
        ? entry.target === rowTarget
        : releasePlatforms.length > 0
          ? releasePlatforms.includes(entry.target)
          : true,
    )
    const total = pool.reduce((sum, entry) => sum + entry.count, 0)
    const installed = pool
      .filter((entry) => entry.version === row.version)
      .reduce((sum, entry) => sum + entry.count, 0)
    const percent = total === 0 ? 0 : Math.round((installed / total) * 100)
    const currentTargets = currentTargetsForIndex(index)
    return {
      ...row,
      index,
      releasePlatforms,
      hasPackage:
        rowTarget !== '' ? releasePlatforms.includes(rowTarget) : releasePlatforms.length > 0,
      total,
      installed,
      percent,
      currentTargets,
      isCurrent: currentTargets.length > 0,
      status: channelStatus(row, currentTargets),
    }
  }),
)

function cardMatchesPlatform(
  card: { target: string; releasePlatforms: string[] },
  target: string,
): boolean {
  if (target === '') return true
  const rowTarget = card.target.trim()
  if (rowTarget !== '') return rowTarget === target
  return card.releasePlatforms.includes(target)
}

function platformCardCount(target: string): number {
  return channelCards.value.filter((card) => cardMatchesPlatform(card, target)).length
}

async function selectPlatformFilter(target: string): Promise<void> {
  platformFilter.value = target
  if (target === '') return
  uploadTarget.value = target
  rolloutTarget.value = target
  try {
    rollout.value = await fetchUpdateRollout(target)
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  }
}

const channelSections = computed(() => {
  const sections = new Map<
    string,
    { name: string; cards: Array<(typeof channelCards.value)[number]> }
  >()
  for (const card of channelCards.value) {
    if (!cardMatchesPlatform(card, platformFilter.value)) continue
    const name = card.channel.trim() || '未命名通道'
    const key = name.toLowerCase()
    const existing = sections.get(key)
    if (existing) existing.cards.push(card)
    else sections.set(key, { name, cards: [card] })
  }
  return [...sections.values()]
    .map((section) => ({
      ...section,
      cards: [...section.cards].sort((left, right) => {
        if (left.isCurrent !== right.isCurrent) return left.isCurrent ? -1 : 1
        if (left.target !== right.target) return left.target.localeCompare(right.target)
        return (right.publishedAt ?? '').localeCompare(left.publishedAt ?? '')
      }),
    }))
    .sort((left, right) => {
      const leftCurrent = left.cards.some((card) => card.isCurrent)
      const rightCurrent = right.cards.some((card) => card.isCurrent)
      if (leftCurrent !== rightCurrent) return leftCurrent ? -1 : 1
      return left.name.localeCompare(right.name)
    })
})

function channelStatus(
  row: EditableUpdate,
  currentTargets: string[],
): { label: string; tone: string } {
  if (row.version.trim() === '') return { label: '未配置', tone: '' }
  if (row.publishedAt === null) return { label: '待发布', tone: 'badge-outline' }
  if (currentTargets.length > 0) {
    const platform = platformSummary(currentTargets)
    const base = platform === '' ? '当前版本' : `当前版本 · ${platform}`
    return row.paused
      ? { label: `${base} · 已暂停`, tone: 'badge-warn' }
      : { label: base, tone: 'badge-ok' }
  }
  return row.paused
    ? { label: '已发布 · 已暂停', tone: 'badge-warn' }
    : { label: '已发布', tone: 'badge-info' }
}

async function scrollToRollout(target: string): Promise<void> {
  if (rolloutTarget.value !== target) {
    rolloutTarget.value = target
    try {
      rollout.value = await fetchUpdateRollout(target)
    } catch (failure) {
      error.value = failure instanceof Error ? failure.message : String(failure)
      return
    }
  }
  const element = document.getElementById('update-rollout')
  if (element === null) {
    error.value = '当前没有可查看的灰度明细，请先发布版本并等待设备上报。'
    return
  }
  element.scrollIntoView({ behavior: 'smooth', block: 'start' })
  rolloutHighlight.value = false
  void nextTick(() => {
    rolloutHighlight.value = true
  })
  if (rolloutHighlightTimer !== undefined) window.clearTimeout(rolloutHighlightTimer)
  rolloutHighlightTimer = window.setTimeout(() => {
    rolloutHighlight.value = false
  }, 1600)
}

function mergedReleaseNotes(row: UpdateChannel): string {
  const lines: string[] = []
  const summary = (row.notes ?? '').trim()
  if (summary !== '') lines.push(summary)
  for (const item of row.releaseNotes ?? []) {
    const line = item.trim()
    if (line !== '' && !lines.includes(line)) lines.push(line)
  }
  return lines.join('\n')
}

function editable(row: UpdateChannel): EditableUpdate {
  return {
    ...row,
    supportedSystems: row.supportedSystems ?? [],
    allowDowngrade: row.allowDowngrade ?? false,
    rollbackReason: row.rollbackReason ?? '',
    releaseNotesText: mergedReleaseNotes(row),
  }
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [response, clientSummary, releases, rolloutResponse, packageRows] = await Promise.all([
      fetchEnterpriseConfig(),
      fetchClientSummary().catch(() => null),
      fetchUpdateHistory(),
      fetchUpdateRollout(rolloutTarget.value),
      fetchDesktopUpdatePackages(),
    ])
    config.value = response
    updates.value = response.updates.map(editable)
    summary.value = clientSummary
    history.value = releases
    rollout.value = rolloutResponse
    packages.value = packageRows
    syncUploadSelection()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    loading.value = false
  }
}

function draftPackage(target: string): DesktopUpdatePackageRow | undefined {
  const draft = channelDraft.value
  if (!draft) return undefined
  const channel = draft.channel.trim().toLowerCase()
  const version = draft.version.trim().toLowerCase()
  if (channel === '' || version === '') return undefined
  return packages.value.find(
    (entry) =>
      entry.target === target &&
      entry.channel.trim().toLowerCase() === channel &&
      entry.version.trim().toLowerCase() === version,
  )
}

const draftTargets = computed(() => {
  const target = channelDraft.value?.target.trim() ?? ''
  return target === '' ? PACKAGE_TARGETS : [target]
})

const draftReady = computed(
  () =>
    (channelDraft.value?.channel.trim() ?? '') !== '' &&
    (channelDraft.value?.version.trim() ?? '') !== '',
)

function onDraftTargetChange(): void {
  draftFiles.value = {}
  draftFileTarget.value = null
  draftDragTarget.value = null
  if (channelDraft.value) {
    channelDraft.value.supportedSystems = [defaultSystemRequirement(channelDraft.value.target)]
  }
}

function inferTargetFromFilename(filename: string, fallback: string): string {
  const name = filename.trim().toLowerCase()
  if (name.endsWith('.exe') || name.endsWith('.msi')) {
    return name.includes('arm64') || name.includes('aarch64') ? 'win-arm64' : 'win-x64'
  }
  if (name.endsWith('.dmg') || name.endsWith('.pkg')) {
    return name.includes('x64') || name.includes('intel') ? 'mac-x64' : 'mac-arm64'
  }
  if (name.endsWith('.appimage') || name.endsWith('.deb') || name.endsWith('.rpm')) {
    return 'linux-x64'
  }
  if (name.endsWith('.zip') && (name.includes('mac') || name.includes('darwin') || name.includes('osx'))) {
    return name.includes('x64') || name.includes('intel') ? 'mac-x64' : 'mac-arm64'
  }
  return fallback
}

function inferTargetFromPackages(channel: string, version: string, fallback: string): string {
  const normalizedChannel = channel.trim().toLowerCase()
  const normalizedVersion = version.trim().toLowerCase()
  const matched = packages.value.find(
    (entry) =>
      entry.channel.trim().toLowerCase() === normalizedChannel &&
      entry.version.trim().toLowerCase() === normalizedVersion,
  )
  return matched?.target ?? fallback
}

function pickDraftInstaller(target: string): void {
  if (saving.value || publishing.value !== '') return
  draftFileTarget.value = target
  draftFileInput.value?.click()
}

function acceptDraftFile(target: string, file: File | undefined): void {
  if (file === undefined) {
    error.value = '没有读取到文件，请重新选择安装包'
    return
  }
  // Browsers surface a dropped directory as a zero-byte entry.
  if (file.size === 0) {
    error.value = '无法读取该文件，请选择安装包文件而不是文件夹'
    return
  }
  const detected = inferTargetFromFilename(file.name, target)
  if (channelDraft.value && detected !== channelDraft.value.target) {
    const previous = channelDraft.value.target
    channelDraft.value.target = detected
    channelDraft.value.supportedSystems = [defaultSystemRequirement(detected)]
    const next = { ...draftFiles.value }
    delete next[previous]
    next[detected] = file
    draftFiles.value = next
  } else {
    draftFiles.value = { ...draftFiles.value, [target]: file }
  }
  error.value = ''
}

function onDraftFileChange(event: Event): void {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  const target = draftFileTarget.value
  input.value = ''
  draftFileTarget.value = null
  if (target === null) return
  acceptDraftFile(target, file)
}

function onDraftDragEnter(target: string): void {
  if (saving.value || publishing.value !== '') return
  draftDragTarget.value = target
}

function onDraftDragOver(target: string, event: DragEvent): void {
  if (saving.value || publishing.value !== '') return
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
  draftDragTarget.value = target
}

function onDraftDragLeave(target: string, event: DragEvent): void {
  const current = event.currentTarget as HTMLElement | null
  if (current !== null && event.relatedTarget instanceof Node && current.contains(event.relatedTarget)) return
  if (draftDragTarget.value === target) draftDragTarget.value = null
}

function onDraftDrop(target: string, event: DragEvent): void {
  draftDragTarget.value = null
  if (saving.value || publishing.value !== '') return
  acceptDraftFile(target, event.dataTransfer?.files?.[0])
}

function clearDraftInstaller(target: string): void {
  const next = { ...draftFiles.value }
  delete next[target]
  draftFiles.value = next
}

async function uploadDraftInstallers(): Promise<number> {
  const draft = channelDraft.value
  if (!draft) return 0
  const channel = draft.channel.trim()
  const version = draft.version.trim()
  const entries = Object.entries(draftFiles.value)
  if (entries.length === 0) return 0
  if (channel === '' || version === '') {
    throw new Error('请先填写通道名称和版本，再上传安装包')
  }
  let uploaded = 0
  for (const [target, file] of entries) {
    const row = await uploadDesktopUpdatePackage({ file, channel, version, target })
    packages.value = [
      ...packages.value.filter(
        (entry) =>
          entry.target !== row.target ||
          entry.channel.trim().toLowerCase() !== row.channel.trim().toLowerCase() ||
          entry.version.trim().toLowerCase() !== row.version.trim().toLowerCase(),
      ),
      row,
    ]
    const next = { ...draftFiles.value }
    delete next[target]
    draftFiles.value = next
    uploaded += 1
  }
  return uploaded
}

function closeChannelDrawer(): void {
  editingChannel.value = null
  channelDraft.value = null
  channelIsNew.value = false
  draftFiles.value = {}
  draftFileTarget.value = null
  draftDragTarget.value = null
}

function startChannelEdit(index: number): void {
  const row = updates.value[index]
  if (row === undefined) return
  error.value = ''
  notice.value = ''
  const target =
    (row.target ?? '').trim() ||
    inferTargetFromPackages(row.channel, row.version, uploadTarget.value)
  const existingSystems = row.supportedSystems ?? []
  editingChannel.value = index
  channelDraft.value = {
    ...row,
    target,
    supportedSystems:
      existingSystems.length > 0 ? existingSystems : [defaultSystemRequirement(target)],
    releaseNotesText: row.releaseNotesText,
  }
  channelIsNew.value = false
  draftFiles.value = {}
}

const SYSTEM_REQUIREMENT_OPTIONS: Record<string, string[]> = {
  'win-x64': ['Windows 10 及以上', 'Windows 11 及以上'],
  'win-arm64': ['Windows 10 及以上', 'Windows 11 及以上'],
  'mac-arm64': ['macOS 13 及以上', 'macOS 14 及以上', 'macOS 15 及以上'],
  'mac-x64': ['macOS 13 及以上', 'macOS 14 及以上', 'macOS 15 及以上'],
  'linux-x64': ['Ubuntu 20.04 及以上', 'Ubuntu 22.04 及以上', 'Ubuntu 24.04 及以上'],
}
const ALL_SYSTEM_REQUIREMENTS = [
  'Windows 10 及以上',
  'Windows 11 及以上',
  'macOS 13 及以上',
  'macOS 14 及以上',
  'macOS 15 及以上',
  'Ubuntu 20.04 及以上',
  'Ubuntu 22.04 及以上',
  'Ubuntu 24.04 及以上',
]

function systemOptionsForTarget(target: string): string[] {
  return target === ''
    ? ALL_SYSTEM_REQUIREMENTS
    : (SYSTEM_REQUIREMENT_OPTIONS[target] ?? ALL_SYSTEM_REQUIREMENTS)
}

function defaultSystemRequirement(target: string): string {
  return systemOptionsForTarget(target)[0] ?? ''
}

const systemRequirementOptions = computed(() => {
  const target = channelDraft.value?.target.trim() ?? ''
  const options = [...systemOptionsForTarget(target)]
  for (const value of channelDraft.value?.supportedSystems ?? []) {
    if (value === '') continue
    const normalized = value.replace(/\s*及以上.*$/, '').trim().toLowerCase()
    const covered = options.some(
      (option) =>
        option === value ||
        option.replace(/\s*及以上.*$/, '').trim().toLowerCase() === normalized,
    )
    if (!covered) options.push(value)
  }
  return options
})

const selectedSystemRequirement = computed({
  get(): string {
    const values = channelDraft.value?.supportedSystems ?? []
    if (values.length === 0) return ''
    const first = values[0] ?? ''
    const options = systemRequirementOptions.value
    if (options.includes(first)) return first
    const normalized = first.replace(/\s*及以上.*$/, '').trim().toLowerCase()
    const matched = options.find(
      (option) => option.replace(/\s*及以上.*$/, '').trim().toLowerCase() === normalized,
    )
    return matched ?? first
  },
  set(value: string) {
    if (channelDraft.value) {
      channelDraft.value.supportedSystems = value === '' ? [] : [value]
    }
  },
})

function startAddChannel(): void {
  error.value = ''
  notice.value = ''
  updates.value.push({
    channel: '',
    version: '',
    target: uploadTarget.value,
    rolloutPercent: 100,
    mandatory: false,
    paused: false,
    publishedAt: null,
    deadline: null,
    notes: '',
    releaseNotes: [],
    releaseNotesText: '',
    supportedSystems: [defaultSystemRequirement(uploadTarget.value)],
    allowDowngrade: false,
    rollbackReason: '',
  })
  const index = updates.value.length - 1
  const row = updates.value[index]
  if (row === undefined) return
  editingChannel.value = index
  channelDraft.value = { ...row }
  channelIsNew.value = true
  draftFiles.value = {}
}

function cancelChannelEdit(): void {
  const index = editingChannel.value
  if (channelIsNew.value && index !== null) updates.value.splice(index, 1)
  error.value = ''
  closeChannelDrawer()
}

function publishToday(): void {
  if (channelDraft.value) channelDraft.value.publishedAt = new Date().toISOString().slice(0, 10)
}

async function commitChannelEdit(): Promise<void> {
  const index = editingChannel.value
  const draft = channelDraft.value
  if (index === null || draft === null || updates.value[index] === undefined) return
  if (draft.channel.trim() === '' || draft.version.trim() === '') {
    error.value = '请先填写通道名称和版本'
    return
  }
  const channelName = draft.channel.trim().toLowerCase()
  const versionName = draft.version.trim().toLowerCase()
  const targetName = draft.target.trim().toLowerCase()
  const duplicate =
    channelName === '' || versionName === ''
      ? -1
      : updates.value.findIndex(
          (row, position) =>
            position !== index &&
            row.channel.trim().toLowerCase() === channelName &&
            row.version.trim().toLowerCase() === versionName &&
            row.target.trim().toLowerCase() === targetName,
        )
  if (duplicate >= 0) {
    if (
      !(await confirmAction({
        title: '覆盖已有版本',
        message: `通道 ${draft.channel.trim()} 的版本 ${draft.version.trim()}（${rowPlatformText(draft)}）已存在，确认用当前配置覆盖？`,
        confirmText: '覆盖',
        danger: true,
      }))
    ) {
      return
    }
  }
  saving.value = true
  error.value = ''
  notice.value = ''
  try {
    const uploaded = await uploadDraftInstallers()
    const successNotice = uploaded > 0 ? `更新通道已保存，已上传 ${uploaded} 个安装包` : '更新通道已保存'
    if (duplicate >= 0) {
      updates.value[duplicate] = { ...draft }
      updates.value.splice(index, 1)
      closeChannelDrawer()
      await save(successNotice)
      return
    }
    updates.value[index] = { ...draft }
    await save(successNotice)
    if (error.value === '') closeChannelDrawer()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    saving.value = false
  }
}

async function publishDraft(): Promise<void> {
  const index = editingChannel.value
  const draft = channelDraft.value
  if (index === null || draft === null || updates.value[index] === undefined) return
  const channel = draft.channel.trim()
  const version = draft.version.trim()
  if (channel === '' || version === '') {
    error.value = '请先填写通道名称和版本'
    return
  }
  const pending = Object.keys(draftFiles.value).length
  const targetName = draft.target.trim()
  const platform = targetName === '' ? rowPlatformText(draft) : targetLabel(targetName)
  const hasInstaller = draftTargets.value.some(
    (target) => draftFiles.value[target] !== undefined || draftPackage(target) !== undefined,
  )
  if (
    !(await confirmAction({
      title: '发布版本',
      message: `${hasInstaller ? '' : '当前版本还没有该平台的安装包，'}确认将 ${channel}（${platform}）发布为版本 ${version}${pending > 0 ? `，并上传 ${pending} 个安装包` : ''}？发布后该平台客户端会按通道获取此版本，不影响其他平台。`,
      confirmText: pending > 0 ? '上传并发布' : '发布',
    }))
  ) {
    return
  }
  publishing.value = `${channel}:${version}`
  error.value = ''
  notice.value = ''
  let uploaded = 0
  try {
    uploaded = await uploadDraftInstallers()
    await publishUpdate(publishPayload(draft))
    notice.value = uploaded > 0
      ? `${channel} ${version}（${platform}）已发布，已上传 ${uploaded} 个安装包`
      : `${channel} ${version}（${platform}）已发布`
    closeChannelDrawer()
    await load()
  } catch (failure) {
    const detail = failure instanceof Error ? failure.message : String(failure)
    error.value = uploaded > 0
      ? `已上传 ${uploaded} 个安装包，但发布失败：${detail}`
      : detail
  } finally {
    publishing.value = ''
  }
}

function updateRowMatchesPackage(
  row: { channel: string; version: string; target: string },
  entry: DesktopUpdatePackageRow,
): boolean {
  const channel = row.channel.trim().toLowerCase()
  const version = row.version.trim().toLowerCase()
  if (channel === '' || version === '') return false
  if (
    entry.channel.trim().toLowerCase() !== channel ||
    entry.version.trim().toLowerCase() !== version
  ) {
    return false
  }
  const target = row.target.trim().toLowerCase()
  return target === '' || entry.target.trim().toLowerCase() === target
}

function packagesForUpdate(
  row: EditableUpdate,
  remaining: EditableUpdate[],
): DesktopUpdatePackageRow[] {
  return packages.value.filter(
    (entry) =>
      updateRowMatchesPackage(row, entry) &&
      !remaining.some((other) => updateRowMatchesPackage(other, entry)),
  )
}

async function removeChannel(index: number): Promise<void> {
  const row = updates.value[index]
  if (!row) return
  const previous = updates.value
  const remaining = previous.filter((_, position) => position !== index)
  const matchingPackages = packagesForUpdate(row, remaining)
  const packageNotice =
    matchingPackages.length > 0
      ? `，并同时删除对应的 ${matchingPackages.length} 个安装包`
      : ''
  if (
    !(await confirmAction({
      title: '删除版本卡片',
      message: `确认删除 ${row.channel || '未命名通道'} ${row.version}（${rowPlatformText(row)}）的版本卡片${packageNotice}？`,
      confirmText: '删除',
      danger: true,
    }))
  ) {
    return
  }
  updates.value = remaining
  const saved = await save('版本卡片已删除')
  if (!saved) {
    updates.value = previous
    return
  }
  closeChannelDrawer()
  if (matchingPackages.length === 0) return
  saving.value = true
  let failed = 0
  let firstError = ''
  try {
    for (const entry of matchingPackages) {
      try {
        await deleteDesktopUpdatePackage(entry.id)
      } catch (failure) {
        failed += 1
        if (firstError === '') {
          firstError = failure instanceof Error ? failure.message : String(failure)
        }
      }
    }
  } finally {
    saving.value = false
  }
  await load()
  if (failed > 0) {
    error.value = `版本卡片已删除，但有 ${failed} 个安装包删除失败：${firstError}`
    notice.value = ''
  } else {
    notice.value = `版本卡片已删除，并删除了 ${matchingPackages.length} 个安装包`
  }
}

function payload(row: EditableUpdate): UpdateChannel {
  return {
    channel: row.channel,
    version: row.version,
    target: row.target.trim(),
    rolloutPercent: Math.max(0, Math.min(100, Number(row.rolloutPercent) || 0)),
    mandatory: row.mandatory,
    paused: row.paused,
    publishedAt: row.publishedAt === '' ? null : row.publishedAt,
    deadline: row.deadline === '' ? null : row.deadline,
    notes: '',
    releaseNotes: row.releaseNotesText
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== ''),
    supportedSystems: row.supportedSystems,
    allowDowngrade: row.allowDowngrade,
    rollbackReason: row.rollbackReason ?? '',
  }
}

function publishPayload(row: EditableUpdate): UpdateChannel {
  return { ...payload(row), allowDowngrade: false, rollbackReason: '' }
}

async function save(successNotice = '更新通道已保存'): Promise<boolean> {
  if (!config.value) return false
  saving.value = true
  error.value = ''
  notice.value = ''
  try {
    config.value = await saveEnterpriseConfig({
      ...config.value,
      updates: updates.value.map(payload),
    })
    updates.value = config.value.updates.map(editable)
    notice.value = successNotice
    return true
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
    return false
  } finally {
    saving.value = false
  }
}

async function publish(row: EditableUpdate): Promise<void> {
  const platform = row.target.trim() === '' ? rowPlatformText(row) : targetLabel(row.target)
  if (
    !(await confirmAction({
      title: '发布版本',
      message: `确认将 ${row.channel}（${platform}）发布为版本 ${row.version}？发布后该平台客户端会按通道获取此版本，不影响其他平台。`,
      confirmText: '发布',
    }))
  ) {
    return
  }
  publishing.value = `${row.channel}:${row.version}:${row.target}`
  error.value = ''
  notice.value = ''
  try {
    await publishUpdate(publishPayload(row))
    notice.value = `${row.channel} ${row.version}（${platform}）已发布`
    await load()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    publishing.value = ''
  }
}

function rollback(entry: UpdateReleaseRow): void {
  error.value = ''
  notice.value = ''
  rollbackEntry.value = entry
  rollbackReason.value = ''
  rollbackError.value = ''
}

function cancelRollback(): void {
  if (rollingBack.value !== '') return
  rollbackEntry.value = null
  rollbackReason.value = ''
  rollbackError.value = ''
}

async function confirmRollback(): Promise<void> {
  const entry = rollbackEntry.value
  if (!entry) return
  const reason = rollbackReason.value.trim()
  if (reason === '') {
    rollbackError.value = '请填写回滚说明'
    return
  }
  rollingBack.value = entry.id
  rollbackError.value = ''
  error.value = ''
  notice.value = ''
  try {
    await rollbackUpdate(entry.id, reason)
    notice.value = `${entry.channel} 已回滚到 ${entry.version}`
    rollbackEntry.value = null
    rollbackReason.value = ''
    await load()
  } catch (failure) {
    const message = failure instanceof Error ? failure.message : String(failure)
    rollbackError.value = message
    error.value = message
  } finally {
    rollingBack.value = ''
  }
}

async function removeHistory(entry: UpdateReleaseRow): Promise<void> {
  const active = config.value?.updates.some(
    (row) =>
      row.channel === entry.channel &&
      row.version === entry.version &&
      (row.target ?? '') === (entry.target ?? ''),
  )
  const platform = rowPlatformText(entry)
  const message = active
    ? `确认删除 ${entry.channel} ${entry.version}（${platform}）的发布记录？该版本当前仍配置在更新通道中，删除历史不会修改通道配置。`
    : `确认删除 ${entry.channel} ${entry.version}（${platform}）的发布记录？删除后不可回滚到该版本。`
  if (
    !(await confirmAction({
      title: '删除发布记录',
      message,
      confirmText: '删除',
      danger: true,
    }))
  ) {
    return
  }
  deleting.value = entry.id
  error.value = ''
  notice.value = ''
  try {
    await deleteUpdateRelease(entry.id)
    notice.value = `${entry.channel} ${entry.version} 发布记录已删除`
    await load()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    deleting.value = ''
  }
}

async function toggleRolloutPause(): Promise<void> {
  if (!config.value || !rollout.value) return
  pausing.value = true
  error.value = ''
  notice.value = ''
  try {
    const channel = rollout.value.update.channel
    const target = rollout.value.update.target ?? ''
    const paused = !rollout.value.update.paused
    const nextUpdates = config.value.updates.map((row) =>
      row.channel === channel && (row.target ?? '') === target ? { ...row, paused } : row,
    )
    config.value = await saveEnterpriseConfig({ ...config.value, updates: nextUpdates })
    updates.value = config.value.updates.map(editable)
    notice.value = paused ? '灰度发布已暂停' : '灰度发布已继续'
    await load()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    pausing.value = false
  }
}

function batchProgress(batch: UpdateRollout['batches'][number]): number {
  if (batch.target <= 0) return 0
  return Math.min(100, Math.round((batch.upgraded / batch.target) * 100))
}

function checkTone(status: UpdateCheck['status']): string {
  if (status === 'PASS') return 'badge-ok'
  if (status === 'FAIL') return 'badge-bad'
  return 'badge-warn'
}

function checkLabel(status: UpdateCheck['status']): string {
  if (status === 'PASS') return '通过'
  if (status === 'FAIL') return '未通过'
  return '注意'
}

onMounted(load)

onUnmounted(() => {
  if (rolloutHighlightTimer !== undefined) window.clearTimeout(rolloutHighlightTimer)
})
</script>

<template>
  <section class="page">
    <div class="page-head">
      <div>
        <h1 class="page-title">更新推送</h1>
        <p class="page-sub">按通道与平台分别发布版本、上传安装包、灰度比例与强制更新截止时间；各平台版本互不影响，客户端按“客户端策略”中的通道与本机平台读取版本，并据设备 ID 判定是否进入灰度。</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn btn-primary" @click="activeTab = 'channels'; startAddChannel()">
          <svg class="i"><use href="#i-plus" /></svg>
          发布新版本
        </button>
      </div>
    </div>

    <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
    <div v-if="notice" class="alert alert-success" role="status">{{ notice }}</div>
    <div v-if="loading" class="card">
      <div class="loading-row"><span class="spinner" aria-hidden="true"></span>加载中…</div>
    </div>

    <template v-else>
      <article class="card updates-tabbed">
        <div class="tabs" role="tablist" aria-label="更新推送">
          <button
            type="button"
            class="tab"
            :class="{ active: activeTab === 'channels' }"
            @click="activeTab = 'channels'"
          >更新通道</button>
          <button
            type="button"
            class="tab"
            :class="{ active: activeTab === 'installers' }"
            @click="activeTab = 'installers'"
          >安装包 <span class="count">{{ packages.length }}</span></button>
          <button
            type="button"
            class="tab"
            :class="{ active: activeTab === 'history' }"
            @click="activeTab = 'history'"
          >发布历史 <span class="count">{{ history.length }}</span></button>
        </div>

      <template v-if="activeTab === 'channels'">
      <div class="platform-tabs" role="tablist" aria-label="按平台筛选更新版本">
        <button
          v-for="target in PACKAGE_TARGETS"
          :key="target"
          type="button"
          class="platform-tab"
          :class="{ active: platformFilter === target }"
          @click="selectPlatformFilter(target)"
        >
          {{ targetLabel(target) }}
          <span class="count">{{ platformCardCount(target) }}</span>
        </button>
        <button
          type="button"
          class="platform-tab"
          :class="{ active: platformFilter === '' }"
          @click="selectPlatformFilter('')"
        >
          全部
          <span class="count">{{ channelCards.length }}</span>
        </button>
      </div>
      <div v-if="channelCards.length === 0" class="empty">
        <span class="empty-icon">
          <svg viewBox="0 0 24 24"><use href="#i-box" /></svg>
        </span>
        <span class="empty-title">还没有更新通道</span>
        <span class="empty-sub">点击右上角“发布新版本”开始配置。</span>
      </div>
      <div v-else-if="channelSections.length === 0" class="empty">
        <span class="empty-title">当前平台暂无版本</span>
        <span class="empty-sub">可切换上方平台筛选，或点击右上角“发布新版本”。</span>
      </div>
      <div v-else class="channel-sections">
        <section v-for="section in channelSections" :key="section.name" class="channel-section">
          <header class="channel-section-head">
            <span class="channel-name">
              <span
                class="dot"
                :class="section.cards.some((card) => card.isCurrent) ? 'ok' : ''"
              />
              {{ section.name }}
            </span>
            <span class="tiny muted">{{ section.cards.length }} 个版本</span>
          </header>
          <div class="channel-grid">
            <article
              v-for="card in section.cards"
              :key="card.index"
              class="channel-card"
              :class="{
                'is-warn': card.paused || card.publishedAt === null,
                'is-current': card.isCurrent,
              }"
            >
              <div class="channel-head">
                <span class="tiny muted">{{ card.publishedAt ? shortPublished(card.publishedAt) : '尚未发布' }}</span>
                <span class="badge" :class="card.status.tone">
                  <span v-if="card.status.tone !== ''" class="dot"></span>
                  {{ card.status.label }}
                </span>
              </div>
              <div class="channel-ver mono">{{ card.version || '—' }}</div>
              <div class="channel-platforms">
                <span v-for="target in card.releasePlatforms" :key="target" class="tag">
                  {{ targetLabel(target) }}
                </span>
                <span v-if="card.allowDowngrade" class="tag">回滚版本</span>
                <span v-if="!card.hasPackage" class="tiny muted">未上传安装包</span>
              </div>
              <div v-if="card.rollbackReason" class="tiny muted">回滚说明：{{ card.rollbackReason }}</div>
              <div v-if="card.supportedSystems.length > 0" class="channel-platforms">
                <span class="tiny muted">支持系统</span>
                <span v-for="system in card.supportedSystems" :key="system" class="tag">
                  {{ system }}
                </span>
              </div>
              <div>
                <div class="channel-meta">
                  <span>{{ card.rolloutPercent >= 100 ? '全量' : `灰度 ${card.rolloutPercent}%` }} · {{ card.mandatory ? '强制更新开启' : '强制更新关闭' }}</span>
                  <span v-if="card.publishedAt === null">发布后统计安装进度</span>
                  <span v-else class="num">已安装 {{ card.installed }} / {{ card.total }} 台 · {{ card.percent }}%</span>
                </div>
                <div
                  v-if="card.publishedAt !== null"
                  class="progress"
                  :class="card.percent >= 100 ? 'ok' : card.percent > 0 ? 'warn' : ''"
                  style="margin-top: 6px"
                >
                  <span :style="{ width: `${card.percent}%` }" />
                </div>
              </div>
              <div class="channel-actions">
                <button
                  v-if="card.isCurrent"
                  type="button"
                  class="btn btn-sm"
                  @click="scrollToRollout(card.target)"
                >灰度明细</button>
                <button
                  v-if="card.publishedAt === null && card.version.trim() !== ''"
                  type="button"
                  class="btn btn-sm btn-soft"
                  :disabled="publishing !== ''"
                  @click="publish(card)"
                >{{ publishing !== '' ? '发布中…' : `发布到 ${card.channel || '通道'}` }}</button>
                <button type="button" class="btn btn-sm btn-ghost" @click="startChannelEdit(card.index)">编辑</button>
                <button
                  v-if="!card.isCurrent"
                  type="button"
                  class="btn btn-sm btn-ghost danger"
                  :disabled="saving"
                  @click="removeChannel(card.index)"
                >删除</button>
              </div>
            </article>
          </div>
        </section>
      </div>

      <div v-if="rollout && updates.length > 0" class="grid-2-1">
        <article id="update-rollout" class="card" :class="{ 'is-highlight': rolloutHighlight }">
          <header class="card-head">
            <div>
              <div class="card-title">
                灰度批次 · {{ rollout.update.channel }} {{ rollout.update.version }}
                <template v-if="rolloutPlatform !== ''"> · {{ rolloutPlatform }}</template>
              </div>
              <div class="card-sub">受管设备 {{ rollout.target }} 台 · 已升级 {{ rollout.upgraded }} 台 · 按设备 ID 稳定命中</div>
            </div>
            <div class="row-wrap">
              <span class="badge" :class="rollout.update.paused ? 'badge-warn' : 'badge-ok'">
                <span class="dot"></span>{{ rollout.update.paused ? '已暂停' : '进行中' }}
              </span>
              <button type="button" class="btn btn-sm" :disabled="pausing" @click="toggleRolloutPause">
                {{ pausing ? '处理中…' : rollout.update.paused ? '继续灰度' : '暂停灰度' }}
              </button>
            </div>
          </header>
          <div class="card-body flush">
            <div class="table-wrap">
              <table v-table-labels class="rollout-table">
                <thead>
                  <tr>
                    <th>批次</th>
                    <th>覆盖范围</th>
                    <th class="num">目标设备</th>
                    <th class="num">已升级</th>
                    <th>进度</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-if="rollout.batches.length === 0">
                    <td colspan="5">
                      <div class="empty">
                        <span class="empty-icon">
                          <svg viewBox="0 0 24 24"><use href="#i-monitor" /></svg>
                        </span>
                        <span class="empty-title">还没有受管设备</span>
                        <span class="empty-sub">客户端登录并上报后，这里会按部门列出灰度批次。</span>
                      </div>
                    </td>
                  </tr>
                  <tr v-for="(batch, index) in rollout.batches" :key="batch.department">
                    <td class="cell-strong">{{ index + 1 }}</td>
                    <td class="cell-muted">{{ batch.department }}</td>
                    <td class="num">{{ batch.target }}</td>
                    <td class="num">{{ batch.upgraded }}</td>
                    <td>
                      <div class="rollout-progress">
                        <div
                          class="progress"
                          :class="batchProgress(batch) >= 100 ? 'ok' : batchProgress(batch) > 0 ? 'warn' : ''"
                        >
                          <span :style="{ width: `${batchProgress(batch)}%` }" />
                        </div>
                        <span class="tiny muted num">{{ batchProgress(batch) }}%</span>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </article>

        <article class="card">
          <header class="card-head">
            <div>
              <div class="card-title">发布前检查</div>
              <div class="card-sub">目标版本 {{ rollout.update.version }}</div>
            </div>
            <span class="badge badge-outline mono">{{ rollout.update.version }}</span>
          </header>
          <div class="card-body tight">
            <div class="list">
              <div v-for="check in rollout.checks" :key="check.id" class="list-row">
                <div class="list-main">
                  <div class="list-title">{{ check.title }}</div>
                  <div class="list-sub">{{ check.detail }}</div>
                </div>
                <span class="badge" :class="checkTone(check.status)">{{ checkLabel(check.status) }}</span>
              </div>
            </div>
          </div>
        </article>
      </div>
      </template>

      <template v-if="activeTab === 'installers'">
      <div class="toolbar">
        <span class="tiny muted">安装包按通道 / 版本 / 平台关联，发布新版本时也可直接上传。</span>
        <span class="spacer"></span>
        <button type="button" class="btn btn-sm" @click="openInstallerUpload">
          <svg class="i"><use href="#i-upload" /></svg>
          上传安装包
        </button>
      </div>
      <div v-if="packages.length === 0" class="empty">
        <span class="empty-icon">
          <svg viewBox="0 0 24 24"><use href="#i-download" /></svg>
        </span>
        <span class="empty-title">还没有上传安装包</span>
        <span class="empty-sub">点击上方“上传安装包”，或在“发布新版本”时一并上传。</span>
      </div>
      <div v-else class="table-wrap">
        <table v-table-labels class="packages-table">
          <thead>
            <tr>
              <th>安装包</th>
              <th>平台</th>
              <th>版本</th>
              <th class="num">大小</th>
              <th>上传时间</th>
              <th>关联通道</th>
              <th style="width: 130px"></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="entry in packages" :key="entry.id">
              <td>
                <div class="cell-flex">
                  <span class="metric-icon brand" aria-hidden="true">
                    <svg class="i"><use href="#i-box" /></svg>
                  </span>
                  <span class="mono break-text" :title="entry.filename">{{ entry.filename }}</span>
                </div>
              </td>
              <td class="nowrap">{{ targetLabel(entry.target) }}</td>
              <td><span class="mono nowrap">{{ entry.version }}</span></td>
              <td class="num nowrap">{{ formatBytes(entry.size) }}</td>
              <td class="cell-muted nowrap" :title="`${entry.uploadedBy} · ${formatDate(entry.uploadedAt)}`">{{ formatDate(entry.uploadedAt) }}</td>
              <td><span class="badge" :class="channelBadgeTone(entry.channel)">{{ entry.channel }}</span></td>
              <td>
                <div class="table-actions">
                  <a class="btn btn-sm" :href="desktopUpdateDownloadUrl(entry.downloadUrl)" target="_blank" rel="noopener">下载</a>
                  <button
                    type="button"
                    class="btn-link danger"
                    :disabled="deletingPackage === entry.id"
                    @click="removePackage(entry)"
                  >{{ deletingPackage === entry.id ? '删除中…' : '删除' }}</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      </template>

      <template v-if="activeTab === 'history'">
      <div v-if="history.length > 0" class="toolbar">
        <div class="field-search">
          <svg class="i"><use href="#i-search" /></svg>
          <input
            v-model="historyQuery"
            class="input"
            placeholder="搜索版本 / 说明 / 发布人"
            aria-label="搜索发布历史"
            @input="historyPage = 1"
          >
        </div>
        <select
          v-model="historyChannel"
          class="select"
          aria-label="按通道筛选"
          @change="historyPage = 1"
        >
          <option value="">全部通道</option>
          <option v-for="channel in historyChannels" :key="channel" :value="channel">
            {{ channel }}
          </option>
        </select>
        <select
          v-model="historyPlatform"
          class="select"
          aria-label="按平台筛选"
          @change="historyPage = 1"
        >
          <option value="">全部平台</option>
          <option v-for="target in PACKAGE_TARGETS" :key="target" :value="target">
            {{ targetLabel(target) }}
          </option>
        </select>
        <button type="button" class="btn btn-sm" @click="resetHistoryFilters">重置</button>
        <span class="filter-count spacer tiny muted">
          共 <b class="num">{{ filteredHistory.length }}</b> 条发布记录
        </span>
      </div>
      <div v-if="history.length === 0" class="card-body">
        <div class="empty">
          <span class="empty-icon">
            <svg viewBox="0 0 24 24"><use href="#i-file" /></svg>
          </span>
          <span class="empty-title">还没有发布记录</span>
          <span class="empty-sub">在“更新通道”中发布一个版本后，这里会出现历史记录。</span>
        </div>
      </div>
      <div v-else-if="filteredHistory.length === 0" class="card-body">
        <div class="empty">
          <span class="empty-icon">
            <svg viewBox="0 0 24 24"><use href="#i-file" /></svg>
          </span>
          <span class="empty-title">没有匹配的发布记录</span>
          <span class="empty-sub">调整搜索关键字或通道筛选后重试。</span>
        </div>
      </div>
      <div v-else class="table-wrap">
        <table v-table-labels class="history-table">
          <thead>
            <tr>
              <th>通道</th>
              <th>平台</th>
              <th>版本</th>
              <th>发布人</th>
              <th>发布时间</th>
              <th>灰度</th>
              <th class="num">升级进度</th>
              <th>状态</th>
              <th style="width: 130px"></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="entry in pagedHistory" :key="entry.id">
              <td><span class="badge" :class="channelBadgeTone(entry.channel)">{{ entry.channel }}</span></td>
              <td class="nowrap">{{ rowPlatformText(entry) }}</td>
              <td>
                <div class="cell-stack">
                  <span class="mono">
                    {{ entry.version }}
                    <span v-if="entry.rollbackReason" class="tag" style="margin-left: 4px">回滚</span>
                  </span>
                  <span
                    v-if="entry.rollbackReason"
                    class="cell-sub"
                    :title="entry.rollbackReason"
                  >回滚说明：{{ entry.rollbackReason }}</span>
                  <span
                    v-if="releaseSummary(entry)"
                    class="cell-sub truncate"
                    :title="releaseSummary(entry)"
                  >{{ releaseSummary(entry) }}</span>
                </div>
              </td>
              <td class="nowrap">{{ entry.createdBy ?? '—' }}</td>
              <td class="cell-muted nowrap">{{ formatDate(entry.createdAt) }}</td>
              <td class="nowrap">
                {{ entry.rolloutPercent }}%
                <span v-if="entry.mandatory" class="tag" style="margin-left: 4px">强制</span>
              </td>
              <td class="num nowrap">{{ entryProgress(entry) }}</td>
              <td>
                <span class="badge" :class="historyState(entry).tone">
                  <template v-if="historyState(entry).tone !== ''"><span class="dot"></span></template>{{ historyState(entry).label }}
                </span>
              </td>
              <td>
                <div class="table-actions">
                  <button
                    v-if="!isCurrentRelease(entry)"
                    type="button"
                    class="btn-link"
                    :disabled="rollingBack === entry.id || deleting === entry.id"
                    @click="rollback(entry)"
                  >{{ rollingBack === entry.id ? '回滚中…' : '回滚' }}</button>
                  <button
                    type="button"
                    class="btn-link danger"
                    :disabled="deleting === entry.id || rollingBack === entry.id"
                    @click="removeHistory(entry)"
                  >{{ deleting === entry.id ? '删除中…' : '删除' }}</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-if="history.length > 0" class="pagination">
        <span>
          共 {{ filteredHistory.length }} 条 · 第 {{ currentHistoryPage }} / {{ historyPageCount }} 页
        </span>
        <div class="pagination-actions">
          <button
            type="button"
            class="btn btn-sm"
            :disabled="currentHistoryPage <= 1"
            @click="changeHistoryPage(-1)"
          >
            上一页
          </button>
          <button
            type="button"
            class="btn btn-sm"
            :disabled="currentHistoryPage >= historyPageCount"
            @click="changeHistoryPage(1)"
          >
            下一页
          </button>
        </div>
      </div>
      </template>
      </article>
    </template>

    <template v-if="installerUploadOpen">
      <div class="drawer-backdrop" @click="!uploading && (installerUploadOpen = false)"></div>
      <aside class="drawer" role="dialog" aria-modal="true" aria-label="上传安装包">
        <header class="drawer-head">
          <div>
            <div class="drawer-title">上传安装包</div>
            <div class="drawer-sub">单独上传安装包；也可在“发布新版本”时一并上传</div>
          </div>
          <button
            type="button"
            class="modal-close"
            aria-label="关闭"
            :disabled="uploading"
            @click="installerUploadOpen = false"
          >×</button>
        </header>
        <div class="drawer-body">
          <div class="form-grid">
            <label class="field">
              <span class="field-label">通道</span>
              <select
                v-model="uploadChannel"
                class="select"
                aria-label="安装包通道"
                @change="onUploadChannelChange"
              >
                <option
                  v-for="channel in uploadChannelOptions"
                  :key="channel"
                  :value="channel"
                >{{ channel }}</option>
              </select>
            </label>
            <label class="field">
              <span class="field-label">版本 <span class="req">*</span></span>
              <select v-model="uploadVersion" class="select" aria-label="安装包版本">
                <option value="" disabled>请选择版本</option>
                <option v-for="version in uploadVersionOptions" :key="version" :value="version">
                  {{ version }}
                </option>
                <option :value="CUSTOM_VERSION">自定义版本…</option>
              </select>
            </label>
            <label v-if="uploadVersion === CUSTOM_VERSION" class="field span-2">
              <span class="field-label">自定义版本 <span class="req">*</span></span>
              <input
                v-model="uploadCustomVersion"
                class="input mono"
                placeholder="0.2.4"
                aria-label="安装包自定义版本"
              >
            </label>
            <label class="field span-2">
              <span class="field-label">平台</span>
              <select v-model="uploadTarget" class="select" aria-label="安装包平台">
                <option v-for="target in PACKAGE_TARGETS" :key="target" :value="target">
                  {{ targetLabel(target) }}（{{ target }}）
                </option>
              </select>
            </label>
          </div>
          <input
            ref="fileInput"
            class="upload-input"
            type="file"
            :accept="PACKAGE_ACCEPT"
            tabindex="-1"
            aria-hidden="true"
            @change="onFileChange"
          >
          <div
            class="upload-drop"
            :class="{ 'is-drag': dragActive, 'has-file': uploadFile !== null, 'is-busy': uploading }"
            role="button"
            tabindex="0"
            :aria-disabled="uploading"
            :aria-label="uploadFile === null ? '选择或拖动安装包文件' : `已选择 ${uploadFile.name}，点击或拖入新文件可替换`"
            @click="openFilePicker"
            @keydown.enter.prevent="openFilePicker"
            @keydown.space.prevent="openFilePicker"
            @dragenter.prevent="onDragEnter"
            @dragover.prevent="onDragOver"
            @dragleave.prevent="onDragLeave"
            @drop.prevent="onDrop"
          >
            <span class="upload-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M12 16.5V4M7.5 8.5L12 4l4.5 4.5M5 20h14" /></svg>
            </span>
            <template v-if="uploadFile === null">
              <span class="upload-title">{{ dragActive ? '松开即可选择这个文件' : '点击选择安装包，或拖到这里' }}</span>
              <span class="upload-hint">支持 .exe / .msi / .dmg / .zip / .AppImage，单文件上限 512 MB</span>
            </template>
            <template v-else>
              <span class="upload-title upload-filename">{{ uploadFile.name }}</span>
              <span class="upload-hint">{{ formatBytes(uploadFile.size) }} · 点击或拖入其他文件可替换</span>
            </template>
          </div>
          <p class="field-hint" style="margin-top: 12px">
            macOS 自动更新需要 zip 安装包。通道元数据地址：
            <code class="mono">{{ feedUrl(uploadTarget, uploadChannel) }}</code>；Desktop 打包时设置
            <code class="mono">DSH_DESKTOP_UPDATE_FEED_URL={{ feedBaseUrl(uploadTarget) }}</code> 与
            <code class="mono">DSH_DESKTOP_UPDATE_CHANNEL={{ uploadChannel }}</code>
          </p>
        </div>
        <footer class="drawer-foot">
          <span class="field-hint">相同「通道 / 版本 / 平台」的安装包会被覆盖。</span>
          <span class="grow"></span>
          <button type="button" class="btn" :disabled="uploading" @click="installerUploadOpen = false">取消</button>
          <button type="button" class="btn btn-primary" :disabled="uploading" @click="uploadPackage">
            {{ uploading ? '上传中…' : '上传安装包' }}
          </button>
        </footer>
      </aside>
    </template>

    <template v-if="rollbackEntry !== null">
      <div class="modal-backdrop confirm-backdrop" @click.self="cancelRollback">
        <div
          class="modal modal-sm confirm-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rollback-dialog-title"
        >
          <header class="modal-header">
            <div class="confirm-heading">
              <h2 id="rollback-dialog-title">回滚版本</h2>
            </div>
            <button
              type="button"
              class="modal-close"
              aria-label="关闭"
              :disabled="rollingBack !== ''"
              @click="cancelRollback"
            >×</button>
          </header>
          <div class="modal-body">
            <p class="confirm-message">
              确认将 {{ rollbackEntry.channel }}（{{ rowPlatformText(rollbackEntry) }}）回滚到 {{ rollbackEntry.version }}？
            </p>
            <label class="field" style="margin-top: 12px">
              <span class="field-label">回滚说明 <span class="req">*</span></span>
              <textarea
                v-model="rollbackReason"
                class="textarea"
                rows="4"
                aria-label="回滚说明"
                placeholder="说明回滚原因，将展示在客户端回滚弹窗和发布历史中"
                :disabled="rollingBack !== ''"
              />
            </label>
            <div v-if="rollbackError" class="alert alert-error" role="alert" style="margin-top: 10px">
              {{ rollbackError }}
            </div>
          </div>
          <footer class="modal-footer">
            <button
              type="button"
              class="btn"
              :disabled="rollingBack !== ''"
              @click="cancelRollback"
            >取消</button>
            <button
              type="button"
              class="btn btn-danger-solid"
              :disabled="rollingBack !== ''"
              @click="confirmRollback"
            >{{ rollingBack !== '' ? '回滚中…' : '回滚' }}</button>
          </footer>
        </div>
      </div>
    </template>

    <template v-if="channelDraft && editingChannel !== null">
      <div class="drawer-backdrop" @click="cancelChannelEdit"></div>
      <aside class="drawer wide" role="dialog" aria-modal="true" aria-label="更新通道编辑">
        <header class="drawer-head">
          <div>
            <div class="drawer-title">
              {{ channelIsNew ? '发布新版本' : `编辑通道 · ${channelDraft.channel || '未命名'}` }}
            </div>
            <div class="drawer-sub">配置通道版本、灰度与更新说明，并上传平台安装包；客户端按通道读取版本</div>
          </div>
          <button
            type="button"
            class="modal-close"
            aria-label="关闭"
            :disabled="saving || publishing !== ''"
            @click="cancelChannelEdit"
          >×</button>
        </header>
        <div class="drawer-body">
          <input
            ref="draftFileInput"
            class="upload-input"
            type="file"
            :accept="PACKAGE_ACCEPT"
            tabindex="-1"
            aria-hidden="true"
            @change="onDraftFileChange"
          >
          <div v-if="error" class="alert alert-error" role="alert">{{ error }}</div>
          <section class="drawer-section">
            <div class="sec-title">版本信息</div>
            <div class="form-grid">
              <label class="field">
                <span class="field-label">通道名称 <span class="req">*</span></span>
                <input v-model="channelDraft.channel" class="input mono" placeholder="stable">
              </label>
              <label class="field">
                <span class="field-label">版本 <span class="req">*</span></span>
                <input v-model="channelDraft.version" class="input mono" placeholder="0.3.0">
              </label>
              <label class="field">
                <span class="field-label">发布平台 <span class="req">*</span></span>
                <select
                  v-model="channelDraft.target"
                  class="select"
                  aria-label="发布平台"
                  @change="onDraftTargetChange"
                >
                  <option v-for="target in PACKAGE_TARGETS" :key="target" :value="target">
                    {{ targetLabel(target) }}（{{ target }}）
                  </option>
                </select>
              </label>
              <label class="field">
                <span class="field-label">灰度 %</span>
                <input v-model.number="channelDraft.rolloutPercent" type="number" min="0" max="100" class="input num">
              </label>
              <label class="field">
                <span class="field-label">发布时间</span>
                <span class="input-group">
                  <input v-model="channelDraft.publishedAt" type="date" class="input">
                  <button type="button" class="btn btn-sm" @click="publishToday">今天</button>
                </span>
              </label>
              <label class="field">
                <span class="field-label">强制截止</span>
                <input v-model="channelDraft.deadline" type="date" class="input">
              </label>
              <div class="field span-2">
                <span class="field-label">发布选项</span>
                <div class="release-toggles">
                  <label class="checkbox">
                    <input v-model="channelDraft.mandatory" type="checkbox">
                    <span>强制更新</span>
                  </label>
                  <label class="checkbox">
                    <input v-model="channelDraft.paused" type="checkbox">
                    <span>暂停灰度</span>
                  </label>
                </div>
                <span class="field-hint">勾选「强制更新」并设置强制截止后，超过截止日期仍未升级的设备会标记为不合规。</span>
              </div>
            </div>
          </section>
          <section class="drawer-section">
            <div class="sec-title">更新说明（每行一条）</div>
            <div class="form-grid">
              <label class="field span-2">
                <textarea
                  v-model="channelDraft.releaseNotesText"
                  class="textarea"
                  rows="5"
                  aria-label="更新说明"
                  placeholder="修复长时间会话的内存增长&#10;插件市场支持离线包导入"
                />
                <span class="field-hint">展示在客户端更新弹窗、发布记录与安装包版本页；留空表示不展示更新说明。</span>
              </label>
            </div>
          </section>
          <section class="drawer-section">
            <div class="sec-title">系统与安装包</div>
            <div class="form-grid">
              <label class="field span-2">
                <span class="field-label">最低支持系统</span>
                <select v-model="selectedSystemRequirement" class="select" aria-label="最低支持系统">
                  <option v-if="selectedSystemRequirement === ''" value="">请选择最低支持系统</option>
                  <option v-for="requirement in systemRequirementOptions" :key="requirement" :value="requirement">
                    {{ requirement }}
                  </option>
                </select>
                <span class="field-hint">
                  按当前平台列出最近几个大版本；选择最低版本后，该版本及以上均受支持。
                </span>
              </label>
              <div class="field span-2">
                <span class="field-label">平台安装包</span>
                <div class="release-installers">
                  <div
                    v-for="target in draftTargets"
                    :key="target"
                    class="release-installer-row"
                    :class="{ 'is-drag': draftDragTarget === target }"
                    @dragenter.prevent="onDraftDragEnter(target)"
                    @dragover.prevent="onDraftDragOver(target, $event)"
                    @dragleave.prevent="onDraftDragLeave(target, $event)"
                    @drop.prevent="onDraftDrop(target, $event)"
                  >
                    <div class="release-installer-info">
                      <span class="release-installer-platform">{{ targetLabel(target) }}</span>
                      <span v-if="draftFiles[target]" class="release-installer-state is-pending">
                        待上传：{{ draftFiles[target]?.name }} · {{ formatBytes(draftFiles[target]?.size ?? 0) }}
                      </span>
                      <span v-else-if="draftPackage(target)" class="release-installer-state">
                        已上传：{{ draftPackage(target)?.filename }} · {{ formatBytes(draftPackage(target)?.size ?? 0) }}
                      </span>
                      <span v-else class="release-installer-state">未上传 · 可点击右侧按钮选择，或直接拖入文件</span>
                    </div>
                    <div class="release-installer-actions">
                      <button
                        type="button"
                        class="btn btn-sm"
                        :disabled="saving || publishing !== ''"
                        @click="pickDraftInstaller(target)"
                      >{{ draftFiles[target] || draftPackage(target) ? '替换文件' : '选择文件' }}</button>
                      <button
                        v-if="draftFiles[target]"
                        type="button"
                        class="btn btn-sm btn-ghost"
                        :disabled="saving || publishing !== ''"
                        @click="clearDraftInstaller(target)"
                      >取消选择</button>
                    </div>
                  </div>
                </div>
                <p class="field-hint">
                  仅影响当前平台客户端；相同「通道 / 版本 / 平台」的安装包会被覆盖，macOS 自动更新需要 zip 安装包。未选择文件不会改动已有安装包；可将文件拖入该行上传，系统会按文件类型自动匹配平台。
                </p>
              </div>
            </div>
          </section>
        </div>
        <footer class="drawer-foot">
          <button
            v-if="!channelIsNew"
            type="button"
            class="btn btn-danger"
            :disabled="saving || publishing !== ''"
            @click="removeChannel(editingChannel)"
          >删除该版本</button>
          <span v-if="!draftReady" class="field-hint">请先填写通道名称和版本</span>
          <span class="grow"></span>
          <button
            type="button"
            class="btn"
            :disabled="saving || publishing !== ''"
            @click="cancelChannelEdit"
          >取消</button>
          <template v-if="channelIsNew">
            <button
              type="button"
              class="btn"
              :disabled="saving || publishing !== '' || !draftReady"
              @click="commitChannelEdit"
            >{{ saving ? '保存中…' : Object.keys(draftFiles).length > 0 ? '保存并上传' : '保存草稿' }}</button>
            <button
              type="button"
              class="btn btn-primary"
              :disabled="saving || publishing !== '' || !draftReady"
              @click="publishDraft"
            >{{ publishing !== '' ? '发布中…' : Object.keys(draftFiles).length > 0 ? '上传并发布' : '发布' }}</button>
          </template>
          <template v-else>
            <button
              type="button"
              class="btn"
              :disabled="saving || publishing !== '' || !draftReady"
              @click="publishDraft"
            >{{ publishing !== '' ? '发布中…' : Object.keys(draftFiles).length > 0 ? '上传并发布' : '发布' }}</button>
            <button
              type="button"
              class="btn btn-primary"
              :disabled="saving || publishing !== '' || !draftReady"
              @click="commitChannelEdit"
            >{{ saving ? '保存中…' : Object.keys(draftFiles).length > 0 ? '保存并上传' : '保存' }}</button>
          </template>
        </footer>
      </aside>
    </template>
  </section>
</template>

<style scoped>
.release-toggles {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 24px;
  min-height: 34px;
}

.release-toggles .checkbox {
  min-height: 0;
  font-size: 12.5px;
}

.channel-platforms {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  margin-top: 4px;
}

.cell-flex {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.grid-2-1 {
  align-items: start;
}

.rollout-progress {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 130px;
}

.rollout-progress .progress {
  flex: 1 1 auto;
}

.rollout-progress .tiny {
  width: 34px;
  flex: 0 0 auto;
  text-align: right;
}

.upload-input {
  display: none;
}

.upload-drop {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  margin-top: 12px;
  padding: 18px 16px;
  border: 1.5px dashed var(--line-2);
  border-radius: var(--r-md);
  background: var(--surface-2);
  color: var(--ink-3);
  text-align: center;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    background 0.15s ease,
    box-shadow 0.15s ease;
}

.upload-drop:hover {
  border-color: var(--brand-line);
  background: var(--surface-hover);
}

.upload-drop:focus-visible {
  outline: none;
  border-color: var(--brand);
  box-shadow: var(--ring);
}

.upload-drop.is-drag {
  border-style: solid;
  border-color: var(--brand);
  background: var(--brand-soft);
  color: var(--brand-ink);
}

.upload-drop.has-file {
  border-style: solid;
  border-color: var(--line-2);
  background: var(--surface);
}

.upload-drop.is-busy {
  cursor: progress;
  opacity: 0.6;
}

.upload-icon {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  margin-bottom: 2px;
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--surface);
  color: var(--ink-4);
}

.upload-drop.is-drag .upload-icon {
  border-color: var(--brand-line);
  color: var(--brand);
}

.upload-icon svg {
  width: 17px;
  height: 17px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.upload-title {
  color: var(--ink);
  font-size: 13.5px;
  font-weight: 600;
}

.upload-filename {
  max-width: 100%;
  overflow-wrap: anywhere;
}

.upload-hint {
  max-width: 52ch;
  font-size: 12px;
  line-height: 1.55;
}

.field-hint code {
  overflow-wrap: anywhere;
}

.packages-table td {
  vertical-align: middle;
}

.release-installers {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.release-installer-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--surface-2);
  transition:
    border-color 0.15s ease,
    background 0.15s ease;
}

.release-installer-row.is-drag {
  border-color: var(--brand);
  background: var(--brand-soft);
}

.release-installer-info {
  display: flex;
  flex: 1 1 220px;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.release-installer-platform {
  color: var(--ink);
  font-size: 12.5px;
  font-weight: 600;
}

.release-installer-state {
  color: var(--ink-3);
  font-size: 12px;
  overflow-wrap: anywhere;
}

.release-installer-state.is-pending {
  color: var(--brand-ink);
}

.release-installer-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
}

@media (max-width: 1280px) {
  .rollout-table td:first-child:not([colspan]),
  .rollout-table td:last-child:not([colspan]) {
    display: block;
  }

  .rollout-table td:first-child::before,
  .rollout-table td:last-child::before {
    display: none;
  }
}

.updates-tabbed {
  padding-bottom: 16px;
}

.updates-tabbed > :not(.tabs) {
  margin: 16px 16px 0;
}

.platform-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.platform-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 11px;
  border: 1px solid var(--line);
  border-radius: var(--r-pill);
  background: var(--surface);
  color: var(--ink-2);
  font-size: 12px;
  cursor: pointer;
  transition: border-color 0.14s ease, background 0.14s ease, color 0.14s ease;
}

.platform-tab:hover {
  border-color: var(--brand-line);
  color: var(--brand-ink);
}

.platform-tab.active {
  border-color: var(--brand);
  background: var(--brand-soft);
  color: var(--brand-ink);
  font-weight: 600;
}

.platform-tab .count {
  color: var(--ink-3);
  font-size: 11px;
  font-weight: 500;
}

#update-rollout.is-highlight {
  animation: rollout-highlight 1.6s ease;
}

@keyframes rollout-highlight {
  0%,
  100% {
    box-shadow: none;
  }

  20%,
  60% {
    box-shadow: 0 0 0 3px var(--brand-line);
  }
}
</style>
