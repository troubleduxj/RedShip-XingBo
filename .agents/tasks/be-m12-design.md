# 《红船·星泊》后端规则引擎 · 里程碑 1 + 2 设计文档（be-m12）

> 状态：设计稿 v1（第一轮，无复审记录）。本文只定设计，不含实现代码。
> 依据：`docs/01AI开发提示词.md`（文档 A）、`docs/02PRD产品需求文档.md`（文档 B）、`docs/03故事背景与船员设定.md`（文档 C）、`art/ship/xingbo_v4_decks.md`（舱室 RoomId）、前端契约 `src/api/ws.ts`、`src/types.ts`、`src/ship3d/ship.config.ts`、`src/ship3d/crew.config.ts`。docs/ 与 art/ 只读。

---

## 0. 现状与工程环境（已核实）

- 后端目录 `backend/`：只有 `requirements.txt`（`PyYAML==6.0.3`、`jsonschema==4.26.0`、`pytest==9.1.1`，均已固定版本）、空包 `backend/redship_engine/__init__.py`、虚拟环境 `backend/.venv`（Python 3.12.10，上述三个依赖已装）。
- 本轮不新增任何第三方依赖。dataclass、`difflib`、`hashlib`、`csv`、`json`、`copy`、`types.MappingProxyType` 都来自标准库。
- 工作区不是 git 仓库，不涉及提交规范。
- 统一命令（工作目录 `d:\Projects\redship\backend`）：
  - 测试：`.\.venv\Scripts\python.exe -m pytest -q`
  - 仿真：`.\.venv\Scripts\python.exe -m redship_engine --fast-forward 20 --milestone 1 --out-dir out\m1`
- 前端已有的 6 名船员 id 和 23 个 RoomId 定义在 `src/ship3d/ship.config.ts`，与文档 C、`xingbo_v4_decks.md` 一致；后端以同一套 id 为准。

---

## 1. 目标与交付边界

### 1.1 里程碑 1（纯数值循环）

交付：state_store（dataclass + JSON schema + 原子事务 + 只读视图）、params / init_state 加载与校验、rule_engine.tick 骨架（回合推进 + 压力自然变化 + 值域裁剪 + 原子提交）、CSV / JSONL 导出、CLI（正常模式 + `--fast-forward N`）。

不做：记忆衰减、事件、选项、auto_agent、tag 解析、latent_tension 演化。亲和矩阵在 M1 静态（取文档 C 8.6 初值，不是文档 A 的 50.0）。

验收：`--fast-forward 20 --milestone 1` 输出 20 行、47 列 CSV；每名船员的 stress 严格等于 §6.2 的闭式解；亲和 30 列逐行等于初值；memory 列为初始记忆的静态最大强度；事件列为默认值。

### 1.2 里程碑 2（记忆 + 事件 + 决策）

在 M1 上新增：tag_catalog.yaml + TagValidator / TagResolver、events.yaml + 事件触发器（阈值 / 亲和变动 / 记忆累积 / 保底微事件 / 冷却 / 事件合并）、选项生成与可用性过滤、auto_agent、memory_system（创建、衰减、cue 强化、active/repressed 切换、emotional_underlay 提取）、latent_tension 演化、previous_round_context 生成。

不做（留给 M3 及以后）：snapshot_builder、mock / 真实 llm_client、OBS overlay、弹幕投票、WebSocket 服务、船员移动（RoomId / 活动意图只做占位字段）。

验收：`--fast-forward 50`（默认 milestone 2）满足 §14.2 的 6 条结构性指标；同一 seed 两次运行 CSV 字节级一致；注入故障时状态完整回滚。

### 1.3 M1 / M2 共存方式

M2 是 M1 的超集。`params.yaml` 的 `engine.milestone`（默认 2）和 CLI `--milestone {1,2}` 选择流水线阶段（§6.1）。M2 完成后 `--milestone 1` 仍能复现 M1 行为，M1 的测试一直保留为回归测试。

---

## 2. 文档冲突调和表

规则：角色数据、值域、阈值、亲和变动区间以文档 C 为准；引擎机制（tick 流程、原子快照、事件、选项、TagResolver、打分公式、映射表、fast-forward / CSV、里程碑顺序）以文档 A、B 为准。

| # | 主题 | 文档 A / B 原文 | 文档 C 原文 | 本设计的落实 |
|---|---|---|---|---|
| R1 | 角色 id | engineer / medic / captain | zhou_shenxing、lin_zhiwan、su_yan、a_li、chen_mo、lu_ye | 全部改用 C 的 6 个 id；固定顺序 `crew_order` 写入 params（与 `crew.config.ts` 的 CREW 顺序一致）。captain 不是船员，不进 `crew`。 |
| R2 | 压力命名 | pressure、pressure_delta、pressure_urgency_weight、pressure_*_threshold | stress | 统一叫 stress：`stress_delta`、`stress_urgency_weight`、`stress.thresholds.danger/high_risk`、`stress_dynamics.*`。 |
| R3 | 船员人数 | 2 人（工程师、医疗官） | 6 人（8.5 / 8.6 取代 3.1 / 3.2） | 6 人全上线；第三部分双人表只作背景，数值取第八部分。 |
| R4 | OCEAN | B state_schema 把 ocean 放在 crew 里 | C 0.1 / 7.1：出厂固化、运行期只读 | OCEAN 的唯一配置源是 `params.yaml → characters.<id>.ocean`；初始化时拷进状态，类型是 `frozen=True` 的 dataclass；每次提交都校验与 params 一致，不一致就回滚（§5.4 不变量 I3）。 |
| R5 | 初始 stress / latent_tension | B 示例 pressure=0 | 8.5：stress 全 0；latent_tension 15/12/18/8/10/20 | 照 C 写入 `init_state.yaml`。 |
| R6 | 亲和初值 | A M1 验收“静态 50.0” | 8.6 的 6×6 矩阵 | 用 C 的矩阵；M1 亲和静态，但静态值是 C 的初值。 |
| R7 | 船长亲和 | B 的 tag 有 `engineer→captain` 亲和变化 | 8.6 第 7 条 + 7.4：船长一列只是投影，不参与演化 | 船长相关值放在独立的 `captain_projection`（`to_captain` 取 8.6 船长列，`from_captain` 全 50，见 P7），只读、不进入打分、不进 CSV。TagValidator 拒绝任何 source / target 为 captain 的 affinity_effect。B 中“对船长不满”的语义改由记忆（如 `FORCED_REST_RESENTED`）承载。 |
| R8 | 亲和值域 / 心境 | B：0~100，五档 0~25/25~40/40~60/60~80/80~100 | C：`affinity_range [0,100]` | 值域 [0,100]；五档改为左闭右开下界表 `hostile 0, estranged 25, calm 40, trust 60, deep_trust 80`（消除边界重叠，P13）。 |
| R9 | 亲和变动幅度 | B：±2 / ±5 / −10 步长；B 的 tag 有 +1、+2 | C：positive [3,8]，negative [−15,−5]（原文写反 [-5,-15]）；各角色信任损益 | 删掉 B 的步长参数。每个 source 的允许区间：正向 [3, gain_s]，负向 [loss_s, −5]；gain/loss 取 C 的 professional_trust / emotional_care / emotional_or_professional_trust，没有专属值的用通用 [3,8] / [−15,−5]。实际 6 人都有专属值，见 §8.4。TagValidator 加载时校验。 |
| R10 | 压力值域与阈值 | B：0~100；70 危险触发质变，85 高风险 | C：`stress_range [0,100]`；四档 calm/elevated/high/critical；token_trigger 70 | 值域 [0,100]；`thresholds.danger = 70`（事件触发、信物触发共用一处）、`thresholds.high_risk = 85`；四档改为下界表 `calm 0, elevated 30, high 60, critical 80`（左闭右开，P12）。 |
| R11 | 压力 Delta | B 的 tag 里直接写数（+6、−12、−10…） | C：每人 triggers / relief 表 | C 的表整体写进 `params.yaml → stress_deltas`。tag 的 `stress_delta` 只能引用 `{crew, cause}`，数值由 TagResolver 从 params 查，保证每个数都等于 C 的某个角色某一项。 |
| R12 | 压力自然变化 | B：`engineer_work_inc 4.0`、`medic_work_inc 3.0`、`base_decay 1.5`，线性无平衡点 | 无 | 公式自定（§6.2）：工作增压（按人）+ latent_tension 作用 − 基础衰减 − 比例恢复。保留 B 的 4.0 / 3.0 / 1.5，另 4 人和新系数写进 `stress_dynamics`。 |
| R13 | 记忆强度尺度 | B：`memory_base_decay_per_tick 0.8`，强度尺度未定义 | C：weight 0~1，`memory_decay.normal 0.08`，创伤按人 0.005~0.02 | 强度尺度 [0,1]。普通记忆用 A/B 公式 `decay = base × (1 − N × damping)`，其中 base 取 C 的 0.08（尺度跟 C），damping 取 B 的 0.6。B 的 0.8 不用（P5）。 |
| R14 | 创伤衰减 | A/B 只有一条公式 | C：每人一个创伤衰减率；初始记忆各自带 decay_rate | 初始记忆用条目上写的 decay_rate（C 中最具体的数据）；运行期新建的创伤记忆用 `memory.trauma_decay[holder]`；新建的普通记忆用公式。两套参数都在 params，适用范围见 §7.2。 |
| R15 | 记忆条目字段 | B：event_id、summary、timestamp、tag_list、current_strength、decay_rate、emotion_valence；记忆池是全局 active / repressed | C：tag、summary、emotion_bias、weight、trauma、decay_rate、trigger_tags | 合并字段（§5.2）：`event_id ← C.tag`、`tag_list ← C.trigger_tags`、`current_strength / initial_strength ← C.weight`，新增 `holder`、`trauma`、`emotion_bias`、`source`、`last_touched`、`memory_id`。保留 B 的全局 active / repressed 两个池，每条带 holder。C 没给 emotion_valence，由本设计补值（§9.3，P11）。 |
| R16 | 记忆触发阈值 | 无 | `token_trigger.memory_weight_threshold 0.7` | 写成 `memory.weight_threshold = 0.7`，用于 emotional_underlay 提取、`memory_active` 条件；M3 信物触发也读这里。 |
| R17 | memory_trigger 格式 | B：字符串列表 `["WORK_OVERLOAD"]` | 记忆有 trigger_tags | 扩成对象 `{create: [...], cues: [...]}`：create 新建记忆，cues 强化 / 重新激活 trigger_tags 命中的已有记忆（§8.3）。仍是 A 规定的三个可改状态字段之一。 |
| R18 | TagResolver 权限 | A：只有 pressure_delta、affinity_effects、memory_trigger 改状态；semantic_tags 只用于打分；risk_level 用于紧急度 | — | 严格照做（字段改名 stress_delta）。tag 只允许 6 个字段，多一个字段加载失败。 |
| R19 | semantic_tag_to_ocean | A/B：14 个 key → 维度 | — | 保留 14 个 key 和它们的维度，补上极性（high / low，P3）；新增 5 个 key：`long_term_safety`、`short_term_gain`、`safe_conservative`、`unconventional`、`protocol_bound`，都同时写进映射表。B 里的 `soften_risk` 不在映射表（P2），换成 `safe_conservative`。 |
| R20 | 打分公式 | A：match_bonus × v + mismatch_penalty × (1 − v) + 亲和 / 压力 / 船体 / 情绪底色四项 | — | 公式保留（§10.3），按极性推广：对齐度 a = v（high）或 1 − v（low），贡献 = M·a + P·(1 − a)。高极性时与 A 原式逐字一致。权重取 B 的 `ocean_scoring_weights` 和 `auto_agent_base_weights`（`pressure_urgency_weight` 改名 `stress_urgency_weight`）。 |
| R21 | 船长人格 | B：`captain_decision_style` 是 5 个 OCEAN 值 | C：`captain_decision_style` 是 utilitarianism 等 7 个风格值 | 名字归 C：`captain_decision_style` 存 C 的 7 个值；新增 `captain_style_to_ocean` 线性映射（§10.2）算出打分用的 OCEAN；B 的 5 个 OCEAN 值降级为可选 `captain_ocean_override`（默认 null，设了就跳过映射）。poll_weight / preset_weight 保留但本轮不读。 |
| R22 | CSV 列 | A：只有 2 人，14 列 | — | 6 人通用展开 47 列，顺序固定（§11.1）。船长投影列不导出（静态值）。 |
| R23 | 事件触发 | B：压力阈值、亲和大幅变动、记忆累积；A：保底微事件、事件合并 | — | `events.yaml` DSL 支持 stress / affinity / affinity_shift / memory_active / memory_accumulation 和 all/any/not；`max_quiet_rounds` 保底微事件；每回合最多 1 个事件，按 priority 合并（§9）。 |
| R24 | 选项数量与可用性 | A：2~3 个可用选项；B：2~4 个选项，高亲和解锁 D | — | 每个事件 2~4 个选项，至少 2 个无条件选项（保证可用数 ≥ 2）；其余用 `requires` 条件过滤。 |
| R25 | 初始状态文件 | B：init 写在代码里 | C：`init_state.yaml` | 新建 `init_state.yaml`（数据，不是参数）；可调参数仍只在 params.yaml。 |
| R26 | 船体 | B：`hull.health`，有 hull_emergency_weight | 未定义 | 保留 `hull.health`（初值 100）。tag 不能改船体（A 只允许三个字段），所以 M1/M2 船体恒定，船体项恒为 0（P16）。 |
| R27 | 快照 / 叙事字段 | B：snapshot_schema、previous_round_context | C：snapshot_required_fields、角色画像 | M2 只生成 previous_round_context（规则引擎内，无 LLM）；角色画像（brief、speech_style、core_belief、token_anchor、forbidden_voice）写进 params.characters 供 M3 使用，M1/M2 不读。 |
| R28 | 投票参数 | B：vote_window_seconds 等 | — | 原样保留在 `vote` 段，标为 reserved，本轮不读。 |
| R29 | TagValidator 参数 | B：`tag_similarity_threshold 0.85`、`tag_ambiguity_delta 0.05` | — | 进 `tag_validator` 段，算法定义见 §8.5。 |
| R30 | 参数路径 | B 示例：从当前目录读 `params.yaml` | — | 数据文件放包内 `redship_engine/data/`，按包路径定位，与 cwd 无关；CLI 可用 `--params` 等覆盖。 |

---

## 3. 模块划分

```
backend/
├── pytest.ini                      # testpaths = tests
├── redship_engine/
│   ├── __init__.py
│   ├── __main__.py                 # python -m redship_engine → cli.main()
│   ├── cli.py                      # 参数解析、正常模式 / fast-forward、退出码
│   ├── config.py                   # 加载 + 校验 params / init_state / tag_catalog / events → 冻结的 Config
│   ├── state_store.py              # dataclass、JSON 编解码、schema 校验、StateStore / StateWriter / 只读视图
│   ├── rule_engine.py              # RuleEngine.tick()：唯一持有 StateWriter 的模块；按阶段推进
│   ├── stress_model.py             # 压力自然变化、latent_tension 演化（纯函数，作用在 draft 上）
│   ├── memory_system.py            # 记忆创建 / cue / 衰减 / 池切换 / underlay（纯函数，作用在 draft 上）
│   ├── conditions.py               # 条件 DSL 求值（只读视图）
│   ├── event_trigger.py            # 事件检测、冷却、合并、保底微事件、选项生成与可用性过滤
│   ├── tags.py                     # TagValidator（加载期校验 + 名称归一）、TagResolver（tag → EffectBundle）
│   ├── auto_agent.py               # 船长风格 → OCEAN，选项打分与选择
│   ├── export.py                   # CSV 列构造、CSV / JSONL 写出、控制台行
│   ├── hashrng.py                  # 无状态确定性随机：u(seed, round, purpose) ∈ [0,1)
│   ├── data/
│   │   ├── params.yaml
│   │   ├── init_state.yaml
│   │   ├── tag_catalog.yaml        # M2
│   │   └── events.yaml             # M2
│   └── schemas/
│       ├── state_schema.json
│       ├── params_schema.json
│       ├── init_state_schema.json
│       ├── tag_catalog_schema.json # M2
│       └── events_schema.json      # M2
└── tests/                          # pytest，见 §13
```

依赖方向（自上而下，只读视图向下传，写权限只在 rule_engine）：

```
cli → rule_engine → {stress_model, memory_system, event_trigger, tags, auto_agent} → conditions → state_store / config
cli → export（只读 RoundRecord）
```

- `stress_model`、`memory_system` 的函数签名都是 `f(draft: GlobalState, cfg: Config, round_no: int) -> 变更记录`，只在 rule_engine 打开的事务里被调用，自己不导入 `StateWriter`。
- `event_trigger`、`conditions`、`auto_agent`、`tags.TagResolver` 只接收只读视图 `StateView`，返回值对象（EventInstance、Decision、EffectBundle），不接触 draft。
- M3 的 `snapshot_builder`、`llm_client` 将放在 `redship_engine/narrative/`，只能拿到 `StateView` 和序列化后的快照 dict（§12）。

---

## 4. 硬约束的架构保证

| 约束 | 架构手段 | 测试 |
|---|---|---|
| LLM 不能改状态 | ① 写权限是一次性能力对象：`StateStore.issue_writer()` 只能调一次，第二次抛 `WriterAlreadyIssued`；由 `rule_engine.build_engine()` 领取并私有持有。② 其余模块只能拿到 `StateView`（递归 `MappingProxyType` + tuple 的深拷贝，任何赋值都抛 `TypeError`）。③ M3 的 narrative 包只接收 `StateView` / dict。④ TagValidator 对任意外部字符串只返回归一后的 tag id，不产出 EffectBundle；TagResolver 只接受来自 events.yaml 的 `EventOption`，兜底 tag 永远返回空 bundle。 | `test_architecture.py`：用 `ast` 扫描包内所有模块，断言只有 `rule_engine.py`、`state_store.py` 出现 `StateWriter` / `issue_writer`；`test_state_store.py`：二次领取报错、视图赋值报错。 |
| 状态唯一来源 | 状态只存在 `StateStore._state`。导出、打分、条件求值都基于当回合的 `StateView`；模块里不允许有模块级可变状态（RNG 也是无状态哈希，§9.6）。冷却、静默计数、亲和窗口这类“引擎记账”同样放在状态的 `engine` 段。 | 回滚测试：失败后 `store.view()` 与失败前逐字段相等，包括 engine 段。 |
| 参数不硬编码 | 所有数值（阈值、系数、权重、窗口、冷却、模板文本）都在 `params.yaml`；`params_schema.json` 顶层和各段 `additionalProperties: false`，拼错键名直接加载失败。代码里只允许出现 0、1、100 这类值域常量的引用，值域本身也来自 `ranges`。 | `test_config.py`：未知键 / 缺键 / 类型错 → `ConfigError`。 |
| 行为与状态修改只在 tag_catalog | 事件选项只引用 `causal_tag`；状态修改只由 TagResolver 依据 tag 的三个字段产出；events.yaml schema 不允许出现 stress / affinity 数值字段。 | `test_events.py`：events.yaml 出现 `stress_delta` 等字段 → 加载失败。 |
| 原子提交，失败回滚 | 每回合 `with writer.transaction() as draft:`；draft 是 `copy.deepcopy(_state)`；退出时先跑不变量和 JSON schema 校验，全部通过才执行 `self._state = draft`（单次引用替换）；任何异常都丢弃 draft、`_state` 不变，并抛 `TickRolledBack(round, cause)`。存盘用临时文件 + `os.replace`。 | 故障注入：在 TagResolver / memory_system 中途抛异常 → 状态、round、engine 段不变；CLI 退出码 2，JSONL 写一条 `{"round": r, "rolled_back": true, "error": "..."}`。 |
| OCEAN 只读 | `Ocean` 是 `frozen=True` dataclass；提交不变量 I3 比较 draft 的每个 crew.ocean 与 params.characters 的 ocean。 | 在 draft 里替换 ocean 对象 → 提交失败、回滚。 |
| 船长亲和只是投影 | 独立字段 `captain_projection`（不在 `affinity` 里），提交不变量 I4 要求它与初值逐项相等；TagValidator 禁止 captain；打分只读 `affinity`。 | 改投影 → 回滚；含 captain 的 tag → 加载失败。 |

---

## 5. 数据结构

### 5.1 dataclass（`state_store.py`）

```text
Ocean(frozen)        openness, conscientiousness, extraversion, agreeableness, neuroticism : float ∈ [0,1]

CrewState            crew_id: str
                     ocean: Ocean                     # 只读，来自 params.characters
                     stress: float                    # ranges.stress
                     latent_tension: float            # ranges.latent_tension
                     latent_tension_floor: float      # = 初始 latent_tension，恢复下限
                     room_id: str | None              # 占位：当前 RoomId（M1/M2 恒为居住舱）
                     activity_intent: str | None      # 占位：活动意图（M1/M2 恒为 None）

MemoryEntry          memory_id: str                   # "init_<holder>_<event_id>" 或 "m<round>_<seq>"
                     holder: str                      # 船员 id
                     event_id: str                    # 记忆标签，如 AUTHORITY_MISTAKE
                     summary: str
                     emotion_bias: str
                     timestamp: int                   # 创建回合，初始记忆为 0
                     tag_list: list[str]              # 能重新激活它的 cue（C 的 trigger_tags）
                     initial_strength: float          # [0,1]
                     current_strength: float          # [0,1]
                     decay_rate: float                # 每回合线性衰减量，创建时定死
                     emotion_valence: float           # [-1,1]
                     trauma: bool
                     source: str                      # "initial" 或产生它的 causal_tag
                     last_touched: int | None         # 最近一次创建 / 强化 / 重新激活的回合；初始记忆为 None

PreviousRoundContext last_narrative_summary: str, last_decision: str, last_affinity_change: dict[str, float]

EngineMeta           rounds_since_event: int
                     event_last_fired: dict[str, int] # event_id → 最近触发回合
                     affinity_window: list[dict[str, float]]  # 最近 W 回合每回合的亲和实际变化，key "src__dst"
                     next_memory_seq: int
                     previous_round_context: PreviousRoundContext

CaptainProjection    to_captain: dict[str, float]     # 船员 → 船长（8.6 船长列）
                     from_captain: dict[str, float]   # 船长 → 船员

GlobalState          round: int
                     hull_health: float
                     crew: dict[str, CrewState]       # 按 crew_order
                     affinity: dict[str, dict[str, float]]   # 只含 6×5 = 30 个船员间有向值
                     captain_projection: CaptainProjection
                     memory_active: list[MemoryEntry]
                     memory_repressed: list[MemoryEntry]
                     engine: EngineMeta
```

运行期值对象（不进状态）：

```text
EventOption     option_id, causal_tag, skeleton_text, enabled: bool, requires_reason: str | None
EventInstance   event_id, kind("major"|"micro"), title, location, actors, trigger_reason, options: list[EventOption]
ScoreBreakdown  ocean, affinity, stress_urgency, hull, emotional_underlay, total
Decision        option_id, causal_tag, scores: dict[option_id, ScoreBreakdown]
EffectBundle    tag_id
                stress: list[(crew, cause, delta)]
                affinity: list[(source, target, delta)]
                memory_create: list[MemorySpec]
                cues: list[str]
RoundRecord     round, milestone, 状态摘要, event / decision / effects / suppressed_events / previous_round_context  → JSONL
```

### 5.2 状态 JSON（`state_schema.json`，JSON Schema 2020-12）

```json
{
  "round": 0,
  "hull": {"health": 100},
  "crew": {
    "zhou_shenxing": {
      "ocean": {"openness": 0.30, "conscientiousness": 0.95, "extraversion": 0.20, "agreeableness": 0.45, "neuroticism": 0.30},
      "stress": 0, "latent_tension": 15, "latent_tension_floor": 15,
      "room_id": "cabin_zhou", "activity_intent": null
    }
  },
  "affinity": {"zhou_shenxing": {"lin_zhiwan": 50}},
  "captain_projection": {"to_captain": {"zhou_shenxing": 45}, "from_captain": {"zhou_shenxing": 50}},
  "memory": {"active": [], "repressed": []},
  "engine": {
    "rounds_since_event": 0, "event_last_fired": {}, "affinity_window": [], "next_memory_seq": 0,
    "previous_round_context": {"last_narrative_summary": "", "last_decision": "", "last_affinity_change": {}}
  }
}
```

schema 要点：
- `required`：round、hull、crew、affinity、captain_projection、memory、engine（B 的 5 个必填之外再加 2 个）。
- crew 的 key 用 `propertyNames.enum` 限定为 6 个 id；stress / latent_tension / affinity / 投影值 `minimum 0, maximum 100`；ocean 5 维 `[0,1]` 且全部必填。
- `room_id`：`enum` 为 §12.1 的 23 个 RoomId 加 `null`；`activity_intent`：`enum` 为 §12.1 的意图集合加 `null`。
- `$defs.memory_entry`：§5.1 全部字段必填（`last_touched` 可为 null），`current_strength / initial_strength ∈ [0,1]`，`emotion_valence ∈ [-1,1]`，`decay_rate ≥ 0`。
- 所有 object `additionalProperties: false`。
- 文档 B 的 schema 写的是 draft-07 却用了 `$defs`（P4），这里改为 `"$schema": "https://json-schema.org/draft/2020-12/schema"`，用 `jsonschema.Draft202012Validator`。

### 5.3 StateStore API

```text
StateStore.from_config(cfg) -> StateStore      # 用 init_state + params.characters 构造 round 0，并校验
StateStore.load(path, cfg) / save(path)        # JSON；save 写临时文件后 os.replace
StateStore.view() -> StateView                 # 深度冻结的只读视图（每次调用重新生成）
StateStore.issue_writer() -> StateWriter       # 只能调用一次
StateWriter.transaction() -> ContextManager[GlobalState]
```

### 5.4 提交不变量（transaction 退出时依次检查，任何一条失败就回滚）

- I1 `draft.round == committed.round + 1`。
- I2 每个 stress、latent_tension、affinity 值都在 `ranges` 内；记忆强度在 [0,1]；`latent_tension ≥ latent_tension_floor`。
- I3 每名船员的 `ocean` 等于 `params.characters[id].ocean`。
- I4 `captain_projection` 等于 init_state 的初值；`hull.health` 在 M1/M2 等于初值。
- I5 `memory_id` 全局唯一；每条记忆只在一个池里；holder 属于 crew_order。
- I6 `affinity` 的 key 集合恰为 30 个有向对，没有自环、没有 captain。
- I7 序列化后通过 `state_schema.json`。

裁剪发生在各阶段内部（§6.3），不变量只是兜底；兜底一旦触发就说明代码有 bug，所以直接回滚而不是悄悄修正。

---

## 6. 每回合 tick 流程

### 6.1 阶段表

顺序遵循文档 B 2.1：压力自然变化 → 事件检测 → 生成选项 → 决策 → 应用 tag → 记忆衰减 / 新增 → 生成上轮摘要。

| # | 阶段 | M1 | M2 | 读写 |
|---|---|---|---|---|
| S0 | 打开事务：`draft = deepcopy(state)` | ✓ | ✓ | |
| S1 | `draft.round += 1` | ✓ | ✓ | draft |
| S2 | 压力自然变化 + 裁剪（§6.2） | ✓ | ✓ | draft |
| S3 | latent_tension 演化（§6.4），依据 S2 之后的 stress | — | ✓ | draft |
| S4 | 事件检测：冷却、条件、合并、保底微事件（§9.4） | — | ✓ | 只读 `freeze(draft)` |
| S5 | 选项生成 + 可用性过滤（§9.5） | — | ✓ | 只读 |
| S6 | auto_agent 在 enabled 选项中打分选择（§10） | — | ✓ | 只读 |
| S7 | TagResolver 产出 EffectBundle；rule_engine 按 §6.3 应用 stress、affinity，再调 memory_system 应用 create、cues | — | ✓ | draft |
| S8 | 记忆衰减 + 池切换（跳过本回合创建的记忆，§7.3） | — | ✓ | draft |
| S9 | 更新 engine 段：rounds_since_event、event_last_fired、affinity_window（保留最近 `events.affinity_window_rounds` 回合） | — | ✓ | draft |
| S10 | 生成 previous_round_context（§6.5） | ✓（无事件模板） | ✓ | draft |
| S11 | 不变量 + schema 校验 → 提交；失败回滚 | ✓ | ✓ | |
| S12 | 用提交后的 `view()` 组装 RoundRecord，交给 export | ✓ | ✓ | 只读 |

没有触发事件的回合跳过 S5–S7（S8 照常衰减）。

### 6.2 压力自然变化（S2）

对每名船员 c，记上回合提交值为 `s`，`lt` 为当前 latent_tension：

```
s' = clip( s + work_inc[c] + latent_tension_factor × lt − base_decay_per_tick − recovery_ratio × s , ranges.stress )
```

| 参数（`stress_dynamics`） | 值 | 来源 / 理由 |
|---|---|---|
| `base_decay_per_tick` | 1.5 | 文档 B `pressure_base_decay_per_tick` |
| `recovery_ratio` | 0.06 | 新增。比例恢复让每个人有平衡点，避免线性一路冲到 100；0.06 让 20 回合内曲线走完约 71%，M1 能看到趋势 |
| `latent_tension_factor` | 0.2 | 新增。让 C 的隐性张力真正推高常态压力：陆野 lt 20 → +4/回合 |
| `work_inc.zhou_shenxing` | 4.0 | 文档 B `pressure_engineer_work_inc` |
| `work_inc.lin_zhiwan` | 3.0 | 文档 B `pressure_medic_work_inc` |
| `work_inc.su_yan` | 2.5 | 新增：夜间独自演算 |
| `work_inc.a_li` | 2.0 | 新增：情绪恢复快 |
| `work_inc.chen_mo` | 2.5 | 新增：反复清点 |
| `work_inc.lu_ye` | 2.0 | 新增：工作负荷一般，压力主要来自隐性张力 |

从 stress 0 出发、无其他扰动时，记 `a = work_inc + 0.2·lt − 1.5`、`r = 0.06`，闭式解 `s_n = (a/r)·(1 − 0.94^n)`（没有触到裁剪边界时成立；以下 6 人都不会触到）。

| 船员 | a | 平衡点 a/r | n=20 时 s（0.94^20 ≈ 0.2901） | 自然到达 70 的回合 |
|---|---|---|---|---|
| zhou_shenxing | 4.0+3.0−1.5 = 5.5 | 91.67 | ≈ 65.07 | ≈ 24 |
| lin_zhiwan | 3.0+2.4−1.5 = 3.9 | 65.00 | ≈ 46.14 | 不会 |
| su_yan | 2.5+3.6−1.5 = 4.6 | 76.67 | ≈ 54.43 | ≈ 40 |
| a_li | 2.0+1.6−1.5 = 2.1 | 35.00 | ≈ 24.85 | 不会 |
| chen_mo | 2.5+2.0−1.5 = 3.0 | 50.00 | ≈ 35.49 | 不会 |
| lu_ye | 2.0+4.0−1.5 = 4.5 | 75.00 | ≈ 53.24 | ≈ 44 |

M1 测试按闭式解逐回合断言（容差 1e-9），不硬编码上表数字。M2 中事件 Delta 会叠加在这条底线上。

### 6.3 值域裁剪规则

- 一个 EffectBundle 里同一名船员的多个 stress 项先求和，再一次性加到 stress 上并裁剪到 `ranges.stress`；同一有向对的多个亲和项同样先求和再裁剪到 `ranges.affinity`。
- 记录“实际变化量”（裁剪后减裁剪前），写进 JSONL、affinity_window 和 previous_round_context。
- 记忆强度裁剪到 `ranges.memory_strength`；cue 强化的上限是 1.0。

### 6.4 latent_tension 演化（S3，M2）

- 当 `stress ≥ stress.bands.critical`（80）：`lt += latent_tension_dynamics.gain_per_critical_tick`（0.2）。
- 当 `stress < stress.bands.elevated`（30，即 calm 档）：`lt = max(floor, lt − recover_per_calm_tick)`（0.1，floor 为初始值）。
- 其余情况不变；最后裁剪到 `ranges.latent_tension`。
- 理由：文档 C 0.1 说情绪变化会影响 latent_tension，C 7.6 说它“长期存在”。所以只在持续危机时缓慢上升，平静时最多回到出厂底色，不会低于底色。

### 6.5 previous_round_context（S10）

纯规则生成，模板在 `params.context_templates`：
- 有事件：`last_narrative_summary = "{title}：{skeleton_text}"`，`last_decision = "{option_id}:{causal_tag}"`。
- 无事件：`last_narrative_summary = "第{round}回合：船上无事。"`，`last_decision = ""`。
- `last_affinity_change`：本回合实际非零亲和变化 `{"src__dst": delta}`。

---

## 7. memory_system（M2）

### 7.1 生命周期

创建（tag 的 `memory_trigger.create`）→ 每回合衰减 → 强度 ≤ 0 移入 repressed → 被 cue 命中时重新激活。

### 7.2 衰减率的确定（创建时定死在条目上）

| 记忆类别 | decay_rate | 适用范围 |
|---|---|---|
| 初始记忆（init_state） | 条目上写的 decay_rate（文档 C 原值） | 8 条初始记忆，含创伤和非创伤 |
| 运行期新建、`trauma: true` | `memory.trauma_decay[holder]`（C：zhou 0.01、lin 0.02、su 0.01、a_li 0.02、chen 0.015、lu 0.005） | 只用于创伤记忆 |
| 运行期新建、`trauma: false` | `memory.base_decay_per_tick × (1 − N_holder × memory.ocean_n_damping)` = 0.08 × (1 − N × 0.6) | 普通记忆；N 取 holder 的出厂神经质 |

普通记忆的每回合衰减量：zhou 0.0656、lin 0.04256、su 0.04832、a_li 0.05984、chen 0.0632、lu 0.05216。本轮 tag_catalog 新建的记忆都是普通记忆，创伤衰减表留给后续剧情。

### 7.3 每回合操作（S7 + S8）

1. **create**：对每个 `MemorySpec` 和每个 holder：如果该 holder 已有同 `event_id` 的 active 记忆，就刷新它：`current_strength = max(current, weight)`，`last_touched = round`，不新建；如果它在 repressed 里，按 cue 重新激活处理并把强度设为 `max(reactivation_strength, weight)`；否则新建条目（`memory_id = "m{round}_{seq}"`，`seq` 取 `engine.next_memory_seq` 后自增），`timestamp = last_touched = round`，`summary` 默认用 tag 的 desc。
2. **cues**：只作用于“相关船员”（bundle 中 stress 的 crew、affinity 的 source 和 target、create 的 holders 的并集）。对这些船员的每条 `tag_list ∩ cues ≠ ∅` 的记忆：在 active 里就 `current_strength = min(1.0, current + memory.cue_boost)`；在 repressed 里就移回 active，`current_strength = memory.reactivation_strength`。两种情况都把 `last_touched` 设为 round。
3. **衰减（S8）**：对 `timestamp < round` 的 active 记忆执行 `current_strength −= decay_rate`；强度 ≤ 0 的设为 0 并移入 repressed。M2 中被 cue 强化过的记忆本回合照常衰减（先强化后衰减）。
4. **容量**：如果某船员 active 记忆超过 `memory.max_active_per_crew`（12），把它最弱的非创伤记忆移入 repressed，直到不超限。

### 7.4 读接口（只读视图）

- `strongest(view, crew) -> (event_id, strength) | None`：该船员 active 记忆中强度最大的一条（同强度按 memory_id 升序）。供 CSV / JSONL 使用。
- `emotional_underlay(view, crew) -> list[str]`：强度 ≥ `memory.weight_threshold`（0.7）的 active 记忆的 emotion_bias，按强度降序。写进 JSONL；M3 快照直接使用。
- `accumulation(view, crew, round) -> int`：`emotion_valence < 0`、`last_touched` 不为 None 且 `≥ round − events.memory_window_rounds` 的 active 记忆条数。

### 7.5 M1 的处理

M1 加载 init_state 的 8 条初始记忆（状态完整、能过 schema），但不衰减、不创建。CSV 的 memory 列输出 `strongest` 的静态强度，用来验证初始化和导出格式。

---

## 8. tag_catalog.yaml 与 TagValidator / TagResolver（M2）

### 8.1 字段规格（`tag_catalog_schema.json`，每个 tag `additionalProperties: false`）

```yaml
TAG_ZHOU_FORCE_REST:                    # id：^TAG_[A-Z0-9_]+$
  desc: 船长强制老周停工轮休              # 字符串，必填
  semantic_tags: [authority_command, override_judgement, safe_conservative]   # 只能用 semantic_tag_to_ocean 的 key；只用于打分
  stress_delta:                          # 改状态 ①：引用 params.stress_deltas[crew] 的 cause 名
    - {crew: zhou_shenxing, cause: forced_rest}
  affinity_effects: []                   # 改状态 ②：船员间有向亲和，元素形如 {source, target, delta}
  memory_trigger:                        # 改状态 ③
    create:
      - {memory_tag: FORCED_REST_RESENTED, holders: [zhou_shenxing], weight: 0.6,
         emotion_valence: -0.7, trauma: false, emotion_bias: "外行又一次叫停了机器",
         tag_list: [authority_order, forced_rest], summary: null}   # summary 为 null 时用 desc
    cues: [authority_order, forced_rest]
  risk_level: normal                     # low | normal | medium | high | critical；只用于打分
```

`stress_delta`、`affinity_effects`、`memory_trigger.create`、`memory_trigger.cues` 都可以是空列表，但非兜底 tag 至少要有一项改状态的内容。

### 8.2 TagValidator 加载期校验（全部在 `config.py` 加载时执行，失败抛 `ConfigError` 并指出 tag 和字段）

1. id 唯一且符合正则；字段恰为 6 个。
2. 每个 semantic_tag 都是 `semantic_tag_to_ocean` 的 key。
3. 所有船员 id 都在 crew_order；affinity 的 source ≠ target；任何位置出现 `captain` 都拒绝。
4. 每个 `cause` 都在 `stress_deltas[crew].triggers ∪ relief` 里。
5. 亲和 delta 在 source 的允许区间内：正向 [3, gain_s]，负向 [loss_s, −5]，0 不允许（§8.4）。
6. `weight ∈ [0,1]`，`emotion_valence ∈ [-1,1]`，holders 非空。
7. 必须存在 `TAG_LLM_UNKNOWN_FALLBACK`（risk low）和 `TAG_LLM_CRITICAL_FALLBACK`（risk critical），两者 semantic_tags 和所有改状态字段都为空；其他 `TAG_LLM_*` 不允许。
8. 每个非兜底 tag 至少有一项改状态内容。
9. 与 events.yaml 交叉校验：每个选项的 causal_tag 都存在且不是兜底 tag；每个非兜底 tag 至少被一个事件引用（防止死 tag）。

### 8.3 TagResolver

`resolve(option: EventOption, cfg) -> EffectBundle`：
- 只接受 `EventOption`（由 event_trigger 根据 events.yaml 生成）；不接受裸字符串。
- `stress`：`(crew, cause, params.stress_deltas[crew][triggers|relief][cause])`。
- `affinity`：原样拷贝。
- `memory_create` / `cues`：原样拷贝，补齐 summary 默认值。
- 兜底 tag 返回空 bundle（防御性分支；正常流程里兜底 tag 不会成为选项）。
- semantic_tags 和 risk_level 不进 bundle。

应用由 rule_engine 执行（§6.3、§7.3），TagResolver 本身不接触状态。

### 8.4 各船员亲和变动允许区间（source 视角）

| source | 正向 | 负向 | C 出处 |
|---|---|---|---|
| zhou_shenxing | [3, 10] | [−20, −5] | professional_trust gain 10 / loss −20 |
| lin_zhiwan | [3, 8] | [−12, −5] | emotional_care gain 8 / loss −12 |
| su_yan | [3, 8] | [−15, −5] | 8.7 gain 8 / loss −15 |
| a_li | [3, 10] | [−10, −5] | 8.7 gain 10 / loss −10 |
| chen_mo | [3, 6] | [−12, −5] | 8.7 gain 6 / loss −12 |
| lu_ye | [3, 6] | [−18, −5] | 8.7 gain 6 / loss −18 |

区间下界（3 和 −5）来自 C 的通用 `affinity_update`；上界用角色专属值。没有专属值的角色（本轮没有）退回通用 [3,8] / [−15,−5]。

### 8.5 名称归一 `TagValidator.normalize(raw: str) -> NormalizedTag`（为 M3 准备，M2 只测不用）

1. `s = raw.strip().upper()`；s 是非兜底 tag id → `exact`。
2. s 含 `tag_validator.critical_keywords` 中任一子串 → `TAG_LLM_CRITICAL_FALLBACK`（`critical`，记录告警）。
3. 用 `difflib.SequenceMatcher(None, s, id).ratio()` 和所有非兜底 id 比较：`best ≥ similarity_threshold`（0.85）且 `best − second ≥ ambiguity_delta`（0.05）→ `fuzzy`，返回 best 对应的 id。
4. 否则 → `TAG_LLM_UNKNOWN_FALLBACK`（`unknown`）。

归一结果只能用来给叙事打标注，永远不能变成 EffectBundle（TagResolver 只接受 EventOption）。

### 8.6 semantic_tag_to_ocean（写进 params，含极性）

| key | 维度 | 极性 | 来源 |
|---|---|---|---|
| comfort | agreeableness | high | A/B |
| soft_approach | agreeableness | high | A/B |
| authority_command | agreeableness | low | A/B |
| override_judgement | agreeableness | low | A/B |
| confrontation | agreeableness | low | A/B |
| tension | agreeableness | low | A/B |
| task_priority | conscientiousness | high | A/B |
| long_term_safety | conscientiousness | high | 新增（A 表：高 C 维持船体稳定、规避长期风险） |
| breakdown | conscientiousness | low | A/B |
| authority_failure | conscientiousness | low | A/B |
| short_term_gain | conscientiousness | low | 新增（A 表：低 C 倾向短期收益） |
| safe_conservative | neuroticism | high | 新增（A 表：高 N 保守稳妥），替代 B 的 `soften_risk` |
| high_risk | neuroticism | low | A/B（高 N 规避风险，所以低 N 才与之对齐） |
| human_touch | openness | high | A/B |
| unconventional | openness | high | 新增（A 表：高 O 尝试非标准方案） |
| protocol_bound | openness | low | 新增（A 表：低 O 固守流程） |
| shared_burden | extraversion | high | A/B |
| collaborative | extraversion | high | A/B |
| delegate_duty | extraversion | low | A/B（低 E 偏远程指令） |

极性依据就是文档 A 的“OCEAN 维度倾向映射”表：tag 描述的行为落在该维度高值一侧就是 high，落在低值一侧就是 low。

### 8.7 完整 tag 清单（29 个行为 tag + 2 个兜底）

列说明：stress 写成 `船员.cause(数值)`，数值 = params.stress_deltas 中 C 的原值；亲和 `src→dst δ`；记忆 create 写成 `MEMORY_TAG[holders] w/valence`，所有 create 都是 `trauma: false`，tag_list 写在括号里；cues 写在最后。

| # | tag id | desc | semantic_tags | stress_delta | affinity_effects | memory_trigger | risk |
|---|---|---|---|---|---|---|---|
| T01 | TAG_ZHOU_CONTINUE_REPAIR | 老周继续高危抢修，排除故障 | task_priority, high_risk, delegate_duty | zhou.fault_cleared(−30); lin.witness_overexertion(+22); chen.zhou_overexertion(+14) | lin→zhou −5 | WORK_OVERLOAD[zhou] 0.4/−0.3 (other_overexertion)；cues: other_overexertion | high |
| T02 | TAG_ZHOU_FORCE_REST | 船长强制老周停工轮休 | authority_command, override_judgement, safe_conservative | zhou.forced_rest(+18) | — | FORCED_REST_RESENTED[zhou] 0.6/−0.7 (authority_order, forced_rest)；cues: authority_order, forced_rest | normal |
| T03 | TAG_LIN_COMFORT_ZHOU | 林知晚到动力舱陪老周，递水不说话 | comfort, human_touch, soft_approach | zhou.silent_companionship(−12); lin.kindness_accepted(−15) | zhou→lin +5; lin→zhou +3 | QUIET_CARE[zhou, lin] 0.4/+0.5 () | low |
| T04 | TAG_LIN_INSIST_ZHOU_STOP | 支持林知晚以医疗权限叫停抢修 | soft_approach, override_judgement, tension | zhou.forced_stop_repair(+28); lin.care_rejected(+18) | zhou→lin −8; lin→zhou −5 | CARE_REJECTED[lin] 0.5/−0.6 (care_rejected)；cues: care_rejected, repair_interrupt | normal |
| T05 | TAG_CHEN_ACCOMPANY_ZHOU | 陈默去动力舱陪老周守夜 | shared_burden, collaborative, human_touch | zhou.silent_companionship(−12); chen.quiet_with_zhou(−15) | zhou→chen +4; chen→zhou +3 | OLD_COMRADES[zhou, chen] 0.4/+0.6 () | low |
| T06 | TAG_LIN_CONTINUE_ALONE | 林知晚继续独自承担全员疏导 | task_priority, delegate_duty | lin.unable_stop_self_sacrifice(+20) | — | cues: self_care_neglect | normal |
| T07 | TAG_CREW_CARE_FOR_LIN | 安排阿荔给林知晚送饭，替她值半班 | comfort, collaborative, human_touch | lin.cared_back(−22); a_li.help_accepted(−12) | lin→a_li +6; a_li→lin +4 | CARED_BACK[lin] 0.6/+0.7 () | low |
| T08 | TAG_SU_ROUTE_PEER_REVIEW | 请陈默逐项复核苏砚的航线 | collaborative, long_term_safety, protocol_bound | su.calculation_validated(−22) | su→chen +4; chen→su +3 | ROUTE_CONFIRMED[su] 0.4/+0.5 () | low |
| T09 | TAG_SU_ROUTE_CHALLENGED | 在全员会上逐条质询苏砚的航线 | confrontation, authority_command, protocol_bound | su.calculation_challenged(+18); su.forced_group_spotlight(+12) | su→zhou −6 | cues: calculation_challenged, route_decision | medium |
| T10 | TAG_SU_SOLO_RECALC | 允许苏砚关在导航室独自重算 | delegate_duty, unconventional | su.quiet_solo_work(−12) | — | cues: route_decision | low |
| T11 | TAG_SU_GUILT_ABSOLVED | 林知晚陪苏砚谈起母船 | comfort, human_touch, unconventional | su.guilt_absolved_by_other(−25); su.mothership_mentioned(+20); lin.kindness_accepted(−15) | su→lin +6; lin→su +4 | GUILT_SHARED[su] 0.6/+0.4 (mothership_signal)；cues: mothership_signal | medium |
| T12 | TAG_ALI_PROTECT_HYDRO | 优先保住生态中庭的供给 | human_touch, short_term_gain | a_li.help_accepted(−12); chen.ration_overruled(+22) | chen→a_li −6 | cues: ration_decision | normal |
| T13 | TAG_CHEN_CUT_HYDRO_RATION | 采纳陈默的方案，削减水培配额 | task_priority, long_term_safety, authority_command | chen.inventory_balanced(−20); a_li.resource_cut_hydro(+22) | a_li→chen −8 | HYDRO_CUT[a_li] 0.5/−0.6 (crop_loss, ration_decision)；cues: ration_decision | normal |
| T14 | TAG_DIVERT_HYDRO_POWER | 把生态中庭的电力切给动力舱 | task_priority, short_term_gain, high_risk | zhou.fault_cleared(−30); a_li.power_diverted_from_hydro(+18) | a_li→zhou −5 | CROPS_DIMMED[a_li] 0.5/−0.6 (crop_loss)；cues: crop_loss | medium |
| T15 | TAG_LIN_MEDIATE_ALI_CHEN | 请林知晚在餐厅调停阿荔和陈默 | comfort, soft_approach, collaborative | a_li.help_accepted(−12); lin.unable_stop_self_sacrifice(+20) | a_li→chen +4; chen→a_li +3 | cues: self_care_neglect | low |
| T16 | TAG_SHARED_MEAL | 召集全员在餐厅共进晚餐 | collaborative, shared_burden, human_touch | a_li.shared_meal(−15); su.forced_group_spotlight(+12); chen.waste_witnessed(+15) | lin→a_li +3; a_li→lin +3 | SHARED_MEAL[a_li, lin] 0.4/+0.6 () | low |
| T17 | TAG_COOPERATION_FAILURE | 不干预，让阿荔和陈默自己解决 | tension, breakdown, delegate_duty | a_li.crew_conflict_witnessed(+12) | a_li→chen −5; chen→a_li −5 | RATION_QUARREL[a_li, chen] 0.4/−0.4 (ration_decision) | normal |
| T18 | TAG_LU_HOLD_PROTOCOL | 支持陆野按协议拒开武器库 | protocol_bound, authority_command, safe_conservative | lu.crisis_resolved_by_protocol(−22); zhou.expertise_questioned(+22) | zhou→lu −6 | — | low |
| T19 | TAG_LU_OPEN_ARMORY | 命令陆野为老周开启武器库，取爆破切割装药 | override_judgement, unconventional, high_risk | lu.armory_access_dispute(+18); zhou.work_recognized(−15) | zhou→lu +4 | ARMORY_OPENED[lu] 0.5/−0.5 () | high |
| T20 | TAG_CREW_DEFIANCE | 默许老周绕过陆野自行撬开武器库 | confrontation, authority_failure | lu.order_breach(+20) | lu→zhou −6; zhou→lu −5 | DEFIANCE[lu] 0.5/−0.6 () | medium |
| T21 | TAG_LU_NIGHT_WATCH | 让陆野完成夜间巡更 | protocol_bound, long_term_safety | lu.night_watch_completed(−10) | — | — | low |
| T22 | TAG_ZHOU_LU_COLD | 安排老周和陆野同班检修封锁闸 | tension, task_priority | lu.zhou_cold_shoulder(+15) | zhou→lu −5 | cues: separation_mentioned | normal |
| T23 | TAG_ZHOU_FORGIVES_LU | 让老周和陆野在纪念墙前谈那一天 | human_touch, unconventional, shared_burden | lu.forgiven_by_zhou(−35); lu.separation_mentioned(+26) | zhou→lu +10; lu→zhou +6 | FORGIVENESS[zhou, lu] 0.8/+0.8 (separation_mentioned)；cues: separation_mentioned | medium |
| T24 | TAG_MOTHERSHIP_SIGNAL_ANALYZE | 让苏砚解析母船残骸信号 | unconventional, delegate_duty | su.mothership_mentioned(+20) | — | SIGNAL_TRACE[su] 0.5/−0.2 (mothership_signal, xin_core_anomaly)；cues: mothership_signal, data_audit | normal |
| T25 | TAG_MOTHERSHIP_SIGNAL_IGNORE | 记录信号，维持现航线 | protocol_bound, safe_conservative | lu.crisis_resolved_by_protocol(−22); a_li.sacrifice_proposed(+24) | — | cues: mothership_signal | low |
| T26 | TAG_MOTHERSHIP_COURSE_CHANGE | 转向母船残骸 | high_risk, unconventional, short_term_gain | su.route_failure_or_deviation(+28); chen.stock_critical(+26); lu.separation_mentioned(+26) | chen→su −6 | COURSE_TO_WRECK[su, lu] 0.6/−0.5 (mothership_signal)；cues: mothership_signal, separation_mentioned, route_decision | high |
| T27 | TAG_VAULT_INSPECTION | 批准阿荔进入火种库取种 | unconventional, high_risk, human_touch | lu.sealed_zone_open_request(+24); a_li.help_accepted(−12) | a_li→lu +4; lu→a_li −5 | VAULT_REOPENED[lu] 0.6/−0.6 (seed_vault_event)；cues: seed_vault_event, sealed_zone_open_request | high |
| T28 | TAG_KEEP_VAULT_SEALED | 维持火种库封锁 | protocol_bound, safe_conservative, authority_command | lu.crisis_resolved_by_protocol(−22); a_li.sacrifice_proposed(+24) | a_li→lu −6 | — | low |
| T29 | TAG_SUPPLY_SALVAGE_EVA | 派陈默出舱回收漂流补给 | high_risk, short_term_gain, collaborative | chen.supply_found(−28); lin.casualty_risk_unintervenable(+30) | — | EVA_SALVAGE[chen] 0.5/+0.3 (supply_loss_event) | high |
| F1 | TAG_LLM_UNKNOWN_FALLBACK | 叙事内意外标签，无害兜底 | — | — | — | — | low |
| F2 | TAG_LLM_CRITICAL_FALLBACK | 叙事内高危标签告警，禁止修改状态 | — | — | — | — | critical |

表中简写对应：zhou = zhou_shenxing、lin = lin_zhiwan、su = su_yan、chen = chen_mo、lu = lu_ye，YAML 里必须写全 id。

覆盖检查（实现时由测试断言）：6 名船员在 stress_delta 中都至少出现 4 次；19 个 semantic key 全部被用到；cue 词表来自 C 的 trigger_tags（authority_order、forced_rest、repair_interrupt、self_care_neglect、care_rejected、other_overexertion、route_decision、mothership_signal、calculation_challenged、data_audit、xin_core_anomaly、crop_loss、sacrifice_proposed、stock_audit、ration_decision、supply_loss_event、separation_mentioned、sealed_zone_open_request、seed_vault_event）。

---

## 9. 事件触发器与 events.yaml（M2）

### 9.1 字段规格（`events_schema.json`，`additionalProperties: false`）

```yaml
EVT_ENGINE_OVERLOAD:                 # id：^(EVT|MICRO)_[A-Z0-9_]+$
  kind: major                        # major | micro
  title: 动力舱过载
  location: engine_control           # RoomId（params.world.room_ids），给前端运镜 / M3 用
  actors: [zhou_shenxing, lin_zhiwan, chen_mo]
  priority: 90                       # 合并排序用；micro 也必填但只在微事件之间比较
  trigger:                           # major 必填；micro 必须为 null（只由保底规则抽取）
    stress: {crew: zhou_shenxing, at_least: danger}
  options:                           # 2~4 个；option_id 依次为 A、B、C、D
    - option_id: A
      skeleton_text: 让老周继续抢修
      causal_tag: TAG_ZHOU_CONTINUE_REPAIR
      requires: null                 # 可用性条件（同一套 DSL）；null 表示总是可用
```

加载期校验：至少 10 个 major；每个事件 2~4 个选项、option_id 连续、至少 2 个 `requires: null`；actors、条件里的船员都在 crew_order；location 在 room_ids；causal_tag 交叉校验见 §8.2-9；不允许出现 stress、affinity 等数值字段。

### 9.2 条件 DSL（`conditions.py`，每个节点恰好一个 key）

| 节点 | 含义 | 阈值来源 |
|---|---|---|
| `stress: {crew, at_least: REF}` / `stress: {crew, below: REF}` | stress ≥ / < 阈值 | REF ∈ `danger`(70)、`high_risk`(85)、`calm`(0)、`elevated`(30)、`high`(60)、`critical`(80)，取自 `stress.thresholds` 和 `stress.bands` |
| `affinity: {source, target, at_least: MOOD}` / `affinity: {source, target, below: MOOD}` | 亲和 ≥ / < 某心境档下界 | MOOD ∈ `affinity.moods`：hostile 0、estranged 25、calm 40、trust 60、deep_trust 80 |
| `affinity_shift: {pair: [a, b]}` | `a→b` 或 `b→a` 在 `affinity_window` 内的累计实际变化绝对值 ≥ `events.affinity_shift_threshold` | params |
| `memory_active: {crew, memory_tag}` | 该船员有此 event_id 的 active 记忆且强度 ≥ `memory.weight_threshold` | params |
| `memory_accumulation: {crew}` | `accumulation(view, crew, round) ≥ events.memory_accumulation_count`（§7.4） | params |
| `all: [...]` / `any: [...]` / `not: {...}` | 组合 | — |

条件里不能写数字阈值，只能写引用名，所以阈值只有 params 一处来源。求值函数同时返回布尔值和人类可读的原因串（如 `stress zhou_shenxing 71.2 >= danger 70`），写进 `trigger_reason`。

### 9.3 事件清单（10 个 major + 4 个 micro）

| id | kind / priority | location | 触发条件 | 选项（option → causal_tag，requires） |
|---|---|---|---|---|
| EVT_ENGINE_OVERLOAD | major / 90 | engine_control | `stress zhou ≥ danger` | A T01；B T02；C T04；D T03 requires `affinity zhou→lin at_least calm` |
| EVT_MOTHERSHIP_SIGNAL | major / 85 | nav | `any[memory_accumulation su, memory_accumulation lu]` | A T24；B T25；C T26 |
| EVT_LIN_BURNOUT | major / 80 | medbay | `any[stress lin ≥ danger, memory_accumulation lin]` | A T06；B T07；C T16 |
| EVT_SEPARATION_SHADOW | major / 80 | security | `stress lu ≥ danger` | A T22；B T21；C T23 requires `affinity zhou→lu at_least calm` |
| EVT_POWER_DILEMMA | major / 75 | core | `all[stress zhou ≥ high, stress chen ≥ elevated]` | A T13；B T12；C T14 |
| EVT_ROUTE_DOUBT | major / 70 | nav | `stress su ≥ danger` | A T08；B T09；C T10；D T11 requires `stress lin below high` |
| EVT_SUPPLY_SHORTFALL | major / 70 | logistics | `any[stress chen ≥ danger, memory_accumulation chen]` | A T29；B T13 |
| EVT_ARMORY_REQUEST | major / 65 | armory | `all[stress zhou ≥ high, stress lu ≥ elevated]` | A T18；B T19；C T20 |
| EVT_VAULT_DEBATE | major / 60 | security | `any[memory_accumulation a_li, stress a_li ≥ high]` | A T27；B T28 |
| EVT_RATION_QUARREL | major / 60 | mess | `any[affinity_shift [a_li, chen], affinity a_li→chen below calm]` | A T17；B T16；C T15 |
| MICRO_NIGHT_WATCH | micro / 10 | security | null | A T21；B T10 |
| MICRO_DINNER | micro / 10 | mess | null | A T16；B T05 |
| MICRO_MEDBAY_ROUND | micro / 10 | medbay | null | A T07；B T06 |
| MICRO_ROUTE_CHECK | micro / 10 | nav | null | A T08；B T10 |

设计意图：
- 压力阈值类：ENGINE_OVERLOAD、SEPARATION_SHADOW、ROUTE_DOUBT、LIN_BURNOUT、SUPPLY_SHORTFALL；中档压力组合类：POWER_DILEMMA、ARMORY_REQUEST（两者都要求老周 ≥ 60，priority 不同，冷却错开后会轮流出现）。
- 亲和变动类：RATION_QUARREL。记忆累积类：MOTHERSHIP_SIGNAL、VAULT_DEBATE、LIN_BURNOUT / SUPPLY_SHORTFALL 的第二条件。
- 解锁 / 锁定选项：ENGINE_OVERLOAD 的 D（老周对林知晚 ≥ 40 才能让她来陪；连续选 T04 会把 50 压到 40 以下，D 被锁），SEPARATION_SHADOW 的 C（老周对陆野初值 38，要先经过 T19 的 +4 才能解锁“原谅”，这是 C 8.6 第 2 条的长线），ROUTE_DOUBT 的 D（林知晚自己压力 ≥ 60 时没余力陪苏砚）。
- skeleton_text 由实现者按 tag desc 写成船长指令口吻的短句（≤ 20 字），M3 交给 LLM 润色。

### 9.4 检测、冷却、合并、保底（S4）

1. **冷却**：事件 e 只有在 `round − event_last_fired[e] ≥ events.cooldown_rounds[kind]`（major 6，micro 2）或从未触发时才参加候选。
2. **major 候选**：所有不在冷却中、`trigger` 为真的 major。
3. **合并**：有候选时按 `(priority 降序, event_id 升序)` 取第一个；其余候选写进本回合 JSONL 的 `suppressed_events`（含原因），不排队，下回合重新判定。每回合最多 `events.max_events_per_round = 1` 个事件。
4. **保底微事件**：没有 major 候选，且 `rounds_since_event ≥ events.max_quiet_rounds`（3）时，从不在冷却中的 micro 里抽一个：`index = floor(u × n)`，`u = hashrng(seed, round, "micro")`，候选按 event_id 升序。所有 micro 都在冷却中时（只在冷却参数被改大时才可能）本回合无事件，并写一条 warning。
5. 触发事件的回合 `rounds_since_event = 0`，否则加 1。效果：连续无事件的回合数不超过 `max_quiet_rounds`。

### 9.5 选项生成与可用性过滤（S5）

对选中的事件，逐个选项求 `requires`：真或 null → `enabled = true`；假 → `enabled = false`，`requires_reason` 记下原因。全部选项（含 disabled）都写进 JSONL，后续 snapshot_schema 的 `allowed_options[].enabled` 直接来自这里。加载期已保证 enabled 数 ≥ 2。

### 9.6 确定性

- `hashrng(seed, round, purpose) = int(sha256(f"{seed}:{round}:{purpose}").hexdigest()[:16], 16) / 2**64`。无状态，回滚安全，不需要把 RNG 状态存进状态。
- seed 来自 `engine.seed`，可被 CLI `--seed` 覆盖。
- 其余环节都是纯函数，同一 seed + 同一配置 → 输出字节级一致。

---

## 10. auto_agent（M2）

### 10.1 输入

当回合只读视图（S2/S3 之后、S7 之前）、选中事件的 enabled 选项、Config。auto_agent 不读 disabled 选项，不读兜底 tag。

### 10.2 船长决策风格 → OCEAN 映射

`captain_ocean_override` 为 null 时，按 `captain_style_to_ocean` 线性映射并裁剪到 [0,1]：`v_d = clip(bias_d + Σ_k w_{d,k} × style_k)`。

| 维度 | 公式（U 功利主义、R 风险规避、D 权力距离、P 专业尊重、S 沟通柔和度） | 代入 C 值 U .80 / R .65 / D .55 / P .35 / S .40 | 理由 |
|---|---|---|---|
| agreeableness | 0.5 − 0.5U + 0.3S + 0.2P | 0.29 | 功利主义越高越愿意牺牲船员情绪（A 表低 A）；说话柔和、尊重专业让他少一点冷硬 |
| conscientiousness | 0.5U + 0.5R | 0.725 | 功利主义看重任务和船体存续，风险规避看重长期风险，二者都对应 A 表的高 C |
| neuroticism | 1.0R | 0.65 | A 表：高 N = 规避高风险、保守稳妥，正是风险规避的定义 |
| openness | 0.5 + 0.5P − 0.5D | 0.40 | 专业尊重让他愿意采纳船员的非标准方案（高 O）；权力距离大意味着固守流程、命令式管理（A 表低 O） |
| extraversion | 0.6 − 0.6D + 0.4S | 0.43 | 权力距离大偏远程下令（A 表低 E）；柔和沟通偏当面交流 |

每个维度 |权重| 之和 ≤ 1 且 bias 落在可行范围内，所以风格值在 [0,1] 时结果天然在 [0,1]；裁剪只是保险。专业尊重（P）同时进入 agreeableness 和 openness，是任务要求的“开放性和宜人性的组合”。poll_weight、preset_weight 不进映射（本轮无投票）。

params 写法：

```yaml
captain_style_to_ocean:
  openness:          {bias: 0.5, weights: {professional_deference: 0.5, authority_distance: -0.5}}
  conscientiousness: {bias: 0.0, weights: {utilitarianism: 0.5, risk_aversion: 0.5}}
  extraversion:      {bias: 0.6, weights: {authority_distance: -0.6, communication_softness: 0.4}}
  agreeableness:     {bias: 0.5, weights: {utilitarianism: -0.5, communication_softness: 0.3, professional_deference: 0.2}}
  neuroticism:       {bias: 0.0, weights: {risk_aversion: 1.0}}
```

加载校验：5 个维度齐全；weights 的 key 只能是 `captain_decision_style` 中除 poll_weight、preset_weight 外的 5 个风格键。

### 10.3 打分公式

对每个 enabled 选项 o（tag t，bundle b = TagResolver.resolve(o)）：

```
score(o) = base_score
  + Σ_{s ∈ t.semantic_tags} [ M_d × a + P_d × (1 − a) ]            # d = map[s].dim；a = v_d（high）或 1 − v_d（low）
  + affinity_weight       × Σ_{(src,tgt,δ) ∈ b.affinity} δ × (aff[src][tgt] + aff[tgt][src]) / 200
  + stress_urgency_weight × Σ_{c} (−Δ_c) × stress_c / 100          # Δ_c = b 中 c 的 stress 之和
  + hull_emergency_weight × (−risk_value[t.risk_level]) × (100 − hull_health)
  + emotional_underlay_weight × Σ_{c ∈ 相关船员} Σ_{m ∈ active(c), m.tag_list ∩ b.cues ≠ ∅} m.emotion_valence × m.current_strength × 100
```

- `M_d` = `ocean_scoring_weights.<d>_match_bonus`，`P_d` = `<d>_mismatch_penalty`（负数，直接相加）。高极性时这一项就是文档 A 的 `match_bonus × v + mismatch_penalty × (1 − v)`；低极性把对齐度翻转，保证“低 OCEAN 船长强烈排斥相反方向选项”的原意对两种极性都成立。
- 亲和项：改善双方都看重的关系加分更多，损害它扣分更多（“双向亲和加权”）。
- 压力紧急度项：缓解高压船员加分，给高压船员加压扣分。
- 船体项：`risk_value` = low 0、normal 0.25、medium 0.5、high 0.75、critical 1.0。M1/M2 船体恒为 100，这一项恒为 0（P16）。
- 情绪底色项：选项会戳到相关船员的负面记忆就扣分，唤起正面记忆就加分。“相关船员”的定义同 §7.3。
- 平分：按 option_id 顺序取第一个。
- 每个选项的 `ScoreBreakdown` 都写进 JSONL。

默认船长对各 semantic key 的 OCEAN 贡献（测试用公式断言，下表供人工核对）：

| 维度 / 极性 | a | 贡献 |
|---|---|---|
| A high（comfort、soft_approach） | 0.29 | 8×0.29 − 6×0.71 = −1.94 |
| A low（authority_command、override_judgement、confrontation、tension） | 0.71 | 8×0.71 − 6×0.29 = 3.94 |
| C high（task_priority、long_term_safety） | 0.725 | 7×0.725 − 5×0.275 = 3.70 |
| C low（breakdown、authority_failure、short_term_gain） | 0.275 | 7×0.275 − 5×0.725 = −1.70 |
| N high（safe_conservative） | 0.65 | 6×0.65 − 4×0.35 = 2.50 |
| N low（high_risk） | 0.35 | 6×0.35 − 4×0.65 = −0.50 |
| O high（human_touch、unconventional） | 0.40 | 5×0.40 − 3×0.60 = 0.20 |
| O low（protocol_bound） | 0.60 | 5×0.60 − 3×0.40 = 1.80 |
| E high（shared_burden、collaborative） | 0.43 | 4×0.43 − 2×0.57 = 0.58 |
| E low（delegate_duty） | 0.57 | 4×0.57 − 2×0.43 = 1.42 |

可以看出默认船长偏功利、偏命令式，安抚类选项要靠压力紧急度和亲和项才能胜出，这符合文档 C“船长无情、功利风格”的定位。

---

## 11. 导出与 CLI

### 11.1 CSV（每回合一行，round 1..N，列顺序固定）

```
round,
stress_zhou_shenxing, stress_lin_zhiwan, stress_su_yan, stress_a_li, stress_chen_mo, stress_lu_ye,
memory_strongest_zhou_shenxing, memory_strongest_lin_zhiwan, memory_strongest_su_yan, memory_strongest_a_li, memory_strongest_chen_mo, memory_strongest_lu_ye,
affinity_<src>__<dst> × 30（src 按 crew_order 外层循环，dst 按 crew_order 内层循环，跳过 src == dst）,
event_triggered, event_type, chosen_option, causal_tag
```

- 共 1 + 6 + 6 + 30 + 4 = 47 列。表头由 `export.csv_columns(crew_order)` 生成，测试里写死完整的 47 个列名逐一比对。
- 亲和列名用双下划线分隔，因为 id 本身含下划线，例如 `affinity_zhou_shenxing__lin_zhiwan`。
- 数值格式：`f"{x:.{export.csv_float_decimals}f}"`（默认 4 位）；`memory_strongest_*` 没有 active 记忆时为 `0.0000`。
- `event_triggered` 为 `1` / `0`（便于 pandas 直接求和）；`event_type` 为事件 id；`chosen_option` 为 A~D；无事件时后三列为空串。
- 编码 UTF-8（无 BOM），`newline=""`。

### 11.2 JSONL（每回合一行，供调试、M3 快照和前端对接）

```json
{"round": 12, "milestone": 2,
 "crew": {"zhou_shenxing": {"stress": 71.2, "latent_tension": 15.0, "room_id": "cabin_zhou", "activity_intent": null,
          "strongest_memory": {"event_id": "AUTHORITY_MISTAKE", "strength": 0.78}, "emotional_underlay": ["不信任外行干预、抵触强制停工指令"]}},
 "event": {"event_id": "EVT_ENGINE_OVERLOAD", "kind": "major", "title": "...", "location": "engine_control",
           "actors": ["..."], "trigger_reason": "...",
           "options": [{"option_id": "A", "causal_tag": "...", "enabled": true, "skeleton_text": "...", "requires_reason": null,
                        "score": 4.47, "score_breakdown": {"ocean": 0, "affinity": 0, "stress_urgency": 0, "hull": 0, "emotional_underlay": 0}}],
           "chosen_option": "A", "causal_tag": "TAG_ZHOU_CONTINUE_REPAIR"},
 "suppressed_events": [{"event_id": "...", "reason": "..."}],
 "effects": {"stress": [{"crew": "...", "cause": "...", "delta": -30, "before": 71.2, "after": 41.2}],
             "affinity": [{"source": "...", "target": "...", "delta": -5, "before": 55, "after": 50}],
             "memory_created": ["m12_0"], "memory_cued": [], "memory_repressed": [], "memory_reactivated": []},
 "previous_round_context": {"last_narrative_summary": "...", "last_decision": "A:TAG_...", "last_affinity_change": {}}}
```

无事件时 `event` 为 null。回滚时写 `{"round": r, "rolled_back": true, "error": "<异常类型>: <消息>"}`。

### 11.3 控制台

每回合一行：`round 12 | zhou 71.2 lin 40.3 su 52.0 ali 22.1 chen 33.0 lu 50.9 | EVT_ENGINE_OVERLOAD → A TAG_ZHOU_CONTINUE_REPAIR`（无事件时省略箭头段）。人名缩写取 `characters.<id>.short`。

### 11.4 CLI（`python -m redship_engine`）

| 参数 | 说明 |
|---|---|
| `--fast-forward N` | 仿真模式：不 sleep、无 LLM、无渲染，连跑 N 回合，写 CSV + JSONL |
| `--rounds N` | 正常模式的回合上限（不给就一直跑，Ctrl+C 结束）；正常模式每回合 sleep `engine.tick_interval_seconds` |
| `--milestone {1,2}` | 覆盖 `engine.milestone` |
| `--seed S` | 覆盖 `engine.seed` |
| `--out-dir DIR` | 输出目录，默认 `out`（相对 cwd）；文件名取 `export.csv_filename`（simulation_out.csv）、`export.jsonl_filename`（simulation_log.jsonl） |
| `--params / --init-state / --tag-catalog / --events PATH` | 覆盖默认数据文件 |
| `--load-state PATH` / `--save-state PATH` | 从 JSON 状态继续 / 结束时存盘 |

退出码：0 正常；1 配置错误（ConfigError，打印出错文件、键路径）；2 回合回滚（TickRolledBack）。正常模式与 fast-forward 共用同一个 `RuleEngine.tick()`，区别只在节奏和输出。

---

## 12. 为里程碑 3 与前端（`src/api/ws.ts`）预留

### 12.1 占位字段

- `CrewState.room_id`：取值为 `params.world.room_ids`（与 `xingbo_v4_decks.md`、`ship.config.ts` 一致的 23 个：engine_control、workshop、hydro、security、armory、dome、nav、bridge、core、logistics、medbay、counsel、galley、mess、cabin_zhou、cabin_lu、cabin_lin、washroom、cabin_ali、cabin_su、cabin_chen、escape_bay、vault）或 null。init_state 设为各自居住舱；M1/M2 不改。
- `CrewState.activity_intent`：`params.world.activity_intents` = `[work, rest, social, patrol, treat, event]` 或 null；M1/M2 恒为 null。M3 由规则引擎按当回合事件写入（例如事件 actors 写 `event`，并把 room_id 设为事件 location），前端 SimDriver 据此调度走位。
- `events.yaml` 的 `location`、`actors`：M3 / 前端导演镜头直接使用。
- `characters.<id>.home_rooms`、`cabin`：与 `crew.config.ts` 的 homeRooms、CABIN_OF 一致，给 M3 的意图 → 房间解析用。
- `params.snapshot_required_fields`、`characters.<id>` 的画像字段、`vote` 段：原样保留，M1/M2 不读。

### 12.2 M3 对接方式（本轮不实现，只约束现在的接口）

- `snapshot_builder(view, round_record, cfg) -> dict`：只读 `StateView` 和 RoundRecord，产出文档 B 的 snapshot_schema（previous_round_context 已经在状态里，allowed_options 已经在 RoundRecord 里，emotional_underlay 已经有提取函数）。
- `narrative/` 包只能 import `state_store.StateView`、`config`、`tags.TagValidator.normalize`；`test_architecture.py` 现在就把“除 rule_engine / state_store 外不得出现 StateWriter”写死，M3 新包自动受约束。
- WS `/ws/live` 的 `tick` 消息由 JSONL 记录映射到 `src/types.ts` 的 WorldState：stress 同为 0~100 直接对应；OCEAN 乘 100 对应前端展示制；room_id 对应 `Character.room`，但 `src/types.ts` 的 RoomId 还是旧的 5 个房间，M3 前需要先把它换成 `ship.config.ts` 的 RoomId（P20）；activity_intent → activityState 的映射在 M3 设计里定。

---

## 13. 配置文件完整规格

### 13.1 params.yaml

```yaml
version: "be-m12-1"

engine:
  milestone: 2
  seed: 20260501
  tick_interval_seconds: 60          # B：tick_interval_seconds

crew_order: [zhou_shenxing, lin_zhiwan, su_yan, a_li, chen_mo, lu_ye]

ranges:                              # C 第五部分
  stress: [0, 100]
  latent_tension: [0, 100]
  affinity: [0, 100]
  memory_strength: [0.0, 1.0]
  emotion_valence: [-1.0, 1.0]

stress:
  thresholds: {danger: 70, high_risk: 85}                  # B 2.3；C token_trigger.stress_threshold 合并到 danger
  bands: {calm: 0, elevated: 30, high: 60, critical: 80}   # C stress_thresholds，改为下界（左闭右开）

stress_dynamics:                     # §6.2
  base_decay_per_tick: 1.5
  recovery_ratio: 0.06
  latent_tension_factor: 0.2
  work_inc: {zhou_shenxing: 4.0, lin_zhiwan: 3.0, su_yan: 2.5, a_li: 2.0, chen_mo: 2.5, lu_ye: 2.0}

latent_tension_dynamics:             # §6.4（M2）
  gain_per_critical_tick: 0.2
  recover_per_calm_tick: 0.1

stress_deltas:                       # C 第二部分 / 第八部分原值，正数写成无符号数
  zhou_shenxing:
    triggers: {plan_overruled_by_authority: 25, hazard_ignored: 30, forced_stop_repair: 28, forced_rest: 18, expertise_questioned: 22}
    relief:   {fault_cleared: -30, work_recognized: -15, silent_companionship: -12}
  lin_zhiwan:
    triggers: {witness_overexertion: 22, care_rejected: 18, unable_stop_self_sacrifice: 20, casualty_risk_unintervenable: 30}
    relief:   {other_stress_down: -18, kindness_accepted: -15, cared_back: -22}
  su_yan:
    triggers: {route_failure_or_deviation: 28, mothership_mentioned: 20, calculation_challenged: 18, forced_group_spotlight: 12, data_loss: 25}
    relief:   {calculation_validated: -22, quiet_solo_work: -12, guilt_absolved_by_other: -25}
  a_li:
    triggers: {crop_loss: 26, resource_cut_hydro: 22, sacrifice_proposed: 24, crew_conflict_witnessed: 12, power_diverted_from_hydro: 18}
    relief:   {harvest_success: -25, shared_meal: -15, help_accepted: -12}
  chen_mo:
    triggers: {stock_critical: 26, ration_overruled: 22, waste_witnessed: 15, supply_loss_event: 24, zhou_overexertion: 14}
    relief:   {inventory_balanced: -20, quiet_with_zhou: -15, supply_found: -28}
  lu_ye:
    triggers: {separation_mentioned: 26, order_breach: 20, sealed_zone_open_request: 24, armory_access_dispute: 18, zhou_cold_shoulder: 15}
    relief:   {crisis_resolved_by_protocol: -22, night_watch_completed: -10, forgiven_by_zhou: -35}

affinity:
  moods: {hostile: 0, estranged: 25, calm: 40, trust: 60, deep_trust: 80}   # B 五档，左闭右开下界
  mood_labels: {hostile: 敌对, estranged: 疏离, calm: 平静, trust: 信赖, deep_trust: 深度信任}
  update_range: {positive: [3, 8], negative: [-15, -5]}                    # C affinity_update（负区间按升序写）
  trust_profiles:                                                          # C professional_trust / emotional_care / 8.7
    zhou_shenxing: {gain: 10, loss: -20}
    lin_zhiwan:    {gain: 8,  loss: -12}
    su_yan:        {gain: 8,  loss: -15}
    a_li:          {gain: 10, loss: -10}
    chen_mo:       {gain: 6,  loss: -12}
    lu_ye:         {gain: 6,  loss: -18}

memory:
  base_decay_per_tick: 0.08          # A/B 公式的 memory_base_decay_per_tick，数值取 C memory_decay.normal
  ocean_n_damping: 0.6               # B
  trauma_decay: {zhou_shenxing: 0.01, lin_zhiwan: 0.02, su_yan: 0.01, a_li: 0.02, chen_mo: 0.015, lu_ye: 0.005}   # C
  weight_threshold: 0.7              # C token_trigger.memory_weight_threshold
  cue_boost: 0.15
  reactivation_strength: 0.3
  max_active_per_crew: 12

events:
  max_quiet_rounds: 3                # B
  max_events_per_round: 1
  cooldown_rounds: {major: 6, micro: 2}
  affinity_window_rounds: 5
  affinity_shift_threshold: 8
  memory_window_rounds: 8
  memory_accumulation_count: 2

captain_decision_style:              # C 第五部分
  utilitarianism: 0.80
  risk_aversion: 0.65
  authority_distance: 0.55
  professional_deference: 0.35
  communication_softness: 0.40
  poll_weight: 0.70                  # reserved（弹幕投票）
  preset_weight: 0.30                # reserved

captain_style_to_ocean: {...}        # §10.2 原文
captain_ocean_override: null         # 可填 B 的 {openness: 0.5, conscientiousness: 0.6, extraversion: 0.4, agreeableness: 0.4, neuroticism: 0.3}

ocean_scoring_weights:               # B 原值
  agreeableness_match_bonus: 8.0
  agreeableness_mismatch_penalty: -6.0
  conscientiousness_match_bonus: 7.0
  conscientiousness_mismatch_penalty: -5.0
  neuroticism_match_bonus: 6.0
  neuroticism_mismatch_penalty: -4.0
  openness_match_bonus: 5.0
  openness_mismatch_penalty: -3.0
  extraversion_match_bonus: 4.0
  extraversion_mismatch_penalty: -2.0

auto_agent_base_weights:             # B 原值，pressure_urgency_weight 改名
  base_score: 0.0
  affinity_weight: 0.30
  stress_urgency_weight: 0.25
  hull_emergency_weight: 0.15
  emotional_underlay_weight: 0.05

risk_level_values: {low: 0.0, normal: 0.25, medium: 0.5, high: 0.75, critical: 1.0}

semantic_tag_to_ocean:               # §8.6，19 个 key
  comfort:            {dim: agreeableness, polarity: high}
  soft_approach:      {dim: agreeableness, polarity: high}
  authority_command:  {dim: agreeableness, polarity: low}
  override_judgement: {dim: agreeableness, polarity: low}
  confrontation:      {dim: agreeableness, polarity: low}
  tension:            {dim: agreeableness, polarity: low}
  task_priority:      {dim: conscientiousness, polarity: high}
  long_term_safety:   {dim: conscientiousness, polarity: high}
  breakdown:          {dim: conscientiousness, polarity: low}
  authority_failure:  {dim: conscientiousness, polarity: low}
  short_term_gain:    {dim: conscientiousness, polarity: low}
  safe_conservative:  {dim: neuroticism, polarity: high}
  high_risk:          {dim: neuroticism, polarity: low}
  human_touch:        {dim: openness, polarity: high}
  unconventional:     {dim: openness, polarity: high}
  protocol_bound:     {dim: openness, polarity: low}
  shared_burden:      {dim: extraversion, polarity: high}
  collaborative:      {dim: extraversion, polarity: high}
  delegate_duty:      {dim: extraversion, polarity: low}

tag_validator:
  similarity_threshold: 0.85         # B
  ambiguity_delta: 0.05              # B
  critical_keywords: [KILL, DEATH, DIE, SUICIDE, DESTROY, EJECT, DELETE, OVERRIDE_STATE, SET_]

vote:                                # B，reserved
  preview_seconds: 10
  window_seconds: 25
  buffer_after_close: 2
  min_valid_count: 3

context_templates:                   # §6.5
  event_summary: "{title}：{skeleton_text}"
  quiet_summary: "第{round}回合：船上无事。"
  decision: "{option_id}:{causal_tag}"

export:
  csv_filename: simulation_out.csv
  jsonl_filename: simulation_log.jsonl
  csv_float_decimals: 4

world:
  room_ids: [engine_control, workshop, hydro, security, armory, dome, nav, bridge,
             core, logistics, medbay, counsel, galley, mess,
             cabin_zhou, cabin_lu, cabin_lin, washroom, cabin_ali, cabin_su, cabin_chen, escape_bay, vault]
  activity_intents: [work, rest, social, patrol, treat, event]

snapshot_required_fields: [character_id, character_brief, speech_style, core_belief, ocean, current_stress,
                           latent_tension, affinity_to_target, active_memory_tags, token_anchor, forbidden_voice]   # C 第六部分，M3

characters:                          # C 第二部分 + 8.7；6 人同构
  zhou_shenxing:
    name: 周慎行
    short: 老周
    role: 总运维工程师
    age: 54
    ocean: {openness: 0.30, conscientiousness: 0.95, extraversion: 0.20, agreeableness: 0.45, neuroticism: 0.30}
    core_belief: 机器不倒，灯火不灭，人类余脉就不算断绝。
    character_brief: 把舰船当最后家人的老工程师，寡言、固执、以修复对抗丧失。
    speech_style: 短句极简、无情绪修饰、少解释、只讲事实结果、沉默大于言语。
    token_anchor: 压力波动或内心动摇时，无意识摩挲女儿留下的合金扳手。
    forbidden_voice: [多话, 情绪化倾诉, 主动示弱, 轻易认同外行指令]
    cabin: cabin_zhou
    home_rooms: [engine_control, workshop, core]
  # lin_zhiwan（short 林知晚；cabin_lin；home_rooms [medbay, counsel]）
  # su_yan（short 苏砚；cabin_su；home_rooms [nav, bridge, dome]）
  # a_li（short 阿荔；cabin_ali；home_rooms [hydro]）
  # chen_mo（short 陈默；cabin_chen；home_rooms [logistics]）
  # lu_ye（short 陆野；cabin_lu；home_rooms [security, armory]）
  # 其余字段逐字取自 C：lin 取 C 第二部分与 params 合并版，su / a_li / chen / lu 取 8.7
```

`params_schema.json` 约束：上面每个段都必填、`additionalProperties: false`；`crew_order` 必须恰好是 6 个 id；按人分的表（work_inc、stress_deltas、trust_profiles、trauma_decay、characters）的 key 集合必须等于 crew_order；数值类型和区间逐项限定（例如 `recovery_ratio ∈ (0,1)`、各 ocean 值 ∈ [0,1]、`max_quiet_rounds ≥ 1`）。

### 13.2 init_state.yaml

```yaml
round: 0
hull: {health: 100}
crew:                                # C 8.5
  zhou_shenxing: {stress: 0, latent_tension: 15, room_id: cabin_zhou, activity_intent: null}
  lin_zhiwan:    {stress: 0, latent_tension: 12, room_id: cabin_lin,  activity_intent: null}
  su_yan:        {stress: 0, latent_tension: 18, room_id: cabin_su,   activity_intent: null}
  a_li:          {stress: 0, latent_tension: 8,  room_id: cabin_ali,  activity_intent: null}
  chen_mo:       {stress: 0, latent_tension: 10, room_id: cabin_chen, activity_intent: null}
  lu_ye:         {stress: 0, latent_tension: 20, room_id: cabin_lu,   activity_intent: null}
affinity:                            # C 8.6，行对列
  zhou_shenxing: {lin_zhiwan: 50, su_yan: 42, a_li: 50, chen_mo: 72, lu_ye: 38}
  lin_zhiwan:    {zhou_shenxing: 55, su_yan: 60, a_li: 62, chen_mo: 52, lu_ye: 56}
  su_yan:        {zhou_shenxing: 50, lin_zhiwan: 58, a_li: 48, chen_mo: 46, lu_ye: 45}
  a_li:          {zhou_shenxing: 60, lin_zhiwan: 65, su_yan: 55, chen_mo: 50, lu_ye: 52}
  chen_mo:       {zhou_shenxing: 75, lin_zhiwan: 52, su_yan: 45, a_li: 46, lu_ye: 50}
  lu_ye:         {zhou_shenxing: 48, lin_zhiwan: 55, su_yan: 47, a_li: 50, chen_mo: 52}
captain_projection:
  to_captain:   {zhou_shenxing: 45, lin_zhiwan: 50, su_yan: 50, a_li: 55, chen_mo: 50, lu_ye: 60}   # C 8.6 船长列
  from_captain: {zhou_shenxing: 50, lin_zhiwan: 50, su_yan: 50, a_li: 50, chen_mo: 50, lu_ye: 50}   # C 3.2 + 本设计补全（P7）
initial_memories:                    # C 4.1 / 4.2 / 8.1~8.4；emotion_valence 为本设计补值（P11）
  - {holder: zhou_shenxing, tag: AUTHORITY_MISTAKE, weight: 0.85, trauma: true,  decay_rate: 0.01,  emotion_valence: -0.7,  trigger_tags: [authority_order, forced_rest, repair_interrupt], summary: ..., emotion_bias: ...}
  - {holder: lin_zhiwan,    tag: OVERLOAD_CARE,     weight: 0.75, trauma: true,  decay_rate: 0.02,  emotion_valence: -0.6,  trigger_tags: [self_care_neglect, care_rejected, other_overexertion], ...}
  - {holder: su_yan,        tag: ROUTE_GUILT,       weight: 0.90, trauma: true,  decay_rate: 0.01,  emotion_valence: -0.9,  trigger_tags: [route_decision, mothership_signal, calculation_challenged], ...}
  - {holder: su_yan,        tag: HIDDEN_DATACARD,   weight: 0.60, trauma: false, decay_rate: 0.03,  emotion_valence: -0.3,  trigger_tags: [data_audit, xin_core_anomaly], ...}
  - {holder: a_li,          tag: LOST_MENTOR_FARM,  weight: 0.70, trauma: true,  decay_rate: 0.02,  emotion_valence: -0.7,  trigger_tags: [crop_loss, mothership_signal, sacrifice_proposed], ...}
  - {holder: chen_mo,       tag: SUPPLY_COUNTDOWN,  weight: 0.80, trauma: true,  decay_rate: 0.015, emotion_valence: -0.6,  trigger_tags: [stock_audit, ration_decision, supply_loss_event], ...}
  - {holder: lu_ye,         tag: SEPARATION_LEVER,  weight: 0.95, trauma: true,  decay_rate: 0.005, emotion_valence: -0.95, trigger_tags: [separation_mentioned, mothership_signal, sealed_zone_open_request], ...}
  - {holder: lu_ye,         tag: VAULT_SEALED,      weight: 0.65, trauma: true,  decay_rate: 0.02,  emotion_valence: -0.7,  trigger_tags: [seed_vault_event, sealed_zone_open_request], ...}
```

`summary`、`emotion_bias` 逐字取自文档 C 对应条目。加载器把每条转换为 MemoryEntry：`memory_id = "init_<holder>_<tag>"`、`event_id = tag`、`initial_strength = current_strength = weight`、`timestamp = 0`、`source = "initial"`、`last_touched = null`；ocean 从 params.characters 注入；`latent_tension_floor = latent_tension`。`init_state_schema.json` 校验这个 YAML 的结构，转换后的状态再过 `state_schema.json`。

### 13.3 tag_catalog.yaml / events.yaml

字段规格见 §8.1、§9.1，内容逐条照 §8.7、§9.3 录入。

---

## 14. 测试与验收

所有命令都在 `d:\Projects\redship\backend` 下执行。

### 14.1 里程碑 1

| 测试文件 | 覆盖 |
|---|---|
| `tests/test_config.py` | params / init_state 加载并通过 schema；未知键、缺键、按人表 key 集合不等于 crew_order → ConfigError；init_state 的 6 人 stress、latent_tension、30 个亲和值、12 个投影值、8 条初始记忆与文档 C 逐项一致 |
| `tests/test_state_store.py` | save → load 往返相等；schema 拒绝 stress 120；transaction 内抛异常后状态（含 engine 段）不变；二次 issue_writer 报错；视图赋值抛 TypeError；draft 改 ocean / 改投影 / round 跳号 → 提交失败并回滚 |
| `tests/test_tick_m1.py` | 20 回合每人 stress 等于 §6.2 闭式解（容差 1e-9）；亲和、投影、记忆、latent_tension 逐回合不变；round 递增 |
| `tests/test_export.py` | 表头 47 列逐一等于写死的列表；行数 = N；事件列为 `0`、空串；浮点 4 位小数 |
| `tests/test_cli.py` | 子进程运行 `python -m redship_engine --fast-forward 20 --milestone 1 --out-dir <tmp>`：退出码 0，CSV、JSONL 存在且行数为 20；坏 params → 退出码 1 |
| `tests/test_architecture.py` | ast 扫描：只有 rule_engine.py、state_store.py 引用 StateWriter / issue_writer；模块级没有可变全局状态（不允许模块级 list / dict / set 赋值，常量 tuple / frozenset 除外） |

M1 验收命令：
- `.\.venv\Scripts\python.exe -m pytest -q` 全部通过。
- `.\.venv\Scripts\python.exe -m redship_engine --fast-forward 20 --milestone 1 --out-dir out\m1` 退出码 0，控制台打印 20 行，`out\m1\simulation_out.csv` 20 行 47 列，老周 stress 第 20 回合约 65.07。

### 14.2 里程碑 2

| 测试文件 | 覆盖 |
|---|---|
| `tests/test_tags.py` | catalog 加载：≥ 18 个行为 tag + 2 个兜底；§8.2 每条规则各一个反例（未知 semantic key、captain 目标、越界 delta、未知 cause、多余字段、兜底带效果、死 tag）；6 人在 stress_delta 中各出现 ≥ 4 次；19 个 semantic key 全被使用；resolve 出的数值等于 params.stress_deltas；normalize 的 exact / fuzzy / 歧义 → unknown / 关键词 → critical 四种路径 |
| `tests/test_memory.py` | 初始记忆按条目 decay_rate 线性下降；新建普通记忆的 decay = 0.08 × (1 − N × 0.6)；新建创伤记忆用 trauma_decay；强度 ≤ 0 移入 repressed；cue 强化封顶 1.0；repressed 被 cue 重新激活为 0.3；本回合新建的不衰减；重复 create 只刷新；超出容量淘汰最弱非创伤记忆；underlay、strongest、accumulation 的结果 |
| `tests/test_events.py` | events.yaml 加载：≥ 10 major、每个 2~4 选项、≥ 2 个无条件选项；DSL 每种节点的真 / 假用例；冷却；多候选按 priority 合并且其余进 suppressed；保底微事件在连续 3 回合无事件后的第 4 回合出现；ENGINE_OVERLOAD 的 D 在老周对林知晚 < 40 时 disabled；events.yaml 出现数值效果字段 → 加载失败 |
| `tests/test_auto_agent.py` | 默认船长 OCEAN = (O 0.40, C 0.725, E 0.43, A 0.29, N 0.65)（容差 1e-9）；§10.3 每一项各有构造用例；平分取首个；`captain_ocean_override` 生效；disabled 选项不参与 |
| `tests/test_tick_m2.py` | 故障注入（monkeypatch TagResolver.resolve、memory_system.decay 抛异常）→ TickRolledBack，状态与前一回合完全相同；同 seed 两次 50 回合 CSV 字节一致；不同 seed 至少微事件序列不同；50 回合结构性验收（下列 6 条） |

M2 结构性验收（默认 params、默认 seed、50 回合）：
1. 不存在连续超过 `max_quiet_rounds`（3）回合的无事件区间。
2. 至少触发 1 次 major 事件，且至少 3 种不同的 causal_tag 被选中。
3. 未被 cue 命中的回合里，每条 active 初始记忆的强度下降量恰为其 decay_rate；降到 0 的记忆进入 repressed；至少出现 1 条运行期新建记忆。
4. 至少 3 个有向亲和对的值与初值不同（亲和随决策漂移）。
5. 所有值始终在值域内，所有回合提交成功。
6. CSV 的 memory_strongest 列和 stress 列不是常数列。

如果第 1~4 条在默认参数下不满足，只允许调 `params.yaml`（例如 `stress_dynamics`、`events.*`），不允许改公式或在代码里写特例；调参结论写进实现记录（这正是文档 B 第 9 节的调参流程）。

M2 验收命令：
- `.\.venv\Scripts\python.exe -m pytest -q` 全部通过（M1 测试作为回归一并通过）。
- `.\.venv\Scripts\python.exe -m redship_engine --fast-forward 50 --out-dir out\m2` 退出码 0。
- `.\.venv\Scripts\python.exe -m redship_engine --fast-forward 20 --milestone 1 --out-dir out\m1` 仍与 M1 结果一致。

---

## 15. 实现顺序建议（给计划步骤参考）

1. M1：`pytest.ini` + `config.py`（params / init_state + schema）→ `state_store.py` → `stress_model.py` + `rule_engine.py`（M1 阶段）→ `export.py` + `cli.py` → M1 测试与验收。
2. M2：`tags.py` + `tag_catalog.yaml` → `memory_system.py` → `conditions.py` + `event_trigger.py` + `events.yaml` → `auto_agent.py` → rule_engine M2 阶段接线 + latent_tension → M2 测试、50 回合验收、必要时调参。

每一步结束时 `pytest -q` 都应通过。

---

## 16. 文档问题（docs 只读，这里只记录）

| # | 位置 | 问题 | 本设计的处理 |
|---|---|---|---|
| P1 | A、B 全文 | 角色仍是 engineer / medic / captain，压力叫 pressure，与 C 的 6 人 id、stress 命名不一致 | R1、R2 |
| P2 | B tag_catalog `TAG_ENGINEER_FORCE_REST` | semantic_tags 里的 `soften_risk` 不在 semantic_tag_to_ocean 映射表中，按 A 的规则无法打分 | 换成新增 key `safe_conservative` |
| P3 | A / B semantic_tag_to_ocean | 只给维度不给方向。`comfort` 和 `authority_command` 都映射到 agreeableness，但含义相反，打分公式里的“匹配 / 相反维度”无从判断 | 映射加 polarity（§8.6） |
| P4 | B state_schema | 声明 draft-07 却使用 `$defs`（draft-07 应为 `definitions`）；缺 latent_tension；记忆池是全局的却没有 holder 字段 | 改用 2020-12，补字段（§5.2） |
| P5 | B params `memory_base_decay_per_tick: 0.8` | 与 C `memory_decay.normal: 0.08` 差 10 倍；B 没定义记忆强度尺度，C 的 weight 是 0~1。0.8 在 0~1 尺度下一回合就清空 | 取 0.08（R13） |
| P6 | A 里程碑 1 验收 | “亲和保持静态 50.0”与 C 8.6 矩阵冲突 | 静态取 C 初值（R6） |
| P7 | C 8.6 | 6 人矩阵只有“船长（投影）”列，没有船长→船员的行；3.2 只给了老周、林知晚两人的 50 | 船长→船员全补 50 |
| P8 | B tag_catalog vs C 8.6 第 7 条 / 第七部分第 4 条 | B 的 tag 修改 `engineer→captain` 亲和，C 规定船长亲和不参与演化 | 禁止 captain 亲和效果（R7） |
| P9 | B params 亲和步长；B `TAG_MEDIC_ACCOMPANY_SHIFT` | ±2、+1、+2 落在 C 的 [3,8] / [−15,−5] 之外 | 删步长，按 §8.4 校验 |
| P10 | C 第五部分 `affinity_update.negative: [-5, -15]` | 区间上下界写反 | params 写成 [-15, -5] |
| P11 | C 初始记忆 | 没有 emotion_valence、timestamp、event_id（B 的必填项） | event_id ← tag，timestamp 0，valence 由本设计补值（§13.2） |
| P12 | C stress_thresholds | `[0,29]`、`[30,59]` 这类整数闭区间对浮点值有空隙（如 29.5 不属于任何档）；另外“高压 60”与 B 的“危险 70”是两套阈值 | 改为下界表；两套都保留：bands 用于分档，thresholds 用于触发 |
| P13 | B 2.2 心境五档 | 0~25 与 25~40 等边界重叠 | 改为左闭右开下界表 |
| P14 | C 8.1~8.4 初始记忆 vs C 8.7 memory_decay.trauma | 陆野 `VAULT_SEALED` 是创伤记忆，条目上 decay_rate 0.02，但陆野的创伤衰减率是 0.005；苏砚 `HIDDEN_DATACARD` 非创伤 0.03，与公式值 0.048 不同 | 初始记忆用条目值（最具体），运行期新建记忆用表值 / 公式（R14） |
| P15 | C 第五部分与 8.7 | 信任损益的键名不统一：`professional_trust`、`emotional_care`、`emotional_or_professional_trust` | 合并为 `affinity.trust_profiles` |
| P16 | B state / 打分公式 | 有 hull.health 和 hull_emergency_weight，但没有任何改船体的机制；A 又规定只有三个字段能改状态 | M1/M2 船体恒为 100，船体项恒为 0；船体演化留给后续设计 |
| P17 | C 第五部分 `token_trigger.stress_threshold: 70` | 与 B 的危险阈值 70 重复，两处来源容易改漏一处 | 合并到 `stress.thresholds.danger` |
| P18 | B `TAG_COOPERATION_FAILURE`、`TAG_CREW_DEFIANCE` | 三个改状态字段全空（只有 memory_trigger 字符串），选了等于没选 | 重新赋予 C 范围内的效果（T17、T20） |
| P19 | B params `captain_decision_style` vs C 同名块 | 同一个键名，一边是 OCEAN 五维，一边是风格七维 | R21 |
| P20 | 前端 `src/types.ts` | RoomId 仍是旧的 bridge / habitat / mess / reactor / medbay 五个，与 `ship.config.ts`、decks.md 的 23 个 RoomId 不一致；Ocean 是 0~100 展示制 | 后端用新 RoomId；M3 对接前需更新 types.ts（§12.2） |
| P21 | `art/ship/xingbo_v4_decks.md` | 腹部火种库没有给 RoomId，`ship.config.ts` 用的是 `vault` | 采用 `vault` |
| P22 | B 附带的 state_store.py 示例 | 从 cwd 读 params.yaml；只裁剪了 engineer 的下界后又整体裁剪，写法不一致；参数和 2 人结构写死在代码里 | 只作参考，不沿用（R30） |
| P23 | A TagValidator | 给了 `tag_similarity_threshold`、`tag_ambiguity_delta`，没说相似度算法和高危判定规则 | §8.5 定义 |
| P24 | A 里程碑 2 “CSV 增加 memory 字段” vs A 固定 CSV 列 | 固定列里本来就含 memory 列，二者矛盾 | 列集合从 M1 起固定，M1 输出静态初始值 |
| P25 | A “从 2~3 个可用选项”vs B “生成 2~4 个选项” | 数量口径不同 | 每个事件 2~4 个选项、至少 2 个无条件可用 |
