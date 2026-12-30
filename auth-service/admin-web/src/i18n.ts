import { ref } from 'vue'

export type Locale = 'zh' | 'en'

const STORAGE_KEY = 'dsh-admin-locale'

function initialLocale(): Locale {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'en' ? 'en' : 'zh'
  } catch {
    return 'zh'
  }
}

export const locale = ref<Locale>(initialLocale())

/**
 * English copy keyed by the Chinese source text. Missing entries fall back to the source text so
 * newly added views stay readable until their translation lands.
 */
export const english: Record<string, string> = {
  // Shell and navigation
  '工作台': 'Workspace',
  '概览': 'Overview',
  '使用分析': 'Usage analytics',
  '身份与权限': 'Identity and access',
  '组织与成员': 'Organization and members',
  '用户管理': 'Users',
  '授权管理': 'Authorization',
  '角色与权限': 'Roles and permissions',
  '访问令牌': 'Access tokens',
  '审计日志': 'Audit log',
  '客户端与分发': 'Clients and distribution',
  '客户端管理': 'Clients',
  '客户端诊断': 'Client diagnostics',
  '实例绑定': 'Instance bindings',
  '更新推送': 'Update rollout',
  '插件市场': 'Plugin marketplace',
  '模型与额度': 'Models and quota',
  '模型配置': 'Models',
  '额度与计费': 'Quota and billing',
  '额度流水': 'Quota ledger',
  '系统': 'System',
  '系统设置': 'System settings',
  '联邦登录': 'Federated sign-in',
  '管理控制台': 'Admin console',
  '私有化部署': 'Private deployment',
  '企业空间': 'Enterprise workspace',
  '管理员': 'Administrator',
  '系统管理员': 'System administrator',
  '成员': 'Member',
  '审计员': 'Auditor',
  '当前组织': 'Current organization',
  '主导航': 'Main navigation',
  '打开导航': 'Open navigation',
  '搜索成员、客户端、插件…': 'Search members, clients, plugins…',
  '全局搜索': 'Global search',
  '搜索中…': 'Searching…',
  '没有匹配结果': 'No matches',
  '客户端': 'Client',
  '插件': 'Plugin',
  '认证服务正常': 'Authentication service healthy',
  '修改密码': 'Change password',
  '退出登录': 'Sign out',
  '当前账号没有管理权限': 'This account has no admin access',
  '无法确认管理权限': 'Unable to verify admin access',
  '暂时无法连接认证服务或读取账号权限，请稍后重试。':
    'Unable to reach the authentication service or read account permissions. Try again shortly.',
  '重试': 'Retry',
  '该账号可以正常使用 DeepSeek Harness Plus 客户端，但不能访问企业管理控制台。如需管理权限，请联系组织管理员。':
    'This account can use the DeepSeek Harness Plus client, but it cannot access the enterprise admin console. Contact your organization administrator for admin access.',
  '当前登录账号：': 'Signed in as: ',
  '修改后所有会话将失效，需要使用新密码重新登录。':
    'All sessions will be invalidated and you must sign in again with the new password.',
  '关闭': 'Close',
  '当前密码': 'Current password',
  '新密码': 'New password',
  '确认新密码': 'Confirm new password',
  '取消': 'Cancel',
  '提交中…': 'Submitting…',
  '保存中…': 'Saving…',
  '处理中…': 'Working…',
  '加载中…': 'Loading…',
  '保存': 'Save',
  '删除': 'Delete',
  '刷新': 'Refresh',
  '两次输入的新密码不一致': 'The new passwords do not match',
  '语言': 'Language',
  '切换语言': 'Switch language',

  // Login and auth shell
  '登录管理控制台': 'Sign in to the admin console',
  '使用组织分配的账号，通过统一身份认证进入管理控制台。':
    'Use your organization account to sign in through single sign-on.',
  '重新登录': 'Sign in again',
  '返回首页': 'Back to home',
  '正在前往统一身份认证…': 'Redirecting to single sign-on…',
  '正在确认登录状态…': 'Checking sign-in status…',
  '验证通过后会自动进入管理控制台':
    'You will enter the admin console automatically after verification.',
  '返回 DeepSeek Harness Plus 首页': 'Back to DeepSeek Harness Plus home',
  '企业管理控制台': 'Enterprise admin console',
  '统一身份，连接企业 AI 工作空间。': 'One identity for your enterprise AI workspace.',
  '面向私有化部署的 DeepSeek Harness Plus，集中管理组织成员、客户端分发、模型接入与额度。':
    'Private DeepSeek Harness Plus deployment for managing members, client distribution, model access, and quotas.',
  'OIDC + PKCE 统一认证': 'OIDC + PKCE single sign-on',
  '角色权限与部门数据范围': 'Role permissions and department data scopes',
  '客户端、模型与额度集中管理': 'Centralized client, model, and quota management',
  '私有化部署 · OIDC + PKCE': 'Private deployment · OIDC + PKCE',
  '账号由组织管理员统一分配': 'Accounts are assigned by your organization administrator',

  // Federation settings
  '配置 OIDC、LDAP/AD 与 SAML 2.0 企业身份源；保存后无需重启即可生效，留空的密钥会保留原值。':
    'Configure OIDC, LDAP/AD, and SAML 2.0 identity providers. Changes take effect without restart; blank secrets keep their stored values.',
  '保存配置': 'Save settings',
  '联邦登录配置已保存，新登录立即生效':
    'Federation settings saved; new sign-ins take effect immediately',
  'OIDC / OAuth 2.0': 'OIDC / OAuth 2.0',
  '授权码 + PKCE 登录；回调地址为 {issuer}/login/oidc/callback':
    'Authorization code + PKCE; redirect URI: {issuer}/login/oidc/callback',
  '启用': 'Enabled',
  'Issuer': 'Issuer',
  'Client ID': 'Client ID',
  'Client Secret': 'Client Secret',
  '已配置，留空保持不变': 'Configured; leave blank to keep',
  '尚未配置': 'Not configured',
  'Scopes': 'Scopes',
  '登录按钮文案': 'Sign-in button label',
  '自动开通账号': 'Provision accounts automatically',
  '首次登录时自动创建本地成员账号并占用席位。':
    'Create a local member account and consume a seat on first sign-in.',
  'LDAP / Active Directory': 'LDAP / Active Directory',
  '使用目录服务校验账号密码，支持用户 DN 模板或绑定账号搜索。':
    'Validate credentials against the directory using a user DN template or a bind account search.',
  '服务地址': 'Server URL',
  'Base DN': 'Base DN',
  '用户过滤器': 'User filter',
  '用户 DN 模板': 'User DN pattern',
  '填写后直接以用户 DN 绑定，留空则使用绑定账号搜索。':
    'When set, binds directly with the user DN; otherwise searches with the bind account.',
  '绑定 DN': 'Bind DN',
  '绑定密码': 'Bind password',
  '邮箱属性': 'Email attribute',
  '姓名属性': 'Display name attribute',
  '部门属性': 'Department attribute',
  'StartTLS': 'StartTLS',
  '在 ldap:// 连接上协商 StartTLS。': 'Negotiate StartTLS on ldap:// connections.',
  '首次目录登录时自动创建本地成员账号并占用席位。':
    'Create a local member account and consume a seat on first directory sign-in.',
  'SAML 2.0': 'SAML 2.0',
  'SP 发起登录，ACS 地址为 {issuer}/login/saml/acs，SP Entity ID 为 {issuer}/saml。':
    'SP-initiated sign-in. ACS URL: {issuer}/login/saml/acs; SP Entity ID: {issuer}/saml.',
  'Metadata 地址': 'Metadata URL',
  '可选；填写后自动解析 IdP Entity ID、SSO 地址与签名证书。':
    'Optional; resolves the IdP Entity ID, SSO URL, and signing certificate automatically.',
  'IdP Entity ID': 'IdP Entity ID',
  'SSO 地址': 'SSO URL',
  '签名证书': 'Signing certificate',
  'PEM 或 Base64 DER 格式的 X.509 证书。': 'X.509 certificate in PEM or Base64 DER format.',
  '首次 SAML 登录时自动创建本地成员账号并占用席位。':
    'Create a local member account and consume a seat on first SAML sign-in.',
  '测试连接': 'Test connection',
  '测试中…': 'Testing…',
  '下载 SP Metadata': 'Download SP Metadata',

  // Diagnostics
  '查看客户端上传的脱敏诊断报告，用于排查版本、策略与运行环境问题。':
    'Inspect redacted diagnostics uploaded by clients to troubleshoot version, policy, and environment issues.',
  '搜索账号': 'Search accounts',
  '搜索诊断记录': 'Search diagnostics',
  '搜索': 'Search',
  '时间': 'Time',
  '账号': 'Account',
  '设备': 'Device',
  '平台 / 版本': 'Platform / version',
  '类型': 'Type',
  '摘要': 'Summary',
  '操作': 'Actions',
  '暂无诊断记录': 'No diagnostics yet',
  '查看': 'View',
  '删除中…': 'Deleting…',
  '上一页': 'Previous',
  '下一页': 'Next',
  '第 {page} / {pages} 页': 'Page {page} of {pages}',
  '诊断详情': 'Diagnostic details',
  '（无详情）': '(No details)',
  '删除诊断记录': 'Delete diagnostic record',
  '删除 {target} 的这条诊断记录？删除后不可恢复。':
    'Delete this diagnostic record for {target}? This cannot be undone.',
  '诊断记录已删除': 'Diagnostic record deleted',
  '共 {count} 条记录': '{count} records',

  // Access tokens
  '为 CLI 与脚本签发个人访问令牌（PAT），作为 Bearer 令牌调用企业接口与模型网关。':
    'Issue personal access tokens (PAT) for CLI tools and scripts to call enterprise APIs and the model gateway as Bearer tokens.',
  '复制密钥': 'Copy secret',
  '签发令牌': 'Issue token',
  '选择账号': 'Select account',
  '搜索令牌': 'Search tokens',
  '清除': 'Clear',
  '全部账号': 'All accounts',
  '令牌名称': 'Token name',
  '例如：ci-pipeline': 'For example: ci-pipeline',
  '过期日期（可选）': 'Expiry date (optional)',
  '过期日期': 'Expiry date',
  '签发中…': 'Issuing…',
  '共 {count} 个令牌': '{count} tokens',
  '名称': 'Name',
  '前缀': 'Prefix',
  '创建时间': 'Created',
  '过期时间': 'Expires',
  '最近使用': 'Last used',
  '状态': 'Status',
  '暂无访问令牌': 'No access tokens yet',
  '撤销中…': 'Revoking…',
  '撤销': 'Revoke',
  '请选择账号并填写令牌名称': 'Select an account and enter a token name',
  '令牌已创建，密钥只显示这一次，请立即保存':
    'Token created. The secret is shown only once; save it now.',
  '令牌密钥已复制': 'Token secret copied',
  '无法访问剪贴板，请手动复制': 'Clipboard unavailable; copy the secret manually',
  '撤销访问令牌': 'Revoke access token',
  '撤销 {user} 的令牌「{name}」？使用该令牌的 CLI 或脚本会立即失效。':
    'Revoke {user}\'s token "{name}"? CLI tools or scripts using it will fail immediately.',
  '访问令牌已撤销': 'Access token revoked',
  '已撤销': 'Revoked',
  '已过期': 'Expired',
  '有效': 'Active',
  '的令牌密钥（仅显示一次）：': 'token secret (shown only once):',
}

/**
 * Returns localized text for a Chinese source key.
 *
 * @param key Chinese source string or dictionary key
 * @param params optional named values replacing `{name}` placeholders
 * @return localized string
 */
export function t(key: string, params?: Record<string, string | number>): string {
  const template = locale.value === 'en' ? english[key] ?? key : key
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  )
}

/**
 * Persists and applies the active locale.
 *
 * @param next target locale
 */
export function setLocale(next: Locale): void {
  locale.value = next
  try {
    localStorage.setItem(STORAGE_KEY, next)
  } catch {
    // Storage may be unavailable in hardened browser contexts; the in-memory locale still applies.
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next === 'en' ? 'en' : 'zh-CN'
  }
}

/** Switches between Chinese and English. */
export function toggleLocale(): void {
  setLocale(locale.value === 'en' ? 'zh' : 'en')
}
