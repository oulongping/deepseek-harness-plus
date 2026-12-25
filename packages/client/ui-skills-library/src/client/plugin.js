import React from 'react'
import { MenuSurface } from './composer-surface.ts'
import CSS from './styles.css?inline'
import COMPOSER_CSS from './composer.css?inline'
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
      'panel.label': '专家.技能.MCP',
      'skills.title': '技能',
      'subtitle.before': '上传或从本地来源导入技能，在对话中用 ',
      'subtitle.after': ' 引用它们完成工作。',
      'skills.localHint': '这里只导入和管理本地技能；企业市场的技能插件包请在「插件 → 企业市场」安装或更新。',
      'action.link': '从链接导入',
      'action.upload': '上传本地技能',
      'tabs.label': '技能库视图',
      'tab.installed': '已安装',
      'tab.discover': '发现技能',
      'search.installed': '搜索已安装技能',
      'search.discover': '搜索可导入的技能',
      'search.label': '搜索技能',
      'common.close': '关闭',
      'common.cancel': '取消',
      'common.retry': '重试',
      'common.all': '全部',
      'common.remove': '移除',
      'common.save': '保存',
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
      'detail.edit': '编辑',
      'detail.remove': '移除技能',
      'detail.removeConfirm': '移除后，新会话将不再加载「{name}」。',
      'detail.marketRemoveConfirm': '企业市场同名技能插件 {name} 仍在启用；移除本地技能后该技能仍会由它提供。如需彻底移除，请到「插件 → 企业市场」停用或卸载该插件。',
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
      'stats.installs': '已安装 {count} 台',
      'stats.downloads': '下载 {count} 次',
      'stats.calls': '调用 {count} 次',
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
      'market.version': '版本号',
      'market.versionPlaceholder': '留空自动使用 {version}',
      'market.versionInvalid': '版本号格式无效：{version}（示例：1.0.1）',
      'market.versionBelowPublished': '版本号不能低于已发布版本 {published}',
      'market.versionPublished': '版本 {version} 已发布，请提升版本号',
      'market.versionInReview': '版本 {version} 正在审核中，请提升版本号',
      'market.lockedApprovedHint': '该版本已上架，修改后请提升版本号重新提交',
      'market.lockedReviewHint': '该版本正在审核中，修改后请提升版本号重新提交',
      'empty.title': '还没有安装任何技能',
      'empty.desc': '上传 SKILL.md、文件夹或 .zip，或者去「发现技能」里按地址查找。',
      'empty.upload': '上传技能',
      'empty.discover': '去发现技能',
      'toast.enabled': '已启用：{name}',
      'toast.disabled': '已停用：{name}',
      'toast.removed': '已移除：{name}',
      'toast.removedMarket': '本地技能已移除；企业市场同名插件 {name} 仍在提供该技能。',
      'toast.installed': '已导入：{name}',
      'toast.copied': '已复制 /{name}',
      'toast.copyFailed': '复制失败，请手动输入 /{name}',
      'toast.sourceAdded': '已添加发现源',
      'toast.sourceRemoved': '已移除发现源',
      'toast.quoteFailed': '无法打开新会话，已复制 /{name}',
      'install.title': '导入本地技能',
      'install.tablistLabel': '导入方式',
      'install.tab.upload': '上传文件',
      'install.tab.link': '从链接安装',
      'install.dropTitle': '拖拽 SKILL.md 或 .zip 到这里',
      'install.chooseFile': '选择文件',
      'install.chooseFolder': '选择文件夹',
      'install.dropHint': '也可以选择技能文件夹；支持单个 SKILL.md / .md 文件、技能文件夹，或包含技能目录的 .zip',
      'install.filesCount': '已选择 {count} 个文件（{size}）',
      'install.busy': '正在导入…',
      'install.submit': '导入技能',
      'install.hint': '本地导入只校验 SKILL.md 结构，不会自动执行脚本，也不是从企业市场安装插件包。',
      'install.linkLabel': '技能链接',
      'install.linkPlaceholder': 'https://github.com/owner/repo/tree/main/skills/my-skill',
      'install.linkHint': '支持 SKILL.md 直链，以及 GitHub / GitLab 的 blob、tree 和仓库页面链接。',
      'install.linkSubmit': '导入技能',
      'install.error.noFiles': '请选择 SKILL.md、技能文件夹或 .zip 技能包',
      'install.error.tooLarge': '文件总大小超过 24 MB 上限',
      'install.error.tooMany': '文件数量超过 500 个上限',
      'install.error.noLink': '请填写技能链接',
      'discover.emptyTitle': '填入技能索引地址，发现技能',
      'discover.emptyDescription': '支持 JSON 索引地址，或 GitHub / GitLab 仓库地址。写入地址并读取索引后，即可在这里浏览并导入本地技能库（非企业市场插件安装）。',
      'discover.addressLabel': '技能索引地址',
      'discover.addressPlaceholder': 'https://example.com/skills/index.json 或 https://github.com/owner/repo',
      'discover.addButton': '发现技能',
      'discover.addSource': '添加发现源',
      'discover.installNamed': '导入 {name}',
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
      'discover.install': '导入',
      'discover.installed': '已导入',
      'discover.installing': '导入中…',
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
      'sources.configured': '配置文件提供',
      'sources.trust': '索引由第三方提供。只添加你信任的来源：其中的技能可能包含可执行的脚本。',
      'sources.hint': 'GitHub 仓库没有 index.json 时会自动查找其中的 SKILL.md；GitLab 仓库读取仓库根目录的 index.json。路径和 Git 引用留空时读取默认分支。',
      'preview.title': 'SKILL.md 预览',
      'preview.loading': '正在读取 SKILL.md…',
      'skillEdit.title': '编辑技能',
      'skillEdit.contentLabel': 'SKILL.md 内容',
      'skillEdit.saving': '保存中…',
      'toast.updated': '已更新：{name}',
      'error.network': '无法连接到技能库服务',
      'error.invalidResponse': '技能库服务返回了无效内容',
      'error.generic': '操作失败',
      'error.upload': '上传失败',
      'error.install': '安装失败',
      'error.remove': '移除失败',
      'error.add': '添加失败',
      'error.read': '读取失败',
      'error.save': '保存失败',
      'error.readIndex': '读取索引失败',
      'hub.tabsLabel': '能力类型',
      'hub.tab.experts': '专家',
      'hub.tab.skills': '技能',
      'hub.tab.mcp': 'MCP',
      'hub.loading': '正在读取…',
      'hub.loadError': '无法读取：{message}',
      'experts.title': '专家',
      'experts.tab.installed': '已安装',
      'experts.subtitle': '添加本地专家角色并与之开启新对话；添加的专家会作为 Agent 预设出现在模式选择中。',
      'experts.localHint': '这里只管理本地专家与本地导入；企业市场的专家插件包请在「插件 → 企业市场」安装、更新或卸载。',
      'experts.add': '添加本地专家',
      'experts.addShort': '添加本地专家',
      'experts.adding': '正在添加…',
      'experts.search': '搜索专家',
      'experts.searchLabel': '搜索专家',
      'experts.installedCount': '已安装（{count}）',
      'experts.nomatch': '没有找到匹配的专家',
      'experts.emptyInstalled': '还没有添加专家',
      'experts.emptyInstalledDesc': '从推荐中选择一个，或添加本地专家。',
      'experts.unavailable': '专家功能当前不可用：需要 Agent 预设服务。',
      'experts.broken': '这个专家的预设暂时不可用：{message}',
      'experts.source.catalog': '内置专家',
      'experts.source.market': '来自企业市场',
      'experts.detail.stats': '使用统计',
      'experts.source.custom': '自定义',
      'experts.source.discovered': '来自 {source}',
      'experts.installedBadge': '已添加',
      'experts.chat': '和专家对话',
      'experts.chatFailed': '无法打开专家对话',
      'experts.removeNamed': '移除专家 {name}',
      'experts.removeTitle': '移除专家',
      'experts.removeConfirm': '移除后，新会话将不能再选择「{name}」。',
      'experts.toastAdded': '已添加专家：{name}',
      'experts.toastRemoved': '已移除专家：{name}',
      'experts.addTitle': '添加本地专家',
      'experts.addDesc': '本地专家会作为 Agent 预设注册；名称和角色设定会写入系统提示。',
      'experts.field.title': '专家名称',
      'experts.placeholder.title': '例如：代码评审专家',
      'experts.field.description': '一句话简介',
      'experts.placeholder.description': '这位专家擅长什么？',
      'experts.field.category': '分类',
      'experts.field.prompt': '角色设定',
      'experts.placeholder.prompt': '描述这个专家的角色、工作方式、输出要求和需要避免的行为。',
      'experts.hint.prompt': '这段文字会作为专家的系统提示词；可以随时在「已安装」里移除。',
      'experts.submit': '添加本地专家',
      'experts.error.name': '请填写专家名称',
      'experts.error.prompt': '请填写角色设定',
      'experts.edit': '编辑',
      'experts.updateTitle': '编辑专家',
      'experts.updateDesc': '修改后会重新注册该专家的 Agent 预设。',
      'experts.field.skills': '绑定技能',
      'experts.hint.skills': '选择专家可用的技能；不选则沿用全局技能。',
      'experts.field.skillMode': '技能范围',
      'experts.skillMode.recommended': '推荐（保留全局技能）',
      'experts.skillMode.only': '仅限所选技能',
      'experts.field.mcp': '绑定 MCP 服务',
      'experts.hint.mcp': '从当前 profile 的 MCP 服务中选择。',
      'experts.field.permission': '默认权限',
      'experts.permission.inherit': '沿用会话默认',
      'experts.permission.read-only': '仅可查看',
      'experts.permission.workspace-write': '工作区内修改',
      'experts.permission.danger-full-access': '完全权限',
      'experts.field.modelProvider': '默认模型提供方',
      'experts.field.modelName': '默认模型',
      'experts.field.starters': '开场问题',
      'experts.placeholder.starters': '每行一个：标题|提示词',
      'experts.field.knowledge': '补充知识',
      'experts.placeholder.knowledge': '可选：专家需要知道的背景资料',
      'experts.field.tools': '工具能力',
      'experts.tool.terminal': '终端',
      'experts.tool.web': '联网',
      'experts.tool.subagent': '子代理',
      'experts.tool.schedule': '定时任务',
      'experts.tool.write': '写入文件',
      'experts.field.team': '专家团成员',
      'experts.hint.team': '选择加入该专家团的已添加专家。',
      'experts.submitMarket': '提交到市场',
      'experts.manageInMarket': '在插件 → 企业市场中管理',
      'experts.submitting': '提交中…',
      'experts.submitted': '已提交：{name}',
      'experts.submitFailed': '提交失败：{message}',
      'experts.editFailed': '无法编辑这个专家',
      'experts.startersHeading': '开场问题',
      'experts.cap.skills': '{count} 个技能',
      'experts.cap.mcp': '{count} 个 MCP',
      'experts.cap.team': '{count} 位成员',
      'experts.detail.persona': '人设提示词',
      'experts.detail.skills': '绑定技能',
      'experts.detail.skillScope': '技能范围',
      'experts.detail.mcp': '绑定 MCP',
      'experts.detail.tools': '工具能力',
      'experts.detail.permission': '默认权限',
      'experts.detail.model': '默认模型',
      'experts.detail.team': '专家团成员',
      'experts.detail.starters': '开场问题',
      'experts.detail.knowledge': '补充知识',
      'experts.detail.meta': '基本信息',
      'experts.detail.version': '版本',
      'experts.detail.author': '作者',
      'experts.detail.tags': '标签',
      'experts.detail.none': '未配置',
      'experts.detail.submission': '市场状态',
      'experts.jumpSkill': '查看技能 {name}',
      'experts.jumpMcp': '查看 MCP 服务 {name}',
      'experts.jumpExpert': '查看专家 {name}',
      'experts.section.basic': '基本信息',
      'experts.section.persona': '角色设定',
      'experts.section.capabilities': '能力配置',
      'experts.section.extras': '模型与开场',
      'experts.emptySkills': '还没有本地技能，可先到「技能」页导入。',
      'experts.emptyMcp': '还没有 MCP 服务，可先到「插件 → 连接器」添加。',
      'experts.emptyTeam': '还没有其他已添加的专家。',
      'mcp.title': 'MCP',
      'mcp.subtitle': '连接 MCP 服务，让对话直接使用外部工具和资源。',
      'mcp.add': '添加 MCP',
      'mcp.search': '搜索 MCP',
      'mcp.searchLabel': '搜索 MCP',
      'mcp.refresh': '刷新',
      'mcp.installedCount': '已安装（{count}）',
      'mcp.serversTitle': '已安装的 MCP 服务',
      'mcp.templatesTitle': '推荐模板',
      'mcp.templatesHint': '模板只预填命令和参数，保存前请检查。本地命令会以你的用户权限运行，不受沙箱限制。',
      'mcp.templatesHintCredentials': '需要凭据的模板会在表单中列出环境变量；值会保存到 DSH 凭据服务。',
      'mcp.connectorsHint': '可在这里添加、导入、启用/停用、移除或测试 MCP 服务；编辑完整配置、OAuth 与凭据请在「插件 → 连接器」中完成；企业市场的 MCP 插件包请在「插件 → 企业市场」安装、更新或卸载。',
      'mcp.manageInConnectors': '前往插件 → 连接器',
      'mcp.addInConnectors': '前往连接器添加',
      'mcp.unavailable': '当前部署未启用 MCP 连接器，无法在这里管理 MCP 服务。',
      'mcp.none': '还没有安装 MCP 服务',
      'mcp.nomatch': '没有找到匹配的 MCP 服务',
      'mcp.state.on': '已启用',
      'mcp.state.off': '已停用',
      'mcp.state.failed': '启动失败',
      'mcp.inherited': '由插件提供',
      'mcp.marketReadOnly': '该 MCP 由其他账号上传到企业市场，只读，不能修改或更新。',
      'mcp.transport.http': 'Streamable HTTP（远程 HTTP）',
      'mcp.transport.stdio': 'stdio（本地命令）',
      'mcp.addShort': '添加',
      'mcp.exists': '已添加',
      'mcp.needsCredentials': '需要凭据',
      'mcp.toggleEnable': '启用 {name}',
      'mcp.toggleDisable': '停用 {name}',
      'mcp.test': '测试连接',
      'mcp.testing': '测试中…',
      'mcp.edit': '编辑',
      'mcp.testFailed': '连接失败',
      'mcp.testFailedWith': '连接失败：{message}',
      'mcp.testOk': '连接成功，发现 {count} 个工具',
      'mcp.removeNamed': '移除 MCP 服务 {name}',
      'mcp.submitMarket': '提交到市场',
      'mcp.submitting': '提交中…',
      'mcp.submitted': '已提交：{name}',
      'mcp.submitFailed': '提交失败：{message}',
      'mcp.detail.id': '服务 ID',
      'mcp.detail.description': '用途说明',
      'mcp.detail.transport': '连接方式',
      'mcp.detail.target': '连接目标',
      'mcp.detail.state': '运行状态',
      'mcp.detail.source': '来源',
      'mcp.detail.profile': 'Profile 配置',
      'mcp.detail.error': '错误信息',
      'mcp.detail.submission': '市场状态',
      'mcp.detail.stats': '使用统计',
      'mcp.detail.tools': '工具列表',
      'mcp.detail.toolsLoading': '正在读取工具列表…',
      'mcp.detail.noTools': '该服务未提供工具',
      'mcp.detail.toolsTruncated': '工具较多，仅显示前 {count} 个',
      'mcp.detail.server': '服务信息',
      'mcp.detail.name': '服务名',
      'mcp.detail.category': '分类',
      'mcp.detail.command': '命令',
      'mcp.detail.args': '参数',
      'mcp.detail.url': '地址',
      'mcp.detail.envKeys': '环境变量',
      'mcp.detail.installation': '添加状态',
      'mcp.notAdded': '未添加',
      'mcp.removeTitle': '移除 MCP 服务',
      'mcp.removeConfirm': '移除后，新会话将不再获得「{name}」提供的工具。',
      'mcp.toggleTitle': '启用本地 MCP 命令',
      'mcp.toggleConfirm': '「{name}」会在本机以你的用户权限执行命令，不受沙箱限制。确认启用吗？',
      'mcp.enable': '启用',
      'mcp.toastAdded': '已添加 MCP 服务：{name}',
      'mcp.toastRemoved': '已移除 MCP 服务：{name}',
      'mcp.toastEnabled': '已启用：{name}',
      'mcp.toastDisabled': '已停用：{name}',
      'mcp.addTitle': '添加 MCP 服务',
      'mcp.addDesc': '服务会写入当前 profile 的 MCP 配置；请确认命令和凭据。',
      'mcp.field.name': '名称',
      'mcp.placeholder.name': '例如：github',
      'mcp.field.description': '用途说明（可选）',
      'mcp.placeholder.description': '让模型知道什么时候使用这个服务，例如：搜索仓库、管理 Issue 和 PR',
      'mcp.hint.description': '这段文字会写入系统提示词，与服务器自己的说明一起提供给模型。',
      'mcp.field.transport': '连接方式',
      'mcp.field.url': '服务地址',
      'mcp.placeholder.url': 'https://example.com/mcp',
      'mcp.field.auth': '认证方式',
      'mcp.authNone': '无认证',
      'mcp.authToken': 'Bearer Token',
      'mcp.field.token': 'Token',
      'mcp.placeholder.token': '输入访问令牌',
      'mcp.field.headers': '请求头（可选）',
      'mcp.header.key': '请求头名称',
      'mcp.header.value': '请求头值',
      'mcp.header.add': '添加请求头',
      'mcp.header.remove': '移除请求头',
      'mcp.placeholder.headers': 'Authorization: Bearer … 或 X-API-Key=…（每行一项）',
      'mcp.hint.headers': '值会作为密钥保存。',
      'mcp.field.command': '命令',
      'mcp.placeholder.command': '例如：npx',
      'mcp.field.args': '参数（可选）',
      'mcp.placeholder.args': '每行一个参数',
      'mcp.field.cwd': '工作目录（可选）',
      'mcp.placeholder.cwd': '留空则使用主目录或 Host 工作目录',
      'mcp.field.env': '环境变量（可选）',
      'mcp.placeholder.env': 'GITHUB_PERSONAL_ACCESS_TOKEN=…（每行一项）',
      'mcp.hint.env': '每行一项，格式为 KEY=value；值会作为密钥保存。',
      'mcp.localWarning': '本地命令会在当前电脑上以你的用户权限运行，不受沙箱限制。',
      'mcp.localConfirm': '我确认允许该本地命令以当前用户权限运行',
      'mcp.oauthHint': '需要 OAuth 的服务请在「插件 → 连接器」中配置。',
      'mcp.submit': '添加 MCP 服务',
      'mcp.saving': '正在添加…',
      'mcp.error.name': '名称只能使用字母、数字、下划线和连字符，最多 32 个字符',
      'mcp.error.url': '请填写有效的 http(s) 服务地址',
      'mcp.error.command': '请填写命令',
      'mcp.error.token': '请填写 Token',
      'mcp.error.rows': '请检查请求头或环境变量的格式',
      'mcp.error.secret': '密钥值不能为空',
      'mcp.error.localConfirm': '请先确认本地命令的权限提示',
      'mcp.error.revision': '服务列表已更新，请关闭窗口后重试',
      'mcp.error.generic': 'MCP 操作失败',
      'mcp.error.testFirst': '请先测试连接成功后再添加',
      'mcp.section.basic': '基础信息',
      'mcp.section.connection': '连接配置',
      'mcp.section.safety': '安全确认',
      'mcp.transport.httpShort': '远程 HTTP',
      'mcp.transport.httpDesc': '连接已运行的 Streamable HTTP 服务',
      'mcp.transport.stdioShort': '本地命令',
      'mcp.transport.stdioDesc': '在本机启动 stdio 命令进程',
      'mcp.form.templateNote': '已按模板预填，保存前请检查命令与参数。',
      'mcp.import': '导入配置',
      'mcp.importTitle': '导入 MCP 配置',
      'mcp.importDesc': '粘贴标准 mcpServers JSON（兼容 Claude Desktop、Cursor、VS Code），解析后确认要导入的服务。',
      'mcp.importField': 'MCP 配置 JSON',
      'mcp.importPlaceholder': '{\n  "mcpServers": {\n    "memory": {\n      "transport": "stdio",\n      "command": "npx",\n      "args": ["-y", "@modelcontextprotocol/server-memory"],\n      "cwd": "/path/to/working-directory",\n      "env": {\n        "MEMORY_FILE_PATH": "/path/to/memory.jsonl"\n      }\n    },\n    "remote-example": {\n      "transport": "streamable-http",\n      "url": "https://example.com/mcp",\n      "headers": {\n        "Authorization": "Bearer your-token"\n      }\n    }\n  }\n}',
      'mcp.importExample': '填入示例',
      'mcp.importHint': '支持 mcpServers 对象，也支持 VS Code 的 servers 对象；可填写 command / args / cwd / env 或 url / headers；env 和 headers 的值会保存为凭据；${VAR} 这类占位符需要先替换为实际值。',
      'mcp.importParsing': '正在解析配置…',
      'mcp.importEmpty': '没有找到可导入的 MCP 服务',
      'mcp.importUnnamed': '未命名',
      'mcp.importReady': '可导入',
      'mcp.importExists': '已存在',
      'mcp.importInvalid': '无效',
      'mcp.importSubmit': '导入 {count} 个',
      'mcp.importing': '正在导入…',
      'mcp.imported': '已导入 {count} 个 MCP 服务',
      'mcp.importPartial': '已导入 {imported} 个，{failed} 个失败：{message}',
      'mcp.importNothing': '没有可导入的 MCP 服务',
      'catalog.tab.label': '内容来源',
      'catalog.tab.recommend': '推荐',
      'catalog.tab.discover': '发现源',
      'catalog.discover.search': '搜索发现源内容',
      'catalog.discover.loadingSources': '正在读取发现源…',
      'catalog.discover.emptyTitle.experts': '填入专家索引地址，发现专家',
      'catalog.discover.emptyTitle.mcp': '填入 MCP 索引地址，发现 MCP 服务',
      'catalog.discover.emptyDescription.experts': '支持 JSON 索引地址，或 GitHub / GitLab 仓库地址。读取后可以浏览索引中的专家，并添加到本机。',
      'catalog.discover.emptyDescription.mcp': '支持 JSON 索引地址，或 GitHub / GitLab 仓库地址。读取后可以浏览索引中的 MCP 服务模板，再补全凭据后添加。',
      'catalog.discover.addressLabel.experts': '专家索引地址',
      'catalog.discover.addressLabel.mcp': 'MCP 索引地址',
      'catalog.discover.addressPlaceholder.experts': 'https://example.com/experts.json 或 https://github.com/owner/repo',
      'catalog.discover.addressPlaceholder.mcp': 'https://example.com/mcp.json 或 https://github.com/owner/repo',
      'catalog.discover.addButton': '读取索引',
      'catalog.discover.formatHint.experts': '索引应包含 experts 数组；每个专家需要 title 和 prompt，可选 id、description、category、icon。',
      'catalog.discover.formatHint.mcp': '索引应包含 servers 数组；每个服务需要 name 和 transport，以及 command 或 url，可选 args、envKeys、category。',
      'catalog.discover.emptyIndex.experts': '此索引没有专家',
      'catalog.discover.emptyIndex.mcp': '此索引没有 MCP 服务模板',
      'catalog.discover.noMatches': '没有符合条件的内容',
      'catalog.discover.skipped': '已忽略 {count} 个无效条目',
      'catalog.discover.trust.experts': '发现源由第三方提供。只添加你信任的来源：专家会获得标准模式授予的工具访问权限。',
      'catalog.discover.trust.mcp': '发现源由第三方提供。只添加你信任的来源：MCP 模板可能运行本地命令或连接远程服务。',
      'catalog.sources.description.experts': '专家发现从这些索引地址读取：支持 JSON 地址或 GitHub / GitLab 仓库地址。仓库模式默认读取 index.json。',
      'catalog.sources.description.mcp': 'MCP 发现从这些索引地址读取：支持 JSON 地址或 GitHub / GitLab 仓库地址。仓库模式默认读取 index.json。',
      'catalog.sources.addressPlaceholder.experts': 'https://example.com/experts.json',
      'catalog.sources.addressPlaceholder.mcp': 'https://example.com/mcp.json',
      'catalog.sources.hint.experts': 'JSON 索引应包含 experts 数组；GitHub / GitLab 仓库默认读取 index.json。路径和 Git 引用留空时读取默认分支。',
      'catalog.sources.hint.mcp': 'JSON 索引应包含 servers 数组；GitHub / GitLab 仓库默认读取 index.json。路径和 Git 引用留空时读取默认分支。',
      'catalog.sources.trust.experts': '索引由第三方提供。只添加你信任的来源：专家会获得标准模式授予的工具访问权限。',
      'catalog.sources.trust.mcp': '索引由第三方提供。只添加你信任的来源：MCP 模板可能运行本地命令或连接远程服务。',
      'composer.add': '添加专家、技能或 MCP',
      'composer.caption': '添加到当前任务',
      'composer.expert': '专家',
      'composer.expertDesc': '指定一个专家角色来完成任务',
      'composer.skill': '技能',
      'composer.skillDesc': '为当前任务启用技能',
      'composer.mcp': 'MCP 服务',
      'composer.mcpDesc': '启用外部服务的工具',
      'composer.upload': '上传文件',
      'composer.uploadDesc': '添加本地文件或图片',
      'composer.command': '调用指令',
      'composer.commandDesc': '执行 / 开头的命令',
      'composer.none': '未选择',
      'composer.selected': '已选 {count} 项',
      'composer.panel.experts': '选择专家',
      'composer.panel.skills': '选择技能',
      'composer.panel.mcp': '选择 MCP 服务',
      'composer.search.experts': '搜索专家',
      'composer.search.skills': '搜索技能名称或描述',
      'composer.search.mcp': '搜索 MCP 服务',
      'composer.back': '返回',
      'composer.noMatch': '没有匹配项',
      'composer.empty.experts': '还没有可用的专家，可在「专家.技能.MCP」中添加',
      'composer.empty.skills': '没有可用的技能',
      'composer.empty.mcp': '还没有 MCP 服务，可在「插件 → 连接器」添加',
      'composer.noDescription': '暂无描述',
      'composer.skillsFooter': '已选 {count} 项 · 发送时写成 /技能名',
      'composer.expertsFooter': '单选 · 首轮对话开始后固定',
      'composer.expertFixed': '首轮对话开始后预设已固定',
      'composer.noExpert': '不使用专家',
      'composer.done': '完成',
      'composer.remove': '移除 {name}',
      'composer.chip.expert': '专家 · {name}',
      'composer.chip.skill': '技能 · {name}',
      'composer.chip.mcp': 'MCP · {name}',
      'composer.chip.skillTitle': '发送时引用为 /{name}',
      'composer.mcpDisabled': '未连接',
      'composer.mcpUnavailable': '服务未连接，请先到「插件 → 连接器」启用',
      'composer.mcpPrompt': '本次任务请优先使用以下 MCP 服务：{names}',
      'composer.skillsUnavailable': '技能列表当前不可用',
    }

    const EN = {
      'panel.label': 'Experts.Skills.MCP',
      'skills.title': 'Skills',
      'subtitle.before': 'Upload or import local skills from sources, then reference them in chat with ',
      'subtitle.after': '.',
      'skills.localHint': 'This tab imports and manages local skills only; install or update enterprise market skill packages under Plugins → Enterprise market.',
      'action.link': 'Import from link',
      'action.upload': 'Upload local skill',
      'tabs.label': 'Skills library views',
      'tab.installed': 'Installed',
      'tab.discover': 'Discover',
      'search.installed': 'Search installed skills',
      'search.discover': 'Search importable skills',
      'search.label': 'Search skills',
      'common.close': 'Close',
      'common.cancel': 'Cancel',
      'common.retry': 'Retry',
      'common.all': 'All',
      'common.remove': 'Remove',
      'common.save': 'Save',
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
      'detail.edit': 'Edit',
      'detail.remove': 'Remove skill',
      'detail.removeConfirm': 'After removal, new sessions will no longer load "{name}".',
      'detail.marketRemoveConfirm': 'Enterprise market plugin {name} is still enabled and continues to provide this skill after the local copy is removed. Disable or uninstall it under Plugins → Enterprise market to remove it completely.',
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
      'stats.installs': '{count} installs',
      'stats.downloads': '{count} downloads',
      'stats.calls': '{count} calls',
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
      'market.version': 'Version',
      'market.versionPlaceholder': 'Leave blank to use {version}',
      'market.versionInvalid': 'Invalid version: {version} (for example 1.0.1)',
      'market.versionBelowPublished': 'The version cannot be lower than the published version {published}',
      'market.versionPublished': 'Version {version} is already published; raise the version number',
      'market.versionInReview': 'Version {version} is already under review; raise the version number',
      'market.lockedApprovedHint': 'This version is published; edit it and raise the version number before resubmitting',
      'market.lockedReviewHint': 'This version is under review; raise the version number before resubmitting',
      'empty.title': 'No skills installed yet',
      'empty.desc': 'Upload a SKILL.md, a folder, or a .zip, or enter an index address in Discover.',
      'empty.upload': 'Upload skill',
      'empty.discover': 'Go to Discover',
      'toast.enabled': 'Enabled: {name}',
      'toast.disabled': 'Disabled: {name}',
      'toast.removed': 'Removed: {name}',
      'toast.removedMarket': 'Local skill removed; enterprise market plugin {name} still provides it.',
      'toast.installed': 'Imported: {name}',
      'toast.copied': 'Copied /{name}',
      'toast.copyFailed': 'Copy failed; type /{name} manually',
      'toast.sourceAdded': 'Discovery source added',
      'toast.sourceRemoved': 'Discovery source removed',
      'toast.quoteFailed': 'Could not open a new conversation; copied /{name}',
      'install.title': 'Import a local skill',
      'install.tablistLabel': 'Import method',
      'install.tab.upload': 'Upload files',
      'install.tab.link': 'From link',
      'install.dropTitle': 'Drop a SKILL.md or .zip here',
      'install.chooseFile': 'Choose files',
      'install.chooseFolder': 'Choose folder',
      'install.dropHint': 'You can also choose a skill folder; supports a single SKILL.md / .md, a skill folder, or a .zip containing a skill directory.',
      'install.filesCount': '{count} files selected ({size})',
      'install.busy': 'Importing…',
      'install.submit': 'Import skill',
      'install.hint': 'Local import only; the SKILL.md structure is validated and scripts are not executed. This is not an enterprise market package install.',
      'install.linkLabel': 'Skill link',
      'install.linkPlaceholder': 'https://github.com/owner/repo/tree/main/skills/my-skill',
      'install.linkHint': 'Supports direct SKILL.md links and GitHub / GitLab blob, tree, and repository page links.',
      'install.linkSubmit': 'Import skill',
      'install.error.noFiles': 'Choose a SKILL.md, a skill folder, or a .zip package',
      'install.error.tooLarge': 'Total size exceeds the 24 MB limit',
      'install.error.tooMany': 'File count exceeds the 500-file limit',
      'install.error.noLink': 'Enter a skill link',
      'discover.emptyTitle': 'Enter a skill index address to discover skills',
      'discover.emptyDescription': 'Use a JSON index address or a GitHub / GitLab repository address. After the index is read, its skills appear here to browse and import into the local skill library (not an enterprise market plugin install).',
      'discover.addressLabel': 'Skill index address',
      'discover.addressPlaceholder': 'https://example.com/skills/index.json or https://github.com/owner/repo',
      'discover.addButton': 'Discover skills',
      'discover.addSource': 'Add source',
      'discover.installNamed': 'Import {name}',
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
      'discover.install': 'Import',
      'discover.installed': 'Imported',
      'discover.installing': 'Importing…',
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
      'sources.configured': 'Configured by file',
      'sources.trust': 'Indexes are third-party content. Add only sources you trust: skills may contain executable scripts.',
      'sources.hint': 'GitHub repositories without index.json are scanned for SKILL.md files; GitLab repositories read index.json. Leave path and ref blank to read the default branch.',
      'preview.title': 'SKILL.md preview',
      'preview.loading': 'Reading SKILL.md…',
      'skillEdit.title': 'Edit skill',
      'skillEdit.contentLabel': 'SKILL.md content',
      'skillEdit.saving': 'Saving…',
      'toast.updated': 'Updated: {name}',
      'error.network': 'Could not connect to the skills library service',
      'error.invalidResponse': 'The skills library service returned an invalid response',
      'error.generic': 'Something went wrong',
      'error.upload': 'Upload failed',
      'error.install': 'Install failed',
      'error.remove': 'Remove failed',
      'error.add': 'Add failed',
      'error.read': 'Could not read the file',
      'error.save': 'Could not save',
      'error.readIndex': 'Could not read the index',
      'hub.tabsLabel': 'Capability types',
      'hub.tab.experts': 'Experts',
      'hub.tab.skills': 'Skills',
      'hub.tab.mcp': 'MCP',
      'hub.loading': 'Loading…',
      'hub.loadError': 'Could not load: {message}',
      'experts.title': 'Experts',
      'experts.tab.installed': 'Installed',
      'experts.subtitle': 'Add local expert roles and start new conversations with them. Added experts also appear as Agent presets.',
      'experts.localHint': 'Manage local experts and local imports here; install, update, or remove enterprise market expert packages under Plugins → Enterprise market.',
      'experts.add': 'Add local expert',
      'experts.addShort': 'Add local expert',
      'experts.adding': 'Adding…',
      'experts.search': 'Search experts',
      'experts.searchLabel': 'Search experts',
      'experts.installedCount': 'Installed ({count})',
      'experts.nomatch': 'No matching experts',
      'experts.emptyInstalled': 'No experts added yet',
      'experts.emptyInstalledDesc': 'Choose one from the recommendations or add a local expert.',
      'experts.unavailable': 'Experts are unavailable: the Agent preset service is required.',
      'experts.broken': 'This expert preset is unavailable: {message}',
      'experts.source.catalog': 'Built-in',
      'experts.source.market': 'Enterprise market',
      'experts.detail.stats': 'Usage',
      'experts.source.custom': 'Custom',
      'experts.source.discovered': 'From {source}',
      'experts.installedBadge': 'Added',
      'experts.chat': 'Chat with expert',
      'experts.chatFailed': 'Could not open the expert conversation',
      'experts.removeNamed': 'Remove expert {name}',
      'experts.removeTitle': 'Remove expert',
      'experts.removeConfirm': 'After removal, new sessions can no longer select "{name}".',
      'experts.toastAdded': 'Expert added: {name}',
      'experts.toastRemoved': 'Expert removed: {name}',
      'experts.addTitle': 'Add a local expert',
      'experts.addDesc': 'The local expert is registered as an Agent preset; its name and persona become part of the system prompt.',
      'experts.field.title': 'Expert name',
      'experts.placeholder.title': 'For example: Code reviewer',
      'experts.field.description': 'Short description',
      'experts.placeholder.description': 'What is this expert good at?',
      'experts.field.category': 'Category',
      'experts.field.prompt': 'Persona instructions',
      'experts.placeholder.prompt': 'Describe the role, working style, outputs, and things to avoid.',
      'experts.hint.prompt': 'This text becomes the expert system prompt; you can remove it from Installed at any time.',
      'experts.submit': 'Add local expert',
      'experts.error.name': 'Enter an expert name',
      'experts.error.prompt': 'Enter persona instructions',
      'experts.edit': 'Edit',
      'experts.updateTitle': 'Edit expert',
      'experts.updateDesc': 'Saving re-registers this expert Agent preset.',
      'experts.field.skills': 'Bound skills',
      'experts.hint.skills': 'Skills available to this expert; leave empty to keep global skills.',
      'experts.field.skillMode': 'Skill scope',
      'experts.skillMode.recommended': 'Recommended (keep global skills)',
      'experts.skillMode.only': 'Only selected skills',
      'experts.field.mcp': 'Bound MCP servers',
      'experts.hint.mcp': 'Choose from the profile MCP servers.',
      'experts.field.permission': 'Default permission',
      'experts.permission.inherit': 'Session default',
      'experts.permission.read-only': 'Read only',
      'experts.permission.workspace-write': 'Workspace write',
      'experts.permission.danger-full-access': 'Full access',
      'experts.field.modelProvider': 'Default model provider',
      'experts.field.modelName': 'Default model',
      'experts.field.starters': 'Starter prompts',
      'experts.placeholder.starters': 'One per line: title|prompt',
      'experts.field.knowledge': 'Knowledge notes',
      'experts.placeholder.knowledge': 'Optional background notes for the expert',
      'experts.field.tools': 'Tool capabilities',
      'experts.tool.terminal': 'Terminal',
      'experts.tool.web': 'Web',
      'experts.tool.subagent': 'Subagents',
      'experts.tool.schedule': 'Schedule',
      'experts.tool.write': 'Write files',
      'experts.field.team': 'Team members',
      'experts.hint.team': 'Select added experts for this team.',
      'experts.submitMarket': 'Submit to market',
      'experts.manageInMarket': 'Manage in Plugins → Enterprise market',
      'experts.submitting': 'Submitting…',
      'experts.submitted': 'Submitted: {name}',
      'experts.submitFailed': 'Submit failed: {message}',
      'experts.editFailed': 'Could not edit this expert',
      'experts.startersHeading': 'Starter prompts',
      'experts.cap.skills': '{count} skills',
      'experts.cap.mcp': '{count} MCP',
      'experts.cap.team': '{count} members',
      'experts.detail.persona': 'Persona instructions',
      'experts.detail.skills': 'Bound skills',
      'experts.detail.skillScope': 'Skill scope',
      'experts.detail.mcp': 'Bound MCP servers',
      'experts.detail.tools': 'Tool capabilities',
      'experts.detail.permission': 'Default permission',
      'experts.detail.model': 'Default model',
      'experts.detail.team': 'Team members',
      'experts.detail.starters': 'Starter prompts',
      'experts.detail.knowledge': 'Knowledge notes',
      'experts.detail.meta': 'Details',
      'experts.detail.version': 'Version',
      'experts.detail.author': 'Author',
      'experts.detail.tags': 'Tags',
      'experts.detail.none': 'Not configured',
      'experts.detail.submission': 'Market status',
      'experts.jumpSkill': 'View skill {name}',
      'experts.jumpMcp': 'View MCP server {name}',
      'experts.jumpExpert': 'View expert {name}',
      'experts.section.basic': 'Basics',
      'experts.section.persona': 'Persona',
      'experts.section.capabilities': 'Capabilities',
      'experts.section.extras': 'Model and starters',
      'experts.emptySkills': 'No local skills yet; import some on the Skills tab first.',
      'experts.emptyMcp': 'No MCP servers yet; add one under Plugins → Connectors.',
      'experts.emptyTeam': 'No other added experts yet.',
      'mcp.title': 'MCP',
      'mcp.subtitle': 'Connect MCP servers so conversations can use external tools and resources.',
      'mcp.add': 'Add MCP',
      'mcp.search': 'Search MCP',
      'mcp.searchLabel': 'Search MCP',
      'mcp.refresh': 'Refresh',
      'mcp.installedCount': 'Installed ({count})',
      'mcp.serversTitle': 'Installed MCP servers',
      'mcp.templatesTitle': 'Recommended templates',
      'mcp.templatesHint': 'Templates only prefill commands and arguments; review them before saving. Local commands run with your user permissions outside the sandbox.',
      'mcp.templatesHintCredentials': 'Templates that need credentials list their environment variables in the form; values are stored by the DSH credentials service.',
      'mcp.connectorsHint': 'Add, import, enable or disable, remove, or test MCP servers here; edit the full configuration, OAuth, and credentials under Plugins → Connectors; install, update, or remove enterprise market MCP packages under Plugins → Enterprise market.',
      'mcp.manageInConnectors': 'Open Plugins → Connectors',
      'mcp.addInConnectors': 'Add in Connectors',
      'mcp.unavailable': 'MCP connectors are not enabled in this deployment, so MCP servers cannot be managed here.',
      'mcp.none': 'No MCP servers installed yet',
      'mcp.nomatch': 'No matching MCP servers',
      'mcp.state.on': 'Enabled',
      'mcp.state.off': 'Disabled',
      'mcp.state.failed': 'Failed to start',
      'mcp.inherited': 'Provided by a plugin',
      'mcp.marketReadOnly': 'This MCP was uploaded to the enterprise market by another account and is read-only.',
      'mcp.transport.http': 'Streamable HTTP (remote HTTP)',
      'mcp.transport.stdio': 'stdio (local command)',
      'mcp.addShort': 'Add',
      'mcp.exists': 'Added',
      'mcp.needsCredentials': 'Credentials required',
      'mcp.toggleEnable': 'Enable {name}',
      'mcp.toggleDisable': 'Disable {name}',
      'mcp.test': 'Test connection',
      'mcp.testing': 'Testing…',
      'mcp.edit': 'Edit',
      'mcp.testFailed': 'Connection failed',
      'mcp.testFailedWith': 'Connection failed: {message}',
      'mcp.testOk': 'Connected: {count} tools available',
      'mcp.removeNamed': 'Remove MCP server {name}',
      'mcp.submitMarket': 'Submit to market',
      'mcp.submitting': 'Submitting…',
      'mcp.submitted': 'Submitted: {name}',
      'mcp.submitFailed': 'Submit failed: {message}',
      'mcp.detail.id': 'Server ID',
      'mcp.detail.description': 'Purpose',
      'mcp.detail.transport': 'Transport',
      'mcp.detail.target': 'Target',
      'mcp.detail.state': 'State',
      'mcp.detail.source': 'Source',
      'mcp.detail.profile': 'Profile configuration',
      'mcp.detail.error': 'Error',
      'mcp.detail.submission': 'Market status',
      'mcp.detail.stats': 'Usage',
      'mcp.detail.tools': 'Tools',
      'mcp.detail.toolsLoading': 'Loading tools…',
      'mcp.detail.noTools': 'This server advertises no tools',
      'mcp.detail.toolsTruncated': 'Showing the first {count} tools',
      'mcp.detail.server': 'Server info',
      'mcp.detail.name': 'Server name',
      'mcp.detail.category': 'Category',
      'mcp.detail.command': 'Command',
      'mcp.detail.args': 'Arguments',
      'mcp.detail.url': 'URL',
      'mcp.detail.envKeys': 'Environment variables',
      'mcp.detail.installation': 'Installation state',
      'mcp.notAdded': 'Not added',
      'mcp.removeTitle': 'Remove MCP server',
      'mcp.removeConfirm': 'After removal, new sessions will no longer receive tools from "{name}".',
      'mcp.toggleTitle': 'Enable local MCP command',
      'mcp.toggleConfirm': '"{name}" runs as a local command with your user permissions, outside the sandbox. Enable it?',
      'mcp.enable': 'Enable',
      'mcp.toastAdded': 'MCP server added: {name}',
      'mcp.toastRemoved': 'MCP server removed: {name}',
      'mcp.toastEnabled': 'Enabled: {name}',
      'mcp.toastDisabled': 'Disabled: {name}',
      'mcp.addTitle': 'Add an MCP server',
      'mcp.addDesc': 'The server is added to the current profile MCP configuration; review commands and credentials.',
      'mcp.field.name': 'Name',
      'mcp.placeholder.name': 'For example: github',
      'mcp.field.description': 'Purpose (optional)',
      'mcp.placeholder.description': 'Tell the model when to use this server, for example: search repositories and manage issues and pull requests',
      'mcp.hint.description': 'This text is added to the system prompt together with the server\'s own instructions.',
      'mcp.field.transport': 'Transport',
      'mcp.field.url': 'Server URL',
      'mcp.placeholder.url': 'https://example.com/mcp',
      'mcp.field.auth': 'Authentication',
      'mcp.authNone': 'None',
      'mcp.authToken': 'Bearer token',
      'mcp.field.token': 'Token',
      'mcp.placeholder.token': 'Enter the access token',
      'mcp.field.headers': 'Headers (optional)',
      'mcp.header.key': 'Header name',
      'mcp.header.value': 'Header value',
      'mcp.header.add': 'Add header',
      'mcp.header.remove': 'Remove header',
      'mcp.placeholder.headers': 'Authorization: Bearer … or X-API-Key=… (one per line)',
      'mcp.hint.headers': 'Values are stored as secrets.',
      'mcp.field.command': 'Command',
      'mcp.placeholder.command': 'For example: npx',
      'mcp.field.args': 'Arguments (optional)',
      'mcp.placeholder.args': 'One argument per line',
      'mcp.field.cwd': 'Working directory (optional)',
      'mcp.placeholder.cwd': 'Leave blank to use the home or Host working directory',
      'mcp.field.env': 'Environment variables (optional)',
      'mcp.placeholder.env': 'GITHUB_PERSONAL_ACCESS_TOKEN=… (one per line)',
      'mcp.hint.env': 'One per line as KEY=value; values are stored as secrets.',
      'mcp.localWarning': 'Local commands run on this computer with your user permissions, outside the sandbox.',
      'mcp.localConfirm': 'I understand this local command runs with my user permissions',
      'mcp.oauthHint': 'Configure OAuth servers in Plugins → Connectors.',
      'mcp.submit': 'Add MCP server',
      'mcp.saving': 'Adding…',
      'mcp.error.name': 'Names may use only letters, digits, underscores, and hyphens, up to 32 characters',
      'mcp.error.url': 'Enter a valid http(s) server URL',
      'mcp.error.command': 'Enter a command',
      'mcp.error.token': 'Enter the token',
      'mcp.error.rows': 'Check the header or environment variable format',
      'mcp.error.secret': 'Secret values cannot be empty',
      'mcp.error.localConfirm': 'Confirm the local command permission notice first',
      'mcp.error.revision': 'The server list changed; close this dialog and try again',
      'mcp.error.generic': 'MCP operation failed',
      'mcp.error.testFirst': 'Test the connection successfully before adding',
      'mcp.section.basic': 'Basics',
      'mcp.section.connection': 'Connection',
      'mcp.section.safety': 'Safety',
      'mcp.transport.httpShort': 'Remote HTTP',
      'mcp.transport.httpDesc': 'Connect to a running Streamable HTTP server',
      'mcp.transport.stdioShort': 'Local command',
      'mcp.transport.stdioDesc': 'Start a local stdio command process',
      'mcp.form.templateNote': 'Prefilled from the template; review the command and arguments before saving.',
      'mcp.import': 'Import config',
      'mcp.importTitle': 'Import MCP configuration',
      'mcp.importDesc': 'Paste standard mcpServers JSON (Claude Desktop, Cursor, and VS Code compatible), then review the parsed servers before importing.',
      'mcp.importField': 'MCP configuration JSON',
      'mcp.importPlaceholder': '{\n  "mcpServers": {\n    "memory": {\n      "transport": "stdio",\n      "command": "npx",\n      "args": ["-y", "@modelcontextprotocol/server-memory"],\n      "cwd": "/path/to/working-directory",\n      "env": {\n        "MEMORY_FILE_PATH": "/path/to/memory.jsonl"\n      }\n    },\n    "remote-example": {\n      "transport": "streamable-http",\n      "url": "https://example.com/mcp",\n      "headers": {\n        "Authorization": "Bearer your-token"\n      }\n    }\n  }\n}',
      'mcp.importExample': 'Fill example',
      'mcp.importHint': 'Supports the mcpServers object and the VS Code servers object; entries may use command / args / cwd / env or url / headers; env and header values are stored as credentials; replace placeholders such as ${VAR} with concrete values first.',
      'mcp.importParsing': 'Parsing configuration…',
      'mcp.importEmpty': 'No importable MCP servers were found',
      'mcp.importUnnamed': 'Unnamed',
      'mcp.importReady': 'Ready',
      'mcp.importExists': 'Exists',
      'mcp.importInvalid': 'Invalid',
      'mcp.importSubmit': 'Import {count}',
      'mcp.importing': 'Importing…',
      'mcp.imported': 'Imported {count} MCP server(s)',
      'mcp.importPartial': 'Imported {imported}, {failed} failed: {message}',
      'mcp.importNothing': 'No MCP servers were imported',
      'catalog.tab.label': 'Content source',
      'catalog.tab.recommend': 'Recommended',
      'catalog.tab.discover': 'Discovery sources',
      'catalog.discover.search': 'Search discovered content',
      'catalog.discover.loadingSources': 'Loading discovery sources…',
      'catalog.discover.emptyTitle.experts': 'Enter an expert index address to discover experts',
      'catalog.discover.emptyTitle.mcp': 'Enter an MCP index address to discover servers',
      'catalog.discover.emptyDescription.experts': 'Use a JSON index address or a GitHub / GitLab repository address. The index is read here so you can browse and add experts.',
      'catalog.discover.emptyDescription.mcp': 'Use a JSON index address or a GitHub / GitLab repository address. The index is read here so you can browse MCP templates and add them after filling in credentials.',
      'catalog.discover.addressLabel.experts': 'Expert index address',
      'catalog.discover.addressLabel.mcp': 'MCP index address',
      'catalog.discover.addressPlaceholder.experts': 'https://example.com/experts.json or https://github.com/owner/repo',
      'catalog.discover.addressPlaceholder.mcp': 'https://example.com/mcp.json or https://github.com/owner/repo',
      'catalog.discover.addButton': 'Read index',
      'catalog.discover.formatHint.experts': 'The index needs an experts array; each expert requires title and prompt, with optional id, description, category, and icon.',
      'catalog.discover.formatHint.mcp': 'The index needs a servers array; each server requires name and transport plus command or url, with optional args, envKeys, and category.',
      'catalog.discover.emptyIndex.experts': 'This index has no experts',
      'catalog.discover.emptyIndex.mcp': 'This index has no MCP server templates',
      'catalog.discover.noMatches': 'No matching content',
      'catalog.discover.skipped': 'Skipped {count} invalid entries',
      'catalog.discover.trust.experts': 'Discovery indexes are third-party content. Add only sources you trust: experts receive the tool access granted by the standard preset.',
      'catalog.discover.trust.mcp': 'Discovery indexes are third-party content. Add only sources you trust: MCP templates may run local commands or connect to remote services.',
      'catalog.sources.description.experts': 'Expert discovery reads these index addresses: a JSON address or a GitHub / GitLab repository address. Repository sources read index.json by default.',
      'catalog.sources.description.mcp': 'MCP discovery reads these index addresses: a JSON address or a GitHub / GitLab repository address. Repository sources read index.json by default.',
      'catalog.sources.addressPlaceholder.experts': 'https://example.com/experts.json',
      'catalog.sources.addressPlaceholder.mcp': 'https://example.com/mcp.json',
      'catalog.sources.hint.experts': 'A JSON index needs an experts array; GitHub / GitLab repositories read index.json by default. Leave path and ref blank to read the default branch.',
      'catalog.sources.hint.mcp': 'A JSON index needs a servers array; GitHub / GitLab repositories read index.json by default. Leave path and ref blank to read the default branch.',
      'catalog.sources.trust.experts': 'Indexes are third-party content. Add only sources you trust: experts receive the tool access granted by the standard preset.',
      'catalog.sources.trust.mcp': 'Indexes are third-party content. Add only sources you trust: MCP templates may run local commands or connect to remote services.',
      'composer.add': 'Add experts, skills, or MCP',
      'composer.caption': 'Add to this task',
      'composer.expert': 'Expert',
      'composer.expertDesc': 'Assign an expert role to this task',
      'composer.skill': 'Skill',
      'composer.skillDesc': 'Enable skills for this task',
      'composer.mcp': 'MCP service',
      'composer.mcpDesc': 'Enable tools from external services',
      'composer.upload': 'Upload files',
      'composer.uploadDesc': 'Add local files or images',
      'composer.command': 'Run command',
      'composer.commandDesc': 'Run a command starting with /',
      'composer.none': 'None',
      'composer.selected': '{count} selected',
      'composer.panel.experts': 'Choose an expert',
      'composer.panel.skills': 'Choose skills',
      'composer.panel.mcp': 'Choose MCP services',
      'composer.search.experts': 'Search experts',
      'composer.search.skills': 'Search skill names or descriptions',
      'composer.search.mcp': 'Search MCP services',
      'composer.back': 'Back',
      'composer.noMatch': 'No matches',
      'composer.empty.experts': 'No experts available. Add one in Experts.Skills.MCP.',
      'composer.empty.skills': 'No skills available',
      'composer.empty.mcp': 'No MCP services yet. Add one in Plugins → Connectors.',
      'composer.noDescription': 'No description',
      'composer.skillsFooter': '{count} selected · Sent as /skill-name',
      'composer.expertsFooter': 'Single choice · Fixed after the first turn',
      'composer.expertFixed': 'The preset is fixed after the first turn',
      'composer.noExpert': 'No expert',
      'composer.done': 'Done',
      'composer.remove': 'Remove {name}',
      'composer.chip.expert': 'Expert · {name}',
      'composer.chip.skill': 'Skill · {name}',
      'composer.chip.mcp': 'MCP · {name}',
      'composer.chip.skillTitle': 'Sent as /{name}',
      'composer.mcpDisabled': 'Unavailable',
      'composer.mcpUnavailable': 'Not connected. Enable it in Plugins → Connectors.',
      'composer.mcpPrompt': 'Prefer these MCP services for this task: {names}',
      'composer.skillsUnavailable': 'The skill list is currently unavailable',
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

    function parseSemver(value) {
      const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(String(value || '').trim())
      if (!match) return null
      return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]), prerelease: match[4] || '' }
    }

    function compareSemver(left, right) {
      const a = parseSemver(left)
      const b = parseSemver(right)
      if (!a || !b) return String(left).localeCompare(String(right))
      if (a.major !== b.major) return a.major - b.major
      if (a.minor !== b.minor) return a.minor - b.minor
      if (a.patch !== b.patch) return a.patch - b.patch
      if (a.prerelease === b.prerelease) return 0
      if (!a.prerelease) return 1
      if (!b.prerelease) return -1
      const leftFields = a.prerelease.split('.')
      const rightFields = b.prerelease.split('.')
      for (let index = 0; index < Math.max(leftFields.length, rightFields.length); index += 1) {
        const l = leftFields[index]
        const r = rightFields[index]
        if (l === undefined) return -1
        if (r === undefined) return 1
        if (l === r) continue
        const lNumeric = /^\d+$/.test(l)
        const rNumeric = /^\d+$/.test(r)
        if (lNumeric && rNumeric) return Number(l) - Number(r)
        if (lNumeric !== rNumeric) return lNumeric ? -1 : 1
        return l < r ? -1 : 1
      }
      return 0
    }

    function nextSemver(version) {
      const parsed = parseSemver(version)
      if (!parsed) return '1.0.0'
      return parsed.major + '.' + parsed.minor + '.' + (parsed.patch + 1)
    }

    function packageSubmissionRows(rows, packageName) {
      return (rows || []).filter((row) => row && row.name === packageName)
    }

    function publishedVersionOf(rows) {
      let best = ''
      for (const row of rows || []) {
        if (!row || String(row.status || '').toUpperCase() !== 'APPROVED') continue
        const version = String(row.version || '').trim()
        if (!SUBMISSION_VERSION_RE.test(version)) continue
        if (!best || compareSemver(version, best) > 0) best = version
      }
      return best
    }

    function lockedSubmissionOf(rows, version) {
      return (rows || []).find((row) => row
        && String(row.version || '').trim() === version
        && isSubmissionLocked(row.status))
    }

    function defaultNextSubmissionVersion(current, rows) {
      const list = Array.isArray(rows) ? rows : []
      const currentVersion = String(current || '').trim()
      if (list.length === 0) return SUBMISSION_VERSION_RE.test(currentVersion) ? currentVersion : '1.0.0'
      let best = ''
      for (const candidate of [currentVersion, ...list.map((row) => row && row.version)]) {
        const version = String(candidate || '').trim()
        if (!SUBMISSION_VERSION_RE.test(version)) continue
        if (!best || compareSemver(version, best) > 0) best = version
      }
      return best ? nextSemver(best) : '1.0.0'
    }

    function submissionVersionError(t, value, rows) {
      const version = String(value || '').trim()
      if (!SUBMISSION_VERSION_RE.test(version)) {
        return t('market.versionInvalid', { version: version || '—' })
      }
      const published = publishedVersionOf(rows)
      if (published && compareSemver(version, published) < 0) {
        return t('market.versionBelowPublished', { published })
      }
      const locked = lockedSubmissionOf(rows, version)
      if (locked) {
        return String(locked.status).toUpperCase() === 'APPROVED'
          ? t('market.versionPublished', { version })
          : t('market.versionInReview', { version })
      }
      return ''
    }

    function lockedHint(t, submission) {
      if (!submission || !isSubmissionLocked(submission.status)) return ''
      return String(submission.status).toUpperCase() === 'APPROVED'
        ? t('market.lockedApprovedHint')
        : t('market.lockedReviewHint')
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
          source.configured === true
            ? h('span', { className: 'skl-hint' }, t('sources.configured'))
            : confirmId === source.id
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

    function SkillEditDialog({ t, skill, submissions, onClose, onDone }) {
      const rows = Array.isArray(submissions) ? submissions : []
      const autoVersion = defaultNextSubmissionVersion(skill.version, rows)
      const [content, setContent] = useState('')
      const [loading, setLoading] = useState(true)
      const [loadError, setLoadError] = useState('')
      const [version, setVersion] = useState('')
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(false)
      const aliveRef = useRef(true)
      useEffect(() => () => { aliveRef.current = false }, [])

      useEffect(() => {
        let dead = false
        api('skill', { name: skill.name }).then((response) => {
          if (dead || !aliveRef.current) return
          setContent(typeof response.content === 'string' ? response.content : '')
          setLoading(false)
        }).catch((err) => {
          if (dead || !aliveRef.current) return
          setLoadError(errorMessage(err, t, 'error.read'))
          setLoading(false)
        })
        return () => { dead = true }
      }, [skill.name, t])

      async function submit(event) {
        event.preventDefault()
        if (busy || loading) return
        const resolved = version.trim() || autoVersion
        const issue = submissionVersionError(t, resolved, rows)
        if (issue) { setError(issue); return }
        setBusy(true)
        setError('')
        try {
          const response = await api('skill/update', { name: skill.name, content, version: resolved })
          if (aliveRef.current) onDone(response, skill.name)
        } catch (err) {
          if (aliveRef.current) {
            setError(errorMessage(err, t, 'error.save'))
            setBusy(false)
          }
        }
      }

      return h(Modal, { t, title: t('skillEdit.title'), onClose, locked: busy, className: 'skl-modal-wide' },
        h('form', { className: 'hub-form', onSubmit: submit },
          loading
            ? h('div', { className: 'skl-center', style: { padding: '24px 12px' } },
              h('span', { className: 'skl-spin' }), t('preview.loading'))
            : loadError
              ? h('div', { className: 'skl-formerror', role: 'alert' },
                h(Icon, { name: 'alert-triangle' }), h('span', null, loadError))
              : h('label', { className: 'skl-field' },
                h('span', null, t('skillEdit.contentLabel')),
                h('textarea', {
                  className: 'skl-input hub-textarea hub-mono',
                  value: content,
                  onChange: (event) => { setContent(event.target.value); if (error) setError('') },
                  rows: 16,
                  spellCheck: false,
                  'aria-label': t('skillEdit.contentLabel'),
                })),
          h('label', { className: 'skl-field' },
            h('span', null, t('market.version')),
            h('input', {
              className: 'skl-input',
              value: version,
              onChange: (event) => { setVersion(event.target.value); if (error) setError('') },
              placeholder: t('market.versionPlaceholder', { version: autoVersion }),
              autoComplete: 'off',
              spellCheck: false,
            })),
          error
            ? h('div', { className: 'skl-formerror', role: 'alert' },
              h(Icon, { name: 'alert-triangle' }), h('span', null, error))
            : null,
          h('div', { className: 'skl-formactions hub-form-foot' },
            h('button', {
              type: 'button', className: 'skl-btn skl-btn-ghost', disabled: busy, onClick: onClose,
            }, t('common.cancel')),
            h('button', {
              type: 'submit', className: 'skl-btn skl-btn-primary', disabled: busy || loading,
            }, busy ? h('span', { className: 'skl-spin' }) : h(Icon, { name: 'check' }),
            busy ? t('skillEdit.saving') : t('common.save')))))
    }

    function SkillsPage(props) {
      const t = props.t
      const openWithSkill = props.openWithSkill
      const focus = props.focus
      const [data, setData] = useState({ skills: [], sources: [], marketSkills: [] })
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
      const appliedFocus = useRef(0)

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
          setData({
            skills,
            sources,
            marketSkills: Array.isArray(response.marketSkills) ? response.marketSkills : [],
          })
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

      useEffect(() => {
        if (!focus || !focus.name || phase !== 'ready') return
        if (appliedFocus.current === focus.seq) return
        appliedFocus.current = focus.seq
        if (data.skills.some((item) => item.name === focus.name)) {
          setTab('installed')
          setQuery('')
          setCategory('all')
          setSelectedName(focus.name)
        } else {
          openDiscover()
          setQuery(focus.name)
        }
      }, [focus, phase, data.skills])

      const applyState = useCallback((response) => {
        if (!response) return
        setData({
          skills: response.skills || [],
          sources: response.sources || [],
          marketSkills: Array.isArray(response.marketSkills) ? response.marketSkills : [],
        })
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
          if (response.marketSkill) {
            showToast(t('toast.removedMarket', { name: response.marketSkill.packageName }), 'error')
          } else {
            showToast(t('toast.removed', { name: skill.title || skill.name }))
          }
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
        const rows = submissionsForSkill(submissions.rows, skill.name)
        const issue = submissionVersionError(t, submissionVersion(skill.version), rows)
        if (issue) {
          setConfirmSubmit(null)
          showToast(issue, 'error')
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
          h('h1', null, t('skills.title')),
          h('p', { className: 'skl-sub' },
            t('subtitle.before'), h('kbd', null, '/'), t('subtitle.after')),
          h('p', { className: 'skl-hint' }, t('skills.localHint'))),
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
      const selectedMarketSkill = selectedSkill
        ? data.marketSkills.find((item) => item && item.name === selectedSkill.name)
        : undefined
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
                  ? h(React.Fragment, null,
                    h('div', { className: 'skl-confirm', role: 'alert' },
                      h('span', null, t('detail.removeConfirm', { name: selectedSkill.title || selectedSkill.name })),
                      h('span', { className: 'skl-confirm-acts' },
                        h('button', {
                          type: 'button', className: 'skl-btn skl-btn-ghost skl-btn-small',
                          onClick: () => setConfirmRemove(null),
                        }, t('common.cancel')),
                        h('button', {
                          type: 'button', className: 'skl-btn skl-btn-danger skl-btn-small',
                          onClick: () => { void removeSkill(selectedSkill) },
                        }, t('detail.confirmRemove')))),
                    selectedMarketSkill
                      ? h('div', { className: 'skl-confirm-market', role: 'note' },
                        h(Icon, { name: 'alert-triangle' }),
                        h('span', null, t('detail.marketRemoveConfirm', { name: selectedMarketSkill.packageName })))
                      : null)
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
                  h('button', {
                    type: 'button', className: 'skl-btn skl-btn-ghost',
                    onClick: () => setModal('edit'),
                  }, h(Icon, { name: 'pencil' }), t('detail.edit')),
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

      const editDialog = modal === 'edit' && selectedSkill
        ? h(SkillEditDialog, {
          t,
          skill: selectedSkill,
          submissions: submissionsForSkill(submissions.rows, selectedSkill.name),
          onClose: () => setModal(null),
          onDone: (response, name) => {
            setModal(null)
            applyState(response)
            showToast(t('toast.updated', { name }))
          },
        })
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
        previewDialog,
        editDialog)
    }

    const EXPERT_CATEGORY_OPTIONS = [
      '办公协同', '开发工具', '数据分析', '内容创作', '设计', '教育学习', '商业运营',
    ]

    function expertSourceLabel(t, expert) {
      if (expert && expert.source === 'custom') return t('experts.source.custom')
      if (expert && expert.source === 'discovered') {
        return t('experts.source.discovered', { source: expert.sourceLabel || '—' })
      }
      if (expert && expert.source === 'market') return t('experts.source.market')
      return t('experts.source.catalog')
    }

    function ConfirmDialog({ t, title, message, confirmLabel, danger, busy, onClose, onConfirm }) {
      return h(Modal, { t, title, onClose, locked: Boolean(busy) },
        h('p', { className: 'skl-modal-desc' }, message),
        h('div', { className: 'skl-formactions' },
          h('button', {
            type: 'button', className: 'skl-btn skl-btn-ghost', disabled: Boolean(busy), onClick: onClose,
          }, t('common.cancel')),
          h('button', {
            type: 'button',
            className: cx('skl-btn', danger ? 'skl-btn-danger' : 'skl-btn-primary'),
            disabled: Boolean(busy),
            onClick: onConfirm,
          }, busy ? h('span', { className: 'skl-spin' }) : null, confirmLabel)))
    }

    function parseStarterLines(text) {
      const starters = []
      for (const raw of String(text || '').split(/\r?\n/)) {
        const line = raw.trim()
        if (!line) continue
        const index = line.indexOf('|')
        const title = (index >= 0 ? line.slice(0, index) : line).trim().slice(0, 80)
        const prompt = (index >= 0 ? line.slice(index + 1) : line).trim().slice(0, 1000)
        if (!title || !prompt) continue
        starters.push({ title, prompt })
        if (starters.length >= 8) break
      }
      return starters
    }

    function expertCapabilitySummary(t, expert) {
      const parts = []
      const skills = Array.isArray(expert.skills) ? expert.skills : []
      const mcp = Array.isArray(expert.mcpServers) ? expert.mcpServers : []
      const team = Array.isArray(expert.team) ? expert.team : []
      if (skills.length) parts.push(t('experts.cap.skills', { count: skills.length }))
      if (mcp.length) parts.push(t('experts.cap.mcp', { count: mcp.length }))
      if (team.length) parts.push(t('experts.cap.team', { count: team.length }))
      if (expert.permission) parts.push(t('experts.permission.' + expert.permission))
      return parts
    }

    function ExpertCard({ t, expert, busy, submission, canSubmit, canEdit, onRemove, onChat, onEdit, onSubmit, onDetail }) {
      const anyBusy = Boolean(busy)
      const removing = busy === 'remove:' + expert.id
      const submitting = busy === 'submit:' + expert.id
      const source = expertSourceLabel(t, expert)
      const caps = expertCapabilitySummary(t, expert)
      const statusLabel = submission ? submissionStatusLabel(t, submission.status) : ''
      const statusTone = submission ? submissionStatusTone(submission.status) : 'neutral'
      return h('article', {
        className: 'skl-dcard hub-card hub-card-clickable',
        tabIndex: 0,
        role: 'button',
        onClick: () => onDetail(expert),
        onKeyDown: (event) => {
          if (event.target !== event.currentTarget) return
          if (event.key !== 'Enter' && event.key !== ' ') return
          event.preventDefault()
          onDetail(expert)
        },
      },
        h('div', { className: 'skl-dchead' },
          h('span', { className: 'skl-ico skl-ico-lg skl-tint-' + (expert.tint || 'brand') },
            h(Icon, { name: expert.icon || 'user' })),
          h('div', { className: 'skl-dcname' },
            h('strong', null, expert.title),
            h('div', { className: 'skl-dcmeta' }, (expert.category || '—') + ' · ' + source))),
        h('p', { className: 'skl-dcdesc' }, expert.description || '—'),
        caps.length
          ? h('p', { className: 'skl-hint' }, caps.join(' · '))
          : null,
        Array.isArray(expert.starters) && expert.starters.length > 0
          ? h('div', { className: 'skl-chips' }, expert.starters.map((starter, index) => h('button', {
            key: 'starter-' + index,
            type: 'button',
            className: 'skl-chip',
            disabled: anyBusy || Boolean(expert.broken),
            onClick: (event) => { event.stopPropagation(); onChat(expert, starter) },
          }, starter.title)))
          : null,
        expert.broken
          ? h('p', { className: 'hub-error-text' }, t('experts.broken', { message: expert.broken }))
          : null,
        h('div', { className: 'skl-dcfoot' },
          h('span', { className: 'hub-card-status' },
            h('span', { className: 'skl-own' }, h(Icon, { name: 'check' }), t('experts.installedBadge')),
            statusLabel ? h('span', { className: 'skl-badge skl-badge-' + statusTone }, statusLabel) : null),
          h('span', { className: 'hub-card-actions' },
            h('button', {
              key: 'chat',
              type: 'button',
              className: 'skl-btn skl-btn-primary skl-btn-small',
              disabled: anyBusy || Boolean(expert.broken) || !expert.presetId,
              onClick: (event) => { event.stopPropagation(); onChat(expert) },
            }, h(Icon, { name: 'message' }), t('experts.chat')),
            canEdit
              ? h('button', {
                key: 'edit',
                type: 'button',
                className: 'skl-btn skl-btn-ghost skl-btn-small',
                disabled: anyBusy,
                onClick: (event) => { event.stopPropagation(); onEdit(expert) },
              }, h(Icon, { name: 'pencil' }), t('experts.edit'))
              : null,
            canSubmit
              ? h('button', {
                key: 'submit',
                type: 'button',
                className: 'skl-btn skl-btn-ghost skl-btn-small',
                disabled: anyBusy,
                onClick: (event) => { event.stopPropagation(); onSubmit(expert) },
              }, submitting ? h('span', { className: 'skl-spin' }) : h(Icon, { name: 'upload' }),
              submitting ? t('experts.submitting') : t('experts.submitMarket'))
              : null,
            expert.source === 'market'
              ? null
              : h('button', {
                key: 'remove',
                type: 'button',
                className: 'skl-iconbtn skl-danger',
                disabled: anyBusy,
                'aria-label': t('experts.removeNamed', { name: expert.title }),
                title: t('experts.removeNamed', { name: expert.title }),
                onClick: (event) => { event.stopPropagation(); onRemove(expert) },
              }, removing ? h('span', { className: 'skl-spin' }) : h(Icon, { name: 'trash' })))))
    }

    function DetailSection({ title, children }) {
      return h('section', { className: 'hub-detail-section' },
        h('h3', { className: 'hub-detail-title' }, title),
        children)
    }

    function DetailRow({ label, children }) {
      return h('div', { className: 'hub-detail-row' },
        h('span', { className: 'hub-detail-label' }, label),
        h('span', { className: 'hub-detail-value' }, children))
    }

    function valueOrNone(t, list, render) {
      if (!Array.isArray(list) || list.length === 0) {
        return h('span', { className: 'skl-hint' }, t('experts.detail.none'))
      }
      return h('span', { className: 'skl-chips' }, list.map(render))
    }

    function ExpertDetailDialog({ t, expert, submission, canSubmit, canEdit, locked, onClose, onChat, onEdit, onSubmit, onInstall, onOpenSkill, onOpenMcp, onOpenExpert, onOpenMarket }) {
      const tools = expert.tools || {}
      const toolKeys = ['terminal', 'web', 'subagent', 'schedule', 'write']
      const permissionLabel = expert.permission
        ? t('experts.permission.' + expert.permission)
        : t('experts.permission.inherit')
      const modelLabel = expert.model && (expert.model.provider || expert.model.model)
        ? [expert.model.provider, expert.model.model].filter(Boolean).join(' / ')
        : t('experts.detail.none')
      const statusLabel = submission ? submissionStatusLabel(t, submission.status) : ''
      const statusTone = submission ? submissionStatusTone(submission.status) : 'neutral'
      const jumpList = (list, kind, render, handler) => {
        if (!Array.isArray(list) || list.length === 0) {
          return h('span', { className: 'skl-hint' }, t('experts.detail.none'))
        }
        return h('span', { className: 'skl-chips' }, list.map((name) => {
          const label = render(name)
          if (typeof handler !== 'function') {
            return h('span', { key: name, className: 'skl-chip' }, label)
          }
          const titleKey = kind === 'skill' ? 'experts.jumpSkill' : kind === 'mcp' ? 'experts.jumpMcp' : 'experts.jumpExpert'
          return h('button', {
            key: name,
            type: 'button',
            className: 'skl-chip skl-chip-link',
            title: t(titleKey, { name }),
            onClick: () => { onClose(); handler(name) },
          }, h('span', null, label), h(Icon, { name: 'chevron-right', size: 13 }))
        }))
      }
      return h(Modal, { t, title: expert.title, onClose, className: 'skl-modal-wide' },
        h('div', { className: 'hub-detail' },
          h('div', { className: 'hub-detail-head' },
            h('span', { className: 'skl-ico skl-ico-lg skl-tint-' + (expert.tint || 'brand') },
              h(Icon, { name: expert.icon || 'user' })),
            h('div', null,
              h('p', { className: 'skl-modal-desc' }, expert.description || '—'),
              h('p', { className: 'skl-hint' },
                (expert.category || '—') + ' · ' + expertSourceLabel(t, expert)
                + (expert.version ? ' · v' + expert.version : '')))),
          expert.broken
            ? h('p', { className: 'hub-error-text' }, t('experts.broken', { message: expert.broken }))
            : null,
          h(DetailSection, { title: t('experts.detail.persona') },
            h('pre', { className: 'hub-detail-pre' }, expert.prompt || '—')),
          h(DetailSection, { title: t('experts.detail.meta') },
            h(DetailRow, { label: t('experts.detail.skillScope') },
              t(expert.skillMode === 'only' ? 'experts.skillMode.only' : 'experts.skillMode.recommended')),
            h(DetailRow, { label: t('experts.detail.skills') },
              jumpList(expert.skills, 'skill', (name) => '/' + name, onOpenSkill)),
            h(DetailRow, { label: t('experts.detail.mcp') },
              jumpList(expert.mcpServers, 'mcp', (name) => name, onOpenMcp)),
            h(DetailRow, { label: t('experts.detail.tools') },
              h('span', { className: 'skl-chips' }, toolKeys.map((key) => h('span', {
                key,
                className: cx('skl-chip', tools[key] === false && 'off'),
              }, t('experts.tool.' + key) + ' · ' + t(tools[key] === false ? 'detail.disabled' : 'detail.enabled'))))),
            h(DetailRow, { label: t('experts.detail.permission') }, permissionLabel),
            h(DetailRow, { label: t('experts.detail.model') }, modelLabel),
            h(DetailRow, { label: t('experts.detail.team') },
              jumpList(expert.team, 'expert', (id) => id, onOpenExpert)),
            h(DetailRow, { label: t('experts.detail.version') }, expert.version || '1.0.0'),
            h(DetailRow, { label: t('experts.detail.author') }, expert.author || '—'),
            h(DetailRow, { label: t('experts.detail.tags') },
              valueOrNone(t, expert.tags, (tag) => h('span', { key: tag, className: 'skl-chip' }, String(tag)))),
            h(DetailRow, { label: t('experts.detail.submission') },
              statusLabel
                ? h('span', { className: 'skl-badge skl-badge-' + statusTone }, statusLabel)
                : h('span', { className: 'skl-hint' }, '—')),
            locked ? h('p', { className: 'skl-hint' }, lockedHint(t, submission)) : null),
          Array.isArray(expert.starters) && expert.starters.length > 0
            ? h(DetailSection, { title: t('experts.detail.starters') },
              expert.starters.map((starter, index) => h('div', { key: 'ds-' + index, className: 'hub-detail-block' },
                h('strong', null, starter.title),
                h('pre', { className: 'hub-detail-pre' }, starter.prompt))))
            : null,
          Array.isArray(expert.knowledge) && expert.knowledge.length > 0
            ? h(DetailSection, { title: t('experts.detail.knowledge') },
              expert.knowledge.map((item, index) => h('div', { key: 'dk-' + index, className: 'hub-detail-block' },
                h('strong', null, item.title || '—'),
                h('pre', { className: 'hub-detail-pre' }, item.content || ''))))
            : null,
          h('div', { className: 'skl-formactions hub-detail-actions' },
            expert.installed === false
              ? (onInstall
                ? h('button', {
                  type: 'button',
                  className: 'skl-btn skl-btn-primary skl-btn-small',
                  onClick: () => { onClose(); onInstall(expert) },
                }, h(Icon, { name: 'plus' }), t('experts.addShort'))
                : null)
              : [
                h('button', {
                  key: 'chat',
                  type: 'button',
                  className: 'skl-btn skl-btn-primary skl-btn-small',
                  disabled: Boolean(expert.broken) || !expert.presetId,
                  onClick: () => { onClose(); onChat(expert) },
                }, h(Icon, { name: 'message' }), t('experts.chat')),
                canEdit
                  ? h('button', {
                    key: 'edit',
                    type: 'button',
                    className: 'skl-btn skl-btn-ghost skl-btn-small',
                    onClick: () => onEdit(expert),
                  }, h(Icon, { name: 'pencil' }), t('experts.edit'))
                  : null,
                canSubmit && !locked && expert.source !== 'market'
                  ? h('button', {
                    key: 'submit',
                    type: 'button',
                    className: 'skl-btn skl-btn-ghost skl-btn-small',
                    onClick: () => onSubmit(expert),
                  }, h(Icon, { name: 'upload' }), t('experts.submitMarket'))
                  : null,
                expert.source === 'market' && typeof onOpenMarket === 'function'
                  ? h('button', {
                    key: 'market',
                    type: 'button',
                    className: 'skl-btn skl-btn-ghost skl-btn-small',
                    onClick: () => { onClose(); onOpenMarket() },
                  }, h(Icon, { name: 'plug' }), t('experts.manageInMarket'))
                  : null,
              ],
            h('button', {
              type: 'button', className: 'skl-btn skl-btn-ghost skl-btn-small', onClick: onClose,
            }, t('common.close')))))
    }

    function ExpertDialog({ t, expert, submissions, onClose, onDone }) {
      const editing = Boolean(expert && expert.id)
      const initial = expert || {}
      const rows = Array.isArray(submissions) ? submissions : []
      const autoVersion = editing ? defaultNextSubmissionVersion(initial.version, rows) : '1.0.0'
      const [version, setVersion] = useState('')
      const [title, setTitle] = useState(initial.title || '')
      const [description, setDescription] = useState(initial.description || '')
      const [category, setCategory] = useState(EXPERT_CATEGORY_OPTIONS.includes(initial.category) ? initial.category : EXPERT_CATEGORY_OPTIONS[0])
      const [prompt, setPrompt] = useState(initial.prompt || '')
      const [selectedSkills, setSelectedSkills] = useState(Array.isArray(initial.skills) ? initial.skills : [])
      const [skillMode, setSkillMode] = useState(initial.skillMode === 'only' ? 'only' : 'recommended')
      const [selectedMcp, setSelectedMcp] = useState(Array.isArray(initial.mcpServers) ? initial.mcpServers : [])
      const [tools, setTools] = useState({
        terminal: initial.tools ? initial.tools.terminal !== false : true,
        web: initial.tools ? initial.tools.web !== false : true,
        subagent: initial.tools ? initial.tools.subagent !== false : true,
        schedule: initial.tools ? initial.tools.schedule !== false : true,
        write: initial.tools ? initial.tools.write !== false : true,
      })
      const [permission, setPermission] = useState(initial.permission || '')
      const [modelProvider, setModelProvider] = useState((initial.model && initial.model.provider) || '')
      const [modelName, setModelName] = useState((initial.model && initial.model.model) || '')
      const [startersText, setStartersText] = useState((Array.isArray(initial.starters) ? initial.starters : [])
        .map((item) => item.title + '|' + item.prompt).join('\n'))
      const [knowledgeText, setKnowledgeText] = useState((Array.isArray(initial.knowledge) ? initial.knowledge : [])
        .map((item) => item.content).join('\n\n'))
      const [selectedTeam, setSelectedTeam] = useState(Array.isArray(initial.team) ? initial.team : [])
      const [options, setOptions] = useState({ skills: [], servers: [], experts: [] })
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(false)
      const aliveRef = useRef(true)

      useEffect(() => () => { aliveRef.current = false }, [])

      useEffect(() => {
        let dead = false
        Promise.all([
          api('state').catch(() => ({})),
          api('mcp/list').catch(() => ({})),
          api('experts/list').catch(() => ({})),
        ]).then(([stateResponse, mcpResponse, expertsResponse]) => {
          if (dead || !aliveRef.current) return
          setOptions({
            skills: Array.isArray(stateResponse.skills) ? stateResponse.skills : [],
            servers: Array.isArray(mcpResponse.servers) ? mcpResponse.servers : [],
            experts: Array.isArray(expertsResponse.experts) ? expertsResponse.experts.filter((item) => item.installed) : [],
          })
        })
        return () => { dead = true }
      }, [])

      async function submit(event) {
        event.preventDefault()
        if (busy) return
        const trimmedTitle = title.trim()
        const trimmedPrompt = prompt.trim()
        if (!trimmedTitle) { setError(t('experts.error.name')); return }
        if (!trimmedPrompt) { setError(t('experts.error.prompt')); return }
        const resolvedVersion = version.trim() || autoVersion
        const versionIssue = submissionVersionError(t, resolvedVersion, rows)
        if (versionIssue) { setError(versionIssue); return }
        setBusy(true)
        setError('')
        const knowledge = knowledgeText.trim()
          ? [{ title: t('experts.field.knowledge'), content: knowledgeText.trim() }]
          : []
        const model = (modelProvider.trim() || modelName.trim())
          ? { provider: modelProvider.trim(), model: modelName.trim() }
          : null
        const payload = {
          ...(editing ? { id: expert.id } : {}),
          version: resolvedVersion,
          title: trimmedTitle,
          description: description.trim(),
          prompt: trimmedPrompt,
          category,
          skills: selectedSkills,
          skillMode,
          mcpServers: selectedMcp,
          tools,
          permission,
          model,
          starters: parseStarterLines(startersText),
          knowledge,
          team: selectedTeam,
        }
        try {
          const response = await api(editing ? 'experts/update' : 'experts/add', payload)
          if (aliveRef.current) onDone(response, trimmedTitle)
        } catch (err) {
          if (aliveRef.current) {
            setError(errorMessage(err, t, 'error.add'))
            setBusy(false)
          }
        }
      }

      const toggleValue = (values, onChange, value) => {
        onChange(values.includes(value) ? values.filter((item) => item !== value) : [...values, value])
        if (error) setError('')
      }

      const picker = (values, onChange, items, emptyText) => {
        if (!items.length) {
          return h('div', { className: 'hub-picker-empty' },
            h(Icon, { name: 'info-circle' }), h('span', null, emptyText))
        }
        return h('div', { className: 'hub-picker', role: 'group' }, items.map((item) => {
          const on = values.includes(item.value)
          return h('button', {
            key: item.value,
            type: 'button',
            className: cx('hub-pickchip', on && 'on'),
            'aria-pressed': on,
            onClick: () => toggleValue(values, onChange, item.value),
          },
          h('span', { className: 'hub-pickcheck' }, on ? h(Icon, { name: 'check', size: 12 }) : null),
          h('span', { className: 'hub-pickbody' },
            h('span', { className: 'hub-picklabel' }, item.label),
            item.sub ? h('span', { className: 'hub-picksub' }, item.sub) : null))
        }))
      }

      const skillItems = options.skills.map((item) => ({
        value: item.name, label: item.title || item.name, sub: '/' + item.name,
      }))
      const mcpItems = options.servers.map((item) => ({
        value: item.name,
        label: item.name,
        sub: item.target || t(item.transport === 'stdio' ? 'mcp.transport.stdioShort' : 'mcp.transport.httpShort'),
      }))
      const teamItems = options.experts
        .filter((item) => !editing || item.id !== expert.id)
        .map((item) => ({ value: item.id, label: item.title, sub: item.category || '' }))

      const section = (title, ...children) => h('section', { className: 'hub-form-section' },
        h('h3', { className: 'hub-form-title' }, title), ...children)

      const toolKeys = Object.keys(tools)

      return h(Modal, { t, title: editing ? t('experts.updateTitle') : t('experts.addTitle'), onClose, locked: busy, className: 'skl-modal-form' },
        h('div', { className: 'hub-form-intro' },
          h('span', { className: 'skl-ico skl-ico-lg skl-tint-brand' },
            h(Icon, { name: editing ? 'pencil' : 'user' })),
          h('p', { className: 'skl-modal-desc' }, editing ? t('experts.updateDesc') : t('experts.addDesc'))),
        h('form', { className: 'hub-form', onSubmit: submit },
          section(t('experts.section.basic'),
            h('div', { className: 'hub-fieldrow' },
              h('label', { className: 'skl-field' },
                h('span', null, t('experts.field.title')),
                h('input', {
                  className: 'skl-input',
                  value: title,
                  onChange: (event) => { setTitle(event.target.value); if (error) setError('') },
                  placeholder: t('experts.placeholder.title'),
                  autoComplete: 'off',
                  spellCheck: false,
                  'data-autofocus': '',
                })),
              h('label', { className: 'skl-field' },
                h('span', null, t('experts.field.category')),
                h('select', {
                  className: 'skl-input hub-select',
                  value: category,
                  onChange: (event) => { setCategory(event.target.value); if (error) setError('') },
                }, EXPERT_CATEGORY_OPTIONS.map((value) => h('option', { key: value, value }, value))))),
            h('label', { className: 'skl-field' },
              h('span', null, t('experts.field.description')),
              h('input', {
                className: 'skl-input',
                value: description,
                onChange: (event) => { setDescription(event.target.value); if (error) setError('') },
                placeholder: t('experts.placeholder.description'),
                autoComplete: 'off',
                spellCheck: false,
              })),
            h('label', { className: 'skl-field' },
              h('span', null, t('market.version')),
              h('input', {
                className: 'skl-input',
                value: version,
                onChange: (event) => { setVersion(event.target.value); if (error) setError('') },
                placeholder: t('market.versionPlaceholder', { version: autoVersion }),
                autoComplete: 'off',
                spellCheck: false,
              }))),
          section(t('experts.section.persona'),
            h('label', { className: 'skl-field' },
              h('span', null, t('experts.field.prompt')),
              h('textarea', {
                className: 'skl-input hub-textarea',
                value: prompt,
                onChange: (event) => { setPrompt(event.target.value); if (error) setError('') },
                placeholder: t('experts.placeholder.prompt'),
                rows: 6,
                spellCheck: false,
              })),
            h('p', { className: 'skl-hint' }, t('experts.hint.prompt'))),
          section(t('experts.section.capabilities'),
            h('div', { className: 'hub-form-field' },
              h('span', { className: 'hub-form-label' }, t('experts.field.skills')),
              picker(selectedSkills, setSelectedSkills, skillItems, t('experts.emptySkills')),
              h('p', { className: 'skl-hint' }, t('experts.hint.skills'))),
            h('div', { className: 'hub-form-field' },
              h('span', { className: 'hub-form-label' }, t('experts.field.skillMode')),
              h('div', { className: 'skl-seg', role: 'group', 'aria-label': t('experts.field.skillMode') },
                [['recommended', t('experts.skillMode.recommended')], ['only', t('experts.skillMode.only')]].map(([value, label]) => h('button', {
                  key: value,
                  type: 'button',
                  className: cx('skl-segbtn', skillMode === value && 'on'),
                  'aria-pressed': skillMode === value,
                  onClick: () => setSkillMode(value),
                }, label)))),
            h('div', { className: 'hub-form-field' },
              h('span', { className: 'hub-form-label' }, t('experts.field.mcp')),
              picker(selectedMcp, setSelectedMcp, mcpItems, t('experts.emptyMcp')),
              h('p', { className: 'skl-hint' }, t('experts.hint.mcp'))),
            h('div', { className: 'hub-form-field' },
              h('span', { className: 'hub-form-label' }, t('experts.field.team')),
              picker(selectedTeam, setSelectedTeam, teamItems, t('experts.emptyTeam')),
              h('p', { className: 'skl-hint' }, t('experts.hint.team'))),
            h('div', { className: 'hub-form-field' },
              h('span', { className: 'hub-form-label' }, t('experts.field.tools')),
              h('div', { className: 'hub-picker', role: 'group' }, toolKeys.map((key) => h('button', {
                key,
                type: 'button',
                className: cx('hub-pickchip', tools[key] && 'on'),
                'aria-pressed': Boolean(tools[key]),
                onClick: () => setTools((current) => ({ ...current, [key]: !current[key] })),
              },
              h('span', { className: 'hub-pickcheck' }, tools[key] ? h(Icon, { name: 'check', size: 12 }) : null),
              h('span', { className: 'hub-pickbody' },
                h('span', { className: 'hub-picklabel' }, t('experts.tool.' + key))))))),
            h('label', { className: 'skl-field' },
              h('span', null, t('experts.field.permission')),
              h('select', {
                className: 'skl-input hub-select',
                value: permission,
                onChange: (event) => setPermission(event.target.value),
              },
              h('option', { value: '' }, t('experts.permission.inherit')),
              h('option', { value: 'read-only' }, t('experts.permission.read-only')),
              h('option', { value: 'workspace-write' }, t('experts.permission.workspace-write')),
              h('option', { value: 'danger-full-access' }, t('experts.permission.danger-full-access'))))),
          section(t('experts.section.extras'),
            h('div', { className: 'hub-fieldrow' },
              h('label', { className: 'skl-field' },
                h('span', null, t('experts.field.modelProvider')),
                h('input', {
                  className: 'skl-input',
                  value: modelProvider,
                  onChange: (event) => setModelProvider(event.target.value),
                  autoComplete: 'off',
                  spellCheck: false,
                })),
              h('label', { className: 'skl-field' },
                h('span', null, t('experts.field.modelName')),
                h('input', {
                  className: 'skl-input',
                  value: modelName,
                  onChange: (event) => setModelName(event.target.value),
                  autoComplete: 'off',
                  spellCheck: false,
                }))),
            h('label', { className: 'skl-field' },
              h('span', null, t('experts.field.starters')),
              h('textarea', {
                className: 'skl-input hub-textarea',
                value: startersText,
                onChange: (event) => setStartersText(event.target.value),
                placeholder: t('experts.placeholder.starters'),
                rows: 3,
                spellCheck: false,
              })),
            h('label', { className: 'skl-field' },
              h('span', null, t('experts.field.knowledge')),
              h('textarea', {
                className: 'skl-input hub-textarea',
                value: knowledgeText,
                onChange: (event) => setKnowledgeText(event.target.value),
                placeholder: t('experts.placeholder.knowledge'),
                rows: 3,
                spellCheck: false,
              }))),
          error
            ? h('div', { className: 'skl-formerror', role: 'alert' },
              h(Icon, { name: 'alert-triangle' }), h('span', null, error))
            : null,
          h('div', { className: 'skl-formactions hub-form-foot' },
            h('button', {
              type: 'button', className: 'skl-btn skl-btn-ghost', disabled: busy, onClick: onClose,
            }, t('common.cancel')),
            h('button', {
              type: 'submit', className: 'skl-btn skl-btn-primary', disabled: busy,
            }, busy ? h('span', { className: 'skl-spin' }) : h(Icon, { name: 'plus' }),
            busy ? t('experts.adding') : (editing ? t('experts.updateTitle') : t('experts.submit'))))))
    }

    function ExpertsPage(props) {
      const t = props.t
      const openWithExpert = props.openWithExpert
      const onOpenMarket = props.onOpenMarket
      const focus = props.focus
      const onOpenSkill = props.onOpenSkill
      const onOpenMcp = props.onOpenMcp
      const onOpenExpert = props.onOpenExpert
      const [state, setState] = useState({
        status: 'loading', available: false, experts: [], installedCount: 0,
      })
      const [loadError, setLoadError] = useState('')
      const [query, setQuery] = useState('')
      const [category, setCategory] = useState('all')
      const [toast, setToast] = useState(null)
      const [modal, setModal] = useState(null)
      const [busy, setBusy] = useState(null)
      const [subtab, setSubtab] = useState('installed')
      const [sourcesOpen, setSourcesOpen] = useState(false)
      const [submissions, setSubmissions] = useState({ available: false, signedIn: false, rows: [] })
      const discovery = useCatalogDiscovery('experts', t)
      const mountedRef = useRef(true)
      const appliedFocus = useRef(0)

      const refreshSubmissions = useCallback(async () => {
        try {
          const response = await api('experts/submission-status', {})
          if (!mountedRef.current) return
          setSubmissions({
            available: response.available === true,
            signedIn: response.signedIn === true,
            rows: Array.isArray(response.rows) ? response.rows : [],
          })
        } catch {
          // Submission status is optional; cards still work without it.
        }
      }, [])

      const showToast = useCallback((message, kind) => {
        setToast({ message, kind: kind === 'error' ? 'error' : 'ok' })
      }, [])

      useEffect(() => {
        if (!toast) return undefined
        const timer = setTimeout(() => setToast(null), 3200)
        return () => clearTimeout(timer)
      }, [toast])

      const applyResponse = useCallback((response) => {
        setState({
          status: 'ready',
          available: response.available !== false,
          experts: Array.isArray(response.experts) ? response.experts : [],
          installedCount: Number(response.installedCount) || 0,
        })
      }, [])

      const loadState = useCallback(async (silent) => {
        if (!silent) setState((current) => ({ ...current, status: 'loading' }))
        setLoadError('')
        try {
          const response = await api('experts/list')
          if (!mountedRef.current) return
          applyResponse(response)
        } catch (err) {
          if (!mountedRef.current) return
          const message = errorMessage(err, t, 'error.generic')
          if (silent) showToast(message, 'error')
          else {
            setState((current) => ({ ...current, status: 'error' }))
            setLoadError(message)
          }
        }
      }, [applyResponse, showToast, t])

      useEffect(() => {
        mountedRef.current = true
        void loadState(false)
        void refreshSubmissions()
        return () => { mountedRef.current = false }
      }, [loadState, refreshSubmissions])

      useEffect(() => {
        if (!focus || !focus.name || state.status !== 'ready') return
        if (appliedFocus.current === focus.seq) return
        appliedFocus.current = focus.seq
        setSubtab('installed')
        setQuery('')
        setCategory('all')
        const target = state.experts.find((item) => item.id === focus.name)
        if (target) setModal({ kind: 'detail', expert: target })
      }, [focus, state.status, state.experts])

      async function beginEdit(expert) {
        if (expert.source !== 'market') {
          setModal({ kind: 'edit', expert })
          return
        }
        if (busy) return
        setBusy('edit:' + expert.id)
        try {
          const response = await api('experts/adopt', { id: expert.id })
          if (!mountedRef.current) return
          if (!response || !response.expert) throw new Error('missing expert')
          let list
          try {
            list = await api('experts/list')
          } catch (error) {
            void error
          }
          if (!mountedRef.current) return
          if (list) applyResponse(list)
          setModal({ kind: 'edit', expert: response.expert })
        } catch (err) {
          if (mountedRef.current) showToast(errorMessage(err, t, 'experts.editFailed'), 'error')
        } finally {
          if (mountedRef.current) setBusy(null)
        }
      }

      async function removeExpert(expert) {
        if (busy) return
        setBusy('remove:' + expert.id)
        try {
          const response = await api('experts/remove', { id: expert.id })
          if (!mountedRef.current) return
          applyResponse(response)
          setModal(null)
          showToast(t('experts.toastRemoved', { name: expert.title }))
        } catch (err) {
          if (mountedRef.current) showToast(errorMessage(err, t, 'error.remove'), 'error')
        } finally {
          if (mountedRef.current) setBusy(null)
        }
      }

      function chatExpert(expert, starter) {
        let opened = false
        try {
          const defaults = {
            ...(expert.permission ? { permissionPreset: expert.permission } : {}),
            ...(expert.model && expert.model.provider && expert.model.model ? { model: expert.model } : {}),
          }
          opened = typeof openWithExpert === 'function'
            && openWithExpert(expert.presetId, defaults, starter && starter.prompt) === true
        } catch {
          opened = false
        }
        if (!opened) showToast(t('experts.chatFailed'), 'error')
      }

      async function submitExpert(expert) {
        if (busy) return
        const rows = packageSubmissionRows(submissions.rows, '@experts/' + expert.id)
        const version = submissionVersion(expert.version)
        const issue = submissionVersionError(t, version, rows)
        if (issue) {
          showToast(t('experts.submitFailed', { message: issue }), 'error')
          return
        }
        setBusy('submit:' + expert.id)
        try {
          const response = await api('experts/submit', { id: expert.id, version })
          if (!mountedRef.current) return
          showToast(t('experts.submitted', { name: (response.submission && response.submission.name) || expert.title }))
          void refreshSubmissions()
        } catch (err) {
          if (mountedRef.current) {
            showToast(t('experts.submitFailed', { message: errorMessage(err, t, 'error.add') }), 'error')
          }
        } finally {
          if (mountedRef.current) setBusy(null)
        }
      }

      function handleAdded(response, name) {
        if (!mountedRef.current) return
        applyResponse(response)
        setSubtab('installed')
        setModal(null)
        showToast(t('experts.toastAdded', { name }))
      }

      function openDiscovery() {
        setSubtab('discover')
        if (discovery.activeSourceId) void discovery.loadDiscover(discovery.activeSourceId, false)
        else if (discovery.sourcesStatus !== 'loading') void discovery.loadSources()
      }

      async function installDiscovered(entry) {
        if (busy || !state.available) return
        const sourceId = discovery.activeSourceId
        if (!sourceId) return
        setBusy('discover:' + entry.entryId)
        try {
          const response = await api('experts/discover/install', {
            sourceId,
            entryId: entry.entryId,
          })
          if (!mountedRef.current) return
          applyResponse(response)
          showToast(t('experts.toastAdded', { name: entry.title }))
          void discovery.loadDiscover(sourceId, false)
        } catch (err) {
          if (mountedRef.current) showToast(errorMessage(err, t, 'error.add'), 'error')
        } finally {
          if (mountedRef.current) setBusy(null)
        }
      }

      const header = h('header', { className: 'skl-head' },
        h('div', { className: 'skl-headtext' },
          h('h1', null, t('experts.title')),
          h('p', { className: 'skl-sub' }, t('experts.subtitle')),
          h('p', { className: 'skl-hint' }, t('experts.localHint'))),
        state.status === 'ready'
          ? h('div', { className: 'skl-headacts' },
            h('button', {
              type: 'button',
              className: 'skl-btn skl-btn-primary',
              disabled: !state.available || Boolean(busy),
              onClick: () => setModal({ kind: 'add' }),
            }, h(Icon, { name: 'plus' }), t('experts.add')))
          : null)

      const content = []
      let dialogs = []
      if (state.status === 'loading') {
        content.push(h('div', { key: 'loading', className: 'skl-center' },
          h('span', { className: 'skl-spin' }), t('hub.loading')))
      } else if (state.status === 'error') {
        content.push(h('div', { key: 'error', className: 'skl-center' },
          h(Icon, { name: 'alert-triangle' }),
          h('span', null, t('hub.loadError', { message: loadError })),
          h('div', { className: 'skl-empty-actions' },
            h('button', {
              type: 'button', className: 'skl-btn skl-btn-ghost', onClick: () => { void loadState(false) },
            }, h(Icon, { name: 'refresh' }), t('common.retry')))))
      } else {
        if (!state.available) {
          content.push(h('div', { key: 'unavailable', className: 'skl-warnnote' },
            h(Icon, { name: 'info-circle' }), h('span', null, t('experts.unavailable'))))
        }
        content.push(h('div', { key: 'subtabs', className: 'skl-tabsbar' },
          h('div', { className: 'skl-tabs', role: 'tablist', 'aria-label': t('catalog.tab.label') },
            h('button', {
              type: 'button',
              role: 'tab',
              id: 'experts-tab-installed',
              'aria-controls': 'experts-panel-installed',
              'aria-selected': subtab === 'installed',
              className: cx('skl-tab', subtab === 'installed' && 'on'),
              onClick: () => setSubtab('installed'),
            }, t('experts.tab.installed'), h('span', { className: 'skl-tabcount' }, String(state.installedCount))),
            h('button', {
              type: 'button',
              role: 'tab',
              id: 'experts-tab-discover',
              'aria-controls': 'experts-panel-discover',
              'aria-selected': subtab === 'discover',
              className: cx('skl-tab', subtab === 'discover' && 'on'),
              onClick: openDiscovery,
            }, t('catalog.tab.discover'),
            discovery.sources.length
              ? h('span', { className: 'skl-tabcount' }, String(discovery.sources.length))
              : null))))
        if (subtab === 'installed') {
          const installedView = []
          installedView.push(h('div', { key: 'toolbar', className: 'hub-toolbar' },
            h('label', { className: 'skl-search hub-search' },
              h(Icon, { name: 'search' }),
              h('input', {
                type: 'search',
                value: query,
                onChange: (event) => setQuery(event.target.value),
                placeholder: t('experts.search'),
                'aria-label': t('experts.searchLabel'),
                autoComplete: 'off',
                spellCheck: false,
              }))))
          const queryText = query.trim()
          const categories = []
          for (const item of state.experts) {
            if (item.category && !categories.includes(item.category)) categories.push(item.category)
          }
          const effectiveCategory = category !== 'all' && categories.includes(category) ? category : 'all'
          const visible = state.experts.filter((item) => {
            if (effectiveCategory !== 'all' && item.category !== effectiveCategory) return false
            return matchesQuery([item.title, item.description, item.category], queryText)
          })
          if (categories.length > 1) {
            installedView.push(h('div', { key: 'chips', className: 'skl-chips' },
              ['all', ...categories].map((value) => h('button', {
                key: value,
                type: 'button',
                className: cx('skl-chip', effectiveCategory === value && 'on'),
                'aria-pressed': effectiveCategory === value,
                onClick: () => setCategory(value),
              }, value === 'all' ? t('common.all') : value))))
          }
          if (visible.length === 0) {
            const noInstalled = state.experts.length === 0
            installedView.push(h('div', { key: 'empty', className: 'skl-empty' },
              h(Icon, { name: noInstalled ? 'user' : 'search' }),
              h('span', { className: 'skl-empty-title' }, noInstalled ? t('experts.emptyInstalled') : t('experts.nomatch')),
              noInstalled ? h('span', null, t('experts.emptyInstalledDesc')) : null,
              noInstalled
                ? h('div', { className: 'skl-empty-actions' },
                  h('button', {
                    type: 'button',
                    className: 'skl-btn skl-btn-primary skl-btn-small',
                    disabled: !state.available || Boolean(busy),
                    onClick: () => setModal({ kind: 'add' }),
                  }, h(Icon, { name: 'plus' }), t('experts.add')))
                : null))
          } else {
            const grid = () => h('div', { className: 'hub-grid' }, visible.map((item) => {
              const packageName = '@experts/' + item.id
              const rows = packageSubmissionRows(submissions.rows, packageName)
              const version = submissionVersion(item.version)
              const exact = rows.find((candidate) => candidate && String(candidate.version || '').trim() === version)
              const latest = exact || rows[0]
              const locked = Boolean(exact) && isSubmissionLocked(exact.status)
              return h(ExpertCard, {
                key: item.id,
                t,
                expert: item,
                busy,
                submission: latest,
                canSubmit: item.source !== 'market' && submissions.available && submissions.signedIn && !locked,
                canEdit: item.source !== 'market' || rows.length > 0,
                onRemove: (expert) => setModal({ kind: 'remove', expert }),
                onChat: (expert, starter) => chatExpert(expert, starter),
                onEdit: (expert) => { void beginEdit(expert) },
                onSubmit: (expert) => { void submitExpert(expert) },
                onDetail: (expert) => setModal({ kind: 'detail', expert }),
              })
            }))
            installedView.push(h('section', { key: 'installed', className: 'hub-section' }, grid()))
          }
          content.push(h('div', {
            key: 'installed',
            id: 'experts-panel-installed',
            role: 'tabpanel',
            'aria-labelledby': 'experts-tab-installed',
          }, ...installedView))
        } else {
          content.push(h('div', {
            key: 'discover',
            id: 'experts-panel-discover',
            role: 'tabpanel',
            'aria-labelledby': 'experts-tab-discover',
          }, h(CatalogDiscoveryPane, {
            t,
            kind: 'experts',
            discovery,
            onOpenSources: () => setSourcesOpen(true),
            renderItem: (entry) => {
              const activeSource = discovery.sources.find((item) => item.id === discovery.activeSourceId) || discovery.sources[0]
              return h(ExpertDiscoveryCard, {
                key: entry.entryId,
                t,
                entry,
                installed: Boolean(entry.installed),
                available: state.available,
                busy,
                onInstall: (item) => { void installDiscovered(item) },
                onDetail: (item) => setModal({
                  kind: 'discoverDetail',
                  entry: item,
                  sourceLabel: activeSource ? (activeSource.title || activeSource.display) : '',
                }),
              })
            },
          })))
        }
      }

      if (modal && modal.kind === 'detail') {
        const currentExpert = state.experts.find((item) => item.id === modal.expert.id) || modal.expert
        const packageName = '@experts/' + currentExpert.id
        const rows = packageSubmissionRows(submissions.rows, packageName)
        const version = submissionVersion(currentExpert.version)
        const exact = rows.find((candidate) => candidate && String(candidate.version || '').trim() === version)
        const latest = exact || rows[0]
        const locked = Boolean(exact) && isSubmissionLocked(exact.status)
        dialogs = [h(ExpertDetailDialog, {
          key: 'detail:' + currentExpert.id,
          t,
          expert: currentExpert,
          submission: latest,
          canSubmit: submissions.available && submissions.signedIn,
          canEdit: currentExpert.source !== 'market' || rows.length > 0,
          locked,
          onClose: () => setModal(null),
          onChat: (expert, starter) => chatExpert(expert, starter),
          onEdit: (expert) => { void beginEdit(expert) },
          onSubmit: (expert) => { void submitExpert(expert) },
          onOpenSkill,
          onOpenMcp,
          onOpenExpert,
          onOpenMarket,
        })]
      } else if (modal && modal.kind === 'discoverDetail') {
        const entry = modal.entry
        const expertForView = {
          ...entry,
          id: entry.entryId,
          source: 'discovered',
          sourceLabel: modal.sourceLabel || '',
          installed: Boolean(entry.installed),
          presetId: '',
        }
        dialogs = [h(ExpertDetailDialog, {
          key: 'discover-detail:' + entry.entryId,
          t,
          expert: expertForView,
          submission: undefined,
          canSubmit: false,
          onClose: () => setModal(null),
          onChat: () => {},
          onEdit: () => {},
          onSubmit: () => {},
          onOpenSkill,
          onOpenMcp,
          onOpenExpert,
          onOpenMarket,
          onInstall: entry.installed ? undefined : (item) => { void installDiscovered(item || entry) },
        })]
      } else if (modal && modal.kind === 'add') {
        dialogs = [h(ExpertDialog, {
          key: 'add',
          t,
          submissions: [],
          onClose: () => { if (!busy) setModal(null) },
          onDone: handleAdded,
        })]
      } else if (modal && modal.kind === 'edit') {
        dialogs = [h(ExpertDialog, {
          key: 'edit:' + modal.expert.id,
          t,
          expert: modal.expert,
          submissions: packageSubmissionRows(submissions.rows, '@experts/' + modal.expert.id),
          onClose: () => { if (!busy) setModal(null) },
          onDone: handleAdded,
        })]
      } else if (modal && modal.kind === 'remove') {
        dialogs = [h(ConfirmDialog, {
          key: 'remove',
          t,
          title: t('experts.removeTitle'),
          message: t('experts.removeConfirm', { name: modal.expert.title }),
          confirmLabel: t('common.remove'),
          danger: true,
          busy: busy === 'remove:' + modal.expert.id,
          onClose: () => { if (!busy) setModal(null) },
          onConfirm: () => { void removeExpert(modal.expert) },
        })]
      }
      if (sourcesOpen) {
        dialogs.push(h(CatalogSourcesDialog, {
          key: 'expert-sources',
          t,
          kind: 'experts',
          sources: discovery.sources,
          onClose: () => setSourcesOpen(false),
          onAdd: discovery.addSource,
          onRemove: discovery.removeSource,
          showToast,
        }))
      }

      const toastEl = toast
        ? h('div', {
          className: cx('skl-toast', toast.kind === 'error' && 'skl-toast-error'),
          role: toast.kind === 'error' ? 'alert' : 'status',
        }, h(Icon, { name: toast.kind === 'error' ? 'alert-triangle' : 'circle-check' }), h('span', null, toast.message))
        : null

      return h('div', { className: 'hub-pane' },
        h('div', { className: 'skl-page' }, header, ...content),
        toastEl,
        ...dialogs)
    }

    function parseSecretRows(text, allowColon) {
      const rows = []
      for (const raw of String(text || '').split(/\r?\n/)) {
        const line = raw.trim()
        if (!line) continue
        let index = line.indexOf('=')
        if (allowColon) {
          const colon = line.indexOf(':')
          if (index < 0 || (colon >= 0 && colon < index)) index = colon
        }
        if (index <= 0) return { error: 'format' }
        const key = line.slice(0, index).trim()
        const value = line.slice(index + 1).trim()
        if (!key) return { error: 'format' }
        if (!value) return { error: 'secret' }
        rows.push({ key, value, secret: true })
      }
      return { rows }
    }

    function McpServerCard({ t, server, busy, submission, canSubmit, onToggle, onProbe, onRemove, onSubmit, onDetail }) {
      const anyBusy = Boolean(busy)
      const probing = busy === 'probe:' + server.id
      const submitting = busy === 'submit:' + server.name
      const statusLabel = submission ? submissionStatusLabel(t, submission.status) : ''
      const statusTone = submission ? submissionStatusTone(submission.status) : 'neutral'
      const checked = server.state !== 'off'
      const label = server.state === 'on'
        ? t('mcp.state.on')
        : server.state === 'off'
          ? t('mcp.state.off')
          : t('mcp.state.failed')
      const tone = server.state === 'on' ? 'success' : server.state === 'off' ? 'neutral' : 'danger'
      return h('article', {
        className: 'skl-dcard hub-card hub-server-card hub-card-clickable',
        tabIndex: 0,
        role: 'button',
        onClick: () => onDetail(server),
        onKeyDown: (event) => {
          if (event.target !== event.currentTarget) return
          if (event.key !== 'Enter' && event.key !== ' ') return
          event.preventDefault()
          onDetail(server)
        },
      },
        h('div', { className: 'skl-dchead' },
          h('span', { className: 'skl-ico skl-ico-lg skl-tint-' + tintFor(server.name) },
            h(Icon, { name: 'plug' })),
          h('div', { className: 'skl-dcname' },
            h('strong', null, server.name),
            h('div', { className: 'skl-dcmeta' },
              t(server.transport === 'stdio' ? 'mcp.transport.stdio' : 'mcp.transport.http')))),
        h('p', { className: 'skl-dcdesc' }, server.target || '—'),
        server.state === 'failed' && server.error
          ? h('p', { className: 'hub-error-text' }, server.error)
          : null,
        h('div', { className: 'skl-dcfoot' },
          h('span', { className: 'hub-card-status' },
            h('span', { className: 'skl-badge skl-badge-' + tone }, label),
            server.inherited
              ? h('span', { className: 'skl-badge skl-badge-neutral' }, t('mcp.inherited'))
              : null,
            statusLabel ? h('span', { className: 'skl-badge skl-badge-' + statusTone }, statusLabel) : null),
          h('span', { className: 'hub-card-actions' },
            h('button', {
              type: 'button',
              role: 'switch',
              'aria-checked': checked,
              'aria-label': checked
                ? t('mcp.toggleDisable', { name: server.name })
                : t('mcp.toggleEnable', { name: server.name }),
              title: checked
                ? t('mcp.toggleDisable', { name: server.name })
                : t('mcp.toggleEnable', { name: server.name }),
              className: cx('skl-switch', checked && 'on'),
              disabled: anyBusy,
              onClick: (event) => { event.stopPropagation(); onToggle(server) },
            }, h('span')),
            h('button', {
              type: 'button',
              className: 'skl-btn skl-btn-ghost skl-btn-small',
              disabled: anyBusy,
              onClick: (event) => { event.stopPropagation(); onProbe(server) },
            }, probing ? h('span', { className: 'skl-spin' }) : h(Icon, { name: 'bolt' }),
            probing ? t('mcp.testing') : t('mcp.test')),
            canSubmit
              ? h('button', {
                type: 'button',
                className: 'skl-btn skl-btn-ghost skl-btn-small',
                disabled: anyBusy,
                onClick: (event) => { event.stopPropagation(); onSubmit(server) },
              }, submitting ? h('span', { className: 'skl-spin' }) : h(Icon, { name: 'upload' }),
              submitting ? t('mcp.submitting') : t('mcp.submitMarket'))
              : null,
            server.inherited
              ? null
              : h('button', {
                type: 'button',
                className: 'skl-iconbtn skl-danger',
                disabled: anyBusy,
                'aria-label': t('mcp.removeNamed', { name: server.name }),
                title: t('mcp.removeNamed', { name: server.name }),
                onClick: (event) => { event.stopPropagation(); onRemove(server) },
              }, h(Icon, { name: 'trash' })))))
    }

    function McpDetailDialog({ t, server, submission, canSubmit, readOnlyMarket, onClose, onSubmit, onEdit }) {
      const stateLabel = server.state === 'on'
        ? t('mcp.state.on')
        : server.state === 'off'
          ? t('mcp.state.off')
          : t('mcp.state.failed')
      const stateTone = server.state === 'on' ? 'success' : server.state === 'off' ? 'neutral' : 'danger'
      const statusLabel = submission ? submissionStatusLabel(t, submission.status) : ''
      const statusTone = submission ? submissionStatusTone(submission.status) : 'neutral'
      const [tools, setTools] = useState({ status: 'loading', toolNames: [], truncated: false, serverInfo: null, message: '' })
      useEffect(() => {
        let alive = true
        setTools({ status: 'loading', toolNames: [], truncated: false, serverInfo: null, message: '' })
        api('mcp/probe', { name: server.name }).then((response) => {
          if (!alive) return
          const result = response.result || {}
          if (result.ok) {
            setTools({
              status: 'ready',
              toolNames: Array.isArray(result.toolNames) ? result.toolNames : [],
              truncated: Boolean(result.truncated),
              serverInfo: result.serverInfo || null,
              message: '',
            })
          } else {
            setTools({
              status: 'error', toolNames: [], truncated: false, serverInfo: null,
              message: result.message || t('mcp.testFailed'),
            })
          }
        }).catch((err) => {
          if (alive) {
            setTools({
              status: 'error', toolNames: [], truncated: false, serverInfo: null,
              message: errorMessage(err, t, 'mcp.error.generic'),
            })
          }
        })
        return () => { alive = false }
      }, [server.name, t])
      return h(Modal, { t, title: server.name, onClose, className: 'skl-modal-wide' },
        h('div', { className: 'hub-detail' },
          h('div', { className: 'hub-detail-head' },
            h('span', { className: 'skl-ico skl-ico-lg skl-tint-' + tintFor(server.name) },
              h(Icon, { name: 'plug' })),
            h('div', null,
              h('p', { className: 'skl-modal-desc' }, server.target || '—'),
              h('p', { className: 'skl-hint' },
                t(server.transport === 'stdio' ? 'mcp.transport.stdio' : 'mcp.transport.http')))),
          h(DetailSection, { title: t('mcp.title') },
            h(DetailRow, { label: t('mcp.detail.id') }, server.id || '—'),
            server.description
              ? h(DetailRow, { label: t('mcp.detail.description') }, server.description)
              : null,
            h(DetailRow, { label: t('mcp.detail.transport') },
              t(server.transport === 'stdio' ? 'mcp.transport.stdio' : 'mcp.transport.http')),
            h(DetailRow, { label: t('mcp.detail.target') },
              h('pre', { className: 'hub-detail-pre' }, server.target || '—')),
            h(DetailRow, { label: t('mcp.detail.state') },
              h('span', { className: 'skl-badge skl-badge-' + stateTone }, stateLabel)),
            h(DetailRow, { label: t('mcp.detail.source') },
              server.inherited ? t('mcp.inherited') : t('mcp.detail.profile')),
            server.state === 'failed' && server.error
              ? h(DetailRow, { label: t('mcp.detail.error') }, server.error)
              : null,
            h(DetailRow, { label: t('mcp.detail.submission') },
              statusLabel
                ? h('span', { className: 'skl-badge skl-badge-' + statusTone }, statusLabel)
                : h('span', { className: 'skl-hint' }, '—')),
            readOnlyMarket ? h('p', { className: 'skl-hint' }, t('mcp.marketReadOnly')) : null),
          h(DetailSection, { title: t('mcp.detail.tools') },
            tools.status === 'loading'
              ? h('p', { className: 'hub-tools-state' }, h('span', { className: 'skl-spin' }), h('span', null, t('mcp.detail.toolsLoading')))
              : tools.status === 'error'
                ? h('p', { className: 'hub-error-text' }, tools.message)
                : [
                  tools.serverInfo
                    ? h(DetailRow, { key: 'server', label: t('mcp.detail.server') },
                      (tools.serverInfo.name || '—') + (tools.serverInfo.version ? ' · ' + tools.serverInfo.version : ''))
                    : null,
                  tools.toolNames.length === 0
                    ? h('p', { key: 'empty', className: 'skl-hint' }, t('mcp.detail.noTools'))
                    : h('div', { key: 'list', className: 'hub-tool-list' },
                      tools.toolNames.map((name) => h('code', { key: name, className: 'hub-tool-item' }, name))),
                  tools.truncated
                    ? h('p', { key: 'truncated', className: 'skl-hint' }, t('mcp.detail.toolsTruncated', { count: String(tools.toolNames.length) }))
                    : null,
                ]),
          h('div', { className: 'skl-formactions hub-detail-actions' },
            typeof onEdit === 'function'
              ? h('button', {
                type: 'button', className: 'skl-btn skl-btn-ghost skl-btn-small',
                onClick: () => { onClose(); onEdit(server) },
              }, h(Icon, { name: 'pencil' }), t('mcp.edit'))
              : null,
            canSubmit && typeof onSubmit === 'function'
              ? h('button', {
                type: 'button', className: 'skl-btn skl-btn-ghost skl-btn-small',
                onClick: () => { onClose(); onSubmit(server) },
              }, h(Icon, { name: 'upload' }), t('mcp.submitMarket'))
              : null,
            h('button', {
              type: 'button', className: 'skl-btn skl-btn-ghost skl-btn-small', onClick: onClose,
            }, t('common.close')))))
    }

    function McpSubmitDialog({ t, server, submissions, onClose, onDone }) {
      const rows = Array.isArray(submissions) ? submissions : []
      const autoVersion = defaultNextSubmissionVersion('', rows)
      const [version, setVersion] = useState('')
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(false)
      const aliveRef = useRef(true)
      useEffect(() => () => { aliveRef.current = false }, [])

      async function submit(event) {
        event.preventDefault()
        if (busy) return
        const resolved = version.trim() || autoVersion
        const issue = submissionVersionError(t, resolved, rows)
        if (issue) { setError(issue); return }
        setBusy(true)
        setError('')
        try {
          const response = await api('mcp/submit', { name: server.name, version: resolved })
          if (aliveRef.current) onDone(response, server.name)
        } catch (err) {
          if (aliveRef.current) {
            setError(errorMessage(err, t, 'mcp.error.generic'))
            setBusy(false)
          }
        }
      }

      return h(Modal, { t, title: t('mcp.submitMarket'), onClose, locked: busy, className: 'skl-modal-form' },
        h('form', { className: 'hub-form', onSubmit: submit },
          h('div', { className: 'hub-form-intro' },
            h('span', { className: 'skl-ico skl-ico-lg skl-tint-brand' }, h(Icon, { name: 'upload' })),
            h('p', { className: 'skl-modal-desc' }, server.name)),
          h('label', { className: 'skl-field' },
            h('span', null, t('market.version')),
            h('input', {
              className: 'skl-input',
              value: version,
              onChange: (event) => { setVersion(event.target.value); if (error) setError('') },
              placeholder: t('market.versionPlaceholder', { version: autoVersion }),
              autoComplete: 'off',
              spellCheck: false,
            })),
          error
            ? h('div', { className: 'skl-formerror', role: 'alert' },
              h(Icon, { name: 'alert-triangle' }), h('span', null, error))
            : null,
          h('div', { className: 'skl-formactions hub-form-foot' },
            h('button', {
              type: 'button', className: 'skl-btn skl-btn-ghost', disabled: busy, onClick: onClose,
            }, t('common.cancel')),
            h('button', {
              type: 'submit', className: 'skl-btn skl-btn-primary', disabled: busy,
            }, busy ? h('span', { className: 'skl-spin' }) : h(Icon, { name: 'upload' }),
            busy ? t('mcp.submitting') : t('detail.confirmSubmit')))))
    }

    function McpTemplateDetailDialog({ t, item, exists, onClose }) {
      const transportLabel = t(item.transport === 'stdio' ? 'mcp.transport.stdio' : 'mcp.transport.http')
      const args = Array.isArray(item.args) ? item.args : []
      const envKeys = Array.isArray(item.envKeys) ? item.envKeys : []
      return h(Modal, { t, title: item.title || item.name || 'MCP', onClose, className: 'skl-modal-wide' },
        h('div', { className: 'hub-detail' },
          h('div', { className: 'hub-detail-head' },
            h('span', { className: 'skl-ico skl-ico-lg skl-tint-' + tintFor(item.name) },
              h(Icon, { name: 'plug' })),
            h('div', null,
              h('p', { className: 'skl-modal-desc' }, item.description || '—'),
              h('p', { className: 'skl-hint' }, transportLabel))),
          h(DetailSection, { title: t('mcp.templatesTitle') },
            h(DetailRow, { label: t('mcp.detail.name') }, item.name || '—'),
            h(DetailRow, { label: t('mcp.detail.category') }, item.category || '—'),
            h(DetailRow, { label: t('mcp.detail.transport') }, transportLabel),
            item.transport === 'stdio'
              ? [
                h(DetailRow, { key: 'command', label: t('mcp.detail.command') }, item.command || '—'),
                h(DetailRow, { key: 'args', label: t('mcp.detail.args') },
                  args.length ? h('pre', { className: 'hub-detail-pre' }, args.join(' ')) : '—'),
              ]
              : h(DetailRow, { label: t('mcp.detail.url') },
                h('pre', { className: 'hub-detail-pre' }, item.url || '—')),
            h(DetailRow, { label: t('mcp.detail.envKeys') },
              envKeys.length
                ? h('span', { className: 'skl-chips' }, envKeys.map((key) => h('span', { key, className: 'skl-chip' }, key)))
                : '—'),
            h(DetailRow, { label: t('mcp.detail.installation') },
              h('span', { className: 'skl-badge skl-badge-' + (exists ? 'success' : 'neutral') },
                exists ? t('mcp.exists') : t('mcp.notAdded')))),
          h('div', { className: 'skl-formactions hub-detail-actions' },
            h('button', {
              type: 'button', className: 'skl-btn skl-btn-ghost skl-btn-small', onClick: onClose,
            }, t('common.close')))))
    }

    function McpTemplateCard({ t, item, exists, available, busy, onAdd, onDetail }) {
      const needsCredentials = Array.isArray(item.envKeys) && item.envKeys.length > 0
      return h('article', {
        className: 'skl-dcard hub-card hub-card-clickable',
        tabIndex: 0,
        role: 'button',
        onClick: () => onDetail(item),
        onKeyDown: (event) => {
          if (event.target !== event.currentTarget) return
          if (event.key !== 'Enter' && event.key !== ' ') return
          event.preventDefault()
          onDetail(item)
        },
      },
        h('div', { className: 'skl-dchead' },
          h('span', { className: 'skl-ico skl-ico-lg skl-tint-' + tintFor(item.name) },
            h(Icon, { name: 'plug' })),
          h('div', { className: 'skl-dcname' },
            h('strong', null, item.title),
            h('div', { className: 'skl-dcmeta' },
              (item.category || '—') + ' · ' +
              t(item.transport === 'stdio' ? 'mcp.transport.stdio' : 'mcp.transport.http')))),
        h('p', { className: 'skl-dcdesc' }, item.description || '—'),
        h('div', { className: 'skl-dcfoot' },
          needsCredentials
            ? h('span', { className: 'skl-stats' },
              h(Icon, { name: 'shield-check' }), t('mcp.needsCredentials'))
            : h('span', { className: 'skl-stats' }, item.name || ''),
          h('span', { className: 'hub-card-actions' },
            exists
              ? h('span', { className: 'skl-own' }, h(Icon, { name: 'check' }), t('mcp.exists'))
              : h('button', {
                type: 'button',
                className: 'skl-btn skl-btn-primary skl-btn-small',
                disabled: Boolean(busy) || !available,
                onClick: (event) => { event.stopPropagation(); onAdd(item) },
              }, h(Icon, { name: 'plus' }), t('mcp.addShort')))))
    }



    function McpDialog({ t, template, revision, onClose, onDone }) {
      const initial = template || {}
      const initialTransport = initial.transport === 'stdio' ? 'stdio' : 'streamable-http'
      const [name, setName] = useState(initial.name || '')
      const [description, setDescription] = useState(initial.description || '')
      const [transport, setTransport] = useState(initialTransport)
      const [url, setUrl] = useState(initial.url || '')
      const [auth, setAuth] = useState('none')
      const [token, setToken] = useState('')
      const [headers, setHeaders] = useState([])
      const [command, setCommand] = useState(initial.command || '')
      const [argsText, setArgsText] = useState(
        Array.isArray(initial.args) ? initial.args.join('\n') : ''
      )
      const [cwd, setCwd] = useState('')
      const [envText, setEnvText] = useState(
        Array.isArray(initial.envKeys) ? initial.envKeys.map((key) => key + '=').join('\n') : ''
      )
      const [localConfirm, setLocalConfirm] = useState(false)
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(false)
      const [testing, setTesting] = useState(false)
      const [testResult, setTestResult] = useState(null)
      const aliveRef = useRef(true)

      useEffect(() => () => { aliveRef.current = false }, [])

      function markChanged() {
        setTestResult(null)
        if (error) setError('')
      }

      function buildDraft() {
        const trimmedName = name.trim()
        if (!/^[A-Za-z0-9_-]{1,32}$/.test(trimmedName)) return { error: t('mcp.error.name') }
        if (transport === 'stdio') {
          if (!command.trim()) return { error: t('mcp.error.command') }
          if (!localConfirm) return { error: t('mcp.error.localConfirm') }
          const env = parseSecretRows(envText, false)
          if (env.error === 'format') return { error: t('mcp.error.rows') }
          if (env.error === 'secret') return { error: t('mcp.error.secret') }
          return {
            draft: {
              name: trimmedName,
              description: description.trim(),
              transport: 'stdio',
              url: '',
              headers: [],
              command: command.trim(),
              args: argsText.split(/\r?\n/).map((item) => item.trim()).filter(Boolean),
              env: env.rows,
              cwd: cwd.trim(),
              auth: 'none',
              token: '',
            },
          }
        }
        let parsedUrl = null
        try {
          const candidate = new URL(url.trim())
          if (candidate.protocol === 'http:' || candidate.protocol === 'https:') parsedUrl = candidate
        } catch {
          parsedUrl = null
        }
        if (!parsedUrl) return { error: t('mcp.error.url') }
        if (auth === 'token' && !token.trim()) return { error: t('mcp.error.token') }
        const headerRows = headers
          .map((row) => ({ key: row.key.trim(), value: row.value.trim() }))
          .filter((row) => row.key !== '' || row.value !== '')
        if (headerRows.some((row) => !row.key)) return { error: t('mcp.error.rows') }
        if (headerRows.some((row) => !row.value)) return { error: t('mcp.error.secret') }
        return {
          draft: {
            name: trimmedName,
            description: description.trim(),
            transport: 'streamable-http',
            url: url.trim(),
            headers: headerRows.map((row) => ({ key: row.key, value: row.value, secret: true })),
            command: '',
            args: [],
            env: [],
            cwd: '',
            auth: auth === 'token' ? 'token' : 'none',
            token: auth === 'token' ? token : '',
          },
        }
      }

      async function runTest() {
        if (busy || testing) return
        const built = buildDraft()
        if (built.error) { setError(built.error); return }
        setError('')
        setTesting(true)
        setTestResult(null)
        try {
          const response = await api('mcp/test', { draft: built.draft })
          if (!aliveRef.current) return
          const result = response.result || {}
          if (result.ok) {
            const toolNames = Array.isArray(result.toolNames) ? result.toolNames : []
            setTestResult({
              ok: true,
              message: t('mcp.testOk', { count: String(toolNames.length) }),
              toolNames,
              truncated: Boolean(result.truncated),
              serverInfo: result.serverInfo || null,
            })
          } else {
            setTestResult({
              ok: false,
              message: result.message ? t('mcp.testFailedWith', { message: result.message }) : t('mcp.testFailed'),
              toolNames: [],
              truncated: false,
              serverInfo: null,
            })
          }
        } catch (err) {
          if (aliveRef.current) {
            setTestResult({
              ok: false,
              message: errorMessage(err, t, 'mcp.error.generic'),
              toolNames: [],
              truncated: false,
              serverInfo: null,
            })
          }
        } finally {
          if (aliveRef.current) setTesting(false)
        }
      }

      async function submit(event) {
        event.preventDefault()
        if (busy || testing) return
        setError('')
        const built = buildDraft()
        if (built.error) { setError(built.error); return }
        if (!testResult || !testResult.ok) { setError(t('mcp.error.testFirst')); return }
        const draft = built.draft
        setBusy(true)
        try {
          const response = await api('mcp/save', {
            revision,
            draft,
            localConfirmed: transport === 'stdio',
          })
          if (aliveRef.current) onDone(response, draft.name)
        } catch (err) {
          if (aliveRef.current) {
            setError(errorMessage(err, t, 'mcp.error.generic'))
            setBusy(false)
          }
        }
      }

      const section = (title, ...children) => h('section', { className: 'hub-form-section' },
        h('h3', { className: 'hub-form-title' }, title), ...children)

      const authSeg = h('div', { className: 'skl-seg', role: 'group', 'aria-label': t('mcp.field.auth') },
        [['none', t('mcp.authNone')], ['token', t('mcp.authToken')]].map(([value, label]) => h('button', {
          key: value,
          type: 'button',
          className: cx('skl-segbtn', auth === value && 'on'),
          'aria-pressed': auth === value,
          onClick: () => { setAuth(value); markChanged() },
        }, label)))

      const transportOption = (value, icon, title, desc) => h('button', {
        type: 'button',
        className: cx('hub-transport-opt', transport === value && 'on'),
        'aria-pressed': transport === value,
        onClick: () => { setTransport(value); markChanged() },
      },
      h('span', { className: 'hub-transport-ico' }, h(Icon, { name: icon })),
      h('span', { className: 'hub-transport-body' },
        h('strong', null, title),
        h('small', null, desc)))

      // HTTP fields
      const httpFields = [
        h('label', { key: 'url', className: 'skl-field' },
          h('span', null, t('mcp.field.url')),
          h('input', {
            className: 'skl-input hub-mono',
            value: url,
            onChange: (event) => { setUrl(event.target.value); markChanged() },
            placeholder: t('mcp.placeholder.url'),
            autoComplete: 'off',
            spellCheck: false,
            'data-autofocus': '',
          })),
        h('div', { key: 'auth', className: 'hub-form-field' },
          h('span', { className: 'hub-form-label' }, t('mcp.field.auth')),
          authSeg),
        auth === 'token'
          ? h('label', { key: 'token', className: 'skl-field' },
            h('span', null, t('mcp.field.token')),
            h('input', {
              className: 'skl-input hub-mono',
              type: 'password',
              value: token,
              onChange: (event) => { setToken(event.target.value); markChanged() },
              placeholder: t('mcp.placeholder.token'),
              autoComplete: 'off',
              spellCheck: false,
            }))
          : null,
        h('div', { key: 'headers', className: 'hub-form-field' },
          h('span', { className: 'hub-form-label' }, t('mcp.field.headers')),
          headers.length > 0
            ? h('div', { className: 'hub-header-rows' }, headers.map((row, index) => h('div', {
              key: 'header:' + index,
              className: 'hub-header-row',
            },
            h('input', {
              className: 'skl-input',
              value: row.key,
              placeholder: t('mcp.header.key'),
              'aria-label': t('mcp.header.key'),
              autoComplete: 'off',
              spellCheck: false,
              onChange: (event) => {
                setHeaders((current) => current.map((item, at) => at === index ? { ...item, key: event.target.value } : item))
                markChanged()
              },
            }),
            h('input', {
              className: 'skl-input hub-mono',
              value: row.value,
              placeholder: t('mcp.header.value'),
              'aria-label': t('mcp.header.value'),
              autoComplete: 'off',
              spellCheck: false,
              onChange: (event) => {
                setHeaders((current) => current.map((item, at) => at === index ? { ...item, value: event.target.value } : item))
                markChanged()
              },
            }),
            h('button', {
              type: 'button',
              className: 'skl-iconbtn skl-danger',
              'aria-label': t('mcp.header.remove'),
              title: t('mcp.header.remove'),
              onClick: () => {
                setHeaders((current) => current.filter((_, at) => at !== index))
                markChanged()
              },
            }, h(Icon, { name: 'trash' })))))
            : null,
          h('div', { className: 'hub-header-add' },
            h('button', {
              type: 'button',
              className: 'skl-btn skl-btn-ghost skl-btn-small',
              onClick: () => {
                setHeaders((current) => [...current, { key: '', value: '' }])
                markChanged()
              },
            }, h(Icon, { name: 'plus' }), t('mcp.header.add'))),
          h('span', { className: 'skl-hint' }, t('mcp.hint.headers'))),
      ]
      // Local command fields
      const stdioFields = [
        h('label', { key: 'command', className: 'skl-field' },
          h('span', null, t('mcp.field.command')),
          h('input', {
            className: 'skl-input hub-mono',
            value: command,
            onChange: (event) => { setCommand(event.target.value); markChanged() },
            placeholder: t('mcp.placeholder.command'),
            autoComplete: 'off',
            spellCheck: false,
            'data-autofocus': '',
          })),
        h('div', { key: 'args-cwd', className: 'hub-fieldrow' },
          h('label', { className: 'skl-field' },
            h('span', null, t('mcp.field.args')),
            h('textarea', {
              className: 'skl-input hub-textarea hub-mono',
              value: argsText,
              onChange: (event) => { setArgsText(event.target.value); markChanged() },
              placeholder: t('mcp.placeholder.args'),
              rows: 3,
              spellCheck: false,
            })),
          h('label', { className: 'skl-field' },
            h('span', null, t('mcp.field.cwd')),
            h('input', {
              className: 'skl-input hub-mono',
              value: cwd,
              onChange: (event) => { setCwd(event.target.value); markChanged() },
              placeholder: t('mcp.placeholder.cwd'),
              autoComplete: 'off',
              spellCheck: false,
            }))),
        h('label', { key: 'env', className: 'skl-field' },
          h('span', null, t('mcp.field.env')),
          h('textarea', {
            className: 'skl-input hub-textarea hub-mono',
            value: envText,
            onChange: (event) => { setEnvText(event.target.value); markChanged() },
            placeholder: t('mcp.placeholder.env'),
            rows: 3,
            spellCheck: false,
          }),
          h('span', { className: 'skl-hint' }, t('mcp.hint.env'))),
      ]

      const safety = transport === 'stdio'
        ? section(t('mcp.section.safety'),
          h('div', { className: 'hub-checkblock hub-checkblock-warn' },
            h('div', { className: 'hub-warnline' },
              h(Icon, { name: 'alert-triangle' }),
              h('span', null, t('mcp.localWarning'))),
            h('label', { className: 'hub-check' },
              h('input', {
                type: 'checkbox',
                checked: localConfirm,
                onChange: (event) => { setLocalConfirm(event.target.checked); markChanged() },
              }),
              h('span', null, t('mcp.localConfirm')))))
        : null

      return h(Modal, { t, title: t('mcp.addTitle'), onClose, locked: busy, className: 'skl-modal-form' },
        h('div', { className: 'hub-form-intro' },
          h('span', { className: 'skl-ico skl-ico-lg skl-tint-brand' }, h(Icon, { name: 'plug' })),
          h('div', { className: 'hub-form-introtext' },
            h('p', { className: 'skl-modal-desc' }, t('mcp.addDesc')),
            template ? h('p', { className: 'skl-hint' }, t('mcp.form.templateNote')) : null)),
        h('form', { className: 'hub-form', onSubmit: submit },
          section(t('mcp.section.basic'),
            h('label', { className: 'skl-field' },
              h('span', null, t('mcp.field.name')),
              h('input', {
                className: 'skl-input',
                value: name,
                onChange: (event) => { setName(event.target.value); markChanged() },
                placeholder: t('mcp.placeholder.name'),
                autoComplete: 'off',
                spellCheck: false,
              })),
            h('label', { className: 'skl-field' },
              h('span', null, t('mcp.field.description')),
              h('textarea', {
                className: 'skl-input hub-textarea',
                value: description,
                onChange: (event) => { setDescription(event.target.value); markChanged() },
                placeholder: t('mcp.placeholder.description'),
                rows: 2,
                spellCheck: false,
              }),
              h('span', { className: 'skl-hint' }, t('mcp.hint.description'))),
            h('div', { className: 'hub-form-field' },
              h('span', { className: 'hub-form-label' }, t('mcp.field.transport')),
              h('div', { className: 'hub-transport', role: 'group', 'aria-label': t('mcp.field.transport') },
                transportOption('streamable-http', 'world', t('mcp.transport.httpShort'), t('mcp.transport.httpDesc')),
                transportOption('stdio', 'code', t('mcp.transport.stdioShort'), t('mcp.transport.stdioDesc'))))),
          section(t('mcp.section.connection'), transport === 'stdio' ? stdioFields : httpFields),
          safety,
          error
            ? h('div', { className: 'skl-formerror', role: 'alert' },
              h(Icon, { name: 'alert-triangle' }), h('span', null, error))
            : null,
          testResult
            ? h('div', {
              className: cx('hub-testresult', testResult.ok ? 'ok' : 'fail'),
              role: testResult.ok ? 'status' : 'alert',
            },
            h(Icon, { name: testResult.ok ? 'circle-check' : 'alert-triangle' }),
            h('div', { className: 'hub-testresult-body' },
              h('span', { className: 'hub-testresult-msg' }, testResult.message),
              testResult.serverInfo
                ? h('span', { className: 'skl-hint' },
                  (testResult.serverInfo.name || '—') + (testResult.serverInfo.version ? ' · ' + testResult.serverInfo.version : ''))
                : null,
              testResult.ok && testResult.toolNames.length > 0
                ? h('div', { className: 'hub-tool-list' },
                  testResult.toolNames.map((tool) => h('code', { key: tool, className: 'hub-tool-item' }, tool)))
                : null,
              testResult.ok && testResult.truncated
                ? h('span', { className: 'skl-hint' },
                  t('mcp.detail.toolsTruncated', { count: String(testResult.toolNames.length) }))
                : null))
            : null,
          h('p', { className: 'skl-hint hub-form-note' }, t('mcp.oauthHint')),
          h('div', { className: 'skl-formactions hub-form-foot' },
            h('button', {
              type: 'button', className: 'skl-btn skl-btn-ghost', disabled: busy, onClick: onClose,
            }, t('common.cancel')),
            h('button', {
              type: 'button',
              className: 'skl-btn skl-btn-ghost',
              disabled: busy || testing,
              onClick: () => { void runTest() },
            }, testing ? h('span', { className: 'skl-spin' }) : h(Icon, { name: 'bolt' }),
            testing ? t('mcp.testing') : t('mcp.test')),
            h('button', {
              type: 'submit',
              className: 'skl-btn skl-btn-primary',
              disabled: busy || testing || !testResult || !testResult.ok || (transport === 'stdio' && !localConfirm),
            }, busy ? h('span', { className: 'skl-spin' }) : h(Icon, { name: 'plus' }),
            busy ? t('mcp.saving') : t('mcp.submit')))))
    }

    function McpImportDialog({ t, revision, onClose, onDone }) {
      const [text, setText] = useState('')
      const [preview, setPreview] = useState(null)
      const [previewLoading, setPreviewLoading] = useState(false)
      const [previewError, setPreviewError] = useState('')
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(false)
      const [localConfirm, setLocalConfirm] = useState(false)
      const aliveRef = useRef(true)

      useEffect(() => () => { aliveRef.current = false }, [])

      useEffect(() => {
        const value = text.trim()
        if (!value) {
          setPreview(null)
          setPreviewError('')
          setPreviewLoading(false)
          return undefined
        }
        let active = true
        setPreviewLoading(true)
        const timer = setTimeout(async () => {
          try {
            const response = await api('mcp/import', { text, preview: true })
            if (!active || !aliveRef.current) return
            setPreview(response)
            setPreviewError('')
          } catch (err) {
            if (!active || !aliveRef.current) return
            setPreview(null)
            setPreviewError(errorMessage(err, t, 'mcp.error.generic'))
          } finally {
            if (active && aliveRef.current) setPreviewLoading(false)
          }
        }, 350)
        return () => { active = false; clearTimeout(timer) }
      }, [text, t])

      const entries = preview && Array.isArray(preview.entries) ? preview.entries : []
      const readyCount = entries.filter((entry) => entry.status === 'ready').length
      const needsLocalConfirm = Boolean(preview && preview.needsLocalConfirm)

      async function submit(event) {
        event.preventDefault()
        if (busy || previewLoading) return
        if (readyCount === 0) {
          setError(t('mcp.importNothing'))
          return
        }
        if (needsLocalConfirm && !localConfirm) {
          setError(t('mcp.error.localConfirm'))
          return
        }
        setBusy(true)
        setError('')
        try {
          const response = await api('mcp/import', {
            text,
            revision,
            localConfirmed: localConfirm,
          })
          if (aliveRef.current) onDone(response)
        } catch (err) {
          if (aliveRef.current) {
            setError(errorMessage(err, t, 'mcp.error.generic'))
            setBusy(false)
          }
        }
      }

      function statusLabel(status) {
        if (status === 'ready') return t('mcp.importReady')
        if (status === 'exists') return t('mcp.importExists')
        return t('mcp.importInvalid')
      }

      return h(Modal, { t, title: t('mcp.importTitle'), onClose, locked: busy, className: 'skl-modal-wide' },
        h('p', { className: 'skl-modal-desc' }, t('mcp.importDesc')),
        h('form', { className: 'hub-form', onSubmit: submit },
          h('div', { className: 'skl-field' },
            h('div', { className: 'hub-import-headrow' },
              h('span', { className: 'hub-form-label' }, t('mcp.importField')),
              h('button', {
                type: 'button',
                className: 'skl-btn skl-btn-ghost skl-btn-small',
                onClick: () => {
                  setText(t('mcp.importPlaceholder'))
                  setLocalConfirm(false)
                  if (error) setError('')
                },
              }, h(Icon, { name: 'file' }), t('mcp.importExample'))),
            h('textarea', {
              className: 'skl-input hub-textarea hub-import-textarea',
              value: text,
              onChange: (event) => {
                setText(event.target.value)
                setLocalConfirm(false)
                if (error) setError('')
              },
              placeholder: t('mcp.importPlaceholder'),
              'aria-label': t('mcp.importField'),
              rows: 10,
              spellCheck: false,
              'data-autofocus': '',
            }),
            h('span', { className: 'skl-hint' }, t('mcp.importHint'))),
          previewLoading
            ? h('p', { className: 'skl-hint' }, h('span', { className: 'skl-spin' }), ' ', t('mcp.importParsing'))
            : null,
          previewError
            ? h('div', { className: 'skl-formerror', role: 'alert' },
              h(Icon, { name: 'alert-triangle' }), h('span', null, previewError))
            : null,
          preview && !previewError && !previewLoading
            ? (entries.length
              ? h('div', { className: 'hub-import-list' }, entries.map((entry, index) => h('div', {
                key: (entry.name || 'entry') + ':' + index,
                className: 'hub-import-item',
              },
              h('div', { className: 'hub-import-head' },
                h('strong', null, entry.name || t('mcp.importUnnamed')),
                h('span', {
                  className: 'skl-badge skl-badge-' + (entry.status === 'ready' ? 'success' : entry.status === 'exists' ? 'neutral' : 'danger'),
                }, statusLabel(entry.status))),
              entry.target ? h('code', { className: 'hub-import-target' }, entry.target) : null,
              entry.error ? h('p', { className: 'hub-error-text' }, entry.error) : null)))
              : h('p', { className: 'skl-hint' }, t('mcp.importEmpty')))
            : null,
          needsLocalConfirm
            ? h('div', { className: 'hub-checkblock' },
              h('p', { className: 'skl-hint' }, t('mcp.localWarning')),
              h('label', { className: 'hub-check' },
                h('input', {
                  type: 'checkbox',
                  checked: localConfirm,
                  onChange: (event) => { setLocalConfirm(event.target.checked); if (error) setError('') },
                }),
                h('span', null, t('mcp.localConfirm'))))
            : null,
          error
            ? h('div', { className: 'skl-formerror', role: 'alert' },
              h(Icon, { name: 'alert-triangle' }), h('span', null, error))
            : null,
          h('div', { className: 'skl-formactions' },
            h('button', {
              type: 'button', className: 'skl-btn skl-btn-ghost', disabled: busy, onClick: onClose,
            }, t('common.cancel')),
            h('button', {
              type: 'submit',
              className: 'skl-btn skl-btn-primary',
              disabled: busy || previewLoading || !preview || readyCount === 0 || (needsLocalConfirm && !localConfirm),
            }, busy ? h('span', { className: 'skl-spin' }) : h(Icon, { name: 'upload' }),
            busy ? t('mcp.importing') : t('mcp.importSubmit', { count: String(readyCount) })))))
    }

    function useCatalogDiscovery(kind, t) {
      const base = kind === 'experts' ? 'experts' : 'mcp'
      const [sources, setSources] = useState([])
      const [sourcesStatus, setSourcesStatus] = useState('loading')
      const [sourcesError, setSourcesError] = useState('')
      const [activeSourceId, setActiveSourceId] = useState('')
      const [discover, setDiscover] = useState({
        status: 'idle', sourceId: '', entries: [], error: '', skipped: 0,
      })
      const aliveRef = useRef(true)
      const discoverReq = useRef(0)

      useEffect(() => {
        aliveRef.current = true
        return () => { aliveRef.current = false }
      }, [])

      const applySources = useCallback((response, preferredId) => {
        const list = Array.isArray(response && response.sources) ? response.sources : []
        setSources(list)
        setSourcesStatus('ready')
        setSourcesError('')
        setActiveSourceId((current) => {
          const wanted = preferredId || current
          if (wanted && list.some((item) => item.id === wanted)) return wanted
          return list.length ? list[0].id : ''
        })
        return list
      }, [])

      const loadSources = useCallback(async () => {
        setSourcesStatus('loading')
        setSourcesError('')
        try {
          const response = await api(base + '/sources')
          if (!aliveRef.current) return []
          return applySources(response)
        } catch (err) {
          if (!aliveRef.current) return []
          setSourcesStatus('error')
          setSourcesError(errorMessage(err, t, 'error.generic'))
          return []
        }
      }, [applySources, base, t])

      const loadDiscover = useCallback(async (sourceId, refresh) => {
        if (!sourceId) return
        const requestId = ++discoverReq.current
        setDiscover({ status: 'loading', sourceId, entries: [], error: '', skipped: 0 })
        try {
          const response = await api(base + '/discover', {
            id: sourceId,
            refresh: Boolean(refresh),
          })
          if (!aliveRef.current || requestId !== discoverReq.current) return
          if (Array.isArray(response.sources)) applySources(response, sourceId)
          setDiscover({
            status: response.error ? 'error' : 'ready',
            sourceId,
            entries: Array.isArray(response.entries) ? response.entries : [],
            error: response.error || '',
            skipped: Number(response.skipped) || 0,
          })
        } catch (err) {
          if (!aliveRef.current || requestId !== discoverReq.current) return
          setDiscover({
            status: 'error',
            sourceId,
            entries: [],
            error: errorMessage(err, t, 'error.generic'),
            skipped: 0,
          })
        }
      }, [applySources, base, t])

      useEffect(() => {
        void loadSources()
      }, [loadSources])

      useEffect(() => {
        if (!activeSourceId) return
        if (discover.sourceId === activeSourceId && discover.status !== 'idle') return
        void loadDiscover(activeSourceId, false)
      }, [activeSourceId, discover.sourceId, discover.status, loadDiscover])

      const addSource = useCallback(async (input) => {
        const response = await api(base + '/sources/add', input)
        if (!aliveRef.current) return response
        discoverReq.current += 1
        applySources(response, response.sourceId)
        setDiscover({
          status: response.error ? 'error' : 'ready',
          sourceId: response.sourceId || '',
          entries: Array.isArray(response.entries) ? response.entries : [],
          error: response.error || '',
          skipped: Number(response.skipped) || 0,
        })
        return response
      }, [applySources, base])

      const removeSource = useCallback(async (id) => {
        const response = await api(base + '/sources/remove', { id })
        if (!aliveRef.current) return response
        discoverReq.current += 1
        applySources(response, id === activeSourceId ? '' : activeSourceId)
        if (id === activeSourceId) {
          setDiscover({ status: 'idle', sourceId: '', entries: [], error: '', skipped: 0 })
        }
        return response
      }, [activeSourceId, applySources, base])

      const selectSource = useCallback((id) => {
        if (!id || id === activeSourceId) return
        setActiveSourceId(id)
      }, [activeSourceId])

      return {
        sources, sourcesStatus, sourcesError, activeSourceId, discover,
        loadSources, loadDiscover, addSource, removeSource, selectSource,
      }
    }

    function CatalogSourcesDialog({ t, kind, sources, onClose, onAdd, onRemove, showToast }) {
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
          const response = await onAdd({ url, path, ref })
          if (!aliveRef.current) return
          setUrl('')
          setPath('')
          setRef('')
          if (response && response.error) showToast(response.error, 'error')
          else showToast(t('toast.sourceAdded'))
        } catch (err) {
          if (aliveRef.current) setError(errorMessage(err, t, 'error.add'))
        } finally {
          if (aliveRef.current) setBusy(false)
        }
      }

      async function remove(source) {
        if (removingId) return
        setRemovingId(source.id)
        try {
          await onRemove(source.id)
          if (aliveRef.current) showToast(t('toast.sourceRemoved'))
        } catch (err) {
          if (aliveRef.current) showToast(errorMessage(err, t, 'error.remove'), 'error')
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
          source.configured === true
            ? h('span', { className: 'skl-hint' }, t('sources.configured'))
            : confirmId === source.id
              ? h('span', { className: 'skl-confirm-acts' },
                h('button', {
                  type: 'button', className: 'skl-btn skl-btn-ghost skl-btn-small',
                  onClick: () => setConfirmId(null),
                }, t('common.cancel')),
                h('button', {
                  type: 'button', className: 'skl-btn skl-btn-danger skl-btn-small',
                  disabled: removingId === source.id,
                  onClick: () => { void remove(source) },
                }, removingId === source.id ? h('span', { className: 'skl-spin' }) : t('common.remove')))
              : h('button', {
                type: 'button',
                className: 'skl-iconbtn skl-danger',
                'aria-label': t('sources.remove', { name: source.title || source.display }),
                title: t('sources.remove', { name: source.title || source.display }),
                onClick: () => setConfirmId(source.id),
              }, h(Icon, { name: 'trash' }))))
        : h('div', { className: 'skl-empty' }, h(Icon, { name: 'world' }), h('span', null, t('sources.none')))

      return h(Modal, {
        t,
        title: t('sources.title'),
        onClose,
        className: 'skl-srcmodal',
        locked: busy || Boolean(removingId),
      },
        h('p', { className: 'skl-modal-desc' }, t('catalog.sources.description.' + kind)),
        h('div', { className: 'skl-srclabel' }, t('sources.listLabel')),
        h('div', { className: 'skl-srclist' }, list),
        h('form', { className: 'skl-srcadd', onSubmit: submit },
          h('div', { className: 'skl-srcadd-title' }, t('sources.addTitle')),
          h('label', { className: 'skl-field' },
            h('span', null, t('sources.addressLabel')),
            h('input', {
              className: 'skl-input',
              value: url,
              onChange: (event) => setUrl(event.target.value),
              placeholder: t('catalog.sources.addressPlaceholder.' + kind),
              autoComplete: 'off',
              spellCheck: false,
              'data-autofocus': '',
            })),
          h('div', { className: 'skl-fieldrow' },
            h('label', { className: 'skl-field' },
              h('span', null, t('sources.pathLabel')),
              h('input', {
                className: 'skl-input',
                value: path,
                onChange: (event) => setPath(event.target.value),
                placeholder: t('sources.pathPlaceholder'),
                autoComplete: 'off',
                spellCheck: false,
              })),
            h('label', { className: 'skl-field' },
              h('span', null, t('sources.refLabel')),
              h('input', {
                className: 'skl-input',
                value: ref,
                onChange: (event) => setRef(event.target.value),
                placeholder: t('sources.refPlaceholder'),
                autoComplete: 'off',
                spellCheck: false,
              }))),
          error
            ? h('div', { className: 'skl-formerror', role: 'alert' },
              h(Icon, { name: 'alert-triangle' }), h('span', null, error))
            : null,
          h('p', { className: 'skl-hint' }, t('catalog.sources.hint.' + kind)),
          h('div', { className: 'skl-srcadd-actions' },
            h('button', {
              type: 'submit', className: 'skl-btn skl-btn-primary', disabled: busy || !url.trim(),
            }, busy ? h('span', { className: 'skl-spin' }) : h(Icon, { name: 'plus' }),
            busy ? t('sources.adding') : t('sources.add')))),
        h('p', { className: 'skl-trustnote' },
          h(Icon, { name: 'shield-check' }), h('span', null, t('catalog.sources.trust.' + kind))))
    }

    function CatalogDiscoverEmpty({ t, kind, onAdd, onManage }) {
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
        try {
          const message = await onAdd(url.trim())
          if (message && aliveRef.current) {
            setError(message)
            setBusy(false)
          }
        } catch (err) {
          if (aliveRef.current) {
            setError(errorMessage(err, t, 'error.add'))
            setBusy(false)
          }
        }
      }

      return h('div', { className: 'skl-discover-empty' },
        h('div', { className: 'skl-emptycard' },
          h('span', { className: 'skl-emptyico' }, h(Icon, { name: 'world' })),
          h('h2', null, t('catalog.discover.emptyTitle.' + kind)),
          h('p', null, t('catalog.discover.emptyDescription.' + kind)),
          h('form', { className: 'skl-addrform', onSubmit: submit },
            h('label', { className: 'skl-addrfield' },
              h(Icon, { name: 'link' }),
              h('input', {
                value: url,
                onChange: (event) => { setUrl(event.target.value); if (error) setError('') },
                placeholder: t('catalog.discover.addressPlaceholder.' + kind),
                'aria-label': t('catalog.discover.addressLabel.' + kind),
                autoComplete: 'off',
                spellCheck: false,
              })),
            h('button', {
              type: 'submit', className: 'skl-btn skl-btn-primary', disabled: busy || !url.trim(),
            }, busy ? h('span', { className: 'skl-spin' }) : h(Icon, { name: 'world' }),
            busy ? t('discover.loading') : t('catalog.discover.addButton'))),
          error ? h('p', { className: 'skl-addrerr', role: 'alert' }, error) : null,
          h('p', { className: 'skl-hint', style: { marginTop: 12 } }, t('catalog.discover.formatHint.' + kind)),
          h('p', { className: 'skl-trust', style: { marginTop: 8 } },
            h(Icon, { name: 'shield-check' }),
            h('span', null, t('catalog.discover.trust.' + kind))),
          h('div', { className: 'skl-empty-actions' },
            h('button', {
              type: 'button', className: 'skl-btn skl-btn-ghost skl-btn-small', onClick: onManage,
            }, h(Icon, { name: 'link' }), t('discover.manage')))))
    }

    function ExpertDiscoveryCard({ t, entry, installed, available, busy, onInstall, onDetail }) {
      const installing = busy === 'discover:' + entry.entryId
      const anyBusy = Boolean(busy)
      const caps = expertCapabilitySummary(t, entry)
      return h('article', {
        className: 'skl-dcard hub-card hub-card-clickable',
        tabIndex: 0,
        role: 'button',
        onClick: () => onDetail(entry),
        onKeyDown: (event) => {
          if (event.target !== event.currentTarget) return
          if (event.key !== 'Enter' && event.key !== ' ') return
          event.preventDefault()
          onDetail(entry)
        },
      },
        h('div', { className: 'skl-dchead' },
          h('span', { className: 'skl-ico skl-ico-lg skl-tint-' + (entry.tint || 'brand') },
            h(Icon, { name: entry.icon || 'user' })),
          h('div', { className: 'skl-dcname' },
            h('strong', null, entry.title),
            h('div', { className: 'skl-dcmeta' }, entry.category || '—'))),
        h('p', { className: 'skl-dcdesc' }, entry.description || '—'),
        caps.length
          ? h('p', { className: 'skl-hint' }, caps.join(' · '))
          : null,
        h('div', { className: 'skl-dcfoot' },
          installed
            ? h('span', { className: 'skl-own' }, h(Icon, { name: 'check' }), t('experts.installedBadge'))
            : h('span', { className: 'skl-stats' }, h(Icon, { name: 'user' }), entry.category || '—'),
          h('span', { className: 'hub-card-actions' },
            installed
              ? null
              : h('button', {
                type: 'button',
                className: 'skl-btn skl-btn-primary skl-btn-small',
                disabled: anyBusy || !available,
                onClick: (event) => { event.stopPropagation(); onInstall(entry) },
              }, installing ? h('span', { className: 'skl-spin' }) : h(Icon, { name: 'plus' }),
              installing ? t('experts.adding') : t('experts.addShort')))))
    }

    function CatalogDiscoveryPane({ t, kind, discovery, onOpenSources, renderItem }) {
      const [query, setQuery] = useState('')
      const activeSource = discovery.sources.find((item) => item.id === discovery.activeSourceId)
        || discovery.sources[0]
      const sourceId = activeSource ? activeSource.id : ''

      useEffect(() => {
        setQuery('')
      }, [sourceId])

      async function quickAdd(url) {
        try {
          const response = await discovery.addSource({ url })
          return response && response.error ? response.error : ''
        } catch (err) {
          return errorMessage(err, t, 'error.add')
        }
      }

      if (discovery.sourcesStatus === 'loading' && !discovery.sources.length) {
        return h('div', { className: 'skl-center' },
          h('span', { className: 'skl-spin' }), t('catalog.discover.loadingSources'))
      }
      if (discovery.sourcesStatus === 'error' && !discovery.sources.length) {
        return h('div', { className: 'skl-center' },
          h(Icon, { name: 'alert-triangle' }),
          h('span', null, t('hub.loadError', { message: discovery.sourcesError })),
          h('div', { className: 'skl-empty-actions' },
            h('button', {
              type: 'button',
              className: 'skl-btn skl-btn-ghost',
              onClick: () => { void discovery.loadSources() },
            }, h(Icon, { name: 'refresh' }), t('common.retry'))))
      }
      if (!discovery.sources.length) {
        return h(CatalogDiscoverEmpty, {
          t, kind, onAdd: quickAdd, onManage: onOpenSources,
        })
      }
      if (!activeSource) {
        return h('div', { className: 'skl-center' },
          h('span', { className: 'skl-spin' }), t('catalog.discover.loadingSources'))
      }

      const current = discovery.discover.sourceId === activeSource.id
        ? discovery.discover
        : { status: 'idle', sourceId: activeSource.id, entries: [], error: '', skipped: 0 }
      const queryText = query.trim()
      const entries = current.entries.filter((entry) => matchesQuery([
        entry.title, entry.description, entry.category, entry.name, entry.entryId, entry.id,
        entry.command, entry.url, entry.args, entry.envKeys, entry.prompt,
      ], queryText))

      const stateView = current.status === 'loading' || current.status === 'idle'
        ? h('div', { className: 'skl-center', key: 'loading' },
          h('span', { className: 'skl-spin' }), t('discover.loading'))
        : current.status === 'error'
          ? h('div', { className: 'skl-center', key: 'error' },
            h(Icon, { name: 'alert-triangle' }),
            h('span', null, t('hub.loadError', { message: current.error || t('discover.indexError') })),
            h('div', { className: 'skl-empty-actions' },
              h('button', {
                type: 'button',
                className: 'skl-btn skl-btn-ghost',
                onClick: () => { void discovery.loadDiscover(activeSource.id, true) },
              }, h(Icon, { name: 'refresh' }), t('discover.retry'))))
          : current.entries.length === 0
            ? h('div', { className: 'skl-empty', key: 'empty' },
              h(Icon, { name: 'world' }),
              h('span', { className: 'skl-empty-title' }, t('catalog.discover.emptyIndex.' + kind)),
              h('span', null, t('catalog.discover.formatHint.' + kind)))
            : entries.length === 0
              ? h('div', { className: 'skl-empty', key: 'nomatch' },
                h(Icon, { name: 'search' }),
                h('span', { className: 'skl-empty-title' }, t('catalog.discover.noMatches')))
              : h('div', { className: 'hub-grid', key: 'grid' }, entries.map(renderItem))

      return h(React.Fragment, null,
        h('div', { className: 'skl-sourcebar', key: 'sourcebar' },
          h(SourceMenu, {
            t,
            activeSource,
            sources: discovery.sources,
            onSelect: discovery.selectSource,
            onManage: onOpenSources,
          }),
          h('div', { className: 'skl-srcbar-acts' },
            h('button', {
              type: 'button',
              className: 'skl-btn skl-btn-ghost skl-btn-small',
              disabled: current.status === 'loading',
              onClick: () => { void discovery.loadDiscover(activeSource.id, true) },
            }, h(Icon, { name: 'refresh' }), t('discover.refresh')),
            h('button', {
              type: 'button',
              className: 'skl-btn skl-btn-ghost skl-btn-small',
              onClick: onOpenSources,
            }, h(Icon, { name: 'plus' }), t('discover.addSource')))),
        h('div', { className: 'hub-toolbar', key: 'toolbar' },
          h('label', { className: 'skl-search hub-search' },
            h(Icon, { name: 'search' }),
            h('input', {
              type: 'search',
              value: query,
              onChange: (event) => setQuery(event.target.value),
              placeholder: t('catalog.discover.search'),
              'aria-label': t('catalog.discover.search'),
              autoComplete: 'off',
              spellCheck: false,
            }))),
        stateView,
        current.skipped > 0 && current.status === 'ready'
          ? h('p', { className: 'skl-hint', key: 'skipped', style: { marginTop: 8 } },
            t('catalog.discover.skipped', { count: current.skipped }))
          : null,
        h('p', { className: 'skl-trust', key: 'trust', style: { marginTop: 12 } },
          h(Icon, { name: 'shield-check' }),
          h('span', null, t('catalog.discover.trust.' + kind))))
    }

    function McpPage(props) {
      const t = props.t
      const focus = props.focus
      const openConnectors = props.openConnectors
      const [state, setState] = useState({
        status: 'loading', available: false, servers: [], catalog: [], revision: '',
      })
      const [loadError, setLoadError] = useState('')
      const [query, setQuery] = useState('')
      const [installedOnly, setInstalledOnly] = useState(false)
      const [toast, setToast] = useState(null)
      const [modal, setModal] = useState(null)
      const [busy, setBusy] = useState(null)
      const [refreshing, setRefreshing] = useState(false)
      const [subtab, setSubtab] = useState('recommend')
      const [sourcesOpen, setSourcesOpen] = useState(false)
      const [submissions, setSubmissions] = useState({ available: false, signedIn: false, rows: [] })
      const discovery = useCatalogDiscovery('mcp', t)
      const mountedRef = useRef(true)
      const appliedFocus = useRef(0)

      const refreshSubmissions = useCallback(async () => {
        try {
          const response = await api('mcp/submission-status', {})
          if (!mountedRef.current) return
          setSubmissions({
            available: response.available === true,
            signedIn: response.signedIn === true,
            rows: Array.isArray(response.rows) ? response.rows : [],
          })
        } catch {
          // Submission status is optional.
        }
      }, [])

      const showToast = useCallback((message, kind) => {
        setToast({ message, kind: kind === 'error' ? 'error' : 'ok' })
      }, [])

      useEffect(() => {
        if (!toast) return undefined
        const timer = setTimeout(() => setToast(null), 3200)
        return () => clearTimeout(timer)
      }, [toast])

      const applyResponse = useCallback((response) => {
        setState({
          status: 'ready',
          available: response.available === true,
          servers: Array.isArray(response.servers) ? response.servers : [],
          catalog: Array.isArray(response.catalog) ? response.catalog : [],
          revision: typeof response.revision === 'string' ? response.revision : '',
        })
      }, [])

      const loadState = useCallback(async (silent) => {
        if (!silent) setState((current) => ({ ...current, status: 'loading' }))
        setLoadError('')
        try {
          const response = await api('mcp/list')
          if (!mountedRef.current) return
          applyResponse(response)
        } catch (err) {
          if (!mountedRef.current) return
          const message = errorMessage(err, t, 'error.generic')
          if (silent) showToast(message, 'error')
          else {
            setState((current) => ({ ...current, status: 'error' }))
            setLoadError(message)
          }
        }
      }, [applyResponse, showToast, t])

      useEffect(() => {
        mountedRef.current = true
        void loadState(false)
        void refreshSubmissions()
        return () => { mountedRef.current = false }
      }, [loadState, refreshSubmissions])

      useEffect(() => {
        if (!focus || !focus.name || state.status !== 'ready') return
        if (appliedFocus.current === focus.seq) return
        appliedFocus.current = focus.seq
        setSubtab('recommend')
        setInstalledOnly(false)
        setQuery('')
        const wanted = String(focus.name).toLowerCase()
        const target = state.servers.find((server) => String(server.name).toLowerCase() === wanted)
        if (target) setModal({ kind: 'detail', server: target })
        else setQuery(focus.name)
      }, [focus, state.status, state.servers])

      function handleSubmitted(response, name) {
        if (!mountedRef.current) return
        setModal(null)
        showToast(t('mcp.submitted', { name: (response.submission && response.submission.name) || name }))
        void refreshSubmissions()
      }

      async function refresh() {
        if (refreshing || busy) return
        setRefreshing(true)
        try {
          await loadState(true)
        } finally {
          if (mountedRef.current) setRefreshing(false)
        }
      }

      async function toggleServer(server, enabled, confirmed) {
        if (busy) return
        setBusy('toggle:' + server.id)
        try {
          const response = await api('mcp/toggle', {
            id: server.id,
            enabled,
            revision: state.revision,
            localConfirmed: Boolean(confirmed),
          })
          if (!mountedRef.current) return
          applyResponse(response)
          setModal(null)
          showToast(t(enabled ? 'mcp.toastEnabled' : 'mcp.toastDisabled', { name: server.name }))
        } catch (err) {
          if (!mountedRef.current) return
          setModal(null)
          showToast(errorMessage(err, t, 'mcp.error.generic'), 'error')
          void loadState(true)
        } finally {
          if (mountedRef.current) setBusy(null)
        }
      }

      function requestToggle(server) {
        if (busy) return
        const enabled = server.state === 'off'
        if (enabled && server.transport === 'stdio') {
          setModal({ kind: 'toggle', server })
          return
        }
        void toggleServer(server, enabled, false)
      }

      async function removeServer(server) {
        if (busy) return
        setBusy('remove:' + server.id)
        try {
          const response = await api('mcp/remove', {
            id: server.id,
            revision: state.revision,
          })
          if (!mountedRef.current) return
          applyResponse(response)
          setModal(null)
          showToast(t('mcp.toastRemoved', { name: server.name }))
        } catch (err) {
          if (!mountedRef.current) return
          setModal(null)
          showToast(errorMessage(err, t, 'mcp.error.generic'), 'error')
          void loadState(true)
        } finally {
          if (mountedRef.current) setBusy(null)
        }
      }

      async function probeServer(server) {
        if (busy) return
        setBusy('probe:' + server.id)
        try {
          const response = await api('mcp/probe', { name: server.name })
          if (!mountedRef.current) return
          const result = response.result || {}
          if (result.ok) {
            const count = Array.isArray(result.toolNames) ? result.toolNames.length : 0
            showToast(t('mcp.testOk', { count }))
          } else if (result.message) {
            showToast(t('mcp.testFailedWith', { message: result.message }), 'error')
          } else {
            showToast(t('mcp.testFailed'), 'error')
          }
        } catch (err) {
          if (mountedRef.current) showToast(errorMessage(err, t, 'mcp.error.generic'), 'error')
        } finally {
          if (mountedRef.current) setBusy(null)
        }
      }

      function handleAdded(response, name) {
        if (!mountedRef.current) return
        applyResponse(response)
        setModal(null)
        showToast(t('mcp.toastAdded', { name }))
      }

      function handleImported(response) {
        if (!mountedRef.current) return
        applyResponse(response)
        setModal(null)
        const imported = Array.isArray(response.imported) ? response.imported : []
        const failed = Array.isArray(response.failed) ? response.failed : []
        if (failed.length > 0) {
          const first = failed[0] && failed[0].error ? failed[0].error : ''
          showToast(t('mcp.importPartial', {
            imported: String(imported.length),
            failed: String(failed.length),
            message: first,
          }), 'error')
        } else if (imported.length > 0) {
          showToast(t('mcp.imported', { count: String(imported.length) }))
        } else {
          showToast(t('mcp.importNothing'), 'error')
        }
      }

      function openDiscovery() {
        setSubtab('discover')
        if (discovery.activeSourceId) void discovery.loadDiscover(discovery.activeSourceId, false)
        else if (discovery.sourcesStatus !== 'loading') void discovery.loadSources()
      }

      const header = h('header', { className: 'skl-head' },
        h('div', { className: 'skl-headtext' },
          h('h1', null, t('mcp.title')),
          h('p', { className: 'skl-sub' }, t('mcp.subtitle'))),
        state.status === 'ready'
          ? h('div', { className: 'skl-headacts' },
            h('button', {
              type: 'button',
              className: cx('skl-btn', 'skl-btn-ghost', installedOnly && 'hub-on'),
              'aria-pressed': installedOnly,
              disabled: !state.available,
              onClick: () => { setSubtab('recommend'); setInstalledOnly((value) => !value) },
            }, h(Icon, { name: 'plug' }), t('mcp.installedCount', { count: state.servers.length })),
            h('button', {
              type: 'button',
              className: 'skl-btn skl-btn-ghost',
              disabled: !state.available || Boolean(busy),
              onClick: () => setModal({ kind: 'import' }),
            }, h(Icon, { name: 'upload' }), t('mcp.import')),
            h('button', {
              type: 'button',
              className: 'skl-btn skl-btn-primary',
              disabled: !state.available || Boolean(busy),
              onClick: () => setModal({ kind: 'add', template: null }),
            }, h(Icon, { name: 'plus' }), t('mcp.add')))
          : null)

      const content = []
      let dialogs = []
      if (state.status === 'loading') {
        content.push(h('div', { key: 'loading', className: 'skl-center' },
          h('span', { className: 'skl-spin' }), t('hub.loading')))
      } else if (state.status === 'error') {
        content.push(h('div', { key: 'error', className: 'skl-center' },
          h(Icon, { name: 'alert-triangle' }),
          h('span', null, t('hub.loadError', { message: loadError })),
          h('div', { className: 'skl-empty-actions' },
            h('button', {
              type: 'button', className: 'skl-btn skl-btn-ghost', onClick: () => { void loadState(false) },
            }, h(Icon, { name: 'refresh' }), t('common.retry')))))
      } else if (!state.available) {
        content.push(h('div', { key: 'unavailable', className: 'skl-empty' },
          h(Icon, { name: 'plug' }),
          h('span', { className: 'skl-empty-title' }, t('mcp.title')),
          h('span', null, t('mcp.unavailable'))))
      } else {
        content.push(h('div', { key: 'subtabs', className: 'skl-tabsbar' },
          h('div', { className: 'skl-tabs', role: 'tablist', 'aria-label': t('catalog.tab.label') },
            h('button', {
              type: 'button',
              role: 'tab',
              id: 'mcp-tab-recommend',
              'aria-controls': 'mcp-panel-recommend',
              'aria-selected': subtab === 'recommend',
              className: cx('skl-tab', subtab === 'recommend' && 'on'),
              onClick: () => setSubtab('recommend'),
            }, t('catalog.tab.recommend'), h('span', { className: 'skl-tabcount' }, String(state.servers.length))),
            h('button', {
              type: 'button',
              role: 'tab',
              id: 'mcp-tab-discover',
              'aria-controls': 'mcp-panel-discover',
              'aria-selected': subtab === 'discover',
              className: cx('skl-tab', subtab === 'discover' && 'on'),
              onClick: openDiscovery,
            }, t('catalog.tab.discover'),
            discovery.sources.length
              ? h('span', { className: 'skl-tabcount' }, String(discovery.sources.length))
              : null))))
        if (subtab === 'recommend') {
          const recommend = []
          recommend.push(h('div', { key: 'toolbar', className: 'hub-toolbar' },
            h('label', { className: 'skl-search hub-search' },
              h(Icon, { name: 'search' }),
              h('input', {
                type: 'search',
                value: query,
                onChange: (event) => setQuery(event.target.value),
                placeholder: t('mcp.search'),
                'aria-label': t('mcp.searchLabel'),
                autoComplete: 'off',
                spellCheck: false,
              })),
            h('button', {
              type: 'button',
              className: 'skl-btn skl-btn-ghost skl-btn-small',
              disabled: refreshing || Boolean(busy),
              onClick: () => { void refresh() },
            }, refreshing ? h('span', { className: 'skl-spin' }) : h(Icon, { name: 'refresh' }), t('mcp.refresh'))))

          recommend.push(h('p', { key: 'connectors-hint', className: 'skl-hint' }, t('mcp.connectorsHint')))

          const queryText = query.trim()
          const servers = state.servers.filter((server) => matchesQuery([
            server.name, server.target, server.transport, server.error, server.state,
          ], queryText))
          const catalog = state.catalog.filter((item) => matchesQuery([
            item.title, item.description, item.category, item.name, item.transport,
            item.command, item.args, item.envKeys,
          ], queryText))
          const serverGrid = (items) => h('div', { className: 'hub-grid' }, items.map((server) => {
            const packageName = '@mcp/' + server.name
            const rows = packageSubmissionRows(submissions.rows, packageName)
            const mutable = !server.inherited || rows.length > 0
            return h(McpServerCard, {
              key: server.id,
              t,
              server,
              busy,
              submission: rows[0],
              canSubmit: submissions.available && submissions.signedIn && mutable,
              onToggle: requestToggle,
              onProbe: (value) => { void probeServer(value) },
              onRemove: (value) => setModal({ kind: 'remove', server: value }),
              onSubmit: (value) => setModal({ kind: 'submit', server: value }),
              onDetail: (value) => setModal({ kind: 'detail', server: value }),
            })
          }))
          const templateGrid = (items) => h('div', { className: 'hub-grid' }, items.map((item) => h(McpTemplateCard, {
            key: item.id,
            t,
            item,
            exists: state.servers.some((server) => server.name.toLowerCase() === String(item.name || '').toLowerCase()),
            available: state.available,
            busy,
            onAdd: (value) => setModal({ kind: 'add', template: value }),
            onDetail: (value) => setModal({ kind: 'templateDetail', item: value }),
          })))
          if (installedOnly) {
            if (servers.length) {
              recommend.push(h('section', { key: 'servers', className: 'hub-section' },
                h('h2', { className: 'hub-section-title' }, t('mcp.serversTitle')),
                serverGrid(servers)))
            } else {
              recommend.push(h('div', { key: 'empty', className: 'skl-empty' },
                h(Icon, { name: state.servers.length ? 'search' : 'plug' }),
                h('span', { className: 'skl-empty-title' },
                  state.servers.length ? t('mcp.nomatch') : t('mcp.none'))))
            }
          } else {
            let sections = 0
            if (servers.length) {
              sections += 1
              recommend.push(h('section', { key: 'servers', className: 'hub-section' },
                h('h2', { className: 'hub-section-title' }, t('mcp.serversTitle')),
                serverGrid(servers)))
            }
            if (catalog.length) {
              sections += 1
              recommend.push(h('section', { key: 'templates', className: 'hub-section' },
                h('h2', { className: 'hub-section-title' }, t('mcp.templatesTitle')),
                h('div', { className: 'hub-section-hint' },
                  h('p', { className: 'skl-hint' }, t('mcp.templatesHint')),
                  h('p', { className: 'skl-hint' }, t('mcp.templatesHintCredentials'))),
                templateGrid(catalog)))
            }
            if (sections === 0) {
              recommend.push(h('div', { key: 'empty', className: 'skl-empty' },
                h(Icon, { name: queryText ? 'search' : 'plug' }),
                h('span', { className: 'skl-empty-title' },
                  queryText ? t('mcp.nomatch') : t('mcp.none'))))
            }
          }
          content.push(h('div', {
            key: 'recommend',
            id: 'mcp-panel-recommend',
            role: 'tabpanel',
            'aria-labelledby': 'mcp-tab-recommend',
          }, ...recommend))
        } else {
          content.push(h('div', {
            key: 'discover',
            id: 'mcp-panel-discover',
            role: 'tabpanel',
            'aria-labelledby': 'mcp-tab-discover',
          }, h(CatalogDiscoveryPane, {
            t,
            kind: 'mcp',
            discovery,
            onOpenSources: () => setSourcesOpen(true),
            renderItem: (entry) => h(McpTemplateCard, {
              key: entry.id,
              t,
              item: entry,
              exists: state.servers.some((server) => server.name.toLowerCase() === String(entry.name || '').toLowerCase()),
              available: state.available,
              busy,
              onAdd: (value) => setModal({ kind: 'add', template: value }),
              onDetail: (value) => setModal({ kind: 'templateDetail', item: value }),
            }),
          })))
        }
      }

      if (modal && modal.kind === 'detail') {
        const currentServer = state.servers.find((item) => item.id === modal.server.id) || modal.server
        const packageName = '@mcp/' + currentServer.name
        const rows = packageSubmissionRows(submissions.rows, packageName)
        const mutable = !currentServer.inherited || rows.length > 0
        dialogs = [h(McpDetailDialog, {
          key: 'mcp-detail:' + currentServer.id,
          t,
          server: currentServer,
          submission: rows[0],
          canSubmit: submissions.available && submissions.signedIn && mutable,
          readOnlyMarket: currentServer.inherited && rows.length === 0,
          onClose: () => setModal(null),
          onSubmit: (value) => setModal({ kind: 'submit', server: value }),
          ...(typeof openConnectors === 'function' && mutable
            ? { onEdit: (value) => { openConnectors(value) } }
            : {}),
        })]
      } else if (modal && modal.kind === 'submit') {
        dialogs = [h(McpSubmitDialog, {
          key: 'mcp-submit:' + modal.server.name,
          t,
          server: modal.server,
          submissions: packageSubmissionRows(submissions.rows, '@mcp/' + modal.server.name),
          onClose: () => { if (!busy) setModal(null) },
          onDone: handleSubmitted,
        })]
      } else if (modal && modal.kind === 'templateDetail') {
        const item = modal.item
        const exists = state.servers.some((server) => server.name.toLowerCase() === String(item.name || '').toLowerCase())
        dialogs = [h(McpTemplateDetailDialog, {
          key: 'mcp-template-detail:' + (item.id || item.name),
          t,
          item,
          exists,
          onClose: () => setModal(null),
        })]
      } else if (modal && modal.kind === 'add') {
        dialogs = [h(McpDialog, {
          key: 'mcp-add:' + (modal.template ? modal.template.id : 'blank'),
          t,
          template: modal.template,
          revision: state.revision,
          onClose: () => { if (!busy) setModal(null) },
          onDone: handleAdded,
        })]
      } else if (modal && modal.kind === 'import') {
        dialogs = [h(McpImportDialog, {
          key: 'mcp-import',
          t,
          revision: state.revision,
          onClose: () => { if (!busy) setModal(null) },
          onDone: handleImported,
        })]
      } else if (modal && modal.kind === 'remove') {
        dialogs = [h(ConfirmDialog, {
          key: 'mcp-remove',
          t,
          title: t('mcp.removeTitle'),
          message: t('mcp.removeConfirm', { name: modal.server.name }),
          confirmLabel: t('common.remove'),
          danger: true,
          busy: busy === 'remove:' + modal.server.id,
          onClose: () => { if (!busy) setModal(null) },
          onConfirm: () => { void removeServer(modal.server) },
        })]
      } else if (modal && modal.kind === 'toggle') {
        dialogs = [h(ConfirmDialog, {
          key: 'mcp-toggle',
          t,
          title: t('mcp.toggleTitle'),
          message: t('mcp.toggleConfirm', { name: modal.server.name }),
          confirmLabel: t('mcp.enable'),
          danger: false,
          busy: busy === 'toggle:' + modal.server.id,
          onClose: () => { if (!busy) setModal(null) },
          onConfirm: () => { void toggleServer(modal.server, true, true) },
        })]
      }
      if (sourcesOpen) {
        dialogs.push(h(CatalogSourcesDialog, {
          key: 'mcp-sources',
          t,
          kind: 'mcp',
          sources: discovery.sources,
          onClose: () => setSourcesOpen(false),
          onAdd: discovery.addSource,
          onRemove: discovery.removeSource,
          showToast,
        }))
      }

      const toastEl = toast
        ? h('div', {
          className: cx('skl-toast', toast.kind === 'error' && 'skl-toast-error'),
          role: toast.kind === 'error' ? 'alert' : 'status',
        }, h(Icon, { name: toast.kind === 'error' ? 'alert-triangle' : 'circle-check' }), h('span', null, toast.message))
        : null

      return h('div', { className: 'hub-pane' },
        h('div', { className: 'skl-page' }, header, ...content),
        toastEl,
        ...dialogs)
    }

    function HubPage(props) {
      const t = props.t
      const openWithSkill = props.openWithSkill
      const openWithExpert = props.openWithExpert
      const [tab, setTab] = useState('experts')
      const [focus, setFocus] = useState(null)
      const navigate = useCallback((kind, name) => {
        setFocus((current) => ({ kind, name, seq: (current && current.seq ? current.seq : 0) + 1 }))
        if (kind === 'skill') setTab('skills')
        else if (kind === 'mcp') setTab('mcp')
        else if (kind === 'expert') setTab('experts')
      }, [])
      const tabs = [
        { key: 'experts', label: t('hub.tab.experts'), icon: 'user' },
        { key: 'skills', label: t('hub.tab.skills'), icon: 'book' },
        { key: 'mcp', label: t('hub.tab.mcp'), icon: 'plug' },
      ]

      function onTabsKeyDown(event) {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'Home' && event.key !== 'End') return
        const list = Array.prototype.slice.call(event.currentTarget.querySelectorAll('[role="tab"]'))
        const index = list.indexOf(document.activeElement)
        if (index < 0) return
        event.preventDefault()
        let next
        if (event.key === 'Home') next = list[0]
        else if (event.key === 'End') next = list[list.length - 1]
        else next = list[(index + (event.key === 'ArrowRight' ? 1 : list.length - 1)) % list.length]
        if (!next) return
        next.focus()
        next.click()
      }

      const view = tab === 'skills'
        ? h(SkillsPage, { t, openWithSkill, focus: focus && focus.kind === 'skill' ? focus : null })
        : tab === 'experts'
          ? h(ExpertsPage, {
            t,
            openWithExpert,
            onOpenMarket: props.openMarket,
            focus: focus && focus.kind === 'expert' ? focus : null,
            onOpenSkill: (name) => navigate('skill', name),
            onOpenMcp: (name) => navigate('mcp', name),
            onOpenExpert: (id) => navigate('expert', id),
          })
          : h(McpPage, {
            t,
            focus: focus && focus.kind === 'mcp' ? focus : null,
            openConnectors: props.openConnectors,
          })

      return h('div', { className: 'skl-root hub-root' },
        tab === 'skills' ? null : h('style', { key: 'css' }, CSS),
        h('div', { key: 'nav', className: 'hub-topnav' },
          h('div', {
            className: 'hub-topnav-inner',
            role: 'tablist',
            'aria-label': t('hub.tabsLabel'),
            onKeyDown: onTabsKeyDown,
          }, tabs.map((item) => h('button', {
            key: item.key,
            type: 'button',
            role: 'tab',
            id: 'hub-tab-' + item.key,
            'aria-controls': 'hub-panel',
            'aria-selected': tab === item.key,
            tabIndex: tab === item.key ? 0 : -1,
            className: cx('hub-tab', tab === item.key && 'on'),
            onClick: () => setTab(item.key),
          }, h(Icon, { name: item.icon }), item.label)))),
        h('div', {
          key: 'stage',
          className: 'hub-stage',
          id: 'hub-panel',
          role: 'tabpanel',
          'aria-labelledby': 'hub-tab-' + tab,
        }, view))
    }

    const COMPOSER_EXPERT_PREFIX = 'skills-expert-'
    const COMPOSER_EMPTY_SEAT = Object.freeze({
      options: Object.freeze([]),
      current: '',
      mode: '',
      error: null,
      busy: false,
      introduce: false,
    })
    const COMPOSER_EMPTY_STATE = Object.freeze({
      skills: Object.freeze([]),
      mcp: Object.freeze([]),
      panel: null,
    })

    function createComposerStore() {
      const states = new Map()
      const sources = new Map()
      const listeners = new Map()
      let panelSeq = 0

      const stateFor = (sessionId) => states.get(sessionId) || COMPOSER_EMPTY_STATE
      const publish = (sessionId, next) => {
        states.set(sessionId, next)
        const current = listeners.get(sessionId)
        if (!current) return
        for (const listener of [...current]) {
          try { listener() } catch (error) {
            console.error('[skills-library] composer listener failed:', error)
          }
        }
      }
      const update = (sessionId, mutate) => {
        const previous = stateFor(sessionId)
        const next = mutate(previous)
        if (next !== previous) publish(sessionId, next)
      }
      const sourceFor = (sessionId) => {
        const existing = sources.get(sessionId)
        if (existing) return existing
        const source = {
          getSnapshot: () => stateFor(sessionId),
          subscribe: (listener) => {
            let current = listeners.get(sessionId)
            if (!current) {
              current = new Set()
              listeners.set(sessionId, current)
            }
            current.add(listener)
            return () => {
              current.delete(listener)
              if (current.size === 0) listeners.delete(sessionId)
            }
          },
        }
        sources.set(sessionId, source)
        return source
      }
      const toggleSkill = (sessionId, skill) => {
        update(sessionId, (previous) => {
          const exists = previous.skills.some(item => item.name === skill.name)
          const skills = exists
            ? previous.skills.filter(item => item.name !== skill.name)
            : [...previous.skills, skill]
          return { ...previous, skills }
        })
      }
      const removeSkill = (sessionId, name) => {
        update(sessionId, (previous) => previous.skills.some(item => item.name === name)
          ? { ...previous, skills: previous.skills.filter(item => item.name !== name) }
          : previous)
      }
      const toggleMcp = (sessionId, server) => {
        update(sessionId, (previous) => {
          const exists = previous.mcp.some(item => item.id === server.id)
          const mcp = exists
            ? previous.mcp.filter(item => item.id !== server.id)
            : [...previous.mcp, server]
          return { ...previous, mcp }
        })
      }
      const removeMcp = (sessionId, id) => {
        update(sessionId, (previous) => previous.mcp.some(item => item.id === id)
          ? { ...previous, mcp: previous.mcp.filter(item => item.id !== id) }
          : previous)
      }
      const openPanel = (sessionId, kind) => {
        panelSeq += 1
        update(sessionId, previous => ({ ...previous, panel: { kind, seq: panelSeq } }))
      }
      const closePanel = (sessionId) => {
        update(sessionId, previous => previous.panel === null ? previous : { ...previous, panel: null })
      }
      const suffixFor = (sessionId, t) => {
        const current = stateFor(sessionId)
        const parts = []
        if (current.skills.length > 0) parts.push(current.skills.map(skill => '/' + skill.name).join(' '))
        if (current.mcp.length > 0) parts.push(t('composer.mcpPrompt', { names: current.mcp.map(server => server.name).join(', ') }))
        return parts.length === 0 ? undefined : parts.join('\n')
      }
      return { sourceFor, stateFor, toggleSkill, removeSkill, toggleMcp, removeMcp, openPanel, closePanel, suffixFor }
    }

    function ComposerChips({
      sessionId, t, useComposer, useSeat, useSessions, useSessionRetainInfo,
      openPanel, removeSkill, removeMcp, selectSeat, loadSeat,
    }) {
      const composer = useComposer(snapshot => snapshot)
      const seat = useSeat(snapshot => snapshot)
      const summary = useSessions(sessions => sessions.byId[sessionId])
      const main = useSessionRetainInfo(info => (info?.retainedBy.mainView ?? 0) > 0)

      useEffect(() => {
        if (seat.options.length === 0) void loadSeat()
      }, [seat.options.length, loadSeat])

      const current = typeof seat.current === 'string' ? seat.current : ''
      const isExpert = current.startsWith(COMPOSER_EXPERT_PREFIX)
      const expertOption = isExpert ? seat.options.find(option => option.id === current) : undefined
      let expertName = ''
      if (isExpert) {
        expertName = expertOption && expertOption.name ? expertOption.name : current.slice(COMPOSER_EXPERT_PREFIX.length)
      }
      const selectable = main && summary !== undefined
        && (summary.blank === true || summary.projectionValues?.agentPresetSelectable === true)
      const removable = selectable && seat.mode !== '' && !seat.busy
      const chips = []

      if (isExpert) {
        const label = t('composer.chip.expert', { name: expertName })
        const title = expertOption && expertOption.description ? expertOption.description : label
        const icon = h(Icon, { name: 'user', size: 12 })
        chips.push(h('span', { key: 'expert', className: 'skl-composer-chip expert', title },
          selectable
            ? h('button', {
              type: 'button', className: 'skl-composer-chip-label', onClick: () => openPanel('experts'),
            }, icon, h('span', { className: 'skl-composer-chip-text' }, label))
            : h('span', { className: 'skl-composer-chip-label' }, icon, h('span', { className: 'skl-composer-chip-text' }, label)),
          removable
            ? h('button', {
              type: 'button',
              className: 'skl-composer-chip-x',
              'aria-label': t('composer.remove', { name: label }),
              onClick: () => { void selectSeat(seat.mode) },
            }, h(Icon, { name: 'x', size: 10 }))
            : null))
      }
      for (const skill of composer.skills) {
        const label = t('composer.chip.skill', { name: skill.name })
        const description = skill.whenToUse || skill.description || ''
        const title = [description, t('composer.chip.skillTitle', { name: skill.name })].filter(Boolean).join(' · ')
        chips.push(h('span', { key: 'skill:' + skill.name, className: 'skl-composer-chip skill', title },
          h('button', {
            type: 'button', className: 'skl-composer-chip-label', onClick: () => openPanel('skills'),
          }, h(Icon, { name: 'book', size: 12 }), h('span', { className: 'skl-composer-chip-text' }, label)),
          h('button', {
            type: 'button',
            className: 'skl-composer-chip-x',
            'aria-label': t('composer.remove', { name: label }),
            onClick: () => removeSkill(skill.name),
          }, h(Icon, { name: 'x', size: 10 }))))
      }
      for (const server of composer.mcp) {
        const label = t('composer.chip.mcp', { name: server.name })
        chips.push(h('span', { key: 'mcp:' + server.id, className: 'skl-composer-chip mcp', title: server.description || label },
          h('button', {
            type: 'button', className: 'skl-composer-chip-label', onClick: () => openPanel('mcp'),
          }, h(Icon, { name: 'plug', size: 12 }), h('span', { className: 'skl-composer-chip-text' }, label)),
          h('button', {
            type: 'button',
            className: 'skl-composer-chip-x',
            'aria-label': t('composer.remove', { name: label }),
            onClick: () => removeMcp(server.id),
          }, h(Icon, { name: 'x', size: 10 }))))
      }
      if (chips.length === 0) return null
      return h('div', { className: 'skl-composer-chips' }, chips)
    }

    function ComposerAddButton({
      sessionId, locked, commandsAvailable, openCommands, openFilePicker, t,
      useDocumentPortal, useComposer, useSeat, useSessions, useSessionRetainInfo,
      openPanel, closePanel, toggleSkill, toggleMcp, openConnectors,
      loadSeat, selectSeat, loadSkills, loadMcp, hasSeats,
    }) {
      const composer = useComposer(snapshot => snapshot)
      const seat = useSeat(snapshot => snapshot)
      const summary = useSessions(sessions => sessionId === undefined ? undefined : sessions.byId[sessionId])
      const main = useSessionRetainInfo(info => (info?.retainedBy.mainView ?? 0) > 0)
      const Portal = useDocumentPortal()
      const triggerRef = useRef(null)
      const menuRef = useRef(null)
      const searchRef = useRef(null)
      const [query, setQuery] = useState('')
      const [placement, setPlacement] = useState({ left: 12, bottom: 12, maxHeight: 360, width: 384 })
      const [skillsState, setSkillsState] = useState({ status: 'idle', items: [], error: '' })
      const [mcpState, setMcpState] = useState({
        status: 'idle', items: [], available: true, reason: '', error: '',
      })
      const [expertsLoading, setExpertsLoading] = useState(false)
      const [panelError, setPanelError] = useState('')
      const [reloadKey, setReloadKey] = useState(0)

      const panel = composer.panel
      const panelKind = panel === null ? null : panel.kind
      const panelSeq = panel === null ? 0 : panel.seq
      const isOpen = panel !== null
      const seatsReady = hasSeats()

      const expertSelectableNow = () => {
        if (sessionId === undefined || !main || summary === undefined || !seatsReady) return false
        return summary.blank === true || summary.projectionValues?.agentPresetSelectable === true
      }

      useEffect(() => {
        setQuery('')
        setPanelError('')
      }, [panelSeq])

      useEffect(() => {
        if (panelKind === null || panelKind === 'root') return
        const input = searchRef.current
        if (input && typeof input.focus === 'function') input.focus()
      }, [panelKind, panelSeq])

      useEffect(() => {
        if (panelKind !== 'experts' || !seatsReady) return undefined
        let active = true
        setExpertsLoading(true)
        Promise.resolve(loadSeat()).then(() => {
          if (active) setExpertsLoading(false)
        }, () => {
          if (active) setExpertsLoading(false)
        })
        return () => { active = false }
      }, [panelKind, panelSeq, seatsReady, loadSeat])

      useEffect(() => {
        if (panelKind !== 'skills' || sessionId === undefined) return undefined
        const controller = new AbortController()
        setSkillsState({ status: 'loading', items: [], error: '' })
        Promise.resolve(loadSkills(controller.signal)).then((skills) => {
          if (controller.signal.aborted) return
          setSkillsState({ status: 'ready', items: Array.isArray(skills) ? skills : [], error: '' })
        }, (error) => {
          if (controller.signal.aborted) return
          setSkillsState({ status: 'error', items: [], error: errorMessage(error, t, 'error.read') })
        })
        return () => { controller.abort() }
      }, [panelKind, panelSeq, reloadKey, sessionId, loadSkills, t])

      useEffect(() => {
        if (panelKind !== 'mcp') return undefined
        let active = true
        setMcpState({ status: 'loading', items: [], available: true, reason: '', error: '' })
        Promise.resolve(loadMcp()).then((result) => {
          if (!active) return
          setMcpState({
            status: 'ready',
            items: result && Array.isArray(result.servers) ? result.servers : [],
            available: !result || result.available !== false,
            reason: result && typeof result.reason === 'string' ? result.reason : '',
            error: '',
          })
        }, (error) => {
          if (!active) return
          setMcpState({
            status: 'error', items: [], available: true, reason: '', error: errorMessage(error, t, 'error.read'),
          })
        })
        return () => { active = false }
      }, [panelKind, panelSeq, reloadKey, loadMcp, t])

      useEffect(() => {
        if (!isOpen) return undefined
        const update = () => {
          const trigger = triggerRef.current
          if (!trigger) return
          const rect = trigger.getBoundingClientRect()
          const margin = 12
          const gap = 10
          const width = Math.max(280, Math.min(384, window.innerWidth - margin * 2))
          const above = rect.top - margin - gap
          const below = window.innerHeight - rect.bottom - margin - gap
          const placeBelow = above < 220 && below > above
          const maxHeight = Math.max(160, placeBelow ? below : above)
          const left = Math.min(Math.max(margin, rect.left), Math.max(margin, window.innerWidth - margin - width))
          setPlacement(placeBelow
            ? { left, width, maxHeight, top: rect.bottom + gap, bottom: undefined }
            : { left, width, maxHeight, top: undefined, bottom: window.innerHeight - rect.top + gap })
        }
        update()
        window.addEventListener('resize', update)
        return () => { window.removeEventListener('resize', update) }
      }, [isOpen])

      useEffect(() => {
        if (!isOpen) return undefined
        const onPointerDown = (event) => {
          const target = event.target
          if (menuRef.current && menuRef.current.contains(target)) return
          if (triggerRef.current && triggerRef.current.contains(target)) return
          closePanel()
        }
        document.addEventListener('pointerdown', onPointerDown)
        document.addEventListener('mousedown', onPointerDown)
        return () => {
          document.removeEventListener('pointerdown', onPointerDown)
          document.removeEventListener('mousedown', onPointerDown)
        }
      }, [isOpen, closePanel])

      const onPortalKeyDown = useCallback((event) => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        event.stopPropagation()
        closePanel()
        if (triggerRef.current && typeof triggerRef.current.focus === 'function') triggerRef.current.focus()
      }, [closePanel])

      const chooseExpert = (id) => {
        if (typeof id !== 'string' || id === '') return
        setPanelError('')
        Promise.resolve(selectSeat(id)).then((reason) => {
          if (typeof reason === 'string' && reason !== '') {
            setPanelError(reason)
            return
          }
          closePanel()
        }, (error) => {
          setPanelError(errorMessage(error, t, 'error.generic'))
        })
      }

      const panelHeader = title => h('div', { className: 'skl-composer-panel-head' },
        h('button', {
          type: 'button',
          className: 'skl-composer-iconbtn back',
          'aria-label': t('composer.back'),
          title: t('composer.back'),
          onClick: () => openPanel('root'),
        }, h(Icon, { name: 'chevron-right', size: 14 })),
        h('span', { className: 'skl-composer-panel-title' }, title),
        h('button', {
          type: 'button',
          className: 'skl-composer-iconbtn',
          'aria-label': t('common.close'),
          title: t('common.close'),
          onClick: closePanel,
        }, h(Icon, { name: 'x', size: 14 })))

      const searchField = placeholder => h('div', { className: 'skl-composer-search' },
        h(Icon, { name: 'search', size: 14 }),
        h('input', {
          ref: searchRef,
          type: 'text',
          className: 'skl-composer-search-input',
          value: query,
          placeholder,
          autoComplete: 'off',
          spellCheck: false,
          'aria-label': placeholder,
          onChange: event => setQuery(event.target.value),
        }))

      const renderRoot = () => {
        const current = typeof seat.current === 'string' ? seat.current : ''
        const isExpert = current.startsWith(COMPOSER_EXPERT_PREFIX)
        const expertOption = isExpert ? seat.options.find(option => option.id === current) : undefined
        let expertName = ''
        if (isExpert) {
          expertName = expertOption && expertOption.name ? expertOption.name : current.slice(COMPOSER_EXPERT_PREFIX.length)
        }
        const expertSelectable = expertSelectableNow()
        let expertTitle
        if (!seatsReady) expertTitle = t('experts.unavailable')
        else if (!expertSelectable) expertTitle = t('composer.expertFixed')
        const countLabel = count => count > 0 ? t('composer.selected', { count }) : t('composer.none')
        const menuItem = options => h('button', {
          type: 'button',
          role: 'menuitem',
          className: 'skl-composer-item',
          disabled: Boolean(options.disabled),
          title: options.title,
          onClick: options.onClick,
        },
          h('span', { className: cx('skl-composer-item-icon', options.tone) }, h(Icon, { name: options.icon, size: 16 })),
          h('span', { className: 'skl-composer-item-body' },
            h('span', { className: 'skl-composer-item-title' }, options.titleText),
            h('span', { className: 'skl-composer-item-desc' }, options.desc)),
          options.meta === undefined
            ? null
            : h('span', { className: cx('skl-composer-item-meta', options.metaOn && 'on') }, options.meta),
          options.chevron
            ? h('span', { className: 'skl-composer-item-chevron' }, h(Icon, { name: 'chevron-right', size: 12 }))
            : null)
        return h(React.Fragment, null,
          h('div', { className: 'skl-composer-caption' }, t('composer.caption')),
          menuItem({
            tone: 'expert',
            icon: 'user',
            titleText: t('composer.expert'),
            desc: t('composer.expertDesc'),
            meta: expertName || t('composer.none'),
            metaOn: Boolean(expertName),
            chevron: true,
            disabled: !expertSelectable,
            title: expertTitle,
            onClick: () => { setPanelError(''); openPanel('experts') },
          }),
          menuItem({
            tone: 'skill',
            icon: 'book',
            titleText: t('composer.skill'),
            desc: t('composer.skillDesc'),
            meta: countLabel(composer.skills.length),
            metaOn: composer.skills.length > 0,
            chevron: true,
            onClick: () => openPanel('skills'),
          }),
          menuItem({
            tone: 'mcp',
            icon: 'plug',
            titleText: t('composer.mcp'),
            desc: t('composer.mcpDesc'),
            meta: countLabel(composer.mcp.length),
            metaOn: composer.mcp.length > 0,
            chevron: true,
            onClick: () => openPanel('mcp'),
          }),
          h('div', { className: 'skl-composer-divider' }),
          menuItem({
            icon: 'upload',
            titleText: t('composer.upload'),
            desc: t('composer.uploadDesc'),
            disabled: locked,
            onClick: () => { closePanel(); if (typeof openFilePicker === 'function') openFilePicker() },
          }),
          menuItem({
            icon: 'code',
            titleText: t('composer.command'),
            desc: t('composer.commandDesc'),
            disabled: locked || !commandsAvailable,
            onClick: () => { closePanel(); if (typeof openCommands === 'function') openCommands() },
          }))
      }

      const renderExperts = () => {
        const selectable = expertSelectableNow()
        const queryText = query.trim().toLowerCase()
        const experts = seat.options.filter(option => typeof option.id === 'string'
          && option.id.startsWith(COMPOSER_EXPERT_PREFIX))
        const filtered = queryText === ''
          ? experts
          : experts.filter((option) => {
            const name = String(option.name || option.id).toLowerCase()
            const desc = String(option.description || '').toLowerCase()
            return name.includes(queryText) || desc.includes(queryText)
          })
        const current = typeof seat.current === 'string' ? seat.current : ''
        const currentIsExpert = current.startsWith(COMPOSER_EXPERT_PREFIX)
        let body
        if (!seatsReady) {
          body = h('div', { className: 'skl-composer-empty' }, t('experts.unavailable'))
        } else if (expertsLoading && experts.length === 0) {
          body = h('div', { className: 'skl-composer-empty' }, t('hub.loading'))
        } else if (typeof seat.error === 'string' && seat.error !== '' && experts.length === 0) {
          body = h('div', { className: 'skl-composer-empty error' }, seat.error)
        } else if (filtered.length === 0) {
          body = h('div', { className: 'skl-composer-empty' },
            experts.length === 0 ? t('composer.empty.experts') : t('composer.noMatch'))
        } else {
          body = h('div', {
            className: 'skl-composer-list',
            role: 'listbox',
            'aria-label': t('composer.panel.experts'),
          }, filtered.map((option) => {
            const name = option.name || option.id.slice(COMPOSER_EXPERT_PREFIX.length)
            const selected = option.id === current
            return h('button', {
              key: option.id,
              type: 'button',
              role: 'option',
              'aria-selected': selected ? 'true' : 'false',
              className: 'skl-composer-row',
              disabled: !selectable || seat.busy,
              onClick: () => { chooseExpert(option.id) },
            },
              h('span', { className: 'skl-composer-avatar' }, h(Icon, { name: 'user', size: 16 })),
              h('span', { className: 'skl-composer-row-body' },
                h('span', { className: 'skl-composer-row-title' }, name),
                h('span', { className: 'skl-composer-row-desc' }, option.description || t('composer.noDescription'))),
              h('span', { className: cx('skl-composer-check radio', selected && 'on') }, h(Icon, { name: 'check', size: 11 })))
          }))
        }
        let footerText = t('composer.expertFixed')
        if (!seatsReady) footerText = t('experts.unavailable')
        else if (selectable) footerText = t('composer.expertsFooter')
        return h(React.Fragment, null,
          panelHeader(t('composer.panel.experts')),
          searchField(t('composer.search.experts')),
          panelError !== '' ? h('div', { className: 'skl-composer-error' }, panelError) : null,
          body,
          h('div', { className: 'skl-composer-foot' },
            h('span', null, footerText),
            currentIsExpert && selectable && seat.mode !== '' && !seat.busy
              ? h('button', {
                type: 'button',
                className: 'skl-composer-link',
                onClick: () => { chooseExpert(seat.mode) },
              }, t('composer.noExpert'))
              : null))
      }

      const renderSkills = () => {
        const queryText = query.trim().toLowerCase()
        const selectedNames = new Set(composer.skills.map(skill => skill.name))
        const items = skillsState.status === 'ready' ? skillsState.items : []
        const filtered = queryText === ''
          ? items
          : items.filter((skill) => {
            const name = String(skill.name || '').toLowerCase()
            const desc = String(skill.description || '').toLowerCase()
            const when = String(skill.whenToUse || '').toLowerCase()
            return name.includes(queryText) || desc.includes(queryText) || when.includes(queryText)
          })
        let body
        if (skillsState.status === 'loading' || skillsState.status === 'idle') {
          body = h('div', { className: 'skl-composer-empty' }, t('hub.loading'))
        } else if (skillsState.status === 'error') {
          body = h('div', { className: 'skl-composer-error-row' },
            h('span', null, skillsState.error),
            h('button', {
              type: 'button',
              className: 'skl-composer-link',
              onClick: () => setReloadKey(key => key + 1),
            }, t('common.retry')))
        } else if (filtered.length === 0) {
          body = h('div', { className: 'skl-composer-empty' },
            items.length === 0 ? t('composer.empty.skills') : t('composer.noMatch'))
        } else {
          body = h('div', {
            className: 'skl-composer-list',
            role: 'listbox',
            'aria-label': t('composer.panel.skills'),
            'aria-multiselectable': 'true',
          }, filtered.map((skill) => {
            const selected = selectedNames.has(skill.name)
            const desc = [skill.description, skill.whenToUse].filter(Boolean).join(' · ')
            return h('button', {
              key: skill.name,
              type: 'button',
              role: 'option',
              'aria-selected': selected ? 'true' : 'false',
              className: 'skl-composer-row',
              onClick: () => toggleSkill({
                name: skill.name,
                description: skill.description,
                whenToUse: skill.whenToUse,
              }),
            },
              h('span', { className: cx('skl-composer-check', selected && 'on') }, h(Icon, { name: 'check', size: 11 })),
              h('span', { className: 'skl-composer-row-body' },
                h('span', { className: 'skl-composer-row-title' },
                  h('span', { className: 'skl-composer-code' }, skill.name)),
                h('span', { className: 'skl-composer-row-desc' }, desc || t('composer.noDescription'))))
          }))
        }
        return h(React.Fragment, null,
          panelHeader(t('composer.panel.skills')),
          searchField(t('composer.search.skills')),
          body,
          h('div', { className: 'skl-composer-foot' },
            h('span', null, t('composer.skillsFooter', { count: composer.skills.length })),
            h('button', { type: 'button', className: 'skl-composer-done', onClick: closePanel }, t('composer.done'))))
      }

      const renderMcp = () => {
        const queryText = query.trim().toLowerCase()
        const selectedIds = new Set(composer.mcp.map(item => item.id))
        const items = mcpState.status === 'ready' ? mcpState.items : []
        const filtered = queryText === ''
          ? items
          : items.filter((server) => {
            const name = String(server.name || '').toLowerCase()
            const desc = String(server.description || '').toLowerCase()
            return name.includes(queryText) || desc.includes(queryText)
          })
        let body
        if (mcpState.status === 'loading' || mcpState.status === 'idle') {
          body = h('div', { className: 'skl-composer-empty' }, t('hub.loading'))
        } else if (mcpState.status === 'error') {
          body = h('div', { className: 'skl-composer-error-row' },
            h('span', null, mcpState.error),
            h('button', {
              type: 'button',
              className: 'skl-composer-link',
              onClick: () => setReloadKey(key => key + 1),
            }, t('common.retry')))
        } else if (!mcpState.available) {
          body = h('div', { className: 'skl-composer-empty' }, mcpState.reason || t('composer.mcpUnavailable'))
        } else if (filtered.length === 0) {
          body = h('div', { className: 'skl-composer-empty' },
            items.length === 0 ? t('composer.empty.mcp') : t('composer.noMatch'))
        } else {
          body = h('div', {
            className: 'skl-composer-list',
            role: 'listbox',
            'aria-label': t('composer.panel.mcp'),
            'aria-multiselectable': 'true',
          }, filtered.map((server) => {
            const enabled = server.state === 'on'
            const selected = selectedIds.has(server.id)
            const desc = enabled
              ? (server.description || server.target || '')
              : (server.error || t('composer.mcpUnavailable'))
            return h('button', {
              key: server.id,
              type: 'button',
              role: 'option',
              'aria-selected': selected ? 'true' : 'false',
              'aria-disabled': enabled ? undefined : 'true',
              className: cx('skl-composer-row', !enabled && 'disabled'),
              onClick: () => {
                if (!enabled) {
                  closePanel()
                  openConnectors(server)
                  return
                }
                toggleMcp({ id: server.id, name: server.name, description: server.description })
              },
            },
              h('span', { className: cx('skl-composer-check', selected && 'on') }, h(Icon, { name: 'check', size: 11 })),
              h('span', { className: 'skl-composer-row-body' },
                h('span', { className: 'skl-composer-row-title' },
                  h('span', { className: cx('skl-composer-dot', server.state) }),
                  server.name,
                  enabled ? null : h('span', { className: 'skl-composer-badge' }, t('composer.mcpDisabled'))),
                h('span', { className: cx('skl-composer-row-desc', !enabled && 'warn') },
                  desc || t('composer.noDescription'))))
          }))
        }
        return h(React.Fragment, null,
          panelHeader(t('composer.panel.mcp')),
          searchField(t('composer.search.mcp')),
          body,
          h('div', { className: 'skl-composer-foot' },
            h('span', null, t('composer.selected', { count: composer.mcp.length })),
            h('button', { type: 'button', className: 'skl-composer-done', onClick: closePanel }, t('composer.done'))))
      }

      let panelTitle = t('composer.add')
      if (panelKind === 'experts') panelTitle = t('composer.panel.experts')
      else if (panelKind === 'skills') panelTitle = t('composer.panel.skills')
      else if (panelKind === 'mcp') panelTitle = t('composer.panel.mcp')
      let content
      if (panelKind === 'root') content = renderRoot()
      else if (panelKind === 'experts') content = renderExperts()
      else if (panelKind === 'skills') content = renderSkills()
      else content = renderMcp()
      const popoverStyle = {
        position: 'fixed',
        left: placement.left + 'px',
        width: placement.width + 'px',
        maxHeight: placement.maxHeight + 'px',
        ...(placement.top !== undefined ? { top: placement.top + 'px' } : { bottom: placement.bottom + 'px' }),
      }

      let popover = null
      if (isOpen && panel !== null) {
        popover = h(Portal, { onKeyDown: onPortalKeyDown },
          h(MenuSurface, {
            ref: menuRef,
            className: 'skl-composer-popover',
            phase: 'enter',
            role: panelKind === 'root' ? 'menu' : 'dialog',
            'aria-label': panelTitle,
            style: popoverStyle,
          }, content))
      }
      return h(React.Fragment, null,
        h('button', {
          ref: triggerRef,
          type: 'button',
          className: 'skl-composer-add',
          'aria-label': t('composer.add'),
          title: t('composer.add'),
          'aria-haspopup': 'menu',
          'aria-expanded': isOpen ? 'true' : 'false',
          disabled: locked || sessionId === undefined,
          onMouseDown: (event) => { event.preventDefault() },
          onClick: () => {
            if (locked || sessionId === undefined) return
            if (isOpen) closePanel()
            else openPanel('root')
          },
        }, h(Icon, { name: 'plus', size: 14 })),
        popover)
    }

export const inject = ['slots', 'locale', 'uiWorkspace', 'uiConversation', 'sessions', 'remote', 'remote:skills']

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

        const openWithExpert = (presetId, defaults, prompt) => {
          if (!presetId) return false
          const workspace = ctx.uiWorkspace || ctx.get('uiWorkspace')
          if (!workspace || typeof workspace.startSession !== 'function') return false
          try {
            workspace.startSession(undefined, {
              agentPreset: presetId,
              ...(defaults && defaults.permissionPreset ? { permissionPreset: defaults.permissionPreset } : {}),
              ...(defaults && defaults.model ? { model: defaults.model } : {}),
              ...(prompt ? { prompt, whenDraftExists: 'append' } : {}),
            })
            return true
          } catch {
            return false
          }
        }

        const openMarket = () => {
          const navigation = typeof ctx.get === 'function' ? ctx.get('pluginNavigation') : ctx.pluginNavigation
          if (!navigation) return false
          if (typeof navigation.openTab === 'function') {
            navigation.openTab('enterprise-market')
            return true
          }
          if (typeof navigation.openList === 'function') {
            navigation.openList()
            return true
          }
          return false
        }

        const openConnectors = (server) => {
          const navigation = typeof ctx.get === 'function' ? ctx.get('pluginNavigation') : ctx.pluginNavigation
          if (!navigation || typeof navigation.openSection !== 'function') return false
          const entryId = 'server:' + (server && server.id ? String(server.id) : 'mcp-server-' + String(server && server.name ? server.name : ''))
          navigation.openSection('connectors', entryId)
          return true
        }

        const composerStore = createComposerStore()
        const seatSources = new Map()
        const seatLoads = new Map()
        const seatFace = () => (typeof ctx.get === 'function' ? ctx.get('agentPresetSeats') : undefined)

        const seatSourceFor = (sessionId) => {
          const existing = seatSources.get(sessionId)
          if (existing) return existing.source
          const listeners = new Set()
          let bound
          let unbind
          const notify = () => {
            for (const listener of [...listeners]) {
              try { listener() } catch (error) {
                console.error('[skills-library] seat listener failed:', error)
              }
            }
          }
          const bind = () => {
            const face = seatFace()
            const next = sessionId === undefined || !face ? undefined : face.stateFor(sessionId)
            if (next === bound) return false
            if (unbind) {
              const release = unbind
              unbind = undefined
              try { release() } catch (error) { console.error('[skills-library] seat unbind failed:', error) }
            }
            bound = next
            if (next && typeof next.subscribe === 'function') {
              const release = next.subscribe(notify)
              unbind = typeof release === 'function' ? release : undefined
            }
            return true
          }
          const source = {
            getSnapshot: () => {
              if (sessionId === undefined) return COMPOSER_EMPTY_SEAT
              const face = seatFace()
              if (!face) return COMPOSER_EMPTY_SEAT
              const state = face.stateFor(sessionId)
              return state && typeof state.getSnapshot === 'function' ? state.getSnapshot() : COMPOSER_EMPTY_SEAT
            },
            subscribe: (listener) => {
              listeners.add(listener)
              bind()
              return () => {
                listeners.delete(listener)
                if (listeners.size === 0 && unbind) {
                  const release = unbind
                  unbind = undefined
                  bound = undefined
                  try { release() } catch (error) { console.error('[skills-library] seat unbind failed:', error) }
                }
              }
            },
          }
          seatSources.set(sessionId, {
            source,
            rebind: () => { if (bind()) notify() },
          })
          return source
        }

        ctx.on('internal/service', (name) => {
          if (name !== 'agentPresetSeats') return
          for (const entry of seatSources.values()) entry.rebind()
        })

        const loadSeat = (sessionId) => {
          const face = seatFace()
          if (!face) return Promise.resolve()
          const existing = seatLoads.get(sessionId)
          if (existing) return existing
          const promise = Promise.resolve()
            .then(() => face.load(sessionId))
            .then(() => undefined, (error) => {
              console.error('[skills-library] load agent presets failed:', error)
            })
            .finally(() => {
              if (seatLoads.get(sessionId) === promise) seatLoads.delete(sessionId)
            })
          seatLoads.set(sessionId, promise)
          return promise
        }

        const selectSeatFor = (sessionId, id) => {
          const face = seatFace()
          if (!face) return Promise.resolve(t('experts.unavailable'))
          if (sessionId === undefined) return Promise.resolve(undefined)
          return Promise.resolve()
            .then(() => face.select(sessionId, id))
            .then(reason => reason, (error) => (error instanceof Error ? error.message : String(error)))
        }

        const loadSessionSkills = (sessionId, signal) => {
          const sessions = ctx.sessions
          const skillsRemote = ctx.remote && ctx.remote.skills
          if (!sessions || typeof sessions.using !== 'function' || !skillsRemote || typeof skillsRemote.list !== 'function') {
            return Promise.reject(/* plain-error: composer skill catalog requires an active Session */ new Error(t('composer.skillsUnavailable')))
          }
          const abort = signal || new AbortController().signal
          const options = { source: 'skillsLibraryComposer', signal: abort }
          return sessions.using(sessionId, options, async (reference) => {
            const state = reference.binding.session.getSnapshot()
            if (state.openState !== 'open') {
              throw state.openError || /* plain-error: composer skill catalog requires an open Session */ new Error(t('composer.skillsUnavailable'))
            }
            const result = await skillsRemote.list({ sessionId }, abort)
            if (!result || result.ok !== true) {
              const message = result && result.error && result.error.message
                ? result.error.message
                : t('error.read')
              throw /* plain-error: skills/list refusal is shown as an inline panel error */ new Error(message)
            }
            const list = result.value && Array.isArray(result.value.skills) ? result.value.skills : []
            return list
              .filter(skill => skill && typeof skill.name === 'string' && skill.name !== '')
              .map(skill => ({
                name: skill.name,
                description: typeof skill.description === 'string' ? skill.description : '',
                whenToUse: typeof skill.whenToUse === 'string' ? skill.whenToUse : '',
              }))
          })
        }

        const loadMcpList = async () => {
          const response = await api('mcp/list')
          const servers = response && Array.isArray(response.servers) ? response.servers : []
          return {
            available: !response || response.available !== false,
            reason: response && typeof response.reason === 'string' ? response.reason : '',
            servers: servers
              .filter(server => server && (server.id || server.name))
              .map((server) => {
                let state = 'off'
                if (server.state === 'on') state = 'on'
                else if (server.state === 'failed') state = 'failed'
                return {
                  id: String(server.id || server.name),
                  name: String(server.name || server.id),
                  description: typeof server.description === 'string' ? server.description : '',
                  target: typeof server.target === 'string' ? server.target : '',
                  state,
                  error: typeof server.error === 'string' ? server.error : '',
                }
              }),
          }
        }

        const composerInject = (sessionId) => ({
          hooks: {
            composer: composerStore.sourceFor(sessionId),
            seat: seatSourceFor(sessionId),
          },
          openPanel: (kind) => composerStore.openPanel(sessionId, kind),
          closePanel: () => composerStore.closePanel(sessionId),
          toggleSkill: (skill) => composerStore.toggleSkill(sessionId, skill),
          removeSkill: (name) => composerStore.removeSkill(sessionId, name),
          toggleMcp: (server) => composerStore.toggleMcp(sessionId, server),
          removeMcp: (id) => composerStore.removeMcp(sessionId, id),
          loadSeat: () => loadSeat(sessionId),
          selectSeat: (id) => selectSeatFor(sessionId, id),
          loadSkills: (signal) => sessionId === undefined
            ? Promise.reject(/* plain-error: composer skill catalog requires an active Session */ new Error(t('composer.skillsUnavailable')))
            : loadSessionSkills(sessionId, signal),
          loadMcp: () => loadMcpList(),
          openConnectors: (server) => { openConnectors(server) },
          hasSeats: () => seatFace() !== undefined,
        })

        ctx.effect(() => {
          if (typeof document === 'undefined') return undefined
          const style = document.createElement('style')
          style.setAttribute('data-skills-library-composer', '')
          style.textContent = COMPOSER_CSS
          document.head.appendChild(style)
          return () => { style.remove() }
        }, 'skills-library: composer styles')

        ctx.slots.inject('conversation.input.add', () => ctx.slots.register({
          name: 'conversation.input.add',
          locale: NS,
          inject: composerInject,
        }, ComposerAddButton))

        ctx.slots.inject('conversation.input.chips', () => ctx.slots.register({
          name: 'conversation.input.chips',
          id: 'skills-library-composer',
          order: 10,
          locale: NS,
          inject: composerInject,
        }, ComposerChips))

        ctx.effect(() => ctx.uiConversation.composerPrompt.register({
          id: 'skills-library-composer',
          suffix: (sessionId) => composerStore.suffixFor(sessionId, t),
        }), 'skills-library: composer prompt')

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
          inject: () => ({ openWithSkill, openWithExpert, openMarket, openConnectors }),
        }, HubPage))
}
