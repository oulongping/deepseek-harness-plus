# 私有化认证 + DSH Web 多平台部署手册

本手册覆盖从编译、配置、启动到访问的完整流程，包括管理控制台、账号服务、DSH Web 与 Desktop 客户端。第 1–8 节是各平台通用的部署配置与跨平台规则；第 9–11 节按平台分别给出 macOS、Windows、Linux 的完整操作；第 12–18 节是模型配置、验证、变更矩阵、故障排查与运维。

平台章节入口：macOS 见第 9 节，Windows 见第 10 节，Linux 见第 11 节。通用章节中的命令以 POSIX sh（macOS、Linux、WSL、Git Bash）为主，Windows 原生 PowerShell 的对应写法在平台章节或相邻命令块中单列。下文 `<仓库根目录>` 指 `deepseek-harness-plus` 的检出目录（例如 macOS `/Users/<用户>/workspace/deepseek-harness-plus`，Windows `C:\Users\<用户>\workspace\deepseek-harness-plus`）。

文档按「准备 → 配置 → 编译 → 配置 profile → 启动访问 → 客户端更新 → 按平台打包与运行 → 验证 → 运维」组织。首次部署时有一处顺序依赖：账号服务与管理端先按 7.1 启动后，才能在管理端创建用户并拿到主体 UUID（4.4），随后生成部署行（4.5）。

## 目录

- [1. 目标拓扑与约束](#1-目标拓扑与约束)
- [2. 平台矩阵与前置条件](#2-平台矩阵与前置条件)
- [3. 先确定部署参数](#3-先确定部署参数)
- [4. 配置账号服务](#4-配置账号服务)
- [5. 编译与构建产物](#5-编译与构建产物)
- [6. 配置 DSH profile](#6-配置-dsh-profile)
- [7. 启动与访问](#7-启动与访问)
- [8. 客户端更新源与版本发布](#8-客户端更新源与版本发布)
- [9. macOS 平台](#9-macos-平台)
- [10. Windows 平台](#10-windows-平台)
- [11. Linux 平台](#11-linux-平台)
- [12. 平台内置模型（管理端配置）](#12-平台内置模型管理端配置)
- [13. 验证](#13-验证)
- [14. 配置变更与重建矩阵](#14-配置变更与重建矩阵)
- [15. 故障排查](#15-故障排查)
- [16. 生产化清单](#16-生产化清单)
- [17. 内网迁移清单](#17-内网迁移清单)
- [18. 可观测性与备份恢复](#18-可观测性与备份恢复)

<a id="1-目标拓扑与约束"></a>

## 1. 目标拓扑与约束

```text
Browser
  |-- http://localhost:5173   admin-web（静态 SPA，OIDC 公共客户端 dsh-admin，可用 ADMIN_CLIENT_ID 改名）
  |-- http://localhost:8080   auth-service（Spring Authorization Server + PostgreSQL + MinIO）
  |-- http://localhost:3080   DSH Web（enterprise-auth 插件，机密客户端 dsh-web）
  |-- http://localhost:3090   DSH Desktop（enterprise-auth 插件，公共客户端 dsh-desktop，仅 PKCE）
```

必须遵守：

- 一个 DSH Host 对应一个用户、一个实例标识；用户与 `dsh_instance` 一一绑定。
- 认证服务与 DSH Web 必须使用同一个站点名。`localhost:8080 → localhost:3080` 是同站回调；`localhost:8080 → 127.0.0.1:3080` 会被 DSH Host 的连接层判定为 `Sec-Fetch-Site: cross-site`，回调直接返回 `403 forbidden`。
- 管理控制台与 DSH Web 共用认证服务的浏览器会话。同一浏览器里混用 `admin` 和普通用户会互相覆盖；建议管理端使用独立浏览器 profile 或无痕窗口，或切换身份前先退出。
- 官方 DeepSeek 账号登录在本私有化 profile 中关闭；模型访问使用 `DEEPSEEK_API_KEY` 或私有 LLM Gateway。
- 当客户端与账号服务不在同一台机器（例如 Windows 虚拟机里的 Desktop 访问宿主机上的 Docker 服务）时，`AUTH_ISSUER` 必须是客户端能访问的地址，且 Desktop 回调 `http://localhost:3090/auth/callback` 始终发生在客户端本机；具体方案见 7.4。

### 本地开发账号（仅本机）

以下账号只用于本机开发与联调；生产环境必须替换密码，且不要把含真实密码的本文档提交到公开仓库。

| 用途 | 用户名 | 密码 | 其他信息 |
|---|---|---|---|
| 管理控制台（`http://localhost:5173`） | `admin` | `love1314` | 角色 `ADMIN`、`USER` |
| DSH Web / Desktop 登录 | `alice` | `Alice123!` | 主体 UUID `51efe1b0-5ccb-4444-b354-04edbc1253cc`，实例 `dsh:instance-local` |

### 文件位置速查

`auth-service/` 是仓库顶层的独立目录，与 `apps/`、`packages/` 同级；本文档就是 `auth-service/DEPLOYMENT.md`。下文所有仓库内路径都相对于仓库根目录。`~/.dsh` 在 Windows 上对应 `%USERPROFILE%\.dsh`，完整路径与 Shell 对照见 2.4。

| 位置 | 作用 |
|---|---|
| `auth-service/backend/` | Spring Authorization Server、登录页、管理 API |
| `auth-service/admin-web/` | 管理控制台（Vue SPA） |
| `auth-service/docker-compose.yml` | PostgreSQL、Redis、MinIO、backend、admin-web 编排 |
| `auth-service/.env` | **部署值唯一来源**（Git 忽略）：issuer、客户端、回调、实例绑定、MinIO |
| `enterprise/tools/render-deployment.ts` | 从 `.env` 生成两个 bundle 的部署行：`pnpm enterprise deploy` |
| `apps/web-private-bundle/cordis.patch.yml` | **Web 私有层**：部署行由 `.env` 生成，另有离线产品文档页 |
| `apps/desktop-private-auth/cordis.patch.yml` | **Desktop 私有认证配置**：部署行同样由 `.env` 生成，Cookie 名与 3090 回调固定 |
| `apps/desktop-private-auth/package.json` | 私有认证 bundle 的清单，依赖 `dsh-enterprise-auth` |
| `apps/desktop-host/package.json` | Desktop Host 依赖私有认证 bundle，使其进入运行时闭包 |
| `apps/desktop/src/private-auth.ts` | Desktop 壳读取 bundle patch，决定登录地址与固定端口 |
| `apps/desktop/src/project-manager.ts` | 创建/迁移 Desktop profile，加入私有认证 bundle |
| `apps/desktop/scripts/package-target.ts` | 打包时显式打包私有认证 bundle |
| `apps/desktop/packaging/README.md` | Desktop 完整打包、签名与校验说明 |
| `~/.dsh/profiles/desktop/` | **运行时目录**（不在仓库内）：Desktop profile、插件与会话数据 |
| `~/.dsh/profiles/desktop/cordis.patch.yml` | 可选的用户覆盖层；安装包用户不需要编辑 |

<a id="2-平台矩阵与前置条件"></a>

## 2. 平台矩阵与前置条件

### 2.1 角色与支持矩阵

同一套仓库可以承担四种角色；先确认目标平台，再进入对应章节。

| 角色 | 支持平台 | 说明 |
|---|---|---|
| 账号服务 + 管理端 | macOS、Linux、Windows | 通过 Docker Compose 运行；Windows 使用 Docker Desktop（WSL2 后端）。生产环境推荐 Linux + HTTPS 反向代理 |
| DSH Host / DSH Web | macOS、Linux、Windows | Node 24 + pnpm 11；Windows 可在 PowerShell 中原生运行；`localhost` 站点约束三平台一致 |
| Desktop 打包主机 | macOS（arm64 / x64）、Windows x64、Ubuntu x64 | 不支持跨平台交叉打包：macOS 包只能在 macOS 上构建，Windows 包只能在 Windows x64 主机上构建，Linux 包只能在 Ubuntu x64 上构建 |
| DSH Desktop 客户端 | macOS arm64 / x64、Windows x64、Linux x64 | 登录回调统一为 `http://localhost:3090/auth/callback`；运行路径与安装差异见 6.2、第 9–11 节 |

| 工具 | 要求 | 说明 |
|---|---|---|
| JDK | 21 | 账号服务后端、Maven 测试与打包 |
| Maven | 3.9+ | 账号服务后端 |
| Node | 24（仓库声明 `^24.22.3 \|\| >=26.13.1`；24.14 可运行但会提示 engine 警告） | 仓库构建、DSH Web、Desktop 打包 |
| pnpm | 11 | 仓库依赖、Web 与 Desktop 构建 |
| Docker | 可运行 PostgreSQL 16、Redis 7、backend、admin-web 容器 | macOS / Windows 使用 Docker Desktop（Windows 需要 WSL2）；Linux 使用 Docker Engine + Compose 插件 |
| macOS 打包工具 | Xcode Command Line Tools；Node 24 与网络访问 npm / GitHub / nodejs.org | Apple 签名另行需要 Developer ID 证书与公证凭据 |
| Windows 打包工具 | Windows x64、PowerShell 7（`pwsh`）、Git、tar、Python、Visual C++ Build Tools、Windows SDK、.NET SDK | 缺少或版本不兼容会在 helper 构建阶段失败；设置 `PYTHON` 指定不在 PATH 上的 Python |
| Linux 打包工具 | Ubuntu x64 构建机、Node 24、pnpm、Git 与 Electron/AppImage 构建所需依赖 | Linux 打包范围见 11.2 与 [`apps/desktop/packaging/README.md`](../apps/desktop/packaging/README.md) |

### 2.2 各平台环境初始化

macOS 设置 JDK 与安装 Xcode Command Line Tools：

```sh
export JAVA_HOME=$(/usr/libexec/java_home -v 21)
xcode-select --install   # 仅 macOS Desktop 打包需要
```

Linux 设置 JDK 并确认工具链：

```sh
export JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64   # 以实际 JDK 21 安装路径为准
java -version
mvn -version
```

Windows PowerShell 设置 JDK 并启用 Git 长路径（避免仓库长路径问题；已配置可忽略）：

```powershell
$env:JAVA_HOME = 'C:\Program Files\Eclipse Adoptium\jdk-21'   # 以实际 JDK 21 安装路径为准
git config --system core.longpaths true
java -version
mvn -version
```

仓库依赖在所有平台都需要安装：

```sh
cd <仓库根目录>
pnpm install
```

```powershell
Set-Location <仓库根目录>
pnpm install
```

### 2.3 路径与 Shell 对照

全文用同一组占位符表示跨平台路径；在具体命令中按本机平台替换即可。

| 场景 | macOS / Linux / WSL / Git Bash | Windows PowerShell |
|---|---|---|
| 仓库根目录 | `REPO=<仓库根目录>` | `$env:REPO = 'C:\path\to\deepseek-harness-plus'` |
| DSH 用户目录 | `~/.dsh` | `%USERPROFILE%\.dsh`（PowerShell 写成 `$env:USERPROFILE\.dsh`） |
| 环境变量 | `export NAME=value` | `$env:NAME = 'value'` |
| 目录软链接 | `ln -sfn <目标目录> <链接路径>` | `New-Item -ItemType Junction -Path <链接路径> -Target <目标目录>` |
| 复制文件 | `cp a b` | `Copy-Item a b` |
| HTTP / 文本筛选 | `curl`、`grep` | `curl.exe`、`Select-String` |
| 多行命令续行 | 行尾 `\` | 同一行用 `;`，或使用反引号 `` ` `` 续行 |

<a id="3-先确定部署参数"></a>

## 3. 先确定部署参数

在首次启动前确定以下值。它们全部写进 `auth-service/.env`（见 4.1），账号服务、管理端和两个 DSH bundle 都从这一份文件取值：

| 参数 | 本地示例 | 生产示例 | 说明 |
|---|---|---|---|
| `AUTH_ISSUER` | `http://localhost:8080` | `https://auth.example.com` | 必须与发现文档、客户端和浏览器访问地址完全一致；跨机与虚拟机场景见 7.4 |
| DSH Web URL | `http://localhost:3080` | `https://dsh-alice.example.com` | 回调为 `${DSH_WEB_URL}/auth/callback` |
| 管理端 URL | `http://localhost:5173` | `https://admin.example.com` | 回调与登出地址按此填写 |
| DSH 实例标识 | `dsh:instance-local` | `dsh:instance-alice` | 每个用户唯一，写入 Host 的 `audience` |
| 用户 UUID | 管理端「主体标识」 | 同左 | 写入 Host 的 `expectedSubject` |
| 客户端密钥 | `change-me-dsh-secret` | 随机长密钥 | `dsh-web` 机密客户端；`dsh-desktop` 公共客户端不使用密钥 |
| 模型访问 | `DEEPSEEK_API_KEY` | 私有 Gateway token | 不再依赖官方账号 |

<a id="4-配置账号服务"></a>

## 4. 配置账号服务

### 4.1 `auth-service/.env`

从模板创建本地配置（该文件已被 Git 忽略）：

```sh
cd auth-service
cp .env.example .env
```

```powershell
Set-Location auth-service
Copy-Item .env.example .env
```

关键字段：

| 变量 | 本地值 | 说明 |
|---|---|---|
| `DB_PASSWORD` | 自定义 | PostgreSQL 密码 |
| `DB_PORT` | `55432` | Docker 暴露到宿主机的端口，避开本机已有 5432 |
| `AUTH_ISSUER` | `http://localhost:8080` | 必须与浏览器访问地址一致 |
| `AUTH_ADMIN_USERNAME` / `AUTH_ADMIN_PASSWORD` | `admin` / 自定义 | 首次启动创建；已存在时不会覆盖 |
| `AUTH_ADMIN_EMAIL` | 自定义 | 管理员邮箱 |
| `DSH_OIDC_CLIENT_ID` | `dsh-web` | Web Host 使用的机密客户端 id |
| `DSH_OIDC_CLIENT_SECRET` | 与 Web Host 配置一致 | `dsh-web` 机密客户端密钥 |
| `DSH_DESKTOP_OIDC_CLIENT_ID` | `dsh-desktop` | 桌面端公共客户端 id，强制 PKCE S256，无 client secret |
| `DSH_DESKTOP_OIDC_REDIRECT_URIS` | `http://localhost:3090/auth/callback` | 桌面端回调白名单；留空时复用 `DSH_OIDC_REDIRECT_URIS` |
| `DSH_WEB_URL` / `DSH_DESKTOP_URL` | `http://localhost:3080` / `http://localhost:3090` | 两个 Host 的访问地址，回调由它们派生 |
| `DSH_INSTANCE` / `DSH_EXPECTED_SUBJECT` | `dsh:instance-local` / 用户主体 UUID | Host 的实例绑定与主体绑定 |
| `DSH_SHARED_HOST` | `false` | 设为 `true` 时生成 `sharedHost: true`，忽略上面两项绑定，接受该 issuer 验证通过的任何账号 |
| `DSH_SESSION_MAX_AGE_DAYS` | `30` | Host 企业会话的绝对有效期（天），生成到两个 bundle 的 `cookieMaxAgeDays` |
| `DSH_OIDC_REDIRECT_URIS` | `http://localhost:8787/auth/callback,http://localhost:3080/auth/callback,http://localhost:3090/auth/callback` | Web Host 回调白名单；桌面端未单独配置时也复用此列表，逗号分隔 |
| `DSH_OIDC_POST_LOGOUT_REDIRECT_URIS` | 留空 | DSH 客户端登出后跳回的白名单；留空时按每个回调地址的源根地址注册，例如 `http://localhost:3080/` |
| `ADMIN_CLIENT_ID` / `ADMIN_CONSOLE_URL` | `dsh-admin` / `http://localhost:5173` | 管理端公共客户端 id 与地址，回调与构建变量由地址派生 |
| `ADMIN_OIDC_REDIRECT_URIS` | `http://localhost:5173/callback,http://localhost:5173/login,http://localhost:5173/` | 管理端回调与登出 |
| `ADMIN_CONSOLE_ORIGINS` | `http://localhost:5173` | 管理端 CORS 来源 |
| `MINIO_ENDPOINT` | `http://minio:9000` | 插件包对象存储；留空时插件包存 PostgreSQL |
| `MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD` | `minioadmin` / 自定义 | MinIO 管理凭据；Compose 把它们映射为后端的 `MINIO_ACCESS_KEY` / `MINIO_SECRET_KEY` |
| `MINIO_BUCKET` | `dsh-plugins` | 客户端提交插件包的桶；endpoint 为空时回退到 PostgreSQL |
| `AUTH_COOKIE_SECURE` | `false` | HTTPS 部署时必须改为 `true` |
| `AUTH_SESSION_TIMEOUT` | `30d` | 登录会话有效期与 `AUTH_SESSION` 持久 Cookie 的 max-age；桌面客户端更新重启后保持登录，可按安全要求调整 |
| `AUTH_TIMEZONE` | `UTC` | 统计、额度与审计的日期/月份边界时区；部署在中国时区时设为 `Asia/Shanghai` |
| `AUTH_REFRESH_TOKEN_TTL` | `P30D` | 刷新令牌有效期；决定客户端离线或休眠多久后仍可自动续期，可按安全要求调整 |
| `AUTH_LICENSE_FILE` / `AUTH_LICENSE_PUBLIC_KEY` / `AUTH_LICENSE_ENFORCE` | 留空 / 留空 / `false` | Ed25519 签名许可证文件、Base64 SPKI 公钥，以及是否在许可证缺失/无效/过期时拦截客户端与网关并限制席位 |
| `AUTH_LOCAL_LOGIN_ENABLED` | `true` | 设为 `false` 时隐藏并拒绝本地账号密码登录，只保留 OIDC/LDAP 等企业身份入口 |
| `AUTH_LOGIN_MAX_FAILURES` / `AUTH_LOGIN_FAILURE_WINDOW` / `AUTH_LOGIN_LOCKOUT` | `5` / `PT15M` / `PT15M` | 同一用户名在窗口内的失败次数阈值、统计窗口与临时锁定时长；Compose 默认用 Redis 共享计数，`AUTH_LOGIN_ATTEMPT_STORE=db` 时写入 `login_attempts` 表 |
| `REDIS_HOST` / `REDIS_PORT` / `AUTH_LOGIN_ATTEMPT_STORE` | `redis` / `6379` / `redis` | 登录会话（Spring Session）与登录失败计数共享；多实例部署共用同一 Redis 即可，不需要粘性会话。单机无 Redis 调试时可将 `AUTH_LOGIN_ATTEMPT_STORE` 改为 `db`，但 Spring Session 仍要求可连接 Redis |
| `AUTH_WEBAUTHN_RP_ID` | 留空 | WebAuthn 依赖方 ID；留空取 `AUTH_ISSUER` 主机名。管理端与认证服务跨域名部署时设为公共父域（如 `example.com`），并确保 `ADMIN_CONSOLE_ORIGINS` 覆盖管理端来源 |
| `AUTH_TRUST_FORWARDED_FOR` | `false` | 仅在可信反向代理覆盖 `X-Forwarded-For` 时设为 `true`；设为 `false` 时忽略请求中的 `X-Forwarded-For`，只记录 TCP 直连来源地址 |
| `AUTH_CREDENTIAL_ENCRYPTION_KEY` | 留空 | Base64 32 字节 AES-256 密钥（`openssl rand -base64 32`）；配置后供应商 API Key 以 AES-GCM 加密存储，旧明文值仍可读取，重新保存后加密；更换或丢失密钥会导致已加密凭据无法解密 |
| `AUTH_REFRESH_TOKEN_HASH_KEY` | 留空 | Base64 32 字节 HMAC-SHA-256 密钥（`openssl rand -base64 32`），仅用于哈希存储刷新令牌；留空时由 `AUTH_ISSUER` 与 `DSH_OIDC_CLIENT_SECRET` 派生。多实例必须使用同一密钥；更换会使现有刷新令牌失效 |
| `AUTH_OIDC_FEDERATION_ENABLED` 等 `AUTH_OIDC_FEDERATION_*` | `false` | 可选的外部 OIDC 联邦登录：issuer、client id/secret、scopes、入口名称与首次登录自动开通开关；自动开通受许可证席位限制，成功/失败写入审计 |
| `AUTH_LDAP_ENABLED` 等 `AUTH_LDAP_*` | `false` | 可选的 LDAP/AD 登录：URL、base DN、过滤条件或 DN 模板、绑定凭据、属性映射与自动开通开关；`AUTH_LDAP_USE_STARTTLS=true` 时对 `ldap://` 先协商 StartTLS 再绑定，`ldaps://` 直接使用 TLS；服务端证书与主机名会按 JVM 信任库校验 |
| `AUTH_SIGNING_KEY_FILE` | 可选 | 仅在 `auth_signing_keys` 为空时导入的旧 JWK 文件；导入后数据库为准，可移除该文件与卷 |

`.env` 只供 Compose 做 `${...}` 插值；容器实际收到的变量由 `docker-compose.yml` 的 `auth-backend.environment` 逐项列出。不在 `.env.example` 里的后端变量——`SERVER_PORT`、`DB_URL`、`DB_USERNAME`、`AUTH_ACCESS_TOKEN_TTL`、`AUTH_ADMIN_ACCESS_TOKEN_TTL`、`AUTH_PASSWORD_MIN_LENGTH`——要改时先在 `environment` 里加一行引用。

从文件存储升级时，把 `AUTH_SIGNING_KEY_FILE` 指向原 JWK 并启动一次；密钥写入 `auth_signing_keys` 后即可移除该设置。

### 4.2 管理端构建变量

管理端是公共 SPA 客户端，使用 PKCE。这些值由 Compose 从 `.env` 派生后作为 build args 传给 `admin-web`，不再单独维护：

| 构建变量 | 来源 |
|---|---|
| `VITE_OIDC_ISSUER` | `AUTH_ISSUER` |
| `VITE_API_BASE_URL` | `AUTH_ISSUER` |
| `VITE_ADMIN_CLIENT_ID` | `ADMIN_CLIENT_ID` |
| `VITE_REDIRECT_URI` | `${ADMIN_CONSOLE_URL}/callback` |

修改地址后执行 `docker compose up -d --build admin-web`（三个平台相同，Windows 在 PowerShell 中运行）。

`admin-web` 的 CSP `connect-src` 只允许自身源、构建时写入的 `VITE_API_BASE_URL` 与 `VITE_OIDC_ISSUER`；Compose 在运行时把 `CSP_CONNECT_ORIGINS` 设为 `'self'` 加 `${AUTH_ISSUER}`。如果 API 或 OIDC issuer 与 `AUTH_ISSUER` 不同，或直接运行镜像而非 Compose，请在启动容器时显式设置 `CSP_CONNECT_ORIGINS`（空格分隔的额外源，例如 `https://auth.example.com`）。

### 4.3 客户端注册只会在首次启动写入

`DataInitializer` 在启动时创建缺失的 `dsh-web`、`dsh-desktop`、`${ADMIN_CLIENT_ID:-dsh-admin}` 和管理员；对应记录已存在时不会覆盖。已有数据库升级时会补建缺失的 `dsh-desktop` 行；修改 `ADMIN_CLIENT_ID` 后重启会新建对应管理端客户端行，但不会删除旧的 `dsh-admin` 行。修改其他客户端字段（如回调地址）不会更新已存在的客户端行。

刷新令牌只以 HMAC-SHA-256 摘要（`hmac-sha256:<hex>`）写入 `oauth2_authorization`，轮换时把旧令牌摘要记录到 `oauth2_refresh_token_history`；重放已退役刷新令牌会撤销整个授权及新刷新令牌。历史明文刷新令牌在首次使用时自动迁移为哈希，无需手工改库。`AUTH_REFRESH_TOKEN_HASH_KEY` 在多实例间必须一致；更换密钥会使全部现有刷新令牌失效，需要用户重新登录。

两种处理方式：

```sh
# 方式一：重建空数据库（会丢失现有账号/审计）
docker compose down -v
docker compose up -d --build

# 方式二：直接更新已有 dsh-web 客户端
docker compose exec -T postgres psql -U dsh -d dsh_auth -c "
UPDATE oauth2_registered_client
SET redirect_uris = 'http://localhost:8787/auth/callback,http://localhost:3080/auth/callback,http://localhost:3090/auth/callback',
    post_logout_redirect_uris = 'http://localhost:8787/,http://localhost:3080/,http://localhost:3090/'
WHERE client_id = 'dsh-web';
"
```

以下 SQL 示例使用 POSIX shell 引号写法；在 Windows PowerShell 下建议放到 WSL 或 Git Bash 中执行，或把 `-c "..."` 改为单引号字符串并相应调整 SQL 内的双引号。

`post_logout_redirect_uris` 缺失时，客户端登出只会清除 DSH Host 自己的会话，账号服务仍保留浏览器登录态，下一次进入会直接静默重新登录。升级已有部署时必须同时补齐这一列；升级前生成的客户端行不会因重启而被重新写入。

管理端客户端同理，需要时更新 `${ADMIN_CLIENT_ID:-dsh-admin}`（默认 `dsh-admin`）的 `redirect_uris` 与 `post_logout_redirect_uris`；管理端退出后跳回首页，因此两者都必须包含 `${ADMIN_CONSOLE_URL}/`。

已有部署从旧令牌有效期升级时，数据库中的 `oauth2_registered_client.token_settings` 不会随重启更新；需要把 `dsh-web` 与 `dsh-admin` 的刷新令牌有效期改为配置值（例如 30 天）并重新登录一次获取新令牌：

```sh
docker compose exec -T postgres psql -U dsh -d dsh_auth -c "
UPDATE oauth2_registered_client
SET token_settings = replace(
  token_settings,
  '\"settings.token.refresh-token-time-to-live\":[\"java.time.Duration\",28800.000000000]',
  '\"settings.token.refresh-token-time-to-live\":[\"java.time.Duration\",2592000.000000000]'
)
WHERE client_id IN ('dsh-web', 'dsh-admin');
"
```

新安装会直接写入 `.env` 的 `AUTH_REFRESH_TOKEN_TTL`；若修改了 `ADMIN_CLIENT_ID`，请将上面 SQL 中的 `'dsh-admin'` 替换为配置值；`DSH_SESSION_MAX_AGE_DAYS` 修改后需要重新执行 `pnpm enterprise deploy`，并重新打包 Desktop 客户端或重启 DSH Web。

### 4.4 创建用户并绑定实例

账号服务与管理端启动后（见 7.1）执行：

1. 打开管理控制台 `http://localhost:5173`，用管理员登录。
2. 在「用户」新建账号，填写用户名、初始密码、显示名。
3. 填写「DSH 实例标识」，例如 `dsh:instance-local`；同一实例只能绑定一个账号。
4. 保存后打开编辑弹窗，记录「主体标识」UUID，填入 `.env` 的 `DSH_EXPECTED_SUBJECT`。

### 4.5 生成 DSH 端部署行

`.env` 是部署值的唯一来源：账号服务由 Compose 直接读取，Web 与 Desktop 两个 bundle 的 YAML 由生成器写入。

```sh
pnpm enterprise deploy         # 改写两个 bundle 的标记块
pnpm enterprise deploy:check   # 只检查是否过期，用于提交前或 CI
```

以上命令在任意平台相同（Windows 在 PowerShell 中执行）。生成器会先校验 `.env` 自身的自洽性，任一不满足就拒绝写入：

- `DSH_WEB_URL` 派生的回调必须出现在 `DSH_OIDC_REDIRECT_URIS`；`DSH_DESKTOP_URL` 派生的回调必须出现在 `DSH_DESKTOP_OIDC_REDIRECT_URIS`（该变量留空时校验 `DSH_OIDC_REDIRECT_URIS`）；
- `${ADMIN_CONSOLE_URL}/callback` 与 `${ADMIN_CONSOLE_URL}/` 必须出现在 `ADMIN_OIDC_REDIRECT_URIS`，其源站必须出现在 `ADMIN_CONSOLE_ORIGINS`；
- `DSH_EXPECTED_SUBJECT` 必须是管理端显示的账号 UUID；
- 任一地址是 loopback HTTP 时写入 `allowLoopbackHttp: true`。Desktop 回调 `http://localhost:3090` 始终是 loopback，所以即使在 HTTPS 内网部署下也会写入；但非 loopback 的 `http://` 地址仍会被 Host 拒绝，内网必须用 HTTPS。

`DSH_SHARED_HOST=true` 时两个 bundle 改为生成 `sharedHost: true`，不再要求 `DSH_INSTANCE` 与 `DSH_EXPECTED_SUBJECT`。

Web 标记块包含 `clientSecret` 与主体标识；Desktop 标记块只含 `clientId: dsh-desktop`，不再分发客户端密钥。改完 `.env` 后不要把手改的生成结果提交到公开仓库。

单用户 Host 的部署配置可由管理端「实例绑定 → 下载部署包」生成：`GET /api/admin/enterprise/instances/{userId}/provision` 返回该账号专属的 cordis patch、入口片段与操作步骤，其中 `expectedSubject` 取账号 UUID、`audience` 取实例标识、回调为 `Host URL + /auth/callback`。部署方仍需为账号创建 Host profile、注入 `DSH_OIDC_CLIENT_SECRET` 并把回调加入 `DSH_OIDC_REDIRECT_URIS`；管理端「客户端管理」可对单台安装执行撤销/恢复，被撤销的客户端在下次策略读取后清除网关令牌并暂停模型调用。

邀请与找回密码：配置 `AUTH_MAIL_HOST` 等 `AUTH_MAIL_*` 变量后，管理端用户详情「发送邀请」会向账号邮箱发送 24 小时邀请链接，登录页「忘记密码？」可自助申请 30 分钟重置链接；未配置 SMTP 时邀请接口返回可复制的链接。审计外送在「系统设置 → Webhook」勾选「审计事件」后生效。生产多副本部署可使用 `auth-service/deploy/helm/dsh-auth` Helm Chart（含 Deployment、Service、Ingress、ServiceMonitor 与健康探针），并接入 `/actuator/prometheus` 与日志采集。

管理端「系统设置」中的「强制两步验证」开启后，所有未绑定 TOTP/WebAuthn 的账号在密码登录成功后会被引导到强制绑定页，绑定动态口令后完成登录；账号可通过管理端右上角「修改密码」自助改密，修改后其全部持久化会话失效。管理端用户详情可查看该账号的持久化会话列表并逐条撤销。

CLI 与脚本使用管理端「访问令牌」签发或由账号自助签发的个人访问令牌（`dsh_pat_...`，仅显示一次，可设过期时间与单独撤销）：把令牌放进 `Authorization: Bearer` 或 `x-api-key` 即可调用 `/api/enterprise/**` 与模型网关，无需浏览器会话。客户端诊断上传到 `POST /api/enterprise/diagnostics`，管理端「客户端诊断」可查看、查看详情与删除。

### 4.6 许可证配置

许可证有两种来源，优先级如下：

1. **签名许可证文件（权威来源）**：`AUTH_LICENSE_FILE` 非空时，后端从该文件读取授权主体、到期日期与席位，并校验 Ed25519 签名；管理端「设置 → 许可证」字段置灰，仅展示文件中的值。
2. **控制台配置（仅展示兜底）**：`AUTH_LICENSE_FILE` 为空时，读取管理端「设置 → 许可证」保存的主体、到期日期与席位数（`enterprise_settings`）。未启用签名文件时也可在控制台填写，但仅用于展示和预警。

启用签名许可证：

```sh
cd auth-service
# 生成许可证和密钥对；已有 license-key.json 会复用，不会覆盖
node scripts/issue-license.mjs \
  --subject "公司名称" --expires 2027-12-31 --seats 500 \
  --key license-key.json --out license.json
```

`--subject` 是许可证中登记的授权主体（公司/组织名称，用于管理端展示，不参与用户匹配）；`--seats 0` 表示不限席位。脚本会打印 `AUTH_LICENSE_PUBLIC_KEY=...`，把它写入 `.env`，同时配置：

```sh
AUTH_LICENSE_FILE=/app/license.json
AUTH_LICENSE_PUBLIC_KEY=<脚本输出的 Base64 SPKI 公钥>
AUTH_LICENSE_ENFORCE=true
```

`docker-compose.yml` 已把 `./license.json` 只读挂载到 `auth-backend` 容器的 `/app/license.json`，因此 `AUTH_LICENSE_FILE` 要写容器内路径 `/app/license.json`。修改 `.env` 后重建 backend 容器生效：

```sh
docker compose up -d auth-backend
```

以上 Node 命令和 Docker 命令在三个平台相同；Windows 在 PowerShell 中运行 `node` 命令并注意续行写法（可用单行或反引号续行）。

`AUTH_LICENSE_ENFORCE=true` 时，许可证缺失（`UNLICENSED`）、签名无效（`INVALID`）、已过期（`EXPIRED`）会拒绝客户端配置、模型网关调用和新建账号；`OVER_SEATS` / `WARNING` 继续服务并在管理端预警；新建账号以及将禁用账号重新启用（包括 SCIM PUT/PATCH）都会受 `seats` 上限限制。设为 `false` 时只展示许可证状态，不拦截请求。

`license-key.json` 是签发私钥，必须离线保管，不要提交到仓库；`license.json` 与 `license-key.json` 已在 `.gitignore` 中忽略。修改许可证内容（主体、到期日、席位）时用同一个 `license-key.json` 重新签发覆盖 `license.json` 即可，后端每次读取文件，无需重启容器；更换密钥对后还要同步更新 `.env` 的 `AUTH_LICENSE_PUBLIC_KEY` 并重建 backend。

<a id="5-编译与构建产物"></a>

## 5. 编译与构建产物

### 5.1 账号服务后端

macOS / Linux：

```sh
cd auth-service/backend
mvn clean test
mvn -DskipTests package
```

Windows PowerShell：

```powershell
$env:JAVA_HOME = 'C:\Program Files\Eclipse Adoptium\jdk-21'   # 已在当前会话设置可省略
Set-Location auth-service\backend
mvn clean test
mvn -DskipTests package
```

产物：`auth-service/backend/target/auth-service-0.1.0.jar`。容器方式由 `docker compose build auth-backend` 完成，多阶段构建会自动执行 Maven 打包；三个平台都可以只用 Docker 构建，无需本机 JDK。

### 5.2 管理控制台

```sh
cd auth-service/admin-web
npm ci
npm run build
```

产物：`auth-service/admin-web/dist/`。容器方式由 `docker compose build admin-web` 完成；`VITE_*` 变量在构建时写入静态资源，修改后必须重新构建镜像。

### 5.3 DSH Web / 仓库产物

```sh
cd <仓库根目录>
pnpm run build:artifacts    # 生成 Host/Client/Desktop/Web 全部运行产物
# 或完整校验：
pnpm run build
# 只重建浏览器端 Web 产物：
pnpm run build:web
```

`build:artifacts` 会生成 `lib/`、Client 浏览器 bundle 和 `apps/web/dist`；`start:web` 直接使用这些产物。`dev:web` 会先执行 `build:artifacts`，再启动 Web 并持续重建浏览器端 bundle。

产品文档已内嵌到 Web 与 Desktop 产物：`build:web` 会先以 `/docs/` 为基路径构建中文文档站到 `apps/web/public/docs`，再复制成 `apps/web/dist/docs`；Desktop 复用同一份 `dist`，通过 `dsh-app://app/docs/...` 本地加载，不需要访问公网。修改 `docs/` 或 `website/` 后，必须重新执行 `pnpm run build:web`（或 `pnpm run build` / `pnpm run build:artifacts`），然后重启 DSH Web 或重新打包 Desktop；`apps/web/public/docs` 是生成目录，不提交到 Git。部署后可在设置页打开「产品文档」，或直接访问 `${DSH_WEB_URL}/docs/guide/quickstart` 验证。

如果修改了 `packages/account/enterprise-auth` 源码，需要重新构建该包或执行 `pnpm run build:artifacts`，然后重启 DSH Web 进程；profile 配置改动则可由运行中的 Web 热加载。

<a id="6-配置-dsh-profile"></a>

## 6. 配置 DSH profile

### 6.1 DSH Web profile

DSH Web 使用 `~/.dsh/profiles/web`（Windows 为 `%USERPROFILE%\.dsh\profiles\web`）。开发态把本地插件链接进 profile。

macOS / Linux：

```sh
REPO=/path/to/deepseek-harness-plus
WEB=~/.dsh/profiles/web
mkdir -p "$WEB/node_modules/@deepseek-ai"
ln -sfn "$REPO/packages/account/enterprise-auth" \
  "$WEB/node_modules/@deepseek-ai/dsh-enterprise-auth"
ln -sfn "$REPO/packages/client/ui-settings-enterprise" \
  "$WEB/node_modules/@deepseek-ai/dsh-client-ui-settings-enterprise"
ln -sfn "$REPO/packages/client/ui-skills-library" \
  "$WEB/node_modules/@deepseek-ai/dsh-client-ui-skills-library"
ln -sfn "$REPO/enterprise/plugins/startup-animation" \
  "$WEB/node_modules/@local/startup-animation"
ln -sfn "$REPO/apps/web-private-bundle" \
  "$WEB/node_modules/@deepseek-ai/dsh-web-private-bundle"
```

Windows PowerShell（如已有同名链接，先删除；目录联接不需要管理员权限或开发者模式）：

```powershell
$env:REPO = 'C:\path\to\deepseek-harness-plus'
$WEB = Join-Path $env:USERPROFILE '.dsh\profiles\web'
New-Item -ItemType Directory -Force -Path (Join-Path $WEB 'node_modules\@deepseek-ai') | Out-Null
New-Item -ItemType Junction -Path (Join-Path $WEB 'node_modules\@deepseek-ai\dsh-enterprise-auth') -Target (Join-Path $env:REPO 'packages\account\enterprise-auth')
New-Item -ItemType Junction -Path (Join-Path $WEB 'node_modules\@deepseek-ai\dsh-client-ui-settings-enterprise') -Target (Join-Path $env:REPO 'packages\client\ui-settings-enterprise')
New-Item -ItemType Junction -Path (Join-Path $WEB 'node_modules\@deepseek-ai\dsh-client-ui-skills-library') -Target (Join-Path $env:REPO 'packages\client\ui-skills-library')
New-Item -ItemType Junction -Path (Join-Path $WEB 'node_modules\@local\startup-animation') -Target (Join-Path $env:REPO 'enterprise\plugins\startup-animation')
New-Item -ItemType Junction -Path (Join-Path $WEB 'node_modules\@deepseek-ai\dsh-web-private-bundle') -Target (Join-Path $env:REPO 'apps\web-private-bundle')
```

`~/.dsh/profiles/web/package.json` 增加依赖，并把私有 bundle 追加到 `dsh.profile.bundles` 末尾：顺序即层序，私有层必须在 `dsh-web-app` 与 `@deepseek-ai/dsh-experimental-plugin-market-bundle` 之后，否则它对同 id 行的覆盖会被后一层写回。Windows 上把 `link:` 后的路径写成绝对路径并使用正斜杠，例如 `link:C:/work/deepseek-harness-plus/...`。

```json
{
  "dependencies": {
    "@deepseek-ai/dsh-enterprise-auth": "link:/path/to/deepseek-harness-plus/packages/account/enterprise-auth",
    "@deepseek-ai/dsh-client-ui-settings-enterprise": "link:/path/to/deepseek-harness-plus/packages/client/ui-settings-enterprise",
    "@deepseek-ai/dsh-client-ui-skills-library": "link:/path/to/deepseek-harness-plus/packages/client/ui-skills-library",
    "@local/startup-animation": "link:/path/to/deepseek-harness-plus/enterprise/plugins/startup-animation",
    "@deepseek-ai/dsh-web-private-bundle": "link:/path/to/deepseek-harness-plus/apps/web-private-bundle"
  },
  "dsh": {
    "profile": {
      "bundles": [
        "@deepseek-ai/dsh-base",
        "@deepseek-ai/dsh-web-app",
        "@deepseek-ai/dsh-experimental-plugin-market-bundle",
        "@deepseek-ai/dsh-client-ui-skills-library",
        "@local/startup-animation",
        "@deepseek-ai/dsh-web-private-bundle"
      ]
    }
  }
}
```

`apps/web-private-bundle/cordis.patch.yml` 有两类行：标记块之外的私有行（当前是离线产品文档页），和两个标记之间的部署行——关闭官方登录插件、插入 `enterprise-auth` 与 `enterprise-settings`、指向私有插件索引与企业网关。部署行由 `.env` 生成（见 4.5），不要手改。`@deepseek-ai/dsh-client-ui-skills-library` 与 `@local/startup-animation` 由各自的 bundle 层挂载：`dsh web` 首次自动创建 Web profile 时会默认选中它们，手动编写的 profile 必须像上面一样把两者加入 `dsh.profile.bundles`，这样插件管理器的开关才能实际卸载对应入口；技能库的默认发现源由 `DSH_DESKTOP_*_SOURCES` 环境变量提供，Web 未设置时默认为空。

因此 profile 自己的 `cordis.patch.yml` 只保留个人偏好，不再出现任何部署值：

```yaml
- id: ui-settings-general
  config:
    welcomeNoticeVersion: 2026-09-28.1
- id: ui-theme
  config:
    preference: system
```

`enterprise-settings` 在设置面板新增只读的「企业」页：组织与账号、本月额度、账号级服务端用量（全部设备）、本机用量、模型与客户端策略、更新通道和私有插件市场。它通过 `enterprise-auth` 的 `enterpriseSessions` 服务读取 `/api/enterprise/config`，本机用量保存在安装凭据存储中，重启 Host 后不会丢失，并通过 `/api/enterprise/local-usage` 上报用于对账。本部署关闭 `publishPluginIndex` 且不再向 `plugin-market` 注入企业索引：企业插件目录、安装、更新、卸载统一在「插件 → 企业市场」页展示，避免与「发现」页重复；管理端「插件市场」发布插件后，客户端刷新企业市场页即可看到新目录。`clientVersion` 可省略：省略时 Host 用自身发布版本参与客户端策略校验；桌面端打包客户端会传入实际构建版本（`app.getVersion()`）。

字段对照（生成器写入的值与 `.env` 名称的对应关系）：

| 字段 | 来源 |
|---|---|
| `issuer` | `AUTH_ISSUER` |
| `clientId` | Web 为 `DSH_OIDC_CLIENT_ID`；Desktop 为 `DSH_DESKTOP_OIDC_CLIENT_ID`（默认 `dsh-desktop`） |
| `clientSecret` | 仅 Web 写入 `DSH_OIDC_CLIENT_SECRET`；Desktop 公共客户端不写入 |
| `redirectUri` | Web 为 `${DSH_WEB_URL}/auth/callback`；Desktop 为 `${DSH_DESKTOP_URL}/auth/callback`，必须已在对应白名单内 |
| `audience` | `DSH_INSTANCE`（等于用户的 `dsh_instance`） |
| `expectedSubject` | `DSH_EXPECTED_SUBJECT`（用户的 UUID） |
| `allowLoopbackHttp` | issuer 与两个回调都是 loopback HTTP 时写入 `true` |
| `postLogoutRedirectUri` | 默认 `/`；登出后回到 Host 根路径，issuer 需把其绝对形式加入登出白名单 |

模型访问：官方账号路由已关闭。生成块把 `llm-deepseek` 指向 `${AUTH_ISSUER}/api/enterprise/llm`，`apiKeyEnv` 为 `DSH_ENTERPRISE_GATEWAY_TOKEN`；不使用企业网关时，在 profile 层覆盖这一行（`baseURL` / `apiKeyEnv`），密钥再由 `~/.dsh/.credentials.yaml`、启动环境或项目 `.env` 提供。

### 6.2 DSH Desktop profile

Desktop 使用安装包内置的私有 bundle，不需要用户编辑 `~/.dsh/profiles/desktop/cordis.patch.yml`。配置来源是仓库中的：

```text
apps/desktop-private-auth/cordis.patch.yml
```

以下位置不要混淆：

| 层面 | 路径 | 说明 |
|---|---|---|
| 仓库源文件 | `apps/desktop-private-auth/cordis.patch.yml` | 部署行由 `.env` 生成；改 `.env` 后需 `pnpm enterprise deploy` 并重新打包 |
| 安装包内（macOS） | `<DeepSeek Harness Plus.app>/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-desktop-private-auth/cordis.patch.yml` | 只读，随安装包分发 |
| 安装包内（Windows） | `%LOCALAPPDATA%\Programs\DeepSeek Harness Plus\resources\app.asar\dsh\node_modules\@deepseek-ai\dsh-desktop-private-auth\cordis.patch.yml`（以实际安装目录为准） | 只读，随安装包分发 |
| 运行时 profile | `~/.dsh/profiles/desktop/package.json`（Windows：`%USERPROFILE%\.dsh\profiles\desktop\package.json`） | 启动时自动加入该 bundle；用户无需编辑 |

Desktop 登录配置以这份文件为准：

- `issuer`：登录页地址来源。`http://localhost:8080` 会打开 `http://localhost:8080/login`。
- `redirectUri`：回调地址与固定端口来源。`http://localhost:3090/auth/callback` 会让 Host 监听 `127.0.0.1:3090`。
- `clientId`：固定使用账号服务的桌面公共客户端 `dsh-desktop`（可通过 `DSH_DESKTOP_OIDC_CLIENT_ID` 改名）；公共客户端仅使用 PKCE S256，不配置 `clientSecret`。
- `cookieName` / `audience` / `expectedSubject`：按部署和登录账号填写。
- 修改后必须重新打包才会生效。

该 bundle 与 Web 的差异是回调地址、Cookie 名和 `inferenceCredential`：Desktop 壳在登录回调时就写入网关凭据，因此不依赖设置页先加载。生成结果节选：

```yaml
- id: enterprise-auth
  name: '@deepseek-ai/dsh-enterprise-auth'
  config:
    issuer: <AUTH_ISSUER>
    clientId: <DSH_DESKTOP_OIDC_CLIENT_ID>
    redirectUri: <DSH_DESKTOP_URL>/auth/callback
    cookieName: dsh_desktop_session
    audience: <DSH_INSTANCE>
    expectedSubject: <DSH_EXPECTED_SUBJECT>
    inferenceCredential: DSH_ENTERPRISE_GATEWAY_TOKEN
```

同时禁用与 Web 相同的官方认证插件（`authentication-token`、`remote-connection`、`deepseek-account`、`llm-deepseek-account`、`ui-settings-account`、`ui-account-notifications`）。

分发链路：

1. `apps/desktop-private-auth` 依赖 `@deepseek-ai/dsh-enterprise-auth`；
2. `apps/desktop-host` 依赖该 bundle，因此它进入 Desktop 运行时依赖闭包并随安装包分发；
3. Desktop 首次创建 `~/.dsh/profiles/desktop` 时，默认 bundle 列表为 `dsh-base`、`dsh-web-app`、`dsh-desktop-host`、`dsh-client-ui-skills-library`、`@local/startup-animation`、`dsh-desktop-private-auth`；技能库和启动动画由各自的 bundle 层挂载，插件管理器关闭该 bundle 后会一并移除对应入口；
4. 已存在的 profile 会在下次启动时自动补上技能库、启动动画与私有登录 bundle；如果旧 profile 的 `cordis.patch.yml` 仍直接配置了 `enterprise-auth`，则保留旧配置、不重复插入，用户删除旧配置后由 bundle 接管。

Desktop 壳从 runtime 内的 bundle patch 读取 `redirectUri`，然后：

1. 让 Host 固定监听 `127.0.0.1:3090`，`ready` 地址为 `http://localhost:3090/`；
2. 启动时先打开私有登录窗口，加载 `http://localhost:3090/auth/login`，由账号服务完成登录；
3. 回调写入 `dsh_desktop_session` 后，用该 Cookie 访问 Host `/auth/me` 验证会话；
4. 验证成功才加载工作区，未登录不会显示官方登录页或直接进入工作区。

多用户分发：bundle 中的 `expectedSubject` / `audience` 会把每台客户端绑定到一个账号。要把同一个客户端分发给多个用户，在 `.env` 设 `DSH_SHARED_HOST=true` 后重新生成（接受该 issuer 验证通过的任意账号），或为每个用户生成不同的 bundle patch。

`dsh_desktop_session` 与 Web 的 `dsh_session` 使用不同名称，避免同一 `localhost` 域名下两种 Host 会话互相覆盖。

`~/.dsh/profiles/desktop/cordis.patch.yml`（Windows 为 `%USERPROFILE%\.dsh\profiles\desktop\cordis.patch.yml`）仍保留为可选的用户覆盖层，用于本机调试或临时改配置；它不是分发的必要条件。

<a id="7-启动与访问"></a>

## 7. 启动与访问

### 7.1 启动账号服务与管理端

```sh
cd auth-service
docker compose up -d --build
docker compose ps
```

以上命令在 macOS / Linux 终端、WSL 和 Windows PowerShell 中相同；Windows 使用 Docker Desktop 时先启动 Docker Desktop。Windows 若没有 `cp` 等 POSIX 命令，按 4.1 的 `Copy-Item` 写法准备 `.env`。

| 服务 | 地址 |
|---|---|
| 认证服务 | `http://localhost:8080` |
| 健康检查 | `http://localhost:8080/actuator/health` |
| 发现文档 | `http://localhost:8080/.well-known/openid-configuration` |
| JWKS | `http://localhost:8080/oauth2/jwks` |
| 管理控制台 | `http://localhost:5173` |
| PostgreSQL | `localhost:55432`（仅本机调试） |

首次启动后，回到 4.4 创建用户并绑定实例，再回到 4.5 生成 DSH 部署行。

### 7.2 启动 DSH Web

首次或修改源码后：

```sh
cd <仓库根目录>
pnpm run start:web
```

开发态（构建 + 热重建浏览器 bundle）：

```sh
pnpm run dev:web
```

Windows 在 PowerShell 中执行相同命令，profile 位于 `%USERPROFILE%\.dsh\profiles\web`。两者都占用 3080，不要同时启动。profile 配置改动通常由运行中的 Web 热加载；插件源码改动需要重新构建并重启。

默认监听 `127.0.0.1:3080`，但**浏览器必须访问 `http://localhost:3080/`**，与 issuer 同站。不要使用 `http://127.0.0.1:3080/`。

### 7.3 访问顺序

1. 打开 `http://localhost:3080/`，跳转到 `http://localhost:8080/login`（自建登录页）。
2. 用绑定了 `dsh:instance-local` 的用户登录。
3. 回调 `http://localhost:3080/auth/callback` 成功，进入 DSH Web。
4. 管理控制台使用独立浏览器 profile 或无痕窗口打开 `http://localhost:5173`，用管理员登录。
5. Desktop 客户端安装后直接启动，由壳打开私有登录窗口并完成 3090 回调。

### 7.4 跨机与虚拟机访问（Windows 虚拟机 / 独立客户端）

当账号服务不在客户端所在机器上时，先确认一个事实：客户端里的 `localhost` 指向客户端自己，而不是运行 Docker 的宿主机。`AUTH_ISSUER` 必须是客户端浏览器或 Desktop 壳实际访问的源；Desktop 的回调 `http://localhost:3090/auth/callback` 始终在客户端本机监听，无需把 3090 转发到宿主机。

有两种连接方式，按场景选择。

#### 7.4.1 内网正式方式（HTTPS 域名）

- 在宿主机或服务器上用反向代理终止 TLS，配置 `AUTH_ISSUER=https://auth.<内网域名>`、`DSH_WEB_URL=https://dsh.<内网域名>`；两者必须同站（同一 eTLD+1），并设置 `AUTH_COOKIE_SECURE=true`，防火墙允许客户端访问反向代理。
- 回调白名单：`DSH_DESKTOP_OIDC_REDIRECT_URIS` 至少包含 `http://localhost:3090/auth/callback`；`DSH_OIDC_REDIRECT_URIS` 包含 `${DSH_WEB_URL}/auth/callback`；`DSH_OIDC_POST_LOGOUT_REDIRECT_URIS` 包含对应根地址。改完 `.env` 后执行 `pnpm enterprise deploy`、重建容器，并重新打包客户端或重启 DSH Web（见 14、8.3 与第 9–11 节）。
- 具体内网参数与约束见 17。生产环境不要依赖端口转发。

#### 7.4.2 本机开发方式（保留 `AUTH_ISSUER=http://localhost:8080`，以 UTM Windows 虚拟机客户端为例）

1. 宿主机启动账号服务（与浏览器需要的 DSH Web），确认本机可访问：

```sh
curl -s http://localhost:8080/actuator/health
curl -s http://localhost:3080/   # 仅浏览器 Web 需要
```

Windows 宿主机用 `curl.exe` 或 `Invoke-RestMethod`。Docker Compose 默认只把端口绑定到宿主机的 `127.0.0.1`，因此需要一个宿主机侧转发，把虚拟机网卡地址上的端口转到 `127.0.0.1`。

2. 找到虚拟机可达的宿主网卡地址（例如 UTM 共享网络常见的是 `192.168.64.1`；VirtualBox、VMware、Parallels 在各自虚拟网络设置中查看，或在虚拟机内查看默认网关），并在宿主机防火墙中允许虚拟机网段访问 8080（以及浏览器 Web 需要时的 3080）。用任意 TCP 转发器监听“宿主机虚拟机网卡 IP:8080”并转发到 `127.0.0.1:8080`，例如宿主机安装了 `socat` 时：

```sh
socat TCP-LISTEN:8080,bind=<宿主机VM网卡IP>,fork,reuseaddr TCP:127.0.0.1:8080
```

若宿主机开启了 SSH，也可以改在 Windows 虚拟机中建立 SSH 本地转发（保持该终端运行）：

```powershell
ssh -N -L 8080:127.0.0.1:8080 <宿主机用户名>@<宿主机VM网卡IP>
```

使用 SSH 转发时无需下一步的 `netsh portproxy`，但宿主机防火墙需允许 SSH（默认 22）。

3. Windows 虚拟机中映射 `localhost:8080`（管理员 PowerShell）：

```powershell
netsh interface portproxy add v4tov4 listenaddress=127.0.0.1 listenport=8080 connectaddress=<宿主机VM网卡IP> connectport=8080
netsh interface portproxy show all
```

使用 SSH 转发时跳过此步。`portproxy` 规则写入注册表，虚拟机重启后仍生效；虚拟机网络模式或宿主网卡 IP 变化时更新 `connectaddress`。验证：

```powershell
curl.exe -s http://localhost:8080/actuator/health
```

返回健康 JSON 后，用默认 `.env`（`AUTH_ISSUER=http://localhost:8080`、`DSH_DESKTOP_OIDC_REDIRECT_URIS` 含 `http://localhost:3090/auth/callback`）生成的 Windows 客户端即可打开登录页、完成登录并通过账号服务网关调用模型。桌面端 3090 回调由客户端本机完成，不要转发 3090。

4. 如果还要在虚拟机浏览器中使用 DSH Web，再对 3080 做同样的两段转发（宿主转发到 `127.0.0.1:3080`，虚拟机 `netsh` 加一条 `listenport=3080 connectport=3080`），浏览器访问 `http://localhost:3080/` 以保持与 issuer 同站；DSH Web 要在宿主机运行并按 6.1 配置 profile。

5. 清理 Windows 映射：

```powershell
netsh interface portproxy delete v4tov4 listenaddress=127.0.0.1 listenport=8080
```

不要用 `netsh interface portproxy reset`，它会清掉其他映射。宿主机转发进程停止后端口关闭；宿主机或 Mac 重启后需要重新启动宿主侧转发，`portproxy` 规则会保留。

6. 安全：宿主侧转发只绑定虚拟机或主机专用网卡，不要暴露到不可信网络；本地明文 HTTP 仅用于单机开发联调，生产环境按 7.4.1 改为 HTTPS。

#### 7.4.3 其他宿主平台

macOS / Linux 宿主机与上述步骤相同（宿主机 TCP 转发 + Windows 虚拟机 `netsh portproxy` 或 SSH 转发）。如果宿主机是运行 Docker Desktop（WSL2）的 Windows，先用同一台机器的非 loopback 网卡地址验证能访问容器端口（Docker Desktop 发布的端口通常对本机局域网开放，但 Windows 防火墙或 Hyper-V/WSL 虚拟交换机可能拦截），再用同样的 `netsh` 或 SSH 转发给运行客户端的虚拟机。无法确认网络路径时，优先使用 7.4.1 的 HTTPS 域名方式。

<a id="8-客户端更新源与版本发布"></a>

## 8. 客户端更新源与版本发布

### 8.1 接入管理端更新源（feed）

客户端更新源接管理端 feed 时，依次执行：

1. 在管理端「更新推送 → 桌面客户端安装包」上传对应通道、版本、平台的安装包。
2. 把管理端页面显示的 feed 地址与通道写入对应平台配置文件；平台文件覆盖 `.env.shared`，shell 环境变量优先级最高，`DSH_DESKTOP_UPDATE_CHANNEL` 默认为 `stable`。

| 目标平台 | 配置文件 | feed 地址示例 | 说明 |
|---|---|---|---|
| macOS arm64 / x64 | `.env.shared` / `.env.macos` | `http://localhost:8080/api/enterprise/updates/feed/mac-arm64/`（x64 用 `mac-x64`） | 本地 macOS `--unsigned` 只读取其中 `DSH_DESKTOP_UPDATE_CHANNEL` 与 `DSH_DESKTOP_UPDATE_FEED_URL`；未设置时不写入 `app-update.yml` |
| Windows x64 / arm64 | `.env.shared` / `.env.windows` | `http://localhost:8080/api/enterprise/updates/feed/win-x64/`（arm64 用 `win-arm64`） | unsigned 构建读取 `.env.shared` 与 `.env.windows` 并校验 mandatory-update 配置；未设置 feed 时不写入 `app-update.yml` |
| Linux x64 | 打包预设或 `.env.linux` | 按 11.2 的测试预设与 `.env.linux` 配置 | Linux 发布范围仅测试 nightly 预设，详见 11.2 与 [`apps/desktop/packaging/README.md`](../apps/desktop/packaging/README.md) |

macOS 示例（写入 `.env.shared` / `.env.macos`，或在打包命令前临时设置）：

```sh
DSH_DESKTOP_UPDATE_FEED_URL=http://localhost:8080/api/enterprise/updates/feed/mac-arm64/
DSH_DESKTOP_UPDATE_CHANNEL=stable

# 命令行临时设置：
DSH_DESKTOP_UPDATE_FEED_URL=http://localhost:8080/api/enterprise/updates/feed/mac-arm64/ \
DSH_DESKTOP_UPDATE_CHANNEL=stable \
pnpm run package:desktop:mac:arm64:unsigned
```

Windows x64 或 arm64 把相同的两个变量写入 `.env.windows` 或 `.env.shared`，feed 地址改为 `http://localhost:8080/api/enterprise/updates/feed/win-x64/`（arm64 用 `http://localhost:8080/api/enterprise/updates/feed/win-arm64/`），然后按 10.2 重新打包。Linux 按 11.2 的预设配置。

3. 重新执行对应平台的打包命令（macOS 9.2、Windows 10.2、Linux 11.2）。设置 `DSH_DESKTOP_UPDATE_FEED_URL` 后，未签名包也会写入 `app-update.yml`（macOS 在 `.app/Contents/Resources/app-update.yml`，Windows 在安装目录或解包目录的 `resources/app-update.yml`）；不设置时保持无自动更新配置。管理端通道名必须与 `DSH_DESKTOP_UPDATE_CHANNEL` 一致，且 feed 中发布的版本号必须高于已安装客户端版本。打包后可检查 `app-update.yml` 确认更新源已写入，并上传新的平台安装包覆盖管理端同通道/版本/平台的条目。

### 8.2 固定分发改发公钥与更新验签

管理端 `GET /api/enterprise/distribution/public-key` 返回 Ed25519 公钥（`{"algorithm":"Ed25519","publicKey":"..."}`），该公钥也会出现在登录后的 `/api/enterprise/config` 的 `distributionPublicKey` 字段中。正式打包或运行客户端时设置 `DSH_DISTRIBUTION_PUBLIC_KEY` 固定该公钥；固定后桌面端会校验 feed 末尾的 `dshSignature`，DSH Host 在自动安装必需插件前会校验插件包的 SHA-256 与签名。未固定公钥时保留原有不验签行为，生产内网建议始终固定。

### 8.3 升级客户端版本

产品版本只有一处来源：仓库根 `package.json`。`apps/desktop/package.json` 必须与它完全相同，`prepare:dsh` 与 `package-target` 都会在打包前校验，不一致会直接中止：

```text
desktop runtime: Electron <apps/desktop 版本> must bind the same version of @deepseek-ai/dsh, found <根版本>
```

同一个版本号还会写进全部 workspace 清单，因此不要手改，用发布脚本：

```sh
cd <仓库根目录>
pnpm run release:dsh 0.3.0-rc.3 --dry-run   # 只打印计划，不写文件
pnpm run release:dsh 0.3.0-rc.3
```

它改写根清单、`packages/*/*/package.json`、`apps/*/package.json`（含 `apps/desktop`）与 `pnpm-lock.yaml`，并自动提交 `release(dsh): <version>`；合并到 master 后按它打印的命令打 tag。

只想在同一产品版本下区分构建（不发布新产品版本）时，改打包参数而不是改清单：

```sh
# macOS arm64 示例；Intel Mac 把命令换成 package:desktop:mac:x64:unsigned
pnpm run package:desktop:mac:arm64:unsigned -- --build-version 0.3.0-rc.3.20261216.1
pnpm run package:desktop:mac:arm64:unsigned -- --build-version auto
```

```powershell
# Windows x64（先按 10.2 完成 .env 配置与 --check）
pnpm run package:desktop:win:x64:unsigned -- --build-version auto
```

Linux 本地构建需要显式指定构建版本（`--build-version auto` 不支持），具体限制见 [`apps/desktop/packaging/README.md`](../apps/desktop/packaging/README.md)。

- 构建版本必须是产品版本的扩展：预发布 `0.3.0-rc.3` 对应 `0.3.0-rc.3.<日期>.<序号>`，稳定版对应 `<base>-test.<日期>.<序号>`；不允许 `+build` 元数据，也不能换成不相关的预发布标识（`0.3.0-rc.3-beta.1` 会被拒绝）。
- 该版本进入产物文件名、更新 feed 与上传校验，并决定打包后应用的 `app.getVersion()`；桌面端企业页与心跳上报的客户端版本也取这个值，代码清单仍保持产品版本。
- 若要测试客户端内更新，或以后需要通过管理端 feed 自动更新，打包前必须按 8.1 提供 `DSH_DESKTOP_UPDATE_FEED_URL` 与 `DSH_DESKTOP_UPDATE_CHANNEL`；`--build-version auto` 也不会自动带上，缺少 feed URL 时未签名包不会写入 `app-update.yml`，客户端会报 `desktop update: this application has no packaged update source`。

升级版本后按顺序补齐：

1. `pnpm run build:artifacts`，让 `.dsh-build/client-build-environment.json` 记录新版本；该文件残留旧版本时，构建出的客户端会上报旧版本号。
2. 按 9.2、10.2 或 11.2 重新执行对应平台的 `package:desktop:*` 命令。
3. 管理端「更新推送 → 更新通道」按平台分别发布对应平台的新版本并上传同版本安装包，发布时可选择最低支持系统版本（如 Windows 10 及以上、Windows 11 及以上）；各平台的当前版本、灰度、强制更新与暂停状态相互独立，服务端按对应平台的已发布版本生成 electron-updater 元数据，该平台通道版本不改则对应客户端一直按旧版本比较，公开首页的安装包卡片会展示支持的系统版本。

客户端「版本更新」区域按版本字符串相等判断：安装版本与通道发布版本完全一致时显示「已是最新」并隐藏更新操作；安装版本更高（例如带 `.日期.序号` 构建号后缀）不算相等。

### 8.4 更新包与平台约束

| 平台 | 首次安装包 | 自动更新包 | 约束 |
|---|---|---|---|
| macOS arm64 / x64 | `.dmg` | `.zip` | 管理端更新源必须上传 zip，dmg 只能用于首次安装 |
| Windows x64 | `.exe`（NSIS） | `.exe`（NSIS） | 签名构建使用发布者签名校验；未签名包只用于本地验证 |
| Linux x64 | `.AppImage` | 仅测试 nightly 预设 | 发布限制见 11.2 与 [`apps/desktop/packaging/README.md`](../apps/desktop/packaging/README.md) |

<a id="9-macos-平台"></a>

## 9. macOS 平台

### 9.1 环境与本地服务

macOS 可作为全部角色的宿主机：Docker Desktop（或兼容 Docker 引擎）运行账号服务与管理端，Node 24 + pnpm 运行 DSH Web，并可在本机完成 macOS Desktop 打包。环境初始化见 2.2，通用配置、profile 与启动见第 3–7 节：

- 账号服务与管理端：按 4.1 准备 `.env`，按 7.1 执行 `docker compose up -d --build`。
- DSH Web：按 6.1 用 POSIX 软链接配置 `~/.dsh/profiles/web`，按 5.3 构建，按 7.2 启动并访问 `http://localhost:3080/`。
- 客户端与账号服务在同一台 Mac 上时直接使用 `localhost`；若客户端在另一台机器或 Windows 虚拟机，按 7.4 配置连通。

### 9.2 打包 macOS Desktop 客户端

打包前应已完成 4.5 的部署行生成，并确认 profile/插件闭包已准备好（见 6.2）。Desktop 打包会重新构建仓库、打包 dsh 生产依赖闭包、准备 Electron 运行时并执行完整性/冒烟检查；完整参数和签名要求见 [`apps/desktop/packaging/README.md`](../apps/desktop/packaging/README.md)。

本地未签名安装包（不需要 Apple 证书）：

```sh
cd <仓库根目录>
pnpm run package:desktop:mac:arm64:unsigned
# Intel Mac：
pnpm run package:desktop:mac:x64:unsigned
```

两条命令的区别（其他架构相同）：

| 命令 | 结果 |
|---|---|
| `pnpm run package:desktop:mac:arm64:unsigned` | 完整打包，生成可分发的 `.dmg` 与 `.zip`，成功后会打印 `DMG: <绝对路径>` 与 `ZIP: <绝对路径>` |
| `pnpm run package:desktop:mac:arm64:dir` | 执行同样的构建与运行时准备，但停在解包应用（`.app`），不生成 DMG/ZIP |
| `pnpm --dir apps/desktop run package:mac:arm64:unsigned --dir` | 直接调用 Desktop 包脚本并把 `--dir` 传给 `package-target.ts`；效果同上一行，避免参数经过根目录包装脚本时被 pnpm 解析 |

`--dir` 适合本地直接检查或运行应用，不需要安装器；它不是另一套构建，依赖、运行时和冒烟检查相同，只是少了最后生成 DMG 与 ZIP 的步骤。产物都在 `apps/desktop/.desktop-build/targets/<target>/unsigned-artifacts/` 下（`<target>` 为 `mac-arm64` 或 `mac-x64`；解包后的 `.app` 在对应架构子目录内，例如 `mac-arm64/DeepSeek Harness Plus.app`）。完整模式生成 `.dmg`、`.zip` 以及解包目录；`.dmg` 用于首次安装，`.zip` 是 Squirrel.Mac 应用的更新包，接入管理端更新时必须上传 zip（平台选 `mac-arm64` 或 `mac-x64`）。

未签名打包会自动执行 `pnpm --dir packages/computer-use/cua-macos run build:native`，把 ad-hoc 签名的 `DSH Computer Use.app` 构建进安装包，因此“自动电脑操作”插件在未签名包中也可启动；首次启用时仍需按系统提示为 `DSH Computer Use.app` 授权辅助功能与屏幕录制。产物中的 `native/bin` 是 ad-hoc 构建；之后做正式签名发布时，需先删除 `packages/computer-use/cua-macos/native/bin`，再按 [`apps/desktop/packaging/README.md`](../apps/desktop/packaging/README.md#macos-release-signing) 暂存已公证的 helper。

正式签名与公证构建：

```sh
pnpm run package:desktop:mac:arm64
pnpm run package:desktop:mac:x64
```

签名构建需要 Apple Developer ID 证书、公证凭据和 `apps/desktop/.env.macos` 配置；可先对本地未签名构建运行 `--check` 校验配置与工具链。签名、公证与诊断细节见 [`apps/desktop/packaging/README.md`](../apps/desktop/packaging/README.md#macos-release-signing)。

macOS 更新源注意事项：

- `.env.shared`、`.env.macos` 与 shell 都缺少 `DSH_DESKTOP_UPDATE_FEED_URL` 时不会写入 `app-update.yml`，客户端点更新会报 `desktop update: this application has no packaged update source`；`--build-version auto` 只决定版本号（按当天已有产物顺延序号），与是否写入更新源无关。这种已打包出的应用无法通过应用内更新修复，必须按 8.1 带上 feed 变量重新打包，上传新的 zip 并让客户端安装或替换为带 `app-update.yml` 的包。
- 管理端必须上传 zip，dmg 只能用于首次安装。
- 本地未签名构建在签名阶段会把外层 `.app` 重签为稳定的 `identifier "<appId>"` 指定要求（嵌套 ad-hoc 代码保留各自签名），这样使用同一打包命令生成的两版客户端才能通过 Squirrel.Mac 的代码签名校验；已安装的旧版本也需要用带该重签步骤的包重新安装一次。

### 9.3 安装与运行

1. 打开 `.dmg`，把 `DeepSeek Harness Plus.app` 复制到本地应用目录（例如 `/Applications`）。
2. 未公证的本地未签名包首次打开时，可能需要在「系统设置 → 隐私与安全性」中允许打开。
3. 启动应用后由 Desktop 壳打开私有登录窗口，完成 `http://localhost:3090/auth/callback` 登录；登录成功后才进入工作区。
4. 在应用菜单「应用 → 关于 DeepSeek Harness Plus」可确认已安装版本；企业页展示组织、策略、配额与更新信息。
5. 本机运行路径与内置 bundle 位置见 6.2；应用内 CLI 命令注册、托盘与退出行为见 [`apps/desktop/README.zh.md`](../apps/desktop/README.zh.md)。

<a id="10-windows-平台"></a>

## 10. Windows 平台

### 10.1 环境与本地/宿主服务

Windows 作为宿主机时，安装 Docker Desktop（使用 WSL2 后端）并启动，然后在 PowerShell 中执行账号服务命令（与 7.1 相同）：

```powershell
Set-Location auth-service
Copy-Item .env.example .env
docker compose up -d --build
docker compose ps
```

后端本机编译测试见 5.1 的 PowerShell 命令；DSH Web 的 profile 目录使用 `%USERPROFILE%\.dsh\profiles\web`，开发态插件链接按 6.1 的 PowerShell 目录联接配置，然后执行：

```powershell
Set-Location <仓库根目录>
pnpm run start:web
```

浏览器必须访问 `http://localhost:3080/`，与 issuer 同站，不能换成 `http://127.0.0.1:3080/`。管理控制台与账号服务同机时访问 `http://localhost:5173` 与 `http://localhost:8080` 即可；如果 Windows 是虚拟机客户端、账号服务运行在 Mac/Linux 宿主机上，先按 7.4.2 打通 `localhost:8080`。

### 10.2 打包 Windows x64 Desktop 客户端

Windows 打包只能在 Windows x64 主机上执行，macOS/Linux 会直接报 `desktop package: win-x64 requires a Windows x64 build host`，不支持交叉打包。构建机需要更完整的工具链：Node 24、pnpm、Git、PowerShell 7（`pwsh`）、tar、Python、Visual C++ Build Tools、Windows SDK 和 .NET SDK；Python 不在 PATH 时通过 `PYTHON` 指定。完整工具链与配置说明见 [`apps/desktop/packaging/README.md`](../apps/desktop/packaging/README.md#unsigned-windows-test-installer)。

打包前先准备配置（`.env.shared` 与 `.env.windows` 从各自的 `.env.*.example` 复制，平台文件覆盖共享文件）。Windows 未签名构建至少填写应用 ID 与 mandatory-update 测试配置（示例值仅表示格式，需替换为实际 HTTPS 源站）：

```powershell
@'
DSH_DESKTOP_APP_ID=com.deepseek.dsh
DSH_DESKTOP_AUTO_UPDATE_ENV=test
DSH_DESKTOP_MANDATORY_UPDATE_TEST_ORIGIN=https://example.com
DSH_DESKTOP_MANDATORY_UPDATE_CONFIG='{"allowedAuthOrigins":["https://example.com"]}'
'@ | Set-Content -Encoding utf8 apps/desktop/.env.shared
@'
DSH_DESKTOP_WINDOWS_COMPRESSION_LEVEL=3
'@ | Set-Content -Encoding utf8 apps/desktop/.env.windows
```

需要接入管理端更新源时，按 8.1 在 `.env.shared` 或 `.env.windows` 增加 `DSH_DESKTOP_UPDATE_FEED_URL=http://localhost:8080/api/enterprise/updates/feed/win-x64/`（ARM64 构建改为 `.../feed/win-arm64/`）与 `DSH_DESKTOP_UPDATE_CHANNEL=stable`；`DSH_DESKTOP_WINDOWS_COMPRESSION_LEVEL` 可取 0–9，默认 3。

在仓库根目录的 PowerShell 中执行：

```powershell
Set-Location <仓库根目录>
git config --system core.longpaths true   # 已配置可省略
pnpm install --frozen-lockfile
# 先校验配置与工具链，不构建：
pnpm run package:desktop:win:x64:unsigned --check
# 未签名安装包，用于本地安装验证：
pnpm run package:desktop:win:x64:unsigned
# 只停在解包目录，不生成安装器：
pnpm run package:desktop:win:x64:dir
# 正式签名安装包（需要 EV 证书/Token 与签名 runner）：
pnpm run package:desktop:win:x64
```

未签名命令读取共享 `apps/desktop/.env.shared` 与 `apps/desktop/.env.windows`，产物在 `apps/desktop/.desktop-build/targets/win-x64/unsigned-artifacts/`，包含未签名 `.exe` 安装包；默认不包含自动更新配置，也不需要 EV 或上传凭据（按 8.1 配置 feed 后会写入更新源）。签名命令按 [`apps/desktop/windows-signing/README.md`](../apps/desktop/windows-signing/README.md) 准备证书、SignTool 与 Token。

没有本地 Windows 构建机时，可以使用 GitHub Actions 的 `windows-latest` 运行仓库工作流 [`.github/workflows/enterprise-desktop-windows-unsigned-verify.yml`](../.github/workflows/enterprise-desktop-windows-unsigned-verify.yml)：它在同一套工具链上执行 `--check` 与 `package:desktop:win:x64:unsigned`，并上传 artifact `dsh-desktop-win-x64-unsigned`。该工作流由 `enterprise-v*` 分支上工作流文件变更触发，也可以在 Actions 中对已有运行选择重新运行全部作业来重新生成产物。

Windows 更新源注意事项：在 `.env.shared` 或 `.env.windows` 设置 `DSH_DESKTOP_UPDATE_FEED_URL` 后，未签名包也会写入 `resources\app-update.yml` 并从 feed 检查更新；未设置时客户端点更新会报 `desktop update: this application has no packaged update source`。管理端通道名必须与 `DSH_DESKTOP_UPDATE_CHANNEL` 一致，feed 版本必须高于已安装版本；管理端上传对应通道/版本/平台的 `.exe` 安装包。

### 10.3 安装与运行

1. **以当前用户的普通权限运行安装包**：在文件资源管理器中双击 `.exe` 并点击「立即安装」。安装器仅面向当前用户（`perMachine: false`、`allowElevation: false`），不要把安装包放在「以管理员身份运行」的终端或管理员上下文中启动，否则安装器会拒绝或静默退出。
2. 如果安装器提示应用正在运行，请先在系统托盘中退出 `DeepSeek Harness Plus`，再重新运行安装器；安装器在启动时和替换目录前都会检查运行中的应用。
3. 默认安装目录为 `%LOCALAPPDATA%\Programs\DeepSeek Harness Plus`（安装页可选择位置；新安装位置必须为空，或为已登记的安装目录）；安装包内私有 bundle 路径见 6.2。
4. 安装完成后可勾选「立即启动」；应用由 Desktop 壳打开私有登录窗口并完成本机 `http://localhost:3090/auth/callback` 回调。账号服务在另一台机器或虚拟机宿主机上时，先按 7.4.2 打通 `localhost:8080`。
5. 通过应用菜单「应用 → 关于 DeepSeek Harness Plus」确认安装版本；版本更新和模型可用性验证见第 13 节。运行目录与会话数据在 `%USERPROFILE%\.dsh\profiles\desktop`，卸载不会删除该目录。

<a id="11-linux-平台"></a>

## 11. Linux 平台

### 11.1 服务端部署与本地开发

Linux（推荐 Ubuntu/Debian 等发行版）是生产部署账号服务与 DSH Web 的首选宿主：使用 Docker Engine + Compose 插件，无需本机 JDK 即可启动；若需本机编译后端，按 2.2 安装 JDK 21 与 Maven。

```sh
cd <仓库根目录>/auth-service
cp .env.example .env
docker compose up -d --build
docker compose ps
```

DSH Web 的 profile 位于 `~/.dsh/profiles/web`，按 6.1 的 POSIX 软链接配置；构建与启动按 5.3、7.2 执行。生产部署按 16、17 配置 HTTPS 反向代理、`AUTH_COOKIE_SECURE=true`、`AUTH_TRUST_FORWARDED_FOR` 与防火墙。验证 `curl -s http://localhost:8080/actuator/health` 返回健康状态。

如果 Linux 桌面或虚拟机作为客户端访问另一台宿主机上的账号服务，使用 `ssh -N -L 8080:127.0.0.1:8080 <宿主机用户>@<宿主机VM网卡IP>`，或用 `socat TCP-LISTEN:8080,fork,reuseaddr TCP:<宿主机VM网卡IP>:8080` 在本地监听 `localhost:8080`；原理与 7.4.2 相同，只是不需要 Windows `netsh`。

### 11.2 打包 Linux x64 Desktop 客户端

Linux 打包仅支持 Ubuntu x64 构建机。本地实验构建（未签名、用于本机验证，不支持通过管理端通用 feed 发布）：

```sh
cd <仓库根目录>
pnpm install --frozen-lockfile
pnpm run package:desktop:linux:x64:local
```

产物位于 `apps/desktop/.desktop-build/targets/linux-x64/unsigned-artifacts/`，为 AppImage。构建完成后用普通桌面用户运行，不要用 root；若用户命名空间探测失败，AppRun 会自动禁用 Chromium 进程沙箱。AppImage 文件需要可执行权限：

```sh
chmod +x deepseek-harness-<version>-linux-x86_64.AppImage
./deepseek-harness-<version>-linux-x86_64.AppImage
```

正式测试构建（需要 `test` 预设与 nightly 更新通道；Linux 当前仅支持测试 nightly 发布）：

```sh
# 先把 apps/desktop/config/linux-packaging/test.env.example 复制到绝对配置目录的 presets/test.env 并填写
DSH_PACKAGING_CONFIG_DIR="$HOME/.config/dsh-packaging" \
DSH_PACKAGING_PRESET=test \
DSH_DESKTOP_UPDATE_CHANNEL=nightly \
pnpm run package:desktop:linux:x64
```

没有预设时，可从 `apps/desktop/.env.linux.example` 配置 `apps/desktop/.env.linux`。正式构建在 AppImage 旁生成 `linux-x64-release.json`，不要求签名或公证，但会执行运行时冒烟检查；Linux 的分发保留范围、更新通道与发布限制见 [`apps/desktop/packaging/README.md`](../apps/desktop/packaging/README.md)。

Linux 客户端运行路径：profile 在 `~/.dsh/profiles/desktop`；AppImage 内的私有 bundle 位于挂载后的 `resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-desktop-private-auth/cordis.patch.yml`（只读）。登录回调同样是 `http://localhost:3090/auth/callback`，启动后由 Desktop 壳打开私有登录窗口。

<a id="12-平台内置模型管理端配置"></a>

## 12. 平台内置模型（管理端配置）

### 12.1 供应商与模型目录

平台把上游 DeepSeek Key 保存在账号服务端，由企业网关转发模型请求；用户端不需要配置模型密钥。

1. 管理端 `http://localhost:5173` → **模型配置 → 供应商**。
2. 确认 DeepSeek 供应商的接口地址为 `https://api.deepseek.com/anthropic`，凭据引用为 `DEEPSEEK_API_KEY`，协议为 `anthropic`。供应商协议还支持 `openai-chat`（`/v1/chat/completions`）与 `openai-responses`（`/v1/responses`），网关按协议注入鉴权头并解析对应 usage（见 12.2）。
3. 在“上游 API Key”输入框粘贴 DeepSeek Key 并保存，状态变为“已配置”。密钥只写入服务端 `provider_credentials` 表，不会进入策略或下发给客户端；再次打开编辑时输入框以掩码显示已保存的密钥，聚焦后可输入新值替换。
4. 在 **模型目录** 启用需要的模型并保存；客户端下次策略刷新后，会在“设置 → 模型”中把命中的模型标记为“内置模型”。客户端模型目录来自 provider profile，新增的模型 ID 需同时存在于客户端提供商目录中才会显示。
5. Web/Desktop 的 profile 已把 `llm-deepseek` 指向 `${AUTH_ISSUER}/api/enterprise/llm`（本地为 `http://localhost:8080/api/enterprise/llm`），`apiKeyEnv` 为 `DSH_ENTERPRISE_GATEWAY_TOKEN`；企业设置插件在每次策略刷新时写入当前登录令牌。
6. 重新登录客户端后即可在模型选择器中使用平台内置模型。“设置 → 模型”里平台下发的提供商显示“内置模型”，只能通过“查看”打开，不能修改或删除其字段与模型；策略关闭本地模型时“添加模型提供商”不可用。

生产环境应把供应商 Key 放进密钥管理服务，并为网关启用 TLS；当前本地实现把密钥存在 `provider_credentials` 表。

### 12.2 客户端模型路由与协议

桌面客户端登录后，`enterprise-policy` 会把策略中启用且协议为 `openai-chat` / `openai-responses` 的模型同步到本地 `llm-pi-ai` 设置的两个网关路由（`enterprise-openai-chat`、`enterprise-openai-responses`），`baseURL` 指向 `<issuer>/api/enterprise/llm`，凭据引用复用 `DSH_ENTERPRISE_GATEWAY_TOKEN`；策略默认模型为 OpenAI 协议时会同步为默认模型，Anthropic 模型继续使用原有 `llm-deepseek` 路由。

模型供应商配置的 `protocol` 支持 `anthropic`（默认，`/v1/messages`）、`openai-chat`（`/v1/chat/completions`）和 `openai-responses`（`/v1/responses`）。网关按协议注入 `x-api-key` 或 `Authorization: Bearer` 并解析对应的 JSON/SSE usage；OpenAI Chat 流式请求会自动补充 `stream_options.include_usage=true`。客户端请求路径与供应商协议不匹配时返回 400 `GATEWAY_PROTOCOL_PATH_MISMATCH`。

<a id="13-验证"></a>

## 13. 验证

### 13.1 通用命令

macOS / Linux / WSL / Git Bash：

```sh
# 账号服务健康与 OIDC 元数据
curl -s http://localhost:8080/actuator/health
curl -s http://localhost:8080/.well-known/openid-configuration
curl -s http://localhost:8080/oauth2/jwks

# 后端测试（OIDC 声明、PKCE、刷新轮换、管理 API、禁用撤销）
cd auth-service/backend
mvn test    # 先按 2.2 设置 JAVA_HOME

# 管理端类型检查与构建
cd ../admin-web
npm run build

# DSH 产物与类型检查
cd <仓库根目录>
pnpm run build:check

# 两个 bundle 的部署行是否与 .env 一致
pnpm enterprise deploy:check

# 组合后的 profile 是否挂上私有插件与网关路由
pnpm dsh web --dump-config | grep -E "enterprise-auth|plugin-market|llm-deepseek"
```

Windows PowerShell：

```powershell
# 账号服务健康（OIDC 元数据、JWKS 同理）
Invoke-RestMethod http://localhost:8080/actuator/health

# 后端测试（先按 2.2 设置 JAVA_HOME）
Set-Location auth-service\backend
mvn test

# 管理端类型检查与构建
Set-Location ..\admin-web
npm run build

# DSH 产物、部署行与 profile 检查
Set-Location <仓库根目录>
pnpm run build:check
pnpm enterprise deploy:check
pnpm dsh web --dump-config | Select-String -Pattern 'enterprise-auth|plugin-market|llm-deepseek'
```

### 13.2 平台检查点

| 平台 | 检查项 |
|---|---|
| 通用 | `pnpm enterprise deploy:check` 无过期提示；管理端能登录；禁用用户后该用户无法再次登录且刷新令牌失效；审计页能看到登录、账号变更、禁用/启用、重置密码记录；浏览器访问 3080 登录成功后地址栏为 `http://localhost:3080/`，页面无 `platform.deepseek.com` 请求 |
| macOS | `.dmg` 安装后启动，应用菜单「关于」显示预期版本；登录窗口完成 3090 回调；需要更新源时确认 `.app/Contents/Resources/app-update.yml` 存在且地址指向管理端 feed；`--check` 与打包命令退出码为 0 |
| Windows | 在本机或虚拟机 PowerShell 中 `curl.exe -s http://localhost:8080/actuator/health` 成功；普通权限安装成功并能在「应用 → 关于 DeepSeek Harness Plus」看到预期版本；登录后模型选择器显示平台内置模型并能完成一次对话；需要更新源时确认解包目录 `resources\app-update.yml` 指向管理端 feed |
| Linux | 账号服务容器健康；Linux x64 AppImage 具备可执行权限并以普通用户启动；登录窗口完成 3090 回调；正式测试构建生成 AppImage 与 `linux-x64-release.json` |

### 13.3 浏览器与客户端验证清单

- 3080 登录成功后地址栏为 `http://localhost:3080/`，页面无 `platform.deepseek.com` 请求。
- 管理端能用管理员登录，用户列表包含已绑定实例的用户。
- 管理端禁用用户后，该用户无法再次登录，刷新令牌失效。
- 审计页能看到登录、账号变更、禁用/启用、重置密码记录。
- Desktop 客户端启动后打开私有登录窗口而不是官方登录页；登录成功后进入工作区，企业设置页能显示组织、策略、模型与用量信息。

<a id="14-配置变更与重建矩阵"></a>

## 14. 配置变更与重建矩阵

| 改了什么 | 需要做什么 |
|---|---|
| `auth-service/.env` | 先 `pnpm enterprise deploy` 重新生成两个 bundle 的部署行，再 `docker compose up -d --build`（容器重建；三个平台命令相同）；`AUTH_ISSUER` 变化时 admin-web 也必须重建；回调若已入库，需 SQL 更新或重建卷（4.3）；跨机使用时同时更新客户端可达地址（7.4） |
| 许可证 `license.json` | 用同一个 `license-key.json` 重新签发并覆盖文件即可，后端每次读取文件；更换密钥对或改 `.env` 的 `AUTH_LICENSE_*` 需 `docker compose up -d auth-backend`（见 4.6） |
| `admin-web/src` 或 `VITE_*` | 构建变量由 Compose 从 `.env` 派生；`docker compose build admin-web && docker compose up -d admin-web` |
| 账号服务 Java 代码 | `mvn package` 或 `docker compose build auth-backend`，然后重启容器 |
| 两个 bundle 的生成块 | 不要手改；改 `.env` 后重跑 `pnpm enterprise deploy`，`pnpm enterprise deploy:check` 会报告过期 |
| `~/.dsh/profiles/web/cordis.patch.yml` | Windows 路径为 `%USERPROFILE%\.dsh\profiles\web\cordis.patch.yml`；运行中的 DSH Web 通常热加载；不生效时重启 `dev:web`/`start:web` |
| `enterprise-auth` 插件源码 | `pnpm run build:artifacts`（或单独构建该包），重启 DSH Web |
| Web 浏览器端源码 | `pnpm run build:web`，刷新浏览器 |
| Desktop 安装包 | 先 `pnpm enterprise deploy`，再按平台重新执行对应打包命令（macOS 9.2、Windows 10.2、Linux 11.2）；profile/插件闭包需在打包前准备好 |
| Windows 打包配置 `.env.shared` / `.env.windows` | 修改后按 10.2 重新执行 `pnpm run package:desktop:win:x64:unsigned --check` 与对应打包命令 |
| 客户端更新源 `DSH_DESKTOP_UPDATE_FEED_URL` / `CHANNEL` | 按 8.1 写入对应平台配置并重新打包（macOS `.env.macos`、Windows `.env.windows`、Linux 预设），然后上传新版本安装包到管理端通道 |
| 客户端版本号 | 用 `pnpm run release:dsh <x.y.z>` 改写全部清单（不要手改，见 8.3），再 `pnpm run build:artifacts`、按平台重新打包，并在管理端更新通道发布同版本 |
| 只加构建号（不改产品版本） | 打包命令追加 `-- --build-version <产品版本>.<日期>.<序号>` 或 `-- --build-version auto`（见 8.3；Linux 需显式版本） |

<a id="15-故障排查"></a>

## 15. 故障排查

### 15.1 通用与服务端

| 现象 | 原因与处理 |
|---|---|
| 回调页显示 `forbidden` | issuer 与 DSH Web 不同站（如 `localhost` 与 `127.0.0.1`）。统一使用 `localhost`，并注册对应回调；内网要求同站域名（7.4.1、17） |
| `Sign-in could not be completed for this account.` | ID Token 的 `sub` 或 `dsh_instance` 与 Host 配置不一致；检查用户 UUID、实例绑定和 profile 字段 |
| 管理端登录后 403 / “当前账号没有管理权限” | 浏览器 issuer 会话是普通用户；在管理端退出，或使用独立浏览器 profile/无痕窗口 |
| 授权请求报 `invalid redirect_uri` | 客户端回调未注册或已入库的旧值未更新；执行第 4.3 节 SQL |
| 管理端退出后 400 | 旧版本管理端使用过期 ID Token 登出；重新构建 `admin-web`（已修复为刷新后再登出），或清理站点 Cookie |
| 管理端许可证显示「签名无效」 | `AUTH_LICENSE_PUBLIC_KEY` 与签发私钥不匹配，或 `AUTH_LICENSE_FILE` 指向的文件不存在；按 4.6 确认 `license.json` 已挂载到容器内 `/app/license.json` 并重建 backend |
| 启用授权校验后登录成功但接口返回 `LICENSE_REQUIRED` / `LICENSE_EXPIRED` | `AUTH_LICENSE_ENFORCE=true` 且许可证缺失或过期；按 4.6 重新签发有效许可证，或先关闭强制校验并重启 backend |
| 账号服务重启后旧令牌失效 | 签名密钥已持久化到 `auth_signing_keys`，正常重启不会轮换；只有删除密钥行或迁移前签发的令牌需要重新登录 |
| DSH Web 端口被 `127.0.0.1` 访问 | 改用 `http://localhost:3080/`；旧书签要更新 |
| PostgreSQL 5432 冲突 | Compose 使用宿主端口 `55432`；如被占用修改 `DB_PORT` |
| 浏览器 CORS 错误 | 检查 `ADMIN_CONSOLE_ORIGINS` 与实际管理端来源完全一致，并重新创建 backend 容器 |
| `render-deployment: mismatch:` | `.env` 里派生的回调或管理端源站没写进对应白名单；按提示补全 `DSH_OIDC_REDIRECT_URIS`、`ADMIN_OIDC_REDIRECT_URIS`、`ADMIN_CONSOLE_ORIGINS` |
| DSH 端仍在用旧的 issuer 或 secret | 生成块过期：`pnpm enterprise deploy` 后重启 Host；Desktop 需要重新打包 |
| Desktop 包中没有自建认证 | 当前本地 `link:` 不会进入安装包；需要私有 bundle/profile，并处理 Desktop 固定回调地址 |
| 打包报 `must bind the same version of @deepseek-ai/dsh` | 根 `package.json` 与 `apps/desktop/package.json` 版本不一致；用 `pnpm run release:dsh <x.y.z>` 对齐，不要只改一处（见 8.3） |
| 客户端上报的版本和安装包版本不同 | `.dsh-build/client-build-environment.json` 残留旧版本；重新执行 `pnpm run build:artifacts` 后重新打包 |
| 安装包版本与通道版本相同但仍提示可更新 | 客户端未更新到带「已是最新」判断的构建；重新打包 Desktop（Web 端重新构建并刷新） |
| 客户端更新报 `desktop update: this application has no packaged update source` | 打包时没有提供 `DSH_DESKTOP_UPDATE_FEED_URL`（`--build-version auto` 也不会自动带上），应用内缺 `app-update.yml`；macOS 写入 `.env.shared`/`.env.macos`，Windows 写入 `.env.shared`/`.env.windows`，或按 8.1 在打包命令前带上 feed 变量重新打包，上传新包并让客户端更换为带更新源的包 |
| 更新已安装但企业页「客户端版本」没变化 | 旧包把构建时内联的 `DSH_CLIENT_VERSION` 作为上报版本；需用包含 `app.getVersion()` 上报修复的包重新打包并重新安装 |

### 15.2 跨平台与虚拟机

| 现象 | 原因与处理 |
|---|---|
| Windows 虚拟机或另一台机器无法打开登录页、提示 `Sign-in is temporarily unavailable`，或登录/模型请求失败 | 客户端里的 `localhost` 指向客户端自己，账号服务并未监听在客户端；按 7.4.2 配置宿主侧转发与 Windows `netsh interface portproxy`（或 SSH 本地转发）。在客户端验证 `curl.exe -s http://localhost:8080/actuator/health` |
| Windows 虚拟机端口转发不生效 | 检查 `netsh interface portproxy show all` 规则是否存在、宿主侧转发进程是否仍在运行、宿主机防火墙是否允许虚拟机网段访问 8080，以及虚拟机网络模式/默认网关是否变化（见 7.4.2）；`connectaddress` 要写宿主 VM 网卡 IP，不是宿主机的 `127.0.0.1` |
| 在 macOS/Linux 上打包 Windows 客户端失败 | 报 `desktop package: win-x64 requires a Windows x64 build host`；Windows 客户端只能在 Windows x64 主机或 GitHub Actions 的 `windows-latest` 上构建（10.2），不支持交叉打包 |
| 同一客户端在 Web 与 Desktop 之间会话或回调冲突 | 两者 Cookie 名不同（`dsh_session` 与 `dsh_desktop_session`），但回调站点必须各自登记；检查 `.env` 的 `DSH_OIDC_REDIRECT_URIS`、`DSH_DESKTOP_OIDC_REDIRECT_URIS` 与 `DSH_OIDC_POST_LOGOUT_REDIRECT_URIS`，并确认客户端没有把 `localhost` 换成 `127.0.0.1` |

### 15.3 macOS

| 现象 | 原因与处理 |
|---|---|
| macOS 更新下载后安装失败 | 管理端上传的是 dmg；Squirrel.Mac 只应用 zip，改传 `...-mac-arm64-unsigned.zip`（或对应架构 zip） |
| macOS 更新安装报 `Code signature ... did not pass validation` 或「代码未能满足指定的代码要求」 | 旧包为普通 ad-hoc 签名（指定要求是 `cdhash`，每次构建都变），新包无法满足；本地包已改为外层重签为稳定 `identifier` 要求，重新打包旧版与更新包，并重新安装旧版后再试 |
| 未签名 macOS 应用提示无法打开或已损坏 | 本地未签名/未公证包被 Gatekeeper 拦截；在「系统设置 → 隐私与安全性」允许打开，或使用签名公证构建；签名与诊断见 [`apps/desktop/packaging/README.md`](../apps/desktop/packaging/README.md#macos-release-signing) |
| 打包前校验或 `pnpm run package:desktop:mac:arm64:unsigned` 失败 | 先按 2.2 设置 `JAVA_HOME`、安装 Xcode Command Line Tools；确认 `apps/desktop/.env.shared`/`.env.macos` 与版本一致；完整排查见 [`apps/desktop/packaging/README.md`](../apps/desktop/packaging/README.md) |

### 15.4 Windows

| 现象 | 原因与处理 |
|---|---|
| 双击安装包没有出现安装界面、安装器静默退出 | 安装器仅面向当前用户，拒绝管理员/所有用户上下文；从文件资源管理器以普通权限双击运行，不要在「以管理员身份运行」的终端中启动。同时确认没有把安装位置改到无权限目录，且 `%LOCALAPPDATA%\Programs\DeepSeek Harness Plus` 之外的新目录为空或已登记 |
| 安装器提示 DeepSeek Harness Plus 正在运行 | 从系统托盘退出应用（右键托盘图标 → 退出）后再运行安装器；安装器在启动、目标选择和替换目录前都会检查运行中的进程 |
| `pnpm run package:desktop:win:x64:unsigned --check` 报 mandatory-update 配置缺失 | 在 `.env.shared` 或 `.env.windows` 填写 `DSH_DESKTOP_APP_ID`、`DSH_DESKTOP_MANDATORY_UPDATE_TEST_ORIGIN`（真实 HTTPS 源站）与 `DSH_DESKTOP_MANDATORY_UPDATE_CONFIG`（测试构建包含 `allowedAuthOrigins`），见 10.2 |
| Windows 打包在 helper 构建或 SDK 阶段失败 | 安装 Visual C++ Build Tools、Windows SDK、.NET SDK、PowerShell 7、tar 与 Python；Python 不在 PATH 时设置 `PYTHON`；先运行 `--check` 定位缺失工具（10.2） |
| Windows 客户端安装后登录窗口无法加载或接口超时 | 先用 `curl.exe -s http://localhost:8080/actuator/health` 验证账号服务可达；虚拟机/远程场景按 7.4.2 检查转发与防火墙；同机场景确认 Docker Desktop 已启动、容器已运行 |
| Windows 上执行 `.sh` 脚本（备份、恢复等）失败 | 在 WSL 或 Git Bash 中运行脚本；账号服务本身通过 `docker compose` 不需要 POSIX shell 脚本即可启动 |

### 15.5 Linux

| 现象 | 原因与处理 |
|---|---|
| Linux 构建机执行 Windows/macOS 打包命令失败 | 桌面客户端不能跨平台打包；Windows x64 用 10.2，macOS 用 9.2，Linux 只构建 Linux x64 AppImage（11.2） |
| `package:desktop:linux:x64:local` 或 AppImage 启动失败 | 确认是 Ubuntu x64 构建机、以普通桌面用户运行并已 `chmod +x`；用户命名空间不可用时 AppRun 会自动禁用 Chromium 沙箱；工具链与运行时检查失败时查看 `.desktop-build/packaging-runs/` 日志 |
| Linux 打包发布范围与预期不符 | Linux 当前仅支持测试 nightly 预设，管理端通用更新源发布以 macOS/Windows 为主；确认 `DSH_PACKAGING_PRESET=test`、`DSH_DESKTOP_UPDATE_CHANNEL=nightly` 与 [`apps/desktop/packaging/README.md`](../apps/desktop/packaging/README.md) 的保留/发布约束 |

<a id="16-生产化清单"></a>

## 16. 生产化清单

- 使用 HTTPS，并把 `AUTH_COOKIE_SECURE` 设为 `true`；issuer 使用正式域名。客户端跨机器访问时使用 7.4.1 的 HTTPS 方式，不要把本地 `netsh portproxy` 开发方案暴露到生产网络。
- 替换 `AUTH_ADMIN_PASSWORD`、`DSH_OIDC_CLIENT_SECRET`、数据库密码；生产建议显式配置 `AUTH_REFRESH_TOKEN_HASH_KEY`，使刷新令牌哈希密钥与 `DSH_OIDC_CLIENT_SECRET` 解耦，多实例必须使用同一值；不要把 `.env` 提交到 Git。
- Compose 默认只把 PostgreSQL、MinIO、backend、admin-web 端口绑定到 `127.0.0.1`；对外提供服务时由同机反向代理终止 TLS 并转发，代理需覆盖 `X-Forwarded-For` 后再把 `AUTH_TRUST_FORWARDED_FOR` 设为 `true`。
- 配置 `AUTH_CREDENTIAL_ENCRYPTION_KEY` 加密存储的模型供应商密钥，并把该密钥与 `.env` 一起按密级备份；丢失后需在管理台重新录入各供应商 Key。
- 只使用 SSO 时将 `AUTH_LOCAL_LOGIN_ENABLED=false`，并用 `AUTH_LOGIN_*` 保持登录失败锁定；注意管理端隔离登录页不提供 OIDC 按钮，若关闭本地登录需确保管理员可通过 LDAP 登录或在独立浏览器 profile 中使用普通入口；审计与通知中不要回显密码或令牌。
- 签名密钥持久化：已存入 PostgreSQL 的 `auth_signing_keys` 表；数据库备份因此包含私钥，必须加密备份并限制数据库访问。生产建议改用 KMS/受管密钥。
- 刷新令牌只以 HMAC-SHA-256 摘要保存在 `oauth2_authorization`；轮换历史保存在 `oauth2_refresh_token_history`，重放旧刷新令牌会撤销整个授权。仍需按凭证级别保护数据库与 `AUTH_REFRESH_TOKEN_HASH_KEY`，避免数据库泄漏后离线暴力枚举低熵令牌。
- 每个用户一个 DSH Host；确需共享时改用 `DSH_SHARED_HOST=true`，不要手改生成块。
- 管理端登录走独立的 `/admin/login` 与 `ADMIN_SESSION` Cookie，与普通用户 `AUTH_SESSION` 完全隔离；同一个浏览器可以同时登录管理员和普通账号而互不覆盖。管理端登录页仅提供本地/LDAP 账号密码入口，企业 OIDC 联邦登录用于普通用户入口。
- 账号可在管理端通过 `/api/mfa/*` 自助绑定 TOTP（动态口令 + 一次性恢复码）和 WebAuthn 安全密钥（ES256/RS256）；启用后本地密码与 OIDC/LDAP 登录都会先进入 `/login/mfa` 或 `/admin/login/mfa` 完成二次验证。
- 多实例高可用：各实例共享 PostgreSQL（签名密钥、OAuth 授权、账号）与 Redis（会话、登录限流、WebAuthn 挑战实际落 PostgreSQL 表）；无需会话粘滞。删除 Redis 数据会导致现有浏览器会话失效，但不丢账号、授权记录与已注册 MFA；生产建议为 Redis 开启持久化（Compose 已启用 AOF）并备份 `redis-data` 卷。
- 反向代理保留 `Host`、`X-Forwarded-*`，并确保 issuer 与 DSH Web 在同一站点下提供。
- 管理端容器通过 `CSP_CONNECT_ORIGINS` 收紧 `connect-src`，默认只包含自身源、API 地址与 OIDC issuer；变更 API 或 issuer 域名后同步更新该环境变量并重启 `admin-web`。
- 备份 PostgreSQL；审计记录按合规要求保留。使用 `./scripts/backup.sh` 生成带 SHA-256 与 `PGDMP` 校验的备份，恢复前确认 `RESTORE_CONFIRM=YES ./scripts/restore.sh <dump>`，并定期演练恢复；脚本需在 POSIX shell（macOS/Linux/WSL/Git Bash）中执行。
- 监控与日志：`/actuator/prometheus` 仅管理员可访问，指标与日志串联方式见 18.1。
- 许可证签发、挂载与强制校验按 4.6 配置；签发私钥离线保管，不要提交到仓库。
- 需要 AD/LDAP 或外部 OIDC 登录时，按 `.env.example` 配置 `AUTH_LDAP_*` 或 `AUTH_OIDC_FEDERATION_*`；登录页会自动显示企业统一身份入口，首次登录可按 `PROVISION_USERS` 自动开通本地账号（受许可证席位限制）。LDAP 使用明文端口时应开启 `AUTH_LDAP_USE_STARTTLS=true` 或改用 `ldaps://`。SCIM 开通及重新启用账号同样校验席位，目录禁用/删除账号会立即撤销其刷新令牌与授权。
- 客户端打包前，把 `@deepseek-ai/dsh-enterprise-auth` 和私有 profile 纳入生产依赖闭包，并在目标机器上验证回调地址与实例绑定。
- 生产客户端使用正式签名构建：macOS 使用 Developer ID 签名与公证，Windows 使用 EV/Token 签名构建机；未签名包只用于本地验证。Windows 安装器为当前用户安装，不要把「以管理员身份运行」写入部署步骤。

<a id="17-内网迁移清单"></a>

## 17. 内网迁移清单

从本机开发切到内网部署时只改 `auth-service/.env`，然后按「生效方式」一列重新生成、重建容器、重新打包；客户端与服务端不在同一网段时按 7.4.1 使用 HTTPS 域名：

| 配置项 | 内网取值 | 生效方式 |
|---|---|---|
| `AUTH_ISSUER` | `https://auth.<内网域名>` | `docker compose up -d --build` |
| `DSH_WEB_URL` | `https://dsh.<内网域名>` | `pnpm enterprise deploy` 后重启 DSH Web |
| `DSH_DESKTOP_URL` | 保持 `http://localhost:3090`：Desktop Host 在每台用户机器上监听 | 生成后重新打包 |
| `DSH_OIDC_REDIRECT_URIS` / `DSH_DESKTOP_OIDC_REDIRECT_URIS` | 换成新回调，并保留 `http://localhost:3090/auth/callback` | 首次启动写库；已有库按 4.3 更新 |
| `DSH_OIDC_POST_LOGOUT_REDIRECT_URIS` | 同步新地址；留空时按回调源根派生 | 同上 |
| `ADMIN_CONSOLE_URL` / `ADMIN_CONSOLE_ORIGINS` / `ADMIN_OIDC_REDIRECT_URIS` | `https://admin.<内网域名>` 及其 `/`、`/callback`、`/login` | 重建 `admin-web` 与 backend |
| `AUTH_COOKIE_SECURE` | `true` | 重建 backend |
| `DB_PASSWORD` / `DB_PORT` | 新密码；用外部 PostgreSQL 时删除 `DB_PORT` 映射，并在 `environment` 里改 `DB_URL`、`DB_USERNAME` | 重建 |
| `DSH_OIDC_CLIENT_SECRET` / `AUTH_ADMIN_PASSWORD` / `MINIO_ROOT_PASSWORD` | 换随机长值 | 重建；客户端需重新生成并打包 |
| `MINIO_ENDPOINT` | `http://<内网 MinIO>:9000`；不用对象存储时留空，插件包回退到 PostgreSQL | 重建 |
| `DSH_INSTANCE` / `DSH_EXPECTED_SUBJECT` | 一台 Host 一个账号时填该账号；一台 Host 服务多人时改设 `DSH_SHARED_HOST=true` | 生成后重启或重新打包 |

以下约束不满足会直接登录失败：

- **必须 HTTPS。** 非 loopback 的 `http://` 地址会被 `enterprise-auth` 以 `CONFIG_INVALID` 拒绝，内网也要配证书或在反向代理上终止 TLS。
- **issuer 与 DSH Web 必须同站。** 两者要在同一个 eTLD+1 下（例如 `auth.example.com` 与 `dsh.example.com`）；`auth.corp` 与 `dsh.corp` 这类不同注册域会被浏览器判为跨站，回调返回 403。
- **管理端与 DSH Web 也建议分域但同站**：管理端 CORS 只认 `ADMIN_CONSOLE_ORIGINS` 里的源。
- **端口。** Compose 固定 `8080:8080` 与 `5173:80`；换端口要同时改 Compose 映射和 `.env` 里的地址。
- **已入库的客户端。** 地址一改，`oauth2_registered_client` 仍是旧回调，按 4.3 更新或重建卷，否则报 `invalid redirect_uri`。
- **证书与代理。** 反向代理保留 `Host`、`X-Forwarded-*`，否则 issuer 与回调地址对不上。

迁移后按第 13 节验证：`pnpm enterprise deploy:check`、`docker compose up -d --build`、`/auth/login` 302 到新 issuer；Windows/macOS/Linux 客户端按对应平台章节重新打包并验证。

<a id="18-可观测性与备份恢复"></a>

## 18. 可观测性与备份恢复

### 18.1 监控指标

账号服务在 `management.endpoints.web.exposure.include` 中暴露 `health`、`info`、`prometheus`。`/actuator/prometheus` 需要管理员 Bearer 令牌（`ROLE_ADMIN`），核心指标包括：

- `dsh_gateway_requests_total{model,status}`：模型网关请求数
- `dsh_gateway_tokens_total{model,direction}`：网关权威计量捕获的输入/输出 token
- `dsh_gateway_quota_blocked_total{model}`：额度拦截次数
- `dsh_auth_logins_total{outcome}`：登录成功/失败次数

每个响应都会返回 `X-Request-Id`，同时写入日志 MDC 的 `requestId`，便于接入反向代理日志与集中检索。

### 18.2 数据库备份与恢复

```sh
cd auth-service
./scripts/backup.sh
# 备份写入 backups/dsh-auth-<UTC 时间>.dump 及同名 .sha256；默认保留 14 天，可用 BACKUP_RETAIN_DAYS 调整

RESTORE_CONFIRM=YES ./scripts/restore.sh backups/dsh-auth-<UTC 时间>.dump
```

`backup.sh` 与 `restore.sh` 是 bash 脚本，需在 macOS/Linux、WSL 或 Git Bash 中运行（Windows 原生 PowerShell 无法直接执行 `.sh`）。`backup.sh` 在备份后校验 `PGDMP` 文件头并生成 SHA-256，恢复脚本校验摘要后停止 `auth-backend`/`admin-web`，用 `pg_restore --clean --if-exists` 还原并重新启动服务。插件包使用 MinIO 时，可预先配置 `mc alias set`，设置 `MINIO_ALIAS`（可选 `MINIO_BUCKET`）后脚本会额外镜像对象存储；同时需要单独备份 `.env`、许可证公钥与分发公钥（`/api/enterprise/distribution/public-key`）。跨主机恢复时按第 17 节更新地址和回调。
