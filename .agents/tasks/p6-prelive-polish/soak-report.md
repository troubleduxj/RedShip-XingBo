# P6 浸泡报告

**状态: PENDING_SOAK**（本轮未跑满 60 分钟；截图存档 ≠ 指标齐全）

生成说明：跑完 `\scripts\run-p6-soak.ps1 -Minutes 65 -RestartAt 30` 后由 `scripts/p6-soak.mjs` 自动覆写本文件。也可短冒烟：`-Minutes 5 -RestartAt 0`。

## 环境（待填）

| 项 | 值 |
|---|---|
| 日期 | — |
| Chromium mode / renderer | d3d11 /（跑后填） |
| Node / Python | （本机） |
| 端口 | front 5180 / back 8775 |
| LLM | mock（禁止真实 key） |
| 种子 | 20260601 |

## 既有截图（2026-10-19，无 jsonl）

| 文件 | 说明 |
|---|---|
| `.agents/screenshots/p6/p6-soak-start.png` | 起点 |
| `.agents/screenshots/p6/p6-soak-reconnected.png` | 中途重连后 |
| `.agents/screenshots/p6/p6-soak-end.png` | 终点 |
| `.agents/screenshots/p6/p6-smoke-*.png` | 短冒烟 |

**缺口**：无 `soak.jsonl` / `soak-summary.json`，无法复核堆斜率、RSS、pageerror、context lost。需重跑一键脚本。

## 采样表（每 5 分钟）— 待跑后填充

| t_min | JSHeap raw | post-GC | Nodes | Listeners | fps | backend RSS | opens/closes/snapshots | vote/round | console err | pageerror | ctx lost | fill |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | | | | | | | | | | | | |
| … | | | | | | | | | | | | |
| 65 | | | | | | | | | | | | |

## 重连

- t=30 杀后端 → 预期 ≤30s 回 live
- 重连耗时：—
- 快照重下：—

## 后端耐力（plan §8，可选补跑）

| 项 | 命令要点 | 结果 |
|---|---|---|
| fast-forward 500/2000/8000 | `python -m redship_engine --fast-forward N --seed 20260601` | PENDING |
| `--run 300 --llm mock` | narrative_log 完整 | PENDING |
| 加速 serve 15min | `--time-scale 20` | PENDING |

## 判据结论

**PENDING_SOAK** — 不得据此写 APPROVED。通过条件见 `soak-plan.md`。

## 一键复跑

```powershell
cd D:\Projects\redship
.\scripts\run-p6-soak.ps1 -Minutes 65 -RestartAt 30 -Background
# 约 70 分钟后检查：
Get-Content $env:TEMP\redship-p6-soak\soak-summary.json
# 报告：.agents\tasks\p6-prelive-polish\soak-report.md
```
