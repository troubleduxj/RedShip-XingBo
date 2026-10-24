# P6 预上线抛光 — 评审草稿

**verdict: PENDING_SOAK**（浸泡指标未齐；**不是** APPROVED）

评审日期草稿：2026-10-24（Asia/Shanghai）
依据：`plan.md` / `impl-notes.md` / `verify.md` / `docs/golive-checklist.md` / 工作区 diff

## 范围对照（产品官收窄：阶段 A+B）

| 关门项 | 状态 | 说明 |
|---|---|---|
| P6 代码修复（R6 H5 / R7 / R8 / D4） | 代码就绪，待本地 commit | contextGuard + ShipStage；overlay/xin/portrait 测试与实现 |
| `docs/golive-checklist.md` | 已有 | OBS 横/竖 URL、dev.ps1、故障表 |
| soak-report | **PENDING_SOAK** | 有 10-19 截图，无 jsonl 指标；一键脚本已落地 |
| 真机 OBS 横/竖彩排 | **需晓** | checklist 已写；本轮 agent 未操作 OBS |
| review 关掉 | 本草稿 | 浸泡通过前不得 APPROVED |
| 阶段 C（README 大改 / CI / remote） | 不挡关门 | 无 remote；本轮不做 |

## 本轮冒烟（2026-10-24 Asia/Shanghai）

- 
pm test：**1113** passed / 35 files / exit 0（~32s）
- backend pytest -q：exit 0（约 969 passed + 2 skipped，~203s）
- 未跑满 60min 浸泡；一键脚本已语法检查通过（
ode --check scripts/p6-soak.mjs）

## 已验证（verify.md / impl-notes，第 1 轮）

- `npm test`：35 files / **1113** passed
- `npm run build`：exit 0
- backend pytest：全绿（exit 0）
- R6：空窗判定为镜头阻尼 + headless 低帧；截图规程 detail≥0.02
- R6/H5：WebGL context lost → GlBoundary + remount；单测 3 条
- R7：DOM 实测与 OVERLAY 常量一致，相交面积 0
- 立绘：映射正确；失败 30s 重探；缺图占位
- LLM timeout 实锤：fallback 正常
- golive-checklist：已写

## 未闭合

1. **60min 浸泡指标表**（本轮禁止伪造）→ 跑 `.\scripts\run-p6-soak.ps1 -Minutes 65 -RestartAt 30 -Background`
2. **真机 OBS** 横 1920×1080 / 竖 1080×1920 按 checklist 彩排（需晓）
3. plan checklist 勾选与 §8 后端耐力（可选，不挡阶段 A 代码提交）

## 改动清单（建议入库）

**适合 commit（P6 修复 + 文档/任务）：**

- `src/ship3d/contextGuard.ts`（新）
- `src/ship3d/__tests__/contextGuard.test.ts`（新）
- `src/ship3d/ShipStage.tsx`
- `src/live/portrait.ts` / `xinSchedule.ts`
- `src/live/__tests__/{expression,overlay,xinSchedule}.test.ts`
- `docs/golive-checklist.md`
- `.agents/tasks/p6-prelive-polish/{plan,impl-notes,verify,resume-brief,soak-plan,soak-report,review}.md` + `review.json`
- `scripts/{run-p6-soak.ps1,p6-soak.mjs}`

**不要入库：**

- `.kiro/`（本地工作流；含绝对路径）
- `.agents/screenshots/`（已 gitignore）
- `.env` / 任何 key（已 gitignore）
- `public/portraits/*.png` / `public/models/*.glb`（本轮无改动；保持既有跟踪即可）

## 建议 commit message

```
fix(live): P6 prelive polish — context guard, schedule prune, portrait retry

- WebGL context lost remount (GlBoundary + watchContextLoss)
- xinSchedule PLAYED_MAX prune; portrait failure retry 30s
- overlay/expression/xinSchedule tests; golive-checklist
- soak one-click scripts + PENDING soak-report / review draft
```

## 阻塞（需晓或产品官）

- 真机 OBS 彩排签字
- 浸泡全绿后把本文件 verdict 改为 APPROVED（或 CHANGES_REQUESTED）并更新 `review.json`
- 旧四页 / README 大改：产品已拍板本期不管开播验收

## 下一步（父代理）

1. 本机 commit（若本轮已 commit，记录 hash）
2. 后台启动 65min soak；晓做 OBS 横/竖彩排
3. soak-report 指标通过后更新 review → APPROVED + review.json
