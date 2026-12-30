# DSH authentication service

A standalone identity service for private deployments: local account sign-in, an OpenID Connect authorization server, account and DSH-instance binding, a management console, and audit logs. The DSH Host counterpart is [`@deepseek-ai/dsh-enterprise-auth`](../packages/account/enterprise-auth/README.md); the protocol contract lives in the [enterprise-auth subsystem](../docs/subsystems/enterprise-auth.md).

The full flow from build and configuration through startup and access, covering the admin console, account service, DSH Web, and desktop packaging, is in [DEPLOYMENT.md](DEPLOYMENT.md).

English | [中文](README.zh.md)

## Technology stack

- Backend: JDK 21, Spring Boot 3.4.6, Spring Authorization Server 1.4, Spring Security, Spring Data JPA, Flyway, PostgreSQL 16
- Frontend: Vue 3, Vue Router, TypeScript, Vite
- Passwords: Argon2id (legacy bcrypt passwords still verify)
- Clients: `dsh-web` confidential client (authorization code + PKCE + refresh token); `dsh-desktop` public Desktop client (authorization code + PKCE S256 + rotating refresh token, no client secret); `dsh-admin` public SPA client (PKCE)

## Repository layout

```text
auth-service/
  backend/
  admin-web/
  docker-compose.yml
  .env.example
  DEPLOYMENT.md
```

## Protocol capabilities

| Endpoint | Description |
|---|---|
| `/.well-known/openid-configuration` | OIDC discovery document |
| `/oauth2/authorize` | Authorization code + PKCE S256 |
| `/oauth2/token` | Code exchange and refresh-token rotation for confidential and public PKCE clients |
| `/oauth2/jwks` | RSA signing public keys |
| `/userinfo` | OIDC UserInfo |
| `/connect/logout` | RP-Initiated Logout |

Both the ID Token and the Access Token carry:

- `sub`: account UUID, matching the DSH Host's `expectedSubject`
- `dsh_instance`: the instance identifier bound to the account, matching the DSH Host's `audience`
- `preferred_username`, `name`, `email`, `roles`

`roles` authorizes management API calls through the role definitions in the console: `ADMIN` grants every permission, while each custom role grants its configured permission ids and data scope. The management filter reads roles from the database on every request, so a permission change takes effect without a new token; requesting the `admin` scope alone grants no management permission.

Optional external OIDC federation (authorization code + PKCE + JWKS-verified ID token), LDAP/AD, and SAML 2.0 sign-in can be configured through `AUTH_OIDC_FEDERATION_*`, `AUTH_LDAP_*`, and `AUTH_SAML_*`, or in the admin console under Federated sign-in; saved overrides take effect on the next sign-in and take precedence over environment defaults. Directory and SAML users map to local accounts by normalized username or email and are provisioned on first sign-in when enabled. The admin console offers a Chinese/English language switcher (currently covering sign-in, the navigation shell, federated sign-in, client diagnostics, and access-token pages), per-provider connection tests, and a link to the SP metadata at `/login/saml/metadata`. Enterprise system settings also configure password length and complexity rules, and an optional webhook signing secret that adds `X-DSH-Signature: sha256=<hex>` and `X-DSH-Event` headers to outbound webhook requests.

## Quick start (Docker Compose)

```sh
cd auth-service
cp .env.example .env
docker compose up --build
```

- Management console: <http://localhost:5173>
- Authentication service: <http://localhost:8080>
- On first startup `AUTH_ADMIN_USERNAME` / `AUTH_ADMIN_PASSWORD` create the administrator; an existing account keeps its password.

## Local development

Start PostgreSQL (mapped to host port `55432` by default, avoiding an existing 5432):

```sh
cd auth-service
docker compose up -d postgres
```

Start the backend (JDK 21; by default it connects to `localhost:55432/dsh_auth`):

```sh
cd auth-service/backend
export JAVA_HOME=$(/usr/libexec/java_home -v 21)   # macOS
mvn spring-boot:run
```

Start the management console:

```sh
cd auth-service/admin-web
npm install
cp .env.example .env
npm run dev
```

The default configuration assumes:

- Issuer / API: `http://localhost:8080`
- Management console: `http://localhost:5173`
- `dsh-web` callback: `http://localhost:8787/auth/callback` (local Web: `http://localhost:3080/auth/callback`); `dsh-desktop` callback: `http://localhost:3090/auth/callback`

Local integration requires DSH Web and the authentication service on the same site name. The DSH Host connection layer rejects a callback carrying `Sec-Fetch-Site: cross-site`: when the issuer is `http://localhost:8080`, open DSH Web at `http://localhost:3080` and register `http://localhost:3080/auth/callback` for `dsh-web`. Mixing `localhost` with `127.0.0.1` yields `403 forbidden` at the callback.

For other addresses, change `auth-service/.env` only: the callback allowlists, admin CORS origins, and frontend build variables derive from the addresses there.

## Creating users and connecting a DSH Host

1. Sign in to the management console as an administrator and create an account under Users.
2. Fill in the DSH instance identifier, for example `dsh:instance-alice`. Each instance binds one account, and the value must equal the Host's configured `audience` exactly.
3. Open the edit dialog, note the account's subject UUID, and place it in the Host's `expectedSubject`.
4. Configure the DSH private profile:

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

`redirectUri` must appear in the backend's `DSH_OIDC_REDIRECT_URIS`, and `clientSecret` must equal `DSH_OIDC_CLIENT_SECRET`. The Desktop app instead uses the public client `dsh-desktop` with PKCE S256 and omits `clientSecret`; its callback must appear in `DSH_DESKTOP_OIDC_REDIRECT_URIS` (falling back to `DSH_OIDC_REDIRECT_URIS` when blank). One user has one Host; the instance identifier and the subject together prevent a token from crossing users or instances. The private Web and Desktop bundles generate these fields from `.env` with `pnpm enterprise deploy` instead of carrying them by hand.

## Management API

Every endpoint requires `Authorization: Bearer <access_token>`; the account's roles must grant the module permission (`org`, `roles`, `clients`, `updates`, `plugins`, `models`, `quota`, `usage`, `audit`, or `settings`). `ADMIN` grants every permission.

| Method | Path | Description |
|---|---|---|
| GET | `/api/admin/me` | Current administrator |
| GET | `/api/admin/users?query=&role=&status=&page=&size=` | Accounts inside the caller's data scope, filterable by text, role, and status |
| POST | `/api/admin/users` | Create a user |
| GET | `/api/admin/users/{id}` | User details |
| PATCH | `/api/admin/users/{id}` | Update profile, roles, instance, or status |
| PATCH | `/api/admin/users/client-authorization` | Grant or revoke client access for a batch of accounts |
| PATCH | `/api/admin/users/client-authorization/scope` | Grant or revoke client access for every member in one department/team scope |
| POST | `/api/admin/users/{id}/reset-password` | Reset the password and revoke authorizations |
| POST | `/api/admin/users/{id}/revoke-sessions` | Revoke refresh tokens and authorizations |
| DELETE | `/api/admin/users/{id}` | Delete a user |
| GET | `/api/admin/instances` | Account and instance bindings |
| GET | `/api/admin/audit?page=&size=&query=&action=&outcome=` | Audit records with optional filters |
| GET | `/api/admin/audit/export` | Download the newest matching audit records as CSV |
| GET | `/api/admin/enterprise/overview` | Enterprise overview |
| GET | `/api/admin/enterprise/identity` | Deployment-owned issuer, callbacks, and console origins |
| GET | `/api/admin/enterprise/search?query=` | Members, clients, and plugins matching text |
| GET | `/api/admin/enterprise/usage?days=` | Usage analysis |
| GET | `/api/admin/enterprise/usage/export?days=` | Usage totals, daily rows, models, and departments as CSV |
| GET | `/api/admin/enterprise/usage/reconciliation?days=` | Custom-model local-versus-reported usage |
| GET | `/api/admin/enterprise/roles` | Roles and permissions |
| GET | `/api/admin/enterprise/roles/definitions` | Built-in and custom roles with the permission catalog |
| POST / PUT / DELETE | `/api/admin/enterprise/roles[/{id}]` | Create, replace, or delete a custom role |
| GET | `/api/admin/enterprise/org` | Department and team aggregates, including registered empty departments |
| GET | `/api/admin/enterprise/org/members?query=&status=&authorization=&department=&team=&page=&size=` | Paged member assignments with unfiltered directory totals |
| PATCH | `/api/admin/enterprise/users/{id}/org` | Replace a member's department and team |
| PATCH | `/api/admin/enterprise/users/org` | Replace the department and team of a batch of members |
| POST / PATCH / DELETE | `/api/admin/enterprise/org/departments[/{department}]` | Create, rename, or delete departments |
| POST / PATCH / DELETE | `/api/admin/enterprise/org/departments/{department}/teams[/{team}]` | Create, rename, or delete teams |
| GET | `/api/admin/enterprise/scim` | SCIM token state, endpoint, and last sync |
| POST | `/api/admin/enterprise/scim/token` | Rotate the SCIM bearer token; shown once |
| GET | `/api/admin/enterprise/clients?query=&department=&status=&version=&groupBy=&page=&size=` | Paged clients grouped by member or flat installations, with summary, facets, and policy |
| GET | `/api/admin/enterprise/clients/summary` | Deployment-wide client, version, and update target counts |
| GET | `/api/admin/enterprise/clients/{userId}/history` | Every installation recorded for one account |
| DELETE | `/api/admin/enterprise/clients/devices?days=30` | Delete installations offline beyond the retention window, with an audit record; accounts and usage remain intact |
| DELETE | `/api/admin/enterprise/clients/{userId}/devices/{deviceId}` | Delete one offline installation; online records are rejected with a conflict |
| POST / DELETE | `/api/admin/enterprise/clients/{userId}/devices/{deviceId}/revoke` | Revoke or restore one installation; revoked clients see `deviceRevoked` and clear their gateway token |
| GET / DELETE | `/api/admin/users/{id}/sessions[/{sessionId}]` | List one account's persisted OAuth2 sessions and revoke one session with an audit record |
| GET | `/api/admin/enterprise/diagnostics?query=&page=&size=` | List uploaded client diagnostics reports newest first |
| DELETE | `/api/admin/enterprise/diagnostics/{id}` | Delete one diagnostics report, with an audit record |
| GET | `/api/admin/enterprise/instances/{userId}/provision` | Render a per-user Host deployment bundle: cordis patch, ingress snippet, and operator steps |
| GET / POST / DELETE | `/api/admin/enterprise/tokens[/{id}]` | List, issue for a selected account, or revoke personal access tokens |
| GET | `/api/admin/enterprise/quotas?query=&department=&status=&sort=&page=&size=` | Paged member quotas and current-month usage with unfiltered totals, quota source, and department risk counts |
| GET | `/api/admin/enterprise/quotas/ledger?month=` | Per-account usage rows behind the quota dashboard |
| GET | `/api/admin/enterprise/quotas/ledger/export?month=` | Export the selected month's quota ledger as CSV with an export audit record |
| PUT | `/api/admin/enterprise/quotas/{userId}` | Update a member quota |
| GET | `/api/admin/enterprise/quotas/orgs` | Department quotas and current-month usage |
| PUT | `/api/admin/enterprise/quotas/orgs/{department}` | Update a department quota and over-limit action |
| GET | `/api/admin/enterprise/updates/history` | Published release history |
| GET | `/api/admin/enterprise/updates/rollout` | Department rollout batches and pre-release checks |
| POST | `/api/admin/enterprise/updates/publish` | Record a release and make it current |
| POST | `/api/admin/enterprise/updates/{id}/rollback` | Roll a channel back to a recorded release with a required rollback reason (`{"reason":"..."}`) |
| GET / POST | `/api/admin/enterprise/plugins?query=&status=&type=&page=&size=` | List grouped private-market plugin packages or add one |
| PUT / DELETE | `/api/admin/enterprise/plugins/{id}` | Update or delete a plugin |
| POST | `/api/admin/enterprise/plugins/{id}/artifact` | Upload or replace a plugin package for review |
| GET | `/api/admin/enterprise/plugins/{id}/artifact` | Download a client-submitted package for review |
| GET / PUT | `/api/admin/enterprise/config` | Providers, model catalog and scopes, updates, system, client policy and groups, and quotas |
| GET | `/api/admin/enterprise/providers/credentials` | Provider credential status with a masked hint, never the value |
| PUT / DELETE | `/api/admin/enterprise/providers/{id}/credential` | Store or clear one provider's upstream credential |
| GET | `/api/admin/enterprise/providers/health` | Provider reachability, HTTP status, and latency using stored credentials |
| POST | `/api/admin/enterprise/webhook/test` | Deliver a test event to the configured webhook |
| GET | `/api/admin/enterprise/license` | License subject, expiry, seats, and status |

Restriction: an administrator cannot disable or delete itself, or remove its own `ADMIN` role.

## SCIM directory API

The console issues a bearer token under Organization; only its SHA-256 hash is stored. Identity providers call `/scim/v2/ServiceProviderConfig`, `/scim/v2/Users`, and `/scim/v2/Groups` with that token. `Groups.displayName` maps to a department, group members receive that department, and user deprovisioning disables the account rather than deleting its history. List filters support `userName eq "..."` and `externalId eq "..."`.

## Client API

| Method | Path | Description |
|---|---|---|
| GET | `/api/enterprise/config` | The current account's model allowlist, quota, release metadata and channel history, organization assignment and roles, device heartbeat time, diagnostics upload, private market index URL, policy version, effective tool policy, and device revocation state |
| POST | `/api/enterprise/diagnostics` | Upload one sanitized diagnostics report (device facts, policy snapshot, compliance, plugin states) |
| GET / POST / DELETE | `/api/enterprise/tokens[/{id}]` | List, issue, or revoke the signed-in account's personal access tokens; the secret is shown once |
| POST | `/api/account/password` | Change the signed-in account's own password after verifying the current password; all persisted sessions are revoked |
| POST | `/api/admin/users/{id}/invite` | Issue a 24-hour invitation link for an account and mail it when SMTP is configured; returns `{delivered, inviteUrl, message}` |
| GET / POST | `/login/forgot-password` | Render and accept the self-service password-reset request form; always confirms without revealing whether the account exists |
| GET / POST | `/login/reset-password` | Render and complete an invitation or password-reset token with a new password |
| POST | `/api/enterprise/heartbeat` | Register the installation, acknowledge the applied policy version, and replace its reported installed plugins |
| POST | `/api/enterprise/usage` | Report model usage; `usageDate` defaults to today |
| POST | `/api/enterprise/local-usage` | Report local per-device, per-model counts for reconciliation |
| POST | `/api/enterprise/plugin-usage` | Report cumulative per-day plugin and skill call counts for reconciliation |
| GET | `/api/enterprise/usage/summary?days=7` | Signed-in account's authoritative server-side usage summary across installations |
| GET | `/api/enterprise/plugin-market/index.json` | Private market index; token-free for the DSH plugin market |
| POST | `/api/enterprise/plugin-submissions` | Upload one client-built or imported plugin package with its display title, description, and detail Markdown for review |
| GET | `/api/enterprise/plugin-artifacts/{id}/package.tgz` | Hosted package of an approved plugin; token-free for client installation, with `X-DSH-Sha256` and `X-DSH-Signature` headers |
| GET | `/api/enterprise/updates/packages` | Public desktop installer list; each version carries its published changelog (`notes` and `releaseNotes`) |
| GET | `/api/enterprise/distribution/public-key` | Ed25519 public key clients pin to verify update feeds and plugin artifacts |
| POST | `/api/enterprise/llm/**` | Server-side model gateway; the enterprise access token authenticates the request |

`/api/enterprise/config`, `/api/enterprise/heartbeat`, `/api/enterprise/usage`, `/api/enterprise/local-usage`, `/api/enterprise/plugin-usage`, `/api/enterprise/diagnostics`, and `/api/enterprise/tokens` require `Authorization: Bearer <access_token>`; the token subject determines the account. Personal access tokens (`dsh_pat_<prefix>_<secret>`) are accepted in the same bearer header or in `x-api-key` on `/api/enterprise/**` and the model gateway, authenticate as the issuing account while the account is active and the token is unrevoked and unexpired, and are stored only as SHA-256 digests. The model gateway accepts the same access token in `x-api-key`, checks the requested model against the account's scope, and forwards the request with the provider credential the console stored. Provider credentials are write-only: no policy or admin response returns the full value; the admin credential status carries only a masked prefix and suffix hint. The gateway also enforces the effective allowance: `BLOCK` answers 429 with `QUOTA_EXHAUSTED`, `DEGRADE` rewrites the request model to the configured fallback, and `WARN` forwards the request with `x-dsh-quota-action`. `/api/enterprise/config` also accepts `x-dsh-device-id`; the deployment hashes it with the channel and version so each installation is either inside or outside the published rollout. A release carries its version, rollout percentage, pause state, publication date, required deadline, release notes, and this installation's eligibility; a rollback release also carries its administrator reason in `rollbackReason`, separate from the target version's release notes; the console classifies each device as current, pending, or paused. Effective models and the default follow the first matching department scope, then the `ALL` scope, then every enabled model. Providers carry an endpoint, a credential reference, and a wire protocol (`anthropic`, `openai-chat`, or `openai-responses`), never the secret. The gateway injects `x-api-key` for Anthropic, `Authorization: Bearer` for OpenAI protocols, forwards Anthropic headers only to Anthropic providers and `openai-beta`/`openai-organization` to OpenAI providers, and maps OpenAI requests to `/chat/completions` or `/responses` under endpoints that already end in `/v1` without duplicating `/v1`. The same response reports whether this month's allowance is exhausted, the configured over-limit action, and the fallback model. It also carries the account's department, team, roles, and bound DSH instance; the last heartbeat time for `x-dsh-device-id`; the system diagnostics-upload setting; and the newest five recorded releases for the active channel. Invitation and password-reset mail uses `auth.mail` (`AUTH_MAIL_HOST`, `AUTH_MAIL_PORT`, `AUTH_MAIL_USERNAME`, `AUTH_MAIL_PASSWORD`, `AUTH_MAIL_FROM`, `AUTH_MAIL_STARTTLS`, `AUTH_MAIL_SSL`); when `AUTH_MAIL_HOST` is empty, invitations return the link for manual delivery and reset requests create the token without sending mail. `system.webhookAuditAlerts` forwards stored audit records to the webhook as `audit.<action>` events after the writing transaction commits.

`system.mfaRequired` requires every account to enroll TOTP before a password login completes; accounts without a second factor are diverted to the mandated enrollment page, while accounts with TOTP or WebAuthn keep the normal challenge. Accounts can change their own password through `/api/account/password`, which verifies the current password and revokes every persisted session.

The private market index publishes only approved plugins and carries each version's visibility and distribution level; the client configuration carries approved plugins with `REQUIRED`, `RECOMMENDED`, or `OPTIONAL`. It also carries `toolPolicy` (allowed and denied tool names resolved from the first matching department tool scope, then `ALL`) and `deviceRevoked`, which the Host uses to restrict agent tools and to clear the gateway credential while an installation is non-compliant or revoked. A heartbeat carries `deviceId`, optional device name, platform, architecture, application version, the policy version the client applied, and an optional `installedPlugins` list of package names and versions that replaces that installation's reported profile-installed plugins; each catalog entry's `installs` counts the distinct installations reporting its package name, and a heartbeat without the field leaves the stored list unchanged. Signed-in clients also report cumulative per-day call counts to `/api/enterprise/plugin-usage`: each completed call to a tool the plugin package registered, plus each skill load for `@skills/*` packages. Each catalog entry's `calls` totals the reported counts. Downloads of approved artifacts increment the served version's `downloads`; each catalog entry's `downloads` sums its package's versions, and admin plugin rows, public plugin rows, and `/api/enterprise/config` plugins carry `installs`, `downloads`, and `calls`. The console marks a device online while its last heartbeat is younger than five minutes, shows policy drift when the acknowledged version differs from the current one, and reports whether the version and platform meet the current client policy.

Catalog-model usage is metered authoritatively by the model gateway from upstream JSON/SSE usage fields for all three protocols — Anthropic `input_tokens`/`output_tokens`, OpenAI Chat `prompt_tokens`/`completion_tokens`, and OpenAI Responses `input_tokens`/`output_tokens` (including `response.usage` and `response.completed` SSE events); OpenAI Chat streaming requests have `stream_options.include_usage=true` injected automatically, and requests must use the path matching the selected provider protocol (`/v1/messages`, `/v1/chat/completions`, or `/v1/responses`). Usage is stored with source `gateway`; Host reports for catalog models are ignored to avoid double counting, while non-catalog/custom models still report through `/api/enterprise/usage`. Client configuration also carries `accountUsage` (today, month, per-model, and daily totals) and the deployment's Ed25519 `distributionPublicKey`. Update feeds append a `dshSignature` line verified with that key, and plugin packages expose `X-DSH-Sha256` / `X-DSH-Signature` headers (plus `sha256` / `signature` client-policy fields) for pinned clients to verify before installing required plugins.

## Environment variables

| Variable | Default | Description |
|---|---|---|
| `AUTH_ISSUER` | `http://localhost:8080` | Public issuer, equal to the browser-facing address |
| `DB_URL` / `DB_USERNAME` / `DB_PASSWORD` | `jdbc:postgresql://localhost:55432/dsh_auth` / `dsh` / `dsh` | Database connection; Compose overrides it in containers |
| `AUTH_ADMIN_USERNAME` / `AUTH_ADMIN_PASSWORD` | `admin` / `ChangeMe123!` | Administrator created on first startup |
| `AUTH_ADMIN_EMAIL` | `admin@example.com` | Administrator email |
| `DSH_OIDC_CLIENT_ID` / `DSH_OIDC_CLIENT_SECRET` | `dsh-web` / `change-me-dsh-secret` | Confidential client the Web Host uses |
| `DSH_DESKTOP_OIDC_CLIENT_ID` | `dsh-desktop` | Public Desktop client using PKCE S256 without a client secret |
| `DSH_DESKTOP_OIDC_REDIRECT_URIS` | empty (falls back to `DSH_OIDC_REDIRECT_URIS`) | Desktop callback allowlist, comma-separated |
| `DSH_WEB_URL` / `DSH_DESKTOP_URL` | `http://localhost:3080` / `http://localhost:3090` | Host addresses; their callbacks are derived from them |
| `DSH_INSTANCE` / `DSH_EXPECTED_SUBJECT` | `dsh:instance-local` / account UUID | Instance and subject binding of the private bundles |
| `DSH_SHARED_HOST` | `false` | When `true`, the private bundles carry `sharedHost: true` and accept any account this issuer verified |
| `DSH_SESSION_MAX_AGE_DAYS` | `30` | Absolute enterprise-session lifetime written into both private bundles as `cookieMaxAgeDays` |
| `DSH_OIDC_REDIRECT_URIS` | `http://localhost:8787/auth/callback` | DSH Host callback allowlist, comma-separated |
| `DSH_OIDC_POST_LOGOUT_REDIRECT_URIS` | origin root of each `DSH_OIDC_REDIRECT_URIS` entry | DSH Host post-logout allowlist, comma-separated |
| `ADMIN_CLIENT_ID` / `ADMIN_CONSOLE_URL` | `dsh-admin` / `http://localhost:5173` | Admin client and address; build variables derive from the address |
| `ADMIN_OIDC_REDIRECT_URIS` | `http://localhost:5173/callback,http://localhost:5173/login,http://localhost:5173/` | Admin callback and logout allowlist |
| `ADMIN_CONSOLE_ORIGINS` | `http://localhost:5173` | Admin console CORS origins |
| `AUTH_COOKIE_SECURE` | `false` | Set to `true` for HTTPS deployments |
| `AUTH_SESSION_TIMEOUT` | `30d` | Login session lifetime and persistent `AUTH_SESSION` cookie max-age; keeps Desktop clients signed in across update restarts |
| `AUTH_TIMEZONE` | `UTC` | Zone for calendar-day and month boundaries in usage, quota, and audit summaries; set `Asia/Shanghai` for a China-timezone deployment |
| `AUTH_ACCESS_TOKEN_TTL` / `AUTH_REFRESH_TOKEN_TTL` | `PT15M` / `P30D` | Token lifetimes |
| `AUTH_REFRESH_TOKEN_HASH_KEY` | empty (derived from issuer and `DSH_OIDC_CLIENT_SECRET`) | Base64 32-byte HMAC key hashing stored refresh tokens; every instance must share the same key |
| `MINIO_ENDPOINT` / `MINIO_ACCESS_KEY` / `MINIO_SECRET_KEY` / `MINIO_BUCKET` | empty / empty / empty / `dsh-plugins` | Object storage for client-submitted plugin packages; a blank endpoint keeps them in PostgreSQL. Compose maps its MinIO root credentials into the backend. |
| `AUTH_LICENSE_FILE` / `AUTH_LICENSE_PUBLIC_KEY` / `AUTH_LICENSE_ENFORCE` | empty / empty / `false` | Signed Ed25519 license JSON file, its Base64 SPKI public key, and whether invalid/expired/missing licenses block client access and new seats |
| `AUTH_OIDC_FEDERATION_*` | disabled | External OIDC issuer, client id/secret, scopes, login label, and JIT provisioning toggle |
| `AUTH_LDAP_*` | disabled | LDAP/AD URL, base DN, user filter or DN pattern, bind credentials, mapped attributes, and JIT provisioning toggle |

Only explicitly configured `ADMIN_OIDC_REDIRECT_URIS`, `DSH_OIDC_REDIRECT_URIS`, and `DSH_DESKTOP_OIDC_REDIRECT_URIS` (or its fallback) are registered; changes need a restart. Seed clients are created on startup when missing, and existing rows are not overwritten by environment changes.

## Security notes and known limitations

- Production must replace the default administrator password, `DSH_OIDC_CLIENT_SECRET`, and the database password, and must set `AUTH_COOKIE_SECURE=true` behind TLS termination. When MinIO is configured, replace its root credentials and protect the endpoint with TLS and network policy.
- RSA signing keys persist in the `auth_signing_keys` table. The first startup imports `AUTH_SIGNING_KEY_FILE` when the table is empty, so an installation moving from file storage keeps its sessions; later restarts reuse the stored key. Production should use a managed key service and protect database backups.
- Disabling an account or resetting its password deletes that account's authorizations and invalidates refresh tokens immediately; issued JWT access tokens remain valid for their remaining lifetime.
- Personal access tokens are stored only as SHA-256 digests, shown once at creation, and revocable per token; a disabled account or revoked token stops authenticating immediately.
- Invitation and password-reset tokens are stored only as SHA-256 digests, single-use, and expire after 24 hours (invite) or 30 minutes (reset); completing a reset revokes all persisted sessions.
- Refresh tokens are stored only as HMAC-SHA-256 digests (`hmac-sha256:<hex>`) in `oauth2_authorization`. Rotating a refresh token records its retired digest in `oauth2_refresh_token_history`; replaying a retired token revokes the whole authorization and its new refresh token. Legacy plaintext rows migrate lazily on first use. Set `AUTH_REFRESH_TOKEN_HASH_KEY` (Base64 32 bytes) so all instances share one key; when unset, the key derives from the issuer and `DSH_OIDC_CLIENT_SECRET`. Changing the key invalidates outstanding refresh tokens.
- The management console keeps tokens in `sessionStorage` (current tab only). A same-origin BFF holding tokens is a stronger option.
- The management console and DSH Web share one issuer browser session. When switching identities in one browser, sign out in the console first (or use a separate browser profile or private window); otherwise the other application keeps the current issuer account and the target instance binding rejects it.
- Logout uses the issuer's RP-Initiated Logout; without a configured `end_session_endpoint` it clears local tokens only.
- Audit records cover successful and failed sign-ins, sign-outs, account create/update/delete, disable/enable, password resets, session revocation, enterprise configuration changes, plugin submissions and artifact uploads, quota changes, and CSV exports; passwords and tokens are never recorded.
- Daily retention jobs delete audit records older than `auditRetentionDays` and usage detail older than `usageRetentionDays`; both are configured under System settings.
- Enterprise configuration lives in `enterprise_settings`; the plugin catalog, uploaded package metadata, usage, client devices, custom roles, and local reconciliation rows live in `plugin_catalog`, `plugin_artifacts`, `usage_daily`, `client_devices`, `enterprise_roles`, and `custom_model_usage`; reported client plugin installations, reported plugin and skill call counts, uploaded diagnostics, and personal access tokens live in `client_plugin_installs`, `client_plugin_calls`, `client_diagnostics`, and `personal_access_tokens`. Flyway migrations `V2__enterprise_console.sql` through `V25__plugin_downloads.sql` evolve these tables, device revocation, refresh-token history, installed-plugin reporting, catalog detail documents, plugin call counts, and artifact download counts. Existing users, instances, and audit data are unaffected.
- SCIM bearer tokens are stored as SHA-256 hashes and shown once when rotated. Custom roles are stored in `enterprise_roles`; the management filter reads them per request, so role and permission changes do not require reissuing tokens.
- The private market index endpoint is token-free and publishes reviewed plugins only; untrusted networks should restrict its reachability at the reverse proxy.
- Client-submitted packages are stored in MinIO when `MINIO_ENDPOINT` is configured; otherwise their base64 bytes stay in `plugin_artifacts`. The public artifact route serves an approved entry only; pending uploads stay behind the authenticated admin route. The artifact URL uses the configured issuer, so clients must reach that host.
- A configured signed license file replaces the console license fields as the authoritative source and exposes its `source` and `enforced` state; setting `AUTH_LICENSE_ENFORCE=true` blocks client config, gateway calls, and account creation when the license is missing, invalid, or expired, and enforces the seat cap on new or reactivated accounts.
- Updates and uploaded plugin artifacts are signed with an Ed25519 distribution key persisted in `enterprise_settings`; clients pin the published public key through `DSH_DISTRIBUTION_PUBLIC_KEY` (falling back to the authenticated client configuration) and reject unsigned or tampered feed/plugin data.
- `/actuator/prometheus` exposes gateway, token, quota, and login counters to administrators; use `scripts/backup.sh` and `RESTORE_CONFIRM=YES scripts/restore.sh` for verified PostgreSQL backups and restores as described in `DEPLOYMENT.md`.

## Verification

```sh
# Backend: OIDC discovery, authorization code + PKCE, ID Token claims, refresh rotation, management API, revocation
# EnterpriseIntegrationTest covers enterprise configuration, plugin catalog, client package submission and approval, public index, usage reporting, quotas, and device heartbeats
cd auth-service/backend
JAVA_HOME=$(/usr/libexec/java_home -v 21) mvn test

# Frontend: type check and production build
cd auth-service/admin-web
npm run build
```
