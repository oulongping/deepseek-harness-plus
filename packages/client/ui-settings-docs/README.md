---
description: "Product documentation settings page: the bundled official documentation site, readable offline in the Web and Desktop clients."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-settings-docs

English | [中文](README.zh.md)

## Summary

Settings adds **Product docs**, which embeds the official documentation site bundled with the client. The page is a full-height frame over `/docs/guide/quickstart`, with an **Open in browser** action that opens the current documentation page in a separate browser tab; the embedded site keeps its own guide, development, reference, search, code groups, diagrams, images, and theme. Everything is served from the application's static assets, so it works without public network access and without a signed-in Host.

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

Open Settings and choose **Product docs**. The page opens the bundled Chinese documentation at its quickstart entry; use the site's own navigation for the guide, development, and reference modules, or choose **Open in browser** to read the current page in a larger browser window. No configuration is required. The documentation is built from this repository's `docs/` tree and shipped in the client package.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation details — click to expand</summary>

The Host half is an empty `apply`, present so the package holds a Loader row for the browser half. The browser half registers a `settings.section` entry with id `product-docs`, order 40, and its `settings.section.icon`, and renders `DocsSection`. The component resolves `docs/guide/quickstart` against `document.baseURI`, so the Web deployment serves `/docs/...` and the Desktop application serves `dsh-app://app/docs/...`. The frame fills the settings content area; the documentation site supplies its own navigation and search. **Open in browser** reads the frame's current page and opens it in a new tab; a Desktop frame runs on `dsh-app://app/`, so the action rebuilds the URL on the owned Host HTTP origin (`__DSH_TRANSPORT__.streamBaseUrl`), which serves the same bundled documentation.

The documentation build is generated rather than committed: `scripts/build-web-docs.ts` builds the VitePress site with `DOCS_BASE=/docs/` and Chinese only, then copies the output into `apps/web/public/docs`. The Web frontend build copies it into `dist/docs`, and the Desktop shell serves that dist locally. Both static servers resolve the documentation's clean URLs and directory indexes.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [ui-settings](../ui-settings/README.md) — the settings sections and their slots.
- [ui-settings-general](../ui-settings-general/README.md) — the settings shell that renders each section.
- [website](../../../website/AGENTS.md) — the documentation site and its projection.

<a id="model-experience"></a>
## Model Experience

None, as the page only renders documentation already present in the application bundle.

#### KV Cache effect

None; the package sends no model request.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **Chinese documentation only** — the bundled build omits the English locale to keep the package smaller. Add the locale back in the documentation build when English is required.
- **External links need network access** — repository, package-registry, and other external links inside the documentation still resolve outside the application.
- **Browser handoff needs the running Host** — a browser tab opened from the Desktop client loads the bundled documentation from the owned Host, so it stops working when the client exits.
- **Bundled at build time** — documentation changes appear only after rebuilding the Web/Desktop artifacts; the generated `apps/web/public/docs` tree is not committed.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

Run `pnpm run build:web-docs` to regenerate the embedded documentation; the script skips the VitePress rebuild when the documentation sources are unchanged.

</details>
