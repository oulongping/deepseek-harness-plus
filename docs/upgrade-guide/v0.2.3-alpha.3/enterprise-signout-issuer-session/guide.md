---
kind: upgrade-guide
description: "Deployment sign-out now ends the issuer's own session and needs the post-logout URL registered on the client, so an unregistered deployment reaches the issuer's logout endpoint and is refused."
---

# Deployment sign-out ends the issuer session

English | [中文](guide.zh.md)

## Change

Before 0.2.3-alpha.3, `POST /auth/logout` cleared only the DSH Host session and redirected the browser to `postLogoutRedirectUri` (`/` by default). The issuer kept its own browser session, so the next page load signed the same account back in without showing a login form.

Now, when discovery publishes an `end_session_endpoint`, the Host sends the browser there with the retained ID token as `id_token_hint` and the absolute `postLogoutRedirectUri` as `post_logout_redirect_uri`. The issuer ends its session and returns the browser to that URL, so the next visit shows its sign-in page. Without the endpoint the browser opens `postLogoutRedirectUri` directly, as before. A caller that sends `Accept: application/json` receives `{ "location": … }` instead of a redirect.

Affected: every private profile mounting `@deepseek-ai/dsh-enterprise-auth` against an issuer that publishes `end_session_endpoint` and whose client registration lists no matching post-logout redirect. The browser then reaches the issuer's logout endpoint with an unregistered destination and the issuer refuses the request.

The bundled auth-service now registers the origin root of every `DSH_OIDC_REDIRECT_URIS` entry (`http://localhost:3080/auth/callback` becomes `http://localhost:3080/`) for the `dsh-web` client, or `DSH_OIDC_POST_LOGOUT_REDIRECT_URIS` when it is set. Seeding happens only on first startup, so existing clients keep their stored list.

## Migration

1. For the bundled auth-service, set `DSH_OIDC_POST_LOGOUT_REDIRECT_URIS` to the absolute URLs the Hosts will return to, then recreate a fresh database, or update the existing row:

   ```sh
   docker compose exec -T postgres psql -U dsh -d dsh_auth -c "
   UPDATE oauth2_registered_client
   SET post_logout_redirect_uris = 'http://localhost:3080/,http://localhost:3090/'
   WHERE client_id = 'dsh-web';
   "
   ```

2. For another issuer, register the absolute form of each `postLogoutRedirectUri` as a post-logout redirect for the DSH client; the default is the Host origin plus `/`, which must share the `redirectUri` origin.
3. Restart the DSH Host so the new route loads.
4. Confirm: sign in, choose Sign out, and see the issuer's sign-in page instead of the workspace signing itself back in. If the issuer names no `end_session_endpoint` in `/.well-known/openid-configuration`, the browser merely returns to `postLogoutRedirectUri` and no registration is needed.
