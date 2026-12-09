---
kind: upgrade-guide
description: "部署登出现在会结束 issuer 自身会话，并要求在客户端注册登出后跳回地址；未注册的部署会被 issuer 的登出端点拒绝。"
---

# 部署登出会结束 issuer 会话

[English](guide.md) | 中文

## 变更

在 0.2.3-alpha.3 之前，`POST /auth/logout` 只清除 DSH Host 会话，然后把浏览器重定向到 `postLogoutRedirectUri`（默认 `/`）。issuer 保留自己的浏览器会话，下一次打开页面会在不显示登录表单的情况下把同一账号静默登录回来。

现在，discovery 发布 `end_session_endpoint` 时，Host 会把浏览器带到该端点，携带保留的 ID Token 作为 `id_token_hint`、绝对化的 `postLogoutRedirectUri` 作为 `post_logout_redirect_uri`。issuer 结束自己的会话并把浏览器送回该地址，再次访问会显示登录页。没有该端点时仍和以前一样直接打开 `postLogoutRedirectUri`。发送 `Accept: application/json` 的调用方收到 `{ "location": … }` 而不是重定向。

受影响：所有挂载 `@deepseek-ai/dsh-enterprise-auth`、且 issuer 发布 `end_session_endpoint` 但客户端注册中没有对应登出后跳回地址的私有 profile。这类部署的浏览器会用未注册的目标地址访问 issuer 登出端点，被 issuer 拒绝。

内置 auth-service 现在会为 `dsh-web` 客户端注册每个 `DSH_OIDC_REDIRECT_URIS` 的源根地址（`http://localhost:3080/auth/callback` 对应 `http://localhost:3080/`）；设置了 `DSH_OIDC_POST_LOGOUT_REDIRECT_URIS` 时以它为准。首次启动才会写入，已有客户端保留存储的列表。

## 迁移

1. 使用内置 auth-service 时，把 `DSH_OIDC_POST_LOGOUT_REDIRECT_URIS` 设为 Host 将跳回的绝对地址，然后重建空数据库，或更新已有行：

   ```sh
   docker compose exec -T postgres psql -U dsh -d dsh_auth -c "
   UPDATE oauth2_registered_client
   SET post_logout_redirect_uris = 'http://localhost:3080/,http://localhost:3090/'
   WHERE client_id = 'dsh-web';
   "
   ```

2. 使用其他 issuer 时，把每个 `postLogoutRedirectUri` 的绝对形式注册为 DSH 客户端的登出后跳回地址；默认值是 Host 源加 `/`，且必须与 `redirectUri` 同源。
3. 重启 DSH Host，使新路由生效。
4. 确认：登录后点击退出登录，应看到 issuer 的登录页，而不是工作区自行重新登录。若 `/.well-known/openid-configuration` 中没有 `end_session_endpoint`，浏览器只会回到 `postLogoutRedirectUri`，无需注册。
