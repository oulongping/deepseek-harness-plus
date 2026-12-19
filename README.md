# DeepSeek Harness Plus（企业版）

[English](README.en.md) | 中文

DeepSeek Harness Plus 是基于 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的企业私有化发行版。它保留上游**一切皆插件**的架构和由 [Cordis](https://github.com/cordiverse/cordis) 驱动的插件体系，并增加私有化认证、企业管理控制台、企业策略与配额、私有插件市场、客户端更新通道和桌面客户端打包能力。

## 企业版能力

- **私有化认证与管理服务**：`auth-service/` 提供 OpenID Connect 授权服务器、账号与 DSH 实例绑定、部门/角色/SCIM、审计日志、用量与额度、模型网关、私有插件市场审核和客户端更新发布，配套 Vue 管理控制台。
- **Host 企业认证插件**：`packages/account/enterprise-auth/` 在 DSH Host 内完成 OIDC 登录、会话保管和 owner Peer 鉴权，并为模型网关写入访问令牌。
- **企业设置与插件市场**：`packages/client/ui-settings-enterprise/` 在设置页提供账号与设备、企业策略、用量与额度、更新和诊断页面，并在「插件 → 企业市场」按部署策略安装、更新或管理企业插件。
- **企业技能库**：`packages/client/ui-skills-library/` 在左侧栏新增「技能库」，支持上传、链接安装与索引发现技能，并把已安装技能提交到企业市场审核与分发。
- **私有化 Web 与 Desktop 组合**：`apps/web-private-bundle/`、`apps/desktop-private-auth/` 通过 `pnpm enterprise deploy` 从部署配置生成；`apps/desktop/` 提供 Electron 桌面客户端，`apps/desktop-publisher/` 负责客户端版本发布与灰度更新。
- **企业维护工具**：`enterprise/tools/` 提供部署行生成与检查、发行版品牌重标、上游合并检查和分叉改动检查。

相关文档：

- 完整部署手册：[auth-service/DEPLOYMENT.md](auth-service/DEPLOYMENT.md)
- 上游合并流程：[enterprise/MERGE.md](enterprise/MERGE.md)
- 认证服务说明：[auth-service/README.zh.md](auth-service/README.zh.md)
- 桌面客户端与打包：[apps/desktop/README.zh.md](apps/desktop/README.zh.md)
- 企业设置与插件市场：[packages/client/ui-settings-enterprise/README.zh.md](packages/client/ui-settings-enterprise/README.zh.md)
- 企业认证协议：[docs/subsystems/enterprise-auth.zh.md](docs/subsystems/enterprise-auth.zh.md)
- 上游框架文档：[https://deepseek-harness.github.io/deepseek-harness/](https://deepseek-harness.github.io/deepseek-harness/)

## 开发者预览

DeepSeek Harness Plus 基于处于 _开发者预览_ 阶段的上游 DeepSeek Harness，仍在快速迭代。**未来将出现破坏兼容性的变更。**

运行本项目前，请阅读[安全说明](SAFETY.zh.md)。

<a id="run"></a>

<a id="run-from-source"></a>

<a id="quick-start"></a>

## 快速开始

以下步骤按本机开发部署串联企业服务、DSH Web 与 Desktop 客户端；完整参数、回调白名单、生产化与故障排查见[部署手册](auth-service/DEPLOYMENT.md)。

### 启动认证服务与管理控制台

```sh
cd auth-service
cp .env.example .env
docker compose up --build
```

认证服务默认监听 `http://localhost:8080`，管理控制台默认监听 `http://localhost:5173`。首次启动后，在管理控制台创建用户、绑定 DSH 实例，并把主体 UUID 与实例标识写入 `auth-service/.env`。

### 生成部署配置并启动 DSH Web

```sh
pnpm install
pnpm enterprise deploy
pnpm run build:artifacts
pnpm run start:web
```

`pnpm enterprise deploy` 从 `auth-service/.env` 生成私有 Web 与 Desktop bundle 的部署行。浏览器访问 `http://localhost:3080/` 完成企业登录；认证服务与 DSH Web 必须使用同一个站点名（例如都使用 `localhost`，不要混用 `127.0.0.1`），否则 OIDC 回调会返回 403。开发态可改用 `pnpm run dev:web` 持续重建浏览器端 bundle。

### 打包 Desktop 客户端

```sh
pnpm run package:desktop:mac:arm64:unsigned
```

Windows 使用 `pnpm run package:desktop:win:x64:unsigned`（先执行 `--check`）。打包前需完成 `pnpm enterprise deploy` 与 `pnpm run build:artifacts`；更新源、签名和版本升级流程见[部署手册](auth-service/DEPLOYMENT.md)与 [Desktop 说明](apps/desktop/README.zh.md)。

## 社区与支持

- 上游 DeepSeek Harness 的反馈与 bug 报告请通过 [GitHub Discussions](https://github.com/deepseek-ai/deepseek-harness/discussions) 提交。
- 为你的插件仓库添加 [`dsh-plugin`](https://github.com/topics/dsh-plugin) 话题，便于被发现。
- 欢迎加入 DeepSeek Harness 企微群！扫描下方二维码填写入群问卷，小助手会定期发送入群邀请。

<table>
  <thead>
    <tr>
      <th align="center">入群问卷</th>
      <th align="center">微信公众号</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td align="center"><a href="https://trtgsjkv6r.feishu.cn/share/base/form/shrcnIt5twSVdLGD52KJBckGCgg"><img src="https://cdn.deepseek.com/harness/readme/community-wecom-survey.png" alt="DeepSeek Harness 入群问卷二维码" width="180" height="180"></a></td>
      <td align="center"><img src="https://cdn.deepseek.com/harness/readme/community-wechat-official-account.png" alt="DeepSeek Harness 团队微信公众号二维码" width="180" height="180"></td>
    </tr>
  </tbody>
</table>

## 参与贡献

参见 [CONTRIBUTING.zh.md](CONTRIBUTING.zh.md)。

## 开发

请先阅读[开发指南](docs/development.zh.md)与[架构文档](docs/architecture.zh.md)。

`pnpm run dev:web` 会在一个终端里完成构建、启动，并在源码修改时重建 client bundle；`make help` 列出 Web 与 Desktop 对应的 Make target。完整表格见开发指南的「应用命令」一节。

企业部署相关的生成与校验命令：`pnpm enterprise deploy` 从 `auth-service/.env` 生成私有 bundle 部署行，`pnpm enterprise deploy:check` 检查是否过期，`pnpm enterprise surface` 检查分叉改动记录，`pnpm enterprise brand` 在上游合并后恢复发行版品牌名称。合并上游 tag 后运行 `pnpm enterprise reconcile`，依次更新 lockfile、生成目录与文档、双语配对记录、分叉改动记录，并运行 `pnpm enterprise post-merge` 的复核报告与门禁；`pnpm install` 会自动配置 `merge=ours` 与品牌合并驱动。

面向 agent：请遵循 [AGENTS.md](AGENTS.md)。

## 引用

```bibtex
@misc{deepseek-harness2026,
  title={DeepSeek Harness: Everything is a Plugin},
  author={DeepSeek-AI},
  year={2026},
  publisher={GitHub},
  howpublished={\url{https://github.com/deepseek-ai/deepseek-harness}},
}
```

## 许可证

[MIT](LICENSE)

第三方依赖及其许可证见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
