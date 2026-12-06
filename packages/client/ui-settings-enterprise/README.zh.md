---
description: "私有化 DSH 部署的企业策略、额度、更新通道与私有插件市场设置页。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-settings-enterprise

[English](README.md) | 中文

## 概述

**设置 → 企业** 显示当前账号所属组织、本机设备信息、本月额度与本机用量、模型与客户端策略（含自定义端点访问范围）、已发布客户端更新与更新内容、私有插件市场、下发给本账号的企业插件，以及脱敏诊断导出。**插件 → 企业市场**作为首个 Tab 提供同一批下发插件的可安装卡片，并打开插件页的安装对话框，也支持外部安装来源。部署策略本身只读；Host 会重新启用已安装的必装插件。私有化组合把它与 [`enterprise-auth`](../../account/enterprise-auth/README.zh.md) 一起挂载；官方 profile 不包含本包。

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

浏览器半边还贡献 `plugins.tab` 中 id 为 `enterprise-market` 的条目，排在插件页自带 Tab 之前。它把策略下发的插件与 Host 插件管理器的 bundle 列表对应起来：未安装的插件按审核通过的 spec 提供「安装」，有更新来源的旧版本通过插件页的更新流程提供「更新」，已安装的插件提供「管理」。页头打开插件页通用的外部安装对话框，接受 npm、Git、tarball 或本地来源；所有路径都会在安装前执行 Host 的 DSH 版本与 bundle 要求检查。插件页上报的安装、更新与移除会使该 Tab 的列表失效并重新读取，卡片无需手动刷新即可跟随 profile 变化。

策略可读时，Host 在每次读取策略后向 `POST /api/enterprise/heartbeat` 上报本安装：通过凭据存储持久化的设备 ID、主机名、平台、架构、`clientVersion`，以及已应用的策略版本。管理控制台据此显示在线状态与策略确认；心跳与用量上报相互独立。当 profile 的 DeepSeek 供应商在 `apiKeyEnv` 中声明 `DSH_ENTERPRISE_GATEWAY_TOKEN` 时，Host 还会把当前会话访问令牌写入该引用，并在退出登录后清除，使部署方自有的模型网关无需用户配置即可认证每次请求。

Host 还会按策略评估本安装：`clientVersion` 低于 `minVersion`、设置了最低版本但无法确认版本、平台不在 `allowedPlatforms` 中，或已进入灰度但超过必装更新截止日期时，设备被标记为不合规。策略路由返回该评估，设置页逐项说明未满足要求，Shell 顶部提示会持续显示直到更新客户端或策略调整清除；控制台对每台已上报设备显示相同的合规状态。

策略开启用量上报时，Host 还会把每次已结算模型调用的 token 用量上报到 `POST /api/enterprise/usage`，按模型批量发送，失败后重试。上报成本为 0；部署方按配置的单价为目录中的模型计价。Host 还会独立保留按日、按模型的本地累计，无论上报是否成功，并发送到 `POST /api/enterprise/local-usage` 供控制台做自定义模型对账；页面据此显示今日与本月用量、近 7 天柱状图和最近一次成功上报时间。策略还会返回本月额度是否已用尽、部署方的超额动作（`WARN`、`BLOCK` 或 `DEGRADE`）以及降级模型；页面在额度旁展示该状态，部署方网关会在模型请求上执行该策略。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节——点击展开</summary>

Host 半边在数据到达浏览器之前校验部署响应：缺失或类型错误的模型、客户端策略、更新（含发布时间、强制截止、更新内容、暂停状态和灰度资格）、额度和索引字段会被归一化或拒绝。读取是单飞的，按 `pollIntervalMs` 轮询，也会在浏览器路由没有快照或页面要求刷新时触发。每一类失败只保留一条警告，避免轮询刷屏。索引地址变化时替换此前注入的地址而不是累积；写入 Settings 失败会记录并在下次读取时重试。

浏览器半边注册 id 为 `enterprise`、顺序为 `12` 的 `settings.section` 条目及其 `settings.section.icon` 图标。它相对 `document.baseURI` 读取策略路由，因此部署前缀和 Desktop 的 `dsh-app://app/` 来源都能工作，并在读取失败时保留最近一次成功快照。它展示下发插件的级别与安装状态、本机用量，以及只包含策略与设备信息的诊断导出。它还提供可选的 `enterpriseDeployment` 客户端服务（策略存储与 `ensure()` 读取），使模型设置页无需重复读取策略即可把已下发模型标记为内置模型，并以只读方式打开其提供商。浏览器半边还占用侧栏的 `settings.notice` 席位，显示组织、本月 Token 额度或额度用尽状态，以及可用的客户端更新的紧凑状态按钮；点击后打开本节。它的 `plugins.tab` 条目维护一个由插件管理器 `listBundles` 提供的 bundle 存储，在 Tab 首次打开时读取，并在转发的 `plugin-manager/changed` 事件与连接重置时刷新。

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
- **需要已登录会话。** 没有有效的 `enterprise-auth` 会话时 Host 路由返回 `503`，页面显示不可用状态。
- **策略在内存中。** Host 重启后缓存为空，会在下次登录或轮询时重新读取。
- **市场集成为可选。** 只有 profile 挂载 `plugin-market` 且其 Settings 文档可写时，私有索引才会出现在「发现」中。
- **移除需要索引对话框。** 部署停止下发索引时，不会移除此前 Host 进程加入的索引；请在「管理索引源」中手动删除。
- **用量成本由部署方计算。** Host 只上报 token 数量并把成本记为 0；部署方负责为这些调用计价。
- **设备身份依赖凭据存储。** 没有挂载凭据提供方时，Host 生成仅当前进程有效的 ID，控制台每次重启后会看到新设备。
- **客户端合规目前是提示性的。** 过期、不受支持或超过必装更新截止的安装会被上报并提示；拒绝会话需要等更新分发接入后再实现。
- **更新操作依赖 Desktop 预加载。** 存在 `dshDesktop.updates` 时更新卡片会打开 Shell 自带的更新器；纯浏览器部署只展示状态。
- **自定义端点访问范围仅展示。** `allowExternalEndpoints` 表示部署策略；本地端点校验由模型设置页负责。
- **模型网关属于部署方。** 本包只维护其访问令牌；代理与上游供应商密钥由部署方负责。
- **版本由启动器提供。** `clientVersion` 默认为空；打包应用通过 `DSH_CLIENT_VERSION` 传入。

<a id="dev-note"></a>
### 开发备注

无。
