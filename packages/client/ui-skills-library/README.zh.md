---
description: "企业技能、专家与 MCP 库：在 DSH 左侧栏管理可复用技能，发现并注册专家 Agent 预设，发现并管理 MCP 服务。"
kind: "package-bundle"
---

# @deepseek-ai/dsh-client-ui-skills-library

[English](README.md) | 中文

## 概述

在左侧栏新增 **专家 · 技能 · MCP** 面板，包含三个页签：**技能**上传 `SKILL.md`、文件夹或 `.zip` 技能包，从链接与索引安装技能，并在对话中用 `/技能名` 引用；**专家**把专家角色注册为 Agent 预设，并可从索引发现专家；**MCP**通过连接器与 MCP 管理器管理当前 profile 的 MCP 服务行，并可从索引发现服务模板。Host 端通过 `ctx.skills` 注册已启用技能，并把技能打包为插件包提交到私有部署的企业市场。该包只由私有化部署组合挂载。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

私有化部署组合插入该插件行，profile 也可以把该包加入 `dsh.profile.bundles`；无需用户配置：

```yaml
- id: skills-library
  name: '@deepseek-ai/dsh-client-ui-skills-library'
```

打开左侧栏的「专家.技能.MCP」。「上传技能」接受单个 `SKILL.md`、技能文件夹或 `.zip`；「从链接安装」读取 `SKILL.md` 直链或 GitHub / GitLab 的 blob、tree、仓库链接；「发现技能」读取 JSON 索引以及 GitHub / GitLab 仓库。启用后的技能加入会话技能目录，可用 `/技能名` 引用；移除或停用后，新会话和后续目录观察不再列出该技能。

**专家**页展示内置目录和当前 Host 已添加的专家。添加专家会注册一个 `skills-expert-*` 的 Agent 预设：克隆当前标准组合的全部插件，只替换其中的人设提示词。「和专家对话」会使用该预设开启空白对话。自定义专家可填写名称、简介、分类和人设说明；已安装定义保存在技能状态旁的 `experts.json`，插件启动时会重新注册。

**专家**页和 **MCP** 页都有「推荐」和「发现源」两个子页。发现源可以是直接 JSON 地址或 GitHub / GitLab 仓库地址，仓库模式默认读取 `index.json`。专家索引包含 `experts` 数组，每个条目必须有 `title` 和 `prompt`，可选 `id`、`description`、`category`、`icon`、`tint`。从发现结果添加专家会像内置专家一样安装；移除发现源不会卸载已经添加的专家。专家发现源保存在 `experts-sources.json`。

**MCP**页列出当前 profile 的 MCP 服务行（与「插件 → 连接器」管理的是同一批行）、连接方式、状态以及推荐模板。添加服务会转交给连接器服务，因此凭据、OAuth、profile 行写入与版本校验继续沿用原有规则。本地 `stdio` 命令必须在添加弹窗中显式确认，启用本地服务前也会再次确认；需要 OAuth 的服务请在「插件 → 连接器」中配置。测试连接会调用 MCP 管理器对条目进行探测。MCP 索引包含 `servers` 数组，每个条目必须有 `name` 和 `transport`（`stdio` 或 `streamable-http`），本地服务还需 `command`，远程服务需 http(s) `url`，可选 `args`、`envKeys`、`category`。添加发现的模板会打开正常的添加窗口，因此凭据和本地命令确认仍然生效。MCP 发现源保存在 `mcp-sources.json`。

部署挂载 `enterprise-auth` 且用户已登录时，详情操作区可以提交已安装技能到企业市场。Host 把技能目录打包为名为 `@skills/<技能名>` 的插件包，通过现有的插件提交接口以 `SKILL` 类型上传。列表行和详情标题显示审核状态：审核中或已上架的版本不再显示提交按钮，被驳回的版本提供重新提交。管理员审核通过后，其他客户端在「插件 → 企业市场」安装插件包，其技能提供方会在对方的技能目录中提供该技能。

每个已安装技能还会以对应的 `@skills/<技能名>` 插件包随设备心跳上报，因此管理控制台插件市场会像统计已安装插件一样记录技能安装数量。当部署策略可读时，技能列表行与详情页顶部还会显示该技能的已安装设备数、下载次数与调用次数（取自 Host 的企业策略快照）。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>Implementation details — click to expand</summary>

Host 端把技能和发现源保存在 `$DSH_HOME/skills-library/`（`state.json` 与每个技能一个目录），以优先级 450 注册 `skills-library` 技能提供方，使项目技能仍然优先，并通过 `ctx.webServer` 提供 `/skills-library/api/*`。上传、链接和索引 installer 共用路径安全的文件准备步骤，使用小型 YAML 子集解析器读取 `SKILL.md` frontmatter；发现源及缓存的索引与已安装技能一起持久化。

企业提交流程通过可选的 `enterpriseSessions` 服务读取当前登录会话，把技能文件包装为带生成技能提供方的 DSH 插件包，并以 `SKILL` 类型 POST 到 `/api/enterprise/plugin-submissions`。提交状态读取当前账号的提交记录，并筛选 `@skills/*` 包。未启用 `enterprise-auth` 的部署隐藏提交操作。

专家运行时通过 `configEditor.configuration()` 找到当前运行的 `standard` Agent 预设，克隆它的插件列表，把 `@deepseek-ai/dsh-persona` 的提示词替换为专家说明，再通过 `agentPresets.register()` 注册；插件卸载时会销毁这些预设注册。MCP 辅助逻辑使用 `connectors.watchServers()` 取一次性快照，使用 `connectors.saveServer()`、`removeServer()`、`setServerEnabled()` 提交变更，探测连接使用 `mcpManager.probe()`；快照只取第一个值，不长期持有流。

专家和 MCP 的发现源复用技能发现源的地址规范化逻辑，但拥有独立的存储、路由命名空间、JSON 解析器和内存缓存。Git 来源从默认分支读取配置的索引路径（默认 `index.json`）；直接 JSON 来源使用其 URL。索引条目会经过校验，无效条目会被跳过并计数。发现安装的专家记录会在 `experts.json` 中保存来源标题、来源 ID 和条目 ID；MCP 发现条目接入现有的连接器添加流程，不会自动安装。

浏览器端注册 `sidebar.panellist` 入口和以 `skills-library` 为 key 的 `main` 面板。主面板在共享的 **专家 / 技能 / MCP** 页签下包裹原有技能视图，不改变技能的上传、安装、发现、提供方与提交逻辑。新增的专家和 MCP 视图复用现有 slots 与 locale 服务；样式和图标打入客户端 bundle。

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [Skill 子系统](../../../docs/subsystems/skills.zh.md) — 提供方、目录发布与面向模型的 skill 工具。
- [企业设置](../ui-settings-enterprise/README.zh.md) — 企业市场页面与已安装插件管理。
- [企业认证](../../account/enterprise-auth/README.zh.md) — 提交使用的 `enterpriseSessions` 服务。

<a id="model-experience"></a>
## 模型体验

Indirectly, through the Session skill catalog and skill tool, which list enabled library skills and load their bodies.

#### KV Cache effect

启用、停用、安装或移除技能都会使技能目录失效；之后的请求追加一份新的目录，较早请求的 token 保持不变。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- **只在本地存储** — 技能、专家、发现源（`state.json`、`experts.json`、`experts-sources.json`、`mcp-sources.json`）和缓存的索引保存在各 Host 的 `$DSH_HOME/skills-library/`，不会在设备间同步。
- **导入的技能可能包含可执行内容** — 安装只校验包结构，不执行脚本，但技能指令与随附脚本可以引导模型；只安装可信来源。
- **企业提交需要已登录会话** — 未启用 `enterprise-auth` 或未登录时操作会以本地化原因失败；提交上限为 20 MB 且需要管理员审核。
- **审核通过后作为插件包分发** — 企业市场以 `@skills/<name>` 插件包分发所提交技能，其他客户端通过插件页安装并加载其技能提供方，而不是加入本机「技能库」的本地列表。
- **只支持 frontmatter 常用子集** — 内置解析器覆盖 SKILL.md 常见 YAML 写法；复杂 YAML 特性会被拒绝或忽略。
- **没有预配置发现源** — 专家和 MCP 的发现源初始为空；用户需自行添加 JSON 或 Git 来源。这两个目录的仓库来源读取 `index.json`（或指定路径），不会自动扫描其他文件布局。
- **第三方人设与模板属于不可信输入** — 发现的专家会获得标准 Agent 预设授予的工具权限，发现的 MCP 模板可能运行本地命令或连接远程服务；添加前请检查来源索引。
- **仅用于私有化部署** — 官方 DSH profile 不挂载本包。
- **专家预设归插件所有** — 已添加专家只在本插件启用期间注册为 Agent 预设，插件启动时会从 `experts.json` 重新注册；移除插件会移除其预设，记录了这些预设的旧会话可能无法继续解析。
- **MCP 依赖连接器和 MCP 管理器服务** — MCP 页通过连接器服务管理 profile 的 MCP 服务行。未启用 `@deepseek-ai/dsh-client-ui-connectors` 或缺少 `@deepseek-ai/dsh-mcp-manager` 时会显示不可用提示。这里可以启用、停用、测试或移除已有服务行，但编辑凭据与 OAuth 仍需在「插件 → 连接器」中完成。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>Working context for maintainers — click to expand</summary>

运行 `pnpm run test -- packages/client/ui-skills-library/tests` 执行包测试，运行 `pnpm run build:artifacts` 重新生成 `lib/index.js` 与 `lib/client.js`。

</details>
