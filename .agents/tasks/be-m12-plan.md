# 《红船·星泊》后端规则引擎 M1 + M2 实现计划（be-m12-plan）

依据：已审查通过的设计 `.agents/tasks/be-m12-design.md`（下称“设计”，§ 号指它）和审查 `be-m12-design-review.json`（APPROVED，6 条非阻断问题，已在下面“计划层决定”中落实）。计划只排序、落文件，不改设计架构。

## 0. 环境与约定（已核实）

- 现有骨架：`backend/requirements.txt`（PyYAML==6.0.3、jsonschema==4.26.0、pytest==9.1.1）、空的 `backend/redship_engine/__init__.py`、`backend/.venv`（Python 3.12.10，三个依赖已装）。其余文件全部新建。不新增任何依赖。
- 所有命令在 `d:\Projects\redship\backend` 下执行：
  - 测试：`.\.venv\Scripts\python.exe -m pytest -q`
  - M1 仿真：`.\.venv\Scripts\python.exe -m redship_engine --fast-forward 20 --milestone 1 --out-dir out\m1`
  - M2 仿真：`.\.venv\Scripts\python.exe -m redship_engine --fast-forward 50 --out-dir out\m2`
- 并发边界：只能写 `backend\` 和 `.agents\tasks\`；`src\`、`public\`、`package.json`、`art\` 不动，`docs\` 只读。工作区不是 git 仓库，不 init、不 commit。
- 文档 C 原文位置（复制角色数据用）：`docs/03故事背景与船员设定.md` 第 960–1107 行（params / init_state 版 zhou、lin 及初始记忆）、第 826–875 行（8.7 su、a_li、chen、lu 画像与 OCEAN）、第 335、942 行（token_trigger）、第 1105 行（信物触发规则）。YAML 一律 UTF-8 无 BOM，读取用 `encoding="utf-8"`。

## 1. 硬约束 → 落实点（每一项都要有对应测试）

| 约束 | 落实 | 测试 |
|---|---|---|
| LLM 不改状态 | `StateStore.issue_writer()` 一次性；只有 `rule_engine.py` 持有 writer；其他模块只拿 `StateView`；`TagResolver.resolve` 只接受 `EventOption`；`TagValidator.normalize` 只返回 id | test_architecture、test_state_store、test_tags |
| 状态唯一来源 state_store | 状态只在 `StateStore._state`；冷却 / 静默计数 / 亲和窗口都在 `engine` 段；RNG 用无状态 `hashrng`；模块级不得有可变全局 | test_architecture、回滚测试比较 engine 段 |
| 参数全放 params.yaml | 所有阈值、系数、权重、窗口、冷却、模板、文件名都从 `cfg.params` 读；`params_schema.json` 全段 `additionalProperties: false` | test_config |
| 行为 / 状态修改全放 tag_catalog.yaml | 事件选项只写 `causal_tag`；stress 数值由 `stress_deltas` 查表；events schema 禁止数值效果字段 | test_tags、test_events |
| 不硬编码 | 代码里不出现角色 id、阈值数字、tag id（兜底 tag 名除外，作为 `tags.py` 的模块常量 `FALLBACK_UNKNOWN` / `FALLBACK_CRITICAL`）；crew 顺序只来自 `crew_order` | 代码审查 + test_architecture 的常量扫描（见 F1-9） |
| 原子提交、失败回滚 | `StateWriter.transaction()`：deepcopy → 阶段 → I1–I7 + schema → 单次引用替换；异常 → `TickRolledBack` | test_state_store、test_tick_m2 故障注入 |
| OCEAN 运行期只读 | `Ocean(frozen=True)`；不变量 I3 对比 params | test_state_store |
| 船长亲和只是投影 | 独立 `captain_projection`；不变量 I4；TagValidator 拒 captain；打分只读 `affinity`；CSV 不导出 | test_state_store、test_tags、test_auto_agent、test_tick_m2 |

## 2. 计划层决定（设计留白 + 审查问题的落实）

- D1（审查 #1）cues 跳过本 bundle 的 create 步骤刚新建或刚刷新的条目：`apply_create` 返回本次触及的 memory_id 集合，`apply_cues(..., skip_ids=...)` 跳过它们。这样 tag 表里的 weight 就是创建时强度（FORCED_REST_RESENTED 创建后为 0.6，不是 0.75）。
- D2（审查 #2）params.characters 写全 6 人 OCEAN（取自文档 C）：zhou (O .30, C .95, E .20, A .45, N .30)；lin (.68, .82, .45, .92, .78)；su (.82, .78, .25, .40, .66)；a_li (.75, .60, .80, .78, .42)；chen (.22, .90, .18, .55, .35)；lu (.28, .85, .35, .30, .58)。test_config 把这 30 个数写死断言。（N 值已与设计 §7.2 普通衰减量反算一致。）
- D3（审查 #3）T09 `TAG_SU_ROUTE_CHALLENGED` 的 cues 改为 `[calculation_challenged, route_decision, data_audit]`，让苏砚在 MOTHERSHIP_SIGNAL 之外有第二条负面记忆被触及，事件变得可达。test_events 不强制它在 50 回合内触发。
- D4（审查 #5）M2 结构性验收第 3 条按“下降量 = min(decay_rate, 衰减前强度)”断言。
- D5（审查 #6）`StateStore.load(path, cfg)` 读入后立即跑静态不变量 I2–I7（I1 不适用）和 schema，失败抛 `ConfigError`（CLI 退出码 1）。实现上把不变量拆成 `check_static_invariants(state, cfg)`（I2–I7）和 `check_commit_invariants(prev, draft, cfg)`（I1 + 静态），两处共用。
- D6 信物触发判定（文档 C 第 1105 行：`stress >= 70` 或记忆权重 `>= 0.7`）：`memory_system.token_trigger(view, crew_id, cfg) -> TokenTrigger(triggered: bool, reasons: tuple[str, ...])`；条件为 `stress ≥ stress.thresholds.danger` 或该船员任一 active 记忆 `current_strength ≥ memory.weight_threshold`；reasons 形如 `"stress 71.2000 >= danger 70"`、`"memory AUTHORITY_MISTAKE 0.8500 >= 0.7"`（按强度降序）。只读、不改状态、M1/M2 都写进 JSONL `crew.<id>.token_trigger`。M3 叙事直接读它。
- D7 `StateView` = 状态 JSON dict（键与 `state_schema.json` 完全一致）经 `freeze()` 递归转换：dict → `MappingProxyType`，list → tuple。所有只读模块用 `view["crew"][cid]["stress"]` 这种 JSON 键访问；draft 是 `GlobalState` dataclass。`freeze(to_json(draft))` 用于 S4–S6。
- D8 `Config` 是 `@dataclass(frozen=True)`：`params`（冻结 mapping）、`init_state`（冻结 mapping）、`tags`（`dict[str, TagDef]` 冻结，M2）、`events`（`tuple[EventDef, ...]`，M2）、`milestone: int`、`seed: int`、`paths`。入口 `config.load_config(params_path=None, init_state_path=None, tag_catalog_path=None, events_path=None, *, milestone=None, seed=None) -> Config`；默认路径用 `Path(__file__).parent / "data" / ...`。milestone ≥ 2 时才加载 tag_catalog / events。
- D9 F1 期间 `params.yaml` 的 `engine.milestone` 先写 `1`（M2 流水线还不存在），F3 接线完成后改为设计规定的 `2`。F1 的 CLI 若收到 milestone 2 而 tag / events 文件不存在，按 ConfigError 处理（退出码 1）。
- D10 故障注入点：`rule_engine` 必须通过模块属性调用 `tags.TagResolver.resolve` 和 `memory_system.decay`（`from . import memory_system` 后写 `memory_system.decay(...)`），保证 `monkeypatch.setattr` 生效。
- D11 测试共享夹具 `tests/conftest.py`：`cfg_m1`、`cfg_m2`、`write_params(tmp_path, overrides: dict) -> Path`（读包内 params.yaml，深合并 overrides 后写临时文件）。测试改参数一律用它，不在代码里放测试开关。
- D12 JSON 输出：`json.dumps(obj, ensure_ascii=False, separators=(",", ":"))`，浮点保留原值（不在 JSONL 里四舍五入）；CSV 浮点按 `export.csv_float_decimals`。

## 3. CSV 列（47 列，顺序固定，测试写死）

```
round,
stress_zhou_shenxing,stress_lin_zhiwan,stress_su_yan,stress_a_li,stress_chen_mo,stress_lu_ye,
memory_strongest_zhou_shenxing,memory_strongest_lin_zhiwan,memory_strongest_su_yan,memory_strongest_a_li,memory_strongest_chen_mo,memory_strongest_lu_ye,
affinity_zhou_shenxing__lin_zhiwan,affinity_zhou_shenxing__su_yan,affinity_zhou_shenxing__a_li,affinity_zhou_shenxing__chen_mo,affinity_zhou_shenxing__lu_ye,
affinity_lin_zhiwan__zhou_shenxing,affinity_lin_zhiwan__su_yan,affinity_lin_zhiwan__a_li,affinity_lin_zhiwan__chen_mo,affinity_lin_zhiwan__lu_ye,
affinity_su_yan__zhou_shenxing,affinity_su_yan__lin_zhiwan,affinity_su_yan__a_li,affinity_su_yan__chen_mo,affinity_su_yan__lu_ye,
affinity_a_li__zhou_shenxing,affinity_a_li__lin_zhiwan,affinity_a_li__su_yan,affinity_a_li__chen_mo,affinity_a_li__lu_ye,
affinity_chen_mo__zhou_shenxing,affinity_chen_mo__lin_zhiwan,affinity_chen_mo__su_yan,affinity_chen_mo__a_li,affinity_chen_mo__lu_ye,
affinity_lu_ye__zhou_shenxing,affinity_lu_ye__lin_zhiwan,affinity_lu_ye__su_yan,affinity_lu_ye__a_li,affinity_lu_ye__chen_mo,
event_triggered,event_type,chosen_option,causal_tag
```

- 表头由 `export.csv_columns(crew_order)` 生成（不写死在实现里，只写死在测试里）。
- 数值 `f"{x:.{decimals}f}"`；`round` 为整数；无 active 记忆时 `memory_strongest_*` = `0.0000`；`event_triggered` 为 `1` / `0`；无事件时后三列为空串。UTF-8 无 BOM，`newline=""`，`csv.writer` 默认 `\r\n` 行尾（两次运行一致即可）。
- 船长投影、latent_tension、hull 不进 CSV。

## 4. JSONL 字段（每回合一行）

```
round: int
milestone: int
crew: {<crew_id>: {
    stress: float, latent_tension: float, room_id: str|null, activity_intent: str|null,
    strongest_memory: {event_id, strength} | null,
    emotional_underlay: [str],                      # 强度 ≥ memory.weight_threshold，按强度降序
    token_trigger: {triggered: bool, reasons: [str]}  # D6
}}                                                  # 按 crew_order
event: null | {
    event_id, kind, title, location, actors: [..], trigger_reason: str,
    options: [{option_id, causal_tag, skeleton_text, enabled, requires_reason,
               score: float|null, score_breakdown: {ocean, affinity, stress_urgency, hull, emotional_underlay}|null}],
    chosen_option, causal_tag
}                                                   # disabled 选项 score / score_breakdown 为 null
suppressed_events: [{event_id, reason}]
effects: {
    stress: [{crew, cause, delta, before, after}],  # delta = 求和后的名义值；after 为裁剪后
    affinity: [{source, target, delta, before, after}],
    memory_created: [memory_id], memory_cued: [memory_id], memory_repressed: [memory_id], memory_reactivated: [memory_id]
}
previous_round_context: {last_narrative_summary, last_decision, last_affinity_change: {"src__dst": float}}
warnings: [str]                                     # 例如所有 micro 都在冷却
```

回滚行：`{"round": r, "rolled_back": true, "error": "<异常类型>: <消息>"}`。M1 行 `event` 为 null、`suppressed_events` / `warnings` / effects 各列表为空。

## 5. 实现步骤

依赖顺序：F1（1–9）→ F2（10–12）→ F3（13–18）。每一步结束 `pytest -q` 必须全绿。

### F1 · 里程碑 1：纯数值循环

- [ ] 1. 测试骨架：`backend/pytest.ini`（`[pytest]` `testpaths = tests`、`addopts = -q`）、`backend/tests/__init__.py`（空）、`backend/tests/conftest.py`（D11 夹具；`cfg_m2` 在 F3 之前标记 `pytest.skip` 不可用即可，F3 再启用）。
      Files: backend/pytest.ini, backend/tests/__init__.py, backend/tests/conftest.py
      Verify: `.\.venv\Scripts\python.exe -m pytest -q` 退出码 5（no tests collected）或 0，无导入错误。

- [ ] 2. 数据文件 + schema。`data/params.yaml` 按设计 §13.1 全文写入（全部段都写，含 M2 段和 reserved 段），并：`characters` 写全 6 人（name、short、role、age、ocean（D2）、core_belief、character_brief、speech_style、token_anchor、forbidden_voice、cabin、home_rooms，文本逐字取自文档 C，short 为 老周 / 林知晚 / 苏砚 / 阿荔 / 陈默 / 陆野）；`captain_style_to_ocean` 写设计 §10.2 原文；`engine.milestone: 1`（D9）。`data/init_state.yaml` 按 §13.2 写入，8 条初始记忆的 summary / emotion_bias 逐字取自文档 C。`schemas/params_schema.json`、`schemas/init_state_schema.json`、`schemas/state_schema.json` 用 JSON Schema 2020-12，约束见设计 §5.2、§13.1（每段必填、`additionalProperties: false`、`crew_order` 恰为 6 个 id 的 enum 数组、ocean 各维 [0,1]、`recovery_ratio` exclusiveMinimum 0 / exclusiveMaximum 1、`max_quiet_rounds ≥ 1`、`tick_interval_seconds ≥ 0`、room_id enum 23 个 + null、activity_intent enum 6 个 + null、memory_entry 全字段必填）。
      Files: backend/redship_engine/data/params.yaml, backend/redship_engine/data/init_state.yaml, backend/redship_engine/schemas/params_schema.json, backend/redship_engine/schemas/init_state_schema.json, backend/redship_engine/schemas/state_schema.json
      Verify: `.\.venv\Scripts\python.exe -c "import yaml,json,jsonschema,pathlib as p;d=p.Path('redship_engine');jsonschema.Draft202012Validator(json.loads((d/'schemas/params_schema.json').read_text('utf-8'))).validate(yaml.safe_load((d/'data/params.yaml').read_text('utf-8')));print('ok')"` 打印 ok（init_state 同理）。

- [ ] 3. `config.py`：`ConfigError(Exception)`（带 `file`、`key_path`）；`load_yaml(path)`；`validate(doc, schema_name, file)`（schema 错误转 ConfigError，key_path 取 `error.absolute_path`）；schema 之外的语义校验——按人分的表（`stress_dynamics.work_inc`、`stress_deltas`、`affinity.trust_profiles`、`memory.trauma_decay`、`characters`）key 集合 == crew_order；`captain_style_to_ocean` 5 维齐全且 weights key ⊆ 5 个风格键；`stress.bands` 与 `affinity.moods` 下界严格递增；init_state 的 crew / affinity（30 对、无自环、无 captain）/ captain_projection key 集合正确，初始记忆 holder ∈ crew_order；`load_config(...)`（D8）。`hashrng.py`：`u(seed, round_no, purpose) -> float`（§9.6）。
      Files: backend/redship_engine/config.py, backend/redship_engine/hashrng.py
      Verify: 第 4 步之后的 test_config 通过。

- [ ] 4. `tests/test_config.py`：包内 params / init_state 加载通过；未知顶层键、段内未知键、缺键、类型错、work_inc 少一人、trust_profiles 多一人、bands 非递增 → ConfigError 且 key_path 指向正确；6 人 OCEAN 30 个值写死断言（D2）；init_state 6 人 stress=0、latent_tension 15/12/18/8/10/20、30 个亲和值、12 个投影值、8 条初始记忆的 tag / weight / trauma / decay_rate 与文档 C 逐项一致；`hashrng.u` 同参同值、∈ [0,1)。
      Files: backend/tests/test_config.py
      Verify: `.\.venv\Scripts\python.exe -m pytest -q tests/test_config.py` 全部通过。

- [ ] 5. `state_store.py`：设计 §5.1 全部 dataclass（`Ocean` frozen）；`to_json(state) -> dict` / `from_json(d, cfg) -> GlobalState`；`freeze(obj)`（D7）与 `StateView` 类型别名；`build_initial_state(cfg)`（init_state + params.characters 的 ocean，初始记忆转换规则见 §13.2）；`check_static_invariants` / `check_commit_invariants`（I1–I7，D5）+ `state_schema.json` 校验；`InvariantViolation`、`TickRolledBack(round, cause)`、`WriterAlreadyIssued`；`StateStore.from_config / load / save（临时文件 + os.replace）/ view / issue_writer`；`StateWriter.transaction()` 上下文管理器（deepcopy → yield draft → 校验 → `store._state = draft`；任何异常丢弃 draft 并 `raise TickRolledBack(...) from exc`）。
      Files: backend/redship_engine/state_store.py
      Verify: 第 6 步测试通过。

- [ ] 6. `tests/test_state_store.py`：save → load 往返相等；load 一个 stress=120 / 改过 OCEAN / 改过投影的 JSON → ConfigError（D5）；transaction 内抛异常 → `TickRolledBack`，`view()` 与之前逐字段相等（含 engine 段）；二次 `issue_writer` → `WriterAlreadyIssued`；对 `view()` 任意层赋值抛 `TypeError`（含 crew 内 dict、memory tuple）；draft 中替换 ocean 对象 / 修改 `captain_projection.to_captain` / 修改 `hull_health` / round 跳号 / stress 写成 101 → 提交失败回滚（OCEAN 只读、船长投影不演化、压力值域）。
      Files: backend/tests/test_state_store.py
      Verify: `.\.venv\Scripts\python.exe -m pytest -q tests/test_state_store.py` 全部通过。

- [ ] 7. `stress_model.py`：`natural_stress(draft, cfg, round_no) -> dict[crew, (before, after)]`（§6.2 公式 + 裁剪到 `ranges.stress`）；`apply_stress_deltas(draft, items, cfg) -> list[dict]`（§6.3：同人先求和再裁剪，返回 before/after，供 F3 用）；`evolve_latent_tension(draft, cfg)`（§6.4，F3 才接线）。`memory_system.py` 先只写只读接口：`strongest(view, crew)`、`emotional_underlay(view, crew, cfg)`、`accumulation(view, crew, round_no, cfg)`、`token_trigger(view, crew, cfg)`（D6）。新建 `tests/test_stress_model.py`（压力值域：用 `write_params` 把 work_inc 调到 60 跑 3 回合 → 恰为 100 不越界；stress 10 施加 −30 → 0；同人两项相加后再裁剪；latent_tension 在 critical 时 +0.2、calm 时回落但不低于 floor）和 `tests/test_token_trigger.py`（stress 69.9 且无强记忆 → False；stress 70 → True；stress 0 但有 0.7 记忆 → True；0.69 → False；记忆在 repressed 不算；reasons 内容与排序；调用前后 view 相等）。
      Files: backend/redship_engine/stress_model.py, backend/redship_engine/memory_system.py, backend/tests/test_stress_model.py, backend/tests/test_token_trigger.py
      Verify: `.\.venv\Scripts\python.exe -m pytest -q tests/test_stress_model.py tests/test_token_trigger.py` 全部通过。

- [ ] 8. `rule_engine.py`（M1 阶段 S0–S2、S10–S12）+ `export.py` + `cli.py` + `__main__.py`。`RoundRecord` dataclass（字段对应第 4 节 JSONL）；`build_engine(cfg, store) -> RuleEngine`（内部领取 writer）；`RuleEngine.tick() -> RoundRecord`、`RuleEngine.view()`、`RuleEngine.save(path)`；milestone 1 走 S1→S2→S10（quiet 模板）。`export.py`：`csv_columns(crew_order)`、`csv_row(record, view, cfg)`、`CsvWriter`、`JsonlWriter`（含 `write_rollback`）、`console_line(record, cfg)`（§11.3，用 `characters.<id>.short`）。`cli.py`：`main(argv=None) -> int`，参数见 §11.4；`--fast-forward N` 不 sleep；正常模式每回合 `time.sleep(engine.tick_interval_seconds)`，`--rounds` 上限，KeyboardInterrupt 正常退出；`ConfigError` → 打印文件 + key_path、返回 1；`TickRolledBack` → 写回滚行、返回 2；`--save-state` 结束时存盘。`__main__.py`：`raise SystemExit(main())`。
      Files: backend/redship_engine/rule_engine.py, backend/redship_engine/export.py, backend/redship_engine/cli.py, backend/redship_engine/__main__.py
      Verify: `.\.venv\Scripts\python.exe -m redship_engine --fast-forward 20 --milestone 1 --out-dir out\m1` 退出码 0，控制台 20 行，`out\m1\simulation_out.csv` 21 行（含表头）47 列，最后一行 `stress_zhou_shenxing` ≈ 65.07。

- [ ] 9. M1 测试：`tests/test_tick_m1.py`（20 回合每人 stress == `(a/r)(1−(1−r)^n)`，a、r 从 cfg.params 现算，容差 1e-9；亲和 30 值、投影、记忆强度、latent_tension、hull 逐回合不变；round 1..20）；`tests/test_export.py`（写死第 3 节 47 列逐一比对；行数 = N；M1 事件列 `0`、空串；浮点 4 位；memory_strongest 列为初始最强记忆 0.8500 等）；`tests/test_cli.py`（子进程 `sys.executable -m redship_engine --fast-forward 20 --milestone 1 --out-dir <tmp>`，cwd=backend：退出码 0、CSV 20 数据行、JSONL 20 行且每行含第 4 节顶层键；坏 params（`write_params` 加未知键）→ 退出码 1；正常模式 `tick_interval_seconds: 0` + `--rounds 2` → 退出码 0、2 行；`--save-state` 后 `--load-state` 续跑 round 从 21 开始；in-process `cli.main` + monkeypatch `stress_model.natural_stress` 抛异常 → 返回 2 且 JSONL 最后一行 `rolled_back: true`）；`tests/test_architecture.py`（ast 扫描包内 .py：只有 rule_engine.py、state_store.py 出现 `StateWriter` / `issue_writer` 名称；模块级不得出现 list / dict / set 字面量、推导式或 `list()` / `dict()` / `set()` 调用赋值；除 `config.py`、`state_store.py`、`schemas`、`data` 外，源码字符串常量中不得出现 6 个船员 id）。
      Files: backend/tests/test_tick_m1.py, backend/tests/test_export.py, backend/tests/test_cli.py, backend/tests/test_architecture.py
      Verify: `.\.venv\Scripts\python.exe -m pytest -q` 全部通过；再跑第 8 步的 M1 命令确认退出码 0。

### F2 · 里程碑 2（上）：tag 体系 + 记忆系统

- [ ] 10. `data/tag_catalog.yaml` + `schemas/tag_catalog_schema.json` + `tags.py`。catalog 按设计 §8.1 字段、§8.7 T01–T29 + F1/F2 逐条录入（全 id 写全，T09 cues 按 D3）。`tags.py`：常量 `FALLBACK_UNKNOWN = "TAG_LLM_UNKNOWN_FALLBACK"`、`FALLBACK_CRITICAL = "TAG_LLM_CRITICAL_FALLBACK"`；`TagDef`、`MemorySpec`、`EventOption(option_id, causal_tag, skeleton_text, enabled, requires_reason)`、`EffectBundle`（frozen dataclass，tuple 字段）；`load_tag_catalog(path, params) -> dict[str, TagDef]`（schema + §8.2 规则 1–8，失败抛 `config.ConfigError` 指出 tag 和字段）；`cross_validate(tags, events)`（规则 9，F3 调用）；`TagValidator(tags, params).normalize(raw) -> NormalizedTag(tag_id, kind: exact|fuzzy|unknown|critical, score)`（§8.5）；`TagResolver(tags, params).resolve(option: EventOption) -> EffectBundle`（非 EventOption 抛 `TypeError`；兜底 tag → 空 bundle；summary 为 null 时用 desc）。`config.load_config` 在 milestone ≥ 2 时调用 `load_tag_catalog` 填 `cfg.tags`（events 仍为空 tuple，直到 F3）。
      Files: backend/redship_engine/data/tag_catalog.yaml, backend/redship_engine/schemas/tag_catalog_schema.json, backend/redship_engine/tags.py, backend/redship_engine/config.py
      Verify: 第 11 步 test_tags 通过；`pytest -q` 全绿。

- [ ] 11. `tests/test_tags.py`：catalog 加载 = 29 行为 + 2 兜底；§8.2 规则 1–8 各一个反例（坏 id、多余字段、未知 semantic key、captain 作 source/target/holder、越界亲和 delta（如 zhou +11、lin −13、0）、未知 cause、weight 1.2、兜底带效果、多出一个 `TAG_LLM_X`、非兜底 tag 无任何改状态内容）→ ConfigError；6 人在 stress_delta 中各 ≥ 4 次；19 个 semantic key 全被使用；resolve 出的每个 stress 数值 == `params.stress_deltas[crew][triggers|relief][cause]`；**未知 / 高危 tag**：`normalize("TAG_ZHOU_FORCE_REST ")` → exact；`normalize("TAG_ZHOU_FORCE_RES")` → fuzzy；两个近似 id 差距 < 0.05 → unknown；`normalize("TAG_KILL_ZHOU")` → critical；`normalize("whatever")` → unknown；`resolve` 传入字符串 / NormalizedTag → TypeError；以兜底 tag 构造的 EventOption → 空 bundle（stress / affinity / memory_create / cues 全空）。
      Files: backend/tests/test_tags.py
      Verify: `.\.venv\Scripts\python.exe -m pytest -q tests/test_tags.py` 全部通过。

- [ ] 12. `memory_system.py` 补写变更函数（只在 rule_engine 事务内调用，作用于 draft）：`decay_rate_for(spec, holder, cfg)`（§7.2：trauma → `memory.trauma_decay[holder]`；否则 `base × (1 − N × damping)`）；`apply_create(draft, specs, round_no, cfg) -> (created_ids, touched_ids)`（§7.3-1）；`apply_cues(draft, cues, crew_ids, round_no, cfg, skip_ids) -> (cued_ids, reactivated_ids)`（§7.3-2 + D1）；`decay(draft, round_no, cfg) -> repressed_ids`（§7.3-3，跳过 `timestamp == round_no`，归零入 repressed）；`enforce_capacity(draft, cfg) -> repressed_ids`（§7.3-4）；`relevant_crew(bundle) -> tuple`（按 crew_order 排序）。`tests/test_memory.py`：初始记忆按条目 decay_rate 线性下降（AUTHORITY_MISTAKE 0.85 → 0.84 → …）；新建普通记忆 decay == 0.08×(1−N×0.6)（6 人各一例，N 从 cfg 读）；新建创伤记忆用 trauma_decay；**active → repressed**：强度降到 ≤ 0 置 0 并移池，下降量 = min(decay_rate, 原强度)；**repressed → active**：cue 命中重新激活为 0.3；active 被 cue +0.15、封顶 1.0；cue 只作用于相关船员；本回合新建的不衰减、不被同 bundle cue 强化（D1）；重复 create 只刷新为 max；超过容量淘汰最弱非创伤；strongest 同强度按 memory_id；underlay 阈值与排序；accumulation 窗口边界。
      Files: backend/redship_engine/memory_system.py, backend/tests/test_memory.py
      Verify: `.\.venv\Scripts\python.exe -m pytest -q tests/test_memory.py` 通过；`pytest -q` 全绿。

### F3 · 里程碑 2（下）：事件、决策、接线与验收

- [ ] 13. `data/events.yaml` + `schemas/events_schema.json` + `conditions.py`。events 按 §9.1 字段、§9.3 的 10 major + 4 micro 录入，skeleton_text ≤ 20 字、船长指令口吻；schema 只允许 §9.1 字段（出现 `stress_delta`、`affinity_effects`、`delta` 等即失败）。`conditions.py`：`evaluate(node, view, cfg, round_no) -> (bool, reason)`，支持 §9.2 全部节点；REF / MOOD 名不存在 → ConfigError（加载期用 `validate_condition(node, cfg)` 预检）。`config.load_config` 在 milestone ≥ 2 时加载 events（`EventDef` / `OptionDef` frozen dataclass，§9.1 加载期校验）并调用 `tags.cross_validate`。
      Files: backend/redship_engine/data/events.yaml, backend/redship_engine/schemas/events_schema.json, backend/redship_engine/conditions.py, backend/redship_engine/config.py
      Verify: `.\.venv\Scripts\python.exe -c "from redship_engine.config import load_config;c=load_config(milestone=2);print(len(c.tags),len(c.events))"` 打印 `31 14`。

- [ ] 14. `event_trigger.py`：`detect(view, cfg, round_no) -> Detection(event: EventDef|None, trigger_reason, suppressed: list, warnings: list)`（§9.4 冷却 / 合并 / 保底微事件，micro 用 `hashrng.u(cfg.seed, round_no, "micro")`）；`build_options(event, view, cfg, round_no) -> list[EventOption]`（§9.5 可用性过滤）。`tests/test_events.py`：加载 ≥ 10 major、每个 2–4 选项、option_id 连续、≥ 2 个 `requires: null`；events 中加 `stress_delta` 字段 / 未知 causal_tag / 引用兜底 tag / 死 tag / 坏 location → ConfigError；DSL 每种节点真 / 假各一例（含 all / any / not、affinity_shift 窗口、memory_active 阈值、memory_accumulation）；冷却期内不触发；两个候选按 priority 合并、另一个进 suppressed；连续 3 回合无事件后第 4 回合必出 micro；**可用性过滤**：老周→林知晚 = 39.9 时 EVT_ENGINE_OVERLOAD 的 D `enabled=False` 且有 requires_reason，= 40 时 enabled；ROUTE_DOUBT 的 D 随林知晚 stress 60 切换；同 seed 同回合 micro 选择相同。
      Files: backend/redship_engine/event_trigger.py, backend/tests/test_events.py
      Verify: `.\.venv\Scripts\python.exe -m pytest -q tests/test_events.py` 全部通过。

- [ ] 15. `auto_agent.py`：`captain_ocean(cfg) -> dict`（override 非 null 用 override，否则 §10.2 线性映射 + 裁剪）；`score_option(option, bundle, tag, view, cfg, captain_ocean) -> ScoreBreakdown`（§10.3 五项；只读 `view["affinity"]`，不读 `captain_projection`）；`decide(options, view, cfg, resolver) -> Decision`（只对 enabled 打分，平分按 option_id 取首个；enabled 少于 1 抛异常触发回滚）。`tests/test_auto_agent.py`：默认船长 OCEAN == (O .40, C .725, E .43, A .29, N .65)（1e-9）；**mismatch (1−v)**：单个 high 极性 key 的贡献 == `M×v + P×(1−v)`，单个 low 极性 key 的贡献 == `M×(1−v) + P×v`，用 override 构造 v=0、v=1、v=0.3 三点断言；亲和项、压力紧急度项、情绪底色项各一个构造用例（数值由公式现算）；hull 项在 health 100 时为 0；override 生效；disabled 选项不出现在 scores；修改 `captain_projection`（构造一个投影不同的 view）打分不变；平分取首个；`decide` 前后 view 相等（只读）。
      Files: backend/redship_engine/auto_agent.py, backend/tests/test_auto_agent.py
      Verify: `.\.venv\Scripts\python.exe -m pytest -q tests/test_auto_agent.py` 全部通过。

- [ ] 16. `rule_engine.py` 接 M2 阶段 S3–S9（顺序严格按 §6.1）：S3 `stress_model.evolve_latent_tension`；S4 `event_trigger.detect(freeze(to_json(draft)))`；S5 `build_options`；S6 `auto_agent.decide`；S7 `tags.TagResolver.resolve` → `stress_model.apply_stress_deltas`、亲和求和裁剪（记录实际变化）、`memory_system.apply_create` → `apply_cues(skip_ids=touched)`；S8 `memory_system.decay` + `enforce_capacity`；S9 engine 段更新（rounds_since_event、event_last_fired、affinity_window 截到 `events.affinity_window_rounds`）；S10 事件模板。RoundRecord / JSONL 填满第 4 节全部字段；CSV 事件列填值。`params.yaml` 的 `engine.milestone` 改为 `2`（D9）；`conftest.cfg_m2` 启用。
      Files: backend/redship_engine/rule_engine.py, backend/redship_engine/export.py, backend/redship_engine/data/params.yaml, backend/tests/conftest.py
      Verify: `.\.venv\Scripts\python.exe -m redship_engine --fast-forward 50 --out-dir out\m2` 退出码 0；`pytest -q` 中 M1 测试仍全绿。

- [ ] 17. `tests/test_tick_m2.py`：故障注入（monkeypatch `tags.TagResolver.resolve`、`memory_system.decay`、`memory_system.apply_cues` 中途抛异常，选一个必有事件的回合，例如先用 `write_params` 让老周初始压力路径快速过 70 或直接从构造的状态 JSON `--load-state` 开始）→ `TickRolledBack`，`view()` 与前一回合完全相等（含 engine、memory 池）；**固定种子可复现**：同 seed 两次 50 回合 CSV、JSONL 字节一致；不同 seed（20260501 vs 1）的 JSONL 中 micro 事件序列不同；**船长投影不演化**：50 回合每回合 `captain_projection` == 初值；**OCEAN 只读**：50 回合每回合 ocean == params；50 回合结构性验收 6 条（设计 §14.2，第 3 条按 D4）；**fast-forward CSV 列**：子进程 `--fast-forward 50` 的 CSV 表头 == 第 3 节 47 列、50 数据行、event_triggered 至少一个 1。
      Files: backend/tests/test_tick_m2.py
      Verify: `.\.venv\Scripts\python.exe -m pytest -q` 全部通过。

- [ ] 18. 验收与调参：依次跑 `pytest -q`、M2 50 回合、M1 20 回合（与 F1 时的 `out\m1\simulation_out.csv` 字节一致）。若结构性验收 1–4 条不满足，只调 `params.yaml`（`stress_dynamics`、`events.*`、`memory.*`），不改公式、不写特例；把调参前后数值和原因写进 `.agents/tasks/be-m12-impl-notes.md`（同时记录 D1–D12 的落实情况和各事件在默认 seed 下的触发次数）。
      Files: backend/redship_engine/data/params.yaml（仅调参时）, .agents/tasks/be-m12-impl-notes.md
      Verify: 三条命令退出码均为 0，`pytest -q` 全绿。

## 6. pytest 测试清单（总览）

| 文件 | 覆盖的用户指定项 |
|---|---|
| test_config.py | 配置校验（未知键 / 缺键 / 类型 / 按人表 / 6 人 OCEAN 与 C 一致） |
| test_state_store.py | 原子回滚、OCEAN 只读、船长投影不演化（提交拒绝）、压力值域（不变量兜底）、load 校验 |
| test_stress_model.py | 压力值域裁剪、latent_tension 演化 |
| test_token_trigger.py | 信物触发判定 |
| test_tick_m1.py | M1 闭式解、亲和 / 投影 / 记忆静态 |
| test_export.py | CSV 47 列顺序、格式 |
| test_cli.py | `python -m redship_engine --fast-forward N`、退出码 0/1/2、正常模式、存读盘 |
| test_architecture.py | LLM 不改状态（写权限只在 rule_engine）、无模块级可变状态、不硬编码船员 id |
| test_tags.py | TagValidator 校验、TagResolver 未知 / 高危 tag、stress 数值来自 params |
| test_memory.py | 记忆衰减（创伤 / 普通）、active / repressed 切换、cue、容量 |
| test_events.py | 事件 DSL、冷却、合并、保底微事件、选项可用性过滤 |
| test_auto_agent.py | 打分含 mismatch (1−v)、船长 OCEAN 映射、投影不进打分 |
| test_tick_m2.py | 故障注入回滚、固定种子可复现、fast-forward CSV 列、投影 / OCEAN 50 回合不变、结构性验收 |

## 7. 假设与缺口

- 文档 C 中 lin_zhiwan 的 short 未单列，按设计用全名“林知晚”；其余 short 同理。
- 设计 §13.1 的 `critical_keywords` 含 `SET_`，会让 `normalize("SET_STRESS")` 判为 critical，这是预期行为。
- 若某个 major 事件（尤其 MOTHERSHIP_SIGNAL、VAULT_DEBATE）在默认 seed 下 50 回合内不触发，不算失败，只在 impl-notes 记录。
