---
description: "企业技能、专家与 MCP 库：在 DSH 左侧栏管理可复用技能，发现并注册专家 Agent 预设，发现并管理 MCP 服务。"
kind: "package-bundle"
---

# @deepseek-ai/dsh-client-ui-skills-library

[English](README.md) | 中文

## 概述

在左侧栏新增 **专家 · 技能 · MCP** 面板，包含三个页签：**技能**上传 `SKILL.md`、文件夹或 `.zip` 技能包，从链接与索引导入本地技能，并在对话中用 `/技能名` 引用；**专家**把本地专家角色注册为 Agent 预设，并可从索引导入本地专家；**MCP**通过连接器与 MCP 管理器管理当前 profile 的 MCP 服务行，并可从索引发现服务模板。本地导入与企业市场插件包相互独立：`@skills/*`、`@experts/*`、`@mcp/*` 只在「插件 → 企业市场」管理。Host 端通过 `ctx.skills` 注册已启用技能；该包只由私有化部署组合挂载。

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

发现源也可以写在 profile 的 `cordis.patch.yml`（或组合 `cordis.yml`）里，在挂载插件行的同时通过 `config` 预置：

```yaml
- id: skills-library
  config:
    sources:
      - https://example.com/skills-index.json
    expertSources:
      - https://example.com/experts/index.json
    mcpSources:
      - https://example.com/mcp/index.json
```

配置的发现源会在插件启动时自动加入技能、专家或 MCP 的「发现源」列表，并标记为「配置文件提供」，不能在界面中移除；修改配置后重载组合会同步增删这些来源。

打开左侧栏的「专家.技能.MCP」，面板默认进入「专家」页签。「上传技能」接受单个 `SKILL.md`、技能文件夹或 `.zip`；「从链接安装」读取 `SKILL.md` 直链或 GitHub / GitLab 的 blob、tree、仓库链接；「发现技能」读取 JSON 索引以及 GitHub / GitLab 仓库。启用后的技能加入会话技能目录，可用 `/技能名` 引用；目录行显示技能名称、描述和可选的何时使用提示；移除或停用后，新会话和后续目录观察不再列出该技能。若企业市场已启用同名技能插件，移除本地技能时会提示该企业市场插件仍在提供该技能，并指引到「插件 → 企业市场」停用或卸载。

**专家**页展示当前 Host 已添加的专家。添加专家会注册一个 `skills-expert-*` 的 Agent 预设：克隆当前标准组合，再按专家定义替换人设提示词、绑定技能（推荐或仅限所选）、绑定 profile 的 MCP 服务、限制工具能力、合并专家团成员人设与能力，并注入补充知识。「和专家对话」会使用该预设开启空白对话，同时应用专家默认的权限预设与模型，并在卡片上展示开场问题。自定义专家可填写名称、简介、分类和人设说明，也可通过同一表单编辑；已安装定义保存在技能状态旁的 `experts.json`，插件启动时会重新注册。点击专家卡片可打开详情弹窗，查看人设、技能、MCP、工具、权限、模型、专家团、开场问题和补充知识；绑定技能、绑定 MCP 和专家团成员是可点击的链接，会跳转到对应的技能、MCP 或专家页签，并选中该技能、打开该 MCP 服务详情或打开该专家详情。添加和编辑专家表单按基本信息、角色设定、能力配置、模型与开场分组，技能、MCP、专家团和工具使用可点选的标签。输入框左下角的 `+` 菜单为当前任务列出专家、技能和 MCP 服务，并保留原有的上传文件与调用指令入口。专家为单选并切换当前 Session 预设；技能与 MCP 为多选。选中项以引用 chip 显示在输入框权限控件（如「工作区内修改」）的右侧：点击 chip 主体重新打开对应面板，点 × 清除该项。发送时技能写成 `/技能名` 引用，MCP 则把所选服务名追加到任务提示词；已停用或连接失败的 MCP 服务在面板中置灰显示，点击后跳转到「插件 → 连接器」。

**专家**页有「已安装」和「发现源」两个子页，**MCP** 页有「推荐」和「发现源」两个子页。发现源可以是直接 JSON 地址或 GitHub / GitLab 仓库地址，仓库模式默认读取 `index.json`。专家索引包含 `experts` 数组，每个条目必须有 `title` 和 `prompt`，可选 `id`、`description`、`category`、`icon`、`tint`。从发现结果添加专家后会加入已安装列表；移除发现源不会卸载已经添加的专家。专家发现源保存在 `experts-sources.json`。点击发现结果中的专家卡片也会打开同样的详情弹窗，展示人设与能力摘要，未添加时提供「添加」操作。

**MCP**页列出当前 profile 的 MCP 服务行（与「插件 → 连接器」管理的是同一批行）、连接方式、状态以及推荐模板。添加服务会转交给连接器服务，因此凭据、OAuth、profile 行写入与版本校验继续沿用原有规则。**导入配置** 支持粘贴标准 `mcpServers` 对象（Claude Desktop、Cursor）或 `servers` 对象（VS Code）；弹窗会把每个条目预览为可导入、已存在或无效，`env` 与请求头的值会保存为凭据，可导入条目包含本地命令时需要确认，确认后通过连接器服务保存可导入条目。添加 MCP 表单按基础信息、连接配置和安全确认分组，连接方式通过两张卡片选择；基础信息可以填写可选的用途说明，它会排在服务器自己的指令之前写入模型看到的服务器提示词段落；本地 `stdio` 命令必须在添加弹窗中显式确认，启用本地服务前也会再次确认；需要 OAuth 的服务请在「插件 → 连接器」中配置。测试连接会调用 MCP 管理器对条目进行探测。MCP 索引接受 `servers` 数组、顶层数组，或标准的 `mcpServers` / `servers` 对象映射；每个条目必须有 `name` 和 `transport`（`stdio` 或 `streamable-http`），本地服务还需 `command`，远程服务需 http(s) `url`，可选 `args`、`envKeys`（或 `env` 对象的键名）和 `category`。添加发现的模板会打开正常的添加窗口，因此凭据和本地命令确认仍然生效。点击 MCP 服务卡片可打开详情弹窗，工具列表来自 MCP 管理器探测，查看服务 ID、用途说明、连接方式、连接目标、运行状态、来源与市场提交状态。点击推荐或发现源中的 MCP 模板卡片可打开详情弹窗，查看名称、分类、连接方式、命令或地址、参数、环境变量名和添加状态。MCP 发现源保存在 `mcp-sources.json`。

部署挂载 `enterprise-auth` 且用户已登录时，可以把已安装技能、专家和 MCP 服务提交到企业市场。技能打包为 `@skills/<技能名>`（`SKILL` 类型），专家打包为 `@experts/<专家 ID>`（`EXPERT_APP` 类型，内含人设、技能文件、工具限制与脱敏后的 MCP 配置），MCP 打包为 `@mcp/<服务名>`（`MCP` 类型，只含配置行，密钥以 `${credential:REF}` 引用）。列表行和详情标题显示审核状态：审核中或已上架的版本不再显示提交按钮，被驳回的版本提供重新提交。管理员审核通过后，其他客户端在「插件 → 企业市场」安装插件包，其技能提供方、Agent 预设或 MCP 服务行会在对方客户端生效。专家编辑和 MCP 提交在版本号留空时自动使用下一个补丁版本，并结合账号已有的提交记录校验：低于已发布版本、与审核中或已上架版本相同的版本号会被拒绝。技能可原地编辑 `SKILL.md`，版本号留空时默认递增到下一个补丁版本，并按同一规则校验版本号。

每个已安装技能、专家和已配置 MCP 服务还会分别以 `@skills/<技能名>`、`@experts/<专家 ID>`、`@mcp/<服务名>` 插件包随设备心跳上报，因此管理控制台插件市场会像统计已安装插件一样记录它们的安装数量；专家会话中的每条用户消息计入对应专家的调用，MCP 工具调用计入对应 MCP 服务的调用。技能、专家和 MCP 的卡片与详情弹窗只显示各自的市场提交状态；已安装设备数、下载次数与调用次数只在「插件 → 企业市场」中展示。通过企业市场安装的专家包注册的 `skills-expert-*` 预设也会出现在「专家」页的「已安装」列表中，标记为「来自企业市场」，管理入口同样在「插件 → 企业市场」。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>Implementation details — click to expand</summary>

Host 端把技能和发现源保存在 `$DSH_HOME/skills-library/`（`state.json` 与每个技能一个目录），以优先级 450 注册 `skills-library` 技能提供方，使项目技能仍然优先，并通过 `ctx.webServer` 提供 `/skills-library/api/*`。上传、链接和索引 installer 共用路径安全的文件准备步骤，使用小型 YAML 子集解析器读取 `SKILL.md` frontmatter；发现源及缓存的索引与已安装技能一起持久化。`skillsLibrary` 服务还会按企业市场包名返回本地技能、专家与非继承的 profile MCP 服务行，供企业设置提示同名冲突。浏览器端注册输入框 `+` slot、引用 chip 列表和一个 `uiConversation.composerPrompt` 贡献；选择按 Session 保存在插件闭包中，Host 仍按既有方式展开 `/技能名` 引用。

企业提交流程通过可选的 `enterpriseSessions` 服务读取当前登录会话，把技能、专家或 MCP 配置包装为 DSH 插件包并 POST 到 `/api/enterprise/plugin-submissions`，分别以 `SKILL`、`EXPERT_APP`、`MCP` 类型上传；MCP 与专家内的密钥会替换为 `${credential:REF}` 模板。提交状态读取当前账号的提交记录，并按 `@skills/*`、`@experts/*`、`@mcp/*` 作用域筛选。专家提交包内嵌生成的预设注册插件，安装后通过 `agentPresets` 与 `configEditor` 克隆标准预设并注册。未启用 `enterprise-auth` 的部署隐藏提交操作。

专家运行时通过 `configEditor.configuration()` 找到当前运行的 `standard` Agent 预设，克隆它的插件列表，把 `@deepseek-ai/dsh-persona` 的提示词替换为专家说明，再通过 `agentPresets.register()` 注册；插件卸载时会销毁这些预设注册，Agent 预设设置页会过滤这些 `skills-expert-*` 预设，由「专家」页统一管理。MCP 辅助逻辑使用 `connectors.watchServers()` 取一次性快照，使用 `connectors.saveServer()`、`removeServer()`、`setServerEnabled()` 提交变更，探测连接使用 `mcpManager.probe()`；快照只取第一个值，不长期持有流。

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
- **审核通过后作为插件包分发** — 企业市场以 `@skills/<name>`、`@experts/<id>`、`@mcp/<name>` 插件包分发所提交内容，其他客户端通过插件页安装并加载对应提供方、Agent 预设或 MCP 服务行，而不是加入本机「技能库」或「专家」的本地列表。
- **只支持 frontmatter 常用子集** — 内置解析器覆盖 SKILL.md 常见 YAML 写法；复杂 YAML 特性会被拒绝或忽略。
- **发现源可配置但默认不由插件内置** — 插件本身不内置来源；部署方可通过插件 `config` 预设（桌面端打包已预设），用户也可以自行添加 JSON 或 Git 来源。这两个目录的仓库来源读取 `index.json`（或指定路径），不会自动扫描其他文件布局。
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
