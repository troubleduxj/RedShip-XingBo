# P6 直播前收尾 · 实施计划（施工唯一依据）

> 状态更新 2026-10-24：条目 1–6、10 已完成（见 verify.md / impl-notes.md）；7–9、11 待浸泡与收尾（PENDING_SOAK）。

工作区：`d:\Projects\redship`（main，HEAD 26ea817，无 worktree，直接在这里改）。
本计划是 coder 的唯一施工依据；审查方按本文件 §5 的验收清单核对，结论写到 `d:\Projects\redship\.agents\tasks\p6-prelive-polish\review.json`（顶层 `"verdict": "APPROVED" | "CHANGES_REQUESTED"`）。

## 0. 探索结论（规划时实际读过的代码与产物）

| 事项 | 现状（已核对） | 对 P6 的含义 |
|---|---|---|
| P5-R6 3D 视口空白 | `.agents/screenshots/p5/p5-r2-obs-landscape.png` 等 6 张：单视图区域是纯深色底，叠层（投票、对话、ShipMap）正常。同轮 `p5-r2-alert.png`（B-11）、`p5-r2-preview-landscape.png` 正常。P5 的 Playwright 目录 `%TEMP%\redship-p5-verify` 已在 finalize 删除（p5-verify.md「清理」节），脚本需要重写 | 必须在真实 headless Chromium 中复现并定因（§2 条目 3） |
| P5-R7 投票面板压中心 | **P5 第 3 轮已修**（p5-verify.md「P5-R7 修复」节）：`src/live/live.config.ts` `OVERLAY.landscape.vote = {x 1540, y 84, w 356, h 780}`，`overlay.test.ts` 已有「横屏投票面板在中心 60% 区右侧」用例。`p5-realtime-integration/review.json` 是第 2 轮的旧结论 | P6 只补：竖屏几何断言、播报条与对话框 / 投票面板不重叠断言、运行期 DOM 实测与截图（3D 视口渲染完整的那种） |
| P5-R8 LiveXin 单测 | **P5 第 3 轮已抽出** `src/live/xinSchedule.ts`（纯函数 `xinTick`），`src/live/__tests__/xinSchedule.test.ts` 已有 P5-R8 用例「result 播放中预告插队，之后排队的 system / alert 仍按顺序播出」 | P6 补边界用例 + 修一处无界增长（`run.played` 只增不删，见条目 2） |
| 立绘 | `public/portraits/` 48 张 PNG（1024×1536，最大 329 KB）+ README.md。`src/live/portrait.ts` 每个 URL 一次会话只探测一次，**失败结果永久缓存**；`DialogueBox.tsx` 命中显示 `<img data-testid="portrait-img">`，否则 `PortraitPlaceholder`（`data-testid="portrait-placeholder"`）；表情由 `expression.ts` + `expression.config.ts` 规则表求出（critical→breaking、high→stressed、elevated→worried…） | 运行期取证 ≥3 组；把「失败永久缓存」改成失败结果 30 s 后可重探（OBS 长时间运行时一次瞬时失败不应让该立绘整场变占位） |
| 后端 | `serve` 参数见 `backend/redship_engine/live/cli_serve.py`：`--port --tick-seconds --time-scale --danmaku off|mock --allow-origin --out-dir --init-state --llm --llm-config --seed --max-rounds`。session 的 `_recent_xin` / `_recent_dialogue` 是 `deque(maxlen)`。`cli.py`：`--fast-forward N` 不加载 llm.yaml；`--run N --llm mock` 走叙事层 | 浸泡测试用 `--llm mock`、临时 `--out-dir` |
| 一键启动 | `scripts/dev.ps1`：`-Port -FrontPort -TickSeconds -TimeScale -Danmaku -Llm -Stop`，PID 写 `%TEMP%\redship-dev.pids`，端口占用时拒绝启动 | 清单引用它；验证用 `-Port 8775 -FrontPort 5180` |
| 环境变量名 | `backend/.env.example`：`OPENAI_API_KEY`、`DEEPSEEK_API_KEY`、`CUSTOM_LLM_API_KEY`、`REDSHIP_WS_TOKEN`；前端 `VITE_STAGE_WS_URL`（`live.config.ts resolveStageUrl`）；URL 参数 `ws`、`token`、`layout`、`debug`、`live=0` | 写入上线清单（只写名字） |
| 叠层几何 | 横屏 1920×1080：「薪」条 y 0–64（`XinTicker` 高 `64*s`，两种版式都是 64）、ShipMap `LANDSCAPE_MAP` y 880–1080、对话框 {24,866,520,206}、立绘 x 36–196 y 626–866、投票 {1540,84,356,780}。竖屏 1080×1920：ShipMap / 竖屏投票面板 {0,134,1080,250}、监控墙三路 `MONITOR_WALL.feeds` y 400/904/1408（h 488）、对话框 {24,1648,1032,248}（P5 plan §6.5 既定：第 3 路下半，导播把第 3 路分给最低优先轮换镜头） | 安全区定义见 §1 D3 |
| 测试命令 | 前端 `npm test`（vitest 3.2.4，现 1093+ 例）、`npm run build`（`tsc -b && vite build`）；后端在 `backend` 目录 `.\.venv\Scripts\python.exe -m pytest -q`（971 passed / 2 skipped） | `npm test` 与 pytest **不要并行**（P5 审查记录过 `followCamera.test.ts` 在负载下 5 s 超时） |
| Playwright 浏览器缓存 | `%LOCALAPPDATA%\ms-playwright` 下有 `chromium-1187`、`chromium_headless_shell-1187` 等多个版本；本 shell 的 `%TEMP%` = `C:\Users\duxia\AppData\Local\Temp` | 重装 playwright@1.55.0 到临时目录，跳过浏览器下载 |

## 1. 设计决定

- **D1 不重构 workflow 尾部。** 6 项里 3 项是运行期验证、彼此共享同一套 Playwright 脚本与前后端进程，拆成多个 FEAT 只会重复搭环境；代码改动很小。现有 setup + build-loop 按本计划执行即可。
- **D2 截图 / 浸泡工具放在临时目录，不进项目。** 目录 `$env:TEMP\redship-p6-verify`（下称 `$V`）。`npm install playwright@1.55.0 --save-exact`（设 `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1`，用缓存的 chromium-1187；若 1.55.0 报找不到浏览器，用 `chromium.launch({ executablePath })` 指向缓存里与版本匹配的 `chrome.exe`；仍不行才 `npx playwright install chromium`）。项目 `package.json` / lockfile 不动。
- **D3 安全区定义（R7 的验收口径）。** 横屏：画幅中心 60% = {384,216,1152,648}（沿用 `SUBJECT_FRAC`）。竖屏：画幅中心 60% = {216,384,648,1152}，另加「投票面板不压任何一路监控画面」。对话框与「薪」条（两版式 y 0–64）不相交；投票面板与「薪」条不相交。竖屏对话框在第 3 路下半是 P5 §6.5 既定设计，不改，在 verify.md 里写明。现有数值都满足，**预期不改 `OVERLAY` 数值**；若运行期 DOM 实测与设计坐标不符（比如缩放或 flex 溢出），才改 `live.config.ts` / `VotePanel.tsx`。
- **D4 立绘失败重探。** `portrait.ts` 成功结果永久缓存；失败结果记录时间，`PORTRAIT_RETRY_MS = 30000` 之后再次请求同一 URL 时重新探测。只改 `portrait.ts`，`DialogueBox` 的 `usePortraitHit` 不用改（每次换台词都会调 `probePortrait`）。
- **D5 `xinSchedule` 的 `played` 剪枝。** `run.played` 每条播报加一个 id、从不删除，直播一整天会持续增长。`played.size > 64` 时只保留当前 `xinItems(st)` 里出现的 id 和 `run.id`：store 的 xin 列表上限 20 条（`LIVE.xinMax`），不在列表里的条目不可能再被选中，所以剪枝不改变排期结果。
- **D6 浸泡驱动 = 一个 Node 脚本统管进程。** `$V\soak.mjs` 自己 spawn 后端和 vite（这样能在中途杀掉 / 重启后端，结束时统一 `taskkill /T /F` 清理），用 Start-Process 后台运行，输出 JSONL；coder 用 ≤25 分钟一段的 `Start-Sleep` 轮询，不受工具超时影响。这就是 dev.ps1 的「等价方式」；dev.ps1 本身另做一次启动 / 停止冒烟（条目 7）。
- **D7 端口固定。** 前端 5180（`--strictPort`），后端 8775；加速后端 8776。**绝不碰 5173**。起进程前先 `Get-NetTCPConnection -LocalPort <p> -State Listen` 确认空闲，被占就停下报告，不杀别人的进程。
- **D8 代理隔离。** 所有 shell 先执行：
  ```powershell
  'HTTP_PROXY','HTTPS_PROXY','ALL_PROXY','http_proxy','https_proxy','all_proxy' | % { Remove-Item "Env:$_" -ErrorAction SilentlyContinue }
  $env:NO_PROXY = '127.0.0.1,localhost'; $env:no_proxy = $env:NO_PROXY
  ```
  Chromium 启动参数带 `--no-proxy-server`（否则会用 Windows 系统代理）。soak.mjs spawn 子进程时同样删掉这些变量、设置 NO_PROXY。
- **D9 3D 视口「非空白」的判定（全计划通用）。** 在 Node 端 `page.screenshot()` 得到 PNG buffer，转 base64 交回页面：`createImageBitmap` 画到 2D canvas，`getImageData` 统计单视图区域（横屏 y 70–860、x 0–1530，排除对话框 / 立绘 / 投票面板矩形；竖屏取三路 feed 矩形）里与背景色 `PALETTE.background` 的 RGB 距离 > 24 的像素占比。**占比 ≥ 5% = 有画面**，< 1% = 空白，中间值记为可疑并人工看图。所有截图都记录这个数值。不加依赖。

## 2. 实施条目（按依赖排序）

- [x] 1. 叠层几何单测补全（R7 的自动化部分）。
      在 `src/live/__tests__/overlay.test.ts` 追加用例，沿用文件里的 `overlap()` 和 `describe('叠层版面（plan §6.5）')` 风格：
      (a) 竖屏 `OVERLAY.portrait.vote` 与竖屏画幅中心 60% {216,384,648,1152} 相交面积 0，与 `MONITOR_WALL.feeds` 三路相交 0，且等于 `MONITOR_WALL.map`；
      (b) 两种版式：「薪」条矩形 {0,0,W,64} 与对话框、立绘、投票面板相交 0；
      (c) 横屏投票面板底边 ≤ `LANDSCAPE_MAP.y`（不压 ShipMap）；
      (d) 竖屏对话框完全落在 `MONITOR_WALL.feeds[2]` 内（锁住 §6.5 既定设计）。
      不改 `OVERLAY` 数值（D3）。
      Files: `src/live/__tests__/overlay.test.ts`
      Verify: `npx vitest run src/live/__tests__/overlay.test.ts` 全过；`npm test` 全过。

- [x] 2. `xinSchedule` 边界单测 + `played` 剪枝（R8 补强，D5）。
      `src/live/xinSchedule.ts`：在 `xinTick` 里选下一条之后（`run.played.add` 之后）加剪枝：`if (run.played.size > PLAYED_MAX) { const keep = new Set(list.map(x => x.id)); if (run.id) keep.add(run.id); for (const id of run.played) if (!keep.has(id)) run.played.delete(id); }`，导出 `PLAYED_MAX = 64`，更新文件头注释一行。
      `src/live/__tests__/xinSchedule.test.ts` 追加（沿用 `play()` / `xin()` / `previewEvent()` 辅助函数）：
      (a) 连续两个回合都在 result 播放中预告插队，两回合排队的 system / alert 全部按 key 顺序播出，log 精确断言；
      (b) 被预告打断的 result 不会在预告结束后重播；
      (c) 模拟 300 个回合（每回合 system + result，`src.xin` 按 `LIVE.xinMax`=20 截尾，与 liveStore 的 `cap` 一致），结束时 `run.played.size ≤ PLAYED_MAX + 1`，且 log 里没有重复 id、没有漏播（backlog 规则内）；
      (d) 重连快照（`snapshots` +1）后，剪枝过的 run 只补播最后一条，不重播旧条目。
      Files: `src/live/xinSchedule.ts`、`src/live/__tests__/xinSchedule.test.ts`
      Verify: `npx vitest run src/live/__tests__/xinSchedule.test.ts` 全过（原有 6 例不改、仍过）；`npm test` 全过。

- [x] 3. 立绘失败重探（D4）。
      `src/live/portrait.ts`：`known` 改存 `{ ok: boolean; at: number }`；`portraitKnown(url, now = Date.now())` 返回 ok（失败且已过期返回 `undefined`，让组件先显示占位再重探）；`probePortrait(url, make?, now = Date.now())` 命中缓存时，若是失败且 `now - at ≥ PORTRAIT_RETRY_MS` 就丢掉缓存重新探测。导出 `PORTRAIT_RETRY_MS = 30000`。签名对现有调用方（`DialogueBox.tsx`、`expression.test.ts`）保持兼容。
      在 `src/live/__tests__/expression.test.ts` 的立绘用例旁追加：失败后 30 s 内不重发请求、30 s 后重发且成功后转为 true 并永久缓存；成功结果不会重探。
      Files: `src/live/portrait.ts`、`src/live/__tests__/expression.test.ts`
      Verify: `npx vitest run src/live/__tests__/expression.test.ts` 全过；`npm test` 全过；`npm run build` 0 错误。

- [x] 4. 搭建临时验证工具 `$V`（D2 / D8 / D9）。
      ```powershell
      $V = Join-Path $env:TEMP 'redship-p6-verify'; New-Item -ItemType Directory -Force $V | Out-Null
      cd $V; npm init -y | Out-Null; $env:PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD='1'; npm install playwright@1.55.0 --save-exact
      ```
      写 `$V\lib.mjs`：
      - `launch(mode)`：`chromium.launch({ headless: true, args: [...ARGS[mode], '--no-proxy-server', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })`；mode 至少有 `d3d11`（`--use-angle=d3d11 --ignore-gpu-blocklist`，即 P5 方法）、`newheadless`（同参数 + `channel: 'chromium'`，走完整 Chrome 的新 headless，而不是 headless_shell）、`swiftshader`（`--use-angle=swiftshader --enable-unsafe-swiftshader`）。
      - `open(browser, { layout, debug, port })`：viewport 横屏 1920×1080 / 竖屏 1080×1920、`deviceScaleFactor: 1`；`addInitScript` 包一层 `window.WebSocket`，在 `window.__p6` 里记 `opens / closes / snapshots / msgCount{type}`（解析 JSON 取 `type`），并给页面里所有 canvas 挂 `webglcontextlost` / `webglcontextrestored` 计数；收集 `console`（type=error）与 `pageerror` 到数组。URL：`http://localhost:5180/?page=ship&layout=<l>[&debug=1]&ws=ws://127.0.0.1:<port>/ws/stage`。
      - `viewportFill(page, png, rects)`：D9 的像素统计，返回 0–1。
      - `renderer(page)`：在页面里新建一个 WebGL 上下文读 `WEBGL_debug_renderer_info` 的 UNMASKED_RENDERER，记入结果。
      - `shot(page, name)`：截图到 `d:\Projects\redship\.agents\screenshots\p6\<name>.png`，截后检查文件 ≤ 5 MB。调试页截图前用临时 style 隐藏 `.ship3d-stats` 和调试面板（P5 做法）。
      Files: 只在 `$V`（不进项目）
      Verify: 用 `node $V\probe.mjs` 打开 `about:blank` 打印三种 mode 的 renderer 字符串，三种都能启动（或记录哪种不可用及报错）。

- [x] 5. P5-R6：真实浏览器复现并定因 3D 视口空白。
      起后端与前端（D7 / D8 已执行）：
      ```powershell
      cd d:\Projects\redship\backend
      Start-Process .\.venv\Scripts\python.exe -ArgumentList '-m','redship_engine','serve','--llm','mock','--port','8775','--tick-seconds','8','--seed','20260501','--danmaku','mock','--out-dir',"$V\serve-out",'--allow-origin','http://localhost:5180','--allow-origin','http://127.0.0.1:5180' -RedirectStandardOutput "$V\serve.log" -RedirectStandardError "$V\serve.err" -PassThru
      cd d:\Projects\redship; Start-Process cmd.exe -ArgumentList '/c','npm','run','dev','--','--port','5180','--strictPort' -RedirectStandardOutput "$V\vite.log" -RedirectStandardError "$V\vite.err" -PassThru
      ```
      （记下 PID 到 `$V\pids.txt`；venv 的 python.exe 是启动器，真正监听 8775 的是它的子进程，用 `(Get-NetTCPConnection -LocalPort 8775 -State Listen).OwningProcess` 取。）
      脚本 `$V\r6.mjs`，按顺序检验假设，每步把 `viewportFill`、`__p6` 计数、console error 写入 `$V\r6.json`：
      (H1 时机) 横屏 `debug=1`，等 `glb-loading` 消失；用 `window.__ship3d.focusRoom(<room>, 0)` 依次切到 P5 空白截图对应的镜头（事件舱 `cams[0]`、安保室 security、B-11 所在舱）和 3 个对照镜头，每次切换后在 0.2 / 1 / 3 / 8 s 各截一张算 fill；
      (H2 headless 实现) 同一流程在 `d3d11` 与 `newheadless` 两种 mode 各跑一遍；
      (H3 GPU 后端) 再用 `swiftshader` 跑一遍；
      (H4 真 bug) 若某镜头在所有 mode、等 8 s 后仍空白：用 debug 面板的 DC 读数和 `window.__ship3dProbe(0, 0)`（中心射线命中）判断是没画出东西还是画成黑，再读 `src/ship3d/scene/CameraRig.tsx`、`ship.config.ts` 对应 `ROOMS[room].cams`、`scene/interior/RoomCutMask.tsx` 定位原因并修复；
      (H5 上下文丢失) 在页面里 `canvas.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()`，1 s 后 `restoreContext()`，再等 5 s 截图算 fill，并记录 `__p6` 的 lost/restored 计数；另外检查 H1–H3 跑的过程里有没有自然发生的 context lost。
      结论处理：
      - 环境问题（例如 headless_shell 下首帧晚、需要等待 / 换 mode 才出画）→ 不改项目代码；把「能稳定出画的 mode + 截图前等待条件」定为 P6 截图方法，写进 `verify.md`，此后所有截图都用它，并且每张截图的 fill ≥ 5%。
      - 真 bug（H4）→ 修代码，跑相关单测，重拍对比图（修前 / 修后）。
      - H5 恢复失败（restore 后视口仍空白）→ 这是直播事故级问题，修：在 `src/ship3d/ShipStage.tsx` 的 `Canvas onCreated` 里给 `gl.domElement` 挂 `webglcontextlost`（`preventDefault()`）和 `webglcontextrestored`，restored 或 lost 后 3 s 仍未恢复时用 `key` 递增重挂 `<Canvas>`；重测 H5 直到 restore 后 fill ≥ 5%。
      若改了 `src/ship3d/**`：用 `debug=1` 读 DebugPanel DC，确认剖面 ≤ 400、竖屏监控墙 ≤ 600、外观 ≤ 300，数值写进 verify.md。
      输出截图（都要 fill ≥ 5%）：`p6-r6-viewport-landscape.png`（OBS 横屏 URL，无 debug，舱室镜头 + 台词框在场）、`p6-r6-viewport-portrait.png`（竖屏监控墙三路）、`p6-r6-exterior.png`（外观，能看到船体）；若复现到空白，加 `p6-r6-before-<mode>.png`。
      Files: 视结论而定：可能 `src/ship3d/ShipStage.tsx` 或 `src/ship3d/scene/**`；结论写 `d:\Projects\redship\.agents\tasks\p6-prelive-polish\verify.md` 「P5-R6」节（原因、证据表：镜头 × mode × 等待时间 × fill）
      Verify: `node $V\r6.mjs` 结果里最终截图方法下所有镜头 fill ≥ 5%；如改了代码，`npm test` 全过、`npm run build` 0 错误。

- [x] 6. R7 运行期实测 + 立绘接入确认（条目 1、3、5 之后；沿用条目 5 的前后端与截图方法）。
      R7（`$V\r7.mjs`）：横屏 1920×1080 与竖屏 1080×1920 各开一页（无 debug，OBS 口径），等到投票期（`[data-testid=vote-panel][data-stage=voting]`）。取 `getBoundingClientRect()`：`vote-panel`、`dialogue-box`（有台词时）、`dialogue-portrait`、`xin-ticker` 的父条（`[role=status]` 顶条）、`canvas`。换算回设计坐标（除以 s = canvas 宽 / 1920 或 1080），断言：投票面板与 D3 安全区相交 0、对话框与「薪」条相交 0、投票面板与「薪」条相交 0、竖屏投票面板不压三路 feed。数值表写进 verify.md。截图：`p6-live-landscape.png`、`p6-live-portrait.png`（连上后常态）、`p6-vote-landscape.png`、`p6-vote-portrait.png`（投票期，票数在涨，`--danmaku mock` 出票）。DOM 实测若不满足 → 改 `src/live/live.config.ts` 的 `OVERLAY`（或 `VotePanel.tsx` 的溢出），同步更新条目 1 的单测。
      立绘（`$V\portrait.mjs`）：
      (a) 预览路径：`debug=1`，用调试面板 `portrait-crew` / `portrait-expr` / `portrait-show` 依次显示至少 4 组：`zhou_shenxing/neutral`、`lin_zhiwan/stressed`、`lu_ye/breaking`、`a_li/token`；每组断言 `[data-testid=portrait-img]` 存在、`src` 以 `/portraits/<crew>_<expr>.png` 结尾、`naturalWidth === 1024 && naturalHeight === 1536`，`dialogue-box` 的 `data-crew` / `data-expr` 与之一致。截图 `p6-portrait-<crew>-<expr>.png`。
      (b) 真实台词 + 高压映射：复制 `backend/redship_engine/data/init_state.yaml` 到 `$V\p6-init.yaml`，把 `lu_ye` stress 设 85（critical）、`zhou_shenxing` 设 65（high）、`lin_zhiwan` 设 40（elevated），另起后端实例 `--port 8776 --init-state $V\p6-init.yaml`（allow-origin 同上），页面 `&ws=ws://127.0.0.1:8776/ws/stage`。在页面里监听 `dialogue-box` 的属性变化，记录 (speaker, stress_tier from WS 帧, data-expr, img src)，断言映射符合 `EXPRESSION_RULES`（critical→breaking、high→stressed、elevated→worried，信物上升沿优先 token），且 img 命中真 PNG。至少截到 1 张 stressed 或 breaking 的真实台词：`p6-dialogue-real-portrait.png`（横屏 OBS 口径，3D 视口 fill ≥ 5%）。
      (c) 缺图兜底：`page.route('**/portraits/lu_ye_breaking.png', r => r.fulfill({ status: 404 }))` 后预览 `lu_ye/breaking`，断言出现 `[data-testid=portrait-placeholder][data-expr=breaking]`、无 pageerror；截图 `p6-portrait-fallback.png`。**不得删除或改动 `public/portraits/*.png`。**
      (d) 统计整个过程里 `/portraits/` 请求的 404 数（除 (c) 故意拦截外应为 0）。
      发现加载 / 映射 bug → 修 `src/live/portrait.ts` / `expression.config.ts` / `DialogueBox.tsx`，补单测。
      Files: 视结果而定（预期无代码改动）；证据写 verify.md「P5-R7」「立绘」两节
      Verify: 两个脚本的断言全过；截图都在 `.agents\screenshots\p6`，单张 ≤ 5 MB；console error / pageerror = 0（后端断开期间的 WebSocket 连接报错除外）。完成后停掉 8776 实例。

- [ ] 7. 60 分钟浸泡测试（D6）。
      先停掉条目 5/6 起的后端与 vite（`taskkill /T /F /PID`），确认 8775/5180 空闲。
      写 `$V\soak.mjs`，参数 `--minutes 65 --restartAt 30`，流程：
      1. spawn 后端：`backend\.venv\Scripts\python.exe -m redship_engine serve --llm mock --port 8775 --tick-seconds 8 --seed 20260601 --danmaku mock --out-dir $V\soak-serve --allow-origin http://localhost:5180 --allow-origin http://127.0.0.1:5180`（cwd = backend，env 去代理；stdout/stderr 追加到 `$V\soak-serve.log`）；spawn vite：`cmd.exe /c npm run dev -- --port 5180 --strictPort`（cwd = 项目根）。等 8775 和 5180 都在监听。
      2. 用条目 5 定下的截图 mode 启动 Chromium，开 **OBS 横屏 URL（无 debug）** 1920×1080；同一个 page 全程不重开（连续会话）。`page.context().newCDPSession(page)`。
      3. t = 0 起每 5 分钟采样一次（共 14 次，含 t=0 与 t=65），写一行 JSON 到 `$V\soak.jsonl`：`t_min`；CDP `Performance.getMetrics` 的 `JSHeapUsedSize`、`JSHeapTotalSize`、`Nodes`、`JSEventListeners`；接着 `HeapProfiler.collectGarbage` 后再取一次 `JSHeapUsedSize`（post-GC）；`performance.memory.usedJSHeapSize`；2 s rAF 计数算 fps；后端监听进程 RSS（`execFileSync('powershell', ['-NoProfile','-Command','(Get-Process -Id (Get-NetTCPConnection -LocalPort 8775 -State Listen).OwningProcess).WorkingSet64'])`，后端停机时记 null）；`__p6` 的 opens / closes / snapshots、`msgCount.vote_result`（投票回合数）、`msgCount.round`；累计 console error 数（另把后端停机窗口内含 `WebSocket` 的错误单独计数）；pageerror 数；context lost 数；截图到 `$V\soak-shots\t<NN>.png` 并算 D9 fill。
      4. t = 30 min：`taskkill /T /F` 后端进程树，记录时刻；20 s 后用相同参数重新 spawn；从重启时刻起轮询 `__p6.snapshots` 增加且 `opens` 增加，记录「重连耗时」（预期 ≤ 退避上限 15 s + 握手）；重连后 10 s 截图 `p6-soak-reconnected.png`（存到 `.agents\screenshots\p6`），并检查 `xin-ticker` 有 live 文本、舰时来自后端。注意：后端重启是新会话，剧情从初始状态重新开始（serve 无续档），这是预期行为，写进报告与上线清单。
      5. 结束：t=0 和 t=65 的截图另存 `p6-soak-start.png`、`p6-soak-end.png` 到 `.agents\screenshots\p6`；关浏览器；`taskkill /T /F` 后端与 vite 进程树；写 `$V\soak-summary.json`。
      运行：`Start-Process node -ArgumentList "$V\soak.mjs","--minutes","65","--restartAt","30" -WorkingDirectory $V -RedirectStandardOutput "$V\soak.out" -RedirectStandardError "$V\soak.errlog" -PassThru`，然后每次 `Start-Sleep -Seconds 1200` 左右轮询 `soak.jsonl`（单次工具调用不超过 25 分钟），直到 summary 出现。期间不要在本机跑 `npm test` / pytest（避免负载干扰 fps 与 followCamera 超时）。
      判定（写进报告）：post-GC JS 堆在 t=10→65 的线性回归斜率 < 1 MB / 10 min，且 t=65 ≤ 1.25 × t=10；`Nodes`、`JSEventListeners` 无单调增长（t=65 ≤ 1.2 × t=10）；后端 RSS 以重启后 t=35 为新基线，t=65 ≤ 1.25 × t=35，重启前 t=10→30 同样口径；pageerror = 0；停机窗口外 console error = 0；重启后在 30 s 内回到 live；全程 context lost = 0；每张 soak 截图 fill ≥ 5%。
      若不满足：用 CDP `HeapProfiler.takeHeapSnapshot`（存 `$V`，不进项目）对比 t=10 与 t=65 定位增长对象，修复对应代码（`src/live/**` / `src/ship3d/**` / `backend/redship_engine/live/**`），补单测，然后**从头重跑完整 65 分钟**。
      Files: `$V\soak.mjs`（临时）；如有修复则对应源文件 + 测试
      Verify: `$V\soak-summary.json` 存在且 `minutes ≥ 60`、同一 page 连续；以上判定全部满足。

- [ ] 8. 后端长剧情与加速 serve 浸泡（可在条目 7 结束后做；不要与条目 7 并行）。
      (a) fast-forward：在 `backend` 目录、去代理后依次跑 `.\.venv\Scripts\python.exe -m redship_engine --fast-forward <N> --seed 20260601 --out-dir $V\ff-<N>`，N = 500、2000、8000。用 PowerShell 循环每 0.5 s 读子进程（真正的 python 进程：`Get-CimInstance Win32_Process -Filter "ParentProcessId=<launcher pid>"`）`WorkingSet64`，记峰值与耗时；检查退出码 0、stdout/stderr 无 Traceback / rollback 行、输出 CSV 行数 = N。由输出里相邻回合的舰时差算出每回合的剧情时长，换算 N=8000 对应的剧情小时数（应远超「数小时」）。判定：峰值 RSS 不随 N 线性增长（8000 的峰值 ≤ 1.3 × 500 的峰值；若超出，用 `tracemalloc` 包一层 `redship_engine.cli.main([...])` 定位）。
      (b) 叙事层：`--run 300 --llm mock --seed 20260601 --out-dir $V\run-300`，同样记峰值 RSS、退出码 0、`narrative_log.jsonl` 行数合理。
      (c) 加速 serve：`serve --llm mock --port 8776 --tick-seconds 1 --time-scale 20 --danmaku mock --out-dir $V\fast-serve`，再用 venv 里的 `websockets` 写一个小客户端 `$V\fastclient.py`（hello role stage → 收 snapshot → 持续接收，计 `round` / `vote_result` 数，每 60 s 打印），跑 15 分钟，每分钟记后端 RSS。判定：RSS 在后 10 分钟斜率接近 0（t=15 ≤ 1.2 × t=5），回合数持续增长，无 error 帧、无断开。
      Files: 只在 `$V`
      Verify: 三组运行退出码 / 断言全过，数据进 soak-report.md。

- [ ] 9. 写浸泡报告 `d:\Projects\redship\.agents\tasks\p6-prelive-polish\soak-report.md`。
      内容：环境（Chromium mode 与 renderer 字符串、Node/Python 版本、端口、命令行——不写任何密钥）；60 分钟采样表（每 5 分钟一行：t、JS 堆 raw / post-GC、Nodes、Listeners、fps、后端 RSS、opens/closes/snapshots、vote 回合数、round 数、console error、pageerror、fill）；重启事件时间线与重连耗时；fast-forward 三档表（N、剧情时长、耗时、峰值 RSS）；`--run 300` 与加速 serve 表；判定逐条结论；发现的问题与修复（如有，附修复前后对比数据）；已知限制（headless 帧率不代表 OBS、后端重启剧情重置等）。用中文，简短。
      Files: `.agents/tasks/p6-prelive-polish/soak-report.md`
      Verify: 报告里每条判定都有对应数据行；数字与 `$V\soak.jsonl` 一致。

- [x] 10. 上线清单 `d:\Projects\redship\docs\golive-checklist.md`（中文，短，一页内）。
      章节：
      1. 开播前（`npm install` / backend venv 就绪、`npm test` 与 pytest 已过、端口 5173 若被占用就用 `-FrontPort 5180`）；
      2. 启动：`.\scripts\dev.ps1 -Llm mock|openai|deepseek|custom -Port 8765 -FrontPort 5180 -TickSeconds 60 -Danmaku off|mock`，停止 `.\scripts\dev.ps1 -Stop`；真实 LLM 的 custom 需要 `--base-url` / llm.yaml 的 `base_url`（照 backend/README 写，不臆造参数）；
      3. OBS 浏览器源：竖屏 1080×1920 `http://localhost:<FrontPort>/?page=ship&layout=portrait`、横屏 1920×1080 `…&layout=landscape`，非默认后端端口追加 `&ws=ws://127.0.0.1:<Port>/ws/stage`，启用 token 时追加 `&token=…`；FPS 60；不要带 `debug=1`；
      4. 环境变量名（只写名字）：`OPENAI_API_KEY`、`DEEPSEEK_API_KEY`、`CUSTOM_LLM_API_KEY`（provider ≠ mock 时需要，可放 `backend\.env`）、`REDSHIP_WS_TOKEN`（可选，serve 只读进程环境变量）、`VITE_STAGE_WS_URL`（可选，前端默认 WS 地址）；
      5. 常见故障：画面左上角回到机位标签 / 「薪」条不动 = 断线（前端按 1/2/4/8/15 s 退避自动重连，重连后按快照恢复；后端重启剧情会从头开始）；LLM 超时或报错 = 自动用模板兜底，回合照常推进（`timeout_seconds` / `budget` 见 llm.yaml），票数不足时决议显示「票数不足·自动决策」（`auto_agent_fallback`）；紧急切回 `-Llm mock`；端口被占（dev.ps1 拒绝启动，换端口，不要杀别人的进程）；3D 画面空白（按条目 5 的结论写处理办法，例如刷新浏览器源 / 检查硬件加速）；立绘显示占位（检查 `public/portraits/<id>_<表情>.png`，失败 30 s 后会重试）；
      6. 安全：服务只绑 127.0.0.1，无完整鉴权与加密，不要暴露到公网；`--allow-remote` 只用于可信局域网并配 token。
      写之前核对：LLM 兜底行为用一次临时配置实测——复制 `backend/redship_engine/data/llm.yaml` 到 `$V\llm-timeout.yaml` 把 mock `behavior` 改为 `timeout`，跑 `--run 3 --llm mock --llm-config $V\llm-timeout.yaml --out-dir $V\run-timeout`，确认退出码 0、narrative_log 里 `fallback: true`。dev.ps1 冒烟：`Start-Process powershell -ArgumentList '-NoProfile','-File','scripts\dev.ps1','-Port','8775','-FrontPort','5180','-TickSeconds','8'`，确认打印的 URL 与清单一致、两个端口在监听，再 `.\scripts\dev.ps1 -Stop`，确认端口释放。
      Files: `docs/golive-checklist.md`（新文件；**不要动 `docs/0*.md`**）
      Verify: 清单里每条命令、URL 参数、变量名都能在 `scripts/dev.ps1`、`backend/.env.example`、`src/live/live.config.ts`、`backend/README.md` 里找到对应；文件中不含任何密钥值。

- [ ] 11. 收尾：最终回归、记录与清理。
      (a) 顺序执行（不并行）：`npm test`（全过，记录文件数 / 用例数）→ `npm run build`（0 错误）→ `cd backend; .\.venv\Scripts\python.exe -m pytest -q`（去代理后执行；全过，不跑 `-m live`）。
      (b) `verify.md` 汇总：环境、每条目结论与证据、截图清单（文件名 + 大小 + fill）、测试结果、改动文件清单。
      (c) 改动范围自检：`git status --short` 与 `git diff --stat`（只读）——不应出现 `docs/0*.md`、`art/ship/`、`art/characters/`、`public/models/*.glb`、`public/portraits/*.png`、`package.json`、`package-lock.json` 的变更；`backend/out/` 下无新产物（serve 输出都在 `$V`）。
      (d) 清理：确认 soak.mjs 与各脚本起的进程都已结束（按 `$V\pids.txt` 与 netstat 核对 8775 / 8776 / 5180 无监听；**不碰 5173 和不是本任务起的进程**）；`$V` 整个删除（PowerShell `Remove-Item -Recurse` 报拒绝访问时用 `cmd /c rd /s /q`），`Test-Path` 为 False；`%TEMP%\redship-dev.pids` 已被 `-Stop` 删除。
      (e) **不做任何 git 写操作**（不 add / commit / stash / checkout / reset）。
      Files: `.agents/tasks/p6-prelive-polish/verify.md`
      Verify: 三项命令全过；清理检查通过。

## 3. 截图清单（`d:\Projects\redship\.agents\screenshots\p6`，每张 ≤ 5 MB，3D 区 fill ≥ 5%）

| 文件 | 来源条目 | 内容 |
|---|---|---|
| `p6-r6-viewport-landscape.png` | 5 | OBS 横屏，舱室镜头渲染完整 + 台词框 |
| `p6-r6-viewport-portrait.png` | 5 | 竖屏监控墙三路渲染完整 |
| `p6-r6-exterior.png` | 5 | 外观，船体可见 |
| `p6-r6-before-<mode>.png` | 5 | 仅在复现到空白时 |
| `p6-live-landscape.png` / `p6-live-portrait.png` | 6 | live 常态 |
| `p6-vote-landscape.png` / `p6-vote-portrait.png` | 6 | 投票中 |
| `p6-portrait-<crew>-<expr>.png` ×≥4 | 6 | 真 PNG 立绘预览 |
| `p6-dialogue-real-portrait.png` | 6 | 真实台词 + stressed/breaking 立绘 |
| `p6-portrait-fallback.png` | 6 | 缺图占位 |
| `p6-soak-start.png` / `p6-soak-reconnected.png` / `p6-soak-end.png` | 7 | 浸泡起点 / 重连后 / 终点 |

## 4. 约束（违反即 CHANGES_REQUESTED）

- 不做 git 写操作；只读 git 可以。
- 不改 `docs/0*.md`、`art/ship/`、`art/characters/`、`public/models/*.glb`、`public/portraits/*.png`。
- 不加项目依赖（Playwright 只在 `$V`）。
- 密钥只来自环境变量，不写进任何文件或日志；所有运行期测试都用 `--llm mock`。
- 去代理（D8）；Chromium 带 `--no-proxy-server`。
- 不占用、不杀 5173 端口的进程；只用 5180 / 8775 / 8776，`--strictPort`。
- draw call：剖面 ≤ 400、竖屏监控墙 ≤ 600、外观 ≤ 300（改了 `src/ship3d/**` 时必须实测）。
- 结束时清理所有本任务起的后台进程与 `$V`。

## 5. 验收清单（审查方逐条核对）

1. `npm test` 全过、`npm run build` 0 错误、后端 pytest 全过（数字记在 verify.md）。
2. R6：verify.md 有镜头 × mode × 等待时间 × fill 的证据表与明确原因（环境 / bug），以及 H5 上下文丢失恢复的结果；P6 所有截图 3D 区 fill ≥ 5%。
3. R7：`overlay.test.ts` 新用例；verify.md 有横竖屏 DOM 实测矩形（设计坐标）与相交面积 0 的表。
4. R8：`xinSchedule.test.ts` 新增 4 个用例，`PLAYED_MAX` 剪枝生效。
5. 立绘：≥4 组预览 + 1 张真实高压台词立绘 + 缺图兜底，均有 DOM 断言与截图；`portrait.ts` 失败重探有单测；portraits 404 = 0（除故意拦截）。
6. 浸泡：`soak-report.md` 有 ≥ 60 分钟连续会话的 5 分钟采样表、中途重启与重连耗时、fast-forward 三档 + `--run 300` + 加速 serve 数据、逐条判定结论。
7. `docs/golive-checklist.md` 存在，内容与代码一致、无密钥值。
8. 约束 §4 全部满足；`$V` 已删除，8775 / 8776 / 5180 无监听。
