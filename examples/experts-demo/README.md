# Complete Expert Demo

English | [中文](README.zh.md)

This directory contains standalone **Experts.Skills.MCP** demo data for exercising the full expert capability set without changing client code or adding built-in experts back.

## Contents

| File | Purpose |
|---|---|
| `experts/index.json` | Expert discovery source with the Weekly Report Coach and Weekly Report Team experts, covering persona, skill binding, MCP binding, tool switches, default permission, default model, starter prompts, knowledge notes, version/author/tags, and expert team |
| `skills-index.json` | Skill discovery index pointing at `skills/weekly-report/SKILL.md` |
| `skills/weekly-report/SKILL.md` | Example Weekly Report skill |
| `mcp/index.json` | MCP template discovery source providing the credential-free `memory` template, whose name matches the experts' `mcpServers: ["memory"]` binding |

## Usage

### 1. Start a local static server

Run from the repository root:

```sh
python3 -m http.server 8765 --directory examples/experts-demo
```

Keep the terminal running. These URLs become available:

- `http://localhost:8765/skills-index.json`
- `http://localhost:8765/mcp/index.json`
- `http://localhost:8765/experts/index.json`

### 2. Install the example skill

Open **Experts.Skills.MCP** in the left Sidebar, switch to **Skills** → **Discover**, add `http://localhost:8765/skills-index.json` as a discovery source, refresh, and install `weekly-report`.

### 3. Add the example MCP server (optional)

Switch to **MCP** → **Discovery sources**, add `http://localhost:8765/mcp/index.json`, refresh, then click **Add** on the `memory` template and confirm the local command `npx -y @modelcontextprotocol/server-memory` in the dialog before saving.

> `memory` is the MCP server name bound by the example expert. Without it the expert still installs and chats normally, but no such MCP server is mounted.

### 4. Add the example experts

Switch to **Experts** → **Discovery sources** and add `http://localhost:8765/experts/index.json`:

1. Add **Weekly Report Coach** first.
2. To try the expert team, add **Weekly Report Team** afterwards; it references `discovered-weekly-report-coach`, the record id created for the coach above.

### 5. Try the capabilities

- Click a starter prompt on the Weekly Report Coach card, or click **Chat with expert**.
- The new session applies the default **Workspace write** permission and default model (`deepseek` / `deepseek-chat`; if your deployment lacks that model, edit the expert and clear the default model).
- Type `/weekly-report` in the conversation to load the bound skill, or let the model follow its weekly-report workflow.
- The expert preset mounts the `memory` MCP server when installed, and terminal, subagent, and schedule tools are disabled according to `tools`.
- Edit **Weekly Report Coach** (a custom expert) from its card to inspect the full configuration, or submit it to the enterprise market to exercise `EXPERT_APP` packaging and distribution.

## Preset discovery sources in the profile

The Desktop installer bundle's `apps/desktop-private-auth/cordis.patch.yml` already presets these three demo discovery sources, so no manual add step is needed after installation. To adjust the addresses for one machine or profile, override the `skills-library` `config` in that profile's `cordis.patch.yml` (the default Desktop profile is `$DSH_HOME/profiles/desktop/cordis.patch.yml`, usually `~/.dsh-plus/profiles/desktop/cordis.patch.yml` on this machine); a patch replaces the whole `config`, so keep all three keys:

```yaml
- id: skills-library
  config:
    sources:
      - http://localhost:8765/skills-index.json
    expertSources:
      - http://localhost:8765/experts/index.json
    mcpSources:
      - http://localhost:8765/mcp/index.json
```

After saving and restarting the client (or reloading the composition), all three sources appear in the matching **Discovery sources** lists labeled **Configured by file**, with no manual add step. When packaging Desktop, you can also set `DSH_DESKTOP_SKILLS_SOURCES`, `DSH_DESKTOP_EXPERT_SOURCES`, and `DSH_DESKTOP_MCP_SOURCES` (comma-separated addresses) in `apps/desktop/.env.shared` (or the platform `.env.macos` / `.env.windows`) to change the bundled default addresses; leaving them unset keeps the built-in example addresses.

## Customization

- Edit `skills`, `mcpServers`, `tools`, `permission`, `model`, `starters`, `knowledge`, and other fields in `experts/index.json`, then refresh the discovery source to see updates.
- Bound skill names must match installed skills in the local Skills library, and bound MCP names must match MCP server names in the local profile; missing names are skipped.
- The default model matches common DeepSeek deployments; use a model available in your own model list.
