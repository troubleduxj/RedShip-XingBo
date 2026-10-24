# P6 浸泡测试一键方案（可执行）

> 目标：同一 OBS 横屏页连续跑 ≥60 分钟（建议 65），t=30 杀后端验证重连；产出 `%TEMP%\redship-p6-soak\soak.jsonl` / `soak-summary.json`，并据此填写 `soak-report.md`。
> 本轮**不强制跑满 60 分钟**；用 `-Minutes 5` 可先短冒烟。全量用 `-Minutes 65 -RestartAt 30`。

## 前置

- 工作目录：`D:\Projects\redship`
- 端口：**不要占用 5173**（他人进程）。本方案固定前端 **5180**、后端 **8775**。
- LLM：仅 `--llm mock`（不打真实 API）。
- Playwright：装在临时目录，**不写入**项目 `package.json`。

## 一键启动（推荐）

```powershell
cd D:\Projects\redship

# 全量 65 分钟 + 30 分钟重启后端（后台）
.\scripts\run-p6-soak.ps1 -Minutes 65 -RestartAt 30 -Background

# 短冒烟（约 5 分钟，不重启）
.\scripts\run-p6-soak.ps1 -Minutes 5 -RestartAt 0

# 查看后台进度
Get-Content $env:TEMP\redship-p6-soak\soak.out -Wait -Tail 30
Get-Content $env:TEMP\redship-p6-soak\soak.jsonl -Tail 5
```

完成后脚本会：

1. 写 `%TEMP%\redship-p6-soak\soak-summary.json`
2. 把 `p6-soak-start.png` / `p6-soak-reconnected.png`（若重启）/ `p6-soak-end.png` 拷到 `.agents\screenshots\p6\`
3. 根据 summary **生成/更新** `.agents\tasks\p6-prelive-polish\soak-report.md`（若你已手工编辑，会先备份为 `soak-report.md.bak`）

停止：

```powershell
.\scripts\run-p6-soak.ps1 -Stop
# 或
.\scripts\dev.ps1 -Stop
```

## 手动等价步骤（复用 plan §7）

```powershell
$V = Join-Path $env:TEMP 'redship-p6-soak'
New-Item -ItemType Directory -Force $V | Out-Null
# 安装 playwright@1.55.0 到 $V（见 run-p6-soak.ps1）
# spawn serve @8775 + vite @5180（--llm mock --danmaku mock）
# node scripts\p6-soak.mjs --minutes 65 --restartAt 30 --workdir $V --repo D:\Projects\redship
```

## 采样与判据（与 plan 一致）

| 项 | 要求 |
|---|---|
| 间隔 | t=0 起每 5 分钟，至 minutes（含） |
| 指标 | JS 堆 raw/post-GC、Nodes、Listeners、fps、后端 RSS、WS opens/closes/snapshots、vote/round 计数、console error、pageerror、context lost、viewport fill |
| 重启 | t=`restartAt` 杀后端，≤30s 内回 live，截 `p6-soak-reconnected.png` |
| 通过 | post-GC 堆斜率 < 1MB/10min 或 t=end ≤ 1.25×t=10；Nodes/Listeners 无失控；RSS 重启后以 t=restart+5 为基线 ≤1.25×；pageerror=0；无关 console error=0；context lost=0；fill≥5% |

## 后台跑法说明

`-Background` 用 `Start-Process` 拉起 node，stdout→`soak.out`，stderr→`soak.errlog`。预计墙钟 ≈ `Minutes + 2~5`（启动/截图开销）。全量约 **70 分钟**。期间勿在同机狂跑 `npm test`（抢 GPU/CPU 会压低 fps）。

## 既有产物（2026-10-19）

`.agents/screenshots/p6/` 已有 `p6-soak-start/reconnected/end.png` 与 `p6-smoke-*`，但 **无** `soak.jsonl` / `soak-report.md` 指标表 → 本轮报告标 `PENDING_SOAK`，需重跑一键脚本补齐。
