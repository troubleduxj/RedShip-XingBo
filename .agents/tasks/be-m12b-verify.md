# be-m12b 验证记录

所有命令在 `d:\Projects\redship\backend` 下执行（Python 3.12.10，`.venv`）。

## 1. pytest

| 命令 | 结果 |
|---|---|
| `.\.venv\Scripts\python.exe -m pytest -q -o addopts=""` | **335 passed**（约 57 s），退出码 0。be-m12 交付时为 320，第一轮 be-m12b 为 332 |

第二轮（修 be-m12b-review）新增 3 个测试 `tests/test_tune_stats.py`：单调到 100 的亲和对使 (d) 失败；到 100 但中途回落的对不算单调、(d) 通过；陆野 high 以上越限时 (b) 判失败并记入 `exempted`。

新增 12 个测试：
- `test_events.py`：`test_starvation_debt_raises_effective_priority`、`test_starvation_debt_bookkeeping_in_tick`（A1）；`test_misspelled_memory_tag_rejected_at_load[trigger|requires]`、`test_known_memory_tags_load[ROUTE_GUILT|GUILT_SHARED]`（A2，拼错 `ROUTE_GILT` 在加载期报 ConfigError，key_path 指到 `memory_active.memory_tag`）；`test_mothership_signal_on_high_stress_and_vivid_guilt`（新触发分支）
- `test_auto_agent.py`：`test_hull_full_comes_from_ranges`（A3，`ranges.hull = [0,120]` 时船体项按 120 计算；`auto_agent.HULL_FULL` 已删除）
- `test_config.py`：`test_init_hull_must_lie_in_ranges_hull`、`test_milestone_constant_has_one_definition`（A3）
- `test_state_store.py`：`test_state_schema_is_read_once_at_config_load`（A4，把 `config.load_schema` 换成抛异常后，save / load / 提交 / 静态不变量检查仍通过）
- `test_tick_m2.py`：`test_main_story_events_reachable_in_200_rounds`（默认种子 200 回合内三条主线都触发）

随调参修改的既有断言：`test_tick_m1.test_round_20_zhou_matches_design` 65.07 → 59.16；`test_export` 第 20 回合老周 `65.0736` → `59.1578`、第 1 回合控制台行；`test_events` 的阈值原因串（`>= high 60`）和两条合并测试（用 FADED 记忆排除 MOTHERSHIP_SIGNAL 的新分支）。

## 2. fast-forward

| 命令 | 退出码 | 产物 SHA256 |
|---|---|---|
| `... -m redship_engine --fast-forward 20 --milestone 1 --out-dir out\m1` | 0 | CSV `A3E866F3344ECCE59E5FA987E2EE05F23F03A1A08907468F05A1D12EE3AEF2B9`；JSONL `BA84B0CD838A2C2F529FCCC2FC122033A2071B1373059DB725FD0A069FECD97D` |
| `... -m redship_engine --fast-forward 50 --out-dir out\m2` | 0 | CSV `3C27CEAD2CCF2364E69C9FC92053B80E4BFD91D36C69E54C45E58AF74DEA415C`；JSONL `42982F60F13A82EEF73B8E8008215B410D95A4A221CDD29C181C5EABD424FBD2`；控制台 50 行 |
| `... -m redship_engine --fast-forward 200 --out-dir out\m2_200` | 0 | CSV `B08F210DF7DB6C68E0EDF898786D8ECB59C345D3831E5884F19403FBB856F2CA`（201 行含表头）；JSONL `37C44CC05CE650F3A10B662E66BE6BFC1DDE18C8BBE08D4976EB4A93E471B0A3` |

M1 基线变化说明：M1 第 20 回合老周 59.2（原 65.1），原因是 `stress_dynamics.work_inc` 被调整（zhou 4.0→3.5、chen_mo 2.5→3.0、lu_ye 2.0→2.5）。用旧 `work_inc` 的 params 副本跑同一 M1 命令，得到 CSV `F7CACF284B538CAF9ACE8B6640177486264F50513133C847A1B5C636F66A595A`、JSONL `EBA3E6F39BCED9CB63592623753825CF3BCBAE4BFA7877C771C8A5996319ECB8`，与 FEAT-001 基线逐字节一致，即代码改动本身不改变 M1。

默认种子单次运行：50 回合 14 个事件（ENGINE_OVERLOAD 2、MOTHERSHIP_SIGNAL 1、4 种 micro 共 11）；200 回合 60 个事件（ENGINE_OVERLOAD 12、SEPARATION_SHADOW 5、MOTHERSHIP_SIGNAL 3、ROUTE_DOUBT 3、VAULT_DEBATE 1、ARMORY_REQUEST 1、micro 35），最长连续无事件 3，被合并 6 次。

## 3. 调参统计复现

```powershell
.\.venv\Scripts\python.exe tools\tune_stats.py --md out\tune\final.md --json out\tune\final.json
```

第二轮按严格口径重写了 (b)(d) 判定，退出码现为 **3**（(b) 部分达成、(d) 未达成），约 40 s。产物 SHA256：`final.md` `C08582DC0C30A95CCBC41E1558AAE212B378D885E7B1F8770BD88D5F6E961AD1`，`final.json` `3E28EC3AC60CF322743EA65A53503AAE878776FCB4E9B7336B6797E8AAB7DE24`（与第一轮不同只因新增列和判定字段；参数未变，fast-forward 产物哈希与第一轮逐字节相同）。`out\tune\baseline.md` 是调参前（be-m12 参数）的同一统计，`out\tune\r1_starvation.md` 是只加防饿死后的统计。完整表格和过程见 `backend\docs\tuning-report.md`。

关键数字（10 种子 × 200 回合）：

| 指标 | 调参前 | 调参后 |
|---|---|---|
| 每 10 回合事件数 | 8.84 | 3.35 |
| 最长连续无事件 | 3 | 3 |
| 从未触发的事件 | MOTHERSHIP_SIGNAL、SEPARATION_SHADOW | 无 |
| 主线命中种子数 VAULT / MOTHERSHIP / SEPARATION | 10 / 0 / 0 | 9 / 9 / 10 |
| critical 最高 | 阿荔 65.4%、老周 34.3% | 阿荔 3.2%、老周 2.9% |
| high 以上范围 | 0.1%（陈默）~ 82.1%（阿荔） | 14.3%（阿荔）~ 34.5%（苏砚），陆野 51.9% |
| stress = 100 占比最高 | 阿荔 18.2% | 老周 0.1%、阿荔 0.2% |
| 每种子终点在 0/100 的亲和对 | 7~8 | 1~5（全部是单调到达） |
| 每种子从不变化的亲和对 / 单对有升有降 | — | 18~21 / 1（lin→zhou） |
| 陆野信物触发占比 | — | 68.0% |

## 4. 目标结论

| 目标 | 结论 |
|---|---|
| (a) 14 个事件都至少触发一次；3 条主线 ≥ 一半种子 | 达成（LIN_BURNOUT 只在 1 个种子触发 3 次，余量小，见报告风险 1） |
| (b) critical < 15%；high 以上 10%–45%（陆野、苏砚可偏高）；无人长期顶 100 / 归零 | **部分达成**：critical、顶 100 / 归零、五人的 high 以上都在范围内；陆野 high 以上 51.9% 超出 45%。豁免依据是 brief 原文“允许陆野、苏砚偏高”（摘录 `.agents/tasks/be-m12b-brief.md`）。能把陆野压到 45% 以内的只有 `work_inc.lu_ye` 2.8~3.0（探针 44.8% / 44.1%），代价是陆野信物 97~100% 回合触发、母船信号 31 → 65~76 次、阿荔 critical 3.2% → 7~10%，属于用户可见的剧情取舍，未采用。后续方案见报告 §8 任务 2 |
| (c) 每 10 回合 1.5–4 个；连续无事件 ≤ 4 | 达成（3.35；3） |
| (d) 亲和有升有降，不单调滑向两端 | **未达成**：每个种子都有升有降，但都有 1~5 对单调走到 0/100。旧阈值“≤ 6 对”只是比基线 7~8 低一点、没有依据，已删除；新判定是“任一对单调到端点即失败”。探针（micro 冷却 6、major 冷却 20）仍有 1~4 对，原因是这些对只被保底微事件里的正向 tag 写入；需要“亲和向初值回归”新机制，列为报告 §8 任务 1 |

## 5. A 部分修复落点

| # | 修复 | 文件 |
|---|---|---|
| A1 | 防饿死：`effective_priority = priority + events.starvation_priority_boost × 被合并次数`；次数存在状态 `engine.event_suppressed`（schema、存读盘都覆盖），触发后清零 | `event_trigger.py`、`rule_engine.py` S9、`state_store.py`、`state_schema.json`、`params_schema.json`、`params.yaml` |
| A2 | `memory_active.memory_tag` 加载期与“初始记忆 tag ∪ tag_catalog memory_create.memory_tag”交叉校验 | `conditions.known_memory_tags / validate_memory_tags`、`config.load_config` |
| A3 | 船体满值只来自 `params.ranges.hull` 上界（init_state hull.health 须在该区间）；删除 `auto_agent.HULL_FULL`；里程碑常量 `M2` 只在 `config.py` 定义，`rule_engine` 引用 | `auto_agent.py`、`config.py`、`rule_engine.py`、`params_schema.json`、`params.yaml` |
| A4 | `Config.state_validator` 在 `load_config` 时编译一次；`check_static_invariants` 和 `StateStore.load` 复用 | `config.py`、`state_store.py` |

## 6. 其他

- 本工作区（`d:\Projects\redship`）不是 git 仓库（`git status` 报 not a git repository），所以无法按要求提交 commit；所有改动已在磁盘上。
- 只修改了 `backend\` 下文件和 `.agents\tasks\be-m12b-*.md`。调参用的临时脚本 / 配置（`out\tune\search.py` 等）已删除。
- 第二轮改动：`tools/tune_stats.py`（(b) 不再静默豁免、(d) 纳入单调到端点并删除阈值 6、per-seed 表新增“从不变化 / 单对有升有降 / 单调到端点的对”）、`tests/test_tune_stats.py`（新增）、`data/params.yaml`（只加了一行 R9 注释，数值未变）、`docs/tuning-report.md`（§1 口径、§3 R9、§4.5、§6、§7、新增 §8 后续任务）、新增 `.agents/tasks/be-m12b-brief.md`（调参目标原文摘录）。
- 第二轮 fast-forward 复跑（退出码均 0）：M1 20、M2 50（控制台 50 行）、M2 200 的 CSV / JSONL 哈希与第 2 节表格逐字节相同。
