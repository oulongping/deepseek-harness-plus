# 上游合并流程

本手册说明如何把上游 `deepseek-harness` 的新 tag 或分支合并进企业私有分支，并保持分叉改动、生成物、品牌名称和校验检查一致。操作前先阅读根 [AGENTS.md](../AGENTS.md) 与 [.gitattributes](../.gitattributes) 中的 `merge=ours` / `merge=brand` 策略。

## 目录

- [1. 前置条件](#1-前置条件)
- [2. 创建企业分支](#2-创建企业分支)
- [3. 本地合并上游](#3-本地合并上游)
- [4. 解决冲突与提交合并](#4-解决冲突与提交合并)
- [5. 重标品牌与对账](#5-重标品牌与对账)
- [6. 复核报告与补生成](#6-复核报告与补生成)
- [7. 校验与提交](#7-校验与提交)
- [8. 禁止操作](#8-禁止操作)
- [9. 故障排查](#9-故障排查)

<a id="1-前置条件"></a>

## 1. 前置条件

合并必须在已安装依赖的普通 clone 中执行。`pnpm install` 的 postinstall 会运行 [setup-git.mjs](tools/setup-git.mjs)，写入 `merge.ours.driver` 和 `merge.brand.driver` 两项本地 git 配置；缺少这两项配置时，`.gitattributes` 里的合并驱动会退化为普通文本合并。`pnpm enterprise:merge` 会在开始前自动调用 setup-git 并复核配置，手工合并时仍需自行确认。

工作区必须干净，并且已安装依赖；同时准备 `auth-service/.env`，因为第 5 节的对账会执行 `pnpm enterprise:deploy:check`，该检查读取这个文件。首次配置时复制 `auth-service/.env.example` 并补齐部署参数。

```sh
git status
pnpm install
node enterprise/tools/setup-git.mjs
git config --get merge.ours.driver
git config --get merge.brand.driver
git fetch upstream --tags
```

两条 `git config --get` 应分别输出 `true` 和 `node enterprise/tools/merge-brand.mjs %O %A %B %L %P`。没有 `upstream` 远程时先添加：

```sh
git remote add upstream https://github.com/deepseek-ai/deepseek-harness.git
```

<a id="2-创建企业分支"></a>

## 2. 创建企业分支

企业分支沿上游版本逐级叠放：新分支从当前企业分支创建，再合并上游对应 tag；不要从上游分支直接切出企业分支，也不要改写已有企业分支的历史。分支命名沿用现有约定，上游 `dsh-v0.3.0-rc.5` 对应企业分支 `enterprise-v0.3.rc5`。在上一版企业分支上运行：

```sh
git switch enterprise-v0.3.rc4
pnpm enterprise:merge dsh-v0.3.0-rc.5
```

`pnpm enterprise:merge` 会校验当前分支属于企业分支、根据 tag 推导目标分支名并创建它；上游 tag 不符合命名规则或需要自定义分支名时使用 `--branch <name>`。也可以手工执行 `git switch -c enterprise-v0.3.rc5` 后直接运行 `pnpm enterprise:merge dsh-v0.3.0-rc.5`，脚本会识别当前已在目标分支并继续。

<a id="3-本地合并上游"></a>

## 3. 本地合并上游

合并由 `pnpm enterprise:merge` 在本地执行，不要在 GitHub 网页上执行合并：网页合并由服务端完成，既不会使用自定义合并驱动，也不会运行 `post-merge` 本地钩子。

脚本在合并前会执行 `git merge --no-ff`，禁止使用 `-X ours` 或 `-X theirs` 整批选择一侧，这会静默丢弃另一侧改动。合并对象优先使用上游 tag；合并上游分支时在合并提交信息中写明 ref 名称，并用 `--branch` 指定目标企业分支。

脚本把上游 ref 和解析后的 commit 记录在当前 clone 的 git 目录中，供冲突解决后的 `--continue` 使用；该记录不会进入工作区。合并提交完成后脚本会自动运行品牌重标和对账，流程见第 5 节。

<a id="4-解决冲突与提交合并"></a>

## 4. 解决冲突与提交合并

冲突分为两类，处理方式不同：

- **普通冲突**：手写上游文件或双方都改写的文件。以上游版本为基准重新应用私有行为，保持私有功能与守卫测试的约定；不要直接覆盖上游新增能力。
- **品牌文件**：`brand-files.json` 的 `merge` 清单中的文件只含品牌改写，`merge=brand` 驱动会取上游版本并重新套用品牌规则。如果这些文件在分叉侧出现了品牌以外的改动，驱动会拒绝自动合并并保留冲突，需要人工处理。
- **受保护文件**：`pnpm-lock.yaml`、`snapshots/`、`apps/*/tests/expected/`、`*.i18n.yaml`、生成的目录与整页双语文档、客户端 slot/api 目录等。双方都修改时 `merge=ours` 自动保留本地副本；但如果上游删除了这些文件，git 会产生修改/删除冲突，需要判断该旧文件是否应删除，否则会留下过期快照或期望输出。

解决后暂存并提交合并提交：

```sh
git add <已解决的文件>
git commit
pnpm enterprise:merge --continue
```

`pre-merge-commit` 钩子会对暂存的 `*.i18n.yaml` 运行翻译配对检查。若上游改动了对应双语文档导致哈希过期，先按提示更新配对并暂存再提交；不要用 `--no-verify` 跳过钩子，第 5 节的对账还会统一重算全部配对记录。

合并提交只包含冲突解决结果，后续对账产物由脚本写入后单独提交，便于下次合并定位。若需要在中途提交对账产物，可用 `--merge <ref>` 指定合并提交，但 `--continue` 默认检查 `HEAD`。

<a id="5-重标品牌与对账"></a>

## 5. 重标品牌与对账

`pnpm enterprise:merge` 在合并提交完成后自动运行对账（对账第一步会执行品牌重标）；手工执行时顺序相同：

```sh
pnpm enterprise:brand
pnpm enterprise:reconcile
```

`pnpm enterprise:brand` 按 [brand-files.json](tools/brand-files.json) 恢复上游文件中被合并还原的发行版名称；输出中的 `missing:` 表示清单里的上游文件已移动或删除，需要人工确认品牌名的新落点；输出 `review` 的文件每次上游合并后都需要复核。`pnpm enterprise:brand -- --check` 同时校验 `merge` 清单均在 `rebrand` 中、`.gitattributes` 为每一项声明了 `merge=brand`，且清单项不在受保护的 `merge=ours` 路径内。

`pnpm enterprise:reconcile` 按顺序执行以下步骤，任意一步失败都会中止并要求修复后重跑：

1. 重新执行品牌重标，处理合并还原的上游名称。
2. 对齐私有包清单的版本号（[sync-private-versions.ts](tools/sync-private-versions.ts)）。
3. 执行 `pnpm install --no-frozen-lockfile`，把上游依赖变化吸收进被 `merge=ours` 保留的 `pnpm-lock.yaml`。
4. 重新生成客户端目录、Cordis 目录与 API 页、配置目录、架构图文档和工具目录。
5. 重写双语配对记录（`verify-translation-pairing --write --all`）。
6. 按合并提交的上游父提交重写 [upstream-surface.json](tools/upstream-surface.json)：上游 tag 直接指向该提交时记录 tag，否则记录 commit id，并同时写入 `upstream` 的 ref 与 commit。
7. 运行 `pnpm enterprise:post-merge` 报告与漂移检查。

<a id="6-复核报告与补生成"></a>

## 6. 复核报告与补生成

`pnpm enterprise:post-merge` 会列出四类信息，需要逐项处理：

- **受保护路径**：git 通过 `merge=ours` 静默保留了本地副本、因而没有显示冲突的上游改动。按报告给出的命令重新生成并复核差异，例如快照用 `pnpm run test:snapshot -u`，桌面期望用 `pnpm --filter @deepseek-ai/dsh-desktop run test -u`，生成目录用对应的 `gen-*` 命令，双语配对用 `verify-translation-pairing --write <pair>`。该清单存在时检查会保持失败，直到完成复核后运行 `pnpm enterprise:post-merge --accept-protected` 记录本次合并提交已复核；记录只写入当前 clone 的 git 目录，新的合并提交需要重新确认。
- **本地裁决路径**：合并时主动保留本地版本的上游改动，确认这不是误丢上游能力。
- **未守卫的生产包**：上游改动了某个包含分叉改动的生产包，但该包没有在 [post-merge.ts](tools/post-merge.ts) 的 `GUARDED_PATCHES` 中登记契约测试或 `GUARD_EXEMPT_PACKAGES` 豁免。必须补充守卫测试或说明豁免原因，再继续。
- **守卫补丁**：上游改动了带私有行为补丁的包时，post-merge 会运行对应契约测试；失败表示私有行为在上游重构后丢失或改变，必须修复源码或测试后再提交。

post-merge 同时把生成物新鲜度、双语配对、工作区约束、README 模型体验契约以及 `pnpm-lock.yaml --frozen-lockfile` 纳入检查。对账完成后若仍停在受保护路径确认，执行：

```sh
pnpm enterprise:post-merge --accept-protected
pnpm enterprise:merge --continue
```

同时检查 `pnpm enterprise:brand` 的 `missing` 与 `review` 输出，并确认本次合并没有让私有代码侵入新的上游路径；如果确实新增或移除了对上游路径的改动，运行 `pnpm exec tsx enterprise/tools/verify-upstream-surface.ts --write --upstream <上游ref>` 更新记录（`reconcile` 已自动执行一次，后续手工改动仍受 pre-commit 钩子约束）。

<a id="7-校验与提交"></a>

## 7. 校验与提交

在提交对账产物前运行与改动面匹配的检查：

```sh
pnpm run typecheck
pnpm run test:docs
```

企业分支推送或发起合并请求后，`.github/workflows/enterprise-merge-gates.yml` 会运行品牌、版本、上游改动面、生成物、双语配对、工作区约束与 README 契约检查；`enterprise:deploy:check` 只有在仓库提供 `auth-service/.env` 时执行。涉及运行时行为或打包路径时，再按 [dsh-pre-push-checks](../.agents/skills/dsh-pre-push-checks/SKILL.md) 运行对应的行为测试、快照测试或构建检查。最后单独提交对账产物：

```sh
git add -A
git commit -m "build(enterprise): reconcile <上游tag> merge artifacts"
```

推送前确认没有修改 `master` 镜像分支，也没有把私有提交推向上游仓库；推送企业分支后按内部流程发起合并请求。标签与发布流程沿用现有发布说明。

<a id="8-禁止操作"></a>

## 8. 禁止操作

- 禁止在 GitHub 网页执行上游合并：服务端没有自定义合并驱动，也不会运行 `pnpm enterprise:post-merge`。
- 禁止 `git merge -X ours`、`-X theirs` 或手工整文件覆盖方案。
- 禁止从非企业分支（如 `master` 或分离 HEAD）启动合并脚本。
- 禁止 rebase 已合并的上游 tag 或改写企业分支历史；上游合并只使用 merge。
- 禁止手改生成目录、整页生成文档和 `*.i18n.yaml`；改生成器或运行对账命令。
- 禁止用 `--no-verify` 跳过 `pre-commit`、`pre-merge-commit`、`post-merge` 钩子。
- 禁止未处理受保护路径复核就直接提交对账产物，或把私有提交推到 `master`。

<a id="9-故障排查"></a>

## 9. 故障排查

| 现象 | 处理 |
|---|---|
| 合并时受保护文件出现大量普通文本冲突 | 当前 clone 缺少合并驱动配置；先运行 `node enterprise/tools/setup-git.mjs`，确认两项 `git config --get` 输出正确后重新合并 |
| 品牌文件出现冲突而非自动合并 | 该文件在分叉侧增加了品牌以外的改动；按普通冲突手工解决，并确认 `brand-files.json` 与 `.gitattributes` 的分类 |
| `enterprise:post-merge` 报部署行过期 | 检查 `auth-service/.env` 是否存在且参数完整，运行 `pnpm enterprise:deploy` 后重新对账 |
| `enterprise:post-merge` 报受保护路径未复核 | 按报告重新生成并复核差异，然后运行 `pnpm enterprise:post-merge --accept-protected` |
| `enterprise:post-merge` 报未守卫的生产包 | 在 `post-merge.ts` 中为该包添加 `GUARDED_PATCHES` 契约测试，或在 `GUARD_EXEMPT_PACKAGES` 写明生成物豁免原因 |
| `enterprise:post-merge` 报品牌名未恢复 | 运行 `pnpm enterprise:brand` 并复核 `missing` / `review` 输出 |
| `verify-upstream-surface` 报未记录或过期路径 | 复核改动归属后运行 `pnpm exec tsx enterprise/tools/verify-upstream-surface.ts --write` |
| 守卫补丁测试失败 | 上游重构改变了私有补丁依赖的实现；修复对应包源码并同步更新守卫测试，再重新运行 `pnpm enterprise:post-merge` |
| 合并提交前 `pre-merge-commit` 报翻译配对过期 | 按提示更新对应双语文件并运行 `verify-translation-pairing --write <pair>`，暂存后重新提交 |
| `enterprise:merge --continue` 报不是目标合并 | 确认已完成冲突解决并提交 merge commit，且第二个父提交与记录的上游 commit 一致 |
