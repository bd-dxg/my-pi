# 🧠 my-pi

个人 [pi](https://pi.dev) 编码智能体 Agent 配置仓库。

## 📦 概述

> **pi v1.0+** 已内置 MCP 支持，不再需要 `pi-mcp-adapter` 包。

## 📌 版本追踪

> 当前配置对应 **pi v1.7.0**。以后每次更新配置时同步更新此处。

本仓库集中管理 pi Agent 的个性化配置、扩展、MCP 服务以及开发规范，旨在为 AI 编码助手提供**一致的行为准则、工具链和工作流**。

## 🗂️ 目录结构

```
.
├── AGENTS.md          # 全局开发配置（语言、编码原则、工作流、命令策略）
├── settings.json      # pi 核心设置（主题、包、提供商、代理等）
├── mcp.json           # MCP 服务器配置（chrome-devtools、searchcode、tavily）
├── models.json        # 自定义 Provider 与模型配置
├── pi-cc-extensions.json  # pi-cc-extensions 的 UI/渲染配置
├── notify-icon.ico    # Windows Toast 通知图标（notify 扩展使用，另有 .png）
├── skills/            # 自定义 skills（见下方 Skills 说明）
├── extensions/        # 自定义扩展
│   ├── footer/             # TUI 底部状态栏（cwd/计时/context 进度/token 统计）
│   ├── notify.ts           # Windows Toast 桌面通知
│   ├── zvision.ts          # image_understand 图像理解工具
│   └── tools.ts            # /tools 工具开关命令
├── LICENSE
└── README.md
```

## 🧩 扩展说明

### footer — TUI 底部状态栏

一个自绘的底部状态栏扩展，实时展示会话信息，随 TUI 生命周期自动安装/卸载。

| 功能 | 说明 |
|------|------|
| 路径 | 当前工作目录（cwd） |
| 计时 | 当前 agent 回合进行时长 / 上一次完成耗时 |
| context 进度 | 上下文窗口使用进度 |
| token 统计 | 输入/输出 token 用量，含缓存命中率与成本 |
| 当前状态 | 模型、思考、扩展、git 分支等状态标识 |

- 图标支持 **Nerd Font / ASCII** 两种模式，通过 `icons.ts` 自动检测终端切换
- 扩展状态并入第二行左侧，优先级最低，宽度不足时优先被截断，不再单独占行
- 相关文件：`index.ts`（生命周期装配）、`footer.ts`（渲染逻辑）、`icons.ts`（图标定义）、`git.ts`（git 状态）、`utils.ts`（工具函数）

### notify — 桌面通知

在「Pi 需要你」的两个时刻弹出 Windows Toast 通知：

| 时机 | 说明 |
|------|------|
| `agent_settled` | 一轮跑完、等待下一条消息，正文带最后一段回复摘要 |
| `ui_prompt_start` | 弹选择/确认/输入框时通知（含 `ask_user_question`） |

- 仅在 Windows + TUI 模式生效；前台窗口属于 pi 自身祖先进程时静默跳过
- 每次通知起一个隐藏 `powershell.exe`（`-EncodedCommand`），不阻塞主线程，失败静默
- 可选配置：`%PI_CODING_AGENT_DIR%/notify.json`

### zvision — 图像理解

注册自定义工具 `image_understand`，把本地图片或图片 URL 交给智谱 `GLM-4.6V-Flash` 视觉模型理解。适合当前会话模型不支持图片输入时「看懂」截图。

- 配置：环境变量 `ZHIPU_API_KEY`（在 open.bigmodel.cn 申请，免费）

### tools — 工具开关

提供 `/tools` 命令交互式启用/禁用工具，选择结果随会话持久化。

## 🎯 Skills 说明

> pi 会自动读取 `~\.agents\skills` 和 `~\.pi\agent\skills` 这两个全局目录

`skills/` 目录存放自定义 skills

| Skill | 功能 |
|-------|------|
| `gencom` | 根据 git diff 生成符合项目风格的提交信息 |
| `code-review-expert` | 资深工程师视角的代码审查（SOLID、安全、可维护性） |
| `grill-me` | 按设计树逐轮逼问需求，直到达成共识 |
| `skill-creator` | 创建、优化 skill，含 eval 基准评测与报告生成 |
| `skill-monitor` | 监控 GitHub 仓库文件更新，生成变更摘要 |
| `humanizer-zh` | 去除中文文本的 AI 写作痕迹 |
| `naming` | 根据中文描述生成英文标识符（PascalCase） |
| `init-agents-md` | 扫描项目结构并初始化项目级 AGENTS.md |
| `add-anchor` | 为 Markdown 标题添加自定义锚点 |
| `add-frontmatter` | 为 Markdown 文件添加 Frontmatter |
| `find-skills` | 发现并安装可用的 agent skills |
| `github-issue-creator` | 按仓库模板创建带标签的 GitHub Issue |
| `pr-creator` | 按仓库模板创建 Pull Request |
| `pr-address-comments` | 处理当前分支的 GitHub PR 评论 |

> `planning-with-files`（文件化任务规划）已改为通过 npm 包提供，见下方 `packages 安装`。

## ⚙️ 配置说明

### settings.json

| 配置项 | 说明 |
|--------|------|
| `lastChangelogVersion` | 已读过的版本更新日志版本（1.6.0） |
| `theme` | 界面主题（cc-dark-hc） |
| `defaultProvider` / `defaultModel` | 默认 AI 提供商与模型（墨析AI / deepseek-v4.1-flash） |
| `defaultThinkingLevel` | 默认思考等级（high） |
| `httpProxy` | HTTP 代理地址（127.0.0.1:7897） |
| `packages` | 需要额外安装的 pi 包（见下方安装说明） |
| `defaultTools` | 默认工具列表（read、powershell、edit、write） |
| `retry` | 自动重试策略（最多 8 次，基础延迟 10s，provider 最大重试延迟 120s） |
| `compaction` | 上下文压缩（已关闭） |
| `hideThinkingBlock` | 隐藏思考过程（false，默认展开） |
| `showCacheMissNotices` | 缓存未命中提示 |
| `quietStartup` | 静默启动 |
| `tuiMode` | TUI 模式（fullscreen） |
| `fullscreenCopyOnSelect` | 全屏模式下选中即复制（false） |
| `markdown.mermaid` | Mermaid 图表渲染时机（final） |
| `extensionChangelogVersions` | 各扩展已读更新日志版本 |

### packages 安装

`settings.json` 中配置的 `packages` 需要单独安装，在终端执行：

```powershell
pi install @juicesharp/rpiv-ask-user-question
pi install pi-cc-extensions
pi install @juicesharp/rpiv-todo
pi install planning-with-files
```

各包功能：

| 包名 | 说明 |
|------|------|
| `@juicesharp/rpiv-ask-user-question` | 结构化提问（ask_user_question 工具） |
| `pi-cc-extensions` | Claude Code 风格 UI、上下文检查等生产力套件 |
| `@juicesharp/rpiv-todo` | 个人待办管理（todo-list 增删改查） |
| `planning-with-files` | 文件化任务规划（task_plan / findings / progress），替代原本地 skill |

### MCP 服务

`mcp.json` 配置了以下 MCP 服务器（工具名无需记，用 `codemode` 的 `searchTools` / `describeTool` 现查）：

- **chrome-devtools** — Chrome DevTools 协议集成（`chrome-devtools-mcp --slim --autoConnect`，浏览器交互、截图验证）
- **searchcode** — 公共代码搜索与分析（远程 URL 接入）
- **tavily-remote-mcp** — 网络搜索与网页提取（远程 URL 接入，key 填在 URL 的 `tavilyApiKey` 参数里，仓库内用 `<你的key>` 占位）
- **reqable** — HTTP 抓包调试（`reqable-mcp-server --scope minimal`，需本机装 Reqable）

> 仓库里的 `mcp.json` 与 `~\.pi\agent\mcp.json` 保持一致，只把两处敏感值换成占位符：tavily 的 `<你的key>`、reqable 的 `NO_PROXY` 里的 `<你的局域网IP>`。

### models.json

`models.json` 用于声明自定义 AI 提供商与模型，替代原有的 TypeScript 扩展方式。

```json
{
  "providers": {
    "ollama": { // 字段可修改为中转站名称,方便识别
      "baseUrl": "http://xxx/v1", // 填写中转站域名
      "api": "openai-completions", // 一般不用修改
      "apiKey": "ollama", // 填写生成的key
      "headers": { "user-agent": "Go-http-client/2.0" }, //部分要求指定UA,这里可以自定义配置
      "models": [
        {
          "id": "deepseek-v4-flash", // 模型id
          "name": "DSv4Flash", // 模型昵称,防止id过长显示不方便
          "reasoning": true, // 是否支持思考,不支持就是false,支持就选true
          "input": ["text"],
          "compat": {
            "supportsReasoningEffort": true,
            "supportsDeveloperRole": false // 部分模型不支持Developer,所以要关闭(可选配置)
          },
          "contextWindow": 1000000, // 自行查询,现在模型都是1M了
          "maxTokens": 64000, // 自行查询
          "cost": {"input": 3,"output": 9,"cacheRead": 0.1,"cacheWrite": 0}, // API价格
          "thinkingLevelMap": { "minimal": null, "low": null, "medium": null, "high": "high", "xhigh": "max" }, // 思考强度
        }
      ]
    }
  }
}
```

## 📜 开发规范（AGENTS.md）

`AGENTS.md` 是 AI 编码助手的行为准则，核心要点：

- **语言与环境**：输出统一简体中文；Windows 11 + pwsh 7；无 Python 环境
- **权限**：读文件无需确认；`git commit` / `push` / 建 PR / 合 PR 必须等用户明确授权
- **沟通规则**：正文不以 Markdown 修饰符开头；多行文本先写文件再 `--body-file` 消费；对外文案先出草稿等确认；汇报先结论后证据
- **编码原则**：先思考再编码、简洁优先、外科手术式修改、目标驱动 + 验证优先（编译通过 ≠ 完成）
- **命令策略**：文件读写用专用工具，列目录/搜索/构建走 powershell，Git 与 gh 只读操作自动执行，管理员/交互/长运行命令交用户
- **卡住处理**：同一问题试 3 次无进展就停下汇报；单个小改动超 10 分钟先说明原因
- **交付链路**：建分支 → 改动 → 自检 → commit → push → PR → 用户确认 → 合并 → 关 issue → 核对；PR 描述里每个 issue 单独一行 `Fixed #N`，合并后必须用 `gh issue view` 核对状态
- **分档审查**：新增功能/重构/跨 3 文件以上/涉及安全并发资源 → 必跑 `code-review-expert`；单文件小修走自检清单
- **收尾自查**：7 条 —— 测试跑过、单文件 ≤300 行、无顺手改动、issue 已关、无回归、文档同步、无临时文件

## 🔗 全局提示词的依赖

`AGENTS.md` 里点名的工具、skill、服务都是外部依赖，缺一个就有规则落空。

### 硬依赖（缺了规则直接失效）

| 依赖 | 来源 | 提示词里用在哪 |
|------|------|----------------|
| `read` / `write` / `edit` / `powershell` | pi 内置工具，`settings.json` 的 `defaultTools` | 文件读写、列目录/搜索/构建 |
| `ask_user_question` | npm 包 `@juicesharp/rpiv-ask-user-question` | 「有多种解读时列 2-4 个选项」 |
| `codemode`（`searchTools` / `describeTool`） | pi 内置 | MCP 调用方式那一条 |
| `gencom` skill | 本仓库 `skills/` → `~\.agents\skills` | 每次提交前生成提交信息 |
| `code-review-expert` skill | 同上 | 分档审查里的「必跑」档 |
| `grill-me` skill | 同上 | 方案/计划压力测试 |
| `planning-with-files` | npm 包（非本仓库 skill） | 复杂功能先出计划 |
| `gh` CLI（已登录） | 系统安装 | 建 PR、`Fixed #N` 核对、`gh issue close` |
| `git` | 系统安装 | 建分支、commit、合并 |
| pwsh 7 | 系统安装 | 所有命令执行 |
| MCP：`searchcode` / `tavily_remote_mcp` / `reqable` / `chrome_devtools` | `mcp.json` | MCP 工具那张表 |

### 可选依赖（不装也不影响提示词规则）

| 依赖 | 说明 |
|------|------|
| `@juicesharp/rpiv-todo` | 待办管理工具（todo-list 增删改查）。`AGENTS.md` 没提它，纯属个人习惯，不装不影响任何规则 |
| `pi-cc-extensions` | 只影响 TUI 的渲染与交互（diff 视图、footer 显示等），不装也能正常跑 |

## 🚀 快速开始

1. 克隆本仓库
2. 安装依赖包（见上方 `packages 安装` 章节）
3. 将 `settings.json`、`models.json`、`mcp.json`、`pi-cc-extensions.json` 放置在 pi 配置目录中（`mcp.json` 里的 `<你的key>` 和 `<你的局域网IP>` 需换成自己的实际值）
4. 将 `AGENTS.md` 放置在`~\.pi\agent`目录作为 AI 行为全局准则
5. 将需要的 skill 从 `skills/` 复制到 `~\.agents\skills`

## 感谢

感谢 [LinuxDo 社区](https://linux.do/)对本项目的支持