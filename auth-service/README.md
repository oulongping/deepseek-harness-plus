# DSH 认证服务

私有化部署用的独立身份服务：本地账号登录、OpenID Connect 授权服务器、账号与 DSH 实例绑定、管理控制台和审计日志。DSH Host 侧对应的插件是 [`@deepseek-ai/dsh-enterprise-auth`](../../packages/account/enterprise-auth/README.md)，协议约定见 [enterprise-auth 子系统](../../docs/subsystems/enterprise-auth.md)。

从编译、配置、启动到访问，以及管理端、账号服务、DSH Web 和客户端打包的完整流程，见 [DEPLOYMENT.md](DEPLOYMENT.md)。

## 技术栈

- 后端：JDK 21、Spring Boot 3.4.6、Spring Authorization Server 1.4、Spring Security、Spring Data JPA、Flyway、PostgreSQL 16
- 前端：Vue 3、Vue Router、TypeScript、Vite
- 密码：Argon2id（历史 bcrypt 密码仍可校验）
- 客户端：`dsh-web` 机密客户端（authorization code + PKCE + refresh token）；`dsh-admin` 公共 SPA 客户端（PKCE）

## 目录结构

```text
auth-service/
  backend/       Spring Boot 服务、Flyway 迁移、OIDC 参数测试
  admin-web/     Vue 3 管理控制台
  docker-compose.yml
  .env.example
  DEPLOYMENT.md  编译、启动、访问与客户端打包完整流程
```

## 协议能力

| 端点 | 说明 |
|---|---|
| `/.well-known/openid-configuration` | OIDC 发现文档 |
| `/oauth2/authorize` | 授权码 + PKCE S256 |
| `/oauth2/token` | 授权码兑换、刷新令牌轮换 |
| `/oauth2/jwks` | RSA 签名公钥 |
| `/userinfo` | OIDC UserInfo |
| `/connect/logout` | RP-Initiated Logout |

ID Token 与 Access Token 都会写入：

- `sub`：账号 UUID，对应 DSH Host 的 `expectedSubject`
- `dsh_instance`：账号绑定的实例标识，对应 DSH Host 的 `audience`
- `preferred_username`、`name`、`email`、`roles`

`roles` 同时用于管理 API 鉴权：只有带 `ADMIN` 角色的令牌才能访问 `/api/admin/**`，请求 `admin` scope 本身不代表有管理权限。

## 快速开始（Docker Compose）

```sh
cd auth-service
cp .env.example .env        # 修改密码与密钥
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
- `dsh-web` 回调：`http://localhost:8787/auth/callback`（本地 Web：`http://localhost:3080/auth/callback`；Desktop：`http://localhost:3090/auth/callback`）

本地联调时必须让 DSH Web 与认证服务使用同一个站点名。DSH Host 的连接层会拒绝 `Sec-Fetch-Site: cross-site` 的回调：如果认证服务是 `http://localhost:8080`，就用 `http://localhost:3080` 打开 DSH Web，并把 `http://localhost:3080/auth/callback` 注册为 `dsh-web` 的回调。混用 `localhost` 与 `127.0.0.1` 会在回调处得到 `403 forbidden`。

如地址不同，需要同时修改后端环境变量（`AUTH_ISSUER`、回调白名单、`ADMIN_CONSOLE_ORIGINS`）和前端 `.env`。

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

`redirectUri` 必须出现在后端 `DSH_OIDC_REDIRECT_URIS` 中；`clientSecret` 必须与 `DSH_OIDC_CLIENT_SECRET` 一致。一个用户一个 Host，实例标识与主体标识共同阻止令牌跨用户、跨实例使用。

## 管理 API

所有接口要求 `Authorization: Bearer <access_token>` 且令牌带 `ADMIN` 角色。

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/admin/me` | 当前管理员 |
| GET | `/api/admin/users?query=&page=&size=` | 用户列表 |
| POST | `/api/admin/users` | 创建用户 |
| GET | `/api/admin/users/{id}` | 用户详情 |
| PATCH | `/api/admin/users/{id}` | 更新资料、角色、实例、状态 |
| POST | `/api/admin/users/{id}/reset-password` | 重置密码并撤销授权 |
| POST | `/api/admin/users/{id}/revoke-sessions` | 撤销刷新令牌与授权 |
| DELETE | `/api/admin/users/{id}` | 删除用户 |
| GET | `/api/admin/instances` | 账号与实例绑定列表 |
| GET | `/api/admin/audit?page=&size=` | 审计记录 |

限制：管理员不能禁用、删除自己，也不能移除自己的 `ADMIN` 角色。

## 环境变量

| 变量 | 默认值 | 说明 |
|---|---|---|
| `AUTH_ISSUER` | `http://localhost:8080` | 对外 issuer，必须与浏览器访问地址一致 |
| `DB_URL` / `DB_USERNAME` / `DB_PASSWORD` | `jdbc:postgresql://localhost:55432/dsh_auth` / `dsh` / `dsh` | 数据库连接；容器内由 compose 显式覆盖 |
| `AUTH_ADMIN_USERNAME` / `AUTH_ADMIN_PASSWORD` | `admin` / `ChangeMe123!` | 首次启动的管理员 |
| `AUTH_ADMIN_EMAIL` | `admin@example.com` | 管理员邮箱 |
| `DSH_OIDC_CLIENT_SECRET` | `change-me-dsh-secret` | `dsh-web` 客户端密钥 |
| `DSH_OIDC_REDIRECT_URIS` | `http://localhost:8787/auth/callback` | DSH Host 回调白名单，逗号分隔 |
| `ADMIN_OIDC_REDIRECT_URIS` | `http://localhost:5173/callback,http://localhost:5173/login` | 管理端回调与登出白名单 |
| `ADMIN_CONSOLE_ORIGINS` | `http://localhost:5173` | 管理端 CORS 来源 |
| `AUTH_COOKIE_SECURE` | `false` | HTTPS 部署时设为 `true` |
| `AUTH_ACCESS_TOKEN_TTL` / `AUTH_REFRESH_TOKEN_TTL` | `PT15M` / `PT8H` | 令牌有效期 |

只有显式设置的 `ADMIN_OIDC_REDIRECT_URIS`、`DSH_OIDC_REDIRECT_URIS` 会被注册；修改后需要重启服务。客户端只在首次启动时写入数据库，已有行不会被环境变量覆盖。

## 安全说明与已知限制

- 生产环境必须替换默认管理员密码、`DSH_OIDC_CLIENT_SECRET` 与数据库密码，并在 TLS 终止后设置 `AUTH_COOKIE_SECURE=true`。
- RSA 签名密钥目前进程内生成：重启会轮换密钥，已签发的 ID Token 无法再校验，刷新令牌流程会重新签发。生产环境应改为加载受管密钥。
- 禁用账号或重置密码会删除该账号的授权记录，刷新令牌立即失效；已签发的 JWT access token 仍会在剩余有效期内有效。
- 刷新令牌是 Spring Authorization Server 生成的不透明随机值，当前按原值保存在 `oauth2_authorization` 表，应通过数据库访问控制与加密卷保护。若要求数据库只保存哈希，需要自定义 `OAuth2AuthorizationService`。
- 管理控制台把令牌放在 `sessionStorage`（仅当前标签页）。更高安全等级可改为同源 BFF 持有令牌。
- 管理控制台与 DSH Web 共用同一个 issuer 浏览器会话。同一浏览器里切换身份时，先在管理端点“退出”（或使用独立浏览器 profile / 无痕窗口），否则另一个应用会沿用当前 issuer 账号，并被目标实例绑定拒绝。
- 登出使用 issuer 的 RP-Initiated Logout；未配置 `end_session_endpoint` 时只清理本地令牌。
- 审计记录包括登录成功/失败、登出、账号增删改、禁用/启用、重置密码与撤销会话，不记录密码或令牌。

## 验证

```sh
# 后端：OIDC 发现、授权码 + PKCE、ID Token 声明、刷新轮换、管理 API、禁用撤销
cd auth-service/backend
JAVA_HOME=$(/usr/libexec/java_home -v 21) mvn test

# 前端：类型检查与生产构建
cd auth-service/admin-web
npm run build
```
