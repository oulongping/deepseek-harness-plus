---
description: "Enterprise skills library: manage reusable skills from the DSH sidebar and submit them to the enterprise market."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-skills-library

English | [中文](README.zh.md)

## Summary

Adds a **Skills library** panel to the left Sidebar where users upload `SKILL.md` files, skill folders, or `.zip` packages, install skills from links and JSON or Git indexes, enable or remove installed skills, and reference them in chat with `/name`. The Host half registers enabled skills through `ctx.skills` and packs an installed skill as a minimal plugin bundle for submission to the private deployment's enterprise market. Private-deployment bundles mount it; official profiles do not include it.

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

Open **Skills library** in the left Sidebar. **Upload skill** accepts a `SKILL.md`, a skill folder, or a `.zip`; **Install from link** reads a direct `SKILL.md` link or a GitHub or GitLab blob, tree, or repository link; **Discover** reads JSON indexes and GitHub or GitLab repositories. Enabled skills join the session skill catalog and can be opened with `/name`. Removing or disabling a skill stops new sessions and later catalog observations from listing it.

When the deployment mounts `enterprise-auth` and the user is signed in, the detail actions submit an installed skill to the enterprise market. The Host packs the skill directory as a plugin bundle named `@skills/<skill-name>` and uploads it through the existing plugin-submission endpoint with type `SKILL`. The list rows and detail title show its review state; a version under review or already published hides the submit button, and a rejected version offers resubmission. After administrator approval, other clients install the plugin package from **Plugins → Enterprise market**, and its skill provider serves the skill in their catalog.

Every installed skill is reported with the device heartbeat as its `@skills/<skill-name>` package, so the management console's plugin market records skill installations with the same device-based count as installed plugins.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation details — click to expand</summary>

The Host half owns `$DSH_HOME/skills-library/` with `state.json` and one directory per skill, registers the `skills-library` skill provider at rank 450 so project skills still win, and serves `/skills-library/api/*` through `ctx.webServer`. Upload, link, and index installers share one path-safe file preparation step; a small YAML-subset parser reads `SKILL.md` frontmatter. Discovery sources and their cached indexes are persisted beside the installed skills.

The enterprise submission flow reads the current signed-in session through the optional `enterpriseSessions` service, wraps the installed files in a minimal DSH plugin bundle with a generated skill provider, and posts it to `/api/enterprise/plugin-submissions` with the `SKILL` type. Submission status reads the account's submissions and filters the `@skills/*` packages. A deployment without `enterprise-auth` hides the submission action.

The browser half registers the `sidebar.panellist` entry and the `main` panel keyed by `skills-library`, renders the installed and discover views with the existing slots and locale services, and builds its stylesheet and icon table into the client bundle.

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

- **Local storage only** — skills, discovery sources, and their cached indexes live under `$DSH_HOME/skills-library/` on each Host and do not sync between devices.
- **Imported skills can contain executable content** — installation validates the package structure and executes no scripts, but skill instructions and bundled scripts can direct the model; only install sources you trust.
- **Enterprise submission needs a signed-in session** — a deployment without `enterprise-auth` or a signed-out user sees the action fail with a localized reason; submissions are capped at 20 MB and require administrator approval.
- **Approved skills are plugin packages** — the enterprise market distributes a submitted skill as its `@skills/<name>` plugin package, so other clients install it through the Plugins page and load its skill provider rather than adding it to their local Skills library list.
- **Simple frontmatter subset** — the bundled parser supports the common YAML shapes used by SKILL.md; complex YAML features are rejected or ignored.
- **Private deployments only** — official DSH profiles do not mount this package.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

Run `pnpm run test -- packages/client/ui-skills-library/tests` for the package tests and `pnpm run build:artifacts` to regenerate `lib/index.js` and `lib/client.js`.

</details>
