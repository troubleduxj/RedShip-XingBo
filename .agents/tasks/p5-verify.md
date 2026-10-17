# P5 运行期整体联调验证（FEAT-006）

对象：FEAT-001–005 完成后的工作区（基线 HEAD 1a905d5，未提交）。施工依据 `p5-realtime-integration/plan.md` §9。
结论：§9 各项都跑过并取证。验证中发现 2 处接缝问题，已修（第 4 节）；另有 3 处记为已知限制（第 5 节）。

## 1. 环境

| 项 | 值 |
|---|---|
| 系统 | Windows + PowerShell；本 shell 的 `%TEMP%` = `C:\Windows\TEMP` |
| Node / Python | Node 24.15.0；Python 3.12.10（backend\.venv）；websockets 17.2 |
| 浏览器 | Playwright 1.55.0（`%TEMP%\redship-p5-verify`，不进项目 package.json），Chromium headless，`--use-angle=d3d11` 等 4 个参数 |
| GPU 渲染器 | `ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)` |
| 后端 | `serve --llm mock --port 8775 --tick-seconds 8 --seed 20260501`（主实例）；安全实测另起 `--start-paused --require-token` 实例 |
| 前端 | `npm run dev -- --port 5180 --strictPort`（vite 6.4.3） |
| 页面 | 横屏 1280×720、竖屏 540×960，dpr 1，`?page=ship&layout=…&debug=1&ws=ws://127.0.0.1:8775/ws/stage`；截图前临时 style 隐藏调试面板和 FPS 角标，DC 照常读 |
| 脚本 | `%TEMP%\redship-p5-verify\`：`lib.mjs`（公共 + PNG 解码暗像素算法）、`s1`（横屏事件全流程）、`s2`（竖屏）、`s3`（P4 遗留，`?live=0`）、`s4`（断线重连）、`s5`（修复复测）、`s6`（回合对照补采）、`tok`（8 fps 信物）、`vault`（火种库复测）、`obs`、`sec.py`（协议安全）。结果 `*.json`。目录留给修复循环，finalize 删除 |

token 只放在安全实测那个进程的环境变量里（随机 GUID，命令结束即 `Remove-Item Env:`），没写文件；服务端 stdout / stderr 共 204 行里搜不到 token 值，也没有 "token" 字样之外的泄露（`auth token` 只是模式名）。

## 2. 构建与测试（最终一轮，含本 FEAT 的修复）

| 项 | 结果 |
|---|---|
| `npm test` | 32 文件 **1090** 例全过（FEAT-005 后 1089 + 本 FEAT 新增 director 1 例） |
| `npm run build` | 退出码 0，0 错误；只有既有 chunk > 500 kB 警告（ShipStagePage 1,296.73 kB） |
| 全量 pytest | **969 passed、2 skipped**（junit：tests 971 / failures 0 / errors 0），196 s；未运行 `-m live` |
| M1 基线 | CSV `A3E866F3344ECCE59E5FA987E2EE05F23F03A1A08907468F05A1D12EE3AEF2B9`、JSONL `BA84B0CD838A2C2F529FCCC2FC122033A2071B1373059DB725FD0A069FECD97D`，不变 |

## 3. §9 逐项

### 3.1 一键启动

`powershell -File scripts\dev.ps1 -Port 8775 -FrontPort 5180 -TickSeconds 8`（先停掉手动起的进程）：

- 输出：`backend ws://127.0.0.1:8775/ws/stage (pid …)`、`frontend http://localhost:5180/`、竖屏 / 横屏 / debug 三条 URL（非默认端口自动带 `&ws=`）、`Press Ctrl+C to stop both.`；后端打印 `serving ws://127.0.0.1:8775/ws/stage (llm mock, tick 8s, time scale 1, auth none, out out\serve)`。
- 后端命令行带 `--allow-origin http://localhost:5180 --allow-origin http://127.0.0.1:5180`。netstat：`127.0.0.1:8775`、`0.0.0.0:5180` / `[::]:5180` LISTENING。
- `dev.ps1 -Stop`：`Stopped process tree …` ×2，原脚本打印 `One of the processes exited; stopping the other.` 退出；netstat 无 8775 / 5180 监听。

结论：通过。

### 3.2 连接与快照

- 横屏打开后 **5.3 s** 进入 `live-state = live`（首连含 vite 首次编译）；`world.mode = remote`。截图 `p5-live-landscape.png`、`p5-live-portrait.png`。
- 3 个回合的后端 crew_state 与前端 directive 对照（`s6`，回合切换后 6 s 采样；截图 `p5-map-r5/6/7.png`）：

| 回合 · 舰时 | 后端 room / intent（reason） | 前端 directive | 前端位置 |
|---|---|---|---|
| R5 · 07:00 | 老周 workshop/work、林知晚 medbay/event、苏砚 nav/work、阿荔 medbay/event、陈默 logistics/work、陆野 security/work | 6 人逐一相同 | 6 人同乘电梯（riding） |
| R6 · 07:30 | 林知晚 counsel/work、阿荔 galley/work（事件 linger 结束），其余同上 | 6 人逐一相同 | 均 walking，在去目标舱途中 |
| R7 · 07:30 | 同 R6 | 6 人逐一相同 | walking；行程中不改路 |

  （`s1` 早一轮的 R25–27 截图 `p5-map-r25/26/27.png` 同样一致。）结论：通过。

### 3.3 事件全流程（模拟观众 30 人，A 60 / B 30 / C 10 / D 0）

| 阶段 | 横屏（MICRO_NIGHT_WATCH，安保室） | 竖屏（EVT_MOTHERSHIP_SIGNAL，导航室） |
|---|---|---|
| 预告 | 单视图切事件舱（时间线 84 s CAM-A-06）；面板显示标题、地点、情境文本 | 墙 = [A-06 → A-10 事件舱, 涉事者跟随, B-11]；ShipMap 被投票面板替换 |
| 投票 | 单视图 B-11 + 「观众即船长 · 投票中」角标；票数条 A 16 / B 14，有效 30 / 最少 3（`p5-vote-landscape.png`） | 墙 = [A-10, B-11（高亮）, C-09]；票 A 6 / B 3 / C 1 实时增长（`p5-vote-portrait.png`） |
| 缓冲 | 时间线 119 s 转 buffer，仍是 B-11 + 角标 | 墙不变，高亮仍在第 2 路（`p5-vote-buffer-portrait.png`） |
| 结果 | 时间线 121 s 回事件舱 A-06，角标消失 | A 19 / B 8 / C 3 → **A 胜**，来源「观众投票」，结果行「观众 70% · 船长风格 30% · 融合 0.65」；拆解 A share 0.633 pref 0.676 fused 0.646、B 0.267 / 1 / 0.487、C 0.1 / 0 / 0.07（与 §3.5 公式一致）（`p5-result-portrait.png`） |

- 流式：每个事件都收到 `narration_delta`（横屏会话累计 47 条 / 7 个事件）+ `narration_final`。mock 流在 1 s 内就结束，脚本 100 ms 轮询没抓到「半截文本」那一刻，中途截图没有拿到（见已知限制 3）。
- 截图偏差：横屏那一轮脚本在投票期等了 15 s 做去重，`p5-vote-buffer-landscape.png` / `p5-result-landscape.png` 拍到的是下一个事件的投票 / 缓冲，不是本事件结果。横屏结果样式以 `p5-result-fallback.png` 为证；融合结果以竖屏为证。
- 结论：通过。

### 3.4 票数不足回退

MICRO_MEDBAY_ROUND 只点一次「投 A」（`manual-1`，vote_ack accepted）。结果 `source = auto_agent_fallback`，chosen A，valid 1 / min 3；面板「■ A · 票数不足·自动决策」；播报「船长的选择：A. ——阿荔，替林医生值半班（票数不足·自动决策）」。截图 `p5-vote-fallback.png`、`p5-result-fallback.png`、`p5-xin-result-fallback.png`。结论：通过。

### 3.5 去重

投票中点「同一用户重投」3 次：WS 日志 3 条 `vote_ack(manual-dup)` = accepted ✓、duplicate、duplicate；有效票 30 → 31（只计 1）；调试区显示「ack manual-dup ✗ duplicate · 有效 31」。截图 `p5-vote-dup.png`。协议层另测同一用户 3 票 → `accepted / duplicate / duplicate`（3.11）。结论：通过。

### 3.6 导播（1 s 采样主相机机位，横屏会话 425 s）

| 规则 | 证据（时间线 s → 机位 · 导播模式） |
|---|---|
| 预告切事件舱 | 19 CAM-A-01（engine_control）· preview；84 CAM-A-06（security）；150 CAM-A-10（nav）；214 CAM-B-05（medbay） |
| 投票切舰桥 B-11 + 角标 | 29 / 94 / 159 / 224 / 273 / 314 CAM-B-11 · voting，captain-badge = true；buffer 期保持 |
| 结果回事件舱 | 56 CAM-A-01、121 CAM-A-06、186 CAM-A-10、251 CAM-B-05 · result |
| 台词切说话者舱 | 64 CAM-B-09（陆野在餐厅）；125 CAM-A-10（苏砚在导航室）；在廊道时跟随：11 CAM-TRK-a_li、190 CAM-TRK-chen_mo |
| 空闲轮换 | 修复后（3.6 附）：52 SEC-01 → 61 A-00 →（66 进入预告）；竖屏墙第 1 路 SEC-01 → A-00，第 2 / 3 路在有人舱里轮换不重复 |
| 手动覆盖 20 s | 345 s 手动 `focusRoom('bridge')` → 345–364 mode = manual（期间有台词也不切）→ 365 s 回到 CAM-B-00 · idle，正好 20 s |
| 竖屏 3 路 | 预告 [事件舱, 涉事者, B-11]；投票 [事件舱, B-11, 涉事者]，highlight 只在 B-11 那一路；结果 [事件舱, 涉事者, B-11] |

修复前，空闲期单视图每 4 s 换一个舱（129 A-00 → 138 B-05 → 142 B-03 → 146 B-07）：船员走动让「有人舱排序」变了，轮换格内的舱跟着换，最短保持 4 s 一到就切。见 4.1。结论：修复后通过。截图 `p5-director-dialogue.png`。

### 3.7 祭台全息 + 船长席高亮

- 竖屏投票中：feed-tag-1（B-11）`data-highlight = 1`，红色呼吸框 + 「观众即船长 · 投票中」角标，另两路无（`p5-wall-highlight.png`、`p5-altar-portrait.png` 裁那一路）。
- 舰桥镜头：投票中光柱、两道环、份额柱亮（`p5-altar-landscape-on.png`）；空闲期暗到 15%（`p5-altar-landscape-off.png`）。DC 亮 / 暗都是 81（全息常驻 4 DC，只改亮度）。
- 结论：通过。

### 3.8 播报条

| 样式 | 证据 |
|---|---|
| system（磷光绿） | 「第39回合 · 舰时 15:30 · 船上无事」`p5-xin-system.png` |
| 打字机进行中 | 已打出「第39回」/ 全文「第39回合 · 舰时 15:30 · 船上无事」`p5-xin-typing.png` |
| preview（琥珀 ◆ 事件预告） | 本轮没有单独截到 preview 那一刻（预告期很快被下一条 system 接上）；FEAT-005 冒烟截图 `f5-landscape-preview.png` 有 |
| result（誓约红底 ■ 决议） | `p5-xin-result-landscape.png`、`p5-xin-result-fallback.png` |
| alert（红字闪烁 ▲ 警报） | 整场没有人升到 critical，后端没发 alert；用 `store.receive` 在前端注入一条 xin(alert) 只验样式，`p5-xin-alert.png` |

local 模式与断线后显示机位名「[薪] CAM-A-10 · 导航室 · 「薪」核心」（3.10）。结论：通过（alert 只验了前端样式）。

### 3.9 立绘对话框

- 立绘预览 6 人 neutral + 林知晚 8 种表情，全部是占位立绘，aria-label 依次为「周慎行 · 平静（占位立绘）」…「林知晚 · 专注 / 温和 / 担忧 / 高压 / 濒临崩溃 / 愤怒 / 信物（占位立绘）」。截图 `p5-portrait-<crew>-neutral.png` ×6、`p5-portrait-lin_zhiwan-<expr>.png` ×8。
- 位置（DOM 实测 = 设计坐标 × s）：横屏 [21, 434, 667, 149]（s 0.667，设计 32/640/1000/224；y 有淡入位移）；竖屏 [12, 824, 516, 124]（s 0.5，设计 24/1648/1032/248）。竖屏投票面板 [0, 67, 540, 125]（设计 0/134/1080/250）。
- live 台词：结果后说话者对话框出现，表情 neutral / worried / breaking（`p5-dialogue-portrait.png`、`p5-obs-landscape.png` 里是周慎行 breaking）。
- 主体遮挡：竖屏对话框在第 3 路下半，不挡第 1 / 2 路；横屏对话框压住单视图中心 60% 区域的左下约 19%（见已知限制 1）。

### 3.10 断线重连（`s4`，t = taskkill 后端的时刻）

| t（ms） | 事件 |
|---|---|
| −4451 | 断线前最后一条消息（pong）；live、remote、播报显示 result 条 |
| 0 | `taskkill /T /F` 后端 |
| 849 | live-state → **reconnecting** |
| 3401 | → **local**；world.mode = local，6 人 directive 清空，播报回机位名「[薪] CAM-A-10 · 导航室 · 「薪」核心」 |
| 14642 | 重启后端（新进程，2.3 s 后端口监听） |
| 21951 / 21961 | 首条 `hello_ack`（seq 0），随后 **`snapshot`（seq 2）** |
| 22094 | → **live**；mode = remote |
| 25069 | 第一条增量 `round`（seq 3），seq 连续 |

断线期间船员继续走：200 ms 采样 125 帧，6 人都在走 / 乘梯（水平路程 4.2–21.8 m），单步最大水平位移 0.48 m、竖直 0.35 m（电梯），无瞬移。截图 `p5-disconnect-0-live.png`、`p5-disconnect-1/2.png`（两次 ShipMap 点位不同）、`p5-reconnect.png`。断线期间 3 条 `ERR_CONNECTION_REFUSED` 控制台日志是预期的重连失败。结论：通过。

### 3.11 协议安全实测（`sec.py`，连 `--start-paused --require-token` 实例）

控制连接 debug 角色（hello_ack auth = token、controls = true）resume 到 MICRO_MEDBAY_ROUND 的投票期再 pause。每项前后用 debug 角色重连取 snapshot.state_hash。

| 攻击 | 结果 | state_hash 前后 |
|---|---|---|
| 无 token | error unauthorized + 关闭 **4401** | 相同 |
| 错 token | error unauthorized + **4401** | 相同 |
| 坏 Origin（http://evil.example.com） | HTTP **403** | 相同 |
| 错路径 /ws/live | HTTP **404** | 相同 |
| 不发 hello | **4408** | 相同 |
| 5000 字节消息 | **1009** | 相同 |
| 非法 JSON | error bad_message，连接保留（随后 pong） | 相同 |
| 未知 type | bad_message，保留 | 相同 |
| 多余字段（vote + admin） | bad_message，保留 | 相同 |
| set_stress 伪消息 | bad_message，保留 | 相同 |
| 伪造服务端 vote_result | bad_message，保留 | 相同 |
| 非法 option E | bad_message（schema 拦下） | 相同 |
| 错 event_id | vote_ack accepted=false reason **unknown_event** | 相同 |
| 重复票（同 user 3 次） | accepted / **duplicate** / **duplicate** | 相同 |
| v = 2 | error unsupported_version + **4400** | 相同 |
| stage 角色发 control step | controls=false，error **forbidden** | 相同 |
| 连续 21 条非法消息 | 20 条 bad_message 后 **4400** | 相同 |

state_hash 全程 `3a462675f682…`，最终仍在第 4 回合 voting、paused。本事件没有未解锁选项，所以「disabled 选项」没测到（pytest test_live_votes 覆盖）。结论：通过。

### 3.12 P4 遗留实拍（`?live=0` 本地模式）

| 项 | 结果 | 截图 |
|---|---|---|
| 跟随进舱 | 周慎行在工坊 rack 驻留，跟随镜头 CAM-TRK-zhou_shenxing 用工坊舱室机位，DC 105，只显示他的名牌，画面无邻舱 | `p5-p4fix-follow-room.png` |
| 跟随走廊 | 陆野 C 层廊道 walking，只显示他的名牌（tagMode self） | `p5-p4fix-follow-corridor.png` |
| 火种库顶部 40% 暗像素（亮度 < 0.05，整帧顶部 40% 行，与 P4 同算法） | P4：V-01 78.4%、V-02 78.7% → FEAT-001 机位：75.3% / 70.4%（仍 > 50%）→ 加天花灯带后（4.2）：**51.6% / 49.2%**；只算画幅（去掉顶部播报条 43 px）：45.6% / 42.9% | `p5-p4fix-vault-0/1.png`（修前）、`p5-p4fix-vault-0/1-strip.png`（修后） |
| B·06 与 CAM-B-09 | 餐厅 CAM-B-09 画面里贴墙舱号牌「B·06」，角标「CAM-B-09」，可区分 | `p5-p4fix-plate-b06.png` |
| A-03 探针 `__ship3dProbe(-0.85, 0)` | 命中无名 Mesh，父链 Group/Group/Group/seg:ship，色 #2e2d2f，深度 3.39 m，包围盒 x 5.0–5.1（舱壁板），**不是近景柜体** | `p5-p4fix-a03.png` |
| 信物 8 fps | rAF 闸门 125 ms 一帧（实测 8.0 fps）：token_zhou_shenxing 读数持续 **4.56 s**（片段 4.5 s，采样 40 ms）；正常帧率 56.7 fps 时 4.40 s。P4 的 6.89 s 问题消失 | `p5-p4fix-token-8fps.png` |
| 信物 30 s 超时 | 陈默在床上 `sleep`，playToken：253 ms 时 token-queue-chen_mo = 1，**30.25 s 归零**，32.8 s 内 131 次采样 anim 只有 `sleep`，从未出现 token_chen_mo | `p5-p4fix-token-timeout-sleep.png` |

另复核 FEAT-005 已知问题 1：医疗舱 CAM-B-05 收敛后画面正常（`p5-check-medbay-0.png`，全帧暗像素 48.8%），FEAT-005 那张偏暗图是切镜后 2.5 s 相机还在阻尼途中；`p5-result-fallback.png` 也是切镜 1.2 s 后拍的，同样原因。

### 3.13 DC（每次切换后 30 帧 + 0.7 s + 3 s + 0.6 s 再读）

| 镜头 | P4（verify-p4 §4） | P5 | 预算 |
|---|---|---|---|
| 横屏全景 CAM-SEC-01 | 193 | **197**（加灯带后 198） | ≤ 400 |
| 楼层 A / B / C | 193 / 193 / 178 | 197 / 197 / 182 | — |
| 舰桥 B-11 祭台亮 / 暗 | 77（无祭台） | 81 / 81 | — |
| 火种库 V-01 / V-02 | 149 / 132 | 161 / 146 → 加灯带 165 / 147 | — |
| 竖屏默认墙 | 352（172/52/108） | **358**（173/56/109） | ≤ 600 |
| 竖屏空闲轮换墙（最大） | — | **463**（180/173/110） | ≤ 600 |
| 竖屏投票中墙 | — | 257（92/56/89） | ≤ 600 |
| 外观 front34（横屏 / 竖屏） | 65 | **65 / 65** | ≤ 300 |

动态光未改（config.test 仍断言 8 盏；灯带只用 emissive）。结论：通过。

### 3.14 控制台

| 页面 | console error | pageerror |
|---|---|---|
| 横屏联调（s1）、竖屏（s2）、P4 遗留（s3）、修复复测（s5）、OBS 两页 | **0** | **0** |
| 断线重连（s4） | 3（预期：后端被杀期间的 `ERR_CONNECTION_REFUSED`） | 0 |
| 补采（s6） | 17，全部 `net::ERR_NETWORK_IO_SUSPENDED`（采样期间机器进入睡眠，网络栈挂起；非代码错误） | 0 |

portraits：请求 20 次，状态全是 **200 text/html**（vite dev 对缺失的 public 文件回 SPA 页），**404 计数 0**，Image 走 onerror → 占位立绘。生产静态服务器下会是 ≤ 48 条 404（plan D12）。

### 3.15 OBS

- 无 debug 参数打开竖屏 1080×1920 / 横屏 1920×1080：没有调试面板、FPS 角标、联调区；`window.__ship3d / __ship3dWorld / __ship3dProbe / __redshipLive` 全部 undefined；画幅正好 1080×1920 / 1920×1080。截图 `p5-obs-portrait.png`、`p5-obs-landscape.png`（横屏里是 live 台词对话框 + 播报 system 条）。
- 推荐（plan §9，README 已写）：竖屏 1080×1920 `http://localhost:5173/?page=ship&layout=portrait`、横屏 1920×1080 `…&layout=landscape`，60 fps；后端非默认端口时追加 `&ws=ws://127.0.0.1:<port>/ws/stage`。

## 4. 发现的问题与修复

### 4.1 自动导播空闲轮换每 4 s 换舱（`src/live/director.ts`）

现象：空闲期单视图 / 墙的「有人舱」格每 4 s 换一个舱（3.6）。原因：`want()` 每 250 ms 用实时 `occupiedRooms(crewRooms)` 排序，船员一走动排序就变；最短保持只有 4 s，于是在 12 s 一格的轮换里反复切。
修法：`DirectorMemory` 加可选 `idleOcc`，进入空闲和每次前进一格时记下当时的有人舱排序，本格内用它；下一格再按新位置算。不改优先级、时长和任何对外接口。
测试：`src/live/__tests__/director.test.ts` 新增「同一格内船员走动不换舱」。修后 `s5` 复测：横屏 52 SEC-01 → 61 A-00 按格前进；竖屏墙 2 → 14 s 一格。

### 4.2 火种库顶部暗像素仍超标（`src/ship3d/scene/interior/props/SealedProps.tsx`）

现象：FEAT-001 只调了机位，顶部 40% 暗像素 75.3% / 70.4%，plan §7 目标 ≤ 50%。按 plan §7 / FEAT-001 findings 预留的第二步处理。
修法：火种库天花下方 6 cm 加 3 条暗冷色自发光灯带（`#16222e` 底、`#2a4660` emissive 0.8，宽 1.4 m，沿舱长），只用 emissive，不加动态光。
结果：V-01 51.6% / V-02 49.2%（整帧口径；只算画幅 45.6% / 42.9%）；DC +4 / +1；roomMask / cameraOcclusion 等测试全过。

两处修复后重跑 `npm test`（1090 过）、`npm run build`（0 错误）、全量 pytest（969 过 / 2 skip）、M1 基线（不变）。

## 5. 已知限制

1. **横屏对话框压住主体区域一角**：横屏对话框 x 32–1032、y 640–864，单视图中心 60% 区域是 x 384–1536、y 216–864，重叠约 19%（左下角），只在台词显示期间（≥ 2.5 s）。下面是 ShipMap（y 880 起），往下挪没有空间；要改得缩框或换位置，属于版面决定，本轮没动，留给审查。竖屏不挡。
2. 横屏投票面板 x 1460 起，压中心区右缘约 76 设计 px（4%），投票期单视图是舰桥 B-11，主体（船长席 / 祭台）在左中部，截图里不受影响。
3. mock 流式在 1 s 内结束，「预告流式文本中途」截图和 preview 样式播报条本轮没单独截到；流式消息数量与 final 替换有日志（47 条 delta / 7 条 final），FEAT-005 有 preview 样式截图。alert 样式是前端注入验证的。
4. headless 帧率 6–57 fps；信物与打字机按墙钟推进不受影响。
5. **OpenAI 模型名**：保留 `gpt-6-luna`，来源 https://developers.openai.com/api/docs/models/gpt-6-luna（2026-10-14，FEAT-002 核实，README 已写）；本轮未再联网。默认 provider 仍是 mock，没有运行 live。
6. portraits 404 = 0（dev 服务器回 200 HTML），生产静态服务器会有 ≤ 48 条 404，不算页面错误。
7. vite 监听 0.0.0.0（前端既有配置，FEAT-003 已记）；后端只绑 127.0.0.1。
8. **一个慢一拍的副作用**：工具环境里有一次被拦下的后台命令延迟执行，重跑了 `s1.mjs`（当时 5180 没起，立即失败），覆盖了 `s1.json`；横屏回合对照因此用 `s6` 补采，其余 s1 数据在覆盖前已读出记入本文。没有影响项目文件。

## 6. 文件范围

- `git status --short`：73 项（FEAT-001–005 的改动 + 本 FEAT）。本 FEAT 改动：`src/live/director.ts`、`src/live/__tests__/director.test.ts`（这两个在未跟踪目录 `src/live/` 里）、`src/ship3d/scene/interior/props/SealedProps.tsx`；新增本文件；更新 `FEAT-006.json`、`task.json`。
- `git diff 1a905d5 --stat -- docs art package.json package-lock.json`：**空**。`git diff 1a905d5 --shortstat`：48 files changed, +1342 / −205（已跟踪文件）。
- 截图 `.agents/screenshots/p5/p5-*.png` 66 张（被 .gitignore 忽略）。后端运行产物 `backend/out/p5sec`、`out/p5verify-*` 已删；`out/serve` 是 dev.ps1 默认输出（FEAT-003 起就有）、`out/m1chk` 是基线核对，均被忽略。
- 没有执行 commit / reset / checkout / stash / clean / push。

## 7. 进程清理

所有自启进程（2 个 serve、2 个 vite、dev.ps1 及其两棵子树、安全实测 serve、各 node 脚本）都已 `taskkill /T /F` 或自行退出；`pids-ps.txt` 里记录的 PID 全部不存在。netstat：8775 / 5180 **无 LISTENING**。5173（用户自己的 vite）与 8765 没有触碰。

## 集成验证 · 第 1 轮

对象：FEAT-001–006 完成后的工作区（review.json 尚不存在）。本轮没有发现需要修的接缝问题，**没有改动项目文件**。

### 构建与测试

| 项 | 结果 |
|---|---|
| `npm test` | 32 文件 1090 例全过 |
| `npm run build` | 0 错误（只有既有 chunk > 500 kB 警告） |
| 全量 pytest（backend\.venv） | 969 passed、2 skipped、0 failed（输出 969 个 `.`、2 个 `s`；未跑 `-m live`） |
| M1 基线 | CSV `A3E866F3…AEF2B9`、JSONL `BA84B0CD…FECD97D`，不变 |

### 接缝抽查（serve 8775 `--llm mock --tick-seconds 8 --seed 20260501` + vite 5180，横屏 1280×720 `?debug=1&ws=…8775`）

脚本在 `%TEMP%\redship-p5-verify`（实际 `C:\Windows\TEMP\…`）：`r1.mjs`、`r1dir.mjs`、`r1narr.py`、`r1replay.ts`。页面里包了一层 `WebSocket`，记下每条原始帧的 type / seq，再和 `client.onMessage` 放行的消息逐条比对。

| 项 | 证据 | 结论 |
|---|---|---|
| 连接 | 16.4 s 转 live（含 vite 首次编译；`r1dir` 第二次 21.8 s 页面起算）。首条连接被 StrictMode 重挂载关闭（1006，无消息，1 条 warning），第二条 hello_ack → snapshot（seq 16）→ vote_open（17） | 通过 |
| 原始帧 vs 守卫 | 148 条原始帧、143 条放行；**live 之后没被放行的帧 0 条**（差的 5 条是 vite HMR 与关闭事件）；每条连接的 sequenced 消息 seq 无断档 | 通过 |
| 完整事件 | MICRO_MEDBAY_ROUND（medbay，A/B 可选）：投 5 票 A（`r1-0…4`，vote_ack 全 accepted）→ vote_result `source = vote`、chosen A、valid 5 / min 3、weighted 拆解 A fused 1.0 → 播报「船长的选择：A. ——阿荔，替林医生值半班（观众投票）」→ 林知晚、阿荔各 1 条台词。截图 `r1-voting.png`、`r1-result.png` | 通过 |
| 真实推送喂前端 reducer | `r1narr.py` 收一段 75 s 原始推送（27 条，去掉 tally），`r1replay.ts`（vite-node）逐条过 `parseServerMessage` + `liveReducer`：拒绝 0 条；6 条 narration_delta 逐步累加（broadcast 1→17→25 字、narration 7→23→39 字），narration_final 后两字段与 final 正文相等；vote_result 后 stage = result | 通过 |
| 导播时间线（`r1dir`，500 ms 采样） | idle SEC-01 → preview B-05（事件舱）→ voting 立即 B-11 → buffer 保持 B-11 → result B-05 → dialogue B-09 → idle SEC-01 / A-00 → 下一事件 preview A-10 | 通过 |
| 断线 | taskkill 后端 → 5.1 s 转 local（world.mode = local、directive 全清、播报回「[薪] CAM-SEC-01 · 全舰剖面」，船员继续走） | 通过 |
| 重连 | 重启后端 → 7.1 s 回到 live；新连接首两条 hello_ack（seq 0）→ snapshot（seq 2），随后 round 3 …，seq 连续；新会话从第 1 回合起，前端以快照为准（xin 只剩新会话 3 条）；20 s 后 6 人 directive 与后端 crew_state 的 room / intent 逐人一致 | 通过 |
| 控制台 | pageerror 0；console error 2 条，都是断线期间预期的 `ERR_CONNECTION_REFUSED`；portraits 请求 3 次，都是 vite dev 回的 200 text/html（404 计数 0） | 通过 |

### 看过但不算问题

1. `r1.mjs` 在投票期采到单视图仍是 B-05：页面在预告末尾加入（快照 seq 16 = preview 播报），导播先切事件舱，1 s 内 vote_open 到达，最短保持 4 s 还没到，所以没切 B-11（角标已经出现，见 `r1-voting.png`）。`r1dir` 正常流程里 voting 一到就切 B-11。符合 plan §6.3 的最短保持。
2. `r1.mjs` 重连后采到 preview 阶段 narration 长度为 0，原始帧里已有 6 条 delta：采样落在 event_preview 和 delta 之间（服务端这几条相隔 20 ms）。`r1replay` 用同一类推送离线重放，累加正常。
3. 后端重启后 `lastVoteAck` 还是旧会话那条：只在调试区显示，不影响投票和画面。

### 清理

serve / vite 进程树都已 `taskkill /T /F`；netstat 无 8775 / 5180 LISTENING；5173 / 8765 没碰。`backend/out/p5verify-r1*`、`backend/out/r1replay.ts` 已删。`git diff 1a905d5 --stat -- docs art package.json package-lock.json` 为空。没有执行 commit / reset / checkout / stash / clean / push。

## 修复 · 第 2 轮

依据 `p5-realtime-integration/review.json`（第 1 轮，CHANGES_REQUESTED，5 条）。运行期脚本 `%TEMP%\redship-p5-verify\r2.mjs`、`r2b.mjs`、`r2alert.py`，结果 `r2.json`、`r2b.json`、`r2alert.json`。后端用临时的 `r2-init.yaml`（老周压力 78、老周→林知晚好感 20、陆野压力 79.9）和 `r2-llm.yaml`（mock `chunk_delay_ms: 250`），都在临时目录，没进项目。

### P5-R1 横屏对话框压住中心 60%（blocking）

改动：只动 plan §6.5 授权的版面表，外加字号进表。
- `src/live/live.config.ts`：横屏对话框改到底带左侧 x 24、y 866、w 520、h 206（中心区下缘 864 以下，ShipMap 剖面图 x ≈ 581 起的 A/B/C 层标左边）。立绘 160×240 改成 `dock: 'above'`，放在框外正上方 x 36–196、y 626–866，在中心区左缘 384 以左。新增 `DialogueFont`（横屏 姓名 26 / 岗位 16 / 表情 15 / 台词 22，竖屏保持 34 / 20 / 18 / 32）、`SUBJECT_FRAC`、`dialogueGeometry()`。台词上限 60 字，横屏框宽 472 px、22 px 字号每行约 21 字，3 行放得下。
- `src/live/ui/DialogueBox.tsx`：立绘位置和台词左缘改用 `dialogueGeometry()`，字号读 `OVERLAY[layout].font`；立绘容器加 `data-testid="dialogue-portrait"`、`data-dock`。
- 竖屏不变：实测框 x 24、y 1648、1032×248，立绘 x 28、y 1652，`dock = left`（`p5-r2-preview-portrait.png`）。
- 测试：新增 `src/live/__tests__/overlay.test.ts`（3 例）：横屏框和立绘与中心区相交面积为 0、都在画幅内、立绘不压「薪」顶条、框在 ShipMap 底带且右缘 ≤ 550；竖屏几何与原值一致。

证据（1920×1080，s = 1，DOM 实测）：

| 场景 | 对话框 | 立绘 | 与中心区相交 |
|---|---|---|---|
| debug 立绘预览 | 24, 866, 520×206 | 36, 626, 160×240 | 0 / 0 |
| live 台词（老周「现在就得有人拿主意。」） | 24, 878（淡入位移中）, 520×206 | 36, 638 | 0 / 0 |
| OBS 无 debug（陆野「不能再拖了。」） | 24, 866, 520×206 | 36, 626 | 0 / 0 |

截图 `p5-r2-dialogue-landscape.png`、`p5-r2-obs-landscape.png`、`p5-r2-preview-landscape.png`。OBS 页 `__ship3d / __redshipLive` 为 undefined，无调试面板。

### P5-R2 占位立绘底栏文字重叠

改动 `src/live/ui/PortraitPlaceholder.tsx`：表情标签「<中文> · <英文>」移到右上角单独一行（y 10–34 半透明底条），底栏只留姓名和岗位。实测 SVG getBBox（周慎行 · breaking）：表情 x 49.9–184、y 13.3–30.8；姓名 y 241.5–269；岗位「总运维工程师」x 10.8–90.8、y 272.3–289.8，三段互不相交。表情底条在所有符号（最高 y 44 准星环）上方。截图 `p5-r2-portrait-breaking.png`。

### P5-R3 无 token 时 debug 角色自报

采用不改行为的做法：不强制 token，只在 `--allow-remote` 且 `REDSHIP_WS_TOKEN` 为空时多打一条警告。
- `backend/redship_engine/live/cli_serve.py`：新增 `remote_warnings(host, has_token, token_env)`，原来那条「no full authentication」警告照旧；没有 token 时追加「任何能连到 host 的客户端都能自称 debug 角色，暂停 / 单步、切镜头；请设 REDSHIP_WS_TOKEN 并加 --require-token」。
- `backend/README.md` 安全章节补一句：这种情况 stderr 会多一条警告，局域网使用请设 token 并加 `--require-token`。
- 测试：`tests/test_live_server.py::test_remote_without_token_warns_about_debug_role`。

### P5-R4 暂停时 remaining_ms 是旧值

改动 `backend/redship_engine/live/session.py` `control(pause)`：没有计时中的等待（`_deadline is None`，如阶段1 / 2 叙事中）时把 `_remaining` 置 0，和未暂停时快照的口径一致；有计时等待时照旧冻结剩余时间。`_wait` 的暂停分支照旧重写 `_remaining`，时序不变。
- 测试：`tests/test_live_session.py::test_pause_without_running_wait_shows_no_stale_remaining`（先在投票期暂停留下非 0 值，恢复跑完，再在没有等待时暂停，快照 `remaining_ms == 0`）。改前这个用例会读到上一次的旧值。

### P5-R5 运行期证据补齐

| 项 | 证据 | 结论 |
|---|---|---|
| 流式中途 | mock `chunk_delay_ms 250`。EVT_ENGINE_OVERLOAD 预告期 store 里 narration 9 字、`final = false` 时截图，之后涨到 44 字再 `final = true`（`p5-r2-stream-mid.png`） | 通过 |
| disabled 选项 | 同一事件 D「林医生，去动力舱陪老周」`enabled = false`，reason `affinity zhou_shenxing->lin_zhiwan 20.0000 < calm 40`；面板显示「未解锁：…」，调试区「投 D」按钮 disabled（`p5-r2-vote-disabled.png`）。裸 WebSocket 绕过前端直接投 D → `vote_ack accepted = false, reason = invalid_option`；再投 A → accepted，A 重投 → duplicate | 通过 |
| 后端真实 alert | `r2alert.py`：第 1 回合提交后 round 推送里陆野 `tier = critical`，同一批推送 xin `kind = alert`「陆野压力进入临界」（seq 126，排在 result / system 之后） | 后端通过 |
| alert 在前端播出 | 第一次实跑（`r2.mjs`）前端没播出这条 alert，查到下面的接缝问题，修后 `r2b.mjs` 复测通过（`p5-r2-alert.png`） | 修后通过 |

#### 复测时发现并修复：预告插队后吞掉排队中的播报（`src/live/ui/LiveXin.tsx`）

现象：第 1 回合结果后 4 s，第 2 回合事件预告的流式虚拟条目插队，把正在播的 result 打断。虚拟条目转成真实 xin（key 8）后，`run.key` 被抬到 8，播完 `lastKey = 8`，排在中间的 system（key 3）和 alert（key 4）一起被跳过，直播画面上永远不出现。连续两个回合都有事件时必现。
原因：`run.key = Math.max(run.key, entry.key)` 让正在播的条目吞掉了比它早到、还没播的条目。
修法：去掉这一行。插队的预告和它的真实 xin 同 id，已记在 `played` 里，不会重播；重连快照的「只补播最后一条」逻辑不受影响。
复测（`r2b.mjs`，前端播报条采样）：preview R1 → result R1（37.4 s）→ preview R2 插队（41.4 s）→ system R1（50.9 s）→ **alert R1「▲ 警报 陆野压力进入临界」（61.1 s）**。console error / pageerror 均为 0。
没有单测：这段调度逻辑在组件的 rAF 循环里，项目不做 DOM 单测；要单测得先把调度抽成纯函数，超出本轮范围。

### 看过但没改

- 横屏投票面板 x 1460–1896 与中心区右缘 1536 重叠 76 px 宽（y 84–864），只在事件生命周期内出现。审查没有列为问题，这轮不动；如果要严格满足 §6.5，可把面板改成 x 1540、w 356，需要先确认窄版排版。

### 构建与测试

| 项 | 结果 |
|---|---|
| `npm test` | 33 文件 1093 例全过（+1 文件 3 例） |
| `npm run build` | 0 错误，只有既有的 chunk > 500 kB 警告 |
| 全量 pytest | 971 passed、2 skipped（+2 例），没有运行 `-m live` |
| M1 基线 | CSV `A3E866F3…AEF2B9`、JSONL `BA84B0CD…FECD97D`，不变 |

### 清理

serve（脚本自启，`taskkill /T /F`）和 vite 进程树都已结束；netstat 无 8775 / 5180 LISTENING；5173 / 8765 没碰。`backend/out/p5verify-r2*` 已删。`git diff 1a905d5 --stat -- docs art package.json package-lock.json public/models` 为空。没有执行 commit / reset / checkout / stash / clean / push。

## Finalize

### 评审结论

`p5-realtime-integration/review.json` 第 2 轮：**APPROVED**。没有 blocking 项，只剩 3 条 non-blocking（P5-R6 / R7 / R8，见下文已知限制）。本轮没有改动项目代码。

### 最终测试 / 构建

| 项 | 结果 |
|---|---|
| `npm test` | 33 文件 **1093** 例全过，54.7 s |
| `npm run build` | 退出码 0，0 错误；只有既有的 chunk > 500 kB 警告（ShipStagePage 1,297.06 kB） |
| 全量 pytest（`.\.venv\Scripts\python.exe -m pytest`） | **971 passed、2 skipped**（两条都是 `test_llm_live.py` 的 live 用例），0 failed / 0 errors，180 s；没有运行 `-m live` |
| M1 基线（`--fast-forward 20 --milestone 1 --out-dir out\m1chk`） | CSV `A3E866F3344ECCE59E5FA987E2EE05F23F03A1A08907468F05A1D12EE3AEF2B9`、JSONL `BA84B0CD838A2C2F529FCCC2FC122033A2071B1373059DB725FD0A069FECD97D`，不变 |

### 范围核对

- `git diff 1a905d5 --stat -- docs art package.json package-lock.json README.md public/models` 为**空**，`git status --short` 对这些路径也没有输出（没有未跟踪新增）。
- `git diff 1a905d5 --stat`：48 files changed，+1342 / −205，和第 1 / 2 轮一致。
- 没有 `.env`：工作区只有 `backend/.env.example`，新增一行 `REDSHIP_WS_TOKEN=`（空值）和注释；原来 3 个 key 变量仍为空。
- key / token 扫描：对全部已改和新增文件匹配 `sk-…`、`Bearer …`、`api_key/token/secret = <20+ 字符>`、GUID、`AKIA…`、`ghp_…`。命中的只有测试假值：`tests/test_llm_config.py` 的脱敏用例（`sk-proj_AbCdEf…`、`plainvalue-without-prefix-42`）、`tests/test_live_server.py` 的 `TOKEN = "test-ws-token-0123456789"`、`tests/test_ws_protocol.py` 的 `tok-very-secret-value`。另有 2 处误报（plan.md 里的路径和 `task_id`）。没有真实 key 或 token。

已修改的已跟踪文件（48）：
- `.agents/tasks/task-ship3d-p4/features/FEAT-001.json`（点名例外）
- backend：`.env.example`、`README.md`、`requirements.txt`、`redship_engine/cli.py`、`redship_engine/rule_engine.py`、`redship_engine/data/{llm,params}.yaml`、`redship_engine/narrative/{llm_client,llm_config,providers,validation}.py`、`redship_engine/schemas/{init_state,llm,params,state}_schema.json`、`tests/test_{cli,llm_client,llm_config,providers,snapshot,validation}.py`
- src：`components/Viewport3D.tsx`、`data/mock.ts`、`types.ts`、`sim/{SimulationContext.tsx,engine.ts}`、`ship3d/{ShipStage.tsx,crew.config.ts,ship.config.ts}`、`ship3d/__tests__/{actionMachine,followShot,interiorLayout,scheduler}.test.ts`、`ship3d/scene/{CameraRig,ShipScene}.tsx`、`ship3d/scene/crew/{Crew.tsx,CrewTag.tsx,actionMachine.ts}`、`ship3d/scene/decks/decor.tsx`、`ship3d/scene/interior/{RoomShell.tsx,layout.ts,props/SealedProps.tsx}`、`ship3d/sim/scheduler.ts`、`ship3d/stage/crewPerf.ts`、`ship3d/ui/{DebugPanel,FeedTags,XinTicker}.tsx`

新增的未跟踪文件（111）：
- `.agents/tasks/p5-verify.md`；`.agents/tasks/p5-realtime-integration/`：`plan.md`、`review.json`、`review.md`、`task-p5-realtime-integration/{context.json,task.json,features/FEAT-001…006.json}`
- backend：`docs/ws-protocol.md`；`redship_engine/data/{room_access.json,serve.yaml}`；`redship_engine/live/{__init__,cli_serve,clock,danmaku,lines,partial_json,protocol,schedule,serve_config,server,session,votes}.py`；`redship_engine/schemas/{room_access,serve,ws_protocol}_schema.json`；`tests/live_samples.py`；`tests/test_{danmaku,engine_vote_hook,live_isolation,live_schedule,live_server,live_session,live_votes,ws_protocol}.py`；`tests/fixtures/ws/`：client 6、invalid 14、server 16 个 JSON
- 前端：`src/__tests__/types.test.ts`；`src/live/`：`DirectorDriver.tsx`、`LiveBridge.tsx`、`audienceSim.ts`、`director.ts`、`directorControl.ts`、`expression.config.ts`、`expression.ts`、`live.config.ts`、`liveStore.ts`、`portrait.ts`、`protocol.ts`、`stageClient.ts`、`typewriter.ts`、`ws_protocol.schema.json`、`ui/{DialogueBox,LiveDebugSection,LiveXin,PortraitPlaceholder,VotePanel}.tsx`、`ui/portraitPreview.ts`、`__tests__/{audienceSim,director,expression,liveStore,overlay,protocolParity,roomAccessParity,stageClient,typewriter}.test.ts`、`__tests__/fixtures.ts`；`src/ship3d/scene/fx/AltarHologram.tsx`；`src/ship3d/stage/{altarState,feedHighlight}.ts`
- 点名例外：`public/portraits/README.md`、`scripts/dev.ps1`

### 清理

- `C:\Windows\TEMP\redship-p5-verify` 已删除（552 个文件，含 Playwright `node_modules`、s1–s6 / r1 / r2 脚本与结果、`r2-init.yaml` / `r2-llm.yaml`、serve / vite 日志、pid 文件）。PowerShell `Remove-Item -Recurse` 报拒绝访问，改用 `rd /s /q` 删除，之后 `Test-Path` 为 False。`%LOCALAPPDATA%\Temp` 下没有 `redship*`。pytest junit 临时文件用完即删。
- netstat 没有 8775 / 5180 监听。剩下的 node / python 进程（openclaw、Codex、其它 Playwright 守护、`http.server 4177`）都不是本工作流起的，没碰。
- `src/`、`backend/`（排除 `.venv` / `__pycache__` / `.pytest_cache`）下没有 `*.tmp`、`*.bak`、`*.orig`、`*~`，也没有 diag / scratch / r1* / r2* 之类的临时测试。`backend/out/` 只剩各里程碑的既有产物和 `serve`、`m1chk`，都被 .gitignore 忽略。

### 已知限制

1. **P5-R6**（non-blocking）：第 2 轮的横屏截图 `p5-r2-dialogue-landscape.png`、`p5-r2-obs-landscape.png`、`p5-r2-vote-disabled.png` 里 3D 视口是空的。同一轮 B-11 和全景都渲染正常，这轮也只改了 DOM 叠层，所以大概率是 headless 截图时机或 WebGL 的问题，不像回归。几何约束有 `overlay.test.ts` 锁住。「OBS 横屏台词不挡船员」还缺一张舱室画面完整渲染的实拍，下次跑运行期验证时补。
2. **P5-R7**（non-blocking）：横屏投票面板从 x 1460 起，压进中心 60% 区右缘 76 px（中心区右缘 1536），事件预告 / 结果期的事件舱镜头里会出现。两个选择：改成 x 1540、w 356（窄版排版要先确认），或者请用户在 plan §6.5 里接受这个例外。属于版面决定，本轮没动。
3. **P5-R8**（non-blocking）：`LiveXin` 的「预告插队不吞排队播报」修复没有单测，只有 `r2b.mjs` 的一次运行期采样。建议把 rAF 里的选条 / 收尾逻辑抽成纯函数，补一个用例：result 播放中预告插队，之后 system 和 alert 仍按顺序播出。
4. **OpenAI 默认模型**：保留 `gpt-6-luna`（`data/llm.yaml`、README 服务商表）。本轮直接打开官方模型页返回 HTTP 403，改用联网搜索复核：搜索结果里有官方页 [GPT-6 Luna Model](https://developers.openai.com/api/docs/models/gpt-6-luna)，摘要写明 Chat Completions 在 reasoning effort 为 none 时支持 function calling，和配置里的 `reasoning_effort: none` + `v1/chat/completions` 一致；[官方发布文](https://openai.com/index/introducing-gpt-6-sol-and-luna/) 也确认了 GPT-6 Luna 这个型号。注意：[Using GPT-6](https://developers.openai.com/api/docs/guides/latest-model) 指南说 none / minimal 不受支持，这条看起来针对的是旗舰型号，不是 Luna。真实调用如果返回 400，现有的参数降级兜底会接住。本轮没有运行 live。默认 provider 仍是 mock。
5. 沿用第 5 节的其它限制：mock 流式很快结束，preview 样式播报条本轮没单独截到；headless 帧率 6–57 fps；dev 服务器下 portraits 404 = 0，生产静态服务器下会有 ≤ 48 条 404；vite 监听 0.0.0.0（后端只绑 127.0.0.1）。`--allow-remote` 不强制 token，只告警（D9）。
6. 立绘还没做好，现在全部是占位立绘（`public/portraits/README.md` 写了文件约定）。另外 `followCamera.test.ts` 在前后端测试并行时偶尔超过 5 s 超时，属于既有问题，单独跑全过。

### 下一步建议

- 提交 P5：编排者负责，本步骤没有执行 git 写操作。
- 用户已定下一步优先做 P4 角色与镜头精修。可以顺带处理 P5-R7（投票面板位置，先请用户拍板）和 P5-R8（`LiveXin` 调度抽纯函数 + 单测）。立绘到位后，把 P5-R6 要的 OBS 横屏台词实拍一起补上。
- 真实 provider 联调（OpenAI / DeepSeek / 自定义）需要用户提供 key 并确认后，跑一次 `pytest -m live`。

## P5-R7 修复（用户选择「移」）

- `src/live/live.config.ts`：横屏投票面板 `{x 1460, w 436}` 改为 `{x 1540, w 356}`（右缘仍 1896），与中心 60% 区（右缘 1536）不再相交。
- `src/live/ui/VotePanel.tsx`：横屏窄栏 3–4 个选项时（`dense`）选项字号 22 → 20、内边距 10 → 7、间距 12 → 8；2 个选项和竖屏不变。
- `src/live/__tests__/overlay.test.ts`：新增「横屏投票面板在中心 60% 区右侧」用例。
- 运行期（serve mock + vite，1920×1080）：面板 DOM [1540, 84, 356, 780]；2 选项（MICRO_MEDBAY_ROUND）与 4 选项（EVT_ENGINE_OVERLOAD，老周初始压力 78）两种情况 scrollHeight = clientHeight，选项 scrollWidth = clientWidth，结果行底 842 < 面板底 864，无溢出；console error / pageerror 0。截图 `p5-r3-vote-voting-landscape.png`、`p5-r3-vote-result-landscape.png`、`p5-r3-vote4-voting-landscape.png`（3D 视口空白同 P5-R6，headless 问题）。
- `npm test` 33 文件 1094 例全过；`npm run build` 0 错误。并行负载下 vitest 报过 1 次 Errors（既有的 followCamera 超时问题），单独重跑全过。

## P5-R8 修复（LiveXin 排期抽纯函数 + 单测）

- 新增 `src/live/xinSchedule.ts`：`xinItems`、`isLiveConn`、`createXinRun`、`xinTick(run, state, t, dt, cfg)`。逻辑原样搬出（快照只补播最后一条、预告插队不抬高 run.key、STALL_MS、xinLingerMs、xinBacklog），返回 show（undefined 不变 / null 清空 / 条目）。
- `src/live/ui/LiveXin.tsx`：只保留 rAF、setState、逐字写 textContent 和样式；`isLiveConn` / `xinItems` 从 xinSchedule 转导出，DialogueBox / VotePanel 的导入不变。
- 新增 `src/live/__tests__/xinSchedule.test.ts`（6 例）：result 播放中预告插队后 system / alert 仍按顺序播出（播出序列 k2 → preview-2 → k3 → k4）；虚拟条目被真实 xin 接替时接着打；快照只补播最后一条；backlog 跳到最近 3 条；流式停滞超时换下一条；断开时清空。把旧的 `run.key = Math.max(run.key, entry.key)` 临时加回去，第 1 例失败（实际只播 k2、preview-2），确认这个用例能抓住原 bug；已还原。
- `npm test` 34 文件 1100 例全过；`npm run build` 0 错误；`tsc --noEmit` 0 错误。
- 运行期（serve mock + vite，横屏 1280×720，90 s）：播报条依次播出 preview R4 → result R4（票数不足·自动决策）→ system R4–R7 → preview R8；console error / pageerror 0。临时脚本已删，8775 / 5180 无监听。
