---
description: "私有化 DSH 部署的 OpenID Connect 登录：浏览器授权码 + PKCE、Host 侧会话与 owner Peer。"
kind: "package-reference"
---

# @deepseek-ai/dsh-enterprise-auth

[English](README.md) | 中文

## 概述

`dsh-enterprise-auth` 用 OpenID Connect 授权码流程替换启动令牌和配对登录。Host 保存所有令牌；浏览器只拿到不透明的 `HttpOnly` 会话 Cookie。验证通过的会话会成为 Host 的 owner Peer，因此一个 Host 仍是单用户工作区。

本包是私有化部署的 DSH 侧。身份提供方、管理端和 LLM Gateway 都是独立服务；本包负责校验它们的 OIDC 契约，并把访问令牌写入凭据引用，供模型路由使用。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与后续工作](#known-limitations-and-deferred-work)

-----

<a id="use-this-package"></a>
## 使用本包

### 前置条件

身份提供方必须发布标准 discovery 文档和 JWKS，支持带 PKCE S256 的授权码流程，并返回 ID Token 或 UserInfo 端点。ID Token 必须包含 `sub`、`iss`、`aud`（配置的 client id）、`exp` 和 `nonce`；私有化部署还要把 Host 的实例标识放进 `dsh_instance` 或 audience 数组。

每个 DSH Host 服务一个用户。部署会把 Host 绑定到预期的 subject 和 instance，并拒绝为其他用户或其他 Host 签发的令牌。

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

| 字段 | 默认值 | 含义 |
|---|---|---|
| `issuer` | 必填 | OIDC issuer 标识；discovery 从其 well-known 路径读取。 |
| `clientId` | 必填 | 为此 Host 注册的 OAuth client id。 |
| `clientSecret` | 未设置 | 机密客户端密钥；公共客户端可省略，仅使用 PKCE。 |
| `redirectUri` | 必填 | 绝对回调 URL；Host 注册其路径并把会话绑定到它的 origin。 |
| `scopes` | `openid profile email` | 请求的 scope；必须包含 `openid`。 |
| `audience` | 除非 `sharedHost`，否则必填 | 期望的 `dsh_instance` claim，通常是 `dsh:<instanceId>`。 |
| `expectedSubject` | 除非 `sharedHost`，否则必填 | 绑定到此 Host 的用户的 subject。 |
| `sharedHost` | `false` | 接受任意已校验的 subject 和 instance；所有账号都成为 owner。 |
| `cookieName` | HTTPS 下为 `__Host-dsh_session` | 会话 Cookie 名称；HTTPS 要求 `__Host-` 名称。 |
| `cookieMaxAgeDays` | `7` | 浏览器会话的绝对生命周期。 |
| `stateMaxAgeSeconds` | `600` | 单个待处理授权请求的生命周期。 |
| `clockToleranceSeconds` | `30` | ID Token 时间戳允许的时钟偏差。 |
| `requestTimeoutMs` | `10000` | 单次 discovery、JWKS 或 token 请求的超时。 |
| `discoveryMaxAgeMs` | `600000` | discovery 缓存生命周期。 |
| `jwksMaxAgeMs` | `600000` | 签名密钥缓存生命周期。 |
| `allowLoopbackHttp` | `false` | 允许回环开发 issuer 和回调使用 HTTP。 |
| `inferenceCredential` | 未设置 | 接收当前访问令牌的凭据引用。 |
| `postLogoutRedirectUri` | `/` | 本地登出后打开的同源 URL，同时作为登出后跳回地址注册到 issuer。 |

### 替换默认登录提供方

在私有化 profile 中禁用 `@deepseek-ai/dsh-host-authentication-token` 和 `@deepseek-ai/dsh-client-remote-connection`，并在静态前端之前挂载本插件。插件处理 `GET /auth/login`、`redirectUri` 的回调路径、`POST /auth/logout` 和 `GET /auth/me`；未认证的 `GET /` 或 `/index.html` 会跳转到 `/auth/login`，而不是返回裸 401。

把模型路由指向私有网关，并使用本插件写入的凭据：

```yaml
- id: llm-deepseek
  name: '@deepseek-ai/dsh-llm-deepseek-api-key'
  config:
    baseURL: https://llm-gateway.internal/anthropic
    apiKeyEnv: DSH_LLM_TOKEN
```

### 可观察行为

`GET /auth/login` 生成随机 state、nonce 和 PKCE verifier，把待处理请求存入 Host 内存，设置 state Cookie，并跳转到 issuer 的授权端点。回调会比对 state Cookie，携带 verifier 和 client secret 交换授权码，按签名、issuer、audience、生命周期和 nonce 校验 ID Token，应用 subject 和 instance 绑定，设置会话 Cookie，然后跳转到同源返回路径。

连接提供方在每个 required 请求上读取会话 Cookie，并返回该会话的 owner Peer。首个已认证请求创建 Peer；登出、过期或 Host 卸载会销毁它。请求监听器会在访问令牌过期前刷新，并在 issuer 暂时失败后稍后重试。`/auth/me` 返回 `sub`、`email`、`name` 和会话过期时间，不返回任何令牌。仍有效的会话会写入 `enterprise-auth` 的凭据记录，Host 重启或桌面客户端更新后恢复，因此已登录浏览器在会话过期前保持登录。

`POST /auth/logout` 清除 Host 会话。issuer 发布 `end_session_endpoint` 时，浏览器随后携带保留的 ID Token 作为 `id_token_hint`、`postLogoutRedirectUri` 作为 `post_logout_redirect_uri` 打开该端点，issuer 自己的浏览器会话一并结束，再次访问会回到它的登录页；没有该端点时直接跳转到 `postLogoutRedirectUri`。issuer 必须把该 URL 的绝对形式注册为登出后跳回地址。发送 `Accept: application/json` 的调用方会收到 `{ "location": … }` 而不是重定向，因为手动处理重定向的 fetch 读不到目标地址。

Host 插件可通过注入 `enterpriseSessions` 服务读取最近一次签发且仍有效的浏览器会话：`issuer` 是规范化后的 issuer 标识，`latest()` 返回 `subject`、`name`、`email`、`accessToken` 和 `expiresAt`，无人登录时返回 `undefined`。该服务只面向同进程内受信任的 Host 插件；访问令牌不得写入日志、配置文件或浏览器状态。

<a id="understand-the-implementation"></a>
## 理解实现

`src/oidc.ts` 负责 discovery、JWKS 导入、compact-JWS 校验、授权码交换、刷新、UserInfo 回退和撤销。`src/session.ts` 负责不透明会话、Cookie、待处理登录、过期和 Peer 销毁。`src/persistence.ts` 负责把仍有效的会话写入凭据记录、恢复时校验，以及按顺序落盘。`src/routes.ts` 负责浏览器路由和请求监听器。`src/provider.ts` 是同步的 `AuthenticationProvider`；它只读 Host 内存，因此请求认证路径上不会发起网络请求。`src/config.ts` 在加载时校验 URL、Cookie 名称和每用户绑定。

本包支持 `RS256`、`RS384`、`RS512`、`ES256`、`ES384` 和 `ES512` 的 ID Token 签名。只声明其他算法的 issuer 会在 discovery 阶段失败。令牌、授权码、verifier 和 client secret 不会进入日志或浏览器可读状态。

<a id="further-exploration"></a>
## 进一步探索

- [企业认证子系统](../../../docs/subsystems/enterprise-auth.zh.md)
- [凭据子系统](../../../docs/subsystems/credentials.zh.md)
- [Web 服务器子系统](../../../docs/subsystems/web-server.zh.md)
- [Account 包组](../README.zh.md)

## 开发备注

<details>
<summary>维护者工作上下文——点击展开</summary>

无。

</details>

<a id="model-experience"></a>
## 模型体验

None, as this plugin authenticates browser and API requests before any model request and contributes no prompt, tool, or Session content.

#### KV Cache effect

No model request content changes, so no request prefix is invalidated.

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与后续工作

- **会话持久化使用 Host 凭据存储。** 该插件注入 `credentials`，profile 必须挂载凭据服务；持久化记录包含访问令牌和刷新令牌，信任级别与 Host 保存的其他 OAuth 授权相同。
- **个人访问令牌认证的是身份服务，而不是 Host 浏览器路由。** Host 仍只校验浏览器 Cookie；CLI 与脚本使用 issuer 签发的 `dsh_pat_` Bearer 令牌访问 `/api/enterprise/**` 与模型网关，身份服务会与访问令牌一并校验。
- **登出在 issuer 公布时走 end-session 端点。** 插件会清除本地会话、在支持时撤销刷新令牌，并在 issuer 公布 `end_session_endpoint` 时跳转 RP-Initiated Logout；否则只清理本地会话。
- **不包含身份提供方或管理端。** 本地账号、组、配额、审计和管理界面属于实现文档所述 OIDC 契约的独立身份服务。
- **`inferenceCredential` 会把访问令牌写入 Host 凭据存储。** 该存储的信任级别与 API Key 相同；最后一个写入该引用的会话负责移除它，因此共享 Host 上的并发会话可能互相覆盖。
- **共享 Host 会给每个已校验账号 owner 权限。** `sharedHost` 只适用于刻意共享的工作区；每用户隔离要求每用户一个 Host。
