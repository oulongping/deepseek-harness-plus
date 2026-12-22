---
description: "私有化 DSH 部署的企业策略、额度、更新通道与私有插件市场设置页。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-settings-enterprise

[English](README.md) | 中文

## 概述

设置中提供五个企业页面：**账号与设备**、**企业策略**、**用量与额度**、**更新** 和 **诊断**。它们显示当前账号所属组织、部门、角色、实例与设备信息；模型与客户端策略（含诊断日志上传）；本月额度、服务端成本、本机用量与上报状态；已发布客户端更新、更新内容与发布历史；私有插件市场；下发给本账号的企业插件；以及脱敏诊断导出。**插件 → 企业市场**作为首个 Tab 提供同一批下发插件的可安装卡片，并打开插件页的安装对话框，也支持外部安装来源。部署策略本身只读；Host 会重新启用已安装的必装插件。私有化组合把它与 [`enterprise-auth`](../../account/enterprise-auth/README.zh.md) 一起挂载；官方 profile 不包含本包。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与后续工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

在私有 profile 的 `enterprise-auth` 之后插入一行：

```yaml
- insert:
    - id: enterprise-settings
      name: '@deepseek-ai/dsh-client-ui-settings-enterprise'
      config:
        pollIntervalMs: 60000
        requestTimeoutMs: 10000
        publishPluginIndex: true
        clientVersion: 0.2.3
```

Host 半边需要 `enterprise-auth` 提供的 `enterpriseSessions` 服务和 `webServer`。它使用当前会话的 bearer token 与 `x-dsh-device-id` 中的本安装 ID 从 issuer 读取 `GET /api/enterprise/config`，为浏览器缓存规范化后的策略，并且只对已认证页面应答 `GET /api/enterprise/policy`。部署方用该 ID 判定本安装是否进入已发布更新的灰度范围。开启 `publishPluginIndex` 时，每次成功读取还会把部署下发的 `pluginIndexUrl` 加入 Host 插件市场，与用户自己的索引源并存；这需要可选的 [`plugin-market`](../../boot/plugin-market/README.zh.md) 服务，没有它页面仍可使用。profile 同时挂载 [`plugin-manager`](../../boot/plugin-manager/README.zh.md) 时，Host 还会读取每个下发插件的安装状态，重新启用策略标记为必装且已安装的插件，并把状态返回页面。

页面在打开时和手动刷新时读取；刷新失败会保留最近同步的策略并显示提示。复制索引地址使用浏览器剪贴板。

浏览器半边还贡献 `plugins.tab` 中 id 为 `enterprise-market` 的条目，排在插件页自带 Tab 之前。它把策略下发的插件与 Host 插件管理器的 bundle 列表对应起来：未安装的插件按审核通过的 spec 提供「安装」，有更新来源的旧版本通过插件页的更新流程提供「更新」，已安装的插件提供「管理」。页头打开插件页通用的外部安装对话框，接受 npm、Git、tarball 或本地来源；所有路径都会在安装前执行 Host 的 DSH 版本与 bundle 要求检查。插件页上报的安装、更新与移除会使该 Tab 的列表失效并重新读取，卡片无需手动刷新即可跟随 profile 变化。每张插件卡片显示策略下发的该包已安装设备数、下载次数与调用次数；`@experts/*`、`@mcp/*`、`@skills/*` 包还会显示「专家应用」「MCP」「技能」类型标签，便于在企业市场中识别专家与 MCP 条目。列表每次渲染 20 张卡片；筛选结果超过 20 条时，网格下方显示「更多」按钮，每次点击再加载 20 条，直到显示全部匹配插件。网格上方的搜索框按名称、包名、类型与分发标签以及简介过滤卡片，并在搜索词变化时把可见条数重置为前 20 条。

已安装第三方插件的详情页提供「提交到企业市场」：当前登录账号已提交过的插件包或已安装版本，会在插件卡片与详情页标题旁显示状态标签（「已提交 · 审核中」「已上架」「已驳回」「已下架」，或已提交旧版本时的「v<版本> 已提交」）；当已安装版本正在审核或已上架时，详情页操作区改为显示状态而不再提供提交按钮；被驳回的版本提供重新提交，存在旧版本提交记录时按钮旁会注明。Host 打包已安装的插件目录，并使用当前登录会话上传；管理控制台把该版本列为待审核。提交的显示名称、说明与详情介绍取自插件包的 `locale/*.json` 中 `meta` 字段（中文优先于英文，其次其他语言），缺失时回退到旧的 `dsh.bundle.title` 与 `package.json` 的 `description`，详情介绍回退到插件包 README，使管理端与客户端插件列表及详情页显示同一名称与介绍。管理员下载并审核通过后，策略会下发托管的 tarball 地址，其他已登录客户端即可在「企业市场」安装。待审核的上传不会出现在公开插件包地址或「发现」索引中。必装插件只从已验签的包安装；部署方未发布分发公钥时，缺失的必装插件会拒绝安装并记录失败，而不再静默跳过。

策略可读时，Host 在每次读取策略后向 `POST /api/enterprise/heartbeat` 上报本安装：通过凭据存储持久化的设备 ID、主机名、平台、架构、`clientVersion`（启动器提供的 `DSH_CLIENT_VERSION`；未提供时为本 harness 发布版本）、已应用的策略版本，插件管理器列出的 profile 已安装插件包名与版本，以及技能库中已安装技能、专家和已配置 MCP 服务所对应的 `@skills/<技能名>`、`@experts/<专家 ID>`、`@mcp/<服务名>`；未挂载任何来源或读取失败时省略该字段。管理控制台据此显示在线状态、策略确认以及每个插件和技能包的已安装设备数；心跳与用量上报相互独立。当 profile 的 DeepSeek 供应商在 `apiKeyEnv` 中声明 `DSH_ENTERPRISE_GATEWAY_TOKEN` 时，Host 还会把当前会话访问令牌写入该引用，并在退出登录后清除；每次通过认证的策略读取都会刷新它，使登录后立即发送的消息也能取到凭证。部署方自有的模型网关因此无需用户配置即可认证每次请求。

策略不可读时，浏览器半边提供 `modelSignIn` 服务：对话输入区暂存首条消息、打开部署登录，并在会话验证成功后发送该消息；取消或失败会把文本留在输入区。Desktop Shell 中已打开的工作区保持挂载，验证通过的会话替换 Desktop 凭证，并就地重新读取策略。普通浏览器通过跳转到部署登录页完成登录，保留的草稿可再次发送。

Host 会把最近一次成功读取的策略快照缓存到 `$DSH_HOME/enterprise-policy-cache.json`（或 `~/.dsh`），并按登录主体隔离，因此 Host 重启或部署端短暂不可用时仍会沿用上次策略与工具策略，直到实时读取成功；收到 `CLIENT_UNAUTHORIZED` 时清除缓存。Host 还会按策略评估本安装：`clientVersion` 低于 `minVersion`、平台不在 `allowedPlatforms` 中，或已进入灰度但超过必装更新截止日期时，设备被标记为不合规。策略路由返回该评估，设置页逐项说明未满足要求，Shell 顶部提示会持续显示直到更新客户端或策略调整清除。不合规或部署方报告本安装已被撤销时，Host 会清除网关令牌凭据，模型调用会被阻断，直到安装恢复合规或设备被恢复；控制台对每台已上报设备显示相同的合规与撤销状态。

策略还会携带当前账号部门范围生效的工具策略。Host 通过 `agent.ctx.tools.restrict` 应用到每个已创建的 agent，并在每次策略刷新后重新应用，使被禁止或不在允许列表中的工具对模型不可见。诊断页可以把同一份脱敏策略与设备信息上传到 `POST /api/enterprise/diagnostics`，控制台可查看、检查和删除这些报告。

策略开启用量上报时，Host 还会把每次已结算模型调用的 token 用量上报到 `POST /api/enterprise/usage`，按模型批量发送，失败后重试。上报成本为 0；部署方按配置的单价为目录中的模型计价。Host 还会独立保留按日、按模型的本地累计，无论上报是否成功，并把它们保存在安装凭据记录中以便 Host 重启后继续使用，同时发送到 `POST /api/enterprise/local-usage` 供控制台做自定义模型对账；页面据此显示今日与本月用量、近 7 天柱状图和最近一次成功上报时间。Host 还会把每次已完成的工具调用记到注册该工具的 Loader 包名下，并记录每次技能加载（模型的 `skill` 工具或用户 `/name` 调用）、专家会话中的用户消息（记为对应 `@experts/*` 包）以及成功的 MCP 工具调用（按 `mcp__<serverName>__*` 记为 `@mcp/<serverName>`），在本地保留 31 天，同时把最近 7 天的累计调用次数上报到 `POST /api/enterprise/plugin-usage`，页面据此显示策略下发的每个插件下载次数与调用次数。策略还会返回本月额度是否已用尽、部署方的超额动作（`WARN`、`BLOCK` 或 `DEGRADE`）以及降级模型；页面在额度旁展示该状态，部署方网关会在模型请求上执行该策略。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节——点击展开</summary>

Host 半边在数据到达浏览器之前校验部署响应：缺失或类型错误的模型、客户端策略、更新（含发布时间、强制截止、更新内容、暂停状态和灰度资格）、额度和索引字段会被归一化或拒绝。读取是单飞的，按 `pollIntervalMs` 轮询，也会在浏览器路由没有快照或页面要求刷新时触发。每一类失败只保留一条警告，避免轮询刷屏。索引地址变化时替换此前注入的地址而不是累积；写入 Settings 失败会记录并在下次读取时重试。

浏览器半边注册五个 `settings.section` 条目及其 `settings.section.icon` 图标：`account-device` 顺序 21、`enterprise-policy` 顺序 22、`enterprise-usage` 顺序 23、`enterprise-update` 顺序 24、`enterprise-diagnostics` 顺序 26。它相对 `document.baseURI` 读取策略路由，因此部署前缀和 Desktop 的 `dsh-app://app/` 来源都能工作，并在读取失败时保留最近一次成功快照。账号页显示部署下发的部门、团队、角色、实例与最后一次心跳时间；策略页把白名单中的模型都标记为内置，并展示用量上报、诊断日志与合规状态；用量页增加今日 Token、服务端本月成本、上报状态、额度进度与本机按日/按模型统计；更新页增加最近检查时间与当前渠道的发布历史，并在本机版本已是该发布版本时标记「已是最新」并隐藏更新操作；诊断页只导出策略与设备信息。该半边还提供可选的 `deploymentModels` 客户端服务（策略存储与 `ensure()` 读取），使模型设置页无需重复读取策略即可把已下发模型标记为内置模型，并以只读方式打开其提供商。浏览器半边还占用侧栏的 `settings.notice` 席位，显示一张默认收起为组织名、额度用尽或更新提示与展开控件的状态卡片；展开后显示本月 Token 额度与打开用量页的快捷入口，且该提示会按定时器与窗口回到前台时重新读取 Host 策略缓存，从而跟随新发布的版本。它还填补私有 profile 停用官方账号插件后空出的 `settings.launcher` 席位：没有保留身份且策略不可读时，席位只显示一个直接「登录」行；否则显示已登录身份的首字母与姓名，菜单可打开设置、账号页并退出部署会话；当策略发布了当前安装可用的更新且 Shell 自身尚未显示更新状态时，姓名右侧会出现紧凑的「更新」按钮，点击直接打开 Shell 更新器下载并安装。它的 `plugins.tab` 条目维护一个由插件管理器 `listBundles` 提供的 bundle 存储，在 Tab 首次打开时读取，并在转发的 `plugin-manager/changed` 事件与连接重置时刷新。在桌面客户端启动到新发布的版本后，一个非模态的 `main.overlay` 视图会覆盖中间聊天列，以 Markdown 渲染该版本的更新内容（侧栏与右侧列保持可见），直到用户关闭；已关闭的版本会被记住，不再重复显示。

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [企业认证](../../account/enterprise-auth/README.zh.md)——OIDC 登录、会话与 `enterpriseSessions` 服务。
- [插件市场](../../boot/plugin-market/README.zh.md)——Host 索引源与「发现」页。
- [设置](../ui-settings/README.zh.md)——设置分区注册与 slot。

<a id="model-experience"></a>
## 模型体验

无。本包只在浏览器中呈现部署策略，不注册提示词、工具或 Session 事件。

#### KV Cache 影响

无；模型请求内容不变。

## 已知限制与后续工作

<a id="known-limitations-and-deferred-work"></a>

- **部署策略只读。** 页面展示策略；修改策略属于管理控制台。Host 只会通过 profile 的插件管理器重新启用已安装的必装插件。
- **安装依赖插件页。** 企业市场注册到 `plugins.tab` 并调用插件页的对话框；没有挂载 `ui-plugin-manager` 的 profile 只显示设置分区，其插件行仅作展示。
- **上传的插件包使用 MinIO 或认证数据库。** 配置 MinIO 的部署把插件包保存在 MinIO；否则其 base64 内容仍保存在认证数据库。托管地址使用部署 issuer，客户端必须能访问该主机；单个插件包上限为 20 MB。
- **提交范围是已安装的第三方插件。** DSH 内置 bundle 以及无法解析安装目录的包会被拒绝。
- **需要已登录会话。** 没有有效的 `enterprise-auth` 会话时 Host 路由会拒绝读取，页面不可用状态会同时提供「登录」与重试。首次读取不可用时会按退避间隔自动重试数次，并在窗口重新聚焦时再次重试，因此 Desktop 启动后恢复的会话无需再次点击登录即可显示。
- **策略缓存按主体持久化到磁盘。** Host 重启后仍保留最近一次成功读取的快照，直到实时读取成功；缓存只包含策略与身份元数据，不包含凭据。
- **市场集成为可选。** 只有 profile 挂载 `plugin-market` 且其 Settings 文档可写时，私有索引才会出现在「发现」中。
- **移除需要索引对话框。** 部署停止下发索引时，不会移除此前 Host 进程加入的索引；请在「管理索引源」中手动删除。
- **用量成本由部署方计算。** Host 只上报 token 数量并把成本记为 0；部署方负责为这些调用计价。
- **设备身份依赖凭据存储。** 没有挂载凭据提供方时，Host 生成仅当前进程有效的 ID，控制台每次重启后会看到新设备。
- **客户端合规阻断的是模型网关，不是 Host 会话。** 不合规或已被撤销的安装会清除网关令牌并显示 Shell 提示；Host 仍可读取以便更新，恢复合规或恢复设备后会在下次策略读取时恢复模型访问。
- **更新操作依赖 Desktop 预加载。** 存在 `dshDesktop.updates` 时更新卡片会打开 Shell 自带的更新器；纯浏览器部署只展示状态。
- **页面内退出登录会清除部署会话。** 账号页结束会话；Desktop Shell 中工作区继续由 Desktop 凭证保持打开，侧栏回到未登录状态，浏览器部署则重新加载并由 Host 重定向到登录页。没有可用策略时，侧栏和页面都提供「登录」；未登录时发送消息会打开登录，并在成功后自动发送。取消 Desktop 登录会保留工作区由 Desktop 凭证建立的会话。
- **账号与发布字段取决于部署方。** 角色、部门、实例、心跳时间、诊断上传与更新历史仅在认证服务返回时显示；页面不会伪造缺失值。
- **自定义端点访问范围仅展示。** `allowExternalEndpoints` 表示部署策略；本地端点校验由模型设置页负责。
- **模型网关属于部署方。** 本包只维护其访问令牌；代理与上游供应商密钥由部署方负责。
- **版本来自启动器或 harness 发布。** 启动器未传入 `DSH_CLIENT_VERSION` 时 `clientVersion` 保持为空；空值会回退到本 harness 的发布版本，而不是让客户端策略无法确认版本。

<a id="dev-note"></a>
### 开发备注

无。
