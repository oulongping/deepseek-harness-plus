# DSH 认证服务

[English](README.md) | 中文

私有化部署用的独立身份服务：本地账号登录、OpenID Connect 授权服务器、账号与 DSH 实例绑定、管理控制台和审计日志。DSH Host 侧对应的插件是 [`@deepseek-ai/dsh-enterprise-auth`](../packages/account/enterprise-auth/README.zh.md)，协议约定见 [enterprise-auth 子系统](../docs/subsystems/enterprise-auth.zh.md)。

从编译、配置、启动到访问，以及管理端、账号服务、DSH Web 和客户端打包的完整流程，见 [DEPLOYMENT.md](DEPLOYMENT.md)。

## 技术栈

- 后端：JDK 21、Spring Boot 3.4.6、Spring Authorization Server 1.4、Spring Security、Spring Data JPA、Flyway、PostgreSQL 16
- 前端：Vue 3、Vue Router、TypeScript、Vite
- 密码：Argon2id（历史 bcrypt 密码仍可校验）
- 客户端：`dsh-web` 机密客户端（authorization code + PKCE + refresh token）；`dsh-desktop` 桌面端公共客户端（authorization code + PKCE S256 + 轮换刷新令牌，无 client secret）；`dsh-admin` 公共 SPA 客户端（PKCE）

## 目录结构

```text
auth-service/
  backend/
  admin-web/
  docker-compose.yml
  .env.example
  DEPLOYMENT.md
```

## 协议能力

| 端点 | 说明 |
|---|---|
| `/.well-known/openid-configuration` | OIDC 发现文档 |
| `/oauth2/authorize` | 授权码 + PKCE S256 |
| `/oauth2/token` | 机密客户端与公共 PKCE 客户端的授权码兑换和刷新令牌轮换 |
| `/oauth2/jwks` | RSA 签名公钥 |
| `/userinfo` | OIDC UserInfo |
| `/connect/logout` | RP-Initiated Logout |

ID Token 与 Access Token 都会写入：

- `sub`：账号 UUID，对应 DSH Host 的 `expectedSubject`
- `dsh_instance`：账号绑定的实例标识，对应 DSH Host 的 `audience`
- `preferred_username`、`name`、`email`、`roles`

`roles` 通过控制台中的角色定义管理 API 鉴权：`ADMIN` 拥有全部权限，自定义角色拥有其配置的权限 ID 与数据范围。管理过滤器在每次请求时从数据库读取角色，因此权限变更无需重新签发令牌；请求 `admin` scope 本身不代表有管理权限。

可选的外部 OIDC 联邦登录（授权码 + PKCE + JWKS 校验 ID Token）、LDAP/AD 与 SAML 2.0 登录可通过 `AUTH_OIDC_FEDERATION_*`、`AUTH_LDAP_*`、`AUTH_SAML_*` 配置，也可在管理控制台的“联邦登录”页面修改；保存后的覆盖配置在下次登录时生效并优先于环境变量默认值。目录与 SAML 用户按归一化用户名或邮箱映射到本地账号，并在允许时首次登录自动开通。管理控制台提供中英文语言切换（当前覆盖登录、导航壳层、联邦登录、客户端诊断与访问令牌页面）、各身份源的连接测试，以及 `/login/saml/metadata` 的 SP 元数据链接。企业系统设置还可配置密码长度与复杂度规则，以及可选的 Webhook 签名密钥；配置后外发 Webhook 请求会附带 `X-DSH-Signature: sha256=<hex>` 与 `X-DSH-Event` 头。

## 快速开始（Docker Compose）

```sh
cd auth-service
cp .env.example .env
docker compose up --build
```

- 管理控制台：<http://localhost:5173>
- 认证服务：<http://localhost:8080>
- 首次启动使用 `AUTH_ADMIN_USERNAME` / `AUTH_ADMIN_PASSWORD` 创建管理员；账号已存在时不会覆盖密码。

## 本地开发

启动 PostgreSQL（默认映射到宿主机 `55432`，避免与本机已有的 5432 冲突）：

```sh
cd auth-service
docker compose up -d postgres
```

启动后端（需要 JDK 21；默认连接 `localhost:55432/dsh_auth`）：

```sh
cd auth-service/backend
export JAVA_HOME=$(/usr/libexec/java_home -v 21)   # macOS
mvn spring-boot:run
```

启动管理控制台：

```sh
cd auth-service/admin-web
npm install
cp .env.example .env
npm run dev
```

默认配置假定：

- issuer / API：`http://localhost:8080`
- 管理控制台：`http://localhost:5173`
- `dsh-web` 回调：`http://localhost:8787/auth/callback`（本地 Web：`http://localhost:3080/auth/callback`）；`dsh-desktop` 回调：`http://localhost:3090/auth/callback`

本地联调时必须让 DSH Web 与认证服务使用同一个站点名。DSH Host 的连接层会拒绝 `Sec-Fetch-Site: cross-site` 的回调：如果认证服务是 `http://localhost:8080`，就用 `http://localhost:3080` 打开 DSH Web，并把 `http://localhost:3080/auth/callback` 注册为 `dsh-web` 的回调。混用 `localhost` 与 `127.0.0.1` 会在回调处得到 `403 forbidden`。

如地址不同，只需修改 `auth-service/.env`：回调白名单、管理端 CORS 与前端构建变量都由其中的地址派生。

## 创建用户并接入 DSH Host

1. 用管理员登录管理控制台，在「用户」中新建账号。
2. 填写「DSH 实例标识」，例如 `dsh:instance-alice`。每个实例只能绑定一个账号；该值必须与 Host 配置的 `audience` 完全一致。
3. 在编辑弹窗中查看账号的「主体标识」（UUID），填入 Host 的 `expectedSubject`。
4. 在 DSH 私有化 profile 中配置：

```yaml
- id: enterprise-auth
  name: '@deepseek-ai/dsh-enterprise-auth'
  config:
    issuer: https://auth.example.com
    clientId: dsh-web
    clientSecret: !!js process.env.DSH_OIDC_CLIENT_SECRET
    redirectUri: https://dsh-alice.example.com/auth/callback
    audience: dsh:instance-alice
    expectedSubject: 6f1c2f6e-7d8a-4a3e-9d2f-2f1c8a7b6e54
    inferenceCredential: DSH_LLM_TOKEN
```

`redirectUri` 必须出现在后端 `DSH_OIDC_REDIRECT_URIS` 中；`clientSecret` 必须与 `DSH_OIDC_CLIENT_SECRET` 一致。桌面端改用公共客户端 `dsh-desktop`，使用 PKCE S256 且不配置 `clientSecret`；其回调必须出现在 `DSH_DESKTOP_OIDC_REDIRECT_URIS`（留空时复用 `DSH_OIDC_REDIRECT_URIS`）。一个用户一个 Host，实例标识与主体标识共同阻止令牌跨用户、跨实例使用。私有化的 Web 与 Desktop bundle 用 `pnpm enterprise deploy` 从 `.env` 生成这些字段，不再手写。

## 管理 API

所有接口要求 `Authorization: Bearer <access_token>`；账号角色需授予对应模块权限（`org`、`roles`、`clients`、`updates`、`plugins`、`models`、`quota`、`usage`、`audit` 或 `settings`）。`ADMIN` 授予全部权限。

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/admin/me` | 当前管理员 |
| GET | `/api/admin/users?query=&role=&status=&page=&size=` | 当前数据范围内的用户列表，支持按文本、角色与状态筛选 |
| POST | `/api/admin/users` | 创建用户 |
| GET | `/api/admin/users/{id}` | 用户详情 |
| PATCH | `/api/admin/users/{id}` | 更新资料、角色、实例、状态 |
| PATCH | `/api/admin/users/client-authorization` | 批量授予或收回成员的客户端使用授权 |
| PATCH | `/api/admin/users/client-authorization/scope` | 按部门/团队范围授予或收回全部成员的客户端使用授权 |
| POST | `/api/admin/users/{id}/reset-password` | 重置密码并撤销授权 |
| POST | `/api/admin/users/{id}/revoke-sessions` | 撤销刷新令牌与授权 |
| DELETE | `/api/admin/users/{id}` | 删除用户 |
| GET | `/api/admin/instances` | 账号与实例绑定列表 |
| GET | `/api/admin/audit?page=&size=&query=&action=&outcome=` | 带筛选的审计记录 |
| GET | `/api/admin/audit/export` | 导出匹配的最近审计记录为 CSV |
| GET | `/api/admin/enterprise/overview` | 企业概览 |
| GET | `/api/admin/enterprise/identity` | 部署侧发行人、回调地址与控制台来源 |
| GET | `/api/admin/enterprise/search?query=` | 搜索成员、客户端与插件 |
| GET | `/api/admin/enterprise/usage?days=` | 使用分析 |
| GET | `/api/admin/enterprise/usage/export?days=` | 用量汇总、每日、模型与部门明细 CSV |
| GET | `/api/admin/enterprise/usage/reconciliation?days=` | 自定义模型本地与已上报用量对账 |
| GET | `/api/admin/enterprise/roles` | 角色与权限 |
| GET | `/api/admin/enterprise/roles/definitions` | 内置与自定义角色及权限目录 |
| POST / PUT / DELETE | `/api/admin/enterprise/roles[/{id}]` | 创建、替换或删除自定义角色 |
| GET | `/api/admin/enterprise/org` | 部门与团队聚合，包含已创建但暂无成员的部门 |
| GET | `/api/admin/enterprise/org/members?query=&status=&authorization=&department=&team=&page=&size=` | 分页成员归属列表，附带未筛选的目录汇总 |
| PATCH | `/api/admin/enterprise/users/{id}/org` | 替换成员的部门与团队 |
| PATCH | `/api/admin/enterprise/users/org` | 批量替换成员的部门与团队 |
| POST / PATCH / DELETE | `/api/admin/enterprise/org/departments[/{department}]` | 新建、重命名或删除部门 |
| POST / PATCH / DELETE | `/api/admin/enterprise/org/departments/{department}/teams[/{team}]` | 新建、重命名或删除团队 |
| GET | `/api/admin/enterprise/scim` | SCIM 令牌状态、地址与最近同步 |
| POST | `/api/admin/enterprise/scim/token` | 轮换 SCIM Bearer 令牌，仅显示一次 |
| GET | `/api/admin/enterprise/clients?query=&department=&status=&version=&groupBy=&page=&size=` | 分页客户端列表，可按成员分组或平铺安装实例，附带汇总、筛选项与客户端策略 |
| GET | `/api/admin/enterprise/clients/summary` | 全量客户端、版本与更新目标统计 |
| GET | `/api/admin/enterprise/clients/{userId}/history` | 单个账号的全部安装记录 |
| DELETE | `/api/admin/enterprise/clients/devices?days=30` | 清理超过指定天数未活跃的安装记录并记录审计，不影响账号与用量数据 |
| DELETE | `/api/admin/enterprise/clients/{userId}/devices/{deviceId}` | 删除一条离线安装记录；在线记录返回冲突错误 |
| POST / DELETE | `/api/admin/enterprise/clients/{userId}/devices/{deviceId}/revoke` | 撤销或恢复一台安装实例；被撤销的客户端会看到 `deviceRevoked` 并清除网关令牌 |
| GET / DELETE | `/api/admin/users/{id}/sessions[/{sessionId}]` | 列出单个账号的持久化 OAuth2 会话，并撤销单条会话（带审计记录） |
| GET | `/api/admin/enterprise/diagnostics?query=&page=&size=` | 按时间倒序列出客户端上传的诊断报告 |
| DELETE | `/api/admin/enterprise/diagnostics/{id}` | 删除一条诊断报告并记录审计 |
| GET | `/api/admin/enterprise/instances/{userId}/provision` | 渲染单个账号专属 Host 的部署包：cordis patch、入口片段与操作步骤 |
| GET / POST / DELETE | `/api/admin/enterprise/tokens[/{id}]` | 列出、为指定账号签发或撤销个人访问令牌 |
| GET | `/api/admin/enterprise/quotas?query=&department=&status=&sort=&page=&size=` | 分页成员额度与本月用量，附带全量汇总、生效额度来源与部门风险人数；部门额度是成员个人上限，不是部门共享总池 |
| GET | `/api/admin/enterprise/quotas/ledger?month=` | 额度面板背后的按成员用量明细 |
| GET | `/api/admin/enterprise/quotas/ledger/export?month=` | 导出指定月份的额度流水 CSV，并记录导出审计 |
| PUT | `/api/admin/enterprise/quotas/{userId}` | 更新成员额度 |
| GET | `/api/admin/enterprise/quotas/orgs` | 部门额度与本月用量 |
| PUT | `/api/admin/enterprise/quotas/orgs/{department}` | 更新部门额度与超额动作 |
| GET | `/api/admin/enterprise/updates/history` | 已发布版本历史 |
| GET | `/api/admin/enterprise/updates/rollout` | 部门灰度批次与发布前检查 |
| POST | `/api/admin/enterprise/updates/publish` | 记录发布并设为通道当前版本 |
| POST | `/api/admin/enterprise/updates/{id}/rollback` | 将通道回滚到已记录版本，并要求填写回滚说明（`{"reason":"..."}`） |
| GET / POST | `/api/admin/enterprise/plugins?query=&status=&type=&page=&size=` | 分页列出按包名聚合的私有市场插件 / 新增 |
| PUT / DELETE | `/api/admin/enterprise/plugins/{id}` | 修改 / 删除插件 |
| POST | `/api/admin/enterprise/plugins/{id}/artifact` | 上传或替换待审核的插件包 |
| GET | `/api/admin/enterprise/plugins/{id}/artifact` | 下载客户端提交的插件包用于审核 |
| GET / PUT | `/api/admin/enterprise/config` | 供应商、模型目录与范围、更新、系统、客户端策略与策略组、额度 |
| GET | `/api/admin/enterprise/providers/credentials` | 供应商密钥状态，只返回掩码，不返回值 |
| PUT / DELETE | `/api/admin/enterprise/providers/{id}/credential` | 保存或清除单个供应商的上游密钥 |
| GET | `/api/admin/enterprise/providers/health` | 供应商连通性、HTTP 状态与延迟（使用已保存凭据探测） |
| POST | `/api/admin/enterprise/webhook/test` | 向配置的 Webhook 发送测试事件 |
| GET | `/api/admin/enterprise/license` | 许可证主体、到期、席位与状态 |

限制：管理员不能禁用、删除自己，也不能移除自己的 `ADMIN` 角色。

## SCIM 目录接口

控制台在“组织与成员”中签发 Bearer 令牌，服务端只保存其 SHA-256 哈希。身份提供商使用该令牌调用 `/scim/v2/ServiceProviderConfig`、`/scim/v2/Users` 与 `/scim/v2/Groups`。`Groups.displayName` 映射为部门，组成员会获得该部门；用户注销时禁用账号而不是删除历史。列表筛选支持 `userName eq "..."` 与 `externalId eq "..."`。

## 客户端接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/enterprise/config` | 当前账号的模型白名单、额度、发布元数据与渠道历史、组织归属与角色、设备心跳时间、诊断上传、私有市场索引地址、策略版本、生效工具策略与设备撤销状态 |
| POST | `/api/enterprise/diagnostics` | 上传一条脱敏诊断报告（设备信息、策略快照、合规状态、插件状态） |
| GET / POST / DELETE | `/api/enterprise/tokens[/{id}]` | 列出、签发或撤销当前账号的个人访问令牌；密钥只显示一次 |
| POST | `/api/account/password` | 校验当前密码后修改当前账号密码；修改后撤销该账号所有持久化会话 |
| POST | `/api/admin/users/{id}/invite` | 为账号签发 24 小时邀请链接，并在配置 SMTP 时发送邮件；返回 `{delivered, inviteUrl, message}` |
| GET / POST | `/login/forgot-password` | 渲染并处理自助找回密码请求；无论账号是否存在都返回确认状态 |
| GET / POST | `/login/reset-password` | 渲染并完成邀请或重置令牌，设置新密码 |
| POST | `/api/enterprise/heartbeat` | 注册客户端安装、确认已应用的策略版本并替换其上报的已安装插件 |
| POST | `/api/enterprise/usage` | 上报模型用量；`usageDate` 缺省为今天 |
| POST | `/api/enterprise/local-usage` | 上报本机按设备、按模型的本地用量，用于对账 |
| POST | `/api/enterprise/plugin-usage` | 上报按日累计的插件与技能调用次数，用于对账 |
| GET | `/api/enterprise/usage/summary?days=7` | 当前登录账号跨设备的服务端权威用量明细 |
| GET | `/api/enterprise/plugin-market/index.json` | 私有市场索引；无需令牌，供 DSH 插件市场读取 |
| POST | `/api/enterprise/plugin-submissions` | 上传一个客户端构建或导入的插件包及其显示名称、说明和详情 Markdown，进入审核 |
| GET | `/api/enterprise/plugin-artifacts/{id}/package.tgz` | 已批准插件的托管包；无需令牌，供客户端安装，附带 `X-DSH-Sha256` 与 `X-DSH-Signature` 响应头 |
| GET | `/api/enterprise/updates/packages` | 公开的桌面端安装包列表；每个版本附带已发布更新日志（`notes` 与 `releaseNotes`） |
| GET | `/api/enterprise/distribution/public-key` | 客户端固定用于校验更新 feed 与插件包的 Ed25519 公钥 |
| POST | `/api/enterprise/llm/**` | 服务端模型网关；使用企业访问令牌认证 |

`/api/enterprise/config`、`/api/enterprise/heartbeat`、`/api/enterprise/usage`、`/api/enterprise/local-usage`、`/api/enterprise/plugin-usage`、`/api/enterprise/diagnostics`、`/api/enterprise/tokens` 与 `/api/enterprise/plugin-submissions` 要求 `Authorization: Bearer <access_token>`；令牌主体决定归属账号。个人访问令牌（`dsh_pat_<prefix>_<secret>`）可在同一 Bearer 头或 `x-api-key` 中用于 `/api/enterprise/**` 与模型网关，在账号启用且令牌未撤销、未过期时按签发账号认证，服务端只保存其 SHA-256 摘要。模型网关接受同一访问令牌的 `x-api-key` 形式，按账号范围校验请求模型，并用控制台保存的供应商密钥转发请求。供应商密钥只写不读：策略响应不会返回其值，管理端凭据状态只返回掩码前后缀。网关还会执行额度策略：`BLOCK` 返回 429 `QUOTA_EXHAUSTED`，`DEGRADE` 把请求模型改写为配置的降级模型，`WARN` 放行并在 `x-dsh-quota-action` 中标注。`/api/enterprise/config` 还接受 `x-dsh-device-id`；部署方将其与通道、版本一起哈希，判定每台安装是否进入已发布灰度。发布信息包含版本、灰度比例、暂停状态、发布时间、强制截止、更新说明以及本安装的灰度资格；回滚版本还会通过 `rollbackReason` 单独返回管理员填写的回滚说明，与目标版本自身的更新内容分开；控制台据此把设备标记为已是最新、待更新或灰度暂停。客户端可见模型与默认模型依次取匹配部门的范围、`ALL` 范围、全部启用模型。供应商保存接口地址、凭据引用与协议（`anthropic`、`openai-chat` 或 `openai-responses`），不保存密钥。网关按协议注入 `x-api-key` 或 `Authorization: Bearer`，仅向 Anthropic 供应商透传 Anthropic 请求头、向 OpenAI 供应商透传 `openai-beta`/`openai-organization`，并在接口地址已以 `/v1` 结尾时把 OpenAI 请求映射到 `/chat/completions` 或 `/responses` 而不重复 `/v1`。同一响应还返回本月额度是否已用尽、配置的超额动作与降级模型，以及账号的部门、团队、角色与绑定的 DSH 实例、`x-dsh-device-id` 的最后心跳时间、系统诊断上传开关和当前渠道最近五条已发布记录。邀请与找回密码邮件使用 `auth.mail`（`AUTH_MAIL_HOST`、`AUTH_MAIL_PORT`、`AUTH_MAIL_USERNAME`、`AUTH_MAIL_PASSWORD`、`AUTH_MAIL_FROM`、`AUTH_MAIL_STARTTLS`、`AUTH_MAIL_SSL`）；`AUTH_MAIL_HOST` 为空时邀请接口直接返回链接供人工发送，找回密码请求只生成令牌不发送邮件。`system.webhookAuditAlerts` 会在写入事务提交后把审计记录以 `audit.<action>` 事件转发到 Webhook。

`system.mfaRequired` 要求所有账号在密码登录完成前先绑定动态口令；未绑定任何二次验证方式的账号会被引导到强制绑定页，已绑定 TOTP 或 WebAuthn 的账号继续走原有验证流程。账号可通过 `/api/account/password` 自助修改密码，校验当前密码后撤销其全部持久化会话。

私有市场索引只包含已批准插件，并携带每个版本的可见范围与分发级别；客户端配置携带 `REQUIRED`、`RECOMMENDED` 或 `OPTIONAL` 的已批准插件。它还会返回 `toolPolicy`（按匹配部门工具范围、再按 `ALL` 解析出的允许与禁止工具名）和 `deviceRevoked`，Host 据此限制 agent 工具，并在安装不合规或被撤销时清除网关凭据。心跳携带 `deviceId`、可选的设备名、平台、架构、应用版本、客户端已应用的策略版本，以及可选的 `installedPlugins` 包名与版本列表，后者会替换该安装上报的 profile 已安装插件；目录条目的 `installs` 按上报其包名的去重安装数统计，未携带该字段的心跳不会改变已保存的列表。已登录客户端还会把按日累计的调用次数上报到 `/api/enterprise/plugin-usage`：插件包注册的工具每次调用，以及 `@skills/*` 包的每次技能加载。目录条目的 `calls` 汇总上报的次数。下载已批准插件包会增加对应版本的 `downloads`，目录条目的 `downloads` 汇总其包名下所有版本；管理端插件行、公开插件行与 `/api/enterprise/config` 的插件都返回 `installs`、`downloads` 与 `calls`。最后心跳在五分钟以内的设备在控制台显示为在线，确认版本与当前策略不同时显示待同步，并显示版本与平台是否符合当前客户端策略。

目录模型的用量由模型网关解析三种协议的上游 JSON/SSE 用量字段后权威计量——Anthropic 的 `input_tokens`/`output_tokens`、OpenAI Chat 的 `prompt_tokens`/`completion_tokens`、OpenAI Responses 的 `input_tokens`/`output_tokens`（含 `response.usage` 与 `response.completed` SSE 事件）；OpenAI Chat 流式请求会自动补充 `stream_options.include_usage=true`，客户端请求路径必须与供应商协议匹配（`/v1/messages`、`/v1/chat/completions` 或 `/v1/responses`）。用量以 `gateway` 来源入库；Host 上报同目录模型会被忽略以避免重复计数，非目录模型/自定义模型仍通过 `/api/enterprise/usage` 上报。客户端配置还会返回 `accountUsage`（今日、本月、按模型、按日汇总）和部署的 Ed25519 `distributionPublicKey`。更新 feed 追加 `dshSignature` 行供客户端用该公钥校验，插件包响应携带 `X-DSH-Sha256` / `X-DSH-Signature` 响应头（并在客户端策略中提供 `sha256` / `signature`），固定公钥的客户端在安装必需插件前会校验。

## 环境变量

| 变量 | 默认值 | 说明 |
|---|---|---|
| `AUTH_ISSUER` | `http://localhost:8080` | 对外 issuer，必须与浏览器访问地址一致 |
| `DB_URL` / `DB_USERNAME` / `DB_PASSWORD` | `jdbc:postgresql://localhost:55432/dsh_auth` / `dsh` / `dsh` | 数据库连接；容器内由 compose 显式覆盖 |
| `AUTH_ADMIN_USERNAME` / `AUTH_ADMIN_PASSWORD` | `admin` / `ChangeMe123!` | 首次启动的管理员 |
| `AUTH_ADMIN_EMAIL` | `admin@example.com` | 管理员邮箱 |
| `DSH_OIDC_CLIENT_ID` / `DSH_OIDC_CLIENT_SECRET` | `dsh-web` / `change-me-dsh-secret` | Web Host 使用的机密客户端 |
| `DSH_DESKTOP_OIDC_CLIENT_ID` | `dsh-desktop` | 桌面端公共客户端，使用 PKCE S256，无 client secret |
| `DSH_DESKTOP_OIDC_REDIRECT_URIS` | 留空（复用 `DSH_OIDC_REDIRECT_URIS`） | 桌面端回调白名单，逗号分隔 |
| `DSH_WEB_URL` / `DSH_DESKTOP_URL` | `http://localhost:3080` / `http://localhost:3090` | 两个 Host 的访问地址，回调由它们派生 |
| `DSH_INSTANCE` / `DSH_EXPECTED_SUBJECT` | `dsh:instance-local` / 用户 UUID | 私有 bundle 的实例绑定与主体绑定 |
| `DSH_SHARED_HOST` | `false` | 设为 `true` 时私有 bundle 生成 `sharedHost: true`，接受该 issuer 验证通过的任何账号 |
| `DSH_SESSION_MAX_AGE_DAYS` | `30` | 写入两个私有 bundle 的企业会话绝对有效期，对应 `cookieMaxAgeDays` |
| `DSH_OIDC_REDIRECT_URIS` | `http://localhost:8787/auth/callback` | DSH Host 回调白名单，逗号分隔 |
| `DSH_OIDC_POST_LOGOUT_REDIRECT_URIS` | 每个 `DSH_OIDC_REDIRECT_URIS` 的源根地址 | DSH Host 登出后跳回的白名单，逗号分隔 |
| `ADMIN_CLIENT_ID` / `ADMIN_CONSOLE_URL` | `dsh-admin` / `http://localhost:5173` | 管理端客户端与地址，构建变量由地址派生 |
| `ADMIN_OIDC_REDIRECT_URIS` | `http://localhost:5173/callback,http://localhost:5173/login,http://localhost:5173/` | 管理端回调与登出白名单 |
| `ADMIN_CONSOLE_ORIGINS` | `http://localhost:5173` | 管理端 CORS 来源 |
| `AUTH_COOKIE_SECURE` | `false` | HTTPS 部署时设为 `true` |
| `AUTH_SESSION_TIMEOUT` | `30d` | 登录会话有效期与 `AUTH_SESSION` 持久 Cookie 的 max-age；让桌面客户端更新重启后保持登录 |
| `AUTH_TIMEZONE` | `UTC` | 统计、额度与审计的日期/月份边界时区；部署在中国时区时设为 `Asia/Shanghai` |
| `AUTH_ACCESS_TOKEN_TTL` / `AUTH_REFRESH_TOKEN_TTL` | `PT15M` / `P30D` | 令牌有效期 |
| `AUTH_REFRESH_TOKEN_HASH_KEY` | 留空（由 issuer 与 `DSH_OIDC_CLIENT_SECRET` 派生） | Base64 32 字节 HMAC 密钥，用于哈希存储刷新令牌；所有实例必须共享同一密钥 |
| `MINIO_ENDPOINT` / `MINIO_ACCESS_KEY` / `MINIO_SECRET_KEY` / `MINIO_BUCKET` | 空 / 空 / 空 / `dsh-plugins` | 客户端提交插件包的对象存储；endpoint 为空时仍保存在 PostgreSQL。Compose 会把 MinIO root 凭据映射给后端。 |
| `AUTH_LICENSE_FILE` / `AUTH_LICENSE_PUBLIC_KEY` / `AUTH_LICENSE_ENFORCE` | 空 / 空 / `false` | 签名 Ed25519 许可证 JSON 文件、其 Base64 SPKI 公钥，以及无效/过期/未配置许可证时是否阻断客户端访问与新席位 |
| `AUTH_OIDC_FEDERATION_*` | 关闭 | 外部 OIDC issuer、client id/secret、scopes、登录按钮文案与首次登录自动开通开关 |
| `AUTH_LDAP_*` | 关闭 | LDAP/AD 地址、Base DN、用户过滤条件或 DN 模板、绑定凭据、属性映射与首次登录自动开通开关 |

只有显式设置的 `ADMIN_OIDC_REDIRECT_URIS`、`DSH_OIDC_REDIRECT_URIS` 与 `DSH_DESKTOP_OIDC_REDIRECT_URIS`（或其回退列表）会被注册；修改后需要重启服务。种子客户端会在启动时补建缺失行，已有行不会被环境变量覆盖。

## 安全说明与已知限制

- 生产环境必须替换默认管理员密码、`DSH_OIDC_CLIENT_SECRET` 与数据库密码，并在 TLS 终止后设置 `AUTH_COOKIE_SECURE=true`。启用 MinIO 时还要替换其 root 凭据，并用 TLS 与网络策略保护 endpoint。
- RSA 签名密钥持久化在 `auth_signing_keys` 表。首次启动且表中没有密钥时，会导入 `AUTH_SIGNING_KEY_FILE` 指向的文件，便于从文件存储迁移且不使现有会话失效；之后重启复用数据库中的密钥。生产环境应使用受管密钥服务，并保护数据库备份。
- 禁用账号或重置密码会删除该账号的授权记录，刷新令牌立即失效；已签发的 JWT access token 仍会在剩余有效期内有效。
- 个人访问令牌只保存 SHA-256 摘要，创建时仅显示一次，可按令牌撤销；禁用账号或撤销令牌后立即无法认证。
- 邀请与找回密码令牌只保存 SHA-256 摘要，一次性使用，邀请 24 小时、重置 30 分钟过期；完成重置会撤销该账号全部持久化会话。
- 刷新令牌只以 HMAC-SHA-256 摘要（`hmac-sha256:<hex>`）保存在 `oauth2_authorization` 表。轮换刷新令牌时，已退役令牌的摘要写入 `oauth2_refresh_token_history`；重放已退役令牌会撤销整个授权及其新刷新令牌。历史明文记录在首次使用时懒迁移。设置 `AUTH_REFRESH_TOKEN_HASH_KEY`（Base64 32 字节）让所有实例共享同一密钥；留空时由 issuer 与 `DSH_OIDC_CLIENT_SECRET` 派生。更换密钥会使现有刷新令牌失效。
- 管理控制台把令牌放在 `sessionStorage`（仅当前标签页）。更高安全等级可改为同源 BFF 持有令牌。
- 管理控制台与 DSH Web 共用同一个 issuer 浏览器会话。同一浏览器里切换身份时，先在管理端点“退出”（或使用独立浏览器 profile / 无痕窗口），否则另一个应用会沿用当前 issuer 账号，并被目标实例绑定拒绝。
- 登出使用 issuer 的 RP-Initiated Logout；未配置 `end_session_endpoint` 时只清理本地令牌。
- 审计记录包括登录成功/失败、登出、账号增删改、禁用/启用、重置密码、撤销会话、企业配置变更、插件提交与插件包上传、额度调整和 CSV 导出，不记录密码或令牌。
- 每日保留任务会删除超过 `auditRetentionDays` 的审计记录和超过 `usageRetentionDays` 的用量明细；两项均在“系统设置”中配置。
- 企业配置保存在 `enterprise_settings`，插件目录、上传插件包的元数据、用量、客户端设备、自定义角色与本地对账记录分别保存在 `plugin_catalog`、`plugin_artifacts`、`usage_daily`、`client_devices`、`enterprise_roles`、`custom_model_usage`；客户端上报的已安装插件、插件与技能调用次数、客户端诊断与个人访问令牌保存在 `client_plugin_installs`、`client_plugin_calls`、`client_diagnostics` 与 `personal_access_tokens`。Flyway 迁移 `V2__enterprise_console.sql` 至 `V25__plugin_downloads.sql` 负责这些表、设备撤销列、刷新令牌历史、已安装插件上报、目录详情文档、插件调用次数与插件包下载次数。旧的用户、实例和审计数据不受影响。
- SCIM Bearer 令牌只保存 SHA-256 哈希，轮换时仅显示一次。自定义角色保存在 `enterprise_roles`；管理过滤器按请求读取角色与权限，因此角色和权限变更无需重新签发令牌。
- 私有市场索引端点不要求令牌，只发布已审核插件；如果网络不可信，应在反向代理层限制访问来源。
- 配置 `MINIO_ENDPOINT` 时，客户端提交的插件包保存在 MinIO；未配置时其 base64 内容仍保存在 `plugin_artifacts`。公开插件包地址只提供已批准条目；待审核上传只能通过需要认证的管理端地址下载。插件包地址使用配置的 issuer，客户端必须能访问该主机。
- 配置签名许可证文件后，它取代控制台许可证字段成为权威来源，并在状态中返回 `source` 与 `enforced`；设置 `AUTH_LICENSE_ENFORCE=true` 后，许可证缺失、无效或过期会阻断客户端配置、模型网关调用和新建账号，并限制新建或重新启用的账号不超过席位上限。
- 更新 feed 与上传插件包使用持久化在 `enterprise_settings` 的 Ed25519 分发密钥签名；客户端通过 `DSH_DISTRIBUTION_PUBLIC_KEY`（未设置时回退到认证后的客户端配置）固定公钥，并拒绝未签名或被篡改的 feed/插件内容。
- `/actuator/prometheus` 向管理员暴露网关、令牌、额度和登录指标；使用 `scripts/backup.sh` 与 `RESTORE_CONFIRM=YES scripts/restore.sh` 完成带校验的 PostgreSQL 备份恢复，详见 `DEPLOYMENT.md`。

## 验证

```sh
# Backend: OIDC discovery, authorization code + PKCE, ID Token claims, refresh rotation, management API, revocation
# EnterpriseIntegrationTest covers enterprise configuration, plugin catalog, client package submission and approval, public index, usage reporting, quotas, and device heartbeats
cd auth-service/backend
JAVA_HOME=$(/usr/libexec/java_home -v 21) mvn test

# Frontend: type check and production build
cd auth-service/admin-web
npm run build
```
