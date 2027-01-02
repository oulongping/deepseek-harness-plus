# 上游合并流程

本手册说明如何把上游 `deepseek-harness` 的新 tag 或分支合并进企业私有分支，并保持分叉改动、生成物、品牌名称和校验检查一致。操作前先阅读根 [AGENTS.md](../AGENTS.md) 与 [.gitattributes](../.gitattributes) 中的 `merge=ours` / `merge=brand` / `merge=generated-region` 策略。

> 注意：`.gitattributes` 的无斜杠模式（例如 `README.md`）在 git 中会匹配任意层级的同名文件，必须写成带前导 `/` 的根锚定模式；`pnpm enterprise policy` 会拒绝无斜杠且非 `*.` 后缀的 `merge=ours` 模式。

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
- [10. 合并策略维护](#10-合并策略维护)

<a id="1-前置条件"></a>

## 1. 前置条件

合并必须在已安装依赖的普通 clone 中执行。`pnpm install` 的 postinstall 会运行 [setup-git.mjs](tools/setup-git.mjs)，写入 `merge.ours.driver`、`merge.brand.driver`、`merge.generated-region.driver` 三项本地 git 配置，并开启 `rerere.enabled`、`rerere.autoupdate` 与 `merge.conflictStyle=zdiff3`；缺少驱动配置时，`.gitattributes` 里的合并驱动会退化为普通文本合并。`pnpm enterprise merge` 会在开始前自动调用 setup-git 并复核配置，手工合并时仍需自行确认。

工作区必须干净，并且已安装依赖；同时准备 `auth-service/.env`，因为第 5 节的对账会执行 `pnpm enterprise deploy:check`，该检查读取这个文件。首次配置时复制 `auth-service/.env.example` 并补齐部署参数。浅克隆必须补齐上游 tag（`git fetch upstream --tags --unshallow`），否则品牌基线校验和上游改动面检查无法解析记录的 base tag。

```sh
git status
pnpm install
node enterprise/tools/setup-git.mjs
git config --get merge.ours.driver
git config --get merge.brand.driver
git config --get merge.generated-region.driver
git config --get rerere.enabled
git fetch upstream --tags
pnpm enterprise policy
```

三条 `git config --get` 应分别输出 `true`、`node enterprise/tools/merge-brand.mjs %O %A %B %L %P` 和 `node enterprise/tools/merge-generated-region.mjs %O %A %B %L %P`，`rerere.enabled` 应为 `true`。`pnpm enterprise policy` 校验 `.gitattributes`、`brand-files.json`、生成区域清单与共享受保护规则一致，并确认驱动配置存在。没有 `upstream` 远程时先添加：

```sh
git remote add upstream https://github.com/deepseek-ai/deepseek-harness.git
```

<a id="2-创建企业分支"></a>

## 2. 创建企业分支

企业分支沿上游版本逐级叠放：新分支从**最新**企业分支创建，再合并上游对应 tag；不要从上游分支直接切出企业分支，不要从旧企业分支（例如 `enterprise` 或已被后继分支超越的 `enterprise-v*`）创建新分支，也不要改写已有企业分支的历史。脚本会检查当前分支是否被其他企业分支严格超越，以及是否包含 surface 记录的上游基线，不满足时拒绝开始合并。分支命名沿用现有约定，上游 `dsh-v0.3.0-rc.5` 对应企业分支 `enterprise-v0.3.rc5`，alpha/beta 候选同样推导（`dsh-v0.4.0-alpha.1` 对应 `enterprise-v0.4.alpha1`）；`x.y.0` 之外的候选版本保留 patch 位（`dsh-v0.3.1-rc.1` 对应 `enterprise-v0.3.1.rc1`）以免重名。同一时期出现多个新 tag 时按上游发布顺序逐个合并（例如先合 `dsh-v0.4.0-rc.2` 到 `enterprise-v0.4.rc2`，再从该分支合并 `dsh-v0.4.1-alpha.1` 到 `enterprise-v0.4.1.alpha1`），不要跳过中间 tag。在上一版企业分支上运行：

```sh
git switch enterprise-v0.3.rc4
pnpm enterprise merge dsh-v0.3.0-rc.5
```

`pnpm enterprise merge` 会校验当前分支属于企业分支且是最新分支、surface 记录带有可解析的 `upstream.ref` 基线、目标分支在本地和 `origin` 都不存在，并根据 tag 推导目标分支名并创建它；上游 tag 不符合命名规则或需要自定义分支名时使用 `--branch <name>`。也可以手工执行 `git switch -c enterprise-v0.3.rc5` 后直接运行 `pnpm enterprise merge dsh-v0.3.0-rc.5`，脚本会识别当前已在目标分支并继续。合并对象只接受 `dsh-v*` release tag 或 `release/dsh-x.y.z` 分支；禁止把上游 `master` 作为合并对象：它带有 release-sync merge 和无关历史，脚本会直接拒绝。

开始前可以先用 `--dry-run` 预演，不会切换分支或写工作区，只输出预计冲突文件、受保护路径和需要运行的守卫包：

```sh
pnpm enterprise merge dsh-v0.3.0-rc.5 --dry-run
```

<a id="3-本地合并上游"></a>

## 3. 本地合并上游

合并由 `pnpm enterprise merge` 在本地执行，不要在 GitHub 网页上执行合并：网页合并由服务端完成，既不会使用自定义合并驱动，也不会运行 `post-merge` 本地钩子。

脚本在合并前会执行 `git merge --no-ff`，并在合并提交信息中写入 `Merge upstream <ref> into <branch>`；禁止使用 `-X ours` 或 `-X theirs` 整批选择一侧，这会静默丢弃另一侧改动。合并对象优先使用上游 release tag；合并上游 release 分支时用 `--branch` 指定目标企业分支，并在合并前确认该分支不包含 `master` 的 release-sync 提交。

脚本把上游 ref 和解析后的 commit 记录在当前 clone 的 git 目录中，供冲突解决后的 `--continue` 使用；该记录不会进入工作区，换 clone 或记录丢失时 `--continue` 会从最近一次 first-parent 合并提交的 `Merge upstream <ref> into <branch>` 信息与第二父提交恢复状态。合并提交完成后脚本会自动运行品牌重标和对账，流程见第 5 节。`rerere` 会复用此前冲突的裁决结果，但仍需逐项确认自动应用的结果。

<a id="4-解决冲突与提交合并"></a>

## 4. 解决冲突与提交合并

冲突分为四类，处理方式不同：

- **普通冲突**：手写上游文件或双方都改写的文件。以上游版本为基准重新应用私有行为，保持私有功能与守卫测试的约定；不要直接覆盖上游新增能力。
- **生成区域文档**：`docs/subsystems/tools.md` 与 `docs/subsystems/tools.zh.md` 的私有改动只位于 `<!-- BEGIN GENERATED cordis-surface -->` 标记内，由 `merge=generated-region` 驱动在分叉副本于标记外与 base 一致时直接取上游版本，随后由 `reconcile` 的 `gen-cordis-catalog` 重新生成区域；如果分叉在标记外改了正文，驱动会拒绝并保留冲突，需要人工合并正文。
- **品牌文件**：`brand-files.json` 的 `merge` 清单中的文件只含品牌改写，`merge=brand` 驱动会取上游版本并重新套用品牌规则。如果这些文件在分叉侧出现了品牌以外的改动，驱动会拒绝自动合并并保留冲突，需要人工处理。`rebrand` 与 `review` 清单只能收录受保护树之外的文件；落在 `merge=ours` 树内的文件由受保护路径复核负责，`pnpm enterprise policy` 会拒绝这种重叠。上游新增文件若引入未加 Plus 的 `DeepSeek Harness`，`post-merge` 会失败；确认该文件保留上游名称时把它写入 `keepUpstreamName`，需要品牌化则加入 `rebrand`/`merge` 规则。上游删除 `merge=brand` 清单中的文件时会留下修改/删除冲突（`UD`）；确认该文件没有仍需保留的私有内容后执行 `git rm`，并从 `brand-files.json` 的 `rebrand` 与 `merge` 清单及 `.gitattributes` 中同步移除对应条目。
- **受保护文件**：根 `/pnpm-lock.yaml`、根 `/README.md`、`snapshots/`、`apps/*/tests/expected/`、`*.i18n.yaml`、生成的目录与整页双语文档、客户端 slot/api 目录、生成的插件包参考 `packages/preset/agent-preset/skills/dsh-doc/references/packages.md`、根 `/tsconfig.base.json` 等，只在双方都修改时由 `merge=ours` 自动保留本地副本。嵌套包 README（如 `packages/*/README.md`、`apps/desktop/README.md`）不在 `merge=ours` 范围内，它们属于手改上游文件，按普通三方合并处理。若上游删除了受保护文件，git 会产生修改/删除冲突，需要判断该旧文件是否应删除，否则会留下过期快照或期望输出。`README.zh.md` 已被本分叉删除，上游修改它时会稳定出现修改/删除冲突，直接保持删除（`git rm README.zh.md`）即可。

解决后暂存并提交合并提交：

```sh
git add <已解决的文件>
git commit
pnpm enterprise merge --continue
```

`pre-merge-commit` 钩子会对暂存的 `*.i18n.yaml` 运行翻译配对检查。若上游改动了对应双语文档导致哈希过期，先按提示更新配对并暂存再提交；不要用 `--no-verify` 跳过钩子，第 5 节的对账还会统一重算全部配对记录。

合并提交只包含冲突解决结果，后续对账产物由脚本写入后单独提交，便于下次合并定位。若已经提交了对账产物，`--continue` 会从 `HEAD` 沿 first-parent 找到第二父提交匹配的合并提交，也可以用 `--merge <ref>` 显式指定合并提交或其对账提交。

<a id="5-重标品牌与对账"></a>

## 5. 重标品牌与对账

`pnpm enterprise merge` 在合并提交完成后自动运行对账（对账第一步会执行品牌重标）；手工执行时顺序相同：

```sh
pnpm enterprise brand
pnpm enterprise reconcile
```

`pnpm enterprise brand` 按 [brand-files.json](tools/brand-files.json) 恢复上游文件中被合并还原的发行版名称；输出中的 `missing:` 表示清单里的上游文件已移动或删除，需要人工确认品牌名的新落点；输出 `drift:` 表示 `rebrand` 清单文件（除显式 `mixed` 文件外）的分叉副本不再等于“上游 base 版本 + 品牌规则”，需要人工确认是否混入了非品牌改动；输出 `mixed-brand-only:` 表示 `mixed` 清单文件其实能被当前品牌规则精确复现，应迁入 `merge` 清单并声明 `merge=brand`；输出 `review` 的文件每次上游合并后都需要复核。`pnpm enterprise brand --check` 同时校验 `merge` 清单均在 `rebrand` 中、`.gitattributes` 为每一项声明了 `merge=brand`、清单项不在受保护的 `merge=ours` 路径内，并校验分叉副本与记录的 base tag 一致。

`pnpm enterprise reconcile` 按顺序执行以下步骤，任意一步失败都会中止并要求修复后重跑：

1. 重新执行品牌重标，处理合并还原的上游名称。
2. 对齐私有包清单的版本号（[sync-private-versions.ts](tools/sync-private-versions.ts)）。
3. 执行 `pnpm install --no-frozen-lockfile`，把上游依赖变化吸收进被 `merge=ours` 保留的 `pnpm-lock.yaml`。
4. 重新生成 tsconfig 包别名、客户端目录、Cordis 目录与 API 页、配置目录、插件包参考、架构图文档和工具目录；`gen-doc-graphs` 只重写英文文档，上游新增服务时还要同步更新 `docs/capability-seams.zh.md` 的 flowchart 节点、连线和表格行，否则下一步双语配对校验会因结构不一致中止。
5. 运行 [sync-translation-pairing.ts](tools/sync-translation-pairing.ts) 检查双语配对：只有英文和中文在本次合并中变化一致（都改动或都未改动）的 pair 才会自动重录哈希；如果合并后只有一侧变化，脚本会列出该 pair 并阻塞，必须先补齐另一侧语言再重跑，避免 `--write --all` 把未翻译的旧内容直接确认通过。
6. 按合并提交的上游父提交重写 [upstream-surface.json](tools/upstream-surface.json)：上游 tag 直接指向该提交时记录 tag 并把 `base` 设为该 tag；未打 tag 的 `release/dsh-x.y.z` 分支则把解析后的 commit 写入 `upstream.commit` 并作为不可变的 `base`（`upstream.ref` 同时保留），避免上游分支前进后基线漂移。该文件是机器记录，已从仓库引用门禁的 commit hash 检查中排除。surface 只记录手工补丁路径；品牌清单文件和 `merge=ours` 受保护生成树由各自清单与门禁负责，不再进入 surface 条目。扫描范围覆盖整棵工作树相对基线 tag 的差异，包括分叉新增的根文件（例如 `README.en.md`）和新增顶层目录：新增顶层目录必须登记到 `PRIVATE_TREES`，新增 workspace 包目录必须登记到 `PRIVATE_ROOTS`，否则校验失败；新增或变化的手改文件条目在写入前必须在 `reasons` 中补充原因，否则 `--write` 拒绝落盘。需要按上游近期修改频率排列手改冲突热区时运行 `pnpm enterprise surface --hot`（默认统计基线最近 300 个上游非合并提交，可用 `--hot-commits <n>` 调整，同时给出按包分组的聚合、分叉改动行数与守卫状态）。
7. 运行 `pnpm enterprise post-merge` 报告与漂移检查（包含 `tsconfig.base.json` 非生成区漂移检查、全量未守卫生产包检查、仓库引用检查和守卫快照定向回放）。

<a id="6-复核报告与补生成"></a>

## 6. 复核报告与补生成

`pnpm enterprise post-merge` 会列出以下信息，需要逐项处理：

- **受保护路径（人工复核）**：`PROTECTED_GROUPS` 中 `verification: 'review'` 的组（根 README、品牌图标、`snapshots/`、桌面/Web expected 等）在 `merge=ours` 静默保留本地副本时，会进入人工复核清单，并打印与上游父提交相比的增删行数以及该路径相对合并前副本的处置状态（`regenerated` 或 `kept`）；按组内命令重新生成并复核差异（快照、桌面期望和 Web 期望可先运行 `pnpm enterprise protected:refresh`，可用 `--dry-run` 先看命令）。刷新录制快照前必须先运行 `pnpm run build:artifacts`，再运行 `pnpm run test:snapshot:refresh`（`DSH_SNAPSHOT=refresh`）；`pnpm run test:snapshot -u` 只是回放，不会写回期望，而且 SDK 快照会优先启动已构建的 `apps/cli/lib/bin.js`，旧 `lib/` 会把合并前的行为写进期望。`snapshots/web/` 下的 Web e2e 期望不属于 `test:snapshot` 的写回范围，需通过所属 Web 测试刷新（如 `DSH_SNAPSHOT=refresh pnpm exec vitest run --config vitest.web.config.ts apps/web/tests/lifecycle-chrome.e2e.ts`，或 `pnpm run test:web:refresh`）。上游新增的受保护文件只有携带未加 Plus 的 `DeepSeek Harness` 时才进入人工复核清单，其余作为提示信息输出。该清单存在时检查保持失败，直到复核后运行 `pnpm enterprise post-merge --accept-protected`，把复核记录写入 `enterprise/merge-reviews/<merge-sha>.json` 并随对账产物一起提交；记录包含合并提交、上游 ref/commit、人工复核路径、每个路径合并后内容的 SHA-256 摘要，以及每条 held 路径的 `regenerated`/`kept` 处置。对于 `snapshots/`、桌面/Web expected 这类 `reviewMode: 'regenerate'` 的组，`kept` 路径必须通过 `--keep <path>=<reason>` 提供未重新生成的理由，否则 `--accept-protected` 拒绝落盘，CI 也会校验已有记录中的 kept 路径理由；后续文件内容变化或记录被改写都会让记录失效，CI 会对最近一次 first-parent 合并校验该记录。
- **受保护路径（门禁自动验证）**：`verification: 'gate'` 的组（根 lockfile、`*.i18n.yaml`、生成的 catalog、整页生成文档、生成的插件包参考、根 `tsconfig.base.json`）由 `pnpm install --frozen-lockfile`、配对校验和对应 `gen-* --check` 门禁证明新鲜度，报告只做汇总提示，不进入人工复核清单。
- **本地裁决路径**：上游与分叉都改动、合并后仍与上游不同的文件（已排除品牌驱动文件和受保护路径）；逐项确认上游改动没有被误丢。若上游改动只是更新了 `package.json` 的 `version` 且合并副本带有上游版本，报告会单独列为已自动验证，不进入人工复核清单。
- **未守卫的生产包**：上游改动了某个包含分叉改动的生产包，或分叉当前存在任何没有守卫的生产包，而该包没有在 [merge-policy.ts](tools/merge-policy.ts) 的 `GUARDED_PATCHES` 中登记契约测试或 `GUARD_EXEMPT_PACKAGES` 豁免。必须补充守卫测试或说明豁免原因，再继续；`pnpm enterprise guards` 在 CI 中也会先做同样的全量静态检查。
- **守卫补丁**：post-merge 会运行全部 `GUARDED_PATCHES` 契约测试（不再只筛选本次上游直接改动的包），避免共享依赖重构间接破坏私有补丁；失败表示私有行为在上游重构后丢失或改变，必须修复源码或测试后再提交。
- **守卫快照**：`GUARDED_PATCHES` 条目的 `snapshots` 登记受私有 API 影响的录制快照场景（当前 `packages/core/tools/` 映射到 `cordis-inspect-jsdoc`），post-merge 会定向回放这些场景；期望过期时检查失败，需要先运行 `pnpm run build:artifacts`，再用 `pnpm run test:snapshot:refresh` 刷新并复核差异。
- **新上游文件品牌名**：上游本次改动新增的行中如果引入未加 Plus 的 `DeepSeek Harness`，报告会列出对应路径并**使检查失败**；把需要品牌化的文件加入 `brand-files.json` 的规则（加入 `merge` 时同步在 `.gitattributes` 声明 `merge=brand`），或在确认保留上游名时写入 `keepUpstreamName` 列表（例如引用上游系统提示身份或把上游名当作路径夹具的测试）。受保护路径由受保护路径复核负责，不进入品牌清单。
- **tsconfig 非生成区漂移**：上游若在 `tsconfig.base.json` 生成别名区域之外改动了 `compilerOptions` 等其他字段，合并保留本地副本后报告会失败并提示把上游改动并入分叉副本；分叉自有的手写别名行在比较时被排除，不影响这项检查。上游新增名称与目录不一致的手写别名（`gen-tsconfig-paths` 无法生成）时，也要把这些别名补进分叉副本；上游移除了包或文件时，同步删除失效别名。上游把包拆成 `tsconfig.host.json`/`tsconfig.client.json` 分面配置时，分叉新增的项目引用要写入对应的 face 文件，并把该 face 文件作为新增 surface 条目在 `reasons` 中说明原因。

post-merge 同时把 merge 驱动配置、`pnpm enterprise policy` 清单一致性、`pnpm enterprise brand --check`（清单中文件被上游移动/删除时会失败）、生成物新鲜度（含 `verify-tsconfig-paths`）、双语配对、工作区约束、README 模型体验契约、[verify-repository-references.ts](../scripts/verify-repository-references.ts)（拒绝维护文件里的 commit hash 引用，`enterprise/merge-reviews/` 与 `enterprise/tools/upstream-surface.json` 机器记录除外）以及 `pnpm-lock.yaml --frozen-lockfile` 纳入检查。`auth-service/.env` 缺失时本地对账仍会失败；CI 通过 `--skip-deploy-check` 显式跳过该行。对账完成后若仍停在受保护路径确认，执行（存在 kept 的 refresh 路径时追加 `--keep <path>=<reason>`）：

```sh
pnpm enterprise post-merge --accept-protected
pnpm enterprise merge --continue
```

同时检查 `pnpm enterprise brand` 的 `missing` 与 `review` 输出，并确认本次合并没有让私有代码侵入新的上游路径；如果确实新增或移除了对上游路径的改动，先为新增文件条目在 [upstream-surface.json](tools/upstream-surface.json) 的 `reasons` 中补充原因，再运行 `pnpm exec tsx enterprise/tools/verify-upstream-surface.ts --write --upstream <上游ref>` 更新记录（`reconcile` 已自动执行一次，后续手工改动仍受 pre-commit 钩子约束；`surface --hot` 可按上游近期修改频率列出冲突热区以便优先收敛）。

<a id="7-校验与提交"></a>

## 7. 校验与提交

在提交对账产物前运行与改动面匹配的检查：

```sh
pnpm run typecheck
pnpm run test:docs
```

企业分支推送或发起合并请求后，`.github/workflows/enterprise-merge-gates.yml` 会运行品牌、merge 策略、版本、上游改动面、生成物（含 tsconfig 包别名、插件包列表与包路径）、双语配对、工作区约束、README 契约、`pnpm run test:docs` 快速文档门禁、merge 工具单测、全部守卫补丁契约测试（含全量未守卫生产包静态检查）、最近一次合并是否通过本地上游流程（`pnpm enterprise merge-commit`）、typecheck、最近一次合并的 post-merge 报告与守卫测试，以及 keyless 快照回放；`pnpm enterprise deploy --check` 只有在仓库提供 `auth-service/.env` 时执行。私有改动的合并请求必须使用 squash 或 rebase 方式合入企业分支，避免在 first-parent 上产生非上游发布的 merge 提交；`merge-commit` 门禁与分支保护共同保证这一点。涉及运行时行为或打包路径时，再按 [dsh-pre-push-checks](../.agents/skills/dsh-pre-push-checks/SKILL.md) 运行对应的行为测试、快照测试或构建检查。刷新录制快照前先运行 `pnpm run build:artifacts`，避免 SDK 快照读取旧 `lib/` 产物。最后单独提交对账产物（含 `enterprise/merge-reviews/` 记录）：

```sh
git add -A
git commit -m "build(enterprise): reconcile <上游tag> merge artifacts"
```

推送前确认没有修改 `master` 镜像分支，也没有把私有提交推向上游仓库；推送企业分支后按内部流程发起合并请求。合并后还要把 `origin` 上的标签和标签更新说明与上游保持一致：把本次涉及的 `dsh-v*` 标签推送到 `origin`（例如 `git push origin refs/tags/dsh-v0.4.0-rc.2 refs/tags/dsh-v0.4.1-alpha.1`），用 `git ls-remote --tags upstream` 与 `git ls-remote --tags origin` 核对标签集合完全一致；再为每个新标签补上 GitHub Release，先读取上游同名 Release 的标题、预发布标记与正文（`gh release view <tag> -R deepseek-ai/deepseek-harness --json name,isPrerelease,body -q .body > /tmp/release.md`；`name` 是标题字段，`isPrerelease` 是预发布标记），再在 `origin` 创建（`gh release create <tag> -R <origin> --title <上游标题> --notes-file /tmp/release.md --prerelease --verify-tag`；上游 `isPrerelease` 为 `false` 时省略 `--prerelease`），标题、预发布标记和正文与上游保持一致。其余标签与发布流程沿用现有发布说明。

<a id="8-禁止操作"></a>

## 8. 禁止操作

- 禁止在 GitHub 网页执行上游合并：服务端没有自定义合并驱动，也不会运行 `pnpm enterprise post-merge`。
- 禁止 `git merge -X ours`、`-X theirs` 或手工整文件覆盖方案。
- 禁止从非企业分支（如 `master` 或分离 HEAD）、旧企业分支启动合并脚本；禁止把上游 `master` 作为合并对象。
- 禁止 rebase 已合并的上游 tag 或改写企业分支历史；上游合并只使用 merge。
- 禁止用 merge commit 合并私有 PR 到企业分支：它会让 first-parent 上最近一次 merge 不再是上游发布合并，`pnpm enterprise merge-commit` 会失败；私有 PR 使用 squash 或 rebase 合并。
- 禁止手改生成目录、整页生成文档和 `*.i18n.yaml`；改生成器或运行对账命令。
- 禁止用 `--no-verify` 跳过 `pre-commit`、`pre-merge-commit`、`post-merge` 钩子。
- 禁止未处理受保护路径复核、未提交 `enterprise/merge-reviews/` 记录就直接推送，或把私有提交推到 `master`。
- 禁止在浅克隆缺少上游 tag 的情况下执行合并或校验；先补齐 tag 与历史。
- 禁止新增没有 `reasons` 记录的 surface 文件条目，或使用未根锚定的单段 `merge=ours` 模式。

<a id="9-故障排查"></a>

## 9. 故障排查

| 现象 | 处理 |
|---|---|
| 合并时受保护文件出现大量普通文本冲突 | 当前 clone 缺少合并驱动配置；先运行 `node enterprise/tools/setup-git.mjs`，确认三项 `git config --get` 输出正确后重新合并 |
| `pnpm enterprise policy` 或 `post-merge` 报驱动未配置 | 运行 `node enterprise/tools/setup-git.mjs`（或 `pnpm install` 触发 postinstall），再重新运行检查 |
| `pnpm enterprise policy` 报清单不一致 | `.gitattributes` 的 `merge=ours` 必须与 `merge-policy.ts` 的 `PROTECTED_GROUPS` 一一对应，`merge=brand` 必须与 `brand-files.json` 的 `merge` 一一对应；修正清单后重新运行 |
| `pnpm enterprise policy` 报 merge=ours pattern matches basenames at any depth | 该规则在 git 中会匹配任意层级的同名文件；给模式加前导 `/` 根锚定（例如 `/README.md`、`/pnpm-lock.yaml`），并同步 `PROTECTED_GROUPS` |
| 品牌文件出现冲突而非自动合并 | 该文件在分叉侧增加了品牌以外的改动；按普通冲突手工解决，并确认 `brand-files.json` 与 `.gitattributes` 的分类。若冲突仅是上游更新文案而分叉侧只有品牌替换，取上游新文案后重新套用品牌规则；其他私有改动必须保留 |
| `pnpm enterprise brand --check` 报 `drift:` | 分叉副本偏离“上游 base + 品牌规则”；复核是否混入非品牌改动。若该文件仍需保留品牌替换与私有改动，保留在 `rebrand`、从 `merge` 清单与 `.gitattributes` 移除 `merge=brand` 并加入 `mixed`，同时确认私有行为由 `GUARDED_PATCHES` 契约测试覆盖；若只是普通私有改动，按普通补丁处理并加入守卫 |
| `pnpm enterprise brand --check` 报 `missing:` | 品牌清单中的上游文件被移动或删除；确认品牌名的新落点并更新 `brand-files.json` 与 `.gitattributes`；如果该文件同时作为 `GUARDED_PATCHES` 的守卫 spec，一并更新 `merge-policy.ts` 中的路径 |
| `pnpm enterprise policy` 报 `rebrand`/`review` entry is inside a protected merge=ours tree | 该文件已由受保护路径复核负责，从 `brand-files.json` 对应清单移除 |
| `pnpm enterprise post-merge` 报 protected paths added upstream | 上游新增了受保护树内需要人工复核的文件；确认是否需要品牌处理或重新生成，然后随复核记录一起 `--accept-protected` |
| `pnpm enterprise post-merge` 报 upstream changes introduce the upstream product name | 上游新增了未加 Plus 的产品名；把文件加入 `brand-files.json` 规则，或确认保留上游名后写入 `keepUpstreamName` |
| `pnpm enterprise post-merge` 报 tsconfig.base.json changed outside the generated package aliases | 上游改动了生成别名区之外的 `tsconfig.base.json` 字段；把这些编辑并入分叉副本后重新对账，同时同步新增或删除的手写包别名 |
| `pnpm enterprise surface` 报 `unregistered private package root` | 分叉新增的 workspace 包目录没有登记到 `PRIVATE_ROOTS`；在 `enterprise/tools/merge-policy.ts` 登记后重跑 |
| `pnpm enterprise surface` 报 `unregistered private tree` | 分叉新增了顶层目录但未登记到 `PRIVATE_TREES`；登记后重跑，或把文件迁入已登记私有树 |
| `verify-upstream-surface --write` 报 `new surface entry has no reason` | 在 `upstream-surface.json` 的 `reasons` 中为新增条目写明原因后重新运行 |
| `pnpm enterprise brand --check` 报无法解析 base | 当前是浅克隆或缺少上游 tag；运行 `git fetch upstream --tags`（必要时 `--unshallow`）后重试 |
| `pnpm enterprise merge` 报分支落后或缺少上游基线 | 从最新企业分支重新创建目标分支；若记录的上游基线在本地不可解析，先 `git fetch upstream --tags`（必要时 `--unshallow`） |
| `pnpm enterprise merge` 报禁止合并 master | 改为合并上游 release tag 或对应的 release 分支 |
| `pnpm enterprise post-merge` 报部署行过期 | 检查 `auth-service/.env` 是否存在且参数完整，运行 `pnpm enterprise deploy` 后重新对账；CI 可加 `--skip-deploy-check` |
| `pnpm enterprise post-merge` 报受保护路径未复核 | 按报告重新生成并复核差异（报告附带与上游的增删行数），然后运行 `pnpm enterprise post-merge --accept-protected` 并提交 `enterprise/merge-reviews/` 记录 |
| `post-merge --accept-protected` 报 protected refresh paths still equal the pre-merge copy | 先运行 `pnpm run build:artifacts`，再运行 `pnpm enterprise protected:refresh` 并复核差异；`snapshots/web/` 下的 Web e2e 期望需用所属 Web 测试刷新；若上游改动确实不影响分叉输出，追加 `--keep <path>=<reason>` 显式记录未重新生成的理由 |
| `pnpm run test:snapshot -u` 仍报告大量失败或没有写回期望 | 录制快照的写回模式是 `DSH_SNAPSHOT=refresh`；先运行 `pnpm run build:artifacts` 刷新构建产物，再运行 `pnpm run test:snapshot:refresh`，复核差异后用 `pnpm run test:snapshot` 回放确认 |
| 只想刷新单个录制快照场景 | 先运行 `pnpm run build:artifacts`，再运行 `DSH_SNAPSHOT=refresh pnpm exec vitest run --config vitest.snapshot.config.ts snapshots/session/headless.snapshot.ts -t <scenario>`；刷新模式的测试名前缀是 `refreshs`，过滤参数只写场景名即可 |
| `pnpm enterprise post-merge` 报 `guarded spec is gone: <path>` | 上游重命名或删除了守卫测试文件；更新 `GUARDED_PATCHES` 的 `specs` 路径，确认新测试仍覆盖对应私有行为 |
| `pnpm enterprise brand --check` 报 `mixed-brand-only:` | 该文件实际只含品牌改动，可被当前规则精确复现；把它从 `mixed` 移入 `merge` 清单并补充 `.gitattributes` 的 `merge=brand` |
| `merge=generated-region` 冲突 | 分叉在生成标记之外改了正文；按普通冲突人工合并正文，不要整文件取上游，标记内区域由 `reconcile` 重新生成 |
| `post-merge` 复核记录的摘要不匹配 | 合并结果或复核记录的受保护文件内容在确认后发生变化；重新复核文件并运行 `--accept-protected` 覆盖记录 |
| `pnpm enterprise post-merge` 报未守卫的生产包 | 在 `enterprise/tools/merge-policy.ts` 中为该包添加 `GUARDED_PATCHES` 契约测试，或在 `GUARD_EXEMPT_PACKAGES` 写明生成物豁免原因；`pnpm enterprise guards` 也会在 CI 中静态检查 |
| `pnpm enterprise post-merge` 报品牌名未恢复 | 运行 `pnpm enterprise brand` 并复核 `missing` / `drift` / `review` 输出 |
| `verify-upstream-surface` 报未记录或过期路径 | 复核改动归属，为新增文件条目补充 `reasons` 后运行 `pnpm exec tsx enterprise/tools/verify-upstream-surface.ts --write`；也会为私有守卫而新增或修改上游测试文件，这类 `new upstream change: <file>` 同样需要先写 `reasons` |
| `pnpm enterprise pairing` 报一侧翻译变化未记录 | 合并只改了英文或只改了中文；补齐另一侧语言后重新运行 `pnpm enterprise pairing --merge <merge-commit>` |
| `pnpm enterprise pairing` 或 `reconcile` 报 `docs/capability-seams` 的 code block/table/link 结构不一致 | `gen-doc-graphs` 只重写英文文档；按上游新增或删除的服务同步更新 `docs/capability-seams.zh.md` 的 flowchart 节点、连线与表格行后重新运行 `pnpm enterprise pairing` |
| 上游删除 `merge=brand` 清单中的文件产生修改/删除冲突 | 确认该文件没有仍需保留的私有内容后执行 `git rm`，并从 `brand-files.json` 的 `rebrand`、`merge` 清单与 `.gitattributes` 中同步删除该路径，再运行 `pnpm enterprise policy` |
| `pnpm enterprise merge-commit` 报最近一次合并不是上游发布合并 | 若合并来自 GitHub 网页或本地手工合并上游，回退该合并并按第 2–4 节通过 `pnpm enterprise merge` 重做；若来自私有 PR 的 merge commit，改用 squash/rebase 合并私有 PR |
| `pnpm enterprise merge --dry-run` 报 ref 不被接受 | 合并对象只接受 `dsh-v*` release tag 或 `release/dsh-x.y.z` 分支；feature 分支和 `master` 不允许 |
| `pnpm enterprise merge` 报目标分支已在 origin 存在 | 先确认远端同名分支是否已被他人创建；拉取后基于最新企业分支处理，不要重复创建 |
| 守卫补丁测试失败 | 上游重构改变了私有补丁依赖的实现；修复对应包源码并同步更新守卫测试，再重新运行 `pnpm enterprise post-merge` |
| 合并提交前 `pre-merge-commit` 报翻译配对过期 | 按提示更新对应双语文件并运行 `verify-translation-pairing --write <pair>`，暂存后重新提交 |
| 合并时 `README.zh.md` 报修改/删除冲突 | 本分叉保持删除中文 README，执行 `git rm README.zh.md` 后继续提交合并 |
| `pnpm enterprise merge --continue` 报找不到目标合并 | 确认已完成冲突解决并提交 merge commit（或其对账提交），且第二个父提交与记录的上游 commit 一致 |
| `lefthook post-merge` 没跑报告 | 合并由 `pnpm enterprise merge` 托管期间钩子会跳过报告，等待 `reconcile` 在合并提交后自动执行；手工 `git merge` 时钩子会正常运行 |

<a id="10-合并策略维护"></a>

## 10. 合并策略维护

每次上游合并后按以下顺序维护分叉面，避免下一次合并的冲突与静默覆盖：

1. 运行 `pnpm enterprise post-merge` 查看受保护路径（人工复核与门禁验证两类）、本地裁决路径、未守卫生产包、守卫补丁与守卫快照结果，按报告处理并提交带内容摘要的复核记录；私有 API 改动影响录制快照时，同步登记到对应 `GUARDED_PATCHES` 条目的 `snapshots`。
2. 用 `pnpm enterprise surface` 确认分叉面没有无记录的扩张；新增的手改文件条目必须在 `reasons` 中说明原因。用 `pnpm enterprise surface --hot` 查看按上游近期修改频率排序的冲突热区，优先把高 churn 的手改上游文件迁入私有包、扩展点或私有测试文件；私有流程的 e2e 优先新增到私有测试文件，避免继续改写上游 `apps/web/tests/*.e2e.ts`。私有能力优先落在既有扩展点或 `PRIVATE_ROOTS`/`PRIVATE_TREES` 中。
   - `surface --hot` 默认统计基线最近 300 个上游非合并提交（用 `--hot-commits <n>` 调整；合并前可先 `git fetch upstream --tags` 再运行 `pnpm enterprise surface --base <上游tag> --hot` 预览），输出每个手改文件的 `commits / forkΔ / kind / guard`，以及按 `packages/*/*`、`apps/*` 聚合的上游提交数、手改文件数与未守卫文件数。优先处理 `guard` 为 `UNGUARDED` 或 `commits × forkΔ` 高的条目。
   - 收敛时按归属迁移而不是逐个解冲突：纯品牌改动迁入 `brand-files.json` 的规则、`rebrand`/`merge` 清单与 `merge=brand`（例如 `apps/web/public/manifest.webmanifest`、`packages/client/ui-plugin-manager/src/client/locales.ts`）；整文件生成的文档或清单迁入 `PROTECTED_GROUPS` 的 `gate` 组并声明 `merge=ours`，同时接入对应 `--check` 门禁（例如 `packages/preset/agent-preset/skills/dsh-doc/references/packages.md`）；只有生成区域包含私有改动的混合文档登记到 `GENERATED_REGION_FILES` 并声明 `merge=generated-region`（例如 `docs/subsystems/tools.md`）；行为适配优先落到既有扩展点或私有包，剩余手改保持 `GUARDED_PATCHES` 契约测试与最小改动行数；测试和文档类手改优先减少改动文件数与行数，文档中的私有段落集中在专门章节，减少与上游正文的重叠。
   - 每次上游合并后复跑 `pnpm enterprise surface --hot`，对比处理前后的高 churn 分组；季度审计时把无法迁移的剩余手改条目与 `reasons` 一并复核。
3. 复核 `brand-files.json` 的 `missing` / `drift` / `review` 输出：纯品牌改动迁入 `rebrand`/`merge` 清单；混入非品牌改动但仍含品牌替换的文件保留在 `rebrand`、从 `merge` 清单与 `.gitattributes` 移除 `merge=brand` 并加入 `mixed`，同时确认私有行为有 `GUARDED_PATCHES` 契约守卫；有意保留上游名称的文件登记到 `keepUpstreamName`。
4. 每季度审计一次 `upstream-surface.json` 与 `GUARDED_PATCHES`：确认手改上游文件仍必要、守卫测试仍存在且能失败、豁免原因仍成立，并用 `pnpm enterprise guards` 确认没有未守卫的分叉生产包。最近一次审计（2026-12-29，`dsh-v0.4.1-alpha.1` 合并）：`upstream-surface.json` 共 270 个手改文件条目，本次新增条目均为功能或测试适配改动；169 个历史条目仍缺 `reasons`，需要逐步补齐，新增文件条目继续由 `--write` 强制要求原因。
5. 新增 `merge=ours` 受保护组时，在 `PROTECTED_GROUPS` 中声明 `verification: 'gate'`（有 `gen-* --check`、lockfile 冻结安装或配对校验等自动门禁）或 `verification: 'review'`（必须人工复核上游 diff），并使用根锚定或含路径的模式。
6. 企业分支的必需检查应包含 `enterprise-merge-gates` 工作流（品牌、策略、版本、surface、生成物、配对、约束、`pnpm run test:docs` 快速文档门禁、merge 工具单测、全部守卫补丁契约测试与全量未守卫生产包静态检查、`pnpm enterprise merge-commit`、typecheck、post-merge 报告与守卫、快照回放）；分支保护应禁止通过 GitHub 网页直接合并企业分支、强制私有 PR 以 squash/rebase 合并，`master` 仅作为上游镜像，不推送私有提交。
