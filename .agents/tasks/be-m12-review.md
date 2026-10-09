# 《红船·星泊》规则引擎 M1 + M2：纯数值循环、记忆、事件与自动决策

`backend/redship_engine` 从空包建成了完整的回合制规则引擎。M1 是纯数值压力循环，M2 在其上加了 tag 目录、记忆系统、事件触发器和 auto_agent。核心设计是单一 `StateStore` 加一个一次性 `StateWriter`：只有 `rule_engine` 能拿到写权限，每回合在 deepcopy 草稿上执行全部阶段，跑完 I1–I7 不变量和 state schema 后才做一次引用替换。其他模块要么读冻结的 `StateView`，要么在事务内改草稿。所有数值来自 `params.yaml`，行为效果来自 `tag_catalog.yaml`，事件只写 `causal_tag`。复核结果：`pytest -q` 320 个全部通过；`--fast-forward 50 --out-dir out\m2` 退出码 0，CSV 47 列 51 行，CSV / JSONL 哈希与 impl-notes 记录一致（`29C0AF27…`、`BE96D273…`）；M1 20 回合 CSV 与 FEAT-001 基线逐字节一致（`F7CACF28…`）。

Watch for：`memory_active` 条件里的 `memory_tag` 加载期不校验（confirmed，目前没有事件用到）；三个 major 事件在默认种子下 50 回合内从未触发，VAULT_DEBATE 被合并压掉 10 次（confirmed，计划 §7 已接受）；少量值域 / 里程碑常量写在代码里（confirmed，属于轻微问题）。

**Verdict**: APPROVED

## High-level view

`StateStore._state` 是唯一的状态，`issue_writer()` 只能调一次，`build_engine` 会把它领走。`test_architecture` 用 AST 扫描保证 `StateWriter` / `issue_writer` 只出现在 `rule_engine.py` 和 `state_store.py`，同时禁止模块级可变状态、硬编码船员 id 和 tag id。RNG 用无状态的 `hashrng`，冷却、静默计数、亲和窗口都放在状态的 `engine` 段，所以回滚和存读盘续跑都是精确的。25+25 回合拼接结果与一次跑 50 回合逐字节相同，有测试断言。

原子提交在 `StateWriter.transaction()` 里完成：任何异常或不变量失败都会丢弃草稿并抛 `TickRolledBack`。故障注入测试对 `TagResolver.resolve`、`memory_system.decay / apply_cues / apply_create`、`auto_agent.decide` 逐个 monkeypatch，确认失败后 `view()` 与上一回合完全相同，包括 engine 段和记忆池。OCEAN 只读和船长投影不演化有两层保护：`Ocean` 是 frozen dataclass，不变量 I3 / I4 在每次提交时把数值和 params / init_state 比对。auto_agent 只读 `view["affinity"]`，有测试把投影改成全 0 后确认打分不变。

LLM 不能改状态这条，在 M1/M2 里靠类型边界保证：`TagValidator.normalize` 只返回 id，`TagResolver.resolve` 只接受 `EventOption`，传字符串或 `NormalizedTag` 会抛 `TypeError`，兜底 tag 解析出空 bundle。目前还没有任何 LLM 调用，这些边界是给 M3 预留的。

配置面全部段都是 `additionalProperties: false`，事件 schema 禁止数值效果字段，条件 DSL 只能写阈值引用名。剩下两个缺口：`memory_active.memory_tag` 不和任何已知记忆 tag 交叉校验，加载期发现不了拼写错误；另有几个值域 / 里程碑常量写在代码里。

内容可达性偏弱：默认种子下 VAULT_DEBATE、MOTHERSHIP_SIGNAL、SEPARATION_SHADOW 都没触发。合并规则是 (priority 降序, event_id 升序) 且不排队，同优先级下 id 排序靠后的事件会一直被压掉。按计划这不算失败，但 M3 叙事接入前要调参。

用户点名的 12 类测试都存在，而且断言的是行为本身；另外 `src\` 下的改动来自并行的 ship3d-p3 工作流，与本次后端任务无关。

<details>
<summary>Issues (4)</summary>

1. **memory_active 的 memory_tag 不校验**：`conditions.validate_condition` 只检查 `crew`，`memory_tag` 只有正则约束，拼错就永远求值为假。加载期应与 init_state 初始记忆 tag 和 tag_catalog 的 `memory_create.memory_tag` 并集交叉校验，再补一个反例测试。
2. **三个 major 事件不可达 / 被饿死**：VAULT_DEBATE 被合并 10 次、0 次触发，MOTHERSHIP_SIGNAL 和 SEPARATION_SHADOW 也是 0 次。M3 前通过 params 调参（priority、`memory_accumulation_count`、`work_inc.lu_ye`），或者给合并规则加防饿死机制（例如被压掉的次数参与排序）。
3. **代码里残留的常量**：`auto_agent.HULL_FULL = 100`、`PERCENT = 100`，`config.load_config` 里的 `effective_milestone >= 2` 与 `rule_engine.M2` 重复。可以从 init_state 的 hull 初值（或新增 `ranges.hull`）派生，里程碑判断统一用一个常量。
4. **每次提交都从磁盘重读 state schema**：`check_static_invariants` 每回合调用 `load_schema("state_schema")` 并新建 validator。这是多余的 IO，并且让提交结果依赖运行期磁盘上的 schema 文件。加载 config 时读一次并冻结保存即可。

</details>

<details>
<summary>Details</summary>

### 单 writer 事务与回滚路径

```
cli ──> rule_engine.build_engine ──issue_writer()──> StateWriter (仅此一个)
             │
   tick(): with writer.transaction() as draft     # deepcopy
             S1 round+1 → S2 natural_stress → [M2] S3 latent → freeze(to_json(draft))
             → S4 detect → S5 build_options → S6 decide → S7 resolve + apply
             → S8 decay/capacity → S9 engine 段 → S10 context
           exit: check_commit_invariants(I1..I7 + state_schema) → store._state = draft
           任何异常 → TickRolledBack(round, cause)，草稿丢弃
             │
   S12: _build_record(store.view())               # 只读提交后的状态
```

故障注入测试确实覆盖到了事件回合，不只是安静回合：先跑 `max_quiet_rounds` 个安静回合，第 4 回合必然出现微事件，测试断言了这一点，之后才注入故障。

### 配置校验面与剩余缺口

**memory_active 的 memory_tag 不校验（confirmed）。** `validate_condition` 对 `memory_active` 和 `memory_accumulation` 走同一个分支，只调用 `crew(body["crew"], ...)`：

```python
elif kind in ("memory_active", "memory_accumulation"):
    crew(body["crew"], kind, "crew")
```

`events_schema.json` 对 `memory_tag` 只有 `^[A-Z][A-Z0-9_]*$` 的正则约束。这和 tag 系统其他部分的 fail-closed 风格不一致：causal_tag 拼错会在加载期报错，但 `memory_tag: AUTHORITY_MISTAK` 会正常加载，然后永远求值为假（`best is None`），事件或选项就静默不可达。目前 events.yaml 没有用到 `memory_active`，所以默认配置不受影响。M3 或策划增加内容时才会暴露。

### 事件合并与内容可达性

`event_trigger.detect` 按 (priority 降序, event_id 升序) 选出唯一事件，其余候选进 `suppressed_events`，不排队，与设计 §9.4 一致。问题在于这个规则确定且不排队，同优先级下 event_id 排序靠后的事件会被长期压掉。impl-notes 统计显示 EVT_VAULT_DEBATE 的条件在后半程多次为真，却被合并了 10 次、触发 0 次（confirmed，来自 impl-notes 的事件表，与我复跑得到的 JSONL 哈希相同）。MOTHERSHIP_SIGNAL 是因为苏砚 / 陆野的负面记忆 cue 积累不够，SEPARATION_SHADOW 是因为陆野 stress 每次都被 ARMORY_REQUEST 的 T18 压回去（−22），两者都从未触发。计划 §7 明确接受“50 回合内不触发不算失败”，所以这不是阻断项。但设计的 10 个 major 里有 3 个在默认配置下不可达，M3 叙事接入时这会直接体现为内容缺失。

### 代码中的常量

硬编码扫描对船员 id 和 tag id 有效。数字字面量我用 AST 扫了一遍，除 0 / ±1 外只剩这些（confirmed）：`auto_agent.HULL_FULL = 100.0` 和 `PERCENT = 100.0`；`config.py` 的 `MIN_MAJOR_EVENTS = 10` / `MIN_UNCONDITIONAL_OPTIONS = 2`（impl-notes 偏差 2 已说明，属于 schema 级规则）；`config.load_config` 中的 `effective_milestone >= 2` 与 `rule_engine.M2 = 2` 重复；`hashrng` 的位宽常量。其中 `HULL_FULL` 在设计 §4 允许的值域常量范围内，但它实际表示的是“完好船体的 health”，而这个值已经在 `init_state.hull.health` 里，等于存在两处来源。M1/M2 船体恒为 100，这一项恒为 0，所以目前不会产生偏差，只会在 M3 引入船体伤害时漂移。

### 不变量检查的开销

`check_static_invariants` 每次提交都调用 `load_schema("state_schema")`，从磁盘读取并解析 JSON，然后新建 `Draft202012Validator`；`StateStore.load` 也是一样（confirmed）。50 回合 fast-forward 感觉不到，但正常模式是长时间运行的进程，而且这样会让提交行为依赖运行期磁盘上的 schema 文件。加载 Config 时读一次并冻结保存即可。

### 测试覆盖

用户点名的测试项都存在，而且断言的是行为本身：

- 配置校验：`test_config`，未知键、缺键、类型错误、按人分的表、bands 非递增、30 个 OCEAN 值写死。
- 原子回滚：`test_state_store.test_exception_rolls_back_everything`，以及 `test_tick_m2` 中 5 个阶段的故障注入。
- 压力值域：`test_stress_model` 里的上界、下界和同人先求和再裁剪，加上 `test_state_store.test_stress_out_of_range_rolls_back` 的不变量兜底。
- 记忆衰减：创伤 / 普通衰减率（6 人逐个比对）、active→repressed 的下降量等于 min(decay_rate, 强度)、cue 或 create 从 repressed 重新激活、D1。
- TagResolver：未知 / 模糊 / 歧义 / 高危归一化，非 EventOption 输入抛 `TypeError`，兜底 tag 解析出空 bundle。
- auto_agent mismatch (1−v)：两种极性分别在 v=0 / 1 / 0.3 断言，并与设计表格的 10 个数值对照。
- 事件可用性过滤：ENGINE_OVERLOAD 的 D 在 39.9 / 40 处切换，ROUTE_DOUBT 的 D 在 stress 60 处切换。
- 信物触发：`test_token_trigger` 测了阈值两侧、repressed 记忆不计入、reasons 排序、只读。
- OCEAN 只读和船长投影不演化：提交拒绝（test_state_store）加 50 回合逐回合比对（test_tick_m2）。
- fast-forward：子进程跑 `--fast-forward 50`，CSV 表头与 47 列逐一比对。
- 可复现：同种子 CSV / JSONL 字节一致，不同种子微事件序列不同。

Not tested：`memory_active` 条件在 memory_tag 无效时的加载期行为（见上文，目前没有校验，自然也没有测试）；同优先级候选长期被饿死的情况没有任何测试或指标关注。

### 范围边界

`public\`、`docs\`、`package.json` 在后端任务开始后（2026-10-06 19:50）没有任何文件被修改。`src\` 下有 51 个、`art\` 下有 1 个文件在这之后改过，路径都是 `src\ship3d\...` 和 `art\portraits\portrait_prompts.md`，这些文件出现在并行的 ship3d-p3 工作流计划（`p3-plan.md`、`task-ship3d-p3`，FEAT-003 写于 10/07 08:11）里，后端的 impl-notes / FEAT 记录没有引用任何 `src` 路径，引擎也只写 `--out-dir`。判断为并行任务所改，不是本次后端改动造成的（likely；工作区不是 git 仓库，无法逐文件归属）。

</details>

<details>
<summary>File map</summary>

- `redship_engine/state_store.py`：dataclass、JSON 编解码、I1–I7 不变量、一次性 writer、原子事务、存读盘
- `redship_engine/config.py`：YAML / schema 加载、语义校验、冻结的 Config、EventDef / load_events
- `redship_engine/rule_engine.py`：tick 阶段 S0–S12，唯一的 writer 持有者
- `redship_engine/stress_model.py`：自然压力、bundle 压力求和裁剪、latent_tension 演化
- `redship_engine/memory_system.py`：只读接口（strongest / underlay / accumulation / token_trigger）和草稿变更函数
- `redship_engine/tags.py`：tag 目录加载与 §8.2 规则、TagValidator.normalize、TagResolver.resolve
- `redship_engine/conditions.py`：条件 DSL 的求值和加载期校验
- `redship_engine/event_trigger.py`：冷却、合并、保底微事件、选项可用性
- `redship_engine/auto_agent.py`：船长 OCEAN 映射、五项打分、决策
- `redship_engine/export.py`、`cli.py`、`__main__.py`、`hashrng.py`：CSV / JSONL / 控制台输出、CLI 退出码、UTF-8 输出、无状态 RNG
- `redship_engine/data/*.yaml`、`schemas/*.json`：params、init_state、tag_catalog（29+2）、events（10+4）及 schema
- `tests/*`：13 个测试文件，共 320 个测试

全部是新增文件，工作区不是 git 仓库，没有 diff，按文件内容审查；完整内容在 `d:\Projects\redship\backend`。

</details>
