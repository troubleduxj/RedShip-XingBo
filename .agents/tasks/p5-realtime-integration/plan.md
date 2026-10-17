# P5 实施计划：后端实时服务 × 3D 舞台联调

本文是 P5 唯一的施工依据。工作拆成 6 个 FEAT，工件在 `d:\Projects\redship\.agents\tasks\p5-realtime-integration\task-p5-realtime-integration\`（`task.json`、`context.json`、`features/FEAT-00N.json`）。FEAT 文件写可执行步骤、验收项和验证命令；本文写决策、协议、规则表和测试清单。两者冲突时以本文为准，并把冲突写进该 FEAT 的 `findings`。

用户决定（权威）：人物精修暂缓、先联调；立绘用占位图；LLM 支持 OpenAI / DeepSeek / 自定义 OpenAI 兼容接口（已有）；默认 provider 保持 mock。

## 0. 硬约束与范围

| 路径 | 权限 | 说明 |
|---|---|---|
| `backend/**` | 可改 | 实时服务、引擎投票钩子、M3 minor 修复、文档 |
| `src/**` | 可改 | 联调客户端、叠层 UI、导播、P4 遗留 |
| `public/**` | 可写 | 只新增 `public/portraits/README.md`（命名说明）；不放图片；`public/models/*` 不动 |
| `.agents/tasks/p5-*`、`.agents/tasks/p5-realtime-integration/**`、`.agents/tasks/p5-verify.md`、`.agents/screenshots/p5/` | 可写 | 计划、FEAT、验证、截图 |
| `scripts/dev.ps1` | 新建（唯一例外 1） | 任务原文第 4 条点名要求；根 `README.md` **不改**，启动说明写进 `backend/README.md` 并在 dev.ps1 头注释里重复 |
| `.agents/tasks/task-ship3d-p4/features/FEAT-001.json` | 只改 findings 笔误（唯一例外 2） | 任务原文点名要求「改正 FEAT-001 findings 里的笔误」 |
| `docs/**`、`art/ship/**`、`art/characters/**`、`art/portraits/**`、`package.json`、`package-lock.json` | **只读** | 前端不加依赖 |

流程约束：
- 不执行 `git commit / reset / checkout / stash / clean`。核对范围只用 `git -C d:\Projects\redship status --short` 和 `git -C d:\Projects\redship diff 1a905d5 --stat`。基线 HEAD 1a905d5。不使用 worktree，工作目录就是 `d:\Projects\redship`。
- 用户自己的 vite 可能在 5173，不碰。验证用前端 `npm run dev -- --port 5180 --strictPort`、后端 `--port 8775`，后台启动，用完 `taskkill /T /F` 并用 `netstat -ano | findstr` 确认端口释放。
- 不运行 `pytest -m live`，不读取、不打印真实 API key（be-m3-verify 约定）。
- 浏览器验证沿用 P4 做法：Playwright 1.55.0 装在 `%TEMP%\redship-p5-verify`（不进 package.json），chromium 用 `%LOCALAPPDATA%\ms-playwright` 缓存，`--use-angle=d3d11`；截图存 `d:\Projects\redship\.agents\screenshots\p5\`，验证记录写 `d:\Projects\redship\.agents\tasks\p5-verify.md`。临时目录在 finalize 删除。
- 构建 / 测试命令：前端 `npm run build`（tsc -b && vite build）、`npm test`（vitest run，node 环境，无 jsdom；基线 23 文件 923 例全过）；后端在 `backend\` 下 `.\.venv\Scripts\python.exe -m pytest`（基线 675 passed、2 skipped，约 2–5 分钟；没有 pytest-asyncio，异步测试一律在同步测试里 `asyncio.run(...)`）。

## 1. FEAT 拆分与顺序

| FEAT | 类型 | 内容 | 依赖 |
|---|---|---|---|
| FEAT-001 | fix | P4 遗留 6 条 + 跟随镜头遮罩：舱号牌「B·06」、火种库天花、A-03 前景、信物按墙钟推进、FEAT-001 findings 笔误；信物 30 s 超时调试读数 | 无（与其余 FEAT 独立，先做以免和 FEAT-004/005 改同文件时冲突） |
| FEAT-002 | feat | 后端核心（无网络）：M3 六条 minor；引擎投票钩子 `tick(chosen_option_id)` 与 `RoundPreview.auto_scores`；`live/` 包：协议 schema v1 + 共享 fixtures、serve 配置、作息 / 意图规划、投票箱与融合、会话时序状态机（假时钟）、弹幕适配器、台词与「薪」播报组装 | 无 |
| FEAT-003 | feat | 后端网络层：`websockets==17.2`、WS 服务（绑定 / Origin / token / 大小与速率限制 / 快照 + 增量 / 断线）、`python -m redship_engine serve` 子命令、`backend/docs/ws-protocol.md`、README、`.env.example`、`scripts/dev.ps1` | FEAT-002 |
| FEAT-004 | feat | 前端数据面：`src/types.ts` RoomId 统一（P20）、`src/live/` 协议类型 + schema 副本 + 守卫解析、WS 客户端（重连 / 回退本地 / 快照优先）、LiveStore、调度器后端目标模式、LiveBridge（目标舱 / 压力 / 信物 / 交谈）、对照测试 | FEAT-002 的 schema 与 fixtures（FEAT-003 的 serve 用于手工冒烟，不是单测前提） |
| FEAT-005 | feat | 前端叠层与导播：「薪」播报条（打字机 / 流式 / 分类样式）、立绘对话框 + 占位立绘 + 表情映射、投票面板、祭台全息 + 船长席那一路高亮、自动导播（横屏 + 竖屏 3 路）与手动覆盖、调试面板（联调 / 暂停继续单步 / 模拟观众 / 立绘预览） | FEAT-004 |
| FEAT-006 | test | 运行期整体联调验证：后端 + 前端实跑、Playwright 截图、协议安全实测、断线重连、DC 预算、信物 30 s 超时实拍、OBS URL；写 `p5-verify.md` | FEAT-001–005 |

顺序执行 001 → 006，然后进入修复-审查循环（semantic_reviewer 写 `p5-realtime-integration\review.json`），最后 finalize（不提交）。

## 2. 关键决策（每条附理由）

- **D1 WebSocket 库：`websockets==17.2`（精确锁定，无传递依赖）。** 纯 asyncio，自带握手期 `process_request`（路径 / token 前置检查）、`origins` 白名单、`max_size` 消息上限（超限自动 1009 关闭）和 ping 心跳；不需要 HTTP 框架。starlette + uvicorn 要引入 5–8 个包（含 click、h11 版本冲突风险），这里只需要一个 WS 端点。规划时 `pip index versions websockets` 确认最新版 17.2，venv 是 Python 3.12.10。实现时先读已安装版本的 `websockets.asyncio.server.serve` 签名再写代码，签名与本文不符时以实际 API 为准并记进 findings。
- **D2 状态写入通路不变。** WS 消息只能变成「投票」；投票箱只接受 `(event_id, option_id, user_id)` 三个字段，计票与融合只产出一个 `option_id` 字符串；`RuleEngine.tick(chosen_option_id=...)` 自己用 S5 构建的选项表核对（必须是本回合 enabled 选项），不合法就回退 auto_agent 并记 warning；被选选项照常走 `TagResolver.resolve`。LLM 输出（叙事、台词、润色选项文本）只进推送和日志，永不传给 `tick()`。`live/` 包不得引用 `StateStore / StateWriter / issue_writer / TagResolver / EffectBundle / transaction / from_json / _state / _store / _writer`（AST 测试）。
- **D3 `tick(chosen_option_id=None)` 的记录口径。** 参数为 None 时行为与字节输出和现在完全一致（`--fast-forward` / `--run` / M1 基线不变）。非 None 时 S6 仍调用 `auto_agent.decide` 拿全部得分，`record.event` 只在这种情况下多两个键：`decision_source`（`vote` / `auto_agent_fallback`）和 `auto_choice`（auto_agent 原本会选的 option_id）。`RoundPreview` 增加带默认值的 `auto_scores: Mapping[str, float]` 与 `auto_choice: str | None`（在 preview 视图上调用同一个 `auto_agent.decide`，不提交），给投票融合用。
- **D4 投票融合：默认 `weighted`，按 `params.captain_decision_style` 的 `poll_weight 0.70 / preset_weight 0.30`。** 理由：文档 C 已为投票预留这两个权重，「观众即船长」但船长风格保留 30% 话语权，与设定一致。公式见 §5。`serve.yaml: vote.fusion` 可切到 `majority`（简单多数），两种都实现、都测。结果推送带完整拆解，前端结果页显示「观众 70% · 船长风格 30%」，让翻盘可解释。
- **D5 位置意图不写入状态。** `crew.room_id / activity_intent` 仍是引擎状态里的预留字段（恒为初值 / null），JSONL 和 CSV 字节不变。意图是 `live/schedule.py` 每回合从「舰时 + 作息表 + 压力档位 + 事件」派生的只读投影，只进推送。理由：写进状态会改变全部基线，而且位置不影响任何规则。
- **D6 作息表和禁入表放数据文件。** 作息、意图规则、台词模板、播报模板放新文件 `backend/redship_engine/data/serve.yaml`（+ `schemas/serve_schema.json`，加载期校验）；船员 id 只出现在 yaml 里（`test_architecture` 禁止 .py 硬编码船员 id）。禁入表放 `backend/redship_engine/data/room_access.json`（JSON，前端 vitest 用 node fs 直接读，和 `ship.config.ts canEnter` 逐格对照 6 × 23）。`params.yaml world.activity_intents` 改为新 6 项 `[work, rest, meal, sleep, duty, event]`（当前没有任何代码读取它，规划时 grep 确认），serve 配置校验作息里的意图 ⊆ 这个列表。
- **D7 协议：名字 `redship.stage`，版本 `v = 1`。** 端点 `ws://127.0.0.1:8765/ws/stage`。旧的 `src/api/ws.ts` + `/ws/live` + `src/types.ts LiveMessage` 留给 2.0 原型页（Live / Monitor / Director / Dev），不改协议；后端不服务 `/ws/live`，原型页照旧回退 Mock。理由：新协议与旧 `WorldState` 结构完全不同，复用同一路径会让原型页误判为「已连接」而冻结。
- **D8 schema 两份 + 共享 fixtures。** 权威 schema `backend/redship_engine/schemas/ws_protocol_schema.json`（JSON Schema 2020-12）；前端副本 `src/live/ws_protocol.schema.json` 必须逐字节相同（vitest 对照）。前端手写 TS 类型 `src/live/protocol.ts` + 手写守卫 `parseServerMessage`（不加 ajv）；`protocol.ts` 导出 `MESSAGE_FIELDS`（每种消息的 required / optional 字段名），vitest 与 schema 的 `required` / `properties` 对照。共享样例 `backend/tests/fixtures/ws/{server,client,invalid}/*.json`：pytest 用 jsonschema 校验，vitest 用守卫解析，两边对同一批文件给出同样的接受 / 拒绝结论。
- **D9 鉴权与暴露面。** 默认只绑 `127.0.0.1`；`--host` 给非回环地址时必须同时给 `--allow-remote`，否则退出码 1，给了也在 stderr 打红字警告。token 可选：环境变量名在 `serve.yaml auth.token_env`（默认 `REDSHIP_WS_TOKEN`），变量有值即启用，`--require-token` 让「没设变量」变成配置错误；token 值不写进代码、配置、日志、推送。客户端在 `hello` 消息里带 token（浏览器 WebSocket 不能加请求头），服务端 `hmac.compare_digest`。Origin 白名单防跨站 WS 劫持（缺 Origin 的非浏览器客户端放行）。README 明写：该服务没有完整鉴权、不加密，只能本机或可信局域网使用，不能暴露公网。
- **D10 断线容错：快照优先。** 每条增量消息带单调 `seq`；`snapshot` 带当前 `seq`。客户端每次（重）连接都是 hello → hello_ack → snapshot → 增量，丢弃 `seq ≤ snapshot.seq` 的消息；服务端每连接有界发送队列，溢出就以 1013 关闭，客户端重连拿新快照。
- **D11 表情映射在前端配置里。** 后端每条台词带 `stress_tier`、`token_edge`、`event_id`、`intent`；前端 `src/live/expression.config.ts` 用有序规则表映射到 8 种表情（§7）。这样本地演示和联调走同一张表，用户改表不碰逻辑代码。
- **D12 立绘与占位。** 加载 `/portraits/<crewId>_<expression>.png`（命名同 `art/portraits/portrait_prompts.md`）；每个 URL 一次会话只探测一次（`Image` 对象，结果缓存），缺失就画 SVG 占位（角色色剪影 + 姓名 + 表情标签 + 表情色调 / 纹样）。用户把 PNG 放进 `public/portraits/` 即生效。缺图会产生最多 48 条 404 资源日志，验证时单列统计，不算页面错误。
- **D13 本地模式 = P4 行为。** 连不上后端时：P4 调度器、mock 压力漂移、播报条显示机位名、不显示投票面板、默认不开自动导播（`?director=1` 可强制打开）。连上后端：调度器切「后端目标」模式、压力由推送驱动、自动导播打开。两种模式切换时船员保持当前位置继续走，不瞬移。
- **D14 跟随镜头遮罩（P4 遗留）。** 跟随目标处于 idle 且位于某舱内（`findRoomAt` 非空）时，`computeShot` 直接用该舱 `cams[0]` 的 roomShot（带 roomCut、tagMode、SHOT_LAYERS.room），镜头 id 仍是 CAM-TRK-<crew>；走廊 / 电梯段保持现有跟随机位，但 `tagMode` 改为只显示被跟随者（其他人的 DOM 名牌不透墙）。理由：舱室机位已经被遮罩规则测试全覆盖，复用比给跟随机位另造一套遮罩可靠。
- **D15 一键启动。** `scripts/dev.ps1` 同时起后端 serve 和前端 vite，打印 OBS URL，Ctrl+C 时 `taskkill /T /F` 两个进程树；端口被占用就报错退出，不去杀别人的进程。

## 3. 后端实时服务设计（FEAT-002 / FEAT-003）

### 3.1 模块

| 文件 | 职责 |
|---|---|
| `redship_engine/rule_engine.py`（改） | `tick(chosen_option_id: str | None = None)`；`RoundPreview.auto_scores / auto_choice`（D3） |
| `redship_engine/live/__init__.py` | 空 |
| `live/serve_config.py` | 加载 `data/serve.yaml`（schema + 语义校验：作息覆盖 24 h 无重叠、房间 ∈ `params.world.room_ids`、船员键集合 = `crew_order`、意图 ⊆ `params.world.activity_intents`、引用的 room 对相应船员满足 `room_access.json`）和 `data/room_access.json`；合并 CLI 覆盖；从环境变量读 token（只存在内存，`repr` 脱敏）；拒绝 yaml 里出现明文密钥（复用 `narrative/llm_config.py` 的扫描函数，`*_env` 键名放行） |
| `live/protocol.py` | `PROTOCOL = "redship.stage"`、`PROTOCOL_VERSION = 1`；编译一次 `schemas/ws_protocol_schema.json`；`build_*()` 服务端消息构造（构造后断言通过 schema）；`parse_client_message(raw: str | bytes) -> ClientMessage`：先查字节数 ≤ `max_message_bytes`，再 `json.loads`，再 schema 校验（未知 type、多余字段、类型错误都拒绝），抛 `ProtocolError(code, detail)` |
| `live/partial_json.py` | `extract_partial_string(text, key) -> str | None`：从不完整 JSON 前缀里取某字符串字段已到达的部分（处理转义、`\uXXXX`、未闭合引号），给阶段1 流式逐段推送用 |
| `live/clock.py` | `Clock` 协议（`now()`、`async sleep_until(t)`）；`RealClock`（`time.monotonic`，按 `time_scale` 缩放）；`FakeClock`（测试：`advance(dt)` 推进并唤醒到期的 sleep） |
| `live/schedule.py` | `ship_time(round_no, cfg) -> (day, "HH:MM")`；`plan_intents(view, round_no, event, linger, cfg) -> Mapping[crew_id, Intent(room, intent, reason)]`，纯函数，确定性（随机只用 `hashrng.u(seed, round, purpose)`） |
| `live/votes.py` | `VoteBox`（按事件开 / 关、去重、计票）；`fuse(counts, preview_scores, enabled, rule, weights, min_valid) -> VoteOutcome(option_id | None, source, breakdown)` |
| `live/lines.py` | 台词与播报组装：阶段1 dialogue → 台词行；无台词时用 serve.yaml 模板；「薪」播报行（system / preview / result / alert）；所有文本按 `llm.yaml limits` 截断 |
| `live/danmaku.py` | `DanmakuSource`（ABC：`async messages() -> AsyncIterator[DanmakuMessage]`、`async aclose()`）、`parse_vote_text(text) -> option_id | None`、`MockDanmakuSource(seed, rate, distribution)`；会话把它们的消息转成 `source="danmaku"` 的投票，和 WS 投票同一入口 |
| `live/session.py` | `LiveSession`：**唯一**同时持有 `RuleEngine` 与 `NarrativeClient` 的 live 模块；回合时序状态机（§3.3）、暂停 / 继续 / 单步、快照组装、广播队列（`seq`）；只调用 `engine.preview()`、`engine.tick(chosen_option_id=outcome.option_id)`、`engine.view()` |
| `live/server.py` | websockets 服务：握手（路径、Origin）、hello / 鉴权、每连接收发任务、速率限制、有界队列、广播扇出（FEAT-003） |
| `live/cli_serve.py` | `serve` 子命令参数解析与启动；`cli.main` 在 `argv[0] == "serve"` 时转交（现有 parser 不动，`test_cli` 不受影响）（FEAT-003） |
| `redship_engine/data/serve.yaml`、`schemas/serve_schema.json`、`data/room_access.json`、`schemas/room_access_schema.json`、`schemas/ws_protocol_schema.json` | 配置与 schema |

所有新模块遵守 `test_architecture`：模块级不放可变值（用 tuple / frozenset / `types.MappingProxyType`），不用 global，不硬编码船员 id 和 tag id。

### 3.2 `serve.yaml` 默认值

```yaml
server:
  host: 127.0.0.1
  port: 8765
  path: /ws/stage
  allowed_origins: [http://localhost:5173, http://127.0.0.1:5173, http://localhost:5180, http://127.0.0.1:5180,
                    http://localhost:4173, http://127.0.0.1:4173]
  max_message_bytes: 4096
  max_clients: 16
  hello_timeout_seconds: 5
  send_queue_max: 256
  ping_interval_seconds: 20
  rate_limit: {messages_per_second: 50, burst: 100, max_invalid: 20}
auth:
  token_env: REDSHIP_WS_TOKEN        # 变量有值即启用 token；值永不写入任何文件
  controls_require_debug_role: true  # control / director 只接受 hello.role = debug 的连接
clock:
  tick_seconds: null                 # null = params.engine.tick_interval_seconds（60）；CLI --tick-seconds 覆盖，最小 1
  time_scale: 1.0                    # 所有时长 ÷ time_scale；范围 [0.1, 20]
  result_hold_seconds: 4             # 结果展示后至少再等这么久才开始下一回合
ship_time: {start_day: 1, start: "06:00", minutes_per_round: 15}
vote:
  events: all                        # all | major：哪些事件走投票流程（其余直接 auto_agent）
  fusion: weighted                   # weighted | majority（D4）
  tally_hz: 4
  # 时长与最少票数沿用 params.vote（preview 10 / window 25 / buffer 2 / min_valid_count 3），不重复配置
schedule: …（§3.4）
lines: …（台词模板、播报模板、ambient_every_rounds: 3、dialogue_ms_per_char: 160、dialogue_min_ms: 2500）
danmaku: {mock: {votes_per_second: 2.0, distribution: {A: 0.4, B: 0.3, C: 0.2, D: 0.1}}}
output: {dir: out/serve, vote_log: vote_log.jsonl}
```

`backend/.env.example` 增加 `REDSHIP_WS_TOKEN=`（空值，注释说明用途）。

### 3.3 回合时序状态机（`LiveSession`）

所有时长 = 配置秒数 ÷ `time_scale`。`T` 为本回合开始时刻。

```
IDLE ──(到点)──► PREVIEWING_ROUND: preview = engine.preview()
   ├─ 无事件，或事件不在 vote.events 内：
   │     record = engine.tick()（无投票的事件仍由 auto_agent 决策）→ 推 round / xin / dialogue
   │     → 下一回合开始 = max(T + tick, now + result_hold（有事件时）)
   └─ 有事件：
        EVENT_PREVIEW（10 s）：推 event_preview{deadline}，阶段1 流式 → narration_delta*，完成 → narration_final；
                               同时跑阶段2；fallback 时 narration_final.replace = true
        VOTING（25 s）       ：推 vote_open{options = 阶段2 润色文本（兜底用 skeleton）、enabled、closes_at}；
                               按 tally_hz 推 vote_tally
        BUFFER（2 s）        ：仍收票，推 vote_tally{phase: buffer}
        RESOLVING            ：关票 → outcome = fuse(...) → record = engine.tick(chosen_option_id=outcome.option_id)
                               （outcome.option_id 为 None = 票数不足 → 等价 auto_agent）
                               → 推 vote_result、round（含 crew_state / 亲和 / 效果摘要）、xin(result)、台词
        → 下一回合开始 = max(T + tick, now + result_hold)
```

- 阶段1 / 阶段2 的预算（8 s）已在加载期校验 ≤ 预告期 10 s，所以 vote_open 时阶段2 一定已经返回或兜底。
- **暂停**：冻结当前阶段剩余时间（记录 `remaining`），停止推 tally；**继续**：从剩余时间接着走；暂停时收到的票照收（投票窗口按剩余时间算）。**单步**（仅暂停时）：立即执行下一回合；有事件时预告 / 投票 / 缓冲时长都按 0 处理（阶段1 / 2 仍完整等到返回或兜底，只是不等计时），票数必然不足 → auto_agent；单步完成后保持暂停。
- 每回合产物：`--out-dir`（默认 `out/serve`）下写 `simulation_log.jsonl`、`simulation_out.csv`（复用 export 写入器）、`narrative_log.jsonl`（复用 narrative_export）、`vote_log.jsonl`（每个投票事件一行：event_id、counts、valid、outcome、breakdown；不含用户 id 明文，只记计数）。
- 确定性：不投票、mock provider、同种子时，serve 跑 N 回合后的最终状态哈希 = `--fast-forward N` 的最终状态哈希（测试断言）。

### 3.4 作息表与位置意图规则（`schedule.py` + `serve.yaml schedule`）

舰时：`minutes = start + (round − 1) × minutes_per_round`（默认第 1 回合 06:00，每回合 15 舰分钟，一舰日 96 回合）。

基础作息（全员共用，`[from, to)`，跨零点允许）：

| 时段 | 意图 | 目标舱 |
|---|---|---|
| 06:00–07:00 | meal | mess |
| 07:00–12:00 | work | 本人 `work_rooms` 中按 `hashrng.u(seed, round // work_block_rounds, "work:<crew>")` 选一间（`work_block_rounds: 8`，即约 2 舰时换一次工位） |
| 12:00–13:00 | meal | mess |
| 13:00–18:00 | work | 同上 |
| 18:00–19:30 | meal | mess |
| 19:30–22:30 | rest | 本人 `rest_rooms` 中按同样方式选一间 |
| 22:30–06:00 | sleep | 本人居住舱 |

每人参数（yaml 里，船员 id 只在这里出现）：

| crew | work_rooms | duty_room | rest_rooms | cabin |
|---|---|---|---|---|
| zhou_shenxing | engine_control, workshop, core | engine_control | workshop, mess, cabin_zhou | cabin_zhou |
| lin_zhiwan | medbay, counsel | medbay | hydro, mess, cabin_lin | cabin_lin |
| su_yan | nav, bridge, dome | bridge | dome, nav, cabin_su | cabin_su |
| a_li | hydro, galley | hydro | hydro, mess, cabin_ali | cabin_ali |
| chen_mo | logistics, galley | logistics | mess, logistics, cabin_chen | cabin_chen |
| lu_ye | security, armory | security | security, dome, cabin_lu | cabin_lu |

修正规则（按顺序应用，后者覆盖前者）：
1. **值班（duty）**：`night_watch.roster: [lu_ye, su_yan, chen_mo, zhou_shenxing]`，按舰日轮换，每天 1 人在 22:30–06:00 的 sleep 时段改为 `duty @ duty_room`。
2. **压力**（档位来自 `params.stress.bands`）：critical 且意图是 work / duty → `rest @ cabin`；high 且意图是 rest → `rest @ cabin`（独处）。meal / sleep 不改。
3. **事件**：从 event_preview 到 vote_result 再到其后 `event.linger_rounds: 1` 回合，事件 `actors` 全部改为 `event @ event.location`；非 actor 不受影响。
4. **禁入检查**（最后一道）：目标舱对该船员不可进（他人居住舱、`vault`、`escape_bay`、非陆野进 `armory`）时改用 `event.fallback_rooms[location]`（`armory → security`、`vault → security`、`escape_bay → logistics`、其他 → `mess`），并在 `reason` 里写 `fallback:<原舱>`。规则 4 在事件、作息、压力之后统一执行，所以任何路径都过不去禁入表。

每回合给每人输出 `{room, intent, reason}`；`reason ∈ {schedule, duty, stress, event, fallback:<room>}`。前端只拿 `room` / `intent`，自己挑锚点、寻路、乘梯。

### 3.5 投票箱与融合（`votes.py`）

- 有效票：`event_id` 等于当前开放事件、`option_id` ∈ 本事件 **enabled** 选项、在 VOTING 或 BUFFER 阶段到达、`user_id` 匹配 `^[A-Za-z0-9_.:-]{1,64}$`。去重键 = `user_id`（来源前缀由客户端写在 id 里：`sim-12`、`manual-3`、`dm:<平台用户>`）；**每人每事件只计第一票**，后续同人投票回 `vote_ack{accepted:false, reason:"duplicate"}`。
- 票数 `V < params.vote.min_valid_count`（3）→ `option_id = None`，`source = auto_agent_fallback`，引擎 auto_agent 决策。
- `weighted`（默认）：`share_o = votes_o / V`；`pref_o = (s_o − min s) / (max s − min s)`，`s` 为 `preview.auto_scores` 中 enabled 选项的得分，`max = min` 时全部取 1；`fused_o = w_p · share_o + w_s · pref_o`，`w_p, w_s` 为 `poll_weight / preset_weight` 归一化后的值（默认 0.7 / 0.3）。取 `fused` 最大；平分时依次比：票数多 → auto 得分高 → option_id 字母序。示例：A 6 票、B 4 票、auto 偏好 B → A = 0.42，B = 0.58，B 胜（结果页显示拆解）。
- `majority`：票数最多；平票比 auto 得分 → 字母序。
- `breakdown`：`{rule, weights, valid, min_valid, per_option: {A: {votes, share, pref, fused}, …}}`，原样推给前端、写 vote_log。

### 3.6 推送内容组装

- `crew_state`（每人）：`id, name, short, stress（1 位小数）, tier, room, intent, reason, token: {triggered, edge}`。tier 用 `params.stress.bands`；edge 在回合结算后取 JSONL 口径（`record.crew[cid].token_trigger.edge`）。
- 亲和摘要：30 个有向对当前值（1 位小数）+ 本回合 tag 造成的变化列表 `changes: [{source, target, delta}]`（取 `record.effects.affinity`，不含回归）。
- 台词：事件回合取阶段1 `dialogue`（speaker 是 crew_id，校验已保证合法），每行一条 `dialogue`；阶段1 兜底或无台词时，从 `lines.templates.event` 给事件第一个 actor 生成 1 行模板台词；平静回合每 `ambient_every_rounds` 回合从意图为 meal / rest 的船员里确定性挑 1 人，用 `lines.templates.<intent>` 生成 1 行。`duration_ms = max(dialogue_min_ms, len(line) × dialogue_ms_per_char)`。
- 「薪」播报：每回合 1 条 `system`（模板 `第{round}回合 · 舰时 {time} · {summary}`）；事件预告 `preview`（阶段1 broadcast，流式时带 `stream_id`，final 时 `final: true`）；结果 `result`（`船长的选择：{option_id}. {text}（{source_label}）`，source_label：观众投票 / 票数不足·自动决策 / 自动决策）；`alert`：某人档位升到 critical 时 1 条。
- 阶段1 流式：每个 delta 到达后用 `extract_partial_string` 取 `broadcast` 与 `narration` 已到达部分，只推新增字符（`narration_delta{event_id, attempt, field, text}`）；attempt 变化时先推 `narration_delta{reset: true}`；final 推 `narration_final{broadcast, narration, fallback, replace}`，前端以 final 为准。

### 3.7 M3 六条 minor（FEAT-002）

| # | 问题 | 修法 | 测试 |
|---|---|---|---|
| 1 | 流式阶段1 被 6 s 总超时截断 | `llm.yaml` 新键 `stream_idle_timeout_seconds: 6.0`（schema 同步）；`_call` 对流式请求不再包整体 `wait_for(timeout_seconds)`，改为对每个 chunk 的 `__anext__` 包 `wait_for(stream_idle_timeout_seconds)`（首包同样适用）；整体时长只由阶段预算管；非流式不变 | mock `chunk_delay_ms` 让总时长 > timeout_seconds 但每块 < idle → 成功；某块卡住 > idle → `timeout` 并重试 |
| 2 | 60 rpm 最小间隔吃掉阶段2 预算 | `RateLimiter` 改令牌桶：容量 `rate_limit.burst`（新键，默认 2），按 rpm/60 每秒补充；构造参数注入 `clock` / `sleep` | 假时钟：前 2 次立即返回、第 3 次等 1 s；阶段1 / 2 同时发出时都不等待 |
| 3 | `finish_reason == "length"` 原样重试 | 非流式读 `ChatResponse.finish_reason`，流式在 SSE 最后一个 choice 上记 `provider.last_finish_reason`（mock 也设置）；`length` 时下一次尝试 `max_tokens × length_retry_factor`（新键 1.5，封顶 `max_tokens_cap`：stage1 1600 / stage2 600）；已到封顶仍 length → 直接兜底，reason `truncated`（加进 OUTPUT_REASONS） | mock 新 behavior `truncated`：第一次 length、第二次正常 → 成功且第二次请求的 max_tokens = 1200；一直 length → 兜底 truncated |
| 4 | 「滚」误伤「滚动」 | `llm.yaml` 林知晚 forbidden_phrases 改为 `[闭嘴, 滚开, 你滚, 滚出去, 随便你]`；schema 规定 phrase `minLength: 2`（防回归） | 台词「屏幕在滚动」通过；「你滚吧」「滚开」判 forbidden_voice；单字 phrase 的 llm.yaml 加载失败 |
| 5 | 「林医生」不被认作林知晚 | `llm.yaml narrative.name_aliases`（键集合 = crew_order，默认 `lin_zhiwan: [林医生]`、`zhou_shenxing: [老周]`（short 已有则去重）、其余空列表）；称呼检查改成比「出现的船员集合」而不是字面名字 | skeleton「林医生，…」改写成「林知晚，…」通过；删掉称呼仍判 name_changed |
| 6 | OpenAI 默认模型未核实 | 联网查 OpenAI 官方模型页。规划时（2026-10）`https://developers.openai.com/api/docs/models` 显示 GPT-6 Luna 定位为低成本高吞吐模型，但页面没有给出 API id 字符串。实现时再查一次模型详情页；能确认 id 就保留 `gpt-6-luna` 并在 README 写来源和日期，不能确认就在 README 与 p5-verify.md 写「需用户确认」。默认 provider 保持 mock，不运行 live | `test_llm_config` 现有断言保持通过 |

README 的 M3 表格、llm.yaml 注释、`schemas/llm_schema.json` 同步更新。

## 4. 协议 v1（`redship.stage`，写进 `backend/docs/ws-protocol.md`）

公共信封：服务端消息 `{type, v: 1, seq, ts, ...}`（`seq` 每条 +1，`hello_ack` / `error` / `pong` / `vote_ack` 不占 seq，记 0）；客户端消息 `{type, v: 1, ...}`。所有对象 `additionalProperties: false`。字符串都有 `maxLength`。

服务端 → 客户端：

| type | 主要字段 |
|---|---|
| `hello_ack` | `protocol, server_version, client_id, role, auth: "token" | "none", controls: bool` |
| `snapshot` | `round, ship_time{day, time}, phase{name, remaining_ms, paused}, crew[crew_state], affinity, event | null（当前事件全貌：event、narration 已到达文本、options、tally、result）, recent_xin[≤20], recent_dialogue[≤10], config{tick_seconds, time_scale, vote{preview_s, window_s, buffer_s, min_valid, fusion}}, state_hash?`（`state_hash` 只发给 debug 角色，用于验证权限隔离） |
| `round` | `round, ship_time, crew[crew_state], affinity{pairs, changes}, decision{event_id, chosen_option, source} | null` |
| `event_preview` | `round, event{event_id, kind, title, location, location_label, actors}, preview_ms` |
| `narration_delta` | `event_id, attempt, field: broadcast | narration, text, reset?` |
| `narration_final` | `event_id, broadcast, narration, fallback, replace` |
| `vote_open` | `event_id, options[{option_id, text, enabled, reason?}], window_ms, buffer_ms` |
| `vote_tally` | `event_id, phase: voting | buffer, counts{A..D}, valid, remaining_ms` |
| `vote_result` | `event_id, source: vote | auto_agent_fallback | auto_agent, chosen_option, chosen_text, counts, valid, min_valid, breakdown` |
| `xin` | `kind: system | preview | result | alert, text, stream_id?, final` |
| `dialogue` | `line_id, speaker, line, room, stress_tier, token_edge, event_id | null, intent, source: llm | template, duration_ms` |
| `director` | `cmd: auto | focus_room | follow | cutaway | deck, room?, cam_index?, crew?, deck?, hold_ms` |
| `control_state` | `paused, phase` |
| `vote_ack` | `event_id, user_id, accepted, reason?: duplicate | closed | unknown_event | invalid_option` |
| `error` | `code: bad_message | too_large | rate_limited | unauthorized | unsupported_version | forbidden | server_busy, detail` |
| `pong` | — |

客户端 → 服务端：`hello{token?, role: stage | debug, client_name?, last_seq?}`、`vote{event_id, option_id, user_id}`、`director{cmd, …同上}`（需 debug 角色）、`control{action: pause | resume | step}`（需 debug 角色）、`ping`。

连接规则：握手路径必须是 `server.path`，Origin 不在白名单 → HTTP 403；握手后 `hello_timeout_seconds` 内必须收到 `hello`，否则关闭 4408；`v ≠ 1` → `error{unsupported_version}` + 关闭 4400；需要 token 而缺失 / 错误 → `error{unauthorized}` + 关闭 4401；超 `max_message_bytes` → 1009；速率超限 → `error{rate_limited}` 并丢弃，连续 3 秒超限关闭 4429；非法消息 → `error{bad_message}`，累计 `max_invalid` 次关闭 4400；超过 `max_clients` → 1013。

文档里每种消息给一个 JSON 示例（直接取 `backend/tests/fixtures/ws/` 的样例）。

## 5. CLI

```powershell
cd backend
.\.venv\Scripts\python.exe -m redship_engine serve --llm mock --tick-seconds 60 --port 8765
# 调试：5 s 一回合、时间加速 2 倍、开 mock 弹幕
.\.venv\Scripts\python.exe -m redship_engine serve --llm mock --tick-seconds 5 --time-scale 2 --danmaku mock
```

参数：`--host`（默认 127.0.0.1）、`--port`、`--allow-remote`、`--allow-origin URL`（可重复，追加白名单）、`--require-token`、`--tick-seconds`、`--time-scale`、`--start-paused`、`--max-rounds N`（到数后停推进，服务继续，测试用）、`--danmaku {off,mock}`、`--serve-config PATH`、`--out-dir`、`--seed`、`--params / --init-state / --tag-catalog / --events`，以及 LLM 组 `--llm / --model / --base-url / --llm-config / --env-file`（与 `--run` 同义，共用 `_narrator`）。退出码：0 正常（Ctrl+C）、1 配置错误（含非回环地址未给 `--allow-remote`、`--require-token` 但变量为空、缺 API key）。

## 6. 前端设计（FEAT-004 / FEAT-005）

### 6.1 模块（新目录 `src/live/`，纯 TS 与组件分开）

| 文件 | 内容 |
|---|---|
| `src/live/protocol.ts` | 手写 TS 类型（ServerMessage / ClientMessage 判别联合、CrewState、Intent、StressTier、Expression）、`PROTOCOL_VERSION = 1`、`MESSAGE_FIELDS`、`parseServerMessage(raw): ServerMessage | null`（手写守卫：type、v、字段类型、枚举、长度上限；多余字段拒绝）、`encodeClient(msg)` |
| `src/live/ws_protocol.schema.json` | 后端 schema 的逐字节副本（对照测试） |
| `src/live/live.config.ts` | WS 地址（默认 `ws://127.0.0.1:8765/ws/stage`；`?ws=` URL 参数、`VITE_STAGE_WS_URL` 覆盖；`?live=0` 强制本地）、token 来自 `?token=`、重连退避（首连 2.5 s 判本地，之后 1 → 2 → 4 → 8 → 15 s 封顶）、心跳（10 s ping，25 s 无消息判断线）、导播时长、打字机速率（播报 24 字 / s、台词 18 字 / s）、意图 → 锚点偏好、舱室溢出表、叠层版面矩形（§6.5） |
| `src/live/stageClient.ts` | `StageClient`：注入 `WebSocket` 工厂与定时器（可测）；状态 `connecting | live | reconnecting | local`；每次连接发 hello、等 snapshot 后才转 live；丢弃 `seq ≤ snapshot.seq`；`sendVote / sendControl / sendDirector`；local 状态下继续后台重连 |
| `src/live/liveStore.ts` | `liveReducer(state, msg)` 纯函数 + `LiveStore`（subscribe / getSnapshot，给 `useSyncExternalStore`）；维护 round、shipTime、crew、event 生命周期（preview / voting / buffer / result）、tally、播报队列、台词队列、paused、connection |
| `src/live/LiveBridge.tsx` | 放在 `ShipStage` 的 Letterbox 里，只订阅 store、不渲染 DOM：live 时 `world.setMode('remote')` + `perf.setMock(false)`；每个 round / snapshot：`world.setDirective(id, {room, intent})`、`perf.applyStress`；`token.edge` 为 true 时每回合每人调用一次 `api.playToken`；台词播放期间 `api.setTalking(speaker, true)`，结束置 false；转 local 时 `world.setMode('local')`、`perf.setMock(true)`、清 directive |
| `src/live/director.ts`（FEAT-005） | 纯函数自动导播（§6.3） |
| `src/live/expression.config.ts`、`expression.ts`、`portrait.ts`（FEAT-005） | 表情规则表、`expressionFor(ctx)`、`portraitUrl(crew, expr)` 与探测缓存 |
| `src/live/typewriter.ts`、`audienceSim.ts`（FEAT-005） | 打字机步进；模拟观众（种子随机、按分布、在投票窗口前 80% 内均匀发票、id `sim-<i>`） |
| `src/live/ui/*.tsx`（FEAT-005） | `DialogueBox`、`PortraitPlaceholder`、`VotePanel`、`LiveDebugSection` |

`src/types.ts`（P20）：`export type { RoomId } from '@/ship3d/ship.config'`；原 5 房间改名 `LegacyRoomId`，`mock.ts`、`sim/engine.ts`、`components/Viewport3D.tsx`、`sim/SimulationContext.tsx`、`pages/*`、`Character.room`、`DirectorFocus.roomId`、`ShotRecommendation.room`、`WorldState.activeRoom` 等全部改用 `LegacyRoomId`。只改类型名，原型页行为不变。

### 6.2 调度器「后端目标」模式（`src/ship3d/sim/scheduler.ts`）

- `ShipWorld.mode: 'local' | 'remote'`、`setMode(m)`；`setDirective(id, d | null)`，`d = {room, intent}`；`directiveOf(id)`。
- remote 且有 directive：idle 船员的目标舱 ≠ directive.room → 立即（忽略 dwell）`sendTo` 该舱，锚点按意图偏好挑空位：sleep → bed；meal → seat，其次 stand；work / duty → console，其次 stand / seat；rest → seat，其次 stand；event → stand，其次 console / seat。没有空锚点 → `LIVE.overflow[room]`（mess → galley、medbay → counsel、其余无）→ 仍没有就原地。
- 已在目标舱：sleep 不再挪；其他意图驻留到期后在同舱换一个空锚点（同偏好），不出舱。
- 正在走 / 乘梯时收到新 directive：本段行程照走完，到达后 dwell = 0，下一帧按新 directive 出发（不中途改路，避免电梯状态机出错）。
- directive.room 对该船员 `canEnter` 为 false → 忽略并记事件「拒绝前往 X」（后端已保证不会发生，这是第二道防线）。
- remote 但还没收到 directive（刚连上）→ 和 local 一样随机调度。切回 local：保留位置，dwell 重新随机。

### 6.3 自动导播（`director.ts`）

输入：live 状态（phase、event、当前台词）、世界快照（各船员所在舱）、手动覆盖、`now`。输出：单视图 `ShotState`、监控墙 3 路 `Feeds`、`highlightSlot`、`badge`。优先级从高到低：

1. **手动覆盖**：调试面板点机位，或收到后端 `director` 指令 → 保持 `hold_ms`（默认 20 s，`cmd: auto` 立即解除）。
2. **事件预告**：单视图 = 事件舱 `cams[0]`；墙 = [事件舱, 涉事第一位船员所在舱（不同于事件舱时，否则事件舱 cams[1] 或楼层镜头）, 舰桥 B-11]。
3. **投票中 / 缓冲**：单视图 = 舰桥 `bridge` cams[0]（CAM-B-11 空船长席）+ 角标「观众即船长 · 投票中」；墙 = [事件舱, 舰桥 B-11（高亮）, 涉事船员舱]，`highlightSlot = 1`。
4. **结果展示**（result_hold 期间）：单视图 = 事件舱；墙同预告。
5. **台词**：单视图 = 说话者所在舱（前端世界快照里的舱；在廊道 / 电梯就跟随该船员）；墙 feed0 = 说话者舱，其余保留。
6. **空闲轮换**：每 12 s 前进一格，序列 `[剖面全景, A 层, 有人舱#1, B 层, 有人舱#2, C 层, 有人舱#3]`（有人舱按人数降序、舱 id 字母序打破平局，轮换指针递增）；墙 feed0 在 [全景, A, B, C] 间轮换，feed1 / feed2 在有人舱里轮换且互不重复。
- 每个镜头至少保持 4 s（防闪切），机位 id 不变时不 dispatch。单视图用 `api.focus*`；墙用 `api.assignFeed`（不用 focus，避免 pushFeed 让 3 路一起下移）。
- live 模式默认开启；local 模式默认关闭（P4 行为），`?director=1` 强制开启。

### 6.4 表情映射（`expression.config.ts`，有序规则，命中即停）

| 序 | 条件 | 表情 |
|---|---|---|
| 1 | 本行说话者 `token_edge` 为 true | token |
| 2 | `stress_tier = critical` | breaking |
| 3 | 事件 ∈ 冲突事件（EVT_SEPARATION_SHADOW、EVT_ARMORY_REQUEST、EVT_VAULT_DEBATE、EVT_RATION_QUARREL、EVT_SUPPLY_SHORTFALL、EVT_ROUTE_DOUBT）且说话者是 actor 且 tier ≥ elevated | angry |
| 4 | tier = high | stressed |
| 5 | tier = elevated | worried |
| 6 | intent ∈ {work, duty}，或事件 ∈ {EVT_ENGINE_OVERLOAD, EVT_POWER_DILEMMA, MICRO_ROUTE_CHECK, MICRO_NIGHT_WATCH} | focused |
| 7 | intent ∈ {meal, rest}，或事件 = MICRO_DINNER | warm |
| 8 | 其余 | neutral |

占位立绘（`PortraitPlaceholder.tsx`，SVG 2:3）：角色色竖向渐变底 + 头肩剪影 + 姓名 / 岗位 + 表情标签（中文 + 英文后缀）；每种表情一个色调和符号以便一眼区分：neutral 灰蓝「—」、focused 青色准星环、warm 琥珀柔光晕、worried 黄色波浪眉线、stressed 橙色汗滴三点、breaking 红色横向错位条纹、angry 深红斜线排线、token 金色圆环 + 「信」字。`role="img"`，`aria-label="周慎行 · 担忧（占位立绘）"`。

### 6.5 叠层版面（设计坐标，按 `s = box.w / size.w` 缩放）

| 叠层 | 横屏 1920×1080 | 竖屏 1080×1920 |
|---|---|---|
| 「薪」播报条 | 现有顶条 0–64（不变） | 现有顶条（不变） |
| 对话框 | x 32, y 640, w 1000, h 224（ShipMap 880 之上，左下）；立绘 180×270 在框左侧上探 | x 24, y 1648, w 1032, h 248（第 3 路画面下半，导播把它分给最低优先的轮换镜头）；立绘 160×240 |
| 投票面板 | 右栏 x 1460, y 84, w 436, h 780 | 事件生命周期内替换 ShipMap 区 x 0, y 134, w 1080, h 250（2 × 2 选项格 + 倒计时条） |
| 「观众即船长」角标 | 单视图左上 x 32, y 84 | 被高亮那一路画面的角标位（FeedTags），边框改誓约红呼吸 |

主体区域（舱室镜头中心 60%）不被叠层覆盖：FEAT-006 用截图核对，必要时只调这张表的数值。

### 6.6 「薪」播报条（改 `src/ship3d/ui/XinTicker.tsx`）

- 中间文本区：播报队列非空时逐字打出当前条（流式条随 `narration_delta` / `xin` 增量追加，final 后整条替换），播完停留 4 s 再出下一条；队列空时回到原来的机位标签。
- 样式按 kind：system = 磷光绿 CRT；preview = 琥珀 + 「◆ 事件预告」前缀；result = 白字誓约红底条 + 「■ 决议」前缀；alert = 红字闪烁（`prefers-reduced-motion` 下不闪）。
- 右侧舰时：live 时显示后端 `ship_time`，local 时保持本机时间。`aria-live="polite"` 只播报完整条，不逐字触发读屏。

### 6.7 投票面板与祭台

- `VotePanel`：预告期显示事件标题、地点、流式情境文本和预告倒计时；投票期显示 A–D 选项（未解锁选项灰显 + 原因）、倒计时条、实时票数条（宽度 = 份额，带票数）、有效票 / 最少票；结果期高亮胜出项，显示来源（观众投票 / 票数不足·自动决策）与融合拆解一行。`role="region" aria-label="船长投票"`，票数条 `role="meter"`。
- 祭台全息 `src/ship3d/scene/fx/AltarHologram.tsx`：舰桥 `bridge_altar` 锚点 (40, −1.4, 0.2) 上方一个开口锥形光柱（加色混合、扫描纹，复用 `fx/glsl.ts`）+ 两道反向旋转的环 + 4 根按份额升降的细柱；投票期亮、其余时间暗到 15%。放 BASE 层（全景、楼层、舰桥舱室镜头都能看到），预计 +3–4 DC，FEAT-006 实测。数据通过一个可变 ref store 读，不触发 Canvas 重渲染。

### 6.8 调试面板新增「联调」区（`?debug=1`）

连接状态 / 协议版本 / 回合 / 阶段 / 剩余时间；暂停、继续、单步按钮（发 `control`，local 时禁用）；**模拟观众**：人数（1–500）、A–D 偏好权重滑条、「开始自动投票」开关（每个事件按分布自动投）、手动 A / B / C / D 按钮（每点一次一个新用户 `manual-<n>`）、「同一用户重投」按钮（`manual-dup`，演示去重）；导播：「自动」按钮、「同步到后端」开关（开时调试面板的机位操作同时发 `director` 指令，OBS 端跟随）；**立绘预览**：船员 × 表情下拉，弹出一条示例台词（截图核对 8 种占位用）。每个控件有 `data-testid`（`live-state`、`ctl-pause`、`ctl-resume`、`ctl-step`、`aud-count`、`aud-w-A`…、`aud-auto`、`vote-btn-A`…、`vote-dup`、`dir-auto`、`dir-sync`、`portrait-crew`、`portrait-expr`、`portrait-show`），以及 P4 遗留验证用的 `token-queue-<id>`（信物排队数）。

## 7. P4 遗留修复（FEAT-001）

| 项 | 修法 | 验证 |
|---|---|---|
| 跟随镜头遮罩 | D14：`computeShot` follow 分支在被跟随者 idle 且 `findRoomAt` 为某舱时返回 `roomShot(room, 0, …)`；`useShotCamera` 的 `roomCut` / `tagMode` 同步取该舱值；走廊 / 电梯段 `tagMode` 用新值 `'self'`（只显示被跟随者名牌；`TagMode` 加 `'self'`，CrewTag 处理） | `followShot.test` 新增：舱内 idle → layers = SHOT_LAYERS.room、roomCut = 该舱；走廊 → close 层、tagMode self；FEAT-006 截图跟随进舱不见邻舱 |
| 火种库天花（R1） | V-01 / V-02 眼高下调 0.25 m（−5.5 → −5.75 一带）并把 target.y 抬 0.1–0.2 m；仍超标时在火种库天花加一盏暗冷色自发光灯带（不加动态光，动态光仍 8 盏） | `roomMask.test` / `cameraOcclusion.test` 全过；截图像素：画面顶部 40% 行里亮度 < 0.05 的像素占比，修复前后都记进 p5-verify，目标 ≤ 50% |
| 编号混淆（R2） | 新函数 `roomPlateText(id)` 返回 `B·06`（中点 U+00B7），贴墙舱号牌和居住舱门牌用它；`roomCode` 本身（ShipMap、测试）保持 `B-06` | `interiorLayout.test` 断言 plate 文本形如 `/^[ABCV]·\d{2}$/`；截图里角标 CAM-B-09 与牌子 B·06 可区分 |
| A-03 前景（R3） | 工坊 detail 机位 pos.x 向船尾（x 减小）挪 0.6 m（8.4 → 7.8），fov 不变；测试或截图不过时只在 0.4–0.8 m 内微调，最终值写 findings | `cameraOcclusion.test` 过；探针 `__ship3dProbe(-0.85, 0)` 不再命中近景柜体（记录命中名） |
| 信物墙钟（R4） | `stepAnim` 增加参数 `wallDt`：信物进度 `token.t += wallDt`，`wallDt = min(rawDt, 1.0)`；淡化、转身仍用夹到 0.1 的 dt；`Crew.tsx` 传两者 | `actionMachine.test` 新增：8 fps（dt 0.125）下 4.5 s 信物在 4.5 ± 0.13 s 内结束；墙钟 6.89 s 的问题消失 |
| 信物 30 s 超时（R5） | 代码不改；调试面板加 `token-queue-<id>` 读数 | FEAT-006 实拍：陈默睡眠中 playToken，31 s 后队列 0、全程无 token 动作 |
| findings 笔误（R6） | 改 `.agents/tasks/task-ship3d-p4/features/FEAT-001.json` 的 findings：编号句改为「C-01/02 老周、C-03/04 陆野、C-05/06 林知晚、C-07/08 阿荔、C-09/10 苏砚、C-11/12 陈默、C-13 卫浴、C-14 逃生舱坞」，并把「C-07 淋浴间」改成「C-13 淋浴间」；先用 `roomCamId` 跑一次核对 | `node -e` 读 JSON 能解析；文本与 verify-p4 §8.2 一致 |

## 8. 测试清单

### 8.1 后端（`backend/tests/`）

| 文件 | 覆盖 |
|---|---|
| `test_engine_vote_hook.py`（新） | `tick(None)` 记录与原来逐键相等（无 `decision_source`）；`tick("B")` 用 B 的效果（与手工 resolve B 的结果比对）且记录 `decision_source = vote`、`auto_choice`；非法 id（E、disabled、无事件回合）→ auto + warning；`preview.auto_scores` 与同回合 tick 的 scores 相等 |
| `test_ws_protocol.py`（新） | schema 本身合法（Draft 2020-12 meta 校验）；`fixtures/ws/server/*`、`client/*` 全部通过，`invalid/*` 全部拒绝（未知 type、多余字段、v = 2、超长字符串、错误枚举、非对象）；每个 `build_*` 产物通过 schema；`PROTOCOL_VERSION == 1`；`parse_client_message` 超字节数先于 JSON 解析被拒 |
| `test_live_votes.py`（新） | 去重（同 user 两票计 1，回 duplicate）；窗口外 / 错事件 / disabled / 未知选项不计；user_id 格式；`V < 3` → None + auto_agent_fallback；weighted 公式表驱动用例（含 §3.5 示例、max = min、平票三级比较）；majority 用例 |
| `test_live_schedule.py`（新） | 舰时换算（第 1 回合 06:00、跨日）；7 个作息段；值班轮换；critical / high 修正；事件 actor 去事件舱、linger 1 回合；禁入：300 回合 × 6 人 × 若干种子全部目标满足 room_access；陆野可进 armory、老周遇 armory 事件 → security；确定性（同输入同输出） |
| `test_live_session.py`（新，FakeClock） | 平静回合按 tick_seconds 推进；事件回合消息顺序与时刻（event_preview@0、narration_delta*、narration_final、vote_open@10、vote_tally（4 Hz）、buffer@35、vote_result@37）；`time_scale = 2` 时全部减半；暂停冻结剩余时间、继续接着走；单步；阶段1 兜底时 `replace = true`；不投票 serve N 回合的最终状态哈希 = fast-forward N；投票路径 chosen 生效；台词 / 播报 / crew_state 内容；输出文件写出 |
| `test_live_isolation.py`（新） | AST：`live/` 不引用禁用名（D2）；只有 `session.py` 引用 `RuleEngine` 方法，`tick` 调用只带关键字 `chosen_option_id`，其值是 `fuse(...)` 返回对象的 `.option_id`；`live/` 不把 narrative 结果传给 engine；运行期：恶意消息集合（`set_stress`、多余字段、选项 E、错 event_id、超长、非 JSON、二进制帧、重复票、伪造 `vote_result`）注入会话后，每回合状态哈希序列 = 无消息基准序列 |
| `test_live_server.py`（新，真实 websockets，127.0.0.1:0） | 默认绑定 127.0.0.1（`getsockname`）；非回环 host 无 `--allow-remote` → 配置错误；token：缺失 / 错误 → 4401，正确 → hello_ack + snapshot；Origin 不在白名单 → 403，白名单内 / 缺 Origin → 通过；超大消息 → 1009；非法消息 → error 且连接保留，累计超限 → 4400；速率超限 → rate_limited；hello 超时 → 4408；`v = 2` → 4400；断线重连：断开后再连，第一条非 ack 消息是 snapshot 且 `seq` ≥ 断开前最后 seq，随后增量 seq 连续；debug 角色才能 control / director；广播扇出给多个客户端 |
| `test_danmaku.py`（新） | `parse_vote_text`：「A」「a」「选B」「投 c」「Ｄ」（全角）→ 选项，「ABC」「我选」「E」→ None；`MockDanmakuSource` 同种子同序列；会话把弹幕票按 `dm:` 前缀去重计入 |
| `test_cli.py`（追加） | `serve --help` 退出 0；`serve --host 0.0.0.0` 退出 1；`serve --require-token` 且变量为空退出 1；原有 CLI 用例不变 |
| `test_llm_client.py` / `test_providers.py` / `test_validation.py` / `test_llm_config.py`（追加） | §3.7 六条 |
| `test_architecture.py` | 不改，自动覆盖新模块 |

### 8.2 前端（vitest，node 环境）

| 文件 | 覆盖 |
|---|---|
| `src/live/__tests__/protocolParity.test.ts` | `ws_protocol.schema.json` 与后端 schema 逐字节相同；`MESSAGE_FIELDS` 与 schema 每个消息的 required / properties 相等；共享 fixtures：server 全部被 `parseServerMessage` 接受、invalid 全部拒绝；client fixtures 由 `encodeClient` 往返相等 |
| `src/live/__tests__/roomAccessParity.test.ts` | `backend/redship_engine/data/room_access.json` 与 `canEnter` 6 × 23 逐格一致；后端 `params.yaml world.room_ids` 集合 = `ROOM_IDS`（用正则抽取 yaml 行，不引 yaml 库） |
| `src/live/__tests__/stageClient.test.ts` | 假 WebSocket + 假定时器：首连成功 → hello → snapshot → live；2.5 s 无连接 → local 且后台重连、退避序列 1/2/4/8/15；重连后 snapshot 之前的增量被丢弃、`seq ≤ snapshot.seq` 被丢弃；心跳 25 s 无消息 → 重连；`?live=0` 不连接 |
| `src/live/__tests__/liveStore.test.ts` | 每种消息的 reducer 效果；事件生命周期 preview → voting → buffer → result → 清除；narration reset / final replace；播报 / 台词队列上限 |
| `src/live/__tests__/director.test.ts`（FEAT-005） | 优先级 1–6；最短保持 4 s；空闲序列与有人舱轮换；墙 3 路分配与 highlightSlot；手动覆盖过期与 `auto` 解除；local 默认关闭 |
| `src/live/__tests__/expression.test.ts`（FEAT-005） | 规则表 8 条逐条；`portraitUrl` 6 人 × 8 表情命名与 portrait_prompts.md 一致（`<id>_<expr>.png`） |
| `src/live/__tests__/typewriter.test.ts`、`audienceSim.test.ts`（FEAT-005） | 打字机步进 / 追加 / 替换；模拟观众人数、分布（大样本误差 < 5%）、id 唯一、发票时间在窗口前 80% 内、同种子可复现 |
| `src/ship3d/__tests__/scheduler.test.ts`（追加） | remote + directive 立即出发、锚点意图偏好、溢出表、同舱换锚、行程中不改路、不可进入的 directive 被忽略、模式切换不瞬移 |
| `src/ship3d/__tests__/followShot.test.ts`、`interiorLayout.test.ts`、`actionMachine.test.ts`、`roomMask.test.ts`、`cameraOcclusion.test.ts`（追加 / 更新，FEAT-001） | §7 |
| `src/__tests__/types.test.ts`（新） | `expectTypeOf<RoomId from '@/types'>().toEqualTypeOf<RoomId from ship.config>()` |

每个 FEAT 收尾都跑 `npm test` + `npm run build`（前端）或全量 `pytest`（后端），涉及两边的 FEAT 两边都跑。

## 9. 运行期验证（FEAT-006，写 `.agents/tasks/p5-verify.md`，截图 `.agents/screenshots/p5/`）

| 项 | 方法 | 证据 |
|---|---|---|
| 一键启动 | `scripts\dev.ps1 -Port 8775 -FrontPort 5180 -TickSeconds 8`；确认两个进程起来、打印 URL、Ctrl+C（或脚本 `-Stop`）后端口释放 | 日志、netstat |
| 连接与快照 | `?page=ship&layout=landscape&debug=1&ws=ws://127.0.0.1:8775/ws/stage`；live-state = live，船员按后端目标移动（截 3 个回合的 ShipMap 点位与后端 crew_state 对照表） | `p5-live-landscape.png`、`p5-live-portrait.png` |
| 事件全流程 | `--tick-seconds 8`，等一个事件：预告流式文本（中途截图）、投票（模拟观众 30 人，A 60 / B 30 / C 10）、缓冲、结果（融合拆解）；横屏 + 竖屏各一轮 | `p5-event-preview-*.png`、`p5-vote-*.png`、`p5-result-*.png` |
| 票数不足回退 | 只手动投 1 票 → 结果来源「票数不足·自动决策」 | `p5-vote-fallback.png` |
| 去重 | 「同一用户重投」点 3 次 → 计 1 票，vote_ack duplicate | 截图 + WS 日志 |
| 导播 | 预告切事件舱；投票切舰桥 B-11 并高亮 / 角标；台词切说话者舱；空闲轮换序列 3 格；手动点机位覆盖 20 s 后恢复 | `p5-director-*.png`、时间线表 |
| 祭台全息 + 船长席高亮 | 竖屏投票中监控墙第 2 路红框 + 角标；舰桥镜头里光柱和份额柱 | `p5-altar-*.png`、`p5-wall-highlight.png` |
| 播报条 | system / preview / result / alert 四种样式；打字机进行中截图 | `p5-xin-*.png` |
| 立绘对话框 | 立绘预览：6 人 neutral + 1 人 8 种表情的占位；横屏 / 竖屏位置不挡主体 | `p5-portrait-*.png` |
| 断线重连 | 运行中杀后端 → live-state 变 local / reconnecting、船员继续走不瞬移、播报回机位名；重启后端 → 自动恢复，首条为 snapshot | 时间线表 + 截图 |
| 协议安全实测 | Python websockets 客户端脚本（放 `%TEMP%`）：无 token / 错 token、坏 Origin、超大消息、非法消息、恶意 `set_stress`；每次前后用 debug 角色重连取 snapshot 里的 `state_hash`，攻击前后相等（服务端 `--start-paused` 保证期间不推进回合） | 表格 |
| P4 遗留 | 跟随进舱、火种库两机位像素指标、B·06 牌、A-03 探针、信物 8 fps 时长、信物 30 s 超时 | `p5-p4fix-*.png` |
| DC 预算 | 全景 ≤ 400、竖屏墙 ≤ 600、外观 ≤ 300，舰桥机位含祭台；列 P4 对照 | 表格 |
| 控制台 | error = 0、pageerror = 0（`/portraits/*.png` 404 单列计数，不算错误） | 日志 |
| OBS | 写明推荐：竖屏 1080 × 1920 `http://localhost:5173/?page=ship&layout=portrait`、横屏 1920 × 1080 `…&layout=landscape`，60 fps；无 debug 参数时没有调试 UI | 截图 `p5-obs-*.png` |

## 10. 风险与假设

- **websockets API 差异**：17.x 的 `origins`、`process_request`、`max_size` 行为以安装后的源码 / 文档为准；不符时调整实现并记进 FEAT-003 findings。
- **流式 partial JSON**：mock 的 chunk 切分可能落在转义序列中间，`extract_partial_string` 必须容忍，测试用逐字符切分覆盖。
- **事件频率**：默认参数下约每 10 回合 3.3 个事件（调参报告 §4.2），`--tick-seconds 5` 调试时大部分时间在事件流程里，这是预期。
- **舰时 15 分钟 / 回合** 是假设值（文档没规定），一舰日约 96 分钟实时；可在 serve.yaml 调。
- **叠层矩形** 是按版面推算的初值，以截图为准微调，最终值写进 FEAT-005 findings。
- **OpenAI 模型 id**：官方页只确认了产品名 GPT-6 Luna，API id 字符串未在规划时确认，见 §3.7 第 6 条。

## 11. 实施步骤（与 FEAT 文件一一对应）

- [ ] 1. FEAT-001 P4 遗留：跟随镜头遮罩（D14）、火种库机位、舱号牌 `B·06`、A-03 机位、信物 `wallDt`、`token-queue-<id>` 读数、FEAT-001 findings 笔误。
      Files: `src/ship3d/scene/CameraRig.tsx`、`src/ship3d/ship.config.ts`、`src/ship3d/scene/interior/layout.ts`（+ 用到舱号文本的 props）、`src/ship3d/scene/crew/{actionMachine.ts,Crew.tsx,CrewTag.tsx}`、`src/ship3d/ui/DebugPanel.tsx`、`src/ship3d/__tests__/*`、`.agents/tasks/task-ship3d-p4/features/FEAT-001.json`
      Verify: `npm test` 全过（≥ 923 + 新增）；`npm run build` 0 错误。
- [ ] 2. FEAT-002 后端核心：M3 六条 minor；`tick(chosen_option_id)` + `RoundPreview.auto_scores`；`live/` 的 protocol / partial_json / clock / serve_config / schedule / votes / lines / danmaku / session；serve.yaml、room_access.json、3 个 schema、共享 fixtures；`params.yaml world.activity_intents`。
      Files: `backend/redship_engine/{rule_engine.py,narrative/*.py,data/*.yaml,data/room_access.json,schemas/*.json,live/*.py}`、`backend/tests/*`
      Verify: `cd backend; .\.venv\Scripts\python.exe -m pytest` 全过（675 + 新增，live 仍跳过）；`--fast-forward 20 --milestone 1` 的 CSV / JSONL SHA256 仍为 `A3E866F3…AEF2B9` / `BA84B0CD…FECD97D`。
- [ ] 3. FEAT-003 后端网络层：安装 `websockets==17.2` 并写入 requirements；`live/server.py`、`live/cli_serve.py`、`cli.main` 转交；`backend/docs/ws-protocol.md`、README、`.env.example`；`scripts/dev.ps1`。
      Files: `backend/requirements.txt`、`backend/redship_engine/{cli.py,live/server.py,live/cli_serve.py}`、`backend/docs/ws-protocol.md`、`backend/README.md`、`backend/.env.example`、`backend/tests/{test_live_server.py,test_cli.py}`、`scripts/dev.ps1`
      Verify: 全量 pytest 通过；手工 `python -m redship_engine serve --llm mock --tick-seconds 5 --port 8775 --max-rounds 6` 起服务，用 `%TEMP%` 下的 websockets 小脚本收到 hello_ack + snapshot + round；进程用 taskkill 结束、端口释放。
- [ ] 4. FEAT-004 前端数据面：types.ts RoomId（P20）、`src/live/` protocol / schema 副本 / client / store / LiveBridge / live.config、调度器 remote 模式、对照测试。
      Files: `src/types.ts`、`src/data/mock.ts`、`src/sim/*`、`src/components/Viewport3D.tsx`、`src/pages/*`、`src/live/**`、`src/ship3d/sim/scheduler.ts`、`src/ship3d/ShipStage.tsx`、`src/ship3d/__tests__/scheduler.test.ts`、`src/__tests__/types.test.ts`
      Verify: `npm test`、`npm run build`；手工连 FEAT-003 的 serve（8775 / 5180）看到 live-state = live。
- [ ] 5. FEAT-005 前端叠层与导播：XinTicker 播报、DialogueBox + 占位立绘 + 表情映射、VotePanel、AltarHologram + 墙高亮、director、调试面板联调区、`public/portraits/README.md`。
      Files: `src/live/**`、`src/ship3d/ui/{XinTicker.tsx,FeedTags.tsx,DebugPanel.tsx}`、`src/ship3d/scene/fx/AltarHologram.tsx`、`src/ship3d/scene/ShipScene.tsx`、`src/ship3d/ShipStage.tsx`、`public/portraits/README.md`
      Verify: `npm test`、`npm run build`；手工冒烟一个完整事件流程。
- [ ] 6. FEAT-006 运行期整体验证：§9 全表，写 `.agents/tasks/p5-verify.md`，截图 `.agents/screenshots/p5/`；只修接缝问题。
      Verify: p5-verify.md 每项有结论和证据；`npm test`、`npm run build`、全量 pytest 最终一轮全过。

