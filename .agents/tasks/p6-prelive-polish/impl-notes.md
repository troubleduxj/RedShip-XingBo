# P6 实现记录

## 第 1 轮（续跑 wf_a77127d7c9d976c7，brief 第 1–4、6 项；第 5 项压测由下一步做）

审阅了上一次留下的未提交改动，全部保留：overlay / xinSchedule / expression 的单测、`portrait.ts` 失败 30 s 重探、`xinSchedule.ts` 的 PLAYED_MAX 剪枝、`contextGuard.ts` 和 ShipStage 的 key 重挂。本轮补了以下内容：

- R6：在真实 headless Chromium 140 里复现了空白。原因是舱室镜头过渡期间剖切遮罩铺满画面，headless 只有 5–9 fps，过渡被拉长到 2–4 s，属于环境 / 时机问题，不是渲染 bug。截图方法改为等 3D 区 detail ≥ 0.02 再保存。
  H5 查出一个真问题：上下文丢失后 postprocessing 抛错，整个舞台连同叠层被卸载。修复为 lost 时先卸下场景，再加 `GlBoundary` 错误边界，restore 或 3 s 超时后重挂。新增 `src/ship3d/__tests__/contextGuard.test.ts`。证据见 verify.md。
- R7：横竖屏 DOM 实测与设计值一致，各项相交面积都是 0，没有改数值。
- 立绘：4 组预览、7 条真实台词，表情映射和 PNG 全部正确；缺图时回退到占位；portraits 404 为 0。
- 新增 `docs/golive-checklist.md`。LLM timeout 兜底已实测（`--run 30`，8 个事件回合全部 fallback）。
- 截图 14 张，在 `.agents/screenshots/p6/`。验证脚本和 Playwright 在 `%TEMP%\redship-p6-verify`，留给压测步骤用。本轮起的 8775 / 8776 / 5180 进程已停掉，5173 未碰。

命令与结果（顺序执行，不并行）：

| 命令 | 结果 |
|---|---|
| `npm test` | 35 files，1113 tests passed，退出码 0 |
| `npm run build` | 退出码 0，只有原有的 chunk 大小警告 |
| `cd backend; .\.venv\Scripts\python.exe -m pytest -q`（已去代理） | 全部通过，退出码 0 |

未做的事：dev.ps1 冒烟（plan 条目 10），留到浸泡步骤一起做。没有做任何 git 写操作。
