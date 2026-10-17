# redship.stage 协议 v1

后端实时服务（`python -m redship_engine serve`）和前端 3D 舞台之间的 WebSocket 协议。

- 协议名 `redship.stage`，版本 `v = 1`。端点默认 `ws://127.0.0.1:8765/ws/stage`。
- 权威 schema：`backend/redship_engine/schemas/ws_protocol_schema.json`（JSON Schema 2020-12）。前端副本 `src/live/ws_protocol.schema.json` 必须逐字节相同。
- 共享样例：`backend/tests/fixtures/ws/{server,client,invalid}/*.json`。pytest 和 vitest 对同一批文件给出同样的接受 / 拒绝结论。本文的 JSON 示例都取自这里（长数组有删节，完整内容看文件）。
- 旧的 `/ws/live`（`src/api/ws.ts`、2.0 原型页）不由本服务提供。

## 版本演进

- 每条消息都带 `v`。服务端只接受 `v = 1`；客户端发其他版本 → `error{unsupported_version}` 并关闭 4400。
- 同一版本内只做向后兼容的改动：新增可选字段、新增消息类型由新版本号引入。因为所有对象都是 `additionalProperties: false`，新增字段也要同时改两份 schema 并升 `server_version`（`hello_ack` 里，当前 `p5-1`）。
- 删字段、改字段含义、改枚举 → 升 `v`。服务端同一时间只服务一个版本。

## 公共信封

| 方向 | 字段 |
|---|---|
| 服务端 → 客户端 | `type`、`v: 1`、`seq`、`ts`，加各类型字段 |
| 客户端 → 服务端 | `type`、`v: 1`，加各类型字段 |

- `seq`：广播消息每条 +1，单调递增，所有连接共用一条序列。`hello_ack`、`error`、`pong`、`vote_ack` 是只回给本连接的应答，`seq` 恒为 0，不占序号。
- `ts`：会话时钟毫秒（服务启动时为 0，不是墙钟）。应答类消息的 `ts` 恒为 0。
- 所有对象 `additionalProperties: false`，所有字符串有 `maxLength`。客户端单帧上限 `server.max_message_bytes`（4096 字节）。

## 连接流程

```
客户端                                   服务端
  │ ── HTTP Upgrade /ws/stage (Origin) ──► │  路径不对 → 404；Origin 不在白名单 → 403
  │ ◄──────────── 101 ──────────────────── │  超过 max_clients → error{server_busy} + 1013
  │ ── hello{role, token?} ──────────────► │  hello_timeout_seconds（5 s）内没收到 → 4408
  │                                        │  v ≠ 1 → 4400；token 缺失 / 错误 → 4401
  │ ◄──────────── hello_ack ────────────── │
  │ ◄──────────── snapshot{seq = S} ────── │  当前全貌
  │ ◄──────────── 增量（seq > S）────────── │  round / event_preview / xin / dialogue / …
  │ ── vote / ping / control / director ─► │
  │ ◄──────────── vote_ack / pong / 广播 ── │
```

- 每次（重）连接都走 hello → hello_ack → snapshot → 增量。客户端以 snapshot 为准，丢弃 `seq ≤ snapshot.seq` 的消息。`hello.last_seq` 目前只作记录，服务端总是先发完整快照。
- 服务端每个连接有一个有界发送队列（`send_queue_max` 256 条）。客户端读得太慢导致队列溢出时，服务端发 `error{server_busy}` 并以 1013 关闭；客户端重连拿新快照。
- 服务端每 `ping_interval_seconds`（20 s）发一次 WebSocket 协议层 ping（浏览器自动回应）。应用层 `ping` / `pong` 给客户端做心跳判断。
- 第一条消息必须是 `hello`，否则 `error{bad_message}` + 4400。

## 关闭码

| 码 | 情况 | 关闭前的消息 |
|---|---|---|
| HTTP 404 | 握手路径不是 `server.path` | — |
| HTTP 403 | Origin 不在白名单（缺 Origin 的非浏览器客户端放行） | — |
| 1001 | 服务关闭 | — |
| 1009 | 单帧超过 `max_message_bytes`（websockets 自动处理） | — |
| 1013 | 超过 `max_clients`；发送队列溢出 | `error{server_busy}` |
| 4400 | `v ≠ 1`；第一条不是 hello；非法消息累计 `max_invalid`（20）次 | `error{unsupported_version}` / `error{bad_message}` |
| 4401 | 启用了 token，hello 里缺失或错误 | `error{unauthorized}` |
| 4408 | 握手后 `hello_timeout_seconds` 内没有 hello | — |
| 4429 | 持续 3 秒超过速率限制 | `error{rate_limited}` |

速率限制：每连接一个令牌桶，容量 `rate_limit.burst`（100），每秒补 `messages_per_second`（50）。超限的消息直接丢弃，每秒最多回一条 `error{rate_limited}`；连续丢弃（中间没有 1 秒以上的空档）满 3 秒就关闭 4429。非法消息（JSON 坏、schema 不符、重复 hello、未知 type）回 `error{bad_message}` 并计数，连接保留；`forbidden` 不计数。

## 服务端消息

### hello_ack

| 字段 | 类型 | 说明 |
|---|---|---|
| `protocol` | `"redship.stage"` | |
| `server_version` | string ≤ 32 | 当前 `p5-1` |
| `client_id` | string | 本连接编号，如 `c1` |
| `role` | `stage` \| `debug` | 回显 hello.role |
| `auth` | `token` \| `none` | 服务端是否启用 token |
| `controls` | bool | 本连接能否发 control / director |

```json
{"type": "hello_ack", "v": 1, "seq": 0, "ts": 0, "protocol": "redship.stage", "server_version": "p5-1",
 "client_id": "c-1", "role": "stage", "auth": "none", "controls": false}
```

### snapshot

| 字段 | 类型 | 说明 |
|---|---|---|
| `round` | int ≥ 0 | 最近一次结算的回合（事件进行中时为正在进行的回合） |
| `ship_time` | `{day, time: "HH:MM"}` | 舰时 |
| `phase` | `{name, remaining_ms, paused}` | name ∈ idle / preview / voting / buffer / resolving / result |
| `crew` | crew_state[] ≤ 6 | 见下 |
| `affinity` | `{pairs, changes}` | 见 round |
| `event` | null \| object | 当前事件全貌：`event`（同 event_preview.event）、`narration{broadcast, narration, final}`（已到达文本）、`options`（同 vote_open）、`tally{counts, valid}`、`result`（同 vote_result 去掉信封与 event_id，或 null） |
| `recent_xin` | xin 正文[] ≤ 20 | 最近的「薪」播报 |
| `recent_dialogue` | dialogue 正文[] ≤ 10 | 最近的台词 |
| `config` | `{tick_seconds, time_scale, vote{preview_s, window_s, buffer_s, min_valid, fusion}}` | |
| `state_hash` | 64 位十六进制，可选 | 只发给 debug 角色，用于核对权限隔离 |

crew_state：`id`、`name`、`short`、`stress`（0–100，1 位小数）、`tier`（calm / elevated / high / critical）、`room`（23 个 RoomId）、`intent`（work / rest / meal / sleep / duty / event）、`reason`（schedule / duty / stress / event / `fallback:<原舱>`）、`token{triggered, edge}`。

```json
{"type": "snapshot", "v": 1, "seq": 22, "ts": 191000, "round": 4, "ship_time": {"day": 1, "time": "06:45"},
 "phase": {"name": "voting", "remaining_ms": 250, "paused": false},
 "crew": [{"id": "lin_zhiwan", "name": "林知晚", "short": "林知晚", "stress": 11.0, "tier": "calm",
           "room": "medbay", "intent": "event", "reason": "event", "token": {"triggered": false, "edge": false}}],
 "affinity": {"pairs": [{"source": "zhou_shenxing", "target": "lin_zhiwan", "value": 50.0}], "changes": []},
 "event": {"event": {"event_id": "MICRO_MEDBAY_ROUND", "kind": "micro", "title": "医疗舱巡诊", "location": "medbay",
                     "location_label": "医疗舱", "actors": ["lin_zhiwan", "a_li"]},
           "narration": {"broadcast": "【薪·日志】第4回合，医疗舱巡诊，相关人员已就位。", "narration": "…", "final": true},
           "options": [{"option_id": "A", "text": "——阿荔，替林医生值半班", "enabled": true},
                       {"option_id": "B", "text": "——林医生，继续独自疏导", "enabled": true}],
           "result": null, "tally": {"counts": {"A": 3, "B": 0}, "valid": 3}},
 "recent_xin": [{"kind": "system", "text": "第1回合 · 舰时 06:00 · 船上无事", "final": true}],
 "recent_dialogue": [],
 "config": {"tick_seconds": 60.0, "time_scale": 1.0,
            "vote": {"preview_s": 10, "window_s": 25, "buffer_s": 2, "min_valid": 3, "fusion": "weighted"}},
 "state_hash": "3a462675f68214fe920b53665541f744824f97f674dd5539f8dea99225872fa0"}
```

（删节：crew 6 人、pairs 30 项、recent_* 若干条，完整见 `fixtures/ws/server/snapshot.json`。）

### round

每回合结算后 1 条。

| 字段 | 类型 | 说明 |
|---|---|---|
| `round` | int ≥ 1 | |
| `ship_time` | `{day, time}` | |
| `crew` | crew_state[] | 本回合位置意图（只读投影，不写进引擎状态） |
| `affinity.pairs` | `{source, target, value}`[] ≤ 30 | 30 个有向对当前值（1 位小数） |
| `affinity.changes` | `{source, target, delta}`[] ≤ 60 | 本回合 tag 造成的变化（不含回归） |
| `decision` | null \| `{event_id, chosen_option, source}` | 无事件回合为 null；source ∈ vote / auto_agent_fallback / auto_agent |

```json
{"type": "round", "v": 1, "seq": 1, "ts": 0, "round": 1, "ship_time": {"day": 1, "time": "06:00"},
 "crew": [{"id": "zhou_shenxing", "name": "周慎行", "short": "老周", "stress": 5.0, "tier": "calm", "room": "mess",
           "intent": "meal", "reason": "schedule", "token": {"triggered": true, "edge": false}}],
 "affinity": {"pairs": [{"source": "zhou_shenxing", "target": "lin_zhiwan", "value": 50.0}], "changes": []},
 "decision": null}
```

（删节，完整见 `fixtures/ws/server/round.json`。）

### event_preview

| 字段 | 类型 | 说明 |
|---|---|---|
| `round` | int ≥ 1 | |
| `event` | `{event_id, kind: major \| micro, title ≤ 32, location, location_label ≤ 32, actors[1..6]}` | |
| `preview_ms` | int | 预告期时长（已按 time_scale 缩放） |

```json
{"type": "event_preview", "v": 1, "seq": 8, "ts": 180000, "round": 4,
 "event": {"event_id": "MICRO_MEDBAY_ROUND", "kind": "micro", "title": "医疗舱巡诊", "location": "medbay",
           "location_label": "医疗舱", "actors": ["lin_zhiwan", "a_li"]},
 "preview_ms": 10000}
```

### narration_delta

阶段1 流式到达的新增字符。

| 字段 | 类型 | 说明 |
|---|---|---|
| `event_id` | string | |
| `attempt` | int 1–10 | 第几次尝试 |
| `field` | `broadcast` \| `narration` | 追加到哪个字段 |
| `text` | string ≤ 1000 | 新增部分 |
| `reset` | bool，可选 | 为 true 时 text 为空、field 为 broadcast：两个字段都清空（重试开始） |

```json
{"type": "narration_delta", "v": 1, "seq": 9, "ts": 180000, "event_id": "MICRO_MEDBAY_ROUND", "attempt": 1,
 "field": "broadcast", "text": "【"}
```

### narration_final

| 字段 | 类型 | 说明 |
|---|---|---|
| `event_id` | string | |
| `broadcast` | string ≤ 200 | 最终播报 |
| `narration` | string ≤ 1000 | 最终情境叙事 |
| `fallback` | bool | 阶段1 是否兜底 |
| `replace` | bool | 为 true 时前端用这里的文本整体替换流式累积的文本 |

```json
{"type": "narration_final", "v": 1, "seq": 15, "ts": 180000, "event_id": "MICRO_MEDBAY_ROUND",
 "broadcast": "【薪·日志】第4回合，医疗舱巡诊，相关人员已就位。",
 "narration": "警示灯在医疗舱的墙上一明一灭。林知晚、阿荔站在原地，谁都知道这件事拖不过今晚。",
 "fallback": false, "replace": false}
```

### vote_open

| 字段 | 类型 | 说明 |
|---|---|---|
| `event_id` | string | |
| `options` | `{option_id, text ≤ 60, enabled, reason? ≤ 200}`[1..4] | 阶段2 润色文本（兜底用骨架文本）；未解锁选项 enabled = false 并带原因 |
| `window_ms` / `buffer_ms` | int | 投票窗口 / 缓冲期时长 |

```json
{"type": "vote_open", "v": 1, "seq": 17, "ts": 190000, "event_id": "MICRO_MEDBAY_ROUND",
 "options": [{"option_id": "A", "text": "——阿荔，替林医生值半班", "enabled": true},
             {"option_id": "B", "text": "——林医生，继续独自疏导", "enabled": true}],
 "window_ms": 25000, "buffer_ms": 2000}
```

### vote_tally

投票期按 `vote.tally_hz`（4 Hz）推送；vote_open 后立刻一条，缓冲期开始时一条。

| 字段 | 类型 | 说明 |
|---|---|---|
| `event_id` | string | |
| `phase` | `voting` \| `buffer` | |
| `counts` | `{A?, B?, C?, D?}` | enabled 选项的票数 |
| `valid` | int | 有效票总数 |
| `remaining_ms` | int | 本阶段剩余时间 |

```json
{"type": "vote_tally", "v": 1, "seq": 18, "ts": 190000, "event_id": "MICRO_MEDBAY_ROUND", "phase": "voting",
 "counts": {"A": 0, "B": 0}, "valid": 0, "remaining_ms": 25000}
```

### vote_result

| 字段 | 类型 | 说明 |
|---|---|---|
| `event_id` | string | |
| `source` | `vote` \| `auto_agent_fallback` \| `auto_agent` | 观众投票 / 票数不足·自动决策 / 自动决策 |
| `chosen_option` | A–D | 引擎实际采用的选项 |
| `chosen_text` | string ≤ 60 | |
| `counts` / `valid` / `min_valid` | | 最终票数 |
| `breakdown` | `{rule, weights{poll, preset}, valid, min_valid, per_option{X: {votes, share, pref, fused}}}` | 融合拆解（rule ∈ weighted / majority / none） |

```json
{"type": "vote_result", "v": 1, "seq": 126, "ts": 217000, "event_id": "MICRO_MEDBAY_ROUND", "source": "vote",
 "chosen_option": "A", "chosen_text": "——阿荔，替林医生值半班", "counts": {"A": 3, "B": 0}, "valid": 3, "min_valid": 3,
 "breakdown": {"rule": "weighted", "weights": {"poll": 0.7, "preset": 0.3}, "valid": 3, "min_valid": 3,
               "per_option": {"A": {"votes": 3, "share": 1.0, "pref": 1.0, "fused": 1.0},
                              "B": {"votes": 0, "share": 0.0, "pref": 0.0, "fused": 0.0}}}}
```

### xin

「薪」播报条。

| 字段 | 类型 | 说明 |
|---|---|---|
| `kind` | `system` \| `preview` \| `result` \| `alert` | 每回合 1 条 system；事件预告 preview；决议 result；某人进入 critical 时 alert |
| `text` | string ≤ 200 | |
| `stream_id` | string，可选 | 预告条的流 id（如 `preview-4`） |
| `final` | bool | |

```json
{"type": "xin", "v": 1, "seq": 2, "ts": 0, "kind": "system", "text": "第1回合 · 舰时 06:00 · 船上无事", "final": true}
```

### dialogue

| 字段 | 类型 | 说明 |
|---|---|---|
| `line_id` | string | 如 `r3-1` |
| `speaker` | crew_id | |
| `line` | string 1–120 | |
| `room` | room_id | 说话者当前目标舱 |
| `stress_tier` | tier | 用于表情映射 |
| `token_edge` | bool | 本回合信物刚触发 |
| `event_id` | string \| null | |
| `intent` | intent | |
| `source` | `llm` \| `template` | |
| `duration_ms` | int | `max(dialogue_min_ms, 字数 × dialogue_ms_per_char)` |

```json
{"type": "dialogue", "v": 1, "seq": 7, "ts": 120000, "line_id": "r3-1", "speaker": "lu_ye", "line": "这一勺给你，别客气。",
 "room": "mess", "stress_tier": "calm", "token_edge": false, "event_id": null, "intent": "meal", "source": "template",
 "duration_ms": 2500}
```

### director

debug 客户端发出的导播指令，服务端校验后原样广播（不碰引擎）。

| 字段 | 类型 | 说明 |
|---|---|---|
| `cmd` | `auto` \| `focus_room` \| `follow` \| `cutaway` \| `deck` | `auto` 解除手动覆盖 |
| `room` | room_id | focus_room 必填 |
| `cam_index` | int 0–7，可选 | |
| `crew` | crew_id | follow 必填 |
| `deck` | `A` \| `B` \| `C` \| `V` | deck 必填 |
| `hold_ms` | int ≤ 600000 | 默认 20000 |

```json
{"type": "director", "v": 1, "seq": 394, "ts": 697000, "cmd": "focus_room", "room": "bridge", "cam_index": 0,
 "hold_ms": 20000}
```

### control_state

| 字段 | 类型 | 说明 |
|---|---|---|
| `paused` | bool | |
| `phase` | phase_name | |

```json
{"type": "control_state", "v": 1, "seq": 393, "ts": 697000, "paused": true, "phase": "result"}
```

### vote_ack

只回给投票的连接，seq 0。

| 字段 | 类型 | 说明 |
|---|---|---|
| `event_id` / `user_id` | string | 回显 |
| `accepted` | bool | |
| `reason` | `duplicate` \| `closed` \| `unknown_event` \| `invalid_option` \| `invalid_user`，可选 | 未接受的原因 |

```json
{"type": "vote_ack", "v": 1, "seq": 0, "ts": 0, "event_id": "EVT_ENGINE_OVERLOAD", "user_id": "sim-1",
 "accepted": false, "reason": "duplicate"}
```

### error

| 字段 | 类型 | 说明 |
|---|---|---|
| `code` | `bad_message` \| `too_large` \| `rate_limited` \| `unauthorized` \| `unsupported_version` \| `forbidden` \| `server_busy` | |
| `detail` | string ≤ 200 | JSON 路径 + 失败的 schema 关键字，不回显消息里的值 |

```json
{"type": "error", "v": 1, "seq": 0, "ts": 0, "code": "bad_message", "detail": "type: unknown"}
```

### pong

无额外字段。

```json
{"type": "pong", "v": 1, "seq": 0, "ts": 0}
```

## 客户端消息

| type | 字段 | 说明 |
|---|---|---|
| `hello` | `role: stage \| debug`；`token?` 1–256；`client_name?` ≤ 64；`last_seq?` | 第一条消息。token 只在服务端启用时检查，否则忽略 |
| `vote` | `event_id`、`option_id: A–D`、`user_id`（`^[A-Za-z0-9_.:-]{1,64}$`） | 回 vote_ack |
| `director` | 同服务端 director（hold_ms 可省） | 需要 debug 角色，否则 `error{forbidden}` |
| `control` | `action: pause \| resume \| step` | 需要 debug 角色；结果以 control_state 广播 |
| `ping` | — | 回 pong |

```json
{"type": "hello", "v": 1, "role": "stage", "client_name": "obs-landscape", "last_seq": 0}
{"type": "hello", "v": 1, "role": "debug", "token": "example-token-not-a-secret"}
{"type": "vote", "v": 1, "event_id": "EVT_ENGINE_OVERLOAD", "option_id": "B", "user_id": "sim-12"}
{"type": "director", "v": 1, "cmd": "focus_room", "room": "bridge", "cam_index": 0, "hold_ms": 20000}
{"type": "control", "v": 1, "action": "pause"}
{"type": "ping", "v": 1}
```

`user_id` 的来源前缀由客户端写在 id 里：模拟观众 `sim-<n>`、调试面板 `manual-<n>`、弹幕 `dm:<平台用户>`（服务端弹幕适配器自己加）。

## 回合时序

所有时长 = 配置秒数 ÷ `time_scale`。事件回合（默认）：

| 时刻 | 消息 |
|---|---|
| 0 s | `event_preview`，随后 `narration_delta*`、`narration_final`、`xin{preview}` |
| 10 s | `vote_open`、`vote_tally{voting}`，之后每 0.25 s 一条 |
| 35 s | `vote_tally{buffer}` |
| 37 s | `vote_result`、`round`、`xin{result}`、`xin{system}`、`xin{alert}`?、`dialogue*` |
| ≥ 41 s | 下一回合（`max(T + tick_seconds, 结果 + result_hold_seconds)`） |

平静回合：`round`、`xin{system}`，每 3 回合最多一条模板 `dialogue`（从用餐 / 休息的船员里挑）。暂停冻结当前阶段剩余时间；单步（只在暂停时）立即走完下一回合，预告 / 投票 / 缓冲按 0 处理，完成后保持暂停。

## 投票融合

有效票：`event_id` 是当前开放事件、`option_id` 是 enabled 选项、在 voting 或 buffer 阶段到达、`user_id` 合法；每人每事件只计第一票。

- 有效票 `V < min_valid_count`（3）→ 引擎 auto_agent 决策，`source = auto_agent_fallback`。
- `weighted`（默认）：`share_o = votes_o / V`；`pref_o = (s_o − min s) / (max s − min s)`（`s` 是 auto_agent 对 enabled 选项的得分，max = min 时全取 1）；`fused_o = 0.7 · share_o + 0.3 · pref_o`（权重来自 `params.captain_decision_style` 的 poll_weight / preset_weight，归一化）。取 fused 最大；平分依次比票数、auto 得分、option_id 字母序。
- `majority`：票数最多；平票比 auto 得分，再比字母序。

示例：A 6 票、B 4 票，auto 偏好 B（pref A = 0、B = 1）→ fused A = 0.7 × 0.6 = 0.42，B = 0.7 × 0.4 + 0.3 = 0.58，B 胜。

融合只产出一个 option_id；`RuleEngine.tick(chosen_option_id=…)` 自己再核对一遍（必须是本回合 enabled 选项，否则回退 auto_agent）。

## 位置意图规则（摘要）

舰时：第 1 回合 06:00，每回合 15 舰分钟。基础作息：06–07 / 12–13 / 18–19:30 用餐（mess）；07–12、13–18 工作（本人 work_rooms，约 2 舰时换一次）；19:30–22:30 休息（rest_rooms）；22:30–06:00 睡觉（本人居住舱）。修正按顺序：

1. 值班：轮值表每舰日 1 人把睡眠时段改为 `duty @ duty_room`。
2. 压力：critical 且在工作 / 值班 → 回居住舱休息；high 且在休息 → 回居住舱。
3. 事件：从 event_preview 到结算后 1 回合，事件 actor 去事件舱（`intent = event`）。
4. 禁入检查（最后一道）：他人居住舱、vault、escape_bay、非陆野进 armory 都改去后备舱（armory / vault → security，escape_bay → logistics，其他 → mess），`reason = fallback:<原舱>`。

禁入表：`backend/redship_engine/data/room_access.json`。配置：`backend/redship_engine/data/serve.yaml` 的 `schedule`。

## 安全

- 默认只绑 `127.0.0.1`。非回环地址必须加 `--allow-remote`。
- 可选 token：环境变量 `REDSHIP_WS_TOKEN`（变量名在 `serve.yaml auth.token_env`）有值即启用。客户端在 hello 里带 token（浏览器 WebSocket 不能加请求头），服务端 `hmac.compare_digest` 比较。token 不写进代码、配置、日志、推送。
- Origin 白名单防跨站 WebSocket 劫持。
- 客户端消息先查字节数，再 JSON 解析，再 schema 校验；只有 vote 能影响引擎，而且只能变成一个 option_id。control 只暂停 / 继续 / 单步时序，director 只广播镜头指令，都需要 debug 角色。
- 没有完整鉴权，不加密（ws:// 明文，token 也是明文传输）。只能本机或可信局域网使用，不能暴露公网。
