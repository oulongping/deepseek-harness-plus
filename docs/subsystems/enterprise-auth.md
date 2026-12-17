# Enterprise authentication

English | [中文](enterprise-auth.zh.md)

## Summary

The enterprise authentication subsystem signs a user in to one private DSH Host through an organization-owned OpenID Connect issuer. It replaces the launch token and browser pairing for private deployments: the Host runs the authorization-code flow with PKCE, keeps every token on the server, and turns the verified browser session into the Host's owner Peer. One Host remains a single-user workspace, so Session, Workspace, credential, and settings isolation comes from deploying one Host per user rather than from multi-tenant changes inside DSH.

The DSH side is [`dsh-enterprise-auth`](../../packages/account/enterprise-auth/README.md). The identity service, its admin console, the per-user Host provisioner, and the LLM gateway are separate services that follow the contracts this page defines.

## Table of Contents

- [Scope](#scope)
- [Deployment topology](#deployment-topology)
- [Identity service contract](#identity-service-contract)
- [DSH integration](#dsh-integration)
- [Admin console](#admin-console)
- [Model access](#model-access)
- [Security](#security)
- [Deployment](#deployment)
- [Implementation stages](#implementation-stages)
- [Known limitations](#known-limitations)

<a id="scope"></a>
## Scope

This subsystem owns the authentication path from a browser to one DSH Host. It covers OIDC discovery, the browser sign-in routes, Host-owned sessions, the owner Peer, and the inference credential the model route reads.

It does not implement the identity provider, its database, its admin console, the LLM gateway, or the per-user Host provisioner. Those are separate deliverables that must satisfy the contracts below; the DSH package validates their observable protocol and fails closed when a claim, signature, or binding is unacceptable.

<a id="deployment-topology"></a>
## Deployment topology

```text
Browser
  |
Ingress
  |-- auth.example.com        -> identity service -> PostgreSQL
  |-- admin.example.com       -> admin console    -> identity admin API
  |-- dsh-<user>.example.com  -> per-user DSH Host -> LLM Gateway
```

Every user receives one DSH Host with its own harness home and persistent volume. The identity service stores the user-to-instance mapping and the Host configuration carries the expected subject and instance identifier. A token issued for one user or one instance is refused everywhere else.

A single shared Host is possible only through `sharedHost`; it maps every verified account to owner and therefore shares every Session, workspace file, and credential. It is appropriate only for a deliberately shared team workspace.

<a id="identity-service-contract"></a>
## Identity service contract

### Discovery and endpoints

The issuer publishes `/.well-known/openid-configuration` with `issuer`, `authorization_endpoint`, `token_endpoint`, `jwks_uri`, and optionally `userinfo_endpoint`, `revocation_endpoint`, and `end_session_endpoint`. The DSH client caches discovery and the signing keys for the configured lifetimes and rejects an issuer document whose `issuer` differs from the configured value.

### Authorization and tokens

The browser uses authorization code with PKCE S256. The Host sends `client_id`, `redirect_uri`, `scope`, `state`, `nonce`, `code_challenge`, and `code_challenge_method=S256`. The issuer returns an access token, a rotating refresh token, and an ID token; a UserInfo endpoint may replace the ID token when the deployment cannot issue one.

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

| Claim | Requirement |
|---|---|
| `iss` | Exactly the configured issuer identifier. |
| `sub` | Stable user identifier; must equal the Host's `expectedSubject`. |
| `aud` | Contains the configured client id. |
| `exp` | Required; validated with the configured clock tolerance. |
| `nonce` | Equal to the value the Host sent for this sign-in. |
| `dsh_instance` | Equal to the Host's `audience`; an audience array entry also satisfies it. |

Access tokens live for 10 to 15 minutes; refresh tokens rotate and are stored only as a hash by the identity service. Signing keys rotate, and the Host refreshes a JWKS entry it does not yet know.

### Admin API

The identity service exposes an authenticated admin API for users, groups, roles, sessions, audit records, instance mappings, and quotas. The admin console uses OIDC with an admin scope and requires multi-factor authentication. Every mutation is audited with actor, target, source address, and outcome.

<a id="dsh-integration"></a>
## DSH integration

### Package

[`packages/account/enterprise-auth`](../../packages/account/enterprise-auth/README.md) is a Host function plugin. It registers an `AuthenticationProvider` with `ctx.connection.authentication`, so every route with `auth: required`, the `/api` channel, and the Remote stream WebSocket authenticate through the same session store. It registers `/auth/login`, the callback path from `redirectUri`, `/auth/logout`, and `/auth/me`, plus two `webserver/request` listeners: one refreshes an expiring access token, and one redirects an unauthenticated page root to the issuer. Live sessions are written to the `enterprise-auth` session record in the Host credential store and restored after a Host restart or desktop client update.

### Login flow

1. The browser opens `https://dsh-alice.example.com/` without a session cookie.
2. The request listener redirects to `/auth/login?returnTo=%2F`.
3. The login route creates state, nonce, and a PKCE verifier, stores them in Host memory, sets the state cookie, and redirects to the issuer.
4. The user signs in with a local account, MFA, or a federated identity.
5. The issuer redirects to `https://dsh-alice.example.com/auth/callback?code=…&state=…`.
6. The Host compares the state cookie, exchanges the code, validates the ID token, applies the subject and instance binding, writes the session to the credential record, and sets `__Host-dsh_session`.
7. The Host redirects to the same-origin return path. Every later request, API call, and WebSocket upgrade reads the opaque session cookie.

### Sign-out

`POST /auth/logout` clears the Host session. When the issuer publishes `end_session_endpoint`, the browser continues to that endpoint with the retained ID token as `id_token_hint` and the absolute `postLogoutRedirectUri` as `post_logout_redirect_uri`; the issuer's own browser session ends, so an immediate revisit reaches its sign-in page instead of silently signing back in. The issuer must register that URL as a post-logout redirect for the client. Without the endpoint, the browser opens `postLogoutRedirectUri` directly and the issuer session remains. The Desktop shell submits the same request and loads the returned end-session URL through its own cookie jar before clearing the deployment cookies.

### Configuration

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

### Bundle changes

The private profile disables `@deepseek-ai/dsh-host-authentication-token` and `@deepseek-ai/dsh-client-remote-connection`, mounts `@deepseek-ai/dsh-enterprise-auth` before the static frontend, and points the model route at the private gateway.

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
## Admin console

The admin console is a standalone web application served by the identity service or a separate static origin. It signs in through the same issuer with an admin scope and mandatory multi-factor authentication, and it calls the admin API with a bearer token rather than a shared cookie.

| Area | Operations |
|---|---|
| Users | Create or invite, disable, delete, reset a password, revoke sessions, inspect active sessions. |
| Organization | Groups, roles, memberships, and role bindings. |
| Access | Model, tool, and quota assignments by user or group. |
| Usage | Token and request consumption by user, group, period, and model. |
| Credentials | Personal access tokens and gateway keys, including revocation. |
| Audit | Sign-in, sign-out, password, permission, and administrative events. |
| Instances | User-to-Host URL, home, volume, status, version, and last heartbeat. |
| Federation | OIDC, LDAP, and enterprise messaging identity configuration. |

<a id="model-access"></a>
## Model access

The identity service issues the access token the DSH Host writes to the configured `inferenceCredential`. The model route reads that reference and sends it to the private LLM gateway, which validates the token, applies per-user or per-group quotas, and routes to the upstream model.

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

A deployment that prefers a long-lived per-user gateway key can inject that value into the Host credential store during provisioning and leave `inferenceCredential` unset. A deployment that wants short-lived inference credentials keeps `inferenceCredential` set; the plugin rewrites it on every login and refresh.

<a id="security"></a>
## Security

- The session cookie uses `__Host-`, `HttpOnly`, `Secure` over HTTPS, `SameSite=Lax`, and `Path=/`; the Host rejects an HTTPS configuration without a `__Host-` name.
- State, nonce, and PKCE bind the callback to the browser and the pending request. The Host compares the state cookie before exchanging the code.
- Every ID token is checked for signature, issuer, client audience, lifetime, nonce, subject, and instance.
- Tokens, authorization codes, verifiers, and client secrets never enter logs or browser-readable JavaScript.
- The Host refuses a token for another subject or instance; a shared Host requires the explicit `sharedHost` switch.
- The reverse proxy must preserve the external `Host` header and terminate TLS for the private hostname; the Host binds sessions to the `redirectUri` origin.
- The admin console uses its own origin, an admin scope, and mandatory MFA. It does not run inside a user Host.

<a id="deployment"></a>
## Deployment

Each user Host runs the enterprise profile with an explicit bind address, public URL, and trusted host. The harness rejects wildcard binds.

```sh
dsh --profile enterprise --no-open \
  --host "$(hostname -i | awk '{print $1}')" \
  --public-url https://dsh-alice.example.com \
  --trusted-host dsh-alice.example.com
```

The identity service runs with PostgreSQL for users, sessions, audit, and instance mappings; Redis is optional for rate limiting and shared session caches. Configure TLS at the ingress, keep signing keys and client secrets in a secret manager, and back up the identity database and each user home independently.

<a id="implementation-stages"></a>
## Implementation stages

1. **DSH integration** — the enterprise-auth package, OIDC validation, login routes, session Peers, and the inference credential hook. This package is implemented.
2. **Identity service MVP** — local accounts, OIDC code flow, JWKS, refresh rotation, admin user CRUD, and audit.
3. **Per-user Hosts and gateway** — provisioning, instance binding, ingress routes, and the LLM gateway quota path.
4. **Enterprise operations** — groups and roles, MFA and SSO, quotas and usage, session revocation, and audit export.

<a id="known-limitations"></a>
## Known limitations

- Session persistence uses the Host credential store; profiles that load this plugin must mount the credential service.
- The package verifies browser sessions only; a CLI or personal-access-token provider is separate work.
- Logout clears the local session but does not end the issuer's browser session.
- The identity service, admin console, provisioner, and gateway are separate services, not part of this package.
- A shared Host deliberately removes per-user isolation.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — the language sides differ only in locale-specific paired document paths. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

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
