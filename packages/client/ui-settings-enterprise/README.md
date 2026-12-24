---
description: "Enterprise policy, quota, update channel, and private plugin market page for private DSH deployments."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-settings-enterprise

English | [中文](README.zh.md)

## Summary

Settings adds five enterprise pages: **Account and device**, **Enterprise policy**, **Usage and allowance**, **Updates**, and **Diagnostics**. They show the signed-in account's organization, department, roles, instance and device; model and client policy including diagnostic-log upload; monthly allowance, cost and local usage; the published update and its history; and a sanitized diagnostics export. **Plugins → Enterprise market** is the first tab and shows the enterprise plugins distributed to this account as fixed-size cards with download and call totals, install-state actions, and a detail dialog with the package facts; external import stays available. Deployment policy is read-only; the Host re-enables installed required bundles. A private-deployment composition mounts it beside [`enterprise-auth`](../../account/enterprise-auth/README.md); official profiles never include it.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Insert one row into the private profile after `enterprise-auth`:

```yaml
- insert:
    - id: enterprise-settings
      name: '@deepseek-ai/dsh-client-ui-settings-enterprise'
      config:
        pollIntervalMs: 60000
        requestTimeoutMs: 10000
        publishPluginIndex: true
        clientVersion: 0.2.3
```

The Host half requires the `enterpriseSessions` service, which `enterprise-auth` provides, and a `webServer`. It reads `GET /api/enterprise/config` from the issuer with the current session's bearer token and this installation's id in `x-dsh-device-id`, caches the normalized policy for the browser, and answers `GET /api/enterprise/policy` for authenticated pages only. The deployment uses that id to place the installation inside or outside the published update rollout. With `publishPluginIndex`, each successful read also adds the deployment's `pluginIndexUrl` to the Host plugin market beside the user's own index sources; that needs the optional [`plugin-market`](../../boot/plugin-market/README.md) service, and the page still works without it. When the profile also mounts [`plugin-manager`](../../boot/plugin-manager/README.md), the Host reads each distributed plugin's installation state, re-enables installed bundles the policy marks required, and returns that state to the page.

The page refreshes when it opens and on demand; a failed refresh keeps the last synchronized policy visible with a notice. Copying the index URL uses the browser clipboard.

The browser half also contributes the `plugins.tab` entry `enterprise-market`, ordered before the page's own tabs. It correlates the policy's distributed plugins with the Host plugin manager's bundle list: a missing plugin offers Install with the approved spec, an outdated bundle with an update source offers Update through the page's update flow, and an installed bundle offers Manage. The header opens the page's generic install dialog for external npm, Git, tarball, or local specs; every path runs the Host's DSH-version and bundle requirement checks before installation. Bundle installs, updates, and removals reported by the page invalidate the tab's list, so the cards follow the profile without a manual refresh. Each fixed-size plugin card shows the title, package name and version, type and distribution tags, description, installation state, the plugin's download and call totals from the policy, and its actions directly: a missing plugin offers Install with the approved spec, an outdated bundle with an update source offers Update, an installed bundle offers Manage, and an installed bundle the policy does not lock offers Uninstall through the Plugins page's removal confirmation. The download total sums approved artifact downloads across published versions and all clients, and the call total sums plugin and skill usage reports from all client installations. Clicking the card opens an information-only detail dialog with the full description, package facts, installed version, policy-locked state, installed-device count, download total, and call total from the policy. `@experts/*`, `@mcp/*`, and `@skills/*` packages also show an Expert, MCP, or Skill type tag, color-coded amber, blue, and green with a matching icon wash, so experts and MCP entries are identifiable in the enterprise market. When a local skill, expert, or MCP server shares one of these package names, the market card, detail dialog, and Plugins bundle page show a same-name conflict warning that explains whether the local version takes precedence or may collide, and installing the market package asks for confirmation first. The list renders 20 fixed-size cards at a time; a **More** button under the grid appends the next 20 until every matching plugin is shown. The search field above the grid filters cards by title, package name, type and distribution labels, and description, then resets the visible page to the first 20 results.

An installed third-party bundle's detail page also offers **Submit to enterprise market**. Installed bundles whose package or installed version the signed-in account already submitted show a status tag on their Plugins card and detail title (`Submitted · In review`, `Published`, `Rejected`, `Withdrawn`, or `v<version> submitted` for an older submitted version), and the detail action replaces the button with the status while the installed version is under review or already published; a rejected version offers resubmission and an older submission is named beside the button. The Host packs the installed package directory, rewrites `workspace:` dependency ranges in the packed manifest to the installed package versions as `pnpm pack` does so the package installs outside the workspace (a workspace dependency whose installed version cannot be read refuses the submission), uploads it with the signed-in session, and the console lists that version for review; the submitted title, description, and detail document come from the package's `locale/*.json` `meta` fields (Chinese before English before other locales), falling back to the legacy `dsh.bundle.title` and `package.json` description, and the detail document falls back to the package README, so the console shows the same display name and introduction as the client plugin list and detail page. An administrator downloads and approves the package; approval publishes the hosted tarball URL through the policy, so other signed-in clients install it from the Enterprise market tab. Pending uploads appear in neither the public artifact route nor the Discover index. Required bundles install only from a signature-verified package; when the deployment publishes no distribution public key, a missing required bundle refuses to install and logs the failure instead of being skipped silently.

While policy is readable, the Host reports this installation to `POST /api/enterprise/heartbeat` after each policy read: one device id persisted through the credential store, the host name, platform, architecture, `clientVersion` (the launcher's `DSH_CLIENT_VERSION`, or this harness release's own version when the launcher provides none), the policy version it applied, and the profile-installed plugin packages and versions its plugin manager lists, plus installed library skills, experts, and configured MCP servers reported as `@skills/<skill-name>`, `@experts/<expert-id>`, and `@mcp/<server-name>`, omitted when no source is mounted or a read fails. The management console uses those heartbeats for online status, policy acknowledgement, and each plugin and skill package's installed-device count; heartbeats continue independently of usage telemetry. When the profile's DeepSeek provider names `DSH_ENTERPRISE_GATEWAY_TOKEN` in `apiKeyEnv`, the Host also writes the current session access token under that reference and clears it after sign-out, refreshing it on every authenticated policy read so a message sent right after sign-in finds the credential stored. A deployment-owned model gateway then authenticates each request without user configuration.

While no policy is readable, the browser half provides the `modelSignIn` service: the conversation composer holds the first message, opens deployment sign-in, and sends that message after a verified session; cancelling or failing returns the text to the composer. In the Desktop shell the open workspace stays mounted while the verified session replaces the Desktop credential and the policy re-reads in place. A plain browser completes sign-in by navigating to the deployment login page, where the retained draft can be sent again.

The Host caches the latest successful policy snapshot under `$DSH_HOME/enterprise-policy-cache.json` (or `~/.dsh`), keyed by the signed-in subject, so a Host restart or a temporary deployment outage keeps the last policy and tool policy until a live read succeeds; a `CLIENT_UNAUTHORIZED` response clears the cache. The Host also evaluates the policy against this installation: a `clientVersion` below `minVersion`, a platform outside `allowedPlatforms`, or an installation inside the rollout that missed a required update's deadline marks the device non-compliant. The policy route returns that evaluation, the settings page explains every unmet requirement, and a shell notice stays visible until an update or a policy change clears it. While non-compliant, or while the deployment reports this installation as revoked, the Host clears the gateway token credential so model calls cannot proceed until the installation becomes compliant or is restored. The console shows the same compliance state and revocation state for every reported device.

The policy also carries the effective tool policy for the account's department scope. The Host applies it through `agent.ctx.tools.restrict` to every created agent and reapplies it after each policy refresh, so denied tools and tools outside an allowlist stay hidden from the model. The Diagnostics page can upload the same sanitized policy and device facts to `POST /api/enterprise/diagnostics`, and the console lists, inspects, and deletes those reports.

While the policy enables telemetry, the Host also reports each settled model call's token usage to `POST /api/enterprise/usage`, batched per model and retried after a failed report. The reported cost is zero; the deployment prices catalog models from its configured rates. The Host separately retains local per-day and per-model totals regardless of report delivery in the installation credential store, so they survive Host restarts, sends them to `POST /api/enterprise/local-usage` for the console's custom-model reconciliation, and returns them so the page shows today's and this month's usage with seven daily buckets and the last accepted report time. It also counts each completed tool call under the Loader package that registered the tool, and counts each skill load (the model `skill` tool or a `/name` invocation), each user message in an expert session (counted under its `@experts/*` package), and each successful MCP tool call (`mcp__<serverName>__*` counted as `@mcp/<serverName>`), retains 31 days locally, reports the last seven days' cumulative totals to `POST /api/enterprise/plugin-usage`, and the page shows each plugin's download and call totals from the policy. The policy also reports whether this month's allowance is exhausted and the deployment's over-limit action (`WARN`, `BLOCK`, or `DEGRADE`) with any fallback model; the page shows that state beside the allowances, and the deployment's gateway enforces it on model requests.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation details — click to expand</summary>

The Host half validates the deployment response before anything reaches the browser: absent or mistyped model, client-policy, update (including publication date, required deadline, release items, pause state, and rollout eligibility), quota, and index fields are normalized or rejected. Reads are single-flight, polled on `pollIntervalMs`, and also triggered by the browser route when no snapshot exists or the page asks for a fresh read. One retained warning per failure class keeps the Host log quiet across polls. A changed index URL replaces the previously injected one instead of accumulating; a failure to write Settings is reported and retried on the next read.

The browser half registers five `settings.section` entries plus their `settings.section.icon` glyphs: `account-device` at order 21, `enterprise-policy` at 22, `enterprise-usage` at 23, `enterprise-update` at 24, and `enterprise-diagnostics` at 26. It fetches the policy route relative to `document.baseURI`, so the deployment prefix and the Desktop `dsh-app://app/` origin keep working, and keeps the last successful snapshot across failed reads. The account page shows the deployment-provided department, team, roles, instance, and the last recorded heartbeat; the policy page marks every allowed model as built-in and reports usage, diagnostics, and compliance state; the usage page adds today's tokens, the server-side monthly cost, reporting state, allowance progress, and local daily and per-model totals; the update page adds the last policy check and the release history returned for the active channel, and marks the published release as up to date — hiding the updater action — when the running client already carries that version; the diagnostics page exports policy and device facts only. The half also provides the optional `deploymentModels` client service — the policy store plus an `ensure()` read — so the Models page tags deployment-published models as built-in and opens their provider read-only without a second policy read. The same half occupies the sidebar's `settings.notice` seat with a status card that starts collapsed to the organization, an exhausted or update hint, and an expand control; expanding reveals this month's token allowance and a shortcut that opens the usage page, and the notice re-reads the Host policy cache on a timer and when the window returns to the foreground so it follows newly published versions. It also fills the `settings.launcher` seat a private profile leaves unused after disabling the official account plugin: while policy is unavailable without a retained identity the launcher is one direct Sign in row; otherwise it shows the identity's initial and name, and its menu opens Settings, the account page, and the deployment sign-out; when policy publishes an eligible update for this installation and the shell is not already showing update status, a compact Update button appears to the right of the name and opens the shell updater to download and install directly. Its `plugins.tab` entry keeps one bundle store fed by the plugin manager's `listBundles`, reads it when the tab first opens, and refreshes it on the forwarded `plugin-manager/changed` event and on connection reset. In the Desktop shell, after the client starts on a newly published version, a non-modal `main.overlay` view renders that release's notes as Markdown over the center chat column — leaving the sidebar and right column visible — until the user closes it; the acknowledged version is remembered so the notes do not reopen.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Enterprise auth](../../account/enterprise-auth/README.md) — OIDC sign-in, sessions, and the `enterpriseSessions` service.
- [Plugin market](../../boot/plugin-market/README.md) — Host index sources and the Discover page.
- [Settings](../ui-settings/README.md) — settings section registration and slots.

<a id="model-experience"></a>
## Model Experience

None, as this package only renders deployment policy in the browser and registers no prompt, tool, or Session event.

#### KV Cache effect

None; no model request content changes.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **Deployment policy is read-only.** The page displays policy; changing it belongs to the management console. The Host only re-enables installed required bundles through the profile's plugin manager.
- **Installation needs the Plugins page.** The enterprise market registers into `plugins.tab` and calls the page's dialogs; a profile without `ui-plugin-manager` shows the Settings section only, and its plugin rows stay informational.
- **Uploaded packages use MinIO or the auth database.** A deployment that configures MinIO keeps packages there; otherwise their base64 bytes stay in the auth database. The hosted artifact URL uses the deployment issuer, so clients must reach that host; one package is capped at 20 MB.
- **Submissions cover installed third-party bundles.** Shipped DSH bundles and installed packages whose directory cannot be resolved are refused.
- **Signed-in session required.** Without a live `enterprise-auth` session the Host route refuses the read, and the page's unavailable state offers **Sign in** as well as a retry. An unavailable first read retries a few times with backoff and again on window focus, so a Desktop session restored after launch appears without another click.
- **Policy cache persists per subject on disk.** The Host keeps the last successful snapshot under the Host state directory across restarts until a live read succeeds; the cache contains policy and identity metadata without credentials.
- **Optional market integration.** The private index appears in Discover only while a profile mounts `plugin-market` and its Settings document is writable.
- **Removal needs the index dialog.** A policy that stops publishing an index does not remove one an earlier Host process added; remove it under Manage index sources.
- **Usage cost is deployment-side.** The Host reports token counts and a zero cost; the deployment prices those calls itself.
- **Device identity needs a credential store.** Without a mounted credential provider the Host generates a per-process id, so the console shows a new device after each restart.
- **Compliance blocks the model gateway, not the Host session.** A non-compliant or revoked installation has its gateway token cleared and sees a shell notice; the Host remains readable so the person can update, and restoring the installation restores model access on the next policy read.
- **Update actions need the Desktop preload.** The update card opens the shell-owned updater when `dshDesktop.updates` is present; browser deployments show status only.
- **In-page sign-out clears the deployment session.** The Account page ends the session; in the Desktop shell the workspace stays open on its Desktop admission and the sidebar returns to signed out, while browser deployments reload and the Host redirects to sign-in. The sidebar and the page offer **Sign in** when no policy is available, and a message sent while signed out opens sign-in and goes out after it succeeds. Cancelling Desktop sign-in preserves the workspace's Desktop-admitted session.
- **Account and release fields depend on the deployment.** Role, department, instance, heartbeat time, diagnostics upload, and update history appear only when the auth service returns them; the page never fabricates absent values.
- **Custom endpoint reach is reported, not enforced here.** `allowExternalEndpoints` states the deployment policy; the models settings page owns local endpoint validation.
- **The model gateway is deployment-side.** This package keeps its access token current; the deployment owns the proxy and the upstream provider credentials.
- **Version comes from the launcher or the harness release.** `clientVersion` stays empty unless a launcher passes `DSH_CLIENT_VERSION`; an empty value reports this harness's own release version instead of leaving the client policy unable to confirm the version.

<a id="dev-note"></a>
### Dev Note

None.
