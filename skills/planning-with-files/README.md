# planning-with-files（本地化副本）

本目录是 [OthmanAdi/planning-with-files](https://github.com/OthmanAdi/planning-with-files) v3.29.4 的本地化副本，已针对 **Windows 11 + pwsh 7 + Pi Agent** 改写，**不再跟随 npm / 上游更新**。

它同时是两部分：

1. **全局 skill** —— `SKILL.md` 由 Pi 从 `~/.agents/skills/` 递归发现。
2. **Pi 扩展** —— `extensions/planning-with-files/index.ts`，负责真正的 hook 注入、状态栏和 `/plan-*` 命令。这部分不能只靠放 skill 目录生效，必须在 `~/.pi/agent/settings.json` 里作为本地 package 声明。

## 安装（已完成，供重装参考）

`~/.pi/agent/settings.json`：

```json
"packages": [
  {
    "source": "C:/Users/bddxg/.agents/skills/planning-with-files",
    "extensions": ["extensions/planning-with-files/index.ts"]
  }
]
```

注意：**不要**写 `"skills": []`。Pi 按 package 路径去重，一旦显式声明空 skills，这条路径下的 skill 也不会被全局扫描到，`planning-with-files` 会直接从 skill 列表中消失。当前配置没有重复注册（实测列表中只出现一次）。

## 目录结构

```
SKILL.md                                给模型读的指令（已重写为 Windows+Pi 版）
README.md                               本文件
reference.md                            Manus 上下文工程原理（保留原文，无环境依赖）
examples.md                             真实用法示例
plan-inventory.md                       plan 清单 JSON schema（已去掉 sh 路线）
templates\                              task_plan / findings / progress 模板
scripts\*.ps1                           唯一的执行路线（9 个，无 .sh / .py）
extensions\planning-with-files\         Pi 扩展（TS），hook 注入与 /plan-* 命令
```

## 环境约束

- **没有 Python**：`session-catchup.py`、`inject-plan.py` 已删除。Pi 扩展里残留的 catchup 调用会因文件不存在直接返回，无副作用。
- **PATH 里没有 sh/bash，也不需要**：全部 `.sh` 已删除（它们依赖 python 或只是 Claude Code / Codex 的 hook 入口）。hook 来源是 Pi 扩展，不是 shell 脚本。
- 自检随时可用：`& "$S\plan-doctor.ps1"`。

## 常用命令

```powershell
$S = "$env:USERPROFILE\.agents\skills\planning-with-files\scripts"

& "$S\init-session.ps1"                     # 项目根初始化计划文件
& "$S\init-session.ps1" -PlanDir "任务名"    # 建隔离计划，打印 PLAN_ID
& "$S\check-complete.ps1" -Validate -PlanFile .\task_plan.md
& "$S\resolve-plan-dir.ps1" -CheckAmbiguity
& "$S\set-active-plan.ps1" -List
& "$S\attest-plan.ps1" -Show                # 单横线；--show 只在 powershell.exe -File 下成立
& "$S\plan-doctor.ps1"                      # 一次跑完的自检
```

Pi 内命令：`/plan-status`、`/plan-execute`（批准后 hook 才注入）、`/plan-attest`、`/plan-goal`、`/plan-loop`。

## 相对上游的改动

- `SKILL.md`：重写为 Windows + Pi 版；删掉 frontmatter 的 5 条 CC hooks、`allowed-tools`、全部 sh 与 python 指令、Claude Code 的 `/loop` `/goal` 章节。
- 删除 `scripts\session-catchup.py`、`scripts\inject-plan.py`、`scripts\verify-shell-line-endings.mjs`。
- **删除全部 12 个 `.sh`**：8 个与 `.ps1` 成对的只是 unix 镜像；`inject-plan.sh` / `skill-hook.sh` / `gate-stop.sh` 是 Claude Code / Codex 的 hook 入口（依赖 python 或 Pi 不执行的 hook 协议）；`plan-doctor.sh` 由新的 `plan-doctor.ps1` 取代。
- 新增 `scripts\plan-doctor.ps1`：只保留 Pi 下真正会静默失败的五项检查，存证部分改为真实比对 SHA-256（上游只回显存下的值）。
- 修正 `set-active-plan.ps1`、`init-session.ps1`、`attest-plan.ps1` 里指向已删除 `.sh` 的用户可见提示。
- `extensions\planning-with-files\constants.ts`：`DEFAULT_LOOP_PROMPT` 与 `DEFAULT_GOAL_CONDITION` 里的 `check-complete.sh` 改为 `check-complete.ps1`。
- `plan-inventory.md`：去掉 sh 路线，只保留 PowerShell。
- `README.md`：换成这份本地说明。

## 已知限制

- 上游更新不再自动到达。要重新同步，得对比 npm 包内容后手工合并。
- Pi 下 `-Gated` 模式没有硬阻断能力，只体现为 `agent_end` 最多 3 轮自动续跑。
- 计划文件不要建在 `C:\Users\bddxg`（家目录）——扩展解析计划会向上找 10 层父目录，家目录有计划会污染所有子目录会话。
