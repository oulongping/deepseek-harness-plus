---
description: "Enterprise skills, experts, and MCP library: manage reusable skills from the DSH sidebar, discover and register expert Agent presets, and discover and manage MCP servers."
kind: "package-bundle"
---

# @deepseek-ai/dsh-client-ui-skills-library

English | [中文](README.zh.md)

## Summary

Adds an **Experts · Skills · MCP** panel to the left Sidebar with three tabs. **Skills** uploads `SKILL.md`, folders, or `.zip` packages, imports local skills from links and indexes, and serves `/name` in chat. **Experts** registers local expert roles as Agent presets and imports local experts from indexes. **MCP** manages profile server rows through Connectors and the MCP manager and discovers templates from indexes. Local import is separate from enterprise market packages: `@skills/*`, `@experts/*`, and `@mcp/*` are managed only under Plugins → Enterprise market. Host registers enabled skills through `ctx.skills`; only private-deployment bundles mount it.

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

Discovery sources can also be preset in the profile's `cordis.patch.yml` (or the composition `cordis.yml`) through the plugin row's `config`:

```yaml
- id: skills-library
  config:
    sources:
      - https://example.com/skills-index.json
    expertSources:
      - https://example.com/experts/index.json
    mcpSources:
      - https://example.com/mcp/index.json
```

Configured sources are added to the Skills, Experts, or MCP discovery source list when the plugin starts and labeled **Configured by file**; they cannot be removed in the UI, and reloading the composition adds or removes them to match the configuration.

Open **Experts.Skills.MCP** in the left Sidebar; the panel opens on the **Experts** tab. **Upload skill** accepts a `SKILL.md`, a skill folder, or a `.zip`; **Install from link** reads a direct `SKILL.md` link or a GitHub or GitLab blob, tree, or repository link; **Discover** reads JSON indexes and GitHub or GitLab repositories. Enabled skills join the session skill catalog and can be opened with `/name`; the catalog line shows each skill's name, description, and optional when-to-use hint. Removing or disabling a skill stops new sessions and later catalog observations from listing it. When an enabled enterprise market skill package shares a local skill's name, removing the local skill warns that the market package continues to provide it and points to Plugins → Enterprise market for disabling or uninstalling.

The **Experts** tab shows the experts added on this Host. Adding one registers a `skills-expert-*` Agent preset that clones the standard composition, replaces the persona prompt, binds skills (recommended or selected only), binds profile MCP servers, limits tool capabilities, merges team members' personas and capabilities, and injects knowledge notes. **Chat with expert** starts a blank conversation under that preset, applies the expert's default permission preset and model, and shows starter prompts on the card. Custom experts take a name, description, category, persona instructions, and capabilities and can be edited with the same form; installed definitions live in `experts.json` beside the skill state and are re-registered when the plugin starts. Clicking an expert card opens a detail dialog with its persona, skills, MCP servers, tools, permission, model, team, starter prompts, and knowledge notes; bound skills, bound MCP servers, and team members are links that jump to the matching Skills, MCP, or Experts tab and select the skill, open the server detail, or open the expert detail. The add and edit expert form groups fields into Basics, Persona, Capabilities, and Model and starters sections, with chip pickers for skills, MCP servers, team members, and tools. The composer `+` menu lists experts, skills, and MCP services for the current task, plus the existing upload-file and command entries. Expert choices are single-select and switch the Session preset; skill and MCP choices are multi-select. Selected items render as reference chips to the right of the composer permission control: clicking a chip reopens its panel, and its remove button clears the choice. Sending writes selected skills as `/skill-name` references and appends the selected MCP server names to the task prompt; MCP servers that are off or failed stay visible as disabled rows that open Plugins → Connectors.

The **Experts** tab has **Installed** and **Discovery sources** sub-tabs; the **MCP** tab has **Recommended** and **Discovery sources** sub-tabs. A discovery source is either a direct JSON address or a GitHub / GitLab repository address; repository sources read `index.json` by default. An expert index contains an `experts` array whose entries require `title` and `prompt`, with optional `id`, `description`, `category`, `icon`, and `tint`. Adding a discovered expert adds it to the installed list; removing the source does not uninstall already-added experts. Expert sources live in `experts-sources.json`. Clicking a discovered expert card opens the same detail dialog with its persona and capability summary, and offers an Add action while it is not installed.

The **MCP** tab lists the profile's MCP server rows (the same rows the Plugins → Connectors surface manages), their transport and state, and starter templates. Adding a server forwards to the Connectors service, so credentials, OAuth, profile rows, and revision checks keep their existing rules. **Import config** accepts a pasted standard `mcpServers` object (Claude Desktop and Cursor) or `servers` object (VS Code); it previews every entry as ready, existing, or invalid, stores `env` and header values as credentials, requires confirmation when ready entries include local commands, and saves the ready servers through the Connectors service. The add MCP dialog groups fields into Basics, Connection, and Safety sections, chooses the transport from two cards, and requires an explicit acknowledgement for local `stdio` commands before they are enabled; the Basics section takes an optional purpose note that joins the server's model prompt section before its own instructions; OAuth servers are configured under Plugins → Connectors. Testing a connection asks the MCP manager to probe the entry. An MCP index accepts a `servers` array, a top-level array, or a standard `mcpServers` / `servers` object map; each entry requires `name` and `transport` (`stdio` or `streamable-http`), plus `command` for local servers or an http(s) `url` for remote servers, with optional `args`, `envKeys` (or the keys of an `env` object), and `category`. Adding a discovered template opens the normal add dialog so credentials and the local-command acknowledgement still apply. Clicking an MCP server card opens a detail dialog whose tool list comes from the MCP manager probe, with its server id, purpose note, transport, target, state, source, and market submission status. Clicking a template card in the recommended or discovery list opens a detail dialog with its name, category, transport, command or URL, arguments, environment variable keys, and installed state. MCP sources live in `mcp-sources.json`.

When the deployment mounts `enterprise-auth` and the user is signed in, installed skills, experts, and MCP servers can be submitted to the enterprise market. Skills are packed as `@skills/<skill-name>` (`SKILL`), experts as `@experts/<expert-id>` (`EXPERT_APP`, bundling the persona, skill files, tool limits, and scrubbed MCP configs), and MCP servers as `@mcp/<server-name>` (`MCP`, a configuration-only row referencing secrets through `${credential:REF}`). List rows and detail headers show the review status: versions under review or approved no longer show the submit action, and rejected versions offer resubmission. After administrator approval, other clients install the plugin package from **Plugins → Enterprise market**, and its skill provider, Agent preset, or MCP server row takes effect there. Expert edits and MCP submissions default to the next patch version when the version field is left blank, replaying validation against the account's existing submissions: a version lower than the published version, equal to a version under review, or already published is rejected. Skills edit `SKILL.md` in place, default to the next patch when the version field is left blank, and validate versions the same way.

Every installed skill, expert, and configured MCP server is reported with the device heartbeat as its `@skills/<skill-name>`, `@experts/<expert-id>`, or `@mcp/<server-name>` package, so the management console's plugin market records installations with the same device-based count as installed plugins; each user message in an expert session counts as an expert call, and each MCP tool call counts as an MCP server call. Skill, expert, and MCP cards and detail dialogs show each item's submission status from the enterprise market; installed-device, download, and call totals live only in Plugins → Enterprise market. Expert packages installed from the enterprise market appear in the Experts **Installed** list labeled **Enterprise market** and are managed in Plugins → Enterprise market.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation details — click to expand</summary>

The Host half owns `$DSH_HOME/skills-library/` with `state.json` and one directory per skill, registers the `skills-library` skill provider at rank 450 so project skills still win, and serves `/skills-library/api/*` through `ctx.webServer`. Upload, link, and index installers share one path-safe file preparation step; a small YAML-subset parser reads `SKILL.md` frontmatter. Discovery sources and their cached indexes are persisted beside the installed skills. The `skillsLibrary` service also reports local skills, experts, and non-inherited profile MCP rows keyed by their enterprise market package names, so enterprise settings can warn about same-name conflicts. The browser half registers the composer `+` slot, the reference-chip list, and a `uiConversation.composerPrompt` contribution; selections live per Session in the plugin closure, and the Host expands `/name` skill references as usual.

The enterprise submission flow reads the current signed-in session through the optional `enterpriseSessions` service, wraps skills, experts, or MCP configs as DSH plugin bundles, and posts them to `/api/enterprise/plugin-submissions` as `SKILL`, `EXPERT_APP`, or `MCP`; secrets inside MCP and expert bundles become `${credential:REF}` templates. Submission status reads the account's submissions filtered by the `@skills/*`, `@experts/*`, and `@mcp/*` scopes. An expert bundle carries a generated preset-registration plugin that clones the standard preset through `agentPresets` and `configEditor` after installation. A deployment without `enterprise-auth` hides the submission action.

The expert runtime finds the running `standard` Agent preset through `configEditor.configuration()`, clones its plugin list, replaces the `@deepseek-ai/dsh-persona` prompt with the expert's instructions, and registers the result through `agentPresets.register()`. Registered presets are disposed when the plugin unloads; the Agent preset settings page omits these `skills-expert-*` presets because the Experts tab owns them. The MCP helpers reuse `connectors.watchServers()` for snapshots and `connectors.saveServer()`, `removeServer()`, and `setServerEnabled()` for changes; a first-value snapshot avoids holding a stream open, and a probe uses `mcpManager.probe()`.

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
- **Approved items are plugin packages** — the enterprise market distributes submissions as `@skills/<name>`, `@experts/<id>`, or `@mcp/<name>` plugin packages, so other clients install them through the Plugins page and load the matching skill provider, Agent preset, or MCP server row rather than adding them to local Skills or Experts lists.
- **Simple frontmatter subset** — the bundled parser supports the common YAML shapes used by SKILL.md; complex YAML features are rejected or ignored.
- **Discovery sources are configurable but optional** — the plugin bundles no built-in sources; deployments can preset them through the plugin `config` (desktop builds do), and users can add their own JSON or Git source. Repository sources for these two catalogs read `index.json` (or the configured path) and do not scan for other file layouts.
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
