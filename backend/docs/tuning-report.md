# 调参报告（be-m12b + be-m2p · M2 规则引擎，200 回合 × 10 种子）

## 1. 复现

所有命令在 `backend\` 下执行。统计脚本 `tools\tune_stats.py` 在进程内跑引擎，不写 CSV / JSONL，结果完全确定（同文件、同种子 → 同输出）。

```powershell
# 最终参数（本报告第 4 节的全部表格）
.\.venv\Scripts\python.exe tools\tune_stats.py --md out\tune\final.md --json out\tune\final.json
# 临时覆盖某个 params 键做对比（不改文件）
.\.venv\Scripts\python.exe tools\tune_stats.py --brief --set events.cooldown_rounds.major=6
# 其他参数：--rounds N、--seeds S1 S2 ...、--params / --events / --tag-catalog / --init-state PATH
```

种子：默认 20260501 + 1、7、42、123、2024、31337、65535、99991、314159。四个目标按严格口径全部达成时退出码 0，否则 3（R10 之后为 0，见第 6 节；R9 时为 3）。`--set affinity.regression_rate=0` 可复现 R10 之前的全部统计。

目标判定口径（脚本里的常量，第二轮审查后改为严格口径）：

| 目标 | 判定 |
|---|---|
| (a) | 14 个事件在 10 个种子合计里至少触发 1 次；VAULT_DEBATE / MOTHERSHIP_SIGNAL / SEPARATION_SHADOW 各自命中种子数 ≥ 5 |
| (b) | 每人 critical(≥80) < 15%；high 以上(≥60) ∈ [10%, 45%]，对所有人都检查上下限；stress = 100 或 = 0 的回合占比 ≤ 5%。**唯一例外**（用户决定，be-m2p）：陆野 high 以上超出 45% 上限记为 `user_accepted`（“用户已认可的例外”，人设底色），不计失败；陆野的 critical、high 以上下限、=100 / =0 占比仍按严格口径。苏砚和其他人没有例外 |
| (c) | 全部事件 / 回合 × 10 ∈ [1.5, 4]；任一种子最长连续无事件 ≤ max_quiet_rounds + 1 = 4 |
| (d) | 每个种子：30 个有向对里既有终点高于起点的，也有低于起点的；并且没有任何一对“单调走到 0 或 100”（全程每次变化同向、终点在端点）。不设数量阈值 |

(d) 的旧口径是“终点在 0/100 的对数 ≤ 6”，6 是看着基线（每种子 7~8 对）定的，没有需求依据，而且不检查是否单调。新口径直接对应需求原文“不能在 200 回合内单调全部滑向两端”中的“单调滑向两端”：只要有一对单调走到端点，该种子就判失败。脚本另外输出每个种子“从不变化”和“单对有升有降”的对数，供判断亲和演化是否只集中在少数对上。R10 起还输出“曾到 0/100”（200 回合内任一回合碰到端点）和“终点距端点 ≤ 5”的对数：回归会让每个偏离初值的对每回合往回走一点，单调判据因此很容易满足，这两列是更严的参考（不参与判定，R10 选参以它们为 0 为准）。

## 2. 起点：默认参数（be-m12 交付状态）

| 指标 | 值 |
|---|---|
| 事件频率 | 每 10 回合 8.84 个（major 1720、micro 49），远超 (c) 上限 4 |
| 从未触发 | EVT_MOTHERSHIP_SIGNAL、EVT_SEPARATION_SHADOW（10 个种子都是 0） |
| VAULT_DEBATE | 60 次触发、1295 次被合并 |
| 老周 / 阿荔 | critical 34.3% / 65.4%；=100 的回合 10.0% / 18.2% |
| 陈默 / 陆野 | high 以上 0.1% / 4.9%（长期偏低） |
| 亲和 | 每个种子都有 7~8 对滑到 0 或 100，且 6~7 对是单调到端点（如 lin→zhou 55 → 0、a_li→chen 50 → 0、su→chen 46 → 100） |

结论：(a)–(d) 全部未达成。根因是“major 冷却只有 6 回合 + 多个触发条件一旦成立就长期为真”，同一批事件每 6 回合重复一次，同一个选项被反复选中，把压力和亲和推向端点。

## 3. 调参过程

每一轮都用 200 回合；中间轮为节省时间用前 5 个种子（下表注明），关键轮用全部 10 个。表里 “x/y/z” = 均值 / high以上% / critical%。

| 轮 | 改了什么 | 为什么 | 结果（对比上一轮） |
|---|---|---|---|
| R0 | — | 基线 | 见第 2 节；8.84 个/10 回合；2 个事件从不触发 |
| R1 | 代码：合并防饿死（`events.starvation_priority_boost: 10`） | review #2：被合并的事件永远排不上 | VAULT_DEBATE 60 → 216 次、被合并 1295 → 376；频率仍 8.76，MOTHERSHIP / SEPARATION 仍 0（它们是条件不成立，不是被压制） |
| R2 | `cooldown_rounds.major` 6 → 30、`recovery_ratio` 0.06 → 0.075 | 先把频率压下来 | 频率 3.32，(c)(d) 达成；但 critical 全员接近 0、陈默 / 陆野 high 以上 < 1%，主线 2 个仍 0 → 放弃动 recovery_ratio |
| R3 | events：MOTHERSHIP_SIGNAL 增加 `苏砚 ≥ high 且 ROUTE_GUILT 记忆 ≥ 0.7` / `陆野 ≥ danger 且 SEPARATION_LEVER ≥ 0.7` 两个分支 | `memory_accumulation`（窗口内 2 条被触及的负面记忆）在默认 tag 下几乎不成立：被选中的选项很少 cue 到苏砚 / 陆野的记忆 | MOTHERSHIP 0 → 每个种子都有（5/5） |
| R4 | events：POWER_DILEMMA 的 `陈默 ≥ elevated` → `≥ high`；ARMORY_REQUEST 的 `陆野 ≥ elevated` → `≥ high`（R7 再收紧到 `≥ danger`）；RATION_QUARREL 的“亲和 < calm”分支加“且阿荔 ≥ high” | 这三条一旦成立就长期为真，是频率过高、亲和单调滑向端点的主因（a_li→chen_mo 一旦低于 40，每 6 回合吵一次架） | 5 种子、cooldown 12：频率 3.7，(d) 达成；老周 critical 仍 ~50% |
| R5 | events：VAULT_DEBATE 的 `阿荔 ≥ high` 分支加“且阿荔→陆野 ≥ calm” | 维持封锁（T28）给阿荔 +24、自己又满足 `阿荔 ≥ high`，冷却一结束就重复触发（单种子探针：第 63–113 回合每 10 回合一次） | 自我循环消失；阿荔 =100 占比降到 < 1% |
| R6 | `auto_agent_base_weights.stress_urgency_weight` 0.25 → 0.5；`cooldown_rounds.major` → 12 | 老周 ENGINE_OVERLOAD 时 auto_agent 常选 T02 强制轮休（老周 +18），把 70 推到 90 以上；提高减压项权重后改选 T01 / T03 | 老周 critical 50% → 5~10%；陆野、陈默 high 以上仍偏低 |
| R7 | `stress_dynamics.work_inc`：zhou 4.0 → 3.5、chen_mo 2.5 → 3.0、lu_ye 2.0 → 2.5；ARMORY_REQUEST 陆野条件 → `≥ danger` | 老周仍偏高、陈默 / 陆野几乎不进 high；陆野达到 danger 才能触发 SEPARATION_SHADOW；陆野抬高后 ARMORY 的 `≥ high` 又变成长期为真 | 10 种子：陆野 high 以上 52%，SEPARATION_SHADOW 10/10 种子；陈默 18% |
| R8 | events：ENGINE_OVERLOAD 的 `老周 ≥ danger` → `≥ high` | 老周在 60~70 之间就被处理，避免越过 70 后一次 T02 推到 critical | 10 种子：(a)(c) 达成；旧口径下 (b)(d) 也判达成（第 4 节） |
| R9 | 判定改为严格口径（第 1 节）；探针 `work_inc.lu_ye` = 1.5 / 1.8 / 2.2 / 2.3 / 2.8 / 3.0 / 3.2 / 3.5；`cooldown_rounds.micro` 6；`cooldown_rounds.major` 20（都用 `--set`，10 种子） | 第二轮审查：陆野 high 以上 51.9% 越限、(d) 没检查单调到端点 | 见下方两张表；最终参数不变（与 R8 相同） |
| R10 | 代码：亲和回归初值（S7r，`affinity.regression_rate` / `regression_scope`）；(b) 陆野越上限改为“用户已认可的例外”；实验 2 种变体 × 0.01 / 0.015 / 0.02（10 种子） | 用户决定（be-m2p）：用新机制解决 (d)；陆野高压保持现状 | 选定 `all` / 0.015：(a)–(d) 严格口径全部达成，退出码 0（见 3.1 节） |

R9 陆野探针（其余参数 = R8）：

| lu_ye work_inc | 陆野 ≥60 | SEPARATION_SHADOW 命中种子 | MOTHERSHIP_SIGNAL 命中种子 / 次数 | 陆野信物触发占比 | 其他 |
|---|---|---|---|---|---|
| 1.5 | 32.2% | 0 | 0 / 0 | — | (a) 失败：主线 2 条 + ARMORY 不触发；阿荔 high 以上 9.2% |
| 1.8 | 46.1% | 7 | 0 / 0 | — | (a) 失败 |
| 2.2 | 55.7% | 9 | 6 / 7 | — | |
| 2.3 | 53.8% | 10 | 7 / 12 | — | |
| **2.5（采用）** | 51.9% | 10 | 9 / 31 | 68.0% | 阿荔 critical 3.2% |
| 2.8 | 44.8% | 10 | 10 / 65 | 97.0% | 阿荔 critical 7.4% |
| 3.0 | 44.1% | 10 | 10 / 76 | 100.0% | 阿荔 critical 10.4%、=100 0.6%；严格 (b) 达成 |
| 3.2 | 43.2% | 10 | 10 / 77 | — | 阿荔 critical 16.4%、high 以上 47.7%，(b) 失败 |
| 3.5 | 45.9% | 10 | 10 / 97 | — | 阿荔 critical 22.2%，(b) 失败 |

陆野稳态压力 = (work_inc + 0.2 × latent 20 − 1.5) / 0.06，2.5 时约 83，始终高于 high(60)；他的 ≥60 占比由“多久被减压事件拉下来一次”决定，所以对 work_inc 不单调：调低后更少到 danger，SEPARATION_SHADOW / ARMORY 的减压选项更少介入，反而更久停在 60~70。只有 2.8~3.0 这个窄窗口能把陆野压到 45% 以内，代价是他到 danger 更早更频繁，SEPARATION_SHADOW 反复 cue 起 SEPARATION_LEVER（创伤衰减只有 0.005），信物几乎每个回合都处于触发状态（97~100%），母船信号翻倍（31 → 65~76 次），阿荔 critical 也升到 7~10%。这会改变 M3 里陆野和母船线的可见表现，属于剧情取舍，不在本轮自行决定，因此保留 2.5，把 (b) 记为“部分达成”。之后用户确认保持现状，R10 起把陆野越上限记为“用户已认可的例外”（第 1、6 节）。

R9 亲和探针：`cooldown_rounds.micro` 2 → 6 时每种子仍有 1~4 对单调到端点；`cooldown_rounds.major` 12 → 20 时 2~4 对，且老周 / 陆野 high 以上升到 55~57%。最终参数下也是每种子 1~5 对。原因是结构性的：会持续改变亲和的 12 个有向对，绝大多数只被正向 tag 写入（TAG_CREW_CARE_FOR_LIN lin→a_li +6、TAG_SHARED_MEAL lin↔a_li +3、TAG_SU_ROUTE_PEER_REVIEW su→chen +4、TAG_CHEN_ACCOMPANY_ZHOU zhou→chen +4 / chen→zhou +3 等），而这些 tag 所在的微事件由保底规则（连续 3 回合无事件后必出一个微事件）持续抽取；文档 C 的正向区间下限是 +3，200 回合内累加几十次必然撞到 100。只调现有数值（且 tag 数值必须留在 C 的区间内）消除不了，需要新机制（第 7 节后续任务 1）。

试过但没有采用：`recovery_ratio` 0.07~0.09（全员压力过低，主线消失）、`latent_tension_dynamics.gain_per_critical_tick` 0.05（与 0.2 结果几乎一样，保留原值）、cooldown 8 / 10（频率 > 4 或亲和出现单调滑动）、SEPARATION_SHADOW 改为 `陆野 ≥ high`（陆野长期 60+，每次冷却结束都触发，压制了其他事件）。

### 3.1 R10 亲和回归（be-m2p）

**机制。** 每个 M2 回合，对 30 个船员间有向对执行 `affinity += (initial − affinity) × affinity.regression_rate`，`initial` 取 init_state.yaml 的 8.6 矩阵，结果按 `ranges.affinity` 裁剪。

- 位置：tick 的 S7r，紧跟 S7（tag 效果）之后、S8（记忆衰减）之前；无事件回合也执行。它和其他阶段一样只改事务草稿，失败时整回合回滚（`test_regression_failure_rolls_back`）。
- 变体：`affinity.regression_scope: all` 回归全部 30 对；`unwritten` 跳过本回合被 tag 写入的对。
- 船长投影（`captain_projection`）是单独的只读结构，不参与回归，提交不变量 I4 照常检查。
- M1 的亲和是静态的：M1 流水线没有 S7 和 S7r，`regression_rate` 取任何值 M1 输出都逐字节相同（`test_m1_output_independent_of_regression_params`）。
- `affinity_window` 和 `last_affinity_change` 只记 tag 造成的变化，不含回归，所以 `affinity_shift` 条件的含义不变。回归明细单独写进 JSONL 的 `effects.affinity_regression`（`{source, target, before, after}`，只列有变化的对）。

**实验**（10 种子 × 200 回合；“曾到 0/100”“距端点 ≤ 5”是 10 个种子的对数合计；“有升有降”是每个种子单对既升又降的对数范围）：

| 变体 / rate | (d) 严格 | 单调到端点 | 曾到 0/100 | 终点距端点 ≤ 5 | 有升有降 | 事件 / 10 回合 | RATION_QUARREL | VAULT_DEBATE | 阿荔 critical | 陆野 ≥60 |
|---|---|---|---|---|---|---|---|---|---|---|
| 无回归（rate 0，= R9） | 未达成 | 31 | 31 | 45 | 1 | 3.35 | 36 | 27 | 3.2% | 51.9% |
| all / 0.01 | 达成 | 0 | 0 | 3 | 9–12 | 3.33 | 32 | 30 | 3.3% | 51.3% |
| **all / 0.015（采用）** | 达成 | 0 | 0 | 0 | 9–12 | 3.29 | 31 | 30 | 5.1% | 50.5% |
| all / 0.02 | 达成 | 0 | 0 | 0 | 9–12 | 3.33 | 33 | 32 | 5.1% | 50.0% |
| unwritten / 0.01 | 达成 | 0 | 3 | 3 | 9–12 | 3.35 | 34 | 30 | 4.0% | 51.0% |
| unwritten / 0.015 | 达成 | 0 | 1 | 0 | 9–12 | 3.33 | 34 | 31 | 4.1% | 50.0% |
| unwritten / 0.02 | 达成 | 0 | 0 | 0 | 9–12 | 3.33 | 33 | 32 | 5.1% | 50.0% |

复现：`tools\tune_stats.py --set affinity.regression_rate=0.015 --set affinity.regression_scope=all`（结果在 `out\tune\r10_<scope>_<rate>.md/.json`，rate 0 的结果在 `out\tune\pre_r10.*`）。

**选择理由。**

- 只要 rate > 0，严格 (d) 就达成：偏离初值的对每回合都会往回走一点，变化方向不再全部相同。所以选参看更严的两列，在试过的 rate 里取两列都为 0 的最小值。
- `unwritten` 在同一 rate 下更容易碰到端点：被正向 tag 连续写入的回合恰好跳过回归，连发的 +6 能叠到 100（0.01 有 3 对、0.015 有 1 对）。`all` 更简单，同 rate 下余量更大。
- `all / 0.01` 不碰端点，但 lin→a_li、a_li→lin 有种子终点到 98。0.02 比 0.015 没有额外收益，反而把亲和压得更平（chen→su 终点 52–59，接近不动）。
- 选定 `all / 0.015`，在建议区间 0.01~0.02 的中间。稳态可以粗估为“初值 + 平均每回合 tag 流入 ÷ rate”。以 lin→a_li 为例：每种子平均 8.3 次 TAG_CREW_CARE_FOR_LIN（+6）加 2.2 次 TAG_SHARED_MEAL（+3），约 0.28 / 回合，0.28 ÷ 0.015 ≈ 19，估计稳态约 81，实测终点均值 80.0。

**前后对比（R9 → R10，10 种子合计 / 平均）：**

| 指标 | R9（无回归） | R10（all / 0.015） |
|---|---|---|
| 单调到端点的对（10 种子合计） | 31 | 0 |
| 终点在 0/100 / 曾到 0/100 | 31 / 31 | 0 / 0 |
| 每种子单对有升有降 | 1 | 9–12 |
| 每种子上升 / 下降对数 | 7–8 / 1–5 | 7–8 / 1–5 |
| 终点最高的对（均值、范围） | lin→a_li 98.9（89–100） | lin→a_li 80.0（71–89） |
| 终点最低的对 | a_li→chen 19.9（0–50） | a_li→chen 33.9（17–50） |
| 事件 / 10 回合；最长无事件 | 3.35；3 | 3.29；3 |
| 主线命中种子 VAULT / MOTHERSHIP / SEPARATION | 9 / 9 / 10 | 9 / 9 / 10 |
| critical 最高 | 阿荔 3.2% | 阿荔 5.1% |
| high 以上范围（不含陆野） | 14.3%–34.5% | 15.3%–34.9% |
| 陆野 high 以上 | 51.9% | 50.5% |
| =100 / =0 回合占比最高 | 0.2% / 0.2% | 0.3% / 0.2% |
| 陆野信物触发占比 | 68.0% | 66.1% |
| 记忆池第 200 回合 active 占比 | 30.2% | 23.3% |

**依赖亲和的事件。**

- EVT_RATION_QUARREL 从 36 次降到 31 次（−14%），命中种子数仍是 9。按触发分支拆开（同一脚本逐回合统计）：`affinity_shift` 分支 22 → 23，基本不变，因为窗口只记 tag 变化；“阿荔→陈默 < calm 且阿荔 ≥ high”分支 14 → 8。原因是回归把 a_li→chen 往初值 50 拉：低于 calm(40) 的种子 × 回合从 568 降到 474（−17%）。这是机制的预期效果（关系不再永久停在敌对），不是副作用。TAG_COOPERATION_FAILURE 反而从 6 次升到 9 次。
- EVT_VAULT_DEBATE 从 27 次升到 30 次。它的 `阿荔 ≥ high` 分支要求 a_li→lu ≥ calm，维持封锁（T28，a_li→lu −6）之后回归又把它拉回 52，R5 的“自然停止”因此慢了一点：a_li→lu ≥ calm 的种子 × 回合从 1778 升到 1833。T28 给阿荔 +24，所以阿荔 critical 从 3.2% 升到 5.1%、=100 从 0.2% 升到 0.3%，仍远低于 15% / 5%。没有出现 R5 那种连续自我触发：首次触发回合中位数 102 → 101，被合并 25 → 24。
- 两个以亲和为条件的选项（ENGINE_OVERLOAD D 要求 zhou→lin ≥ calm，SEPARATION_SHADOW C 要求 zhou→lu ≥ calm）：可用性的变化体现在 TAG_LIN_COMFORT_ZHOU 85 → 79 次；TAG_ZHOU_FORGIVES_LU 前后都是 0 次（zhou→lu 起点 38 < calm，回归只会把它拉回 38）。
- 记忆池 active 占比下降。回归不读写记忆，所以这是间接影响：推测是事件组合变化（ROUTE_DOUBT 48 → 42、POWER_DILEMMA 24 → 18）带来的 cue 减少，没有逐条核对。

**M1 基线不变：** `--fast-forward 20 --milestone 1` 的 CSV SHA256 仍为 `A3E866F3…AEF2B9`、JSONL 仍为 `BA84B0CD…FECD97D`（与第 5 节记录的 be-m12b 基线相同）。

## 4. 最终参数下的统计（R10，10 种子 × 200 回合）

R10 之前（R9 参数）的同一组表格见 `out\tune\pre_r10.md`；主要差异汇总在 3.1 节的前后对比表。

### 4.1 压力

| 船员 | 均值 | p90 | 最大 | calm | elevated | high | critical | ≥60 | =100 占比 / 最长连续 | =0 占比 / 最长连续 | latent 起点 → 终点均值（最大） |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 老周 zhou_shenxing | 54.5 | 68.0 | 100.0 | 4.2% | 67.2% | 25.7% | 2.9% | 28.6% | 0.1% / 1 | 0.0% / 0 | 15 → 16.2（19.4） |
| 林知晚 lin_zhiwan | 45.6 | 62.1 | 79.4 | 13.0% | 71.2% | 15.8% | 0.0% | 15.8% | 0.0% / 0 | 0.2% / 1 | 12 → 12.0（12.0） |
| 苏砚 su_yan | 51.9 | 67.3 | 80.9 | 10.2% | 54.9% | 34.8% | 0.1% | 34.9% | 0.0% / 0 | 0.1% / 1 | 18 → 18.0（18.2） |
| 阿荔 a_li | 40.4 | 70.3 | 100.0 | 29.8% | 54.9% | 10.2% | 5.1% | 15.3% | 0.3% / 1 | 0.2% / 1 | 8 → 9.5（14.0） |
| 陈默 chen_mo | 49.2 | 63.7 | 76.8 | 10.1% | 72.6% | 17.3% | 0.0% | 17.3% | 0.0% / 0 | 0.1% / 1 | 10 → 10.0（10.0） |
| 陆野 lu_ye | 56.4 | 68.1 | 72.7 | 5.0% | 44.5% | 50.5% | 0.0% | 50.5% | 0.0% / 0 | 0.0% / 0 | 20 → 20.0（20.0） |

### 4.2 事件（10 个种子合计）

| 事件 | kind | 1–100 | 101–200 | 合计 | 命中种子数 | 首次触发回合中位数 | 被合并次数 |
|---|---|---|---|---|---|---|---|
| EVT_ENGINE_OVERLOAD | major | 58 | 76 | 134 | 10 | 26 | 0 |
| EVT_MOTHERSHIP_SIGNAL | major | 21 | 7 | 28 | 9 | 36 | 20 |
| EVT_LIN_BURNOUT | major | 1 | 4 | 5 | 3 | 155 | 0 |
| EVT_SEPARATION_SHADOW | major | 13 | 28 | 41 | 10 | 60 | 26 |
| EVT_POWER_DILEMMA | major | 3 | 15 | 18 | 9 | 119 | 10 |
| EVT_ROUTE_DOUBT | major | 8 | 34 | 42 | 10 | 91 | 7 |
| EVT_SUPPLY_SHORTFALL | major | 3 | 17 | 20 | 6 | 106 | 5 |
| EVT_ARMORY_REQUEST | major | 0 | 7 | 7 | 5 | 145 | 20 |
| EVT_VAULT_DEBATE | major | 5 | 25 | 30 | 9 | 101 | 24 |
| EVT_RATION_QUARREL | major | 5 | 26 | 31 | 9 | 106 | 6 |
| MICRO_NIGHT_WATCH | micro | 51 | 31 | 82 | 10 | 10 | 0 |
| MICRO_DINNER | micro | 31 | 29 | 60 | 10 | 14 | 0 |
| MICRO_MEDBAY_ROUND | micro | 46 | 32 | 78 | 10 | 10 | 0 |
| MICRO_ROUTE_CHECK | micro | 52 | 31 | 83 | 10 | 12 | 0 |

合计 659 次（major 356、micro 303），每 10 回合 3.29 个；所有种子连续无事件最长 3 回合。

### 4.3 causal_tag 被选次数

| tag | 次数 | 占比 |
|---|---|---|
| TAG_SU_ROUTE_PEER_REVIEW | 125 | 19.0% |
| TAG_LU_NIGHT_WATCH | 123 | 18.7% |
| TAG_CREW_CARE_FOR_LIN | 83 | 12.6% |
| TAG_LIN_COMFORT_ZHOU | 79 | 12.0% |
| TAG_CHEN_ACCOMPANY_ZHOU | 60 | 9.1% |
| TAG_ZHOU_CONTINUE_REPAIR | 51 | 7.7% |
| TAG_CHEN_CUT_HYDRO_RATION | 38 | 5.8% |
| TAG_KEEP_VAULT_SEALED | 30 | 4.6% |
| TAG_MOTHERSHIP_SIGNAL_IGNORE | 28 | 4.2% |
| TAG_SHARED_MEAL | 22 | 3.3% |
| TAG_COOPERATION_FAILURE | 9 | 1.4% |
| TAG_LU_HOLD_PROTOCOL | 7 | 1.1% |
| TAG_ZHOU_FORCE_REST | 4 | 0.6% |

29 个行为 tag 中 13 个被选中过；其余 16 个（T04、T06、T09、T10、T11、T12、T14、T15、T19、T20、T22、T23、T24、T26、T27、T29）在默认船长风格下总是输给同事件的其他选项（见第 6 节风险 2）。

### 4.4 记忆池（种子平均）

| 回合 | active | repressed | active 占比 |
|---|---|---|---|
| 0 | 8.0 | 0.0 | 100.0% |
| 25 | 9.2 | 2.6 | 78.0% |
| 50 | 7.2 | 7.2 | 50.0% |
| 75 | 6.8 | 8.5 | 44.4% |
| 100 | 5.2 | 11.0 | 32.1% |
| 125 | 4.9 | 12.8 | 27.7% |
| 150 | 4.7 | 13.3 | 26.1% |
| 175 | 4.9 | 13.7 | 26.3% |
| 200 | 4.5 | 14.8 | 23.3% |

### 4.5 亲和

| 有向对 | 起点 | 终点均值 | 终点范围 | 最大漂移 |
|---|---|---|---|---|
| zhou→lin | 50 | 63.7 | 57–70 | 23 |
| zhou→chen | 72 | 79.0 | 73–90 | 19 |
| zhou→lu | 38 | 35.7 | 29–38 | 11 |
| lin→zhou | 55 | 55.1 | 47–64 | 15 |
| lin→a_li | 62 | 80.0 | 71–89 | 37 |
| su→chen | 46 | 62.4 | 60–68 | 23 |
| a_li→lin | 65 | 78.0 | 72–85 | 27 |
| a_li→chen | 50 | 33.9 | 17–50 | 47 |
| a_li→lu | 52 | 43.5 | 36–52 | 18 |
| chen→zhou | 75 | 80.2 | 76–88 | 14 |
| chen→su | 45 | 57.3 | 55–62 | 17 |
| chen→a_li | 46 | 44.1 | 41–46 | 8 |
| 其余 18 对 | — | 不变 | — | 0 |

| 种子 | 上升对数 | 下降对数 | 从不变化 | 单对有升有降 | 终点在 0/100 | 单调到端点 | 曾到 0/100 | 终点距端点 ≤ 5 |
|---|---|---|---|---|---|---|---|---|
| 20260501 | 8 | 2 | 20 | 10 | 0 | 0 | 0 | 0 |
| 1 | 7 | 5 | 18 | 12 | 0 | 0 | 0 | 0 |
| 7 | 7 | 5 | 18 | 12 | 0 | 0 | 0 | 0 |
| 42 | 7 | 4 | 19 | 11 | 0 | 0 | 0 | 0 |
| 123 | 8 | 3 | 19 | 11 | 0 | 0 | 0 | 0 |
| 2024 | 8 | 2 | 20 | 10 | 0 | 0 | 0 | 0 |
| 31337 | 7 | 5 | 18 | 12 | 0 | 0 | 0 | 0 |
| 65535 | 8 | 1 | 21 | 9 | 0 | 0 | 0 | 0 |
| 99991 | 7 | 5 | 18 | 12 | 0 | 0 | 0 | 0 |
| 314159 | 8 | 2 | 20 | 10 | 0 | 0 | 0 | 0 |

没有任何一对在 200 回合内碰到 0 或 100；终点最高 89（lin→a_li）、最低 17（a_li→chen）。会变化的 9~12 对现在全部既升又降（tag 推、回归拉）。30 对中仍有 18~21 对完全不变：它们从未被选中的 tag 写过，本来就在初值上，回归不会让它们动（第 7 节风险 4）。

### 4.6 信物触发（token_trigger，种子平均）

| 船员 | 触发回合数 | 占比 | 由否转是（含第 1 回合） | `edge` 标记次数 |
|---|---|---|---|---|
| 老周 | 29.7 | 14.8% | 3.3 | 2.3 |
| 林知晚 | 2.6 | 1.3% | 1.6 | 0.6 |
| 苏砚 | 21.5 | 10.8% | 2.8 | 1.8 |
| 阿荔 | 20.4 | 10.2% | 3.4 | 3.4 |
| 陈默 | 7.6 | 3.8% | 2.3 | 1.3 |
| 陆野 | 132.2 | 66.1% | 1.9 | 0.9 |

“由否转是（含第 1 回合）”沿用 R9 的统计口径：把第 0 回合之前视为“否”。`edge` 是引擎写进 JSONL 的派生标记，按第 0 回合的真实状态比较。6 人在第 0 回合都已触发（都有 ≥ 0.7 的初始记忆），所以第 1 回合不算 edge，两列正好相差 1。阿荔例外：她的 LOST_MENTOR_FARM 在第 1 回合就衰减到 0.68，第 1 回合未触发，两种口径都不计。陆野占比高是因为初始创伤记忆 SEPARATION_LEVER（0.95，衰减 0.005/回合）要约 50 回合才降到 0.7 以下，之后 stress ≥ 70 时还会再触发，SEPARATION_SHADOW 的 cue 也会把它重新抬过 0.7。按用户决定，这一点留给 M3 的快照层处理（第 7 节风险 2）。

## 5. 最终参数（相对 be-m12 的全部改动）

| 文件 | 键 | 原值 | 新值 |
|---|---|---|---|
| params.yaml | `events.starvation_priority_boost`（新增） | — | 10 |
| params.yaml | `ranges.hull`（新增，review #3） | — | [0, 100] |
| params.yaml | `events.cooldown_rounds.major` | 6 | 12 |
| params.yaml | `stress_dynamics.work_inc.zhou_shenxing` | 4.0 | 3.5 |
| params.yaml | `stress_dynamics.work_inc.chen_mo` | 2.5 | 3.0 |
| params.yaml | `stress_dynamics.work_inc.lu_ye` | 2.0 | 2.5 |
| params.yaml | `auto_agent_base_weights.stress_urgency_weight` | 0.25 | 0.5 |
| events.yaml | EVT_ENGINE_OVERLOAD trigger | 老周 ≥ danger | 老周 ≥ high |
| events.yaml | EVT_MOTHERSHIP_SIGNAL trigger | 苏砚 / 陆野 memory_accumulation | 另加：苏砚 ≥ high 且 ROUTE_GUILT 活跃；陆野 ≥ danger 且 SEPARATION_LEVER 活跃 |
| events.yaml | EVT_POWER_DILEMMA trigger | 陈默 ≥ elevated | 陈默 ≥ high |
| events.yaml | EVT_ARMORY_REQUEST trigger | 陆野 ≥ elevated | 陆野 ≥ danger |
| events.yaml | EVT_VAULT_DEBATE trigger | 阿荔 ≥ high | 阿荔 ≥ high 且 阿荔→陆野 ≥ calm |
| events.yaml | EVT_RATION_QUARREL trigger | 阿荔→陈默 < calm | 阿荔→陈默 < calm 且 阿荔 ≥ high |
| params.yaml | `affinity.regression_rate`（新增，R10） | — | 0.015 |
| params.yaml | `affinity.regression_scope`（新增，R10） | — | all |
| 代码 | rule_engine S7r 亲和回归（M2）；JSONL `effects.affinity_regression`、`crew.*.token_trigger.edge`（M2，派生） | — | 见 3.1 节 |
| tune_stats.py | (b) 陆野越上限 → `user_accepted`；亲和新增“曾到 0/100”“终点距端点 ≤ 5”；信物新增 `edge` 次数 | — | 见第 1 节 |

未改：文档 C 的 OCEAN、stress Delta（`stress_deltas`）、初始记忆、亲和初值、`trust_profiles`；tag_catalog.yaml 没有改动（所有 tag 数值仍在文档 C 区间内）。`work_inc` 与 `stress_urgency_weight` 来自文档 B / 本设计自定的引擎系数，不是文档 C 的人物参数。

M1 基线：M1 只读 `stress_dynamics`，`work_inc` 改了，所以 `--fast-forward 20 --milestone 1` 的产物变了。新 CSV SHA256 `A3E866F3…AEF2B9`、JSONL `BA84B0CD…FECD97D`，第 20 回合老周 59.16（原 65.07）。用旧 `work_inc` 跑同一命令仍得到原基线 `F7CACF28…A595A` / `EBA3E6F3…19ECB8`，说明代码改动本身不影响 M1。`test_tick_m1` / `test_export` 中写死的 65.07 / 第 1 回合控制台行已随之更新。

## 6. 目标结论

| 目标 | 结论 | 依据 |
|---|---|---|
| (a) | 达成 | 14 个事件都触发过；VAULT_DEBATE 9/10、MOTHERSHIP_SIGNAL 9/10、SEPARATION_SHADOW 10/10 个种子 |
| (b) | 达成（陆野按用户已认可的例外） | critical 最高 5.1%（阿荔），全员 < 15%；=100 / =0 的回合都 ≤ 0.3%，最长连续 1 回合；high 以上：五人在 15.3%~34.9%。陆野 50.5%，超出 45% 上限，按用户决定（be-m2p）记为“用户已认可的例外”（人设底色），不再为此调参；他的 critical 0.0%、=100 / =0 均为 0.0%，仍满足严格口径。R9 的探针（work_inc 2.8~3.0）保留作参考，未采用 |
| (c) | 达成 | 每 10 回合 3.29 个；最长连续无事件 3（上限 4） |
| (d) | 达成 | R10 亲和回归（`all` / 0.015）：每个种子都有升（7~8 对）有降（1~5 对）；单调到端点 0 对；更严的“曾到 0/100”“终点距端点 ≤ 5”也都是 0 对（第 3.1、4.5 节） |

`tools\tune_stats.py` 退出码 0。

## 7. 剩余风险

1. EVT_LIN_BURNOUT 只在 3 个种子里触发 5 次（R9 为 1 个种子 3 次）。林知晚的减压选项（T07 送饭、T16 聚餐）在微事件里被频繁选中，压力很少到 70。满足 (a) 但余量很小；如果希望它更常见，可把触发条件从 `≥ danger` 放宽到 `≥ high`，或降低 MICRO_MEDBAY_ROUND 的 T07 倾向。
2. 陆野信物（封锁闸钥匙）触发占 66% 的回合（平均每种子只有 0.9 次 `edge`，即大段连续触发）。用户决定（be-m2p）：不改引擎状态，在 M3 快照层只在 `token_trigger.edge == true` 的回合输出信物动作。`edge` 已写进 M2 的 JSONL（见 README“为 M3 预留”）。M3 若仍把 `triggered` 原样交给 LLM，陆野几乎每回合都会“握住钥匙”。陆野 high 以上 50.5% 是同一段长期高压的另一面，已按用户已认可的例外处理。
3. 29 个行为 tag 只有 13 个被选中过。默认船长 OCEAN（A 0.29、N 0.65）让高风险 / 柔和类选项长期吃亏，如 T19 开武器库、T23 原谅、T26 转向母船。这是船长风格映射的结果，不是触发问题；M3 接入观众投票后会改变。
4. 亲和：单调收敛已由 R10 回归解决。剩下两点：
   - 18~21 对仍完全不动，因为没有被选中的 tag 写它们（与风险 3 同源，回归不会制造变化）。
   - 回归让被频繁正向写入的对停在“初值 + 流入 ÷ rate”附近（lin→a_li 约 80），而不是继续升高。如果剧情希望长期陪伴能把信任推到 deep_trust（≥ 80）并稳定在那里，需要调低 rate 或改用 `unwritten`，代价见 3.1 节实验表。
   - 回归后亲和是长小数，CSV 按 4 位小数输出；JSONL 每回合多出 `effects.affinity_regression`（只列偏离初值的对，通常 9~12 条）。
5. 记忆池 100 回合后 active 只剩 ~32%，200 回合 23%（R9 为 30%），大多数运行期记忆在 10~20 回合内衰减进 repressed。这符合 C 的 0.08 衰减，但 M3 快照里可用的 `active_memory_tags` 会偏少。
6. 统计只覆盖 10 个种子、200 回合、默认船长风格；改 `captain_decision_style` 或 `captain_ocean_override` 后需要重跑 `tools\tune_stats.py`。
7. 防饿死欠账（`engine.event_suppressed`）在条件失效期间不衰减，早期攒下的欠账会让事件在很久以后插队（如 ARMORY_REQUEST 攒 3 次即越过 ENGINE_OVERLOAD）。统计里没看到副作用，记录在此。

## 8. 后续任务

这些都涉及新机制或用户可见的剧情表现，需要设计和用户确认，不在本轮调参范围内。

1. ~~亲和向初值回归（解决 (d)）~~：已在 R10 完成（第 3.1 节）。
2. **陆野高压与信物频率**：用户决定保持陆野高压现状（用户已认可的例外）。信物刷屏交给 M3 快照层，只在 `token_trigger.edge` 为 true 的回合输出信物动作。引擎侧不加冷却。
3. **扩充选项覆盖**（风险 3）：M3 投票接入后重跑统计。
