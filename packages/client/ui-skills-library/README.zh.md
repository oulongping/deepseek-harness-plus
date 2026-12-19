---
description: "企业技能库：在 DSH 左侧栏管理可复用技能，并将已安装技能提交到企业市场。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-skills-library

[English](README.md) | 中文

## Summary

在左侧栏新增「技能库」面板：上传 `SKILL.md`、技能文件夹或 `.zip` 技能包，从链接或 JSON / Git 索引安装技能，启用或移除已安装技能，并在对话中用 `/技能名` 引用。Host 端通过 `ctx.skills` 注册已启用技能，并把已安装技能打包为最小插件包提交到私有部署的企业市场。该包只由私有化部署组合挂载，官方 profile 不包含它。

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

私有化部署组合插入该插件行，profile 也可以把该包加入 `dsh.profile.bundles`；无需用户配置：

```yaml
- id: skills-library
  name: '@deepseek-ai/dsh-client-ui-skills-library'
```

打开左侧栏的「技能库」。「上传技能」接受单个 `SKILL.md`、技能文件夹或 `.zip`；「从链接安装」读取 `SKILL.md` 直链或 GitHub / GitLab 的 blob、tree、仓库链接；「发现技能」读取 JSON 索引以及 GitHub / GitLab 仓库。启用后的技能加入会话技能目录，可用 `/技能名` 引用；移除或停用后，新会话和后续目录观察不再列出该技能。

部署挂载 `enterprise-auth` 且用户已登录时，详情操作区可以提交已安装技能到企业市场。Host 把技能目录打包为名为 `@skills/<技能名>` 的插件包，通过现有的插件提交接口以 `SKILL` 类型上传。列表行和详情标题显示审核状态：审核中或已上架的版本不再显示提交按钮，被驳回的版本提供重新提交。管理员审核通过后，其他客户端在「插件 → 企业市场」安装插件包，其技能提供方会在对方的技能目录中提供该技能。

每个已安装技能还会以对应的 `@skills/<技能名>` 插件包随设备心跳上报，因此管理控制台插件市场会像统计已安装插件一样记录技能安装数量。

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation details — click to expand</summary>

Host 端把技能和发现源保存在 `$DSH_HOME/skills-library/`（`state.json` 与每个技能一个目录），以优先级 450 注册 `skills-library` 技能提供方，使项目技能仍然优先，并通过 `ctx.webServer` 提供 `/skills-library/api/*`。上传、链接和索引 installer 共用路径安全的文件准备步骤，使用小型 YAML 子集解析器读取 `SKILL.md` frontmatter；发现源及缓存的索引与已安装技能一起持久化。

企业提交流程通过可选的 `enterpriseSessions` 服务读取当前登录会话，把技能文件包装为带生成技能提供方的 DSH 插件包，并以 `SKILL` 类型 POST 到 `/api/enterprise/plugin-submissions`。提交状态读取当前账号的提交记录，并筛选 `@skills/*` 包。未启用 `enterprise-auth` 的部署隐藏提交操作。

浏览器端注册 `sidebar.panellist` 入口和以 `skills-library` 为 key 的 `main` 面板，使用现有 slots 与 locale 服务渲染已安装和发现视图；样式表与图标表打入客户端 bundle。

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Skill 子系统](../../../docs/subsystems/skills.zh.md) — 提供方、目录发布与面向模型的 skill 工具。
- [企业设置](../ui-settings-enterprise/README.zh.md) — 企业市场页面与已安装插件管理。
- [企业认证](../../account/enterprise-auth/README.zh.md) — 提交使用的 `enterpriseSessions` 服务。

<a id="model-experience"></a>
## Model Experience

Indirectly, through the Session skill catalog and skill tool, which list enabled library skills and load their bodies.

#### KV Cache effect

启用、停用、安装或移除技能都会使技能目录失效；之后的请求追加一份新的目录，较早请求的 token 保持不变。

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **只在本地存储** — 技能、发现源和缓存的索引保存在各 Host 的 `$DSH_HOME/skills-library/`，不会在设备间同步。
- **导入的技能可能包含可执行内容** — 安装只校验包结构，不执行脚本，但技能指令与随附脚本可以引导模型；只安装可信来源。
- **企业提交需要已登录会话** — 未启用 `enterprise-auth` 或未登录时操作会以本地化原因失败；提交上限为 20 MB 且需要管理员审核。
- **审核通过后作为插件包分发** — 企业市场以 `@skills/<name>` 插件包分发所提交技能，其他客户端通过插件页安装并加载其技能提供方，而不是加入本机「技能库」的本地列表。
- **只支持 frontmatter 常用子集** — 内置解析器覆盖 SKILL.md 常见 YAML 写法；复杂 YAML 特性会被拒绝或忽略。
- **仅用于私有化部署** — 官方 DSH profile 不挂载本包。

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

运行 `pnpm run test -- packages/client/ui-skills-library/tests` 执行包测试，运行 `pnpm run build:artifacts` 重新生成 `lib/index.js` 与 `lib/client.js`。

</details>
