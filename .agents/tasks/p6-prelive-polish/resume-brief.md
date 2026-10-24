# P6 直播前收尾：续跑说明

上一次运行（wf_b54b27da41ea146c）的计划和准备步骤已完成，实现步骤因“Invalid model ID”中断，留下了部分改动。

## 必读
- 计划：d:\Projects\redship\.agents\tasks\p6-prelive-polish\plan.md，共 11 个条目，按计划执行。
- 未提交的部分改动需先 `git diff` 审阅，正确的部分保留，再补全：
  - src/live/__tests__/{expression,overlay,xinSchedule}.test.ts
  - src/live/portrait.ts
  - src/live/xinSchedule.ts
  - src/ship3d/ShipStage.tsx
  - 新增：src/ship3d/contextGuard.ts
- Playwright 已不在 P5 临时目录，需要重装。装在临时目录或 .agents 下，版本锁定精确，不要加进项目 package.json。
- P5 参考：d:\Projects\redship\.agents\tasks\p5-realtime-integration\（plan.md / review.md）。

## 6 项任务
1. R6：截图中 3D 视口空白。必须在真实无头浏览器里复现，判断是 bug 还是截图环境问题，然后修复，直到截图里能看到船体，并记录原因。不能只读代码下结论。
2. R7：在 1920×1080 和 1080×1920 下，投票面板不能遮挡中央舞台；对白框、薪旁白 ticker、投票面板三者互不重叠。用截图和 DOM 包围盒数值证明。计划里提到 R7 可能已经修好，同样要实测。
3. R8：给 LiveXin 的修复补 vitest 单测，放在 src/live/__tests__/。
4. 立绘：public/portraits/<id>_<expr>.png 共 48 张，需确认在对白框中正确显示、压力到表情的映射正确、缺图时回退到占位。截图至少 3 张，覆盖不同角色或表情。
5. 压测：后端 serve 用 --llm mock，前端直播页在无头浏览器里实时运行累计 ≥60 分钟，可分段。每 5 分钟采样一次，记录 JS 堆、后端 RSS、WS 断线/重连次数、投票轮数、控制台错误数。中途重启一次后端，验证重连后快照能恢复。另外跑一次 --fast-forward 长场次。发现问题就修复并复测。报告写到 .agents/tasks/p6-prelive-polish/soak-report.md。
6. 写 docs/golive-checklist.md，包含：启动步骤（scripts\dev.ps1）、OBS 浏览器源 URL 和横/竖屏分辨率、环境变量名（只写名不写值）、故障排查（断线、LLM 超时后回退到 auto_agent/mock）。

## 项目信息
- 前端：`npm test`（基线约 1093 个）、`npm run build`
- 后端：在 backend 目录运行 `.\.venv\Scripts\python.exe -m pytest -q`（基线 971 passed / 2 skipped）。CLI 子命令：serve（WS 服务，地址 127.0.0.1，端口约 8765/8775）、--fast-forward N。
- 舞台页：/?page=ship&layout=landscape|portrait&debug=1
- 船员 ID：zhou_shenxing、lin_zhiwan、su_yan、a_li、chen_mo、lu_ye
- 表情：neutral、focused、warm、worried、stressed、breaking、angry、token

## 约束
- 禁止任何 git 写操作，只能用只读命令。
- 不得修改：docs/0*.md、art/ship/、art/characters/、public/models/*.glb、public/portraits/*.png。
- 新依赖锁定精确版本；API Key 只从环境变量读取；压测只用 mock，不调用真实 LLM；测试时禁用代理（本机 127.0.0.1:7897）。
- 不得占用或杀掉 5173 端口。结束后清理自己启动的进程和临时文件。
- draw call 预算：剖面 ≤400、竖屏立绘墙 ≤600、外观 ≤300。
- 截图保存到 .agents/screenshots/p6/，每张 ≤5MB。

## 验收
- `npm test`、`npm run build`、后端 pytest 全部通过。
- 评审员必须亲自打开截图并阅读 soak-report 里的数据，评审结论写入 review.md 和 review.json（字段 verdict: APPROVED 或 CHANGES_REQUESTED）。
