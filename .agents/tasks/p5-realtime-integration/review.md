# P5 审查（第 2 轮）：后端实时服务 × 3D 舞台联调

第 2 轮核对第 1 轮 5 条意见的修复。横屏对话框搬到底带左侧 x 24–544、y 866–1072，立绘停在框外上方 x 36–196、y 626–866，两者和中心 60% 区域（x 384–1536、y 216–864）都不相交，新增 `overlay.test.ts` 把这条几何约束锁住。占位立绘的表情标签移到了顶部单独一行。`--allow-remote` 且没设 token 时多打一条点名 debug 角色的警告。暂停时如果没有计时中的等待，`remaining_ms` 归零。流式中途、disabled 选项、后端真实 alert 三项运行期证据都补上了。复测时还发现并修掉了 `LiveXin` 里「预告插队吞掉排队播报」的接缝 bug。

Watch for：第 2 轮三张横屏截图（live 台词、OBS、disabled 选项）里 3D 视口没渲染出来（confirmed），「不挡主体」在渲染完整的画面里只有立绘预览全景那张能证明；横屏投票面板仍压中心区右缘 76 px（confirmed，验证已自述）；`LiveXin` 修复没有单测（confirmed）。三条都不阻塞。

**Verdict**: APPROVED

## High-level view

R1 修复只动了 plan §6.5 授权的版面表 `OVERLAY`，又加了 `dock` 和字号两个参数。`dialogueGeometry()` 由 `DialogueBox` 和测试共用，所以测试锁住的几何就是实际渲染的几何。竖屏数值没变。`p5-r2-preview-landscape.png` 是一张渲染完整的横屏全景，台词框落在 ShipMap 左边的空档里，立绘在船体左下方的空白处，没有压住船体或船员名牌。

R3 / R4 是小改动。警告文本只带环境变量名，不带值。`_remaining` 置 0 只在 `_deadline is None` 时发生，`_wait` 的暂停分支照旧重写剩余时间，所以真实计时不受影响。两条都加了针对性测试。

`LiveXin` 修复去掉了 `run.key` 随插队条目抬高的那一步。这样上一回合排着没播的 system / alert 不会再被 `lastKey` 跳过。插队的预告靠 `played` 集合按 id 去重，不会重播。逻辑能自洽，但它藏在 rAF 闭包里，没有自动化测试，只有一次运行期采样作为证据。

我重跑了验证：前端单独跑 `npm test`，33 文件 1093 例全过；`npm run build` 0 错误；后端全量 pytest 971 passed、2 skipped、0 failed，没有跑 `-m live`。修改范围和第 1 轮一致：docs / art / package.json / package-lock.json / public/models 都没有 diff，`public/` 只多了 `portraits/README.md`，`scripts/` 只有 `dev.ps1`。

<details>
<summary>Issues (3)</summary>

1. **横屏台词截图 3D 视口空白**（non-blocking，confirmed）：`p5-r2-dialogue-landscape.png`、`p5-r2-obs-landscape.png`、`p5-r2-vote-disabled.png` 的单视图都是空的深色底，p5-verify.md 没提。下次跑运行期验证时，补一张 OBS 横屏 live 台词截图，要等舱室画面渲染出来再拍，或者在 verify 里注明原因。
2. **横屏投票面板压中心区右缘**（non-blocking，confirmed）：面板 x 1460 起，中心区右缘是 1536，事件预告 / 结果期的事件舱镜头里重叠 76 px 宽。可以改成 x 1540、w 356（窄版排版要先确认），或者请用户在 plan §6.5 里接受这个例外。
3. **`LiveXin` 排播逻辑无单测**（non-blocking，confirmed）：「插队不吞排队条目」只有 `r2b.mjs` 的一次实测。建议把 rAF 里的选条 / 收尾逻辑抽成纯函数，补一个用例：result 播放中预告插队，之后 system 和 alert 仍按顺序播出。

</details>

<details><summary>Details</summary>

### 横屏版面修复与证据质量

`OVERLAY.landscape.dialogue = {x 24, y 866, w 520, h 206}`，`portrait.dock = 'above'`，所以立绘相对框是 `(12, −240)`，绝对位置是 x 36–196、y 626–866。`overlay.test.ts` 先断言中心区等于 `{384, 216, 1152, 648}`，再断言框和立绘与中心区的相交面积都是 0、框下缘不超过 ShipMap 底、框右缘 ≤ 550（剖面图约从 553 起）。这条约束现在是回归测试，不再只靠截图核对。

```
横屏 1920×1080
 y 216 ┌──────────── 中心 60% (384–1536) ────────────┐┌投票面板 1460–1896┐
       │                                             ││  ← 重叠 76 px    │
 y 626 ┌立绘┐                                        ││                  │
 y 864 └────┘──────────────────────────────────────┘└──────────────────┘
 y 866 ┌对话框 24–544┐   ShipMap 剖面 (≈553–1140)       船员列表
 y1072 └─────────────┘
```

运行期截图只说明了一半问题。`p5-r2-preview-landscape.png`（CAM-A-00 全景）渲染完整，能看出框和立绘都落在空白区。但 live 台词那张（预告期，事件舱镜头）、OBS 那张（结果期，安保室）和 disabled 选项那张（B-11）的 3D 视口都是空的。同一轮 `p5-r2-alert.png` 的 B-11 渲染正常，而这轮只改了 DOM 叠层，所以更可能是 headless 截图时机或 WebGL 的问题，不像是回归（likely）。不过「OBS 输出里台词不挡船员」这件事，目前没有一张渲染完整的舱室画面能证明。几何上的证据已经足够，所以不阻塞。

投票面板 x 1460–1896，压进中心区 76 px。第 1 轮的审查没有单列这一点，p5-verify.md 已知限制 2 和第 2 轮「看过但没改」都提到了。投票期单视图是 B-11，主体在左中部，不受影响；但预告和结果期单视图是事件舱 `cams[0]`，这时面板同样在场。按 plan §6.5 字面要求这是一处小违规，记为 non-blocking。

### `LiveXin` 播报排期

旧逻辑在条目更新时执行 `run.key = Math.max(run.key, entry.key)`。插队的虚拟预告转成真实 xin（key 较大）后，`run.key` 被抬高，收尾时 `lastKey` 也跟着跳过去，排在中间的 system / alert 就永远不会播。新逻辑里，虚拟条目开播时 `run.key = run.lastKey`，之后不再抬高。真实预告 xin 和虚拟条目同 id，已经记在 `played` 里，后续 pending 过滤会跳过它。被打断的 result 也在 `played` 里，不会续播，这和修复前一致。剩下的风险是这段状态机没有测试，后续改队列策略（`xinBacklog`、重连补播）时容易再出同类问题。

### R3 / R4 核对

`remote_warnings()` 在没有 token 时返回两条警告，第二条点名 debug 角色、pause / step、`--require-token` 和变量名。`test_remote_without_token_warns_about_debug_role` 覆盖了有 token 和没 token 两种情况。README 安全章节同步补了一句。行为上仍然不强制 token，符合 D9。

`control(pause)` 现在只在首次暂停时写 `_remaining`。有计时中的等待就冻结剩余时间，没有就置 0。`test_pause_without_running_wait_shows_no_stale_remaining` 先制造一个旧值，再在没有等待时暂停，断言快照里 `remaining_ms == 0`。

### 复跑观察

`npm test` 和后台 pytest 并行时跑了两次：一次 1093 例全过，但报了 1 个 Errors；另一次 `followCamera.test.ts` 的一个用例 5482 ms 超过 5 s 超时。`followCamera.test.ts` 不在本次 diff 里，单独重跑全过，所以这算既有的负载敏感问题，不在审查范围内。如果 CI 会并行跑前后端测试，可以考虑给这个用例加大 timeout。

</details>

<details>
<summary>File map</summary>

第 2 轮改动：
- `src/live/live.config.ts`：横屏对话框矩形、`PortraitDock`、`DialogueFont`、`SUBJECT_FRAC`、`dialogueGeometry()`
- `src/live/ui/DialogueBox.tsx`：立绘位置和字号改读配置
- `src/live/ui/PortraitPlaceholder.tsx`：表情标签移到顶部单独一行
- `src/live/ui/LiveXin.tsx`：去掉 `run.key` 抬高，插队预告不再吞排队播报
- `src/live/__tests__/overlay.test.ts`（新）：横屏 / 竖屏叠层几何约束
- `backend/redship_engine/live/cli_serve.py`：`remote_warnings()`
- `backend/redship_engine/live/session.py`：pause 时没有等待就把 `_remaining` 置 0
- `backend/tests/test_live_server.py`、`test_live_session.py`：两条对应用例
- `backend/README.md`：安全章节补一句
- `.agents/tasks/p5-verify.md`：新增「修复 · 第 2 轮」章节；截图 `.agents/screenshots/p5/p5-r2-*.png`

P5 全量范围见第 1 轮 file map：`backend/redship_engine/live/*`、`rule_engine.py`、`narrative/*`、schemas / data、`src/live/**`、`src/ship3d/**`、`src/types.ts` 等，以及点名例外 `scripts/dev.ps1`、`public/portraits/README.md`、`task-ship3d-p4/features/FEAT-001.json`。

完整 diff：`git -C d:\Projects\redship diff 1a905d5`，外加 `git status --short` 列出的未跟踪文件。

</details>
