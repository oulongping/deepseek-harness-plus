# DeepSeek Harness Plus (Enterprise Edition)

English | [中文](README.md)

DeepSeek Harness Plus is an enterprise private-deployment distribution of [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness). It keeps the upstream **everything-is-a-plugin** architecture and the [Cordis](https://github.com/cordiverse/cordis)-driven plugin system, and adds private authentication, an enterprise management console, enterprise policy and quotas, a private plugin market, client update channels, and desktop-client packaging.

## Enterprise edition capabilities

- **Private authentication and management service**: `auth-service/` provides an OpenID Connect authorization server, account-to-DSH-instance binding, departments, roles, and SCIM, audit logs, usage and quotas, a model gateway, private plugin-market review, and client update publication, together with a Vue management console.
- **Host enterprise auth plugin**: `packages/account/enterprise-auth/` completes OIDC sign-in inside the DSH Host, keeps sessions Host-side behind owner Peer authorization, and writes the access token for the model gateway.
- **Enterprise settings and plugin market**: `packages/client/ui-settings-enterprise/` adds Account and device, Enterprise policy, Usage and allowance, Updates, and Diagnostics settings pages, and installs, updates, or manages enterprise plugins under Plugins → Enterprise market according to deployment policy.
- **Enterprise skills library**: `packages/client/ui-skills-library/` adds a Skills library panel to the left Sidebar for uploading, link and index installation, and submits installed skills to the enterprise market for review and distribution.
- **Private Web and Desktop composition**: `apps/web-private-bundle/` and `apps/desktop-private-auth/` are generated from deployment configuration by `pnpm enterprise deploy`; `apps/desktop/` provides the Electron desktop client, and `apps/desktop-publisher/` publishes client releases and staged rollouts.
- **Enterprise maintenance tooling**: `enterprise/tools/` generates and checks deployment rows, reapplies distribution branding, and reports upstream merge and fork-surface drift.

Documentation:

- Full deployment guide: [auth-service/DEPLOYMENT.md](auth-service/DEPLOYMENT.md)
- Upstream merge procedure: [enterprise/MERGE.md](enterprise/MERGE.md)
- Authentication service: [auth-service/README.md](auth-service/README.md)
- Desktop client and packaging: [apps/desktop/README.md](apps/desktop/README.md)
- Enterprise settings and plugin market: [packages/client/ui-settings-enterprise/README.md](packages/client/ui-settings-enterprise/README.md)
- Enterprise auth contract: [docs/subsystems/enterprise-auth.md](docs/subsystems/enterprise-auth.md)
- Upstream framework documentation: [https://deepseek-harness.github.io/deepseek-harness/](https://deepseek-harness.github.io/deepseek-harness/)

## Developer preview

DeepSeek Harness Plus builds on the upstream DeepSeek Harness, which is in _developer preview_ and iterating rapidly. **THERE WILL BE COMPATIBILITY-BREAKING CHANGES.**

Review the [safety notice](SAFETY.md) before running the project.

<a id="run"></a>

<a id="run-from-source"></a>

<a id="quick-start"></a>

## Quick start

The steps below chain the enterprise services, DSH Web, and the Desktop client for a local development deployment; the full parameters, callback allowlists, production checklist, and troubleshooting live in the [deployment guide](auth-service/DEPLOYMENT.md).

### Start the authentication service and management console

```sh
cd auth-service
cp .env.example .env
docker compose up --build
```

The authentication service listens on `http://localhost:8080` and the management console listens on `http://localhost:5173` by default. After first startup, create a user in the management console, bind the DSH instance, and write the subject UUID and instance identifier into `auth-service/.env`.

### Generate deployment configuration and start DSH Web

```sh
pnpm install
pnpm enterprise deploy
pnpm run build:artifacts
pnpm run start:web
```

`pnpm enterprise deploy` generates the deployment rows of the private Web and Desktop bundles from `auth-service/.env`. Open `http://localhost:3080/` in a browser to complete enterprise sign-in; the authentication service and DSH Web must share one site name (for example, both use `localhost` and do not mix in `127.0.0.1`), or the OIDC callback returns 403. During development, `pnpm run dev:web` rebuilds browser bundles as source changes.

### Package the desktop client

```sh
pnpm run package:desktop:mac:arm64:unsigned
```

On Windows use `pnpm run package:desktop:win:x64:unsigned` (run `--check` first). Packaging requires `pnpm enterprise deploy` and `pnpm run build:artifacts` first; update feeds, signing, and version upgrades are covered in the [deployment guide](auth-service/DEPLOYMENT.md) and the [Desktop reference](apps/desktop/README.md).

## Community and support

- Submit feedback or bug reports for upstream DeepSeek Harness through [GitHub Discussions](https://github.com/deepseek-ai/deepseek-harness/discussions).
- Add the [`dsh-plugin`](https://github.com/topics/dsh-plugin) topic to your plugin repository for discoverability.
- Join <a href="https://discord.gg/4MrtZUhpxg">DeepSeek Harness Discord community</a>.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Development

Start with the [development guide](docs/development.md) and [architecture documentation](docs/architecture.md).

`pnpm run dev:web` builds, serves, and rebuilds client bundles on source edits in one terminal, and `make help` lists the matching Make targets for Web and Desktop; the guide's application commands section owns the full table.

Enterprise deployment commands: `pnpm enterprise deploy` generates private bundle deployment rows from `auth-service/.env`, `pnpm enterprise deploy:check` reports stale rows, `pnpm enterprise surface` checks the recorded fork surface, and `pnpm enterprise brand` restores distribution branding after an upstream merge. After merging an upstream tag, `pnpm enterprise reconcile` refreshes the lockfile, generated catalogs and documents, bilingual pairing records, and the fork surface record, then runs the `pnpm enterprise post-merge` review report and drift gates; `pnpm install` configures the `merge=ours` and brand merge drivers automatically.

For agents, follow [AGENTS.md](AGENTS.md).

## Citation

```bibtex
@misc{deepseek-harness2026,
  title={DeepSeek Harness: Everything is a Plugin},
  author={DeepSeek-AI},
  year={2026},
  publisher={GitHub},
  howpublished={\url{https://github.com/deepseek-ai/deepseek-harness}},
}
```

## License

[MIT](LICENSE)

Third-party dependencies and their licenses are disclosed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
