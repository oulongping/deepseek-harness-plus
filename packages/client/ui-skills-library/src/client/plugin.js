import React from 'react'
import CSS from './styles.css?inline'
import ICONS from './icons.js'

const { useState, useEffect, useRef, useCallback } = React
const h = React.createElement

    const NS = 'skills-library'
    const PANEL_ID = 'skills-library'
    const API_BASE = (() => {
      try {
        const pathname = new URL('.', document.baseURI).pathname.replace(/^\/+/, '/')
        return pathname.endsWith('/') ? pathname : pathname + '/'
      } catch {
        return '/'
      }
    })()
    const API = API_BASE + 'skills-library/api/'

    const ZH = {
      'panel.label': '技能库',
      'title': '技能库',
      'subtitle.before': '上传或从来源安装技能，在对话中用 ',
      'subtitle.after': ' 引用它们完成工作。',
      'action.link': '从链接安装',
      'action.upload': '上传技能',
      'tabs.label': '技能库视图',
      'tab.installed': '已安装',
      'tab.discover': '发现技能',
      'search.installed': '搜索已安装技能',
      'search.discover': '搜索可安装的技能',
      'search.label': '搜索技能',
      'common.close': '关闭',
      'common.cancel': '取消',
      'common.retry': '重试',
      'common.all': '全部',
      'common.remove': '移除',
      'loading': '正在读取技能库…',
      'load.error': '无法读取技能库：{message}',
      'list.count': '{count} 个已安装',
      'list.found': '找到 {count} 个技能',
      'list.empty': '还没有已安装的技能',
      'list.nomatch': '没有找到匹配的技能',
      'list.foot.before': '在对话中输入 ',
      'list.foot.after': ' 即可引用已启用的技能',
      'detail.enabled': '已启用',
      'detail.disabled': '已停用',
      'detail.quote': '在对话中引用',
      'detail.copy': '复制 /{name}',
      'detail.preview': '查看 SKILL.md',
      'detail.remove': '移除技能',
      'detail.removeConfirm': '移除后，新会话将不再加载「{name}」。',
      'detail.confirmRemove': '确认移除',
      'detail.whenToUse': '何时使用',
      'detail.howToQuote': '在对话中引用',
      'detail.quoteHintBefore': '在对话输入框输入 ',
      'detail.quoteHintAfter': ' 选择技能，或用上方按钮直接打开一个新会话。',
      'detail.files': '文件',
      'detail.filesCount': '{count} 个文件',
      'detail.source.upload': '本地上传',
      'detail.source.link': '来自链接',
      'detail.source.discover': '来自 {source}',
      'detail.source.unknown': '未知来源',
      'detail.noUserInvocable': '此技能设置了 user-invocable: false，不能在对话中用 /{name} 直接调用；可让模型加载它。',
      'detail.disabledQuoteHint': '技能已停用，启用后才能引用。',
      'detail.enable': '启用 {name}',
      'detail.disable': '停用 {name}',
      'detail.submitMarket': '提交到企业市场',
      'detail.submitAgain': '重新提交到企业市场',
      'detail.submitBusy': '正在打包并提交…',
      'detail.submitConfirm': '确认将该技能提交给管理员审核？',
      'detail.confirmSubmit': '提交',
      'detail.submitSignedOut': '请先登录企业账号',
      'detail.submitVersion': 'v{version} 已提交',
      'detail.submitLockedReview': '该版本已提交，正在审核中',
      'detail.submitLockedApproved': '该版本已上架到企业市场',
      'detail.submitPrevious': '已提交 v{version} · {status}',
      'submit.status.review': '已提交 · 审核中',
      'submit.status.approved': '已上架',
      'submit.status.rejected': '已驳回',
      'submit.status.disabled': '已下架',
      'submit.status.other': '已提交',
      'toast.submitted': '已提交，等待管理员审核',
      'error.submit': '提交到企业市场失败',
      'empty.title': '还没有安装任何技能',
      'empty.desc': '上传 SKILL.md、文件夹或 .zip，或者去「发现技能」里按地址查找。',
      'empty.upload': '上传技能',
      'empty.discover': '去发现技能',
      'toast.enabled': '已启用：{name}',
      'toast.disabled': '已停用：{name}',
      'toast.removed': '已移除：{name}',
      'toast.installed': '已安装：{name}',
      'toast.copied': '已复制 /{name}',
      'toast.copyFailed': '复制失败，请手动输入 /{name}',
      'toast.sourceAdded': '已添加发现源',
      'toast.sourceRemoved': '已移除发现源',
      'toast.quoteFailed': '无法打开新会话，已复制 /{name}',
      'install.title': '安装技能',
      'install.tablistLabel': '安装方式',
      'install.tab.upload': '上传文件',
      'install.tab.link': '从链接安装',
      'install.dropTitle': '拖拽 SKILL.md 或 .zip 到这里',
      'install.chooseFile': '选择文件',
      'install.chooseFolder': '选择文件夹',
      'install.dropHint': '也可以选择技能文件夹；支持单个 SKILL.md / .md 文件、技能文件夹，或包含技能目录的 .zip',
      'install.filesCount': '已选择 {count} 个文件（{size}）',
      'install.busy': '正在安装…',
      'install.submit': '安装技能',
      'install.hint': '上传后会校验 SKILL.md 结构，不会自动执行其中的脚本。',
      'install.linkLabel': '技能链接',
      'install.linkPlaceholder': 'https://github.com/owner/repo/tree/main/skills/my-skill',
      'install.linkHint': '支持 SKILL.md 直链，以及 GitHub / GitLab 的 blob、tree 和仓库页面链接。',
      'install.linkSubmit': '安装技能',
      'install.error.noFiles': '请选择 SKILL.md、技能文件夹或 .zip 技能包',
      'install.error.tooLarge': '文件总大小超过 24 MB 上限',
      'install.error.tooMany': '文件数量超过 500 个上限',
      'install.error.noLink': '请填写技能链接',
      'discover.emptyTitle': '填入技能索引地址，发现技能',
      'discover.emptyDescription': '支持 JSON 索引地址，或 GitHub / GitLab 仓库地址。写入地址并读取索引后，即可在这里浏览和安装技能。',
      'discover.addressLabel': '技能索引地址',
      'discover.addressPlaceholder': 'https://example.com/skills/index.json 或 https://github.com/owner/repo',
      'discover.addButton': '发现技能',
      'discover.addSource': '添加发现源',
      'discover.installNamed': '安装 {name}',
      'discover.sample.label': '填入示例：',
      'discover.sample.github': 'GitHub 仓库',
      'discover.trust': '索引由第三方提供。只添加你信任的来源：其中的技能可能包含可执行的脚本。',
      'discover.sourceSwitch': '切换发现源，当前为 {source}',
      'discover.sourcesLabel': '发现源列表',
      'discover.refresh': '刷新',
      'discover.manage': '管理发现源…',
      'discover.loading': '正在读取索引…',
      'discover.indexError': '无法读取此索引',
      'discover.retry': '重试',
      'discover.emptyIndex': '此索引没有技能',
      'discover.noMatches': '没有符合条件的技能',
      'discover.install': '安装',
      'discover.installed': '已安装',
      'discover.installing': '安装中…',
      'discover.noDescription': '没有描述',
      'sources.title': '发现源',
      'sources.description': '技能发现从这些索引地址读取：可以直接填 JSON 地址，也可以填 GitHub / GitLab 仓库地址。',
      'sources.listLabel': '已添加的发现源',
      'sources.none': '还没有添加发现源',
      'sources.addTitle': '添加发现源',
      'sources.addressLabel': '发现源地址',
      'sources.addressPlaceholder': 'https://example.com/skills/index.json',
      'sources.pathLabel': '索引文件路径（可选）',
      'sources.pathPlaceholder': 'index.json',
      'sources.refLabel': 'Git 引用（可选）',
      'sources.refPlaceholder': '默认分支',
      'sources.add': '添加',
      'sources.adding': '正在添加…',
      'sources.remove': '移除发现源 {name}',
      'sources.trust': '索引由第三方提供。只添加你信任的来源：其中的技能可能包含可执行的脚本。',
      'sources.hint': 'GitHub 仓库没有 index.json 时会自动查找其中的 SKILL.md；GitLab 仓库读取仓库根目录的 index.json。路径和 Git 引用留空时读取默认分支。',
      'preview.title': 'SKILL.md 预览',
      'preview.loading': '正在读取 SKILL.md…',
      'error.network': '无法连接到技能库服务',
      'error.invalidResponse': '技能库服务返回了无效内容',
      'error.generic': '操作失败',
      'error.upload': '上传失败',
      'error.install': '安装失败',
      'error.remove': '移除失败',
      'error.add': '添加失败',
      'error.read': '读取失败',
      'error.readIndex': '读取索引失败',
    }

    const EN = {
      'panel.label': 'Skills library',
      'title': 'Skills library',
      'subtitle.before': 'Upload or install skills from sources, then reference them in chat with ',
      'subtitle.after': '.',
      'action.link': 'Install from link',
      'action.upload': 'Upload skill',
      'tabs.label': 'Skills library views',
      'tab.installed': 'Installed',
      'tab.discover': 'Discover',
      'search.installed': 'Search installed skills',
      'search.discover': 'Search installable skills',
      'search.label': 'Search skills',
      'common.close': 'Close',
      'common.cancel': 'Cancel',
      'common.retry': 'Retry',
      'common.all': 'All',
      'common.remove': 'Remove',
      'loading': 'Reading the skill library…',
      'load.error': 'Could not read the skill library: {message}',
      'list.count': '{count} installed',
      'list.found': '{count} skills found',
      'list.empty': 'No skills installed yet',
      'list.nomatch': 'No matching skills',
      'list.foot.before': 'Type ',
      'list.foot.after': ' in chat to reference an enabled skill',
      'detail.enabled': 'Enabled',
      'detail.disabled': 'Disabled',
      'detail.quote': 'Reference in chat',
      'detail.copy': 'Copy /{name}',
      'detail.preview': 'View SKILL.md',
      'detail.remove': 'Remove skill',
      'detail.removeConfirm': 'After removal, new sessions will no longer load "{name}".',
      'detail.confirmRemove': 'Remove',
      'detail.whenToUse': 'When to use',
      'detail.howToQuote': 'Reference in chat',
      'detail.quoteHintBefore': 'Type ',
      'detail.quoteHintAfter': ' in the composer to pick a skill, or use the button above to open a new conversation with it.',
      'detail.files': 'Files',
      'detail.filesCount': '{count} files',
      'detail.source.upload': 'Local upload',
      'detail.source.link': 'From link',
      'detail.source.discover': 'From {source}',
      'detail.source.unknown': 'Unknown source',
      'detail.noUserInvocable': 'This skill sets user-invocable: false, so /{name} cannot be used directly; ask the model to load it.',
      'detail.disabledQuoteHint': 'Enable the skill before referencing it.',
      'detail.enable': 'Enable {name}',
      'detail.disable': 'Disable {name}',
      'detail.submitMarket': 'Submit to enterprise market',
      'detail.submitAgain': 'Resubmit to enterprise market',
      'detail.submitBusy': 'Packing and submitting…',
      'detail.submitConfirm': 'Send this skill to an administrator for review?',
      'detail.confirmSubmit': 'Submit',
      'detail.submitSignedOut': 'Sign in to the enterprise account first',
      'detail.submitVersion': 'v{version} submitted',
      'detail.submitLockedReview': 'This version is already under review',
      'detail.submitLockedApproved': 'This version is already published',
      'detail.submitPrevious': 'Previously submitted v{version} · {status}',
      'submit.status.review': 'Submitted · In review',
      'submit.status.approved': 'Published',
      'submit.status.rejected': 'Rejected',
      'submit.status.disabled': 'Withdrawn',
      'submit.status.other': 'Submitted',
      'toast.submitted': 'Submitted for review',
      'error.submit': 'Could not submit to the enterprise market',
      'empty.title': 'No skills installed yet',
      'empty.desc': 'Upload a SKILL.md, a folder, or a .zip, or enter an index address in Discover.',
      'empty.upload': 'Upload skill',
      'empty.discover': 'Go to Discover',
      'toast.enabled': 'Enabled: {name}',
      'toast.disabled': 'Disabled: {name}',
      'toast.removed': 'Removed: {name}',
      'toast.installed': 'Installed: {name}',
      'toast.copied': 'Copied /{name}',
      'toast.copyFailed': 'Copy failed; type /{name} manually',
      'toast.sourceAdded': 'Discovery source added',
      'toast.sourceRemoved': 'Discovery source removed',
      'toast.quoteFailed': 'Could not open a new conversation; copied /{name}',
      'install.title': 'Install a skill',
      'install.tablistLabel': 'Install method',
      'install.tab.upload': 'Upload files',
      'install.tab.link': 'From link',
      'install.dropTitle': 'Drop a SKILL.md or .zip here',
      'install.chooseFile': 'Choose files',
      'install.chooseFolder': 'Choose folder',
      'install.dropHint': 'You can also choose a skill folder; supports a single SKILL.md / .md, a skill folder, or a .zip containing a skill directory.',
      'install.filesCount': '{count} files selected ({size})',
      'install.busy': 'Installing…',
      'install.submit': 'Install skill',
      'install.hint': 'The SKILL.md structure is validated before install; scripts are not executed.',
      'install.linkLabel': 'Skill link',
      'install.linkPlaceholder': 'https://github.com/owner/repo/tree/main/skills/my-skill',
      'install.linkHint': 'Supports direct SKILL.md links and GitHub / GitLab blob, tree, and repository page links.',
      'install.linkSubmit': 'Install skill',
      'install.error.noFiles': 'Choose a SKILL.md, a skill folder, or a .zip package',
      'install.error.tooLarge': 'Total size exceeds the 24 MB limit',
      'install.error.tooMany': 'File count exceeds the 500-file limit',
      'install.error.noLink': 'Enter a skill link',
      'discover.emptyTitle': 'Enter a skill index address to discover skills',
      'discover.emptyDescription': 'Use a JSON index address or a GitHub / GitLab repository address. After the index is read, its skills appear here to browse and install.',
      'discover.addressLabel': 'Skill index address',
      'discover.addressPlaceholder': 'https://example.com/skills/index.json or https://github.com/owner/repo',
      'discover.addButton': 'Discover skills',
      'discover.addSource': 'Add source',
      'discover.installNamed': 'Install {name}',
      'discover.sample.label': 'Try:',
      'discover.sample.github': 'GitHub repository',
      'discover.trust': 'Indexes are third-party content. Add only sources you trust: skills may contain executable scripts.',
      'discover.sourceSwitch': 'Switch discovery source, currently {source}',
      'discover.sourcesLabel': 'Discovery sources',
      'discover.refresh': 'Refresh',
      'discover.manage': 'Manage sources…',
      'discover.loading': 'Reading the index…',
      'discover.indexError': 'Could not read this index',
      'discover.retry': 'Retry',
      'discover.emptyIndex': 'This index has no skills',
      'discover.noMatches': 'No matching skills',
      'discover.install': 'Install',
      'discover.installed': 'Installed',
      'discover.installing': 'Installing…',
      'discover.noDescription': 'No description',
      'sources.title': 'Discovery sources',
      'sources.description': 'Skill discovery reads these index addresses: a JSON index URL or a GitHub / GitLab repository URL.',
      'sources.listLabel': 'Added sources',
      'sources.none': 'No discovery sources yet',
      'sources.addTitle': 'Add a source',
      'sources.addressLabel': 'Source address',
      'sources.addressPlaceholder': 'https://example.com/skills/index.json',
      'sources.pathLabel': 'Index path (optional)',
      'sources.pathPlaceholder': 'index.json',
      'sources.refLabel': 'Git ref (optional)',
      'sources.refPlaceholder': 'default branch',
      'sources.add': 'Add',
      'sources.adding': 'Adding…',
      'sources.remove': 'Remove source {name}',
      'sources.trust': 'Indexes are third-party content. Add only sources you trust: skills may contain executable scripts.',
      'sources.hint': 'GitHub repositories without index.json are scanned for SKILL.md files; GitLab repositories read index.json. Leave path and ref blank to read the default branch.',
      'preview.title': 'SKILL.md preview',
      'preview.loading': 'Reading SKILL.md…',
      'error.network': 'Could not connect to the skills library service',
      'error.invalidResponse': 'The skills library service returned an invalid response',
      'error.generic': 'Something went wrong',
      'error.upload': 'Upload failed',
      'error.install': 'Install failed',
      'error.remove': 'Remove failed',
      'error.add': 'Add failed',
      'error.read': 'Could not read the file',
      'error.readIndex': 'Could not read the index',
    }

    const DICTS = { zh: ZH, en: EN }

    function cx() {
      const out = []
      for (let i = 0; i < arguments.length; i++) if (arguments[i]) out.push(arguments[i])
      return out.join(' ')
    }

    function Icon({ name, size = 16, className = '' }) {
      return h('svg', {
        className: cx('skl-i', className),
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.6,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
        focusable: 'false',
        dangerouslySetInnerHTML: { __html: ICONS[name] || ICONS.book || '' },
      })
    }

    function tintFor(name) {
      const tint = ['brand', 'success', 'warn', 'error', 'idle']
      let hash = 0
      const text = String(name || '')
      for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) >>> 0
      return tint[hash % tint.length]
    }

    function iconForSkill(skill) {
      const text = [skill.name, skill.title, skill.category, skill.description].filter(Boolean).join(' ').toLowerCase()
      if (/meeting|会议|纪要/.test(text)) return 'clipboard'
      if (/design|ui|视觉|设计|palette/.test(text)) return 'palette'
      if (/data|chart|分析|数据|excel|表格|table|spreadsheet/.test(text)) return 'chart-bar'
      if (/video|视频|media|音频/.test(text)) return 'video'
      if (/code|开发|测试|test|review|代码/.test(text)) return 'code'
      if (/contract|legal|合同|法务|shield|security|安全/.test(text)) return 'shield-check'
      if (/slide|ppt|演示|幻灯|presentation/.test(text)) return 'layers-intersect'
      if (/calendar|日程|calendar|schedule/.test(text)) return 'calendar'
      if (/research|调研|资料|world|search|搜索/.test(text)) return 'world'
      if (/pdf|文档|word|doc|report|报告/.test(text)) return 'file'
      return 'book'
    }

    function formatBytes(size) {
      if (!Number.isFinite(size) || size < 0) return ''
      if (size < 1024) return size + ' B'
      if (size < 1024 * 1024) return Math.max(1, Math.round(size / 1024)) + ' KB'
      return (size / 1048576).toFixed(1) + ' MB'
    }

    function matchesQuery(fields, query) {
      if (!query) return true
      const needle = query.toLowerCase()
      for (const field of fields) {
        if (field === undefined || field === null) continue
        const value = Array.isArray(field) ? field.join(' ') : String(field)
        if (value.toLowerCase().indexOf(needle) !== -1) return true
      }
      return false
    }

    function sourceLabel(t, skill) {
      if (skill.sourceKind === 'upload') return t('detail.source.upload')
      if (skill.sourceKind === 'link') return t('detail.source.link')
      if (skill.sourceKind === 'discover') return t('detail.source.discover', { source: skill.sourceLabel || '—' })
      return skill.sourceLabel || t('detail.source.unknown')
    }

    function toBase64(arrayBuffer) {
      const bytes = new Uint8Array(arrayBuffer)
      const chunk = 0x8000
      let binary = ''
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + chunk, bytes.length)))
      }
      return btoa(binary)
    }

    function currentLang() {
      const lang = (typeof document !== 'undefined' && document.documentElement && document.documentElement.lang) || ''
      return lang.toLowerCase().indexOf('zh') === 0 ? 'zh' : 'en'
    }

    function codedError(code) {
      const error = new Error(code)
      error.code = code
      return error
    }

    function errorMessage(error, t, fallbackKey) {
      if (error && error.code === 'network') return t('error.network')
      if (error && error.code === 'invalidResponse') return t('error.invalidResponse')
      if (error && error.message) return error.message
      return t(fallbackKey || 'error.generic')
    }

    const SUBMISSION_VERSION_RE = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/

    function submissionVersion(value) {
      const raw = String(value || '').trim()
      return SUBMISSION_VERSION_RE.test(raw) ? raw : '1.0.0'
    }

    function skillPackageName(name) {
      return '@skills/' + name
    }

    function submissionStatusLabel(t, status) {
      switch (String(status || '').toUpperCase()) {
        case 'REVIEW': return t('submit.status.review')
        case 'APPROVED': return t('submit.status.approved')
        case 'REJECTED': return t('submit.status.rejected')
        case 'DISABLED': return t('submit.status.disabled')
        default: return t('submit.status.other')
      }
    }

    function submissionStatusTone(status) {
      switch (String(status || '').toUpperCase()) {
        case 'REVIEW': return 'info'
        case 'APPROVED': return 'success'
        case 'REJECTED': return 'danger'
        case 'DISABLED': return 'neutral'
        default: return 'outline'
      }
    }

    function isSubmissionLocked(status) {
      const normalized = String(status || '').toUpperCase()
      return normalized === 'REVIEW' || normalized === 'APPROVED'
    }

    function submissionsForSkill(rows, name) {
      const packageName = skillPackageName(name)
      return (rows || []).filter((row) => row && row.name === packageName)
    }

    function submissionForVersion(rows, name, version) {
      const packageName = skillPackageName(name)
      return (rows || []).find((row) => row && row.name === packageName && row.version === version)
    }

    function latestSubmissionFor(rows, name) {
      const packageName = skillPackageName(name)
      return (rows || []).find((row) => row && row.name === packageName)
    }

    function submissionBadge(t, rows, skill) {
      const version = submissionVersion(skill.version)
      const exact = submissionForVersion(rows, skill.name, version)
      const latest = exact || latestSubmissionFor(rows, skill.name)
      if (!latest) return null
      if (exact) {
        return {
          label: submissionStatusLabel(t, exact.status),
          tone: submissionStatusTone(exact.status),
        }
      }
      return { label: t('detail.submitVersion', { version: latest.version }), tone: 'outline' }
    }

    async function api(path, body) {
      const init = {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { accept: 'application/json', 'x-skills-library-lang': currentLang() },
      }
      if (body !== undefined) {
        init.method = 'POST'
        init.headers['content-type'] = 'application/json'
        init.body = JSON.stringify(body)
      }
      let response
      try {
        response = await fetch(API + path, init)
      } catch {
        throw codedError('network')
      }
      let data = null
      try { data = await response.json() } catch { data = null }
      if (!response.ok) throw new Error(data && data.error ? data.error : 'HTTP ' + response.status)
      if (!data) throw codedError('invalidResponse')
      return data
    }

    function Modal({ t, title, onClose, className, locked, children }) {
      const ref = useRef(null)
      const previousFocus = useRef(null)
      const closeRef = useRef(onClose)
      closeRef.current = locked ? function () {} : onClose

      useEffect(() => {
        previousFocus.current = document.activeElement
        const root = ref.current
        if (root) {
          const target = root.querySelector('[data-autofocus]') || root.querySelector('input, button')
          if (target && typeof target.focus === 'function') {
            try { target.focus() } catch { /* ignore */ }
          }
        }
        const onKey = (event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            closeRef.current()
            return
          }
          if (event.key !== 'Tab' || !ref.current) return
          const nodes = ref.current.querySelectorAll('button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')
          const list = Array.prototype.filter.call(nodes, (node) => node.getClientRects().length > 0)
          if (!list.length) return
          const first = list[0]
          const last = list[list.length - 1]
          const active = document.activeElement
          if (event.shiftKey && (active === first || !ref.current.contains(active))) {
            event.preventDefault()
            last.focus()
          } else if (!event.shiftKey && (active === last || !ref.current.contains(active))) {
            event.preventDefault()
            first.focus()
          }
        }
        document.addEventListener('keydown', onKey, true)
        return () => {
          document.removeEventListener('keydown', onKey, true)
          const previous = previousFocus.current
          if (previous && previous.isConnected && typeof previous.focus === 'function') {
            try { previous.focus() } catch { /* ignore */ }
          }
        }
      }, [])

      return h('div', {
        className: 'skl-modal-backdrop',
        onMouseDown: (event) => { if (!locked && event.target === event.currentTarget) onClose() },
      },
      h('div', {
        className: cx('skl-modal', className),
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': title,
        ref,
      },
      h('div', { className: 'skl-modal-head' },
        h('h2', { className: 'skl-modal-title' }, title),
        h('button', {
          type: 'button', className: 'skl-iconbtn', 'aria-label': t('common.close'), title: t('common.close'),
          disabled: Boolean(locked),
          onClick: onClose,
        }, h(Icon, { name: 'x' }))
      ),
      children))
    }

    function SourceMenu({ t, activeSource, sources, onSelect, onManage }) {
      const [open, setOpen] = useState(false)
      const wrapRef = useRef(null)
      const triggerRef = useRef(null)
      const menuRef = useRef(null)
      const wantFocus = useRef(false)

      useEffect(() => {
        if (!open) return undefined
        const onDown = (event) => {
          if (wrapRef.current && !wrapRef.current.contains(event.target)) setOpen(false)
        }
        document.addEventListener('mousedown', onDown)
        return () => document.removeEventListener('mousedown', onDown)
      }, [open])

      useEffect(() => {
        if (!open || !wantFocus.current) return
        wantFocus.current = false
        const first = menuRef.current && menuRef.current.querySelector('[role^="menuitem"]')
        if (first && typeof first.focus === 'function') first.focus()
      }, [open])

      function close(restoreFocus) {
        setOpen(false)
        if (restoreFocus && triggerRef.current) triggerRef.current.focus()
      }

      function onTriggerKeyDown(event) {
        if (event.key === 'ArrowDown') {
          event.preventDefault()
          if (open) {
            const first = menuRef.current && menuRef.current.querySelector('[role^="menuitem"]')
            if (first) first.focus()
          } else {
            wantFocus.current = true
            setOpen(true)
          }
        } else if (event.key === 'Escape' && open) {
          event.preventDefault()
          close(true)
        }
      }

      function onMenuKeyDown(event) {
        const menu = menuRef.current
        if (!menu) return
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          close(true)
          return
        }
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Home' && event.key !== 'End') return
        const items = Array.prototype.slice.call(menu.querySelectorAll('[role^="menuitem"]'))
        if (!items.length) return
        event.preventDefault()
        const index = items.indexOf(document.activeElement)
        let next
        if (event.key === 'Home') next = 0
        else if (event.key === 'End') next = items.length - 1
        else if (event.key === 'ArrowDown') next = (index + 1 + items.length) % items.length
        else next = (index - 1 + items.length) % items.length
        items[next].focus()
      }

      return h('div', { className: 'skl-srcwrap', ref: wrapRef },
        h('button', {
          type: 'button',
          className: 'skl-srctrigger',
          ref: triggerRef,
          'aria-haspopup': 'menu',
          'aria-expanded': open,
          'aria-label': t('discover.sourceSwitch', { source: activeSource.title || activeSource.display }),
          onClick: () => setOpen((value) => !value),
          onKeyDown: onTriggerKeyDown,
        },
        h('span', { className: 'skl-ico skl-ico-sm skl-tint-brand' }, h(Icon, { name: activeSource.kind === 'git' ? 'code' : 'world' })),
        h('span', { className: 'skl-srctext' },
          h('strong', null, activeSource.title || activeSource.display),
          h('span', null, activeSource.display)
        ),
        h(Icon, { name: 'chevron-down' })),
        open ? h('div', {
          className: 'skl-menu', role: 'menu', 'aria-label': t('discover.sourcesLabel'),
          ref: menuRef, onKeyDown: onMenuKeyDown,
        },
          sources.map((source) => h('button', {
            key: source.id,
            type: 'button',
            role: 'menuitemradio',
            'aria-checked': source.id === activeSource.id,
            className: cx('skl-menuitem', source.id === activeSource.id && 'on'),
            onClick: () => { close(true); onSelect(source.id) },
          },
          h('span', { className: 'skl-ico skl-ico-sm skl-tint-brand' }, h(Icon, { name: source.kind === 'git' ? 'code' : 'world' })),
          h('span', { className: 'skl-menutext' },
            h('strong', null, source.title || source.display),
            h('span', null, source.display)),
          source.id === activeSource.id ? h(Icon, { name: 'check', className: 'skl-menucheck' }) : null)),
          h('div', { className: 'skl-menudiv', role: 'separator' }),
          h('button', {
            type: 'button', role: 'menuitem', className: 'skl-menuitem',
            onClick: () => { close(true); onManage() },
          },
            h(Icon, { name: 'link' }),
            h('span', { className: 'skl-menutext' }, h('strong', null, t('discover.manage')))))
        : null)
    }

    function DiscoverSkeleton({ t }) {
      let i
      const cards = []
      for (i = 0; i < 4; i++) {
        cards.push(h('div', { className: 'skl-dcard skl-skel', key: i, 'aria-hidden': 'true' },
          h('div', { className: 'skl-dchead' },
            h('span', { className: 'skl-skelbox' }),
            h('div', { className: 'skl-dcname' },
              h('div', { className: 'skl-skel-line w60', style: { marginBottom: 6 } }),
              h('div', { className: 'skl-skel-line w40' }))),
          h('div', { className: 'skl-skel-line w90' }),
          h('div', { className: 'skl-skel-line w70' }),
          h('div', { className: 'skl-dcfoot' },
            h('div', { className: 'skl-skel-line w40' }),
            h('div', { className: 'skl-skel-line w40', style: { width: 56 } }))))
      }
      return h(React.Fragment, null,
        h('div', { className: 'skl-loading' }, h('span', { className: 'skl-spin' }), t('discover.loading')),
        cards)
    }

    function DiscoverCard({ t, entry, installed, installing, locked, onInstall }) {
      const meta = []
      if (entry.version) meta.push('v' + entry.version)
      if (entry.author) meta.push(entry.author)
      const labels = []
      if (entry.category) labels.push(entry.category)
      for (const tag of entry.tags || []) if (!labels.includes(String(tag))) labels.push(String(tag))
      return h('article', { className: 'skl-dcard' },
        h('div', { className: 'skl-dchead' },
          h('span', { className: 'skl-ico skl-ico-lg skl-tint-' + tintFor(entry.name) }, h(Icon, { name: iconForSkill(entry) })),
          h('div', { className: 'skl-dcname' },
            h('strong', null, entry.title || entry.name),
            h('div', { className: 'skl-dcmeta' }, '/' + entry.name + (meta.length ? ' · ' + meta.join(' · ') : '')))),
        h('p', { className: 'skl-dcdesc' }, entry.description || t('discover.noDescription')),
        h('div', { className: 'skl-dcfoot' },
          h('span', { className: 'skl-stats' }, labels.length ? labels.slice(0, 4).join(' · ') : '—'),
          installed
            ? h('span', { className: 'skl-own' }, h(Icon, { name: 'check' }), t('discover.installed'))
            : h('button', {
              type: 'button',
              className: 'skl-btn skl-btn-primary skl-btn-small',
              disabled: installing || locked,
              'aria-label': t('discover.installNamed', { name: entry.title || entry.name }),
              title: t('discover.installNamed', { name: entry.title || entry.name }),
              onClick: () => onInstall(entry),
            }, installing ? h('span', { className: 'skl-spin' }) : h(Icon, { name: 'download' }),
            installing ? t('discover.installing') : t('discover.install'))))
    }

    function SkillRow({ t, skill, selected, busy, submission, onSelect, onToggle }) {
      const label = skill.title || skill.name
      return h('div', { className: cx('skl-row', selected && 'on') },
        h('button', {
          type: 'button',
          className: 'skl-rowhit',
          'aria-pressed': selected,
          onClick: onSelect,
        },
        h('span', { className: 'skl-ico skl-tint-' + tintFor(skill.name) }, h(Icon, { name: iconForSkill(skill) })),
        h('span', { className: 'skl-rowmain' },
          h('span', { className: 'skl-rowtop' },
            h('span', { className: 'skl-name' }, label),
            h('span', { className: 'skl-token' }, '/' + skill.name),
            submission
              ? h('span', { className: 'skl-badge skl-badge-' + submission.tone }, submission.label)
              : null),
          h('span', { className: 'skl-rowdesc' }, skill.description))),
        h('span', { className: 'skl-rowside' },
          h('button', {
            type: 'button',
            role: 'switch',
            'aria-checked': skill.enabled,
            'aria-label': skill.enabled ? t('detail.disable', { name: skill.name }) : t('detail.enable', { name: skill.name }),
            title: skill.enabled ? t('detail.disable', { name: skill.name }) : t('detail.enable', { name: skill.name }),
            className: cx('skl-switch', skill.enabled && 'on'),
            disabled: busy,
            onClick: onToggle,
          }, h('span'))))
    }

    function InstallDialog({ t, initialTab, onClose, onDone }) {
      const [tab, setTab] = useState(initialTab === 'link' ? 'link' : 'upload')
      const [files, setFiles] = useState([])
      const [link, setLink] = useState('')
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(false)
      const [drag, setDrag] = useState(false)
      const fileRef = useRef(null)
      const folderRef = useRef(null)
      const aliveRef = useRef(true)

      useEffect(() => () => { aliveRef.current = false }, [])
      useEffect(() => {
        const input = folderRef.current
        if (!input) return
        input.setAttribute('webkitdirectory', '')
        input.setAttribute('directory', '')
      }, [])

      function pick(next) {
        const list = Array.prototype.slice.call(next || [])
        if (!list.length) return
        setError('')
        setFiles(list)
      }

      function onFileChange(event) {
        pick(event.target.files)
        event.target.value = ''
      }

      async function submitUpload(event) {
        event.preventDefault()
        if (busy) return
        if (!files.length) { setError(t('install.error.noFiles')); return }
        if (files.length > 500) { setError(t('install.error.tooMany')); return }
        let total = 0
        for (const file of files) total += file.size
        if (total > 24 * 1024 * 1024) { setError(t('install.error.tooLarge')); return }
        setBusy(true)
        setError('')
        try {
          const payload = []
          for (const file of files) {
            const buffer = await file.arrayBuffer()
            payload.push({ path: file.webkitRelativePath || file.name, data: toBase64(buffer) })
          }
          const response = await api('upload', { files: payload })
          if (aliveRef.current) onDone(response)
        } catch (err) {
          if (aliveRef.current) {
            setError(errorMessage(err, t, 'error.upload'))
            setBusy(false)
          }
        }
      }

      async function submitLink(event) {
        event.preventDefault()
        if (busy) return
        if (!link.trim()) { setError(t('install.error.noLink')); return }
        setBusy(true)
        setError('')
        try {
          const response = await api('install-link', { url: link.trim() })
          if (aliveRef.current) onDone(response)
        } catch (err) {
          if (aliveRef.current) {
            setError(errorMessage(err, t, 'error.install'))
            setBusy(false)
          }
        }
      }

      const totalSize = files.reduce((sum, file) => sum + file.size, 0)

      function onTabKeyDown(event) {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        const list = Array.prototype.slice.call(event.currentTarget.querySelectorAll('[role="tab"]'))
        const index = list.indexOf(document.activeElement)
        if (index < 0) return
        event.preventDefault()
        const next = list[(index + (event.key === 'ArrowRight' ? 1 : list.length - 1)) % list.length]
        next.focus()
        next.click()
      }

      const uploadPane = h('form', {
        onSubmit: submitUpload, role: 'tabpanel', id: 'skl-install-panel-upload',
        'aria-labelledby': 'skl-install-tab-upload',
      },
        h('div', {
          className: cx('skl-drop', drag && 'drag'),
          onDragOver: (event) => { event.preventDefault(); setDrag(true) },
          onDragLeave: () => setDrag(false),
          onDrop: (event) => {
            event.preventDefault()
            setDrag(false)
            pick(event.dataTransfer && event.dataTransfer.files)
          },
        },
        h('span', { className: 'skl-dropicon' }, h(Icon, { name: 'upload' })),
        h('strong', null, t('install.dropTitle')),
        h('div', { className: 'skl-drop-btns' },
          h('button', {
            type: 'button', className: 'skl-btn skl-btn-ghost skl-btn-small',
            'data-autofocus': '',
            onClick: () => { if (fileRef.current) fileRef.current.click() },
          }, h(Icon, { name: 'file' }), t('install.chooseFile')),
          h('button', {
            type: 'button', className: 'skl-btn skl-btn-ghost skl-btn-small',
            onClick: () => { if (folderRef.current) folderRef.current.click() },
          }, h(Icon, { name: 'folder' }), t('install.chooseFolder'))),
        h('span', { className: 'skl-hint' }, t('install.dropHint')),
        h('input', {
          ref: fileRef, type: 'file', accept: '.md,.markdown,.zip', multiple: true,
          style: { display: 'none' }, onChange: onFileChange,
        }),
        h('input', {
          ref: folderRef, type: 'file', multiple: true,
          style: { display: 'none' }, onChange: onFileChange,
        })),
        files.length
          ? h('p', { className: 'skl-filesummary' }, t('install.filesCount', { count: files.length, size: formatBytes(totalSize) }))
          : null,
        files.length
          ? h('div', { className: 'skl-filelist' },
            files.slice(0, 8).map((file, index) => h('div', { className: 'skl-fileitem', key: index },
              h(Icon, { name: 'file' }),
              h('span', null, file.webkitRelativePath || file.name))),
            files.length > 8 ? h('div', { className: 'skl-filesummary' }, '…') : null)
          : null,
        error ? h('div', { className: 'skl-formerror', role: 'alert' },
          h(Icon, { name: 'alert-triangle' }), h('span', null, error)) : null,
        h('p', { className: 'skl-hint', style: { marginTop: 10 } }, t('install.hint')),
        h('div', { className: 'skl-formactions' },
          h('button', {
            type: 'button', className: 'skl-btn skl-btn-ghost', disabled: busy, onClick: onClose,
          }, t('common.cancel')),
          h('button', {
            type: 'submit', className: 'skl-btn skl-btn-primary', disabled: busy || !files.length,
          }, busy ? h('span', { className: 'skl-spin' }) : h(Icon, { name: 'download' }),
          busy ? t('install.busy') : t('install.submit'))))

      const linkPane = h('form', {
        onSubmit: submitLink, role: 'tabpanel', id: 'skl-install-panel-link',
        'aria-labelledby': 'skl-install-tab-link',
      },
        h('label', { className: 'skl-field' },
          h('span', null, t('install.linkLabel')),
          h('input', {
            className: 'skl-input',
            value: link,
            onChange: (event) => setLink(event.target.value),
            placeholder: t('install.linkPlaceholder'),
            autoComplete: 'off',
            spellCheck: false,
            'data-autofocus': '',
          })),
        h('p', { className: 'skl-hint', style: { marginTop: 10 } }, t('install.linkHint')),
        error ? h('div', { className: 'skl-formerror', role: 'alert' },
          h(Icon, { name: 'alert-triangle' }), h('span', null, error)) : null,
        h('div', { className: 'skl-formactions' },
          h('button', {
            type: 'button', className: 'skl-btn skl-btn-ghost', disabled: busy, onClick: onClose,
          }, t('common.cancel')),
          h('button', {
            type: 'submit', className: 'skl-btn skl-btn-primary', disabled: busy || !link.trim(),
          }, busy ? h('span', { className: 'skl-spin' }) : h(Icon, { name: 'download' }),
          busy ? t('install.busy') : t('install.linkSubmit'))))

      return h(Modal, { t, title: t('install.title'), onClose, locked: busy },
        h('div', {
          className: 'skl-seg', role: 'tablist', 'aria-label': t('install.tablistLabel'),
          onKeyDown: onTabKeyDown,
        },
          h('button', {
            type: 'button', role: 'tab', id: 'skl-install-tab-upload',
            'aria-controls': 'skl-install-panel-upload',
            'aria-selected': tab === 'upload',
            className: cx('skl-segbtn', tab === 'upload' && 'on'),
            onClick: () => { setTab('upload'); setError('') },
          }, t('install.tab.upload')),
          h('button', {
            type: 'button', role: 'tab', id: 'skl-install-tab-link',
            'aria-controls': 'skl-install-panel-link',
            'aria-selected': tab === 'link',
            className: cx('skl-segbtn', tab === 'link' && 'on'),
            onClick: () => { setTab('link'); setError('') },
          }, t('install.tab.link'))),
        tab === 'upload' ? uploadPane : linkPane)
    }

    function SourcesDialog({ t, sources, onClose, onAdded, onRemoved, showToast }) {
      const [url, setUrl] = useState('')
      const [path, setPath] = useState('')
      const [ref, setRef] = useState('')
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(false)
      const [removingId, setRemovingId] = useState(null)
      const [confirmId, setConfirmId] = useState(null)
      const aliveRef = useRef(true)

      useEffect(() => () => { aliveRef.current = false }, [])

      async function submit(event) {
        event.preventDefault()
        if (busy) return
        setBusy(true)
        setError('')
        try {
          const response = await api('sources/add', { url, path, ref })
          if (aliveRef.current) onAdded(response)
        } catch (err) {
          if (aliveRef.current) {
            setError(errorMessage(err, t, 'error.add'))
            setBusy(false)
          }
        }
      }

      async function remove(source) {
        if (removingId) return
        setRemovingId(source.id)
        try {
          const response = await api('sources/remove', { id: source.id })
          onRemoved(response, source.id)
        } catch (err) {
          showToast(errorMessage(err, t, 'error.remove'), 'error')
        } finally {
          if (aliveRef.current) {
            setRemovingId(null)
            setConfirmId(null)
          }
        }
      }

      const list = sources.length
        ? sources.map((source) => h('div', { className: 'skl-srcitem', key: source.id },
          h('span', { className: 'skl-ico skl-ico-sm skl-tint-brand' },
            h(Icon, { name: source.kind === 'git' ? 'code' : 'world' })),
          h('div', { className: 'skl-srcinfo' },
            h('strong', null, source.title || source.display),
            h('span', null, source.display),
            source.error ? h('em', null, source.error) : null),
          confirmId === source.id
            ? h('span', { className: 'skl-confirm-acts' },
              h('button', {
                type: 'button', className: 'skl-btn skl-btn-ghost skl-btn-small',
                onClick: () => setConfirmId(null),
              }, t('common.cancel')),
              h('button', {
                type: 'button', className: 'skl-btn skl-btn-danger skl-btn-small',
                disabled: removingId === source.id,
                onClick: () => remove(source),
              }, removingId === source.id ? h('span', { className: 'skl-spin' }) : t('common.remove')))
            : h('button', {
              type: 'button',
              className: 'skl-iconbtn skl-danger',
              'aria-label': t('sources.remove', { name: source.title || source.display }),
              title: t('sources.remove', { name: source.title || source.display }),
              onClick: () => setConfirmId(source.id),
            }, h(Icon, { name: 'trash' }))))
        : h('div', { className: 'skl-empty' }, h(Icon, { name: 'world' }), h('span', null, t('sources.none')))

      return h(Modal, { t, title: t('sources.title'), onClose, className: 'skl-srcmodal', locked: busy || Boolean(removingId) },
        h('p', { className: 'skl-modal-desc' }, t('sources.description')),
        h('div', { className: 'skl-srclabel' }, t('sources.listLabel')),
        h('div', { className: 'skl-srclist' }, list),
        h('form', { className: 'skl-srcadd', onSubmit: submit },
          h('div', { className: 'skl-srcadd-title' }, t('sources.addTitle')),
          h('label', { className: 'skl-field' },
            h('span', null, t('sources.addressLabel')),
            h('input', {
              className: 'skl-input', value: url, onChange: (event) => setUrl(event.target.value),
              placeholder: t('sources.addressPlaceholder'), autoComplete: 'off', spellCheck: false,
              'data-autofocus': '',
            })),
          h('div', { className: 'skl-fieldrow' },
            h('label', { className: 'skl-field' },
              h('span', null, t('sources.pathLabel')),
              h('input', {
                className: 'skl-input', value: path, onChange: (event) => setPath(event.target.value),
                placeholder: t('sources.pathPlaceholder'), autoComplete: 'off', spellCheck: false,
              })),
            h('label', { className: 'skl-field' },
              h('span', null, t('sources.refLabel')),
              h('input', {
                className: 'skl-input', value: ref, onChange: (event) => setRef(event.target.value),
                placeholder: t('sources.refPlaceholder'), autoComplete: 'off', spellCheck: false,
              }))),
          error ? h('div', { className: 'skl-formerror', role: 'alert' },
            h(Icon, { name: 'alert-triangle' }), h('span', null, error)) : null,
          h('p', { className: 'skl-hint' }, t('sources.hint')),
          h('div', { className: 'skl-srcadd-actions' },
            h('button', {
              type: 'submit', className: 'skl-btn skl-btn-primary', disabled: busy || !url.trim(),
            }, busy ? h('span', { className: 'skl-spin' }) : h(Icon, { name: 'plus' }),
            busy ? t('sources.adding') : t('sources.add')))),
        h('p', { className: 'skl-trustnote' }, h(Icon, { name: 'shield-check' }), h('span', null, t('sources.trust'))))
    }

    function DiscoverEmpty({ t, onAdd }) {
      const [url, setUrl] = useState('')
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(false)
      const aliveRef = useRef(true)

      useEffect(() => () => { aliveRef.current = false }, [])

      async function submit(event) {
        event.preventDefault()
        if (busy) return
        setBusy(true)
        setError('')
        const message = await onAdd(url)
        if (message) {
          if (aliveRef.current) {
            setError(message)
            setBusy(false)
          }
        }
      }

      return h('div', { className: 'skl-discover-empty' },
        h('div', { className: 'skl-emptycard' },
          h('span', { className: 'skl-emptyico' }, h(Icon, { name: 'world' })),
          h('h2', null, t('discover.emptyTitle')),
          h('p', null, t('discover.emptyDescription')),
          h('form', { className: 'skl-addrform', onSubmit: submit },
            h('label', { className: 'skl-addrfield' },
              h(Icon, { name: 'link' }),
              h('input', {
                value: url,
                onChange: (event) => { setUrl(event.target.value); if (error) setError('') },
                placeholder: t('discover.addressPlaceholder'),
                'aria-label': t('discover.addressLabel'),
                autoComplete: 'off',
                spellCheck: false,
              })),
            h('button', {
              type: 'submit', className: 'skl-btn skl-btn-primary', disabled: busy || !url.trim(),
            }, busy ? h('span', { className: 'skl-spin' }) : h(Icon, { name: 'world' }),
            busy ? t('discover.loading') : t('discover.addButton'))),
          error ? h('p', { className: 'skl-addrerr', role: 'alert' }, error) : null,
          h('div', { className: 'skl-samples' },
            h('span', null, t('discover.sample.label')),
            h('button', {
              type: 'button', className: 'skl-sample',
              onClick: () => { setUrl('https://github.com/anthropics/skills'); setError('') },
            }, t('discover.sample.github'))),
          h('p', { className: 'skl-trust' },
            h(Icon, { name: 'shield-check' }),
            h('span', null, t('discover.trust')))))
    }

    function SkillsPage(props) {
      const t = props.t
      const openWithSkill = props.openWithSkill
      const [data, setData] = useState({ skills: [], sources: [] })
      const [phase, setPhase] = useState('loading')
      const [loadError, setLoadError] = useState('')
      const [tab, setTab] = useState('installed')
      const [selectedName, setSelectedName] = useState(null)
      const [query, setQuery] = useState('')
      const [category, setCategory] = useState('all')
      const [toast, setToast] = useState(null)
      const [modal, setModal] = useState(null)
      const [installTab, setInstallTab] = useState('upload')
      const [activeSourceId, setActiveSourceId] = useState(null)
      const [discover, setDiscover] = useState({ status: 'idle', sourceId: null, skills: [], error: '' })
      const [confirmRemove, setConfirmRemove] = useState(null)
      const [preview, setPreview] = useState({ name: '', content: '', loading: false, error: '' })
      const [installing, setInstalling] = useState(null)
      const [toggling, setToggling] = useState(null)
      const [enterprise, setEnterprise] = useState({ available: false, signedIn: false })
      const [submissions, setSubmissions] = useState({ status: 'idle', rows: [] })
      const [confirmSubmit, setConfirmSubmit] = useState(null)
      const [submitting, setSubmitting] = useState(false)
      const mountedRef = useRef(true)
      const discoverReq = useRef(0)

      const showToast = useCallback((message, kind) => {
        setToast({ message, kind: kind === 'error' ? 'error' : 'ok' })
      }, [])

      useEffect(() => {
        if (!toast) return undefined
        const timer = setTimeout(() => setToast(null), 3200)
        return () => clearTimeout(timer)
      }, [toast])

      const loadState = useCallback(async () => {
        setPhase('loading')
        setLoadError('')
        try {
          const response = await api('state')
          if (!mountedRef.current) return
          const skills = response.skills || []
          const sources = response.sources || []
          setData({ skills, sources })
          setEnterprise(response.enterprise || { available: false, signedIn: false })
          setPhase('ready')
          setSelectedName((current) => {
            if (current && skills.some((item) => item.name === current)) return current
            return skills.length ? skills[0].name : null
          })
          setActiveSourceId((current) => {
            if (current && sources.some((item) => item.id === current)) return current
            return sources.length ? sources[0].id : null
          })
        } catch (err) {
          if (!mountedRef.current) return
          setPhase('error')
          setLoadError(errorMessage(err, t, 'error.generic'))
        }
      }, [t])

      useEffect(() => {
        mountedRef.current = true
        void loadState()
        return () => { mountedRef.current = false }
      }, [loadState])

      useEffect(() => {
        if (!data.skills.length) {
          if (selectedName !== null) setSelectedName(null)
          return
        }
        if (!selectedName || !data.skills.some((item) => item.name === selectedName)) {
          setSelectedName(data.skills[0].name)
        }
      }, [data.skills, selectedName])

      const loadDiscover = useCallback(async (sourceId, refresh) => {
        if (!sourceId) return
        const requestId = ++discoverReq.current
        setDiscover({ status: 'loading', sourceId, skills: [], error: '' })
        try {
          const response = await api('discover', { id: sourceId, refresh: Boolean(refresh) })
          if (!mountedRef.current || requestId !== discoverReq.current) return
          if (response.source) {
            setData((current) => ({
              ...current,
              sources: current.sources.map((item) => (item.id === response.source.id ? response.source : item)),
            }))
          }
          setDiscover({
            status: response.error ? 'error' : 'ready',
            sourceId,
            skills: response.indexSkills || [],
            error: response.error || '',
          })
        } catch (err) {
          if (!mountedRef.current || requestId !== discoverReq.current) return
          setDiscover({
            status: 'error', sourceId, skills: [],
            error: errorMessage(err, t, 'error.readIndex'),
          })
        }
      }, [t])

      useEffect(() => {
        if (tab !== 'discover' || !activeSourceId) return
        if (discover.sourceId === activeSourceId) return
        void loadDiscover(activeSourceId, false)
      }, [tab, activeSourceId, discover.sourceId, loadDiscover])

      const applyState = useCallback((response) => {
        if (!response) return
        setData({ skills: response.skills || [], sources: response.sources || [] })
        if (response.enterprise) setEnterprise(response.enterprise)
        if (response.installed) setSelectedName(response.installed)
      }, [])

      const refreshSubmissions = useCallback(async () => {
        if (!enterprise.available || !enterprise.signedIn) {
          setSubmissions({ status: 'idle', rows: [] })
          return
        }
        setSubmissions((current) => ({
          status: current.rows.length ? current.status : 'loading',
          rows: current.rows,
        }))
        try {
          const response = await api('submission-status', {})
          if (!mountedRef.current) return
          setSubmissions({ status: 'ready', rows: response.rows || [] })
        } catch {
          if (!mountedRef.current) return
          setSubmissions((current) => ({ status: 'error', rows: current.rows }))
        }
      }, [enterprise.available, enterprise.signedIn])

      useEffect(() => {
        void refreshSubmissions()
      }, [refreshSubmissions])

      function selectSource(sourceId) {
        setActiveSourceId(sourceId)
        setCategory('all')
        setQuery('')
        void loadDiscover(sourceId, false)
      }

      function openDiscover() {
        setTab('discover')
        setQuery('')
        setCategory('all')
        const valid = data.sources.some((item) => item.id === activeSourceId)
          ? activeSourceId
          : (data.sources.length ? data.sources[0].id : null)
        if (valid !== activeSourceId) setActiveSourceId(valid)
        if (!valid) return
        if (discover.sourceId === valid && discover.status !== 'error') return
        void loadDiscover(valid, discover.status === 'error')
      }

      function switchInstallTab(next) {
        setInstallTab(next)
        setModal('install')
      }

      function handleInstalled(response) {
        setModal(null)
        applyState(response)
        setTab('installed')
        setQuery('')
        setCategory('all')
        if (response.installed) {
          setSelectedName(response.installed)
          const record = (response.skills || []).find((item) => item.name === response.installed)
          showToast(t('toast.installed', { name: record ? (record.title || record.name) : response.installed }))
        }
      }

      function handleSourceAdded(response) {
        applyState(response)
        setModal(null)
        setTab('discover')
        setQuery('')
        setCategory('all')
        const sourceId = response.sourceId
        if (sourceId) {
          setActiveSourceId(sourceId)
          setDiscover({
            status: response.error ? 'error' : 'ready',
            sourceId,
            skills: response.indexSkills || [],
            error: response.error || '',
          })
          if (response.error) showToast(response.error, 'error')
          else showToast(t('toast.sourceAdded'))
        }
      }

      function handleSourceRemoved(response, removedId) {
        applyState(response)
        const sources = response.sources || []
        if (activeSourceId === removedId) {
          const nextId = sources.length ? sources[0].id : null
          setActiveSourceId(nextId)
          setDiscover({ status: 'idle', sourceId: null, skills: [], error: '' })
          if (nextId) void loadDiscover(nextId, false)
        }
        showToast(t('toast.sourceRemoved'))
      }

      async function addQuickSource(url) {
        try {
          const response = await api('sources/add', { url })
          handleSourceAdded(response)
          return null
        } catch (err) {
          return errorMessage(err, t, 'error.add')
        }
      }

      async function toggleSkill(skill) {
        if (toggling) return
        setToggling(skill.name)
        try {
          const response = await api('toggle', { name: skill.name, enabled: !skill.enabled })
          applyState(response)
          showToast(t(skill.enabled ? 'toast.disabled' : 'toast.enabled', { name: skill.title || skill.name }))
        } catch (err) {
          showToast(errorMessage(err, t, 'error.generic'), 'error')
        } finally {
          if (mountedRef.current) setToggling(null)
        }
      }

      async function removeSkill(skill) {
        try {
          const response = await api('remove', { name: skill.name })
          applyState(response)
          setConfirmRemove(null)
          showToast(t('toast.removed', { name: skill.title || skill.name }))
        } catch (err) {
          showToast(errorMessage(err, t, 'error.remove'), 'error')
        }
      }

      async function submitSkillToMarket(skill) {
        if (submitting) return
        if (!enterprise.signedIn) {
          showToast(t('detail.submitSignedOut'), 'error')
          return
        }
        setSubmitting(true)
        try {
          const response = await api('submit', { name: skill.name })
          applyState(response)
          setConfirmSubmit(null)
          showToast(t('toast.submitted'))
          await refreshSubmissions()
        } catch (err) {
          setConfirmSubmit(null)
          showToast(errorMessage(err, t, 'error.submit'), 'error')
        } finally {
          if (mountedRef.current) setSubmitting(false)
        }
      }

      function onTabListKeyDown(event) {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        const list = Array.prototype.slice.call(event.currentTarget.querySelectorAll('[role="tab"]'))
        const index = list.indexOf(document.activeElement)
        if (index < 0) return
        event.preventDefault()
        const next = list[(index + (event.key === 'ArrowRight' ? 1 : list.length - 1)) % list.length]
        next.focus()
        next.click()
      }

      async function copyCommand(skill) {
        const command = '/' + skill.name
        try {
          await navigator.clipboard.writeText(command)
          showToast(t('toast.copied', { name: skill.name }))
        } catch {
          showToast(t('toast.copyFailed', { name: skill.name }), 'error')
        }
      }

      async function quoteSkill(skill) {
        if (!skill.enabled || !skill.invocation.userInvocable) return
        let opened = false
        try {
          opened = typeof openWithSkill === 'function' && openWithSkill(skill.name) === true
        } catch {
          opened = false
        }
        if (opened) return
        let copied = false
        try {
          await navigator.clipboard.writeText('/' + skill.name)
          copied = true
        } catch {
          copied = false
        }
        showToast(copied
          ? t('toast.quoteFailed', { name: skill.name })
          : t('toast.copyFailed', { name: skill.name }), 'error')
      }

      async function openPreview(skill) {
        setModal('preview')
        setPreview({ name: skill.name, content: '', loading: true, error: '' })
        try {
          const response = await api('skill', { name: skill.name })
          if (!mountedRef.current) return
          setPreview({ name: skill.name, content: response.content || '', loading: false, error: '' })
        } catch (err) {
          if (!mountedRef.current) return
          setPreview({
            name: skill.name, content: '', loading: false,
            error: errorMessage(err, t, 'error.read'),
          })
        }
      }

      async function installDiscovered(entry) {
        if (!activeSourceId || installing) return
        setInstalling(entry.name)
        try {
          const response = await api('install-discover', { sourceId: activeSourceId, name: entry.name })
          applyState(response)
          if (response.installed) {
            setSelectedName(response.installed)
            const record = (response.skills || []).find((item) => item.name === response.installed)
            showToast(t('toast.installed', { name: record ? (record.title || record.name) : entry.title || entry.name }))
          }
        } catch (err) {
          showToast(errorMessage(err, t, 'error.install'), 'error')
        } finally {
          if (mountedRef.current) setInstalling(null)
        }
      }

      const styleTag = h('style', null, CSS)
      const header = h('header', { className: 'skl-head' },
        h('div', { className: 'skl-headtext' },
          h('h1', null, t('title')),
          h('p', { className: 'skl-sub' },
            t('subtitle.before'), h('kbd', null, '/'), t('subtitle.after'))),
        phase === 'ready' ? h('div', { className: 'skl-headacts' },
          h('button', {
            type: 'button', className: 'skl-btn skl-btn-ghost',
            onClick: () => switchInstallTab('link'),
          }, h(Icon, { name: 'link' }), t('action.link')),
          h('button', {
            type: 'button', className: 'skl-btn skl-btn-primary',
            onClick: () => switchInstallTab('upload'),
          }, h(Icon, { name: 'upload' }), t('action.upload'))) : null)

      if (phase === 'loading') {
        return h('div', { className: 'skl-root' },
          styleTag,
          h('div', { className: 'skl-page' }, header,
            h('div', { className: 'skl-center' }, h('span', { className: 'skl-spin' }), t('loading'))))
      }

      if (phase === 'error') {
        return h('div', { className: 'skl-root' },
          styleTag,
          h('div', { className: 'skl-page' }, header,
            h('div', { className: 'skl-center' },
              h(Icon, { name: 'alert-triangle' }),
              h('span', null, t('load.error', { message: loadError })),
              h('div', { className: 'skl-empty-actions' },
                h('button', { type: 'button', className: 'skl-btn skl-btn-ghost', onClick: () => { void loadState() } },
                  h(Icon, { name: 'refresh' }), t('common.retry'))))))
      }

      const queryText = query.trim()
      const installedItems = data.skills.filter((skill) => matchesQuery([
        skill.name, skill.title, skill.description, skill.category, skill.version, skill.sourceLabel, skill.tags,
      ], queryText))
      const selectedSkill = data.skills.find((skill) => skill.name === selectedName) || null
      const selectedBadge = selectedSkill ? submissionBadge(t, submissions.rows, selectedSkill) : null
      const selectedVersion = selectedSkill ? submissionVersion(selectedSkill.version) : ''
      const selectedExact = selectedSkill
        ? submissionForVersion(submissions.rows, selectedSkill.name, selectedVersion)
        : undefined
      const selectedLatest = selectedSkill
        ? (selectedExact || latestSubmissionFor(submissions.rows, selectedSkill.name))
        : undefined
      const selectedLocked = selectedExact !== undefined && isSubmissionLocked(selectedExact.status)
        ? selectedExact
        : undefined
      const sourceForView = data.sources.find((item) => item.id === activeSourceId) || data.sources[0] || null
      const discoverIsActive = sourceForView && discover.sourceId === sourceForView.id
      const discoverSkills = discoverIsActive ? discover.skills : []
      const discoverCategories = []
      for (const entry of discoverSkills) {
        if (entry.category && !discoverCategories.includes(entry.category)) discoverCategories.push(entry.category)
      }
      const effectiveCategory = category !== 'all' && discoverCategories.includes(category) ? category : 'all'
      const discoverItems = discoverSkills.filter((entry) => {
        if (effectiveCategory !== 'all' && entry.category !== effectiveCategory) return false
        return matchesQuery([entry.name, entry.title, entry.description, entry.category, entry.tags, entry.version, entry.author], queryText)
      })

      const tabsbar = h('div', { className: 'skl-tabsbar' },
        h('div', {
          className: 'skl-tabs', role: 'tablist', 'aria-label': t('tabs.label'),
          onKeyDown: onTabListKeyDown,
        },
          h('button', {
            type: 'button', role: 'tab', id: 'skl-tab-installed',
            'aria-controls': 'skl-panel-installed',
            'aria-selected': tab === 'installed',
            className: cx('skl-tab', tab === 'installed' && 'on'),
            onClick: () => { setTab('installed'); setQuery('') },
          }, t('tab.installed'), h('span', { className: 'skl-tabcount' }, String(data.skills.length))),
          h('button', {
            type: 'button', role: 'tab', id: 'skl-tab-discover',
            'aria-controls': 'skl-panel-discover',
            'aria-selected': tab === 'discover',
            className: cx('skl-tab', tab === 'discover' && 'on'),
            onClick: openDiscover,
          }, t('tab.discover'))),
        h('div', { className: 'skl-tabtools' },
          h('label', { className: 'skl-search' },
            h(Icon, { name: 'search' }),
            h('input', {
              type: 'search',
              value: query,
              onChange: (event) => setQuery(event.target.value),
              placeholder: tab === 'installed' ? t('search.installed') : t('search.discover'),
              'aria-label': t('search.label'),
              autoComplete: 'off',
              spellCheck: false,
            }))))

      const installedView = h('section', {
        className: 'skl-body', id: 'skl-panel-installed', role: 'tabpanel',
        'aria-labelledby': 'skl-tab-installed',
      },
        h('div', { className: 'skl-card' },
          h('div', { className: 'skl-listpane' },
            h('div', { className: 'skl-listhead' },
              h('span', null, queryText ? t('list.found', { count: installedItems.length }) : t('list.count', { count: data.skills.length }))),
            h('div', { className: 'skl-list' },
              data.skills.length === 0
                ? h('div', { className: 'skl-empty' }, h(Icon, { name: 'package' }), h('span', null, t('list.empty')))
                : installedItems.length === 0
                  ? h('div', { className: 'skl-empty' }, h(Icon, { name: 'search' }), h('span', null, t('list.nomatch')))
                  : installedItems.map((skill) => h(SkillRow, {
                    key: skill.name,
                    t,
                    skill,
                    selected: selectedSkill && selectedSkill.name === skill.name,
                    busy: Boolean(toggling),
                    submission: submissionBadge(t, submissions.rows, skill),
                    onSelect: () => { setSelectedName(skill.name); setConfirmRemove(null) },
                    onToggle: () => { void toggleSkill(skill) },
                  }))),
            h('div', { className: 'skl-listfoot' },
              h(Icon, { name: 'info-circle' }),
              h('span', null, t('list.foot.before'), h('kbd', null, '/'), t('list.foot.after')))),
          h('article', { className: 'skl-detail', 'aria-live': 'polite' },
            !selectedSkill
              ? h('div', { className: 'skl-empty' },
                h(Icon, { name: 'package' }),
                h('span', { className: 'skl-empty-title' }, t('empty.title')),
                h('span', null, t('empty.desc')),
                h('div', { className: 'skl-empty-actions' },
                  h('button', {
                    type: 'button', className: 'skl-btn skl-btn-primary skl-btn-small',
                    onClick: () => switchInstallTab('upload'),
                  }, h(Icon, { name: 'upload' }), t('empty.upload')),
                  h('button', {
                    type: 'button', className: 'skl-btn skl-btn-ghost skl-btn-small',
                    onClick: openDiscover,
                  }, h(Icon, { name: 'world' }), t('empty.discover'))))
              : h(React.Fragment, null,
                h('div', { className: 'skl-dhead' },
                  h('span', { className: 'skl-ico skl-ico-lg skl-tint-' + tintFor(selectedSkill.name) },
                    h(Icon, { name: iconForSkill(selectedSkill) })),
                  h('div', { className: 'skl-dtitle' },
                    h('div', { className: 'skl-dtitle-row' },
                      h('h2', null, selectedSkill.title || selectedSkill.name),
                      selectedBadge
                        ? h('span', { className: 'skl-badge skl-badge-' + selectedBadge.tone }, selectedBadge.label)
                        : null),
                    h('div', { className: 'skl-dsub' },
                      h('span', { className: 'skl-token' }, '/' + selectedSkill.name),
                      h('span', null, sourceLabel(t, selectedSkill)),
                      selectedSkill.version ? h('span', null, 'v' + selectedSkill.version) : null,
                      h('span', { className: 'skl-status' + (selectedSkill.enabled ? '' : ' off') },
                        h('i'),
                        selectedSkill.enabled ? t('detail.enabled') : t('detail.disabled')),
                      selectedSkill.category ? h('span', null, selectedSkill.category) : null)),
                  h('button', {
                    type: 'button',
                    className: 'skl-iconbtn skl-danger',
                    'aria-label': t('detail.remove'),
                    title: t('detail.remove'),
                    onClick: () => setConfirmRemove(selectedSkill.name),
                  }, h(Icon, { name: 'trash' }))),
                confirmRemove === selectedSkill.name
                  ? h('div', { className: 'skl-confirm', role: 'alert' },
                    h('span', null, t('detail.removeConfirm', { name: selectedSkill.title || selectedSkill.name })),
                    h('span', { className: 'skl-confirm-acts' },
                      h('button', {
                        type: 'button', className: 'skl-btn skl-btn-ghost skl-btn-small',
                        onClick: () => setConfirmRemove(null),
                      }, t('common.cancel')),
                      h('button', {
                        type: 'button', className: 'skl-btn skl-btn-danger skl-btn-small',
                        onClick: () => { void removeSkill(selectedSkill) },
                      }, t('detail.confirmRemove'))))
                  : null,
                h('div', { className: 'skl-dacts' },
                  h('button', {
                    type: 'button',
                    className: 'skl-btn skl-btn-primary',
                    disabled: !selectedSkill.enabled || !selectedSkill.invocation.userInvocable,
                    onClick: () => { void quoteSkill(selectedSkill) },
                  }, h(Icon, { name: 'message' }), t('detail.quote')),
                  h('button', {
                    type: 'button',
                    className: 'skl-btn skl-btn-ghost',
                    disabled: !selectedSkill.invocation.userInvocable,
                    onClick: () => { void copyCommand(selectedSkill) },
                  }, h(Icon, { name: 'clipboard' }), t('detail.copy', { name: selectedSkill.name })),
                  h('button', {
                    type: 'button', className: 'skl-btn skl-btn-ghost',
                    onClick: () => { void openPreview(selectedSkill) },
                  }, h(Icon, { name: 'file' }), t('detail.preview')),
                  enterprise.available && selectedLocked
                    ? h('span', { className: 'skl-market-state' },
                      h('span', { className: 'skl-badge skl-badge-' + submissionStatusTone(selectedLocked.status) },
                        submissionStatusLabel(t, selectedLocked.status)),
                      h('span', { className: 'skl-small' },
                        String(selectedLocked.status).toUpperCase() === 'APPROVED'
                          ? t('detail.submitLockedApproved')
                          : t('detail.submitLockedReview')))
                    : enterprise.available
                      ? h(React.Fragment, null,
                        selectedExact === undefined && selectedLatest !== undefined
                          ? h('span', { className: 'skl-small' },
                            t('detail.submitPrevious', {
                              version: selectedLatest.version,
                              status: submissionStatusLabel(t, selectedLatest.status),
                            }))
                          : null,
                        selectedExact !== undefined
                          ? h('span', { className: 'skl-badge skl-badge-' + submissionStatusTone(selectedExact.status) },
                            submissionStatusLabel(t, selectedExact.status))
                          : null,
                        h('button', {
                          type: 'button',
                          className: 'skl-btn skl-btn-ghost',
                          disabled: submitting,
                          title: enterprise.signedIn ? '' : t('detail.submitSignedOut'),
                          onClick: () => {
                            if (!enterprise.signedIn) {
                              showToast(t('detail.submitSignedOut'), 'error')
                              return
                            }
                            setConfirmSubmit(selectedSkill.name)
                          },
                        }, h(Icon, { name: 'upload' }),
                          submitting
                            ? t('detail.submitBusy')
                            : selectedExact !== undefined
                              && String(selectedExact.status).toUpperCase() === 'REJECTED'
                              ? t('detail.submitAgain')
                              : t('detail.submitMarket')))
                      : null),
                confirmSubmit === selectedSkill.name
                  ? h('div', { className: 'skl-confirm', role: 'alert' },
                    h('span', null, t('detail.submitConfirm')),
                    h('span', { className: 'skl-confirm-acts' },
                      h('button', {
                        type: 'button', className: 'skl-btn skl-btn-ghost skl-btn-small',
                        disabled: submitting,
                        onClick: () => setConfirmSubmit(null),
                      }, t('common.cancel')),
                      h('button', {
                        type: 'button', className: 'skl-btn skl-btn-primary skl-btn-small',
                        disabled: submitting,
                        onClick: () => { void submitSkillToMarket(selectedSkill) },
                      }, submitting ? t('detail.submitBusy') : t('detail.confirmSubmit'))))
                  : null,
                !selectedSkill.enabled
                  ? h('div', { className: 'skl-warnnote' },
                    h(Icon, { name: 'info-circle' }),
                    h('span', null, t('detail.disabledQuoteHint')))
                  : !selectedSkill.invocation.userInvocable
                    ? h('div', { className: 'skl-warnnote' },
                      h(Icon, { name: 'info-circle' }),
                      h('span', null, t('detail.noUserInvocable', { name: selectedSkill.name })))
                    : null,
                h('p', { className: 'skl-ddesc' }, selectedSkill.description),
                selectedSkill.whenToUse
                  ? h('section', { className: 'skl-section' },
                    h('h3', null, t('detail.whenToUse')),
                    h('p', { className: 'skl-when' }, selectedSkill.whenToUse))
                  : null,
                h('section', { className: 'skl-section' },
                  h('h3', null, t('detail.howToQuote')),
                  h('div', { className: 'skl-refbox' },
                    h('div', { className: 'skl-refbox-top' },
                      h('span', { className: 'skl-refchip' }, '/' + selectedSkill.name),
                      h('span', { className: 'skl-reftext' }, selectedSkill.title || selectedSkill.name)),
                    h('div', { className: 'skl-refhint' },
                      t('detail.quoteHintBefore'), h('kbd', null, '/'), t('detail.quoteHintAfter')))),
                selectedSkill.files && selectedSkill.files.length
                  ? h('section', { className: 'skl-section' },
                    h('div', { className: 'skl-sechead' },
                      h('h3', null, t('detail.files')),
                      h('span', { className: 'skl-small' }, t('detail.filesCount', { count: selectedSkill.files.length }))),
                    h('ul', { className: 'skl-files' },
                      selectedSkill.files.map((file) => h('li', { key: file.path },
                        h(Icon, { name: 'file' }),
                        h('span', { className: 'skl-fname' }, file.path),
                        h('span', { className: 'skl-fsize' }, formatBytes(file.size))))))
                  : null)))
      )

      const discoverView = h('section', {
        className: 'skl-discover', id: 'skl-panel-discover', role: 'tabpanel',
        'aria-labelledby': 'skl-tab-discover',
      },
        !data.sources.length
          ? h(DiscoverEmpty, { t, onAdd: addQuickSource })
          : h(React.Fragment, null,
            h('div', { className: 'skl-sourcebar' },
              h(SourceMenu, {
                t,
                activeSource: sourceForView,
                sources: data.sources,
                onSelect: selectSource,
                onManage: () => setModal('sources'),
              }),
              h('div', { className: 'skl-srcbar-acts' },
                h('button', {
                  type: 'button', className: 'skl-btn skl-btn-ghost skl-btn-small',
                  disabled: discover.status === 'loading',
                  onClick: () => { if (sourceForView) void loadDiscover(sourceForView.id, true) },
                }, h(Icon, { name: 'refresh' }), t('discover.refresh')),
                h('button', {
                  type: 'button', className: 'skl-btn skl-btn-ghost skl-btn-small',
                  onClick: () => setModal('sources'),
                }, h(Icon, { name: 'plus' }), t('discover.addSource')))),
            discoverCategories.length
              ? h('div', { className: 'skl-chips' },
                ['all', ...discoverCategories].map((value) => h('button', {
                  key: value,
                  type: 'button',
                  className: cx('skl-chip', effectiveCategory === value && 'on'),
                  'aria-pressed': effectiveCategory === value,
                  onClick: () => setCategory(value),
                }, value === 'all' ? t('common.all') : value)))
              : null,
            h('div', { className: 'skl-grid', 'aria-busy': discover.status === 'loading' },
              !discoverIsActive || discover.status === 'loading' || discover.status === 'idle'
                ? h(DiscoverSkeleton, { t })
                : discover.status === 'error'
                  ? h('div', { className: 'skl-indexerr', role: 'alert' },
                    h(Icon, { name: 'alert-triangle' }),
                    h('div', null,
                      h('strong', null, t('discover.indexError')),
                      h('span', null, discover.error || (sourceForView && sourceForView.error) || '')),
                    h('button', {
                      type: 'button', className: 'skl-btn skl-btn-ghost skl-btn-small',
                      onClick: () => { if (sourceForView) void loadDiscover(sourceForView.id, true) },
                    }, h(Icon, { name: 'refresh' }), t('discover.retry')))
                  : discoverSkills.length === 0
                    ? h('div', { className: 'skl-empty skl-grid-full' },
                      h(Icon, { name: 'package' }), h('span', null, t('discover.emptyIndex')))
                    : discoverItems.length === 0
                      ? h('div', { className: 'skl-empty skl-grid-full' },
                        h(Icon, { name: 'search' }), h('span', null, t('discover.noMatches')))
                      : discoverItems.map((entry) => {
                        const installed = data.skills.some((skill) => skill.name === entry.name)
                        return h(DiscoverCard, {
                          key: entry.name,
                          t,
                          entry,
                          installed,
                          installing: installing === entry.name,
                          locked: Boolean(installing),
                          onInstall: (item) => { void installDiscovered(item) },
                        })
                      }))))

      const body = tab === 'installed' ? installedView : discoverView

      const installDialog = modal === 'install'
        ? h(InstallDialog, {
          t,
          initialTab: installTab,
          onClose: () => setModal(null),
          onDone: handleInstalled,
        })
        : null

      const sourcesDialog = modal === 'sources'
        ? h(SourcesDialog, {
          t,
          sources: data.sources,
          onClose: () => setModal(null),
          onAdded: handleSourceAdded,
          onRemoved: handleSourceRemoved,
          showToast,
        })
        : null

      const previewDialog = modal === 'preview'
        ? h(Modal, { t, title: t('preview.title'), onClose: () => setModal(null), className: 'skl-modal-wide' },
          preview.loading
            ? h('div', { className: 'skl-center', style: { padding: '24px 12px' } },
              h('span', { className: 'skl-spin' }), t('preview.loading'))
            : preview.error
              ? h('div', { className: 'skl-formerror', role: 'alert' },
                h(Icon, { name: 'alert-triangle' }), h('span', null, preview.error))
              : h('pre', { className: 'skl-md' }, preview.content || ''))
        : null

      const toastEl = toast
        ? h('div', {
          className: cx('skl-toast', toast.kind === 'error' && 'skl-toast-error'),
          role: toast.kind === 'error' ? 'alert' : 'status',
        }, h(Icon, { name: toast.kind === 'error' ? 'alert-triangle' : 'circle-check' }), h('span', null, toast.message))
        : null

      return h('div', { className: 'skl-root' },
        styleTag,
        h('div', { className: 'skl-page' },
          header,
          tabsbar,
          body),
        toastEl,
        installDialog,
        sourcesDialog,
        previewDialog)
    }

export const inject = ['slots', 'locale', 'uiWorkspace']

export function apply(ctx) {
        ctx.effect(
          () => ctx.locale.register(NS, DICTS),
          'skills-library: dictionaries'
        )
        const t = ctx.locale.bind(NS)

        function SidebarIcon({ size }) {
          return h('svg', {
            width: size || 16,
            height: size || 16,
            viewBox: '0 0 24 24',
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 1.6,
            strokeLinecap: 'round',
            strokeLinejoin: 'round',
            'aria-hidden': 'true',
            focusable: 'false',
            style: { display: 'block' },
            dangerouslySetInnerHTML: { __html: ICONS.book || '' },
          })
        }

        const openWithSkill = (name) => {
          const workspace = ctx.uiWorkspace || ctx.get('uiWorkspace')
          if (!workspace || typeof workspace.startSession !== 'function') return false
          try {
            workspace.startSession(undefined, { prompt: '/' + name + ' ', whenDraftExists: 'append' })
            return true
          } catch {
            return false
          }
        }

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 30,
          label: () => t('panel.label'),
          locale: NS,
        }, SidebarIcon))

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
          inject: () => ({ openWithSkill }),
        }, SkillsPage))
}
