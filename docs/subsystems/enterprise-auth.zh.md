# 企业认证

[English](enterprise-auth.md) | 中文

## 概述

企业认证子系统通过组织自有的 OpenID Connect issuer，让用户登录到一个私有化 DSH Host。它用授权码 + PKCE 流程替换私有化部署中的启动令牌和浏览器配对：Host 在服务端保存所有令牌，并把验证通过的浏览器会话转换为 Host 的 owner Peer。一个 Host 仍然是单用户工作区，因此 Session、Workspace、凭据和设置的隔离来自“每用户一个 Host”的部署方式，而不是 DSH 内部的多租户改造。

DSH 侧是 [`dsh-enterprise-auth`](../../packages/account/enterprise-auth/README.zh.md)。身份服务、其管理端、每用户 Host 的 provisioner 和 LLM Gateway 都是独立服务，遵循本页定义的契约。

## 目录

- [范围](#scope)
- [部署拓扑](#deployment-topology)
- [身份服务契约](#identity-service-contract)
- [DSH 接入](#dsh-integration)
- [管理端](#admin-console)
- [模型访问](#model-access)
- [安全](#security)
- [部署](#deployment)
- [实施阶段](#implementation-stages)
- [已知限制](#known-limitations)

<a id="scope"></a>
## 范围

本子系统负责从浏览器到一个 DSH Host 的认证路径。它覆盖 OIDC discovery、浏览器登录路由、Host 侧会话、owner Peer，以及模型路由读取的推理凭据。

它不实现身份提供方、其数据库、管理端、LLM Gateway 或每用户 Host 的 provisioner。这些是独立的交付物，必须满足下面的契约；DSH 包只校验它们可观察的协议，并在 claim、签名或绑定不可接受时按失败关闭处理。

<a id="deployment-topology"></a>
## 部署拓扑

```text
Browser
  |
Ingress
  |-- auth.example.com        -> identity service -> PostgreSQL
  |-- admin.example.com       -> admin console    -> identity admin API
  |-- dsh-<user>.example.com  -> per-user DSH Host -> LLM Gateway
```

每个用户获得一个 DSH Host，拥有自己的 harness home 和持久卷。身份服务保存用户到实例的映射，Host 配置携带预期的 subject 和实例标识。为一个用户或一个实例签发的令牌，在其他地方都会被拒绝。

单 Host 共享只能通过 `sharedHost` 开启；它把每个已校验账号都映射为 owner，因此共享所有 Session、工作区文件和凭据。它只适用于刻意共享的团队工作区。

<a id="identity-service-contract"></a>
## 身份服务契约

### Discovery 与端点

Issuer 发布 `/.well-known/openid-configuration`，包含 `issuer`、`authorization_endpoint`、`token_endpoint`、`jwks_uri`，可选包含 `userinfo_endpoint`、`revocation_endpoint` 和 `end_session_endpoint`。DSH 客户端按配置的生命周期缓存 discovery 和签名密钥，并拒绝 `issuer` 与配置值不一致的文档。

### 授权与令牌

浏览器使用授权码 + PKCE S256。Host 发送 `client_id`、`redirect_uri`、`scope`、`state`、`nonce`、`code_challenge` 和 `code_challenge_method=S256`。Issuer 返回访问令牌、轮换刷新令牌和 ID Token；部署无法签发 ID Token 时，可以用 UserInfo 端点替代。

### Claims

```json
{
  "iss": "https://auth.example.com",
  "sub": "6f1c2f6e-7d8a-4a3e-9d2f-2f1c8a7b6e54",
  "aud": "dsh-web",
  "exp": 1760000000,
  "iat": 1759999100,
  "nonce": "c2FtcGxlLW5vbmNl",
  "dsh_instance": "dsh:instance-alice",
  "email": "alice@example.com",
  "name": "Alice"
}
```

| Claim | 要求 |
|---|---|
| `iss` | 精确等于配置的 issuer 标识。 |
| `sub` | 稳定的用户标识；必须等于 Host 的 `expectedSubject`。 |
| `aud` | 包含配置的 client id。 |
| `exp` | 必填；按配置的时钟偏差校验。 |
| `nonce` | 等于 Host 为本次登录发送的值。 |
| `dsh_instance` | 等于 Host 的 `audience`；audience 数组中的一项也可以满足。 |

访问令牌有效期为 10 到 15 分钟；刷新令牌轮换，身份服务只保存其哈希。签名密钥轮换，Host 会刷新尚不认识的 JWKS 条目。

### Admin API

身份服务提供带认证的 Admin API，管理用户、组、角色、会话、审计记录、实例映射和配额。管理端使用带 admin scope 的 OIDC，并要求多因素认证。每个变更都记录 actor、target、来源地址和结果。

<a id="dsh-integration"></a>
## DSH 接入

### 包

[`packages/account/enterprise-auth`](../../packages/account/enterprise-auth/README.zh.md) 是 Host 函数插件。它向 `ctx.connection.authentication` 注册 `AuthenticationProvider`，因此所有 `auth: required` 路由、`/api` 通道和 Remote 流式 WebSocket 都通过同一个会话存储认证。它注册 `/auth/login`、`redirectUri` 的回调路径、`/auth/logout` 和 `/auth/me`，并注册两个 `webserver/request` 监听器：一个刷新即将过期的访问令牌，另一个把未认证的页面根路径重定向到 issuer。仍有效的会话会写入 Host 凭据存储的 `enterprise-auth` 会话记录，Host 重启或桌面客户端更新后恢复。

### 登录流程

1. 浏览器打开 `https://dsh-alice.example.com/`，没有会话 Cookie。
2. 请求监听器重定向到 `/auth/login?returnTo=%2F`。
3. 登录路由生成 state、nonce 和 PKCE verifier，存入 Host 内存，设置 state Cookie，并重定向到 issuer。
4. 用户使用本地账号、MFA 或联合身份登录。
5. Issuer 重定向到 `https://dsh-alice.example.com/auth/callback?code=…&state=…`。
6. Host 比对 state Cookie，交换授权码，校验 ID Token，应用 subject 和 instance 绑定，把会话写入凭据记录，并设置 `__Host-dsh_session`。
7. Host 重定向到同源返回路径。之后的每个请求、API 调用和 WebSocket upgrade 都读取不透明会话 Cookie。

### 登出

`POST /auth/logout` 清除 Host 会话。issuer 发布 `end_session_endpoint` 时，浏览器继续打开该端点，携带保留的 ID Token 作为 `id_token_hint`、绝对化的 `postLogoutRedirectUri` 作为 `post_logout_redirect_uri`；issuer 自己的浏览器会话随之结束，立即再次访问会回到登录页，而不是静默重新登录。issuer 必须为该客户端注册这个登出后跳回地址。没有该端点时，浏览器直接打开 `postLogoutRedirectUri`，issuer 会话仍然保留。Desktop Shell 提交同一个请求，并在清除部署 Cookie 之前通过自己的 Cookie 存储加载返回的登出端点地址。

### 配置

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

### Bundle 调整

私有化 profile 禁用 `@deepseek-ai/dsh-host-authentication-token` 和 `@deepseek-ai/dsh-client-remote-connection`，在静态前端之前挂载 `@deepseek-ai/dsh-enterprise-auth`，并把模型路由指向私有网关。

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

- id: llm-deepseek
  name: '@deepseek-ai/dsh-llm-deepseek-api-key'
  config:
    baseURL: https://llm-gateway.internal/anthropic
    apiKeyEnv: DSH_LLM_TOKEN
```

<a id="admin-console"></a>
## 管理端

管理端是独立的 Web 应用，由身份服务或独立静态域提供。它通过同一个 issuer 登录，要求 admin scope 和强制多因素认证，并用 Bearer 令牌而不是共享 Cookie 调用 Admin API。

| 领域 | 操作 |
|---|---|
| 用户 | 创建或邀请、禁用、删除、重置密码、撤销会话、查看活跃会话。 |
| 组织 | 组、角色、成员关系和角色绑定。 |
| 权限 | 按用户或组分配模型、工具和配额。 |
| 用量 | 按用户、组、周期和模型统计 token 与请求消耗。 |
| 凭据 | 个人访问令牌和网关 Key，包括撤销。 |
| 审计 | 登录、登出、密码、权限和管理操作事件。 |
| 实例 | 用户到 Host URL、home、卷、状态、版本和最后心跳的映射。 |
| 联邦 | OIDC、LDAP 和企业消息身份配置。 |

<a id="model-access"></a>
## 模型访问

身份服务签发访问令牌，DSH Host 把它写入配置的 `inferenceCredential`。模型路由读取该引用并发送到私有 LLM Gateway，由网关校验令牌、执行按用户或按组的配额，并路由到上游模型。

```yaml
- id: llm-deepseek
  name: '@deepseek-ai/dsh-llm-deepseek-api-key'
  config:
    baseURL: https://llm-gateway.internal/anthropic
    apiKeyEnv: DSH_LLM_TOKEN
    models:
      - id: deepseek-flash
        name: DeepSeek V4.1 Flash
```

偏好长期每用户网关 Key 的部署，可以在 provision 阶段把该值注入 Host 凭据存储，并让 `inferenceCredential` 保持未设置。需要短期推理凭据的部署则保留 `inferenceCredential`；插件会在每次登录和刷新时重写它。

<a id="security"></a>
## 安全

- 会话 Cookie 使用 `__Host-`、`HttpOnly`、HTTPS 下的 `Secure`、`SameSite=Lax` 和 `Path=/`；Host 拒绝没有 `__Host-` 名称的 HTTPS 配置。
- State、nonce 和 PKCE 把回调绑定到浏览器和待处理请求。Host 在交换授权码之前比对 state Cookie。
- 每个 ID Token 都校验签名、issuer、client audience、生命周期、nonce、subject 和 instance。
- 令牌、授权码、verifier 和 client secret 不会进入日志或浏览器可读的 JavaScript。
- Host 拒绝为其他 subject 或 instance 签发的令牌；共享 Host 需要显式开启 `sharedHost`。
- 反向代理必须保留外部 `Host` 头，并为私有主机名终止 TLS；Host 把会话绑定到 `redirectUri` 的 origin。
- 管理端使用独立 origin、admin scope 和强制 MFA，不运行在用户 Host 内。

<a id="deployment"></a>
## 部署

每个用户 Host 以 enterprise profile 运行，并显式指定监听地址、公开 URL 和受信主机。Harness 拒绝通配地址绑定。

```sh
dsh --profile enterprise --no-open \
  --host "$(hostname -i | awk '{print $1}')" \
  --public-url https://dsh-alice.example.com \
  --trusted-host dsh-alice.example.com
```

身份服务使用 PostgreSQL 保存用户、会话、审计和实例映射；Redis 可选，用于限流和共享会话缓存。在 ingress 配置 TLS，把签名密钥和 client secret 放入 secret manager，并分别备份身份数据库和每个用户 home。

<a id="implementation-stages"></a>
## 实施阶段

1. **DSH 接入** —— enterprise-auth 包、OIDC 校验、登录路由、会话 Peer 和推理凭据钩子。本包已实现。
2. **身份服务 MVP** —— 本地账号、OIDC 授权码流程、JWKS、刷新轮换、管理员用户 CRUD 和审计。
3. **每用户 Host 与网关** —— provision、实例绑定、ingress 路由和 LLM Gateway 配额链路。
4. **企业运维** —— 组和角色、MFA 和 SSO、配额与用量、会话撤销和审计导出。

<a id="known-limitations"></a>
## 已知限制

- 会话持久化使用 Host 凭据存储；加载该插件的 profile 必须挂载凭据服务。
- 本包只校验浏览器会话；CLI 或个人访问令牌提供方是独立工作。
- 登出会清除本地会话，但不会结束 issuer 的浏览器会话。
- 身份服务、管理端、provisioner 和网关是独立服务，不属于本包。
- 共享 Host 会有意移除每用户隔离。

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — the language sides differ only in locale-specific paired document paths. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.zh.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

<a id="ctxenterprisesessions--enterprisesessions"></a>

### `ctx.enterpriseSessions` — `EnterpriseSessions`

Deployment access for Host plugins that act for the signed-in browser.

```ts cordis-catalog
/**
 * Live session with the freshest access token.
 * @returns the session, or undefined when no browser is signed in.
 */
latest(): EnterpriseSessionView | undefined

/**
 * Live session carried by one request's cookie.
 * @param request - request headers carrying Host and Cookie.
 * @returns the session, or undefined when absent, expired, or bound to another authority.
 */
fromRequest(request: ConnectionTrustRequest): EnterpriseSessionView | undefined
```

Source: [`packages/account/enterprise-auth/src/types.ts`](../../packages/account/enterprise-auth/src/types.ts)
<!-- END GENERATED cordis-surface -->
