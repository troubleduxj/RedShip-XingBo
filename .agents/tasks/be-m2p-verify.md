# be-m2p 验证记录

工作目录 `d:\Projects\redship\backend`，Python 3.12.10（`.venv`）。以下命令都由实现者亲自运行，输出摘录如下。backend 目录不是 git 仓库（`git status` 报 not a git repository），所以本轮没有提交。

## 1. 测试

```powershell
.\.venv\Scripts\python.exe -m pytest
```

结果：`360 passed in 81.06s`（基线 335，新增 25 个）。注意 `pytest.ini` 已带 `-q`，再加 `-q` 会把汇总行也省略掉，所以计数用不带 `-q` 的命令。

新增测试：

- `tests/test_affinity_regression.py`（22 个）
  - 回归公式：`test_regression_formula_all_pairs`，rate 0.01 / 0.015 / 0.2 三组；初值上的对不动、不记日志。
  - `unwritten` 变体：`test_unwritten_scope_skips_pairs_written_this_round`。
  - rate 0 等价于关闭：`test_rate_zero_never_regresses`。
  - tick 内顺序：`test_tick_applies_regression_after_tag_effects`，逐回合逐对检查 值 = 回归(tag 结果或上一回合值)，并核对 `effects.affinity_regression` 日志。
  - 窗口不含回归：`test_regression_is_not_counted_in_affinity_window`。
  - 船长投影不回归：`test_captain_projection_does_not_regress`，投影改成 70、rate 0.5 也不动。
  - 原子回滚：`test_regression_failure_rolls_back`，S7r 内部分写入后抛异常，状态不变。
  - M1 不回归：`test_m1_affinity_static_and_no_regression`、`test_m1_output_independent_of_regression_params`，rate 0 和 0.5 / unwritten 的 M1 记录完全相同。
  - 固定种子可复现：`test_fixed_seed_reproducible_with_regression`。
  - schema：`test_regression_params_schema`，6 组 key_path 断言，包括负数、>1、字符串、缺键、非法 scope、缺 scope；`test_regression_rate_bounds_are_inclusive` 检查 0 和 1 可接受。
  - 信物 edge：`test_token_edge_marks_false_to_true_rounds_only`（200 回合逐回合核对）、`test_token_edge_round_one_uses_round_zero_state`。
- `tests/test_tune_stats.py`：原来的 1 个陆野测试替换为 3 个。
  - 陆野越上限 → `user_accepted`，(b) 判达成。
  - 陆野 critical / =100 仍判失败。
  - 苏砚越上限仍判失败。
- `tests/test_memory.py`：`test_initial_memories_use_entry_values_not_runtime_rules`（P14 / P11）。初始记忆用条目 decay_rate（VAULT_SEALED 0.02 ≠ 陆野创伤率 0.005；HIDDEN_DATACARD 0.03 ≠ 公式值），valence 取 init_state，timestamp 0。

## 2. 调参统计（选定参数 `affinity.regression_rate: 0.015`、`regression_scope: all`）

```powershell
.\.venv\Scripts\python.exe tools\tune_stats.py --md out\tune\final.md --json out\tune\final.json   # 退出码 0
.\.venv\Scripts\python.exe tools\tune_stats.py --set affinity.regression_rate=0 --md out\tune\pre_r10.md --json out\tune\pre_r10.json   # 退出码 3（= R9）
```

`pre_r10` 的全部表格与旧版 tuning-report 第 4 节逐项一致：rate 0 复现了 R9。

### 目标结论（严格口径，10 种子 × 200 回合）

| 目标 | R9（无回归） | R10 |
|---|---|---|
| (a) | 达成；VAULT 9 / MOTHERSHIP 9 / SEPARATION 10 个种子 | 达成；9 / 9 / 10 |
| (b) | 部分达成（陆野 51.9% 计失败） | 达成。陆野 high 以上 50.5% 记为“用户已认可的例外”；他的 critical 0.0%、=100 / =0 均为 0.0%。其他人：critical 最高 5.1%（阿荔），high 以上 15.3%–34.9%，=100 ≤ 0.3%、=0 ≤ 0.2% |
| (c) | 达成；3.35 / 10 回合，最长无事件 3 | 达成；3.29 / 10 回合，最长无事件 3 |
| (d) | 未达成；10 种子合计 31 对单调到端点 | 达成；每个种子都有升有降，单调到端点 0 对 |

### 亲和

| 指标 | R9 | R10 |
|---|---|---|
| 单调到端点的对（10 种子合计） | 31 | **0** |
| 终点在 0/100 | 31 | 0 |
| 曾到 0/100（任一回合） | 31 | 0 |
| 终点距端点 ≤ 5 | 45 | 0 |
| 每种子单对有升有降 | 1 | 9–12（各种子：10, 12, 12, 11, 11, 10, 12, 9, 12, 10） |
| 每种子上升 / 下降对数 | 7–8 / 1–5 | 7–8 / 1–5 |
| 从不变化 | 18–21 | 18–21 |

R10 亲和终点分布（12 个会变化的对；其余 18 对不变）：

| 对 | 起点 | 终点均值 | 范围 |
|---|---|---|---|
| zhou→lin | 50 | 63.7 | 57–70 |
| zhou→chen | 72 | 79.0 | 73–90 |
| zhou→lu | 38 | 35.7 | 29–38 |
| lin→zhou | 55 | 55.1 | 47–64 |
| lin→a_li | 62 | 80.0 | 71–89 |
| su→chen | 46 | 62.4 | 60–68 |
| a_li→lin | 65 | 78.0 | 72–85 |
| a_li→chen | 50 | 33.9 | 17–50 |
| a_li→lu | 52 | 43.5 | 36–52 |
| chen→zhou | 75 | 80.2 | 76–88 |
| chen→su | 45 | 57.3 | 55–62 |
| chen→a_li | 46 | 44.1 | 41–46 |

### RATION_QUARREL 等依赖亲和的事件

| 事件 / 指标 | R9 | R10 |
|---|---|---|
| EVT_RATION_QUARREL 次数（命中种子） | 36（9） | 31（9），−14% |
| ├ affinity_shift 分支 | 22 | 23 |
| └ “a_li→chen < calm 且阿荔 ≥ high”分支 | 14 | 8 |
| a_li→chen < calm 的种子 × 回合 | 568 | 474 |
| EVT_VAULT_DEBATE 次数（命中种子） | 27（9） | 30（9） |
| a_li→lu ≥ calm 的种子 × 回合 | 1778 | 1833 |
| TAG_LIN_COMFORT_ZHOU（需 zhou→lin ≥ calm） | 85 | 79 |

分支拆分的方法：用临时脚本以同样的 10 个种子跑 200 回合，rate 取 0 和 0.015；按 `event.trigger_reason` 是否含 `affinity_shift a_li<->chen_mo … >= 8` 归类，同时逐回合统计两个亲和条件为真的次数。脚本已按要求清理。

RATION_QUARREL 减少的原因：回归把 a_li→chen 拉回初值 50，低于 calm 的回合少了 17%，于是“低于 calm”分支从 14 次降到 8 次。`affinity_shift` 分支不受影响，因为 `affinity_window` 只记 tag 变化。VAULT_DEBATE 增加的原因：a_li→lu 被拉回 52，更常满足 ≥ calm；T28 给阿荔 +24，所以阿荔 critical 从 3.2% 升到 5.1%（仍 < 15%）。详见 tuning-report 3.1 节。

### 变体与 rate 实验（10 种子；结果文件 `out\tune\r10_<scope>_<rate>.md/.json`）

| 变体 / rate | 单调到端点 | 曾到 0/100 | 终点距端点 ≤ 5 | RATION_QUARREL | 阿荔 critical | 陆野 ≥60 | 退出码 |
|---|---|---|---|---|---|---|---|
| rate 0 | 31 | 31 | 45 | 36 | 3.2% | 51.9% | 3 |
| all 0.01 | 0 | 0 | 3 | 32 | 3.3% | 51.3% | 0 |
| **all 0.015** | 0 | 0 | 0 | 31 | 5.1% | 50.5% | 0 |
| all 0.02 | 0 | 0 | 0 | 33 | 5.1% | 50.0% | 0 |
| unwritten 0.01 | 0 | 3 | 3 | 34 | 4.0% | 51.0% | 0 |
| unwritten 0.015 | 0 | 1 | 0 | 34 | 4.1% | 50.0% | 0 |
| unwritten 0.02 | 0 | 0 | 0 | 33 | 5.1% | 50.0% | 0 |

确定性：`all 0.015` 跑两次，JSON 的 SHA256 都是 `E687FDF6…26F502A1`。

### 信物（种子平均）

陆野触发占比 66.1%，`edge` 0.9 次 / 种子；老周 14.8% / 2.3；阿荔 10.2% / 3.4。默认种子跑 200 回合，JSONL 里 6 人合计 `edge` 5 次。

## 3. 仿真退出

```powershell
.\.venv\Scripts\python.exe -m redship_engine --fast-forward 50 --out-dir out\m2       # 退出码 0，CSV 51 行（表头 + 50）
.\.venv\Scripts\python.exe -m redship_engine --fast-forward 200 --out-dir out\m2_200  # 退出码 0，CSV 201 行
```

M2 JSONL 抽查第 61 回合：`effects` 的键为 stress、affinity、memory_created、memory_cued、memory_repressed、memory_reactivated、affinity_regression；`token_trigger` 为 `{triggered, reasons, edge}`。

## 4. M1 基线

```powershell
.\.venv\Scripts\python.exe -m redship_engine --fast-forward 20 --milestone 1 --out-dir out\m1   # 退出码 0
```

| 文件 | 改动前（本轮开始时实测） | 改动后 |
|---|---|---|
| simulation_out.csv | `A3E866F3344ECCE59E5FA987E2EE05F23F03A1A08907468F05A1D12EE3AEF2B9` | 相同 |
| simulation_log.jsonl | `BA84B0CD838A2C2F529FCCC2FC122033A2071B1373059DB725FD0A069FECD97D` | 相同 |

M1 基线没有变化。M1 流水线不执行 S7r，记录也不加 `edge` 和 `affinity_regression`（`empty_effects()` 不变）。

## 5. 代码 / 数据改动

| 文件 | 改动 |
|---|---|
| `redship_engine/rule_engine.py` | S7r `_regress_affinity`（M2，事务内，S7 之后、S8 之前）；`token_trigger.edge`，由上一提交状态派生，仅 M2；docstring 写明 M1 亲和静态、不回归 |
| `redship_engine/data/params.yaml` | `affinity.regression_rate: 0.015`、`affinity.regression_scope: all` |
| `redship_engine/schemas/params_schema.json` | 两个键必填；rate ∈ [0, 1]；scope ∈ {all, unwritten} |
| `tools/tune_stats.py` | (b) 陆野越上限 → `user_accepted`，苏砚不再豁免；亲和新增“曾到 0/100”“终点距端点 ≤ 5”；信物新增 `edge` 次数 |
| `tests/…` | 见第 1 节 |
| `docs/tuning-report.md` | 新增 3.1 节“R10 亲和回归”；第 1、4、5、6、7、8 节同步 |
| `README.md` | 亲和回归参数表与语义；M3 信物 `edge` 用法；输出说明 |

`out/tune/` 下新增 `pre_r10.*`、`r10_*.*`，并重写了 `final.*`；`out/m1`、`out/m2`、`out/m2_200` 已用新代码重跑。

## 6. 文档修改位置（d:\Projects\redship\docs）

| 文档 | 位置 | 内容 |
|---|---|---|
| 03故事背景与船员设定.md（C） | 第四部分 4.1 / 4.2 yaml | P11：补 `emotion_valence` / `timestamp: 0` / `event_id`；4.2 后加公共字段说明 |
| C | 第五部分 `captain_decision_style` 上方注释 | P19：风格参数须经 `captain_style_to_ocean` 映射，系数见 README |
| C | 8.1（2 条）、8.2、8.3、8.4（2 条）初始记忆 yaml | P11 |
| C | 8.6 数值剧情解释第 7 条之后 | P7：船长 → 各船员（投影）均为 50 |
| C | 8.7 开头 | P14：初始记忆以条目 decay_rate 为准，trauma 表只用于运行期新建的创伤记忆 |
| C | 文末 init_state.yaml 的 2 条初始记忆 | P11（同一组记忆，一并补齐） |
| C | 末尾 | 追加“修订记录（用户决定 P7/P11/P14/P16/P18/P19）” |
| 01AI开发提示词.md（A） | TagValidator / TagResolver 一节，可改状态字段之后 | P16：船体保留，M1 / M2 恒 100，M3 / P4 加 `hull_delta` 和“船体损伤”事件，由 TagResolver 统一处理 |
| A | auto_agent 打分规则第 1 步 | P19 同步：override 或经映射得到 OCEAN（原文与 B 的改名冲突） |
| A | 末尾 | 追加修订记录 |
| 02PRD产品需求文档.md（B） | 附属 params.yaml 的船长块 | P19：`captain_decision_style` 五维版改名 `captain_ocean_override`，引用 README 映射表 |
| B | 附属 tag_catalog.yaml | P18：`TAG_COOPERATION_FAILURE` / `TAG_CREW_DEFIANCE` 同步为后端 T17 / T20 |
| B | 末尾 | 追加修订记录 |
| `.agents/tasks/be-m12b-doc-issues.md` | P7 / P11 / P14 / P16 / P18 / P19 六行和表后 | 标注“用户已决定：按建议，已落实（be-m2p）”，并列出落实位置 |

代码与文档一致性：

- P7：init_state `from_captain` 6 人都是 50，`test_init_state_matches_doc_c` 覆盖。
- P14：`build_initial_state` 用条目值，`decay_rate_for` 只在 `apply_create` 里使用，新测试覆盖。
- P18：T17 / T20 的数值与 params `stress_deltas`（a_li.crew_conflict_witnessed 12、lu_ye.order_breach 20）一致。
- P19：README 映射表与 `params.captain_style_to_ocean` 一致。
- P16：后端未实现 `hull_delta`。
