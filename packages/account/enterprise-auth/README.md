---
description: "OpenID Connect sign-in for private DSH deployments: browser code flow with PKCE, Host-owned sessions, and owner Peers."
kind: "package-reference"
---

# @deepseek-ai/dsh-enterprise-auth

English | [中文](README.zh.md)

## Summary

`dsh-enterprise-auth` replaces the launch-token and pairing providers with an OpenID Connect authorization-code flow. The Host keeps all tokens; the browser receives only an opaque `HttpOnly` session cookie. A verified session becomes the Host's owner Peer, so one Host remains a single-user workspace.

The package is the DSH side of a private deployment. The identity provider, admin console, and LLM gateway are separate services; this package validates their OIDC contract and writes the access token to a credential reference for the model route.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

-----

<a id="use-this-package"></a>
## Use this package

### Prerequisites

The issuer must publish a standard discovery document and a JWKS, support authorization-code flow with PKCE S256, and return an ID token or a UserInfo endpoint. The ID token must carry `sub`, `iss`, `aud` (the configured client id), `exp`, and `nonce`; a private deployment also puts the Host's instance identifier in `dsh_instance` or in the audience array.

Each DSH Host serves one user. The deployment binds the Host to an expected subject and instance, and refuses a token issued for another user or another Host.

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

| Field | Default | Meaning |
|---|---|---|
| `issuer` | required | OIDC issuer identifier; discovery is read from its well-known path. |
| `clientId` | required | OAuth client id registered for this Host. |
| `clientSecret` | unset | Confidential-client secret; omit for a public client that uses PKCE alone. |
| `redirectUri` | required | Absolute callback URL; the Host registers its path and binds sessions to its origin. |
| `scopes` | `openid profile email` | Requested scopes; `openid` is required. |
| `audience` | required unless `sharedHost` | Expected `dsh_instance` claim, normally `dsh:<instanceId>`. |
| `expectedSubject` | required unless `sharedHost` | Subject of the user bound to this Host. |
| `sharedHost` | `false` | Accept any verified subject and instance; every account becomes owner. |
| `cookieName` | `__Host-dsh_session` over HTTPS | Session cookie name; HTTPS requires a `__Host-` name. |
| `cookieMaxAgeDays` | `7` | Absolute browser-session lifetime. |
| `stateMaxAgeSeconds` | `600` | Lifetime of one pending authorization request. |
| `clockToleranceSeconds` | `30` | Allowed clock skew for ID-token timestamps. |
| `requestTimeoutMs` | `10000` | Deadline of one discovery, JWKS, or token request. |
| `discoveryMaxAgeMs` | `600000` | Discovery cache lifetime. |
| `jwksMaxAgeMs` | `600000` | Signing-key cache lifetime. |
| `allowLoopbackHttp` | `false` | Permit HTTP for loopback development issuers and callbacks. |
| `inferenceCredential` | unset | Credential reference that receives the current access token. |
| `postLogoutRedirectUri` | `/` | Same-origin URL opened after local logout, and registered with the issuer as the post-logout destination. |

### Replace the default sign-in providers

Disable `@deepseek-ai/dsh-host-authentication-token` and `@deepseek-ai/dsh-client-remote-connection` in the private profile, and mount this plugin before the static frontend. The plugin answers `GET /auth/login`, the callback path from `redirectUri`, `POST /auth/logout`, and `GET /auth/me`; an unauthenticated `GET /` or `/index.html` redirects to `/auth/login` instead of returning a bare 401.

Point the model route at the private gateway and use the credential this plugin writes:

```yaml
- id: llm-deepseek
  name: '@deepseek-ai/dsh-llm-deepseek-api-key'
  config:
    baseURL: https://llm-gateway.internal/anthropic
    apiKeyEnv: DSH_LLM_TOKEN
```

### Observable behavior

`GET /auth/login` creates a random state, nonce, and PKCE verifier, stores the pending request in Host memory, sets the state cookie, and redirects to the issuer's authorization endpoint. The callback compares the state cookie, exchanges the code with the verifier and client secret, validates the ID token by signature, issuer, audience, lifetime, and nonce, applies the subject and instance binding, and sets the session cookie before redirecting to the same-origin return path.

The connection provider reads the session cookie on every required request and returns that session's owner Peer. The first authenticated request creates the Peer; sign-out, expiry, or the Host unloading disposes it. A request listener refreshes the access token shortly before expiry and retries later after a transient issuer failure. `/auth/me` returns `sub`, `email`, `name`, and the session expiry without any token. Live sessions are written to the `enterprise-auth` credential record and restored after a Host restart or desktop client update, so signed-in browsers stay signed in until the session expires.

`POST /auth/logout` clears the Host session. When the issuer publishes an `end_session_endpoint`, the browser then opens it with the retained ID token as `id_token_hint` and `postLogoutRedirectUri` as `post_logout_redirect_uri`, so the issuer's own browser session ends as well and the next visit shows its sign-in page again; without that endpoint the browser goes to `postLogoutRedirectUri` directly. The issuer must register the absolute form of that URL for post-logout redirects. A caller that sends `Accept: application/json` receives `{ "location": … }` instead of a redirect, because a fetch that handles redirects manually cannot read the target.

Host plugins may inject the `enterpriseSessions` service to read the most recently issued live browser session: `issuer` is the normalized issuer identifier, and `latest()` returns `subject`, `name`, `email`, `accessToken`, and `expiresAt`, or `undefined` when nobody is signed in. The service is for trusted same-process Host plugins only; its access token must never reach logs, configuration files, or browser state.

## Understand the implementation

`src/oidc.ts` owns discovery, JWKS import, compact-JWS verification, code exchange, refresh, UserInfo fallback, and revocation. `src/session.ts` owns opaque sessions, cookies, pending sign-ins, expiry, and Peer disposal. `src/persistence.ts` writes live sessions to the credential record, validates them on restore, and serializes writes in order. `src/routes.ts` owns the browser routes and request listeners. `src/provider.ts` is the synchronous `AuthenticationProvider`; it reads only Host memory, so no network request runs on the request-authentication path. `src/config.ts` validates URLs, cookie names, and the per-user binding at load.

The package supports `RS256`, `RS384`, `RS512`, `ES256`, `ES384`, and `ES512` ID-token signatures. An issuer that advertises only other algorithms fails discovery. Tokens, codes, verifiers, and client secrets never enter logs or browser-readable state.

## Further Exploration

- [Enterprise authentication subsystem](../../../docs/subsystems/enterprise-auth.md)
- [Credentials subsystem](../../../docs/subsystems/credentials.md)
- [Web server subsystem](../../../docs/subsystems/web-server.md)
- [Account package group](../README.md)

## Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>

## Model Experience

None, as this plugin authenticates browser and API requests before any model request and contributes no prompt, tool, or Session content.

#### KV Cache effect

No model request content changes, so no request prefix is invalidated.

## Known Limitations and Deferred Work

- **Session persistence uses the Host credential store.** The plugin injects `credentials`, so profiles must mount the credential service; the persisted record holds access and refresh tokens with the same trust level as other OAuth grants stored by the Host.
- **Personal access tokens authenticate the identity service, not the Host browser route.** The Host verifies only the browser cookie; CLI and scripts use the issuer's `dsh_pat_` bearer tokens against `/api/enterprise/**` and the model gateway, which the identity service accepts alongside access tokens.
- **Logout follows the issuer's end-session endpoint when advertised.** The plugin clears its session, revokes the refresh token when supported, and redirects to RP-Initiated Logout when the issuer publishes `end_session_endpoint`; otherwise it clears only the local session.
- **No identity provider or admin console.** Local accounts, groups, quotas, audit, and the admin UI belong to the separate identity service that implements the documented OIDC contract.
- **`inferenceCredential` writes the access token to the Host credential store.** That store has the same trust level as an API key; the last session that wrote the reference owns its removal, so concurrent sessions on a shared Host can overwrite one another.
- **A shared Host grants owner access to every verified account.** `sharedHost` is intended only for a deliberately shared workspace; per-user isolation requires one Host per user.
