# 《红船·星泊》规则引擎（backend）

Python 规则引擎，里程碑 1（纯数值循环）+ 里程碑 2（记忆、事件、自动决策）。所有状态变更由规则引擎 + tag 表完成，没有 LLM。设计文档：`.agents/tasks/be-m12-design.md`；调参报告：[docs/tuning-report.md](docs/tuning-report.md)。

## 安装

需要 Python 3.12。依赖已精确锁定在 `requirements.txt`（PyYAML 6.0.3、jsonschema 4.26.0、pytest 9.1.1）。

```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

## 运行测试

```powershell
.\.venv\Scripts\python.exe -m pytest -q
```

测试目录由 `pytest.ini` 指定为 `tests/`，约 1 分钟。

## 运行仿真

```powershell
# 里程碑 2（默认）：50 回合，写 out\m2\simulation_out.csv 和 simulation_log.jsonl
.\.venv\Scripts\python.exe -m redship_engine --fast-forward 50 --out-dir out\m2
# 里程碑 1 回归
.\.venv\Scripts\python.exe -m redship_engine --fast-forward 20 --milestone 1 --out-dir out\m1
# 多种子调参统计（不写 CSV）
.\.venv\Scripts\python.exe tools\tune_stats.py --brief
```

| 参数 | 说明 |
|---|---|
| `--fast-forward N` | 仿真模式：不 sleep，连跑 N 回合 |
| `--rounds N` | 正常模式回合上限（每回合 sleep `engine.tick_interval_seconds`；不给就一直跑，Ctrl+C 结束） |
| `--milestone {1,2}` | 覆盖 `engine.milestone`（默认 2） |
| `--seed S` | 覆盖 `engine.seed`（默认 20260501；只影响保底微事件抽取） |
| `--out-dir DIR` | 输出目录，默认 `out`（相对当前目录） |
| `--params / --init-state / --tag-catalog / --events PATH` | 换用其他数据文件 |
| `--load-state PATH` / `--save-state PATH` | 从状态 JSON 续跑 / 结束时存盘 |

退出码：0 正常；1 配置错误（打印文件和键路径）；2 某回合回滚（JSONL 写一条 `rolled_back`）。

输出：CSV 每回合 1 行 47 列（round、6 人 stress、6 人最强记忆强度、30 个有向亲和、事件 4 列）；JSONL 每回合 1 条完整记录（事件、全部选项及得分拆解、被合并的事件、效果明细（M2 含亲和回归）、previous_round_context、信物触发（M2 含 `edge`））；控制台每回合 1 行。同一 seed 两次运行字节一致。

## 模块

| 模块 | 职责 |
|---|---|
| `config.py` | 加载并校验 params / init_state / tag_catalog / events（JSON Schema 2020-12 + 语义校验），产出冻结的 `Config`；state_schema 在这里编译一次并缓存 |
| `state_store.py` | dataclass、JSON 编解码、提交不变量 I1–I7、`StateStore` / 一次性 `StateWriter` / 只读 `StateView`、原子事务与存读盘 |
| `rule_engine.py` | `RuleEngine.tick()`，唯一持有写权限的模块；S0–S12 阶段（含 S7r 亲和回归） |
| `stress_model.py` | 压力自然变化、Delta 叠加与裁剪、latent_tension 演化 |
| `memory_system.py` | 记忆创建 / cue / 衰减 / 容量 / repressed 切换；strongest、emotional_underlay、accumulation、token_trigger |
| `conditions.py` | 事件条件 DSL（stress / affinity / affinity_shift / memory_active / memory_accumulation / all / any / not），加载期校验与求值 |
| `event_trigger.py` | 冷却、候选、按有效优先级合并（含防饿死）、保底微事件、选项可用性 |
| `tags.py` | tag 表加载校验、与事件交叉校验、`TagValidator.normalize`（M3 用）、`TagResolver` |
| `auto_agent.py` | 船长风格 → OCEAN、选项五项打分与选择 |
| `export.py` | CSV / JSONL / 控制台 |
| `hashrng.py` | 无状态确定性随机 `u(seed, round, purpose)` |
| `cli.py` / `__main__.py` | 命令行 |
| `tools/tune_stats.py` | 多种子统计与调参目标判定（不属于引擎包） |

## 数据文件（`redship_engine/data/`）

| 文件 | 内容 |
|---|---|
| `params.yaml` | 全部可调数值：值域、阈值、压力动力学、文档 C 的压力 Delta 和信任损益、亲和回归、记忆、事件（冷却、窗口、防饿死）、船长风格及映射、打分权重、角色画像（M3 用） |
| `init_state.yaml` | Round 0：船体、6 人 stress / latent_tension / 房间、6×6 亲和、船长投影、8 条初始记忆 |
| `tag_catalog.yaml` | 29 个行为 tag + 2 个兜底 tag；唯一描述“行为 → 状态修改”的地方。stress 只写 cause 名，数值查 params |
| `events.yaml` | 10 个 major + 4 个 micro；条件只写阈值名（danger / high / calm…），不写数字 |

`schemas/` 下是对应的 JSON Schema。加载期会拒绝：未知键、越界数值、拼错的 REF / MOOD / crew、未知 causal_tag、死 tag、`memory_active` 中不存在的 memory_tag 等。

### 亲和回归（`affinity.regression_rate` / `affinity.regression_scope`）

| 键 | 默认 | 取值 | 说明 |
|---|---|---|---|
| `affinity.regression_rate` | 0.015 | [0, 1] | 每个 M2 回合 `affinity += (initial − affinity) × rate`，`initial` 取 init_state 的亲和矩阵；0 = 关闭（复现 R10 之前的行为） |
| `affinity.regression_scope` | `all` | `all` / `unwritten` | `all` 回归全部 30 个有向对；`unwritten` 跳过本回合被 tag 写入的对 |

- 回归是 tick 的 S7r 步骤（S7 tag 效果之后、S8 记忆衰减之前），在同一个原子事务里，失败整回合回滚。
- 船长投影 `captain_projection` 不参与回归，也不参与任何演化。
- 里程碑 1 的亲和是静态的：M1 不执行 tag，也不执行回归，`regression_*` 取任何值 M1 输出都不变。
- `affinity_window` / `previous_round_context.last_affinity_change` 只记 tag 造成的变化，不含回归；`affinity_shift` 条件的含义因此不变。
- 回归明细写在 JSONL 的 `effects.affinity_regression`（M2）。
- 选参实验和前后对比见调参报告 3.1 节。

## 文档冲突调和（精简版）

规则：角色数据、值域、阈值、亲和变动区间以文档 C 为准；引擎机制以文档 A / B 为准。完整 30 条见设计文档 §2，文档问题清单见 `.agents/tasks/be-m12b-doc-issues.md`。

| 主题 | A / B | C | 后端采用 |
|---|---|---|---|
| 角色 | engineer / medic / captain，2 人 | 6 人 id | C 的 6 个 id；captain 不是船员 |
| 命名 | pressure | stress | stress |
| 亲和初值 | 静态 50 | 8.6 矩阵 | C 矩阵 |
| 船长亲和 | tag 会改 engineer→captain | 只是投影 | 独立 `captain_projection`，只读，tag 不得引用 captain |
| 亲和变动 | ±2 / ±5 / −10 步长 | [3,8] / [−15,−5]（原文写反）+ 角色损益 | 每个 source 正向 [3, gain]、负向 [loss, −5]，加载期校验 |
| 心境 / 压力分档 | 边界重叠 | 整数闭区间 | 左闭右开下界表；`danger 70` / `high_risk 85` 另作触发阈值 |
| 压力 Delta | tag 里直接写数 | 每人 triggers / relief | tag 只写 `{crew, cause}`，数值查 `params.stress_deltas` |
| 记忆衰减 | base 0.8 | normal 0.08、创伤按人 | base 0.08 × (1 − N × 0.6)；创伤用表值；初始记忆用条目值 |
| semantic_tag | 14 个 key，只有维度 | — | 19 个 key，补极性 high / low |
| 船体 | 有 hull_emergency_weight | 未定义 | 船体恒 100（满值来自 `ranges.hull` 上界），船体项恒 0 |

船长风格 → OCEAN（`captain_style_to_ocean`，U 功利、R 风险规避、D 权力距离、P 专业尊重、S 沟通柔和；C 默认值代入）：

| 维度 | 公式 | 默认结果 |
|---|---|---|
| openness | 0.5 + 0.5P − 0.5D | 0.40 |
| conscientiousness | 0.5U + 0.5R | 0.725 |
| extraversion | 0.6 − 0.6D + 0.4S | 0.43 |
| agreeableness | 0.5 − 0.5U + 0.3S + 0.2P | 0.29 |
| neuroticism | 1.0R | 0.65 |

`captain_ocean_override` 非 null 时直接使用它，跳过映射。`poll_weight` / `preset_weight` 保留给投票，不参与映射。

## 为 M3 预留（本轮不实现）

- 快照：`snapshot_builder(view, round_record, cfg)` 将只读 `StateView` 与 JSONL 记录拼成文档 B 的 snapshot_schema。所需的 previous_round_context、选项（含 enabled / requires_reason）、emotional_underlay、token_trigger 现在都已产出；画像字段在 `params.characters`，必填字段清单在 `params.snapshot_required_fields`。
- 信物输出：M2 记录的 `crew.<id>.token_trigger` 有三个字段 `{triggered, reasons, edge}`。`edge` 为 true 表示本回合由“否”转“是”：上一提交回合未触发、本回合触发；第 1 回合与第 0 回合比较。它由前后两个已提交状态派生，不回写任何状态，`--load-state` 续跑结果不变。用户决定：M3 快照只在 `edge` 为 true 的回合输出信物微动作，避免陆野连续几十回合“握钥匙”。M1 记录没有 `edge` 字段，以保持 M1 基线逐字节不变。
- LLM：放在 `redship_engine/narrative/`，只能拿 `StateView` 和快照 dict。`test_architecture.py` 已限定只有 `rule_engine` / `state_store` 可以出现 `StateWriter`。LLM 输出的标签只能经 `TagValidator.normalize` 归一成 tag id 用于标注，永远不会变成状态修改（`TagResolver` 只接受 events.yaml 生成的选项）。
- 预留字段：`crew.room_id`（23 个 RoomId，与前端 `ship.config.ts` 一致）、`crew.activity_intent`（M1/M2 恒为 null）、事件的 `location` / `actors`、`params.vote`。

### 与前端 `src/api/ws.ts` 的对接（只写约定）

前端连接 `WS /ws/live`（可用 `VITE_WS_URL` 覆盖），接收 `src/types.ts` 中的 `LiveMessage`，连不上会回退到本地 Mock。后端 M3 计划：

- 新增一个 WS 服务进程，正常模式每个 tick 结束后推送：
  - `{type: "tick", payload: WorldState}`：由本回合 `StateView` 映射。stress 0~100 直接对应；OCEAN × 100 对应前端展示制；`room_id` → `Character.room`；`activity_intent` → activityState（映射在 M3 设计里定）。
  - 回合有事件时推 `{type: "event", ...}`（来自 JSONL 的 `event` 段：title、location、actors、options）；决策推 `{type: "decision", ...}`（chosen_option、causal_tag、得分拆解）。
  - 连接建立时先推一次 `{type: "snapshot", payload: WorldState}`。
- 前置条件：`src/types.ts` 的 RoomId 仍是旧的 5 个房间，需要先换成 `ship.config.ts` 的 23 个（文档问题 P20）。
- WS 端点需要加访问控制（至少只监听本机或校验 token），本轮没有实现任何网络服务。
