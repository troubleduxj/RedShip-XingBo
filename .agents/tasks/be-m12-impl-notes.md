# be-m12 实现记录（FEAT-003 · 里程碑 2 验收）

## 调参记录

无。默认 `params.yaml`（只把 `engine.milestone` 按 D9 从 1 改为 2）在默认 seed 20260501 下 50 回合一次满足设计 §14.2 全部 6 条结构性验收，没有改动 `stress_dynamics`、`events.*`、`memory.*` 的任何数值。

## 验收结果（默认 params、seed 20260501、50 回合，`out\m2`）

| # | 指标 | 结果 |
|---|---|---|
| 1 | 连续无事件 ≤ `max_quiet_rounds`(3) | 最长 3 回合（第 1–3、5–7、9–11、13–15、17–19 回合），第 4/8/12/16/20 回合保底微事件 |
| 2 | ≥ 1 次 major、≥ 3 种 causal_tag | 29 次事件（24 major + 5 micro，见下表），12 种 causal_tag |
| 3 | 未被 cue 的初始记忆每回合下降 min(decay_rate, 强度)（D4）；归零入 repressed；有运行期新建记忆 | 通过；HIDDEN_DATACARD 第 20 回合、VAULT_SEALED 第 33 回合、LOST_MENTOR_FARM 第 35 回合入 repressed；新建记忆 12 条，cue 18 次，重新激活 5 次 |
| 4 | ≥ 3 个有向亲和对偏离初值 | 10 对（例如 a_li→chen_mo 50 → 0，zhou→lu_ye 38 → 18，lin→a_li 62 → 92） |
| 5 | 值域内、全部提交成功 | 50/50 回合提交，无回滚、无 warning |
| 6 | stress / memory_strongest 列非常数 | 12 列全部非常数 |

其他：同 seed 两次 50 回合 CSV / JSONL 字节一致；seed 1 与 20260501 的微事件序列不同；50 回合 captain_projection、OCEAN、hull 每回合等于初值；可用性过滤实际生效（第 31、46 回合 ROUTE_DOUBT 的 D 因林知晚 stress ≥ 60 被禁用）。

M1 回归：`--fast-forward 20 --milestone 1` 的 `simulation_out.csv` SHA256 = F7CACF28…A595A，与 FEAT-001 基线一致；JSONL 也逐字节一致。

## 默认 seed 下各事件触发次数（50 回合）

| 事件 | 触发 | 被合并（suppressed） |
|---|---|---|
| EVT_ENGINE_OVERLOAD | 5 | 0 |
| EVT_ARMORY_REQUEST | 5 | 1 |
| EVT_POWER_DILEMMA | 4 | 0 |
| EVT_LIN_BURNOUT | 3 | 0 |
| EVT_RATION_QUARREL | 3 | 5 |
| EVT_ROUTE_DOUBT | 2 | 2 |
| EVT_SUPPLY_SHORTFALL | 2 | 0 |
| EVT_VAULT_DEBATE | 0 | 10 |
| EVT_MOTHERSHIP_SIGNAL | 0 | 0 |
| EVT_SEPARATION_SHADOW | 0 | 0 |
| MICRO_MEDBAY_ROUND | 2 | — |
| MICRO_ROUTE_CHECK | 1 | — |
| MICRO_NIGHT_WATCH | 1 | — |
| MICRO_DINNER | 1 | — |

共 29 次：major 24、micro 5（MEDBAY_ROUND 2，其余各 1）。

被选中的 causal_tag：CHEN_CUT_HYDRO_RATION 6、CREW_CARE_FOR_LIN 4、LU_HOLD_PROTOCOL 4、ZHOU_CONTINUE_REPAIR 4、SU_ROUTE_PEER_REVIEW 3、SHARED_MEAL 2、LIN_CONTINUE_ALONE / LU_NIGHT_WATCH / CHEN_ACCOMPANY_ZHOU / ZHOU_FORCE_REST / LU_OPEN_ARMORY / COOPERATION_FAILURE 各 1。

未触发的 major（按计划 §7 不算失败，只记录）：
- VAULT_DEBATE（priority 60）：条件在后半程多次为真（阿荔 stress ≥ 60），但每次都与同回合更高 priority 或同 priority 且 id 更小的 RATION_QUARREL / 其他 major 合并，10 次进 suppressed。
- MOTHERSHIP_SIGNAL：苏砚 / 陆野在窗口内没有积累到 2 条被触及的负面记忆（被选中的选项很少 cue 到 mothership_signal / data_audit / separation_mentioned）。
- SEPARATION_SHADOW：陆野 stress 最高约 62，未到 danger 70（ARMORY_REQUEST 的 T18 每次给他 −22）。

如果后续希望这三条在 50 回合内出现，可调的是 params（例如 `events.memory_accumulation_count`、`stress_dynamics.work_inc.lu_ye`、`events.cooldown_rounds.major`），不需要改代码；本轮不调，因为验收 1–4 已满足。

## D1–D12 落实情况

| 决定 | 状态 | 落点 |
|---|---|---|
| D1 cues 跳过同 bundle create 触及的条目 | 已落实 | `rule_engine._apply_bundle` 把 `apply_create` 的 touched_ids 传给 `apply_cues(skip_ids=...)`；test_memory 覆盖 |
| D2 6 人 OCEAN 写全 | 已落实（FEAT-001） | params.characters；test_config 写死 30 个值 |
| D3 T09 cues 增加 data_audit | 已落实（FEAT-002） | tag_catalog.yaml T09 |
| D4 验收 #3 按 min(decay_rate, 强度) | 已落实 | test_tick_m2.test_acceptance_3_memory_decay_and_creation |
| D5 StateStore.load 校验静态不变量 | 已落实（FEAT-001） | state_store.StateStore.load |
| D6 token_trigger | 已落实（FEAT-001） | memory_system.token_trigger；M1/M2 JSONL `crew.<id>.token_trigger` |
| D7 StateView = 冻结 JSON dict | 已落实 | S4–S6 用 `freeze(to_json(draft))` |
| D8 Config 冻结 dataclass / load_config | 已落实；`cfg.events` 为 `tuple[EventDef]` | config.py（EventDef / OptionDef / load_events 也在这里） |
| D9 engine.milestone 1 → 2 | 已落实 | params.yaml `engine.milestone: 2`；`--milestone 1` 仍走 M1 流水线 |
| D10 故障注入走模块属性 | 已落实 | rule_engine 调 `tags.TagResolver(...).resolve`、`memory_system.decay / apply_create / apply_cues`、`auto_agent.decide`；test_tick_m2 逐个 monkeypatch 验证回滚 |
| D11 conftest 夹具 | 已落实 | `cfg_m2` 启用为 `load_config(milestone=2)` |
| D12 JSON 输出格式 | 已落实（FEAT-001） | export._dumps |

## 实现说明 / 偏差

1. `EventDef` / `OptionDef` / `load_events` / `check_events_semantics` 放在 `config.py`（计划 step 13 指定 config 加载 events）；`conditions` 与 `tags` 在 `load_events` / `load_config` 内局部导入，避免循环导入。events.yaml 复用 tags 的重复键检测加载器。
2. events 加载期的结构规则（≥ 10 个 major、≥ 2 个 `requires: null`、option_id 从 A 连续）是 `config.py` 的模块常量 `MIN_MAJOR_EVENTS` / `MIN_UNCONDITIONAL_OPTIONS` / `FIRST_OPTION_ID`，属于设计 §9.1 的 schema 级规则，不是可调参数，所以没有放进 params.yaml（放进去需要改 §13.1 的 params 结构）。选项数 2–4、skeleton_text ≤ 20 字、option_id ∈ A–D 由 events_schema.json 约束。
3. `affinity_shift` 取窗口内 a→b、b→a 各自累计实际变化的绝对值，较大者 ≥ `events.affinity_shift_threshold` 即为真。affinity_window 每回合追加一项（无变化回合为空 dict），截到最近 `events.affinity_window_rounds` 回合；S4 读到的是本回合之前的窗口。
4. 合并：候选按 (priority 降序, event_id 升序) 取第一个，其余全部进 `suppressed_events`（reason 写明并入哪个事件及其自身触发原因）。`max_events_per_round` 恒为 1，代码按“每回合一个事件”实现。
5. 打分里的尺度常量：亲和项 `/200` 写成 `/(2 × ranges.affinity 上界)`，压力项 `/100` 用 `ranges.stress` 上界；船体满值 100 与情绪项 ×100 是 `auto_agent.HULL_FULL` / `PERCENT` 值域常量（设计 §4 允许 0、1、100 这类值域常量），OCEAN 裁剪区间 `OCEAN_BOUNDS = (0, 1)`。
6. S6 的 `auto_agent.decide` 已为每个 enabled 选项调用 `TagResolver.resolve`；S7 对选中的选项再调一次 `resolve`（纯查表），保证计划 step 16 的 S7 接线点存在。
7. `effects.memory_reactivated` = create 步骤从 repressed 拉回的条目（按 FEAT-002 说明先快照 repressed id 再与 touched 求交）+ cue 重新激活的条目；`effects.memory_repressed` = 衰减归零 + 容量淘汰。
8. 既有测试的两处必要调整：`test_tick_m1.test_unsupported_milestone_is_config_error` 改用 `max(SUPPORTED_MILESTONES) + 1`（M2 现在受支持）；`test_tags.test_load_config_m2_fills_tags` 改为直接加载包内 events.yaml 并断言 31 / 14。

## 集成验证 · 第 1 轮（跨 FEAT 接缝，be-m12-review.json 尚不存在）

命令（均在 `d:\Projects\redship\backend` 下执行）与结果：

| 命令 | 结果 |
|---|---|
| `.\.venv\Scripts\python.exe -m pytest -q` | 修复前 318 passed；修复后 320 passed（约 35 s），退出码 0 |
| `.\.venv\Scripts\python.exe -m redship_engine --fast-forward 20 --milestone 1 --out-dir out\m1` | 退出码 0，20 行控制台输出，round 20 老周 65.1；CSV SHA256 `F7CACF28…A595A`（= FEAT-001 基线），JSONL `EBA3E6F3…19ECB8`，修复前后不变 |
| `.\.venv\Scripts\python.exe -m redship_engine --fast-forward 50 --out-dir out\m2` | 退出码 0，50 行；CSV `29C0AF27…F013258`、JSONL `BE96D273…B41D64`，与 FEAT-003 产物一致，修复前后不变（§14.2 六条结构验收仍由 test_tick_m2 断言通过） |

额外接缝检查：
- M2 存读盘续跑：`--fast-forward 25 --save-state` + `--load-state` 再跑 25 回合，拼接后的 JSONL / CSV 与一次跑 50 回合逐行一致（engine 段冷却、静默计数、affinity_window、运行期记忆都能经 state_store 往返）。此前只有 M1 存读盘测试，新增 `test_tick_m2.test_save_load_continuation_matches_uninterrupted_run`。
- M2 存档用 `--milestone 1` 读入续跑：退出码 0，按 M1 只走自然压力。
- params 键引用扫描：未被代码读取的只有设计 §12.1 / R27 / R28 标明 reserved 或留给 M3 的 `version`、`affinity.mood_labels`、`vote.*`、`snapshot_required_fields`、`captain_decision_style.poll_weight / preset_weight`（其余风格键与 `ocean_scoring_weights.*` 经循环 / f-string 读取），以及下面这一条。

修复（不改变默认配置下的任何输出）：
1. `events.max_events_per_round`：schema（FEAT-001）允许任意 ≥ 1 的整数，但 event_trigger（FEAT-003）固定每回合 1 个事件，改成 2 会被静默忽略。`params_schema.json` 改为 `minimum: 1, maximum: 1`，非 1 值在加载期报 ConfigError（key_path `events.max_events_per_round`）；test_config 增加该反例。
2. `cli.py` 的 `--milestone choices=(1, 2)` 与 `rule_engine.SUPPORTED_MILESTONES` 重复，改为直接引用后者（`--milestone 3` 仍由 argparse 拒绝，提示 1, 2）。
3. 新增上面的 M2 存读盘续跑测试。

对照计划 §5 步骤 1–18 与 D1–D12：无遗漏项（D1–D12 落点见上表；VAULT_DEBATE / MOTHERSHIP_SIGNAL / SEPARATION_SHADOW 50 回合未触发，按计划 §7 只记录不算失败）。临时目录 `out\_seam_*` 与扫描脚本已删除。

## 最终报告（M1 + M2 收尾）

评审：`be-m12-review.json` verdict = APPROVED，4 条 non-blocking findings（见下文“遗留到 M3”）。FEAT-001/002/003 状态均为 completed。

### 交付文件清单（`backend\`）

- 根目录：`pytest.ini`、`requirements.txt`
- 包 `redship_engine\`：`__init__.py`、`__main__.py`、`cli.py`、`config.py`、`hashrng.py`、`state_store.py`、`stress_model.py`、`memory_system.py`、`tags.py`、`conditions.py`、`event_trigger.py`、`auto_agent.py`、`rule_engine.py`、`export.py`
- 数据 `redship_engine\data\`：`params.yaml`（`engine.milestone: 2`）、`init_state.yaml`、`tag_catalog.yaml`（T01–T29 + 2 个 fallback，共 31）、`events.yaml`（10 major + 4 micro）
- Schema `redship_engine\schemas\`：`params_schema.json`、`init_state_schema.json`、`state_schema.json`、`tag_catalog_schema.json`、`events_schema.json`
- 测试 `tests\`：`conftest.py`、`test_architecture.py`、`test_auto_agent.py`、`test_cli.py`、`test_config.py`、`test_events.py`、`test_export.py`、`test_memory.py`、`test_state_store.py`、`test_stress_model.py`、`test_tags.py`、`test_tick_m1.py`、`test_tick_m2.py`、`test_token_trigger.py`
- 验收产物：`out\m1\simulation_out.csv` / `simulation_log.jsonl`，`out\m2\simulation_out.csv` / `simulation_log.jsonl`

### 最终验证（在 `backend\` 下）

| 命令 | 退出码 | 结果 |
|---|---|---|
| `.\.venv\Scripts\python.exe -m pytest -q` | 0 | 320 passed，0 failed / skipped |
| `... -m redship_engine --fast-forward 20 --milestone 1 --out-dir out\m1` | 0 | 20 回合；CSV SHA256 `F7CACF284B538CAF9ACE8B6640177486264F50513133C847A1B5C636F66A595A`（= FEAT-001 基线），JSONL `EBA3E6F3…6319ECB8` |
| `... -m redship_engine --fast-forward 50 --out-dir out\m2` | 0 | 50 回合；CSV `29C0AF27…F013258`、JSONL `BE96D273…CDB41D64`，与 FEAT-003 / 集成验证产物一致 |

### M1 验收摘要

第 20 回合老周（zhou_shenxing）stress = 65.0736（控制台显示 65.1）。同回合其余：林知晚 46.1、苏砚 54.4、阿荔 24.8、陈默 35.5、陆野 53.2。

### M2 验收摘要（seed 20260501，50 回合）

- 触发事件 29 次（major 24 + micro 5）：ENGINE_OVERLOAD 5、ARMORY_REQUEST 5、POWER_DILEMMA 4、LIN_BURNOUT 3、RATION_QUARREL 3、ROUTE_DOUBT 2、SUPPLY_SHORTFALL 2；MICRO_MEDBAY_ROUND 2、MICRO_ROUTE_CHECK 1、MICRO_NIGHT_WATCH 1、MICRO_DINNER 1。
- 被合并（suppressed）18 次：VAULT_DEBATE 10、RATION_QUARREL 5、ROUTE_DOUBT 2、ARMORY_REQUEST 1。
- 被选 causal_tag 12 种：CHEN_CUT_HYDRO_RATION 6、CREW_CARE_FOR_LIN 4、LU_HOLD_PROTOCOL 4、ZHOU_CONTINUE_REPAIR 4、SU_ROUTE_PEER_REVIEW 3、SHARED_MEAL 2、LIN_CONTINUE_ALONE / LU_NIGHT_WATCH / CHEN_ACCOMPANY_ZHOU / ZHOU_FORCE_REST / LU_OPEN_ARMORY / COOPERATION_FAILURE 各 1（JSONL 中均带 `TAG_` 前缀）。
- 设计 §14.2 六条结构验收全部满足（详见上文“验收结果”表，由 test_tick_m2 断言）。

### 调参记录

无。收尾阶段结构性指标全部满足，未改 `params.yaml` 任何数值（唯一改动仍是 D9 的 `engine.milestone: 1 → 2`）。

### 清理

`out\m1_check`、`out\_seam_*` 等临时目录均已不存在；`out\` 下只保留 `m1`、`m2`。

### 遗留到 M3 的事项

1. 三个 major 在默认 seed 50 回合内不可达：EVT_VAULT_DEBATE（被优先级合并 10 次）、EVT_MOTHERSHIP_SIGNAL（记忆累计不足）、EVT_SEPARATION_SHADOW（陆野 stress 未到 70）。M3 前通过 params 调参（`events.memory_accumulation_count`、`stress_dynamics.work_inc.lu_ye`、`events.cooldown_rounds.major`）或给合并加防饿死机制（review #2）。
2. `conditions.validate_condition` 对 `memory_active` 的 `memory_tag` 未与初始记忆 / tag_catalog 的 memory_tag 交叉校验，拼错会静默不可达；需补加载期校验和反例测试（review #1）。
3. `auto_agent.HULL_FULL` 与 `init_state.hull.health` 两处来源，`config.load_config` 的 `>= 2` 与 `rule_engine.M2` 重复；M3 引入船体变化前应从 init_state / `ranges.hull` 派生并统一里程碑常量（review #3）。
4. `state_store` 每次校验都从磁盘读 `state_schema` 并新建 validator；应在加载 Config 时读一次并缓存（review #4）。
5. params 中为 M3 保留、当前未被代码读取的键：`version`、`affinity.mood_labels`、`vote.*`、`snapshot_required_fields`、`captain_decision_style.poll_weight / preset_weight`；`events.max_events_per_round` 现锁定为 1，M3 若需多事件须同时改 schema 与 event_trigger。
