# Plugin compatibility check

English | [中文](README.zh.md)

A local DSH plugin with a left sidebar entry for inspecting and triggering the daily **Plugin compatibility check** audit.

## What it does

The **Plugin compatibility check** sidebar entry opens a main panel that shows:

- The status, next run, schedule, and destination of the automation task named `插件兼容检查`;
- The latest trigger record and a link to open the check session;
- Every installed non-official and self-made plugin in the current profile, including disabled ones, with version and enabled state;
- The read-only audit steps used when a new DSH release is available.

**Run check now** calls DSH `schedule.run` to deliver the task instruction to the dedicated check session. A successful trigger means the request was delivered, not that the audit has finished; the actual result is the reply in the check session. **Automation tasks** opens the built-in task manager.

While the Host reports a delivery cooldown, **Run check now** is disabled and the page shows when it can run again. The next run uses the later of the scheduled time and `deliveryFloorEndsAt`. In English, the page name is localized while the task card keeps the stored task title verbatim, so it can be matched against the Automation tasks page.

## Plugins in scope

The page reads `listBundles` from the plugin manager and keeps bundles with `installed: true` and `official` not `true`. A bundle is grouped as **Self-made / local** when its name starts with `@local/` or `@deepseek-ai/` (for example, workspace packages in this checkout), or when its `source` starts with `link:` or `file:`. All others are grouped as **Third-party, non-official**. The list is read live, so newly installed, disabled, or updated plugins appear when the page opens or **Refresh** is selected. Selecting a plugin row opens its built-in plugin details, falling back to the Plugins list when details are unavailable.

## Daily task

The plugin does not create, pause, or edit tasks; it reads and triggers them. The task in the current profile is configured as:

- Title: `插件兼容检查`
- Rule: `DTSTART;TZID=Asia/Shanghai:20261225T100000`, `RRULE:FREQ=DAILY` (daily at 10:00 in Asia/Shanghai)
- Target: `new_once`, which creates one dedicated session on the first delivery and reuses it.

The instruction performs a read-only audit. It reads the running DSH version and checks official release channels first. Only when a newer release exists does it read that release's upgrade guide, then assess every installed non-official and self-made plugin against both its compatibility declaration and the APIs it actually uses. The report lists affected files and symbols, reasons, concrete changes, and verification steps. With no new release it reports only one line. It never upgrades DSH or edits plugin code. If the task is deleted or renamed, the page reports it as missing; recreate a task with the same title on the **Automation tasks** page.

## Data and permissions

- Uses existing Client services only: `slots`, `locale`, `layout`, `uiWorkspace`, `remote`, `remote:schedule`, and `remote:pluginManager`.
- Reads the task catalog and plugin inventory; it calls `schedule.run` once only when the user selects **Run check now**.
- No Host service, extra HTTP endpoint, third-party script, or extra runtime dependency is added. Scheduled execution uses the DSH Agent with its existing model and tools, which may incur model calls.
- Delivery requires the Host to be running. After a restart, a recurring task delivers only the latest missed occurrence.

## Known limitations

- The plugin finds its task by the exact title `插件兼容检查` and prefers an active task when several share the title.
- The latest trigger record confirms inbox delivery, not that the audit succeeded or finished.
- The page does not aggregate report bodies; history remains in the check session.
- Self-made detection relies on package name and install source and cannot establish authorship for every registry package.

## Verification and development

This directory is a directly loaded local bundle with no build step. DSH loads changed files on the next profile recomposition or Client HMR; re-enabling the plugin row also triggers recomposition.

Executed: `node --check client.js`, `node --check index.js`, manifest and locale JSON validation, SVG parsing, and live checks in the running DSH Web page for slot registration, task and plugin data, Chinese and English, light and dark themes, paused and resumed states, and 760/500/390 px viewports. **Run check now** was not clicked, so no immediate model audit was started; its trigger binding and arguments were checked, and a missing-id probe confirmed the non-mutating error result.

Installed version: `1.0.0`. `engines.dsh`: `^0.4.0-alpha.1`.
