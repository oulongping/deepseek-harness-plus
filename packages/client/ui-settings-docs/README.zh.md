---
description: "产品文档设置页：随客户端离线分发的官方文档站点。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-settings-docs

[English](README.md) | 中文

## 概述

设置中新增 **产品文档** 页面，内嵌随客户端分发的官方文档站点。页面是一个全高框架，默认打开 `/docs/guide/quickstart`，并提供 **在浏览器中打开** 操作，在新浏览器标签页中打开当前文档页；内嵌站点保留自己的入门、开发、参考、搜索、代码组、图表、图片和主题。所有内容都由应用的静态资源提供，不依赖公网，也不依赖已登录的 Host。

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

打开设置并选择 **产品文档**，页面会打开随客户端打包的中文文档快速开始页；使用文档站点自身的导航访问入门、开发和参考模块，或选择 **在浏览器中打开** 在更大的浏览器窗口中阅读当前页。无需任何配置。文档由本仓库的 `docs/` 目录在构建期生成并随客户端分发。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节——点击展开</summary>

Host 半边是空的 `apply`，仅用于让包在 Loader 中占一行；浏览器半边注册 id 为 `product-docs`、顺序 40 的 `settings.section` 条目及其 `settings.section.icon`，并渲染 `DocsSection`。组件相对 `document.baseURI` 解析 `docs/guide/quickstart`，因此 Web 部署访问 `/docs/...`，桌面应用访问 `dsh-app://app/docs/...`。框架填满设置内容区，文档站点自带导航和搜索。**在浏览器中打开** 读取框架当前页并在新标签页中打开；桌面框架位于 `dsh-app://app/`，因此该操作会基于应用拥有的 Host HTTP origin（`__DSH_TRANSPORT__.streamBaseUrl`）重建 URL，由它提供同一份随包文档。

文档产物不提交到仓库：`scripts/build-web-docs.ts` 以 `DOCS_BASE=/docs/` 和中文单语构建 VitePress 站点，再复制到 `apps/web/public/docs`。Web 前端构建把它复制进 `dist/docs`，桌面壳本地提供该 dist。两个静态服务器都支持文档的 clean URL 和目录索引回退。

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [ui-settings](../ui-settings/README.zh.md)——设置分区与 slot。
- [ui-settings-general](../ui-settings-general/README.zh.md)——渲染各分区的设置壳。
- [website](../../../website/AGENTS.md)——文档站与投影流程。

<a id="model-experience"></a>
## 模型体验

无，因为本页只渲染应用包内已有的文档内容。

#### KV Cache 影响

无；本包不发送模型请求。

## 已知限制与后续工作

<a id="known-limitations-and-deferred-work"></a>

- **仅中文文档**——为控制包体积，内嵌构建省略英文站点；需要英文时在文档构建中恢复对应 locale。
- **外部链接仍需网络**——文档中的仓库、包注册表等外部链接仍会离开应用访问公网。
- **浏览器交接需要 Host 运行**——从桌面客户端打开的浏览器标签页由应用拥有的 Host 提供随包文档，客户端退出后该页面不再可用。
- **构建期打包**——文档变更需要重新构建 Web/Desktop 产物；生成的 `apps/web/public/docs` 不提交到仓库。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文——点击展开</summary>

运行 `pnpm run build:web-docs` 重新生成内嵌文档；文档源未变化时脚本会跳过 VitePress 重建。

</details>
