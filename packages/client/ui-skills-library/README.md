---
description: "Enterprise skills, experts, and MCP library: manage reusable skills from the DSH sidebar, discover and register expert Agent presets, and discover and manage MCP servers."
kind: "package-bundle"
---

# @deepseek-ai/dsh-client-ui-skills-library

English | [中文](README.zh.md)

## Summary

Adds an **Experts · Skills · MCP** panel to the left Sidebar with three tabs. **Skills** uploads `SKILL.md`, folders, or `.zip` packages, installs from links and indexes, and runs in chat with `/name`. **Experts** registers expert roles as Agent presets and discovers experts from indexes. **MCP** manages profile server rows through Connectors and the MCP manager, and discovers templates from indexes. The Host registers enabled skills through `ctx.skills` and packs one as a plugin bundle for the private deployment's enterprise market. Only private-deployment bundles mount it.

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

Private-deployment bundles insert the plugin row, and a profile can select the package in `dsh.profile.bundles`; no user configuration is required:

```yaml
- id: skills-library
  name: '@deepseek-ai/dsh-client-ui-skills-library'
```

Open **Experts.Skills.MCP** in the left Sidebar. **Upload skill** accepts a `SKILL.md`, a skill folder, or a `.zip`; **Install from link** reads a direct `SKILL.md` link or a GitHub or GitLab blob, tree, or repository link; **Discover** reads JSON indexes and GitHub or GitLab repositories. Enabled skills join the session skill catalog and can be opened with `/name`. Removing or disabling a skill stops new sessions and later catalog observations from listing it.

The **Experts** tab shows a built-in catalog and the experts installed on this Host. Adding one registers a `skills-expert-*` Agent preset that clones the running standard composition and replaces only its persona prompt. **Chat with expert** starts a blank conversation under that preset. Custom experts take a name, description, category, and persona instructions; installed definitions live in `experts.json` beside the skill state and are re-registered when the plugin starts.

The **Experts** and **MCP** tabs each have **Recommended** and **Discovery sources** sub-tabs. A discovery source is either a direct JSON address or a GitHub / GitLab repository address; repository sources read `index.json` by default. An expert index contains an `experts` array whose entries require `title` and `prompt`, with optional `id`, `description`, `category`, `icon`, and `tint`. Adding a discovered expert installs it like a catalog expert; removing the source does not uninstall already-added experts. Expert sources live in `experts-sources.json`.

The **MCP** tab lists the profile's MCP server rows (the same rows the Plugins → Connectors surface manages), their transport and state, and starter templates. Adding a server forwards to the Connectors service, so credentials, OAuth, profile rows, and revision checks keep their existing rules. Local `stdio` commands require an explicit acknowledgement in the add dialog and before they are enabled; OAuth servers are configured under Plugins → Connectors. Testing a connection asks the MCP manager to probe the entry. An MCP index contains a `servers` array; each entry requires `name` and `transport` (`stdio` or `streamable-http`), plus `command` for local servers or an http(s) `url` for remote servers, with optional `args`, `envKeys`, and `category`. Adding a discovered template opens the normal add dialog so credentials and the local-command acknowledgement still apply. MCP sources live in `mcp-sources.json`.

When the deployment mounts `enterprise-auth` and the user is signed in, the detail actions submit an installed skill to the enterprise market. The Host packs the skill directory as a plugin bundle named `@skills/<skill-name>` and uploads it through the existing plugin-submission endpoint with type `SKILL`. The list rows and detail title show its review state; a version under review or already published hides the submit button, and a rejected version offers resubmission. After administrator approval, other clients install the plugin package from **Plugins → Enterprise market**, and its skill provider serves the skill in their catalog.

Every installed skill is reported with the device heartbeat as its `@skills/<skill-name>` package, so the management console's plugin market records skill installations with the same device-based count as installed plugins. When the deployment policy is readable, the Skills list row and detail header also show each skill's installed-device count, download total, and call total from the Host's enterprise policy snapshot.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation details — click to expand</summary>

The Host half owns `$DSH_HOME/skills-library/` with `state.json` and one directory per skill, registers the `skills-library` skill provider at rank 450 so project skills still win, and serves `/skills-library/api/*` through `ctx.webServer`. Upload, link, and index installers share one path-safe file preparation step; a small YAML-subset parser reads `SKILL.md` frontmatter. Discovery sources and their cached indexes are persisted beside the installed skills.

The enterprise submission flow reads the current signed-in session through the optional `enterpriseSessions` service, wraps the installed files in a minimal DSH plugin bundle with a generated skill provider, and posts it to `/api/enterprise/plugin-submissions` with the `SKILL` type. Submission status reads the account's submissions and filters the `@skills/*` packages. A deployment without `enterprise-auth` hides the submission action.

The expert runtime finds the running `standard` Agent preset through `configEditor.configuration()`, clones its plugin list, replaces the `@deepseek-ai/dsh-persona` prompt with the expert's instructions, and registers the result through `agentPresets.register()`. Registered presets are disposed when the plugin unloads. The MCP helpers reuse `connectors.watchServers()` for snapshots and `connectors.saveServer()`, `removeServer()`, and `setServerEnabled()` for changes; a first-value snapshot avoids holding a stream open, and a probe uses `mcpManager.probe()`.

Expert and MCP discovery sources reuse the skill discovery address normalizer but keep their own stores, route namespaces, JSON parsers, and in-memory caches. Git sources read the configured index path (default `index.json`) from the default branch; direct JSON sources use their URL. Index entries are validated and invalid entries are skipped and counted. Discovered expert records save the source title, source id, and entry id in `experts.json`; MCP discovery entries feed the existing Connectors-backed add flow and are never installed automatically.

The browser half registers the `sidebar.panellist` entry and the `main` panel keyed by `skills-library`. The main panel wraps the existing Skills view in a shared **Experts / Skills / MCP** tab bar without changing the skill upload, install, discovery, provider, or submission paths. The new panes use the existing slots and locale services; styles and icons are built into the client bundle.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Skill subsystem](../../../docs/subsystems/skills.md) — providers, catalog publication, and the model-facing skill tool.
- [Enterprise settings](../ui-settings-enterprise/README.md) — the enterprise market page and installed-plugin management.
- [Enterprise auth](../../account/enterprise-auth/README.md) — the `enterpriseSessions` service used for submission.

<a id="model-experience"></a>
## Model Experience

Indirectly, through the Session skill catalog and skill tool, which list enabled library skills and load their bodies.

#### KV Cache effect

Enabling, disabling, installing, or removing a skill invalidates the catalog; a replacement catalog is appended for later requests while earlier request tokens remain unchanged.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **Local storage only** — skills, experts, discovery sources (`state.json`, `experts.json`, `experts-sources.json`, `mcp-sources.json`), and cached indexes live under `$DSH_HOME/skills-library/` on each Host and do not sync between devices.
- **Imported skills can contain executable content** — installation validates the package structure and executes no scripts, but skill instructions and bundled scripts can direct the model; only install sources you trust.
- **Enterprise submission needs a signed-in session** — a deployment without `enterprise-auth` or a signed-out user sees the action fail with a localized reason; submissions are capped at 20 MB and require administrator approval.
- **Approved skills are plugin packages** — the enterprise market distributes a submitted skill as its `@skills/<name>` plugin package, so other clients install it through the Plugins page and load its skill provider rather than adding it to their local Skills library list.
- **Simple frontmatter subset** — the bundled parser supports the common YAML shapes used by SKILL.md; complex YAML features are rejected or ignored.
- **No discovery source is preconfigured** — expert and MCP discovery starts empty; users add their own JSON or Git source. Repository sources for these two catalogs read `index.json` (or the configured path) and do not scan for other file layouts.
- **Third-party personas and templates are untrusted input** — discovered experts receive the tools granted by the standard Agent preset, and discovered MCP templates can run local commands or connect to remote services. Review the source index before adding anything.
- **Private deployments only** — official DSH profiles do not mount this package.
- **Expert presets are plugin-owned** — an installed expert is registered as an Agent preset only while this plugin is active and is re-registered from `experts.json` when the plugin starts. Removing the plugin removes its presets, and sessions that recorded one of them may no longer resolve.
- **MCP needs the Connectors and MCP manager services** — the MCP tab manages the profile's MCP server rows through the Connectors service. Without `@deepseek-ai/dsh-client-ui-connectors` and `@deepseek-ai/dsh-mcp-manager`, it shows an unavailable state. Existing server rows can be enabled, disabled, tested, or removed here, but editing their credentials and OAuth configuration remains in Plugins → Connectors.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

Run `pnpm run test -- packages/client/ui-skills-library/tests` for the package tests and `pnpm run build:artifacts` to regenerate `lib/index.js` and `lib/client.js`.

</details>
