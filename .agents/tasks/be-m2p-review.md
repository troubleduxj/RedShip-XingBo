# 后端 M2 补丁：亲和回归（S7r）与 6 处文档决定的落实

这轮补丁在 M2 规则引擎的 tick 里加了 S7r 亲和回归。每回合对 30 个船员间有向对执行 `affinity += (initial − affinity) × rate`，默认 `all / 0.015`，用来解决目标 (d) 的单调滑向端点。tune_stats 的 (b) 判定改为：陆野 high 以上越上限记为“用户已认可的例外”。另外加了派生字段 `token_trigger.edge`，供 M3 只在信物刚被触发的回合输出信物动作。文档侧落实了 P7/P11/P14/P16/P18/P19 六处用户决定。抽查的 2 个种子与报告逐项一致，代码、参数、文档三方一致，没有发现阻断问题。

Watch for：backend 和仓库根目录都不是 git 仓库，越界检查和“人物参数未改”只能靠修改时间和逐值比对来判断，没有 diff 可看（possible，非阻断）。严格口径下的 (d) 判据有回归后很容易满足，真正能说明问题的是“曾到 0/100”和“终点距端点 ≤ 5”这两列，这两列目前都是 0（confirmed）。

**Verdict**: APPROVED

## High-level view

回归放在 `_m2_stages` 里，位置在 S7 tag 效果之后、S8 记忆衰减之前，只改事务草稿，所以和其他阶段一起提交或回滚。M1 流水线根本不进入 `_m2_stages`，亲和保持静态，M1 基线哈希不变。回归只遍历 `draft.affinity`，`captain_projection` 不在其中，所以投影不会回归。回归量不计入 `affinity_window` / `last_affinity_change`，`affinity_shift` 条件仍只反映 tag 造成的变化。

调参结论经抽查属实。重跑种子 65535 和 42 得到的每种子亲和指标（升 / 降对数、单调到端点、曾到端点、终点距端点 ≤ 5）与 `out\tune\final.json` 完全相同，final.json 的 goals 为 (a)–(d) 全部 pass。陆野例外由 `HIGH_PLUS_USER_ACCEPTED = ("lu_ye",)` 这一处常量控制，只豁免他 high 以上越**上限**这一项检查。他的 critical、贴 0/100 占比和 high 以上下限仍按严格口径；苏砚不再豁免，有单测覆盖。

六处文档修改与代码一致：PRD 的 T17 / T20 数值和 tag_catalog 及 stress_deltas 对得上，文档 C 里每条初始记忆的 emotion_valence、decay_rate、weight 与 init_state.yaml 逐值一致。A、B、C 三份文档末尾都追加了“修订记录（用户决定 P7/P11/P14/P16/P18/P19）”。

<details>
<summary>Issues (3)</summary>

1. **越界检查无 diff 可依（possible）** — 本轮时间窗内 `src\ship3d\*`、`dist\` 也有修改，按时间和截图编号看属于并行的 ship3d P3 任务，不像是 be-m2p 造成的，但没有 git 无法证实。建议以后在 workspace 根目录建 git 或做快照，让越界检查能直接看 diff。
2. **人物参数“未改动”只做了部分比对（possible）** — 已逐值核对文档 C 的初始记忆 weight / decay_rate / valence 与 init_state 一致，`test_init_state_matches_doc_c` 锁住的是 init_state 本身，不解析文档。文档 C 里的 OCEAN、Delta 和亲和矩阵没有改前副本可比。如需确证，可以加一个解析文档 C yaml 块并与 init_state / params 对比的测试。
3. **(d) 主判据在回归下偏弱（confirmed，非阻断）** — 有回归时，偏离初值的对会被持续往回拉，“单调到端点”几乎不可能成立。报告已说明这一点，并以“曾到 0/100”“终点距端点 ≤ 5”两列为 0 作为选参依据。建议后续把这两列中的至少一列纳入 (d) 的正式判定，防止将来调低 rate 时出现退化而判据察觉不到。

</details>

<details>
<summary>Details</summary>

### S7r 在 tick 事务里的位置

`tick()` 在 `self._writer.transaction()` 内调用 `_m2_stages`，S7r 是其中的 `effects["affinity_regression"] = self._regress_affinity(draft, written)`，紧接在 S7 的 `_apply_bundle` 之后、`memory_system.decay` 之前。无事件回合同样会执行。`_regress_affinity` 只写 `draft.affinity[src][dst]`，裁剪用 `ranges.affinity`，只有值变化时才写入并记日志。`written` 来自本回合 bundle 的亲和条目，仅在 `unwritten` 变体下用于跳过对应的对。`test_regression_failure_rolls_back` 在 S7r 部分写入后抛异常，断言状态不变，覆盖了原子性。

`token_before` 在进入事务之前，从上一回合已提交的状态里读取，`edge = triggered and not token_before[cid]` 只出现在记录里，不回写状态。M1 下 `token_before` 为 None，记录里不带 `edge`，所以 M1 记录逐字节不变。这与 verify 里 M1 CSV / JSONL 哈希不变的证据相符。

### 船长投影与 M1

回归只遍历 `draft.affinity`（30 个船员间有向对），`captain_projection` 在结构上就碰不到。测试用投影值 70、rate 0.5 断言投影不动。M1 分支走 `_quiet_context`，不经过 S7 / S7r。`test_m1_output_independent_of_regression_params` 用 rate 0 和 0.5 / unwritten 两种参数跑 M1，比较输出完全相同，比单纯检查“亲和不变”更严格。

### 调参数字核对

抽查命令：`tune_stats.py --seeds 65535 42 --json <tmp> --brief`。两个种子的结果：

```
65535: up 8 / down 1, monotonic_to_bound 0, ever_at_bound 0, near_bound_end 0, two_way 9, static 21
42:    up 7 / down 4, monotonic_to_bound 0, ever_at_bound 0, near_bound_end 0, two_way 11, static 19
```

两者与 final.json 中对应种子的记录完全相同，也与 verify 里“每种子升 7–8 / 降 1–5、有升有降 9–12”一致。抽查进程退出码是 3，原因是 2 个种子不满足 (a) 的“主线事件 ≥ 50% 种子”以及所有事件至少触发一次；这里的 (d) 判为 pass，与 10 种子结论不矛盾。final.json 的 goals 中，(a) 主线种子数为 9 / 9 / 10，(c) 为 3.295 / 10 回合、最长无事件 3（上限 4），与报告一致，没有退化。

(d) 的判定代码要求每个种子 `up > 0 且 down > 0`，并且没有任何一对“终点在端点且所有变化同向”。这和任务要求的严格口径一致。

### 陆野例外的范围

`(b)` 的循环里，只有当 `high_plus > hi` 且 `cid in HIGH_PLUS_USER_ACCEPTED` 时，才会把该项记入 `user_accepted`。high 以上低于下限的情况走 `elif`，仍判失败。critical、at_max、at_min 三项检查对所有人都执行，包括陆野。`test_tune_stats.py` 覆盖了三种情况：陆野越上限判为接受、陆野 critical 或贴 100 判为失败、苏砚越上限判为失败。

### 参数与 schema

params.yaml 新增 `regression_rate: 0.015` 和 `regression_scope: all`，schema 把两者设为必填，rate 取值范围 [0, 1]，scope 只能是 all 或 unwritten，并带 `additionalProperties: false`。测试覆盖了负数、大于 1、字符串、缺键、非法 scope，以及 0 和 1 两个闭区间端点。回归公式（三组 rate）和固定种子可复现都有单测。

### 文档一致性

P18：PRD 中 TAG_COOPERATION_FAILURE 写的是 a_li +12（crew_conflict_witnessed）、a_li↔chen_mo −5、RATION_QUARREL 0.4 / −0.4、risk normal；TAG_CREW_DEFIANCE 写的是 lu_ye +20（order_breach）、lu→zhou −6、zhou→lu −5、DEFIANCE 0.5 / −0.6、risk medium。两者与 tag_catalog.yaml 的 T17 / T20 逐项一致。P11 / P14：文档 C 第四部分、第八部分和文末 init_state 块中的 8 条初始记忆，weight、decay_rate、emotion_valence、timestamp 0、event_id 与 init_state.yaml 一致。P7：init_state 的 `from_captain` 全部为 50。P16 只改了文档，后端没有实现 `hull_delta`，与修订记录的说明一致。P19：README 有映射说明，PRD 改名为 `captain_ocean_override`，A 的打分规则同步更新。三份文档末尾的修订记录都已追加。

### 越界检查

backend 与仓库根目录都没有 git，只能按修改时间判断。本轮时间窗（约 12:34–14:44）内，backend 和 docs 之外有改动的路径是 `src\ship3d\*`（12:39–13:55）、`dist\`（14:33）和 `.agents\screenshots\p3\i3-*`。这些和 `verify-p3.md` 及 i3 截图属于同一条 ship3d P3 迭代线，用户要求“同时进行”。`public\`、`package.json` 在窗口内没有修改；`art\` 只有 11:17 的 `xingbo_v4_decks.md`，早于本轮开始。因此可以判断 be-m2p 没有越界，但这个判断无法用 diff 证实（Issue 1）。

</details>

<details>
<summary>File map</summary>

- `backend/redship_engine/rule_engine.py` — S7r `_regress_affinity`；`token_trigger.edge`（仅 M2）
- `backend/redship_engine/data/params.yaml` — `affinity.regression_rate` / `regression_scope`
- `backend/redship_engine/schemas/params_schema.json` — 两键必填及取值范围
- `backend/tools/tune_stats.py` — 陆野 user_accepted；曾到端点 / 近端点两列；edge 统计
- `backend/tests/test_affinity_regression.py` — 新增 22 个测试
- `backend/tests/test_tune_stats.py`、`backend/tests/test_memory.py` — (b) 例外；初始记忆取条目值
- `backend/docs/tuning-report.md`、`backend/README.md` — R10 一节；参数说明
- `docs/01AI开发提示词.md`、`docs/02PRD产品需求文档.md`、`docs/03故事背景与船员设定.md` — P7/P11/P14/P16/P18/P19 及修订记录
- `.agents/tasks/be-m12b-doc-issues.md` — 六项标注已落实

没有 git，无法生成完整 diff；证据见 `.agents/tasks/be-m2p-verify.md`。

</details>
