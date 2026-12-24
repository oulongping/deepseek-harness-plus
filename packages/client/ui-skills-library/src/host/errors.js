/**
 * English translations for the Host's user-facing error messages.
 * Errors are authored in Chinese; the Client sends its UI language so an
 * English UI shows English failures. Unknown messages pass through unchanged.
 */

const EXACT = new Map(Object.entries({
  '请求超时': 'The request timed out',
  '内容超过大小限制': 'The response exceeds the size limit',
  '数据损坏': 'corrupted data',
  '未知错误': 'Unknown error',
  '索引内的路径必须是相对路径': 'Paths inside the index must be relative',
  '索引内的路径不能包含 ..': 'Paths inside the index must not contain ..',
  '索引内的路径无效': 'The path inside the index is invalid',
  '请填写发现源地址': 'Enter a discovery source address',
  '目前支持 JSON 地址以及 GitHub / GitLab 仓库地址': 'Use a JSON address or a GitHub / GitLab repository address',
  'Git 仓库地址应指向仓库根目录，例如 git@github.com:owner/repo.git': 'A Git repository address must point to the repository root, for example git@github.com:owner/repo.git',
  '地址格式不正确：请输入 http(s) 链接或 Git 仓库地址': 'Invalid address: enter an http(s) link or a Git repository address',
  'Git 仓库地址格式不正确': 'Invalid Git repository address',
  '地址只支持 http 或 https': 'Only http or https addresses are supported',
  '地址不能包含用户名或密码': 'The address must not contain a username or password',
  '地址不能包含 # 片段': 'The address must not contain a # fragment',
  'Git 仓库地址应指向仓库根目录，例如 https://github.com/owner/repo': 'A Git repository address must point to the repository root, for example https://github.com/owner/repo',
  'Git 引用格式不正确': 'The Git ref is invalid',
  '技能地址只支持 http(s)': 'Skill addresses must use http(s)',
  'repository 不是支持的 GitHub / GitLab 仓库地址': 'repository is not a supported GitHub / GitLab repository address',
  '索引不是合法的 JSON': 'The index is not valid JSON',
  '索引格式无效：应为包含 skills 数组的 JSON 对象': 'Invalid index: expected a JSON object with a skills array',
  '索引格式无效：缺少 skills 数组': 'Invalid index: the skills array is missing',
  '索引格式无效：应为包含 experts 数组的 JSON 对象': 'Invalid index: expected a JSON object with an experts array',
  '索引格式无效：缺少 experts 数组': 'Invalid index: the experts array is missing',
  '索引格式无效：应为包含 servers 数组的 JSON 对象': 'Invalid index: expected a JSON object with a servers array',
  '索引格式无效：缺少 servers 数组': 'Invalid index: the servers array is missing',
  '仅支持 GitHub 仓库归档': 'Only GitHub repository archives are supported',
  '仓库归档不是有效的 zip': 'The repository archive is not a valid zip',
  '仓库中没有找到可用的 SKILL.md': 'No usable SKILL.md was found in the repository',
  '无法自动发现技能': 'Could not discover skills automatically',
  '技能名称不合法': 'Invalid skill name',
  '技能包为空': 'The skill package is empty',
  '技能包内容无效': 'The skill package contains invalid content',
  '技能包缺少 SKILL.md': 'The skill package is missing SKILL.md',
  '技能包超过 24 MB 上限': 'The skill package exceeds the 24 MB limit',
  '技能包内没有可用文件': 'The skill package contains no usable files',
  '技能包内包含多个 .md 文件，但没有 SKILL.md': 'The skill package contains several .md files but no SKILL.md',
  '技能包内没有找到 SKILL.md': 'SKILL.md was not found in the skill package',
  '一次只能安装一个技能：技能包内包含多个 SKILL.md': 'Only one skill can be installed at a time: the package contains several SKILL.md files',
  '文件路径不安全': 'Unsafe file path',
  '文件名无效：必须是相对路径': 'Invalid file name: it must be a relative path',
  '文件名无效：不能包含 ..': 'Invalid file name: it must not contain ..',
  '文件名过长': 'The file name is too long',
  '没有收到文件': 'No files were received',
  '文件内容无效': 'Invalid file content',
  '请填写技能链接': 'Enter a skill link',
  '链接格式不正确': 'Invalid link format',
  '只支持 http(s) 链接': 'Only http(s) links are supported',
  '链接不能包含用户名或密码': 'The link must not contain a username or password',
  '索引中没有找到这个技能': 'The index does not contain this skill',
  '专家索引中没有找到这个专家': 'The expert index does not contain this expert',
  '技能文件必须是文本': 'The skill file must be text',
  '技能文件缺少 YAML frontmatter：文件需要以 --- 开头，并包含 name 与 description': 'The skill file is missing YAML frontmatter: it must start with --- and include name and description',
  '技能文件的 YAML frontmatter 没有结束标记 ---': 'The skill file YAML frontmatter has no closing ---',
  'SKILL.md 的 frontmatter 需要 name 和 description 两个字段': 'SKILL.md frontmatter requires both name and description',
  '不是有效的 .zip 文件': 'Not a valid .zip file',
  '压缩包超过 24 MB 上限': 'The archive exceeds the 24 MB limit',
  '暂不支持 ZIP64 压缩包，请改用文件夹上传或重新压缩': 'ZIP64 archives are not supported; upload the folder instead or recompress the archive',
  'ZIP 目录损坏': 'The ZIP directory is corrupted',
  '压缩包解压后过大': 'The archive is too large after extraction',
  'ZIP 文件头损坏': 'The ZIP file header is corrupted',
  '请求内容过大': 'The request body is too large',
  '请求内容不是合法的 JSON 对象': 'The request body is not a valid JSON object',
  '找不到这个发现源': 'Discovery source not found',
  '该发现源由配置文件提供，无法移除': 'This discovery source is configured by the profile and cannot be removed',
  '找不到这个技能': 'Skill not found',
  '上传失败': 'Upload failed',
  '安装失败': 'Install failed',
  '地址无效': 'Invalid address',
  '已经添加过这个发现源': 'This discovery source has already been added',
  '无法读取这个技能的 SKILL.md': 'Could not read this skill SKILL.md',
  '无法读取索引': 'Could not read the index',
  '请求失败': 'Request failed',
  '当前部署未启用企业认证，无法提交到企业市场': 'Enterprise authentication is not enabled in this deployment; the skill cannot be submitted to the enterprise market',
  '请先登录企业账号': 'Sign in to the enterprise account first',
  '管理控制台返回了无效结果': 'The management console returned an invalid result',
  '只能修改自己上传到企业市场的内容': 'Only items you uploaded to the enterprise market can be modified',
  '无法读取已安装的企业市场专家定义，请重新安装后再编辑': 'Could not read the installed enterprise-market expert definition; reinstall it before editing',
  '技能包超过 20 MB 上限': 'The skill package exceeds the 20 MB limit',
  '这个专家已经添加过了': 'This expert has already been added',
  '找不到这个专家': 'Expert not found',
  '专家定义无效': 'Invalid expert definition',
  '专家功能需要可用的 Agent 预设服务': 'Experts require the Agent preset service',
  '找不到可用的基础 Agent 预设': 'No base Agent preset is available',
  '基础 Agent 预设格式无效': 'The base Agent preset is invalid',
  '请填写专家名称': 'Enter an expert name',
  '请填写专家角色设定': 'Enter the expert persona instructions',
  '专家名称过长': 'The expert name is too long',
  '专家简介过长': 'The expert description is too long',
  '专家角色设定过长': 'The expert persona instructions are too long',
  '无法移除专家预设': 'Could not remove the expert preset',
  '当前部署未启用 MCP 连接器，无法管理 MCP 服务。': 'MCP connectors are not enabled in this deployment, so MCP servers cannot be managed here.',
  '当前部署无法管理 MCP 服务': 'MCP servers cannot be managed in this deployment',
  '读取 MCP 服务列表超时': 'Timed out reading the MCP server list',
  '无法读取 MCP 服务列表': 'Could not read the MCP server list',
  '缺少 MCP 列表版本，请先刷新': 'The MCP server list is stale; refresh and try again',
  'MCP 名称只能使用字母、数字、下划线和连字符，最多 32 个字符': 'MCP names may use only letters, digits, underscores, and hyphens, up to 32 characters',
  '找不到这个 MCP 服务': 'MCP server not found',
  'MCP 管理器不可用': 'The MCP manager is unavailable',
  '本地命令需要确认后才能添加': 'Confirm the local command before adding it',
  '本地命令需要确认后才能启用': 'Confirm the local command before enabling it',
  '本地命令需要确认后才能导入': 'Confirm the local commands before importing',
  'MCP 服务列表已更新，请刷新后重试': 'The MCP server list changed; refresh and try again',
  'MCP 配置不是合法的 JSON': 'The MCP configuration is not valid JSON',
  'MCP 配置应为包含 mcpServers 对象的 JSON': 'The MCP configuration must be a JSON object with an mcpServers object',
  '一次最多导入 50 个 MCP 服务': 'Import at most 50 MCP servers at a time',
  'MCP 服务配置应为 JSON 对象': 'Each MCP server configuration must be a JSON object',
  'MCP 服务配置缺少命令或服务地址': 'The MCP server configuration needs a command or a server URL',
  'MCP 服务配置缺少命令': 'The MCP server configuration is missing a command',
  'MCP 服务配置缺少服务地址': 'The MCP server configuration is missing a server URL',
  'MCP 服务地址必须是 http(s) URL': 'The MCP server URL must use http or https',
  'MCP 参数必须是字符串数组': 'MCP arguments must be an array of strings',
  'MCP 工作目录必须是字符串': 'The MCP working directory must be a string',
  'MCP 环境变量或请求头必须是字符串键值对': 'MCP environment variables and headers must map string keys to string values',
  'MCP 环境变量或请求头名称不能为空': 'MCP environment variable and header names cannot be empty',
}))

const RULES = [
  [/^已安装同名技能：(.+?)(?:，.*)?$/, (m) => `A skill named "${m[1]}" is already installed; remove it before uploading a newer version`],
  [/^技能包内文件过多（上限 (\d+) 个）$/, (m) => `The skill package has too many files (limit ${m[1]})`],
  [/^压缩包内文件过多（上限 (\d+) 个）$/, (m) => `The archive has too many files (limit ${m[1]})`],
  [/^压缩包内文件过多（(\d+) 个，上限 (\d+) 个）$/, (m) => `The archive has too many files (${m[1]} files, limit ${m[2]})`],
  [/^文件数量过多（上限 (\d+) 个）$/, (m) => `Too many files (limit ${m[1]})`],
  [/^文件过大：(.+)$/, (m) => `File is too large: ${m[1]}`],
  [/^压缩包内文件过大：(.+)$/, (m) => `File in the archive is too large: ${m[1]}`],
  [/^不支持加密的压缩包：(.+)$/, (m) => `Encrypted archives are not supported: ${m[1]}`],
  [/^ZIP 文件数据不完整：(.+)$/, (m) => `ZIP file data is incomplete: ${m[1]}`],
  [/^不支持的压缩方式（(\d+)）：(.+)$/, (m) => `Unsupported compression method (${m[1]}): ${m[2]}`],
  [/^解压失败：(.+)（(.+)）$/, (m) => `Extraction failed: ${m[1]} (${translateEn(m[2])})`],
  [/^技能包内存在重复文件：(.+)$/, (m) => `The skill package contains a duplicate file: ${m[1]}`],
  [/^frontmatter 字段 "(.+)" 必须是布尔值$/, (m) => `Frontmatter field "${m[1]}" must be a boolean`],
  [/^技能名称 "(.+)" 不合法：只能使用小写字母、数字和连字符（例如 meeting-notes）$/, (m) => `Invalid skill name "${m[1]}": use lowercase letters, digits and hyphens (for example meeting-notes)`],
  [/^SKILL\.md 中的名称 "(.+)" 与索引中的 "(.+)" 不一致$/, (m) => `The name "${m[1]}" in SKILL.md does not match "${m[2]}" in the index`],
  [/^无法从链接安装技能：(.+)$/, (m) => `Could not install the skill from the link: ${translateEn(m[1])}`],
  [/^无法安装技能 "(.+)"：(.+)$/, (m) => `Could not install skill "${m[1]}": ${translateEn(m[2])}`],
  [/^无法读取此索引：(.*?)(（已尝试 (\d+) 个地址）)?$/, (m) => `Could not read this index: ${translateEn(m[1])}${m[3] ? ` (tried ${m[3]} addresses)` : ''}`],
  [/^无法读取索引：(.+)；自动发现也失败：(.+)$/, (m) => `Could not read the index: ${translateEn(m[1])}; automatic discovery also failed: ${translateEn(m[2])}`],
  [/^只支持 ([A-Z]+) 请求$/, (m) => `Only ${m[1]} requests are supported`],
  [/^无法连接管理控制台：(.+)$/, (m) => `Could not connect to the management console: ${translateEn(m[1])}`],
  [/^版本号格式无效：(.+)$/, (m) => `Invalid version: ${m[1]}`],
  [/^版本号不能低于已发布版本 (.+)$/, (m) => `The version cannot be lower than the published version ${m[1]}`],
  [/^版本 (.+) 已发布，请提升版本号$/, (m) => `Version ${m[1]} is already published; raise the version number`],
  [/^版本 (.+) 正在审核中，请提升版本号$/, (m) => `Version ${m[1]} is already under review; raise the version number`],
  [/^提交失败（(\d+)）$/, (m) => `Submission failed (HTTP ${m[1]})`],
  [/^读取提交状态失败（(\d+)）$/, (m) => `Could not read submission status (HTTP ${m[1]})`],
  [/^文件路径过长：(.+)$/, (m) => `File path is too long: ${m[1]}`],
  [/^无法读取技能文件：(.+)$/, (m) => `Could not read skill file: ${m[1]}`],
  [/^SKILL\.md 中的技能名称已变化，请重新安装后再提交$/, () => 'The skill name in SKILL.md changed; reinstall the skill before submitting'],
  [/^SKILL\.md 中的技能名称不能修改$/, () => 'The skill name in SKILL.md cannot be changed here'],
  [/^无法注册专家预设：(.+)$/, (m) => `Could not register the expert preset: ${translateEn(m[1])}`],
  [/^专家预设 ID 冲突：(.+)$/, (m) => `Expert preset ID conflict: ${m[1]}`],
  [/^无法保存专家：(.+)$/, (m) => `Could not save the expert: ${translateEn(m[1])}`],
  [/^不支持该 MCP 连接方式：(.+)$/, (m) => `Unsupported MCP transport: ${m[1]}`],
  [/^MCP 配置包含变量占位符，请替换为实际值：(.+)$/, (m) => `The MCP configuration contains the variable placeholder ${m[1]}; replace it with a concrete value`],
  [/^MCP 环境变量或请求头名称不被支持：(.+)$/, (m) => `Unsupported MCP environment variable or header name: ${m[1]}`],
  [/^MCP 环境变量或请求头的值不能为空：(.+)$/, (m) => `The MCP environment variable or header "${m[1]}" has an empty value`],
  [/^MCP 服务名称冲突：(.+)$/, (m) => `MCP server name conflict: "${m[1]}"`],
  [/^已存在同名 MCP 服务：(.+)$/, (m) => `An MCP server named "${m[1]}" already exists`],
]

function translateEn(message) {
  if (typeof message !== 'string' || !message) return message
  const exact = EXACT.get(message)
  if (exact !== undefined) return exact
  for (const [pattern, format] of RULES) {
    const match = pattern.exec(message)
    if (match) return format(match)
  }
  return message
}

export function localizeError(message, lang) {
  if (lang !== 'en') return message
  return translateEn(message)
}

/**
 * Translate `error` fields in a successful response without touching user data.
 */
export function localizeResult(value, lang) {
  if (lang !== 'en' || value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) {
    let changed = false
    const out = value.map((item) => {
      const next = localizeResult(item, lang)
      if (next !== item) changed = true
      return next
    })
    return changed ? out : value
  }
  let changed = false
  const out = {}
  for (const [key, item] of Object.entries(value)) {
    let next = item
    if (key === 'error' && typeof item === 'string' && item) {
      next = localizeError(item, lang)
    } else if (item !== null && typeof item === 'object') {
      next = localizeResult(item, lang)
    }
    if (next !== item) changed = true
    out[key] = next
  }
  return changed ? out : value
}
