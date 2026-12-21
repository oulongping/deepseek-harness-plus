# 完整专家 Demo

[English](README.md) | 中文

这个目录是一套可独立加载的**专家.技能.MCP**示例数据，用来完整体验专家能力，不需要修改客户端代码或重新内置专家。

## 包含内容

| 文件 | 作用 |
|---|---|
| `experts/index.json` | 专家发现源：包含「周报教练」和「周报专家团」两个专家，覆盖人设、技能绑定、MCP 绑定、工具开关、默认权限、默认模型、开场问题、补充知识、版本/作者/标签和专家团 |
| `skills-index.json` | 技能发现源索引，指向 `skills/weekly-report/SKILL.md` |
| `skills/weekly-report/SKILL.md` | 示例技能「周报助手」 |
| `mcp/index.json` | MCP 模板发现源，提供无需凭据的 `memory` 模板（名称与专家绑定的 `mcpServers: ["memory"]` 对应） |

## 使用步骤

### 1. 启动本地静态服务

在仓库根目录执行：

```sh
python3 -m http.server 8765 --directory examples/experts-demo
```

保持终端运行。此时可以访问：

- `http://localhost:8765/skills-index.json`
- `http://localhost:8765/mcp/index.json`
- `http://localhost:8765/experts/index.json`

### 2. 安装示例技能

打开左侧栏「专家.技能.MCP」→「技能」→「发现技能」，在发现源中添加 `http://localhost:8765/skills-index.json`，刷新后安装 `weekly-report`。

### 3. 添加示例 MCP（可选）

切到「MCP」→「发现源」，添加 `http://localhost:8765/mcp/index.json`，刷新后点击 `memory` 模板的「添加」，在弹窗中确认本地命令 `npx -y @modelcontextprotocol/server-memory` 并保存。

> `memory` 是本示例专家绑定的 MCP 服务名。不安装 MCP 时，专家仍可正常添加和对话，只是不会挂载该 MCP 服务。

### 4. 添加示例专家

切到「专家」→「发现源」，添加 `http://localhost:8765/experts/index.json`：

1. 先添加「周报教练」；
2. 如需体验专家团，再添加「周报专家团」（它引用 `discovered-weekly-report-coach`，也就是先添加的周报教练记录 ID）。

### 5. 体验能力

- 点击「周报教练」卡片上的开场问题，或点击「和专家对话」；
- 新会话会应用默认权限「工作区内修改」和默认模型（`deepseek` / `deepseek-chat`，如你的部署没有该模型，可点编辑清空默认模型）；
- 在对话中输入 `/weekly-report` 直接调用绑定的技能，或让模型按技能流程生成周报；
- 专家预设中会挂载 `memory` MCP（若已添加），并且终端、子代理、定时任务等工具已按 `tools` 配置关闭；
- 可以在专家卡片上编辑「周报教练」（自定义专家）查看完整配置，也可以提交到企业市场验证专家的 `EXPERT_APP` 打包与分发。

## 在配置文件中预置发现源

Desktop 安装包自带的 `apps/desktop-private-auth/cordis.patch.yml` 已经预置了下面三个示例发现源，安装后无需手动添加。如需针对某台机器或某个 profile 调整地址，在该 profile 的 `cordis.patch.yml` 里覆盖 `skills-library` 的 `config` 即可（Desktop 默认 profile 位于 `$DSH_HOME/profiles/desktop/cordis.patch.yml`，本机通常在 `~/.dsh-plus/profiles/desktop/cordis.patch.yml`）；patch 会替换整段 `config`，覆盖时请保留三个键：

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

保存并重启客户端（或重载组合）后，三个发现源会自动出现在对应页面的「发现源」列表中，并标记为「配置文件提供」，不需要手动添加。打包桌面端时也可以在 `apps/desktop/.env.shared`（或平台的 `.env.macos` / `.env.windows`）设置 `DSH_DESKTOP_SKILLS_SOURCES`、`DSH_DESKTOP_EXPERT_SOURCES`、`DSH_DESKTOP_MCP_SOURCES`（逗号分隔多个地址）来调整安装包内置的默认地址；不设置时使用内置示例地址。

## 自定义

- 修改 `experts/index.json` 中任意专家的 `skills`、`mcpServers`、`tools`、`permission`、`model`、`starters`、`knowledge` 等字段后，在「发现源」里点刷新即可看到更新。
- 绑定技能的名称必须与本机技能库已安装的技能名称一致；绑定 MCP 的名称必须与本机 profile 的 MCP 服务名一致，否则该能力会被跳过。
- 示例中的默认模型按常见 DeepSeek 部署填写；实际可用模型以你的模型列表为准。
