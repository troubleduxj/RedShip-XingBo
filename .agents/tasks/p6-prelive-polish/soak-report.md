# P6 浸泡报告

**状态: PASS**（对照 `soak-plan.md`；人工复核 2026-10-24 Asia/Shanghai）  
**完成时间**: 2026-10-24 14:31:17 Asia/Shanghai（UTC 06:31:17）  
**参数**: minutes=65, restartAt=30, front=5180, back=8775, llm=mock, seed=20260601

生成：`.\scripts\run-p6-soak.ps1 -Minutes 65 -RestartAt 30 -Background` → `scripts/p6-soak.mjs` 写 jsonl/summary 后本报告再人工补判据。

## 环境

| 项 | 值 |
|---|---|
| 日期 | 2026-10-24（Asia/Shanghai） |
| Chromium | playwright headless + `--use-angle=d3d11` |
| Node / Python | Node v24.22.1 / venv Python 3.12.10 |
| 端口 | front 5180 / back 8775 |
| LLM | mock（无真实 key） |
| 种子 | 20260601 |
| 采样 | `%TEMP%\redship-p6-soak\soak.jsonl` |
| Summary | `%TEMP%\redship-p6-soak\soak-summary.json` |

## 截图

| 文件 | 说明 | PNG 非黑像素 fill（全图 / 中区） |
|---|---|---|
| `.agents/screenshots/p6/p6-soak-start.png` | 起点 | 60.9% / 69.3% |
| `.agents/screenshots/p6/p6-soak-reconnected.png` | t≈30 重连后 | 65.4% / 76.0% |
| `.agents/screenshots/p6/p6-soak-end.png` | 终点 | 63.0% / 66.2% |
| `%TEMP%\...\soak-shots\t05..t65.png` | 每 5 分钟采样图 | 均 >50% |

**说明**：jsonl 里 `fill` 列全程为 0.0%，是 headless 下对 WebGL canvas 做 `drawImage` 读回失败（无 `preserveDrawingBuffer`）的假阴性；Playwright 落盘 PNG 与像素统计证实视口有画，满足 fill≥5%。

## 采样表（每 5 分钟）

| t_min | JSHeap raw | post-GC | Nodes | Listeners | fps | backend RSS | opens/closes/snapshots | vote/round | console err | pageerror | ctx lost | fill(jsonl) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 59482804 | 36023692 | 364 | 991 | 33.5 | 37699584 | 3/1/1 | -/ - | 0 | 0 | 0 | 0.0%* |
| 5 | 51448272 | 40331480 | 403 | 993 | 52.5 | 38285312 | 3/1/1 | 5/20 | 0 | 0 | 0 | 0.0%* |
| 10 | 55755008 | 41234404 | 372 | 993 | 23.0 | 38531072 | 3/1/1 | 10/36 | 0 | 0 | 0 | 0.0%* |
| 15 | 44581992 | 42219484 | 393 | 993 | 33.5 | 38125568 | 3/1/1 | 15/50 | 0 | 0 | 0 | 0.0%* |
| 20 | 53354032 | 42984812 | 479 | 997 | 29.0 | 38162432 | 3/1/1 | 21/65 | 0 | 0 | 0 | 0.0%* |
| 25 | 67358940 | 43795420 | 429 | 993 | 39.0 | 38330368 | 3/1/1 | 26/83 | 0 | 0 | 0 | 0.0%* |
| 30 | 54965152 | 44555544 | 368 | 993 | 27.0 | 37449728 | 8/6/2 | 31/98 | 0 | 0 | 0 | 0.0%* |
| 35 | 50413748 | 45244612 | 361 | 993 | 25.0 | 38060032 | 8/6/2 | 35/114 | 0 | 0 | 0 | 0.0%* |
| 40 | 61702656 | 45958568 | 327 | 993 | 20.0 | 38330368 | 8/6/2 | 40/131 | 0 | 0 | 0 | 0.0%* |
| 45 | 73696280 | 47217728 | 409 | 993 | 13.0 | 38821888 | 8/6/2 | 45/147 | 0 | 0 | 0 | 0.0%* |
| 50 | 58125996 | 48254384 | 390 | 993 | 22.0 | 39038976 | 8/6/2 | 50/160 | 0 | 0 | 0 | 0.0%* |
| 55 | 63272468 | 48863188 | 370 | 993 | 27.5 | 38821888 | 8/6/2 | 56/176 | 0 | 0 | 0 | 0.0%* |
| 60 | 58122864 | 49567312 | 358 | 993 | 61.0 | 38109184 | 8/6/2 | 61/192 | 0 | 0 | 0 | 0.0%* |
| 65 | 71513024 | 50146432 | 382 | 993 | 11.5 | 38035456 | 8/6/2 | 67/205 | 0 | 0 | 0 | 0.0%* |

\* jsonl 读回假阴性；见上节 PNG fill。

## 重连

- t=30 杀后端 → 新 pid → `reconnectMs=1004`（≤30s）✓
- 快照重下：opens/closes/snapshots 3/1/1 → 8/6/2（+1 snapshot）✓
- 截图：`p6-soak-reconnected.png`

## 判据结论（soak-plan.md）

| 判据 | 结果 | 说明 |
|---|---|---|
| post-GC 斜率 <1MB/10min **或** t=end ≤1.25×t=10 | **PASS** | 斜率 ≈1.58 MB/10min（未过）；t65/t10=50146432/41234404 ≤1.25×（51543005）✓ |
| Nodes / Listeners 无失控 | **PASS** | Nodes 382≤1.2×372；Listeners 993 持平 |
| RSS 重启后 t65 ≤1.25×t35 | **PASS** | 38035456 / 38060032 ≈0.999 |
| pageerror=0 | **PASS** | 全程 0 |
| 无关 console error=0 | **PASS** | 全程 0 |
| context lost=0 | **PASS** | 全程 0 |
| fill≥5% | **PASS** | 以落盘 PNG 像素为准（均>50%）；jsonl fill 列不可信 |
| 重连 ≤30s | **PASS** | 1004 ms |

**总评：PASS** → 可据此关浸泡门；不得伪造。

已知限制：headless fps（最低 11.5）不代表 OBS 真机帧率；后端重启会重置剧情进度。

## 后端耐力（plan §8，可选，不挡本轮 A）

| 项 | 结果 |
|---|---|
| fast-forward 500/2000/8000 | 未跑（可选） |
| `--run 300 --llm mock` | 未跑（可选） |
| 加速 serve 15min | 未跑（可选） |

## 一键复核

```powershell
cd D:\Projects\redship
Get-Content $env:TEMP\redship-p6-soak\soak-summary.json
Get-Content .agents\tasks\p6-prelive-polish\soak-report.md
# 重跑：
.\scripts\run-p6-soak.ps1 -Minutes 65 -RestartAt 30 -Background
```