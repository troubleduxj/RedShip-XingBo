# 后端规则引擎 M1 + M2 设计审查（be-m12 v1）

设计把文档 A/B 的引擎机制和文档 C 的 6 人角色数据合成一套可直接实现的规格：单一 StateStore + 一次性 StateWriter + 深拷贝事务提交，压力自然变化有闭式解可测，29 个行为 tag + 2 个兜底 tag、10 个 major + 4 个 micro 事件都已逐条列出，船长 7 维风格经可配置线性映射得到打分用 OCEAN。冲突调和表 R1–R30 按“角色以 C、机制以 A/B”执行。已逐项复核 latent_tension、6×6 亲和、船长投影列、29 个 tag 的 cause 与亲和区间、8 条初始记忆、创伤衰减表、船长映射与贡献表、闭式解，没有发现数据偏差。

Watch for：记忆 create 后立即被同一 tag 的 cues 强化（confirmed），会让多条新记忆一出生就越过 0.7 阈值；5 名船员的 OCEAN 没有在设计中写出，测试也没有把 OCEAN 钉到文档 C（confirmed）；EVT_MOTHERSHIP_SIGNAL 在默认参数下大概率触发不了（likely）。都不阻断实现，第一项建议在实现前定下来。

**Verdict**: APPROVED

## High-level view

stress_delta 只引用 cause 名、数值由 params 查表，让“每个 Delta 都来自 C”在结构上成立；pressure 旧名只留在来源注释里。B 的亲和步长、0.8 记忆衰减、`soften_risk`、captain 亲和效果都被显式替换或禁止。

硬约束靠架构保证：一次性 StateWriter + 深冻结 StateView，提交前 I1–I7 + schema，OCEAN 与船长投影每次提交比对初值，RNG 无状态。唯一的缺口在加载路径：`--load-state` 读入的状态要到第一次提交才被校验。

记忆两套衰减参数的适用范围写清了：初始记忆用条目值，运行期创伤用 trauma_decay[holder]，运行期普通记忆用 A/B 公式（base 取 C 的 0.08）。create / cue / 衰减的顺序有一处没定死，影响新记忆是否立刻越过 0.7 阈值。

auto_agent 的极性推广保留了 (1 − v)，但“与 A 原式逐字一致”的说法不准确：现在每个 semantic tag 同时计 bonus 和 penalty。船长映射可配置、天然落在 [0,1]，得到 (O .40, C .725, E .43, A .29, N .65)。tag（29+2）和事件（10+4）都超过下限，但母船信号事件在默认参数下几乎走不到。

M1 / M2 共用流水线，`--milestone 1` 作为回归保留；M3 / 前端占位字段齐全。

<details>
<summary>Issues (6)</summary>

1. **create 后被自身 cues 强化** — §7.3 第 2 步没有排除本回合刚创建的记忆，10 个 tag 的新记忆会立即 +0.15（如 FORCED_REST_RESENTED 0.6 → 0.75 越过 0.7 阈值）。在 §7.3 明确“cues 跳过本回合 create 的条目”或明确接受并把 weight 下调。
2. **OCEAN 未写全且无测试** — params 示例只写了老周，其余 5 人“逐字取自 C”；test_config 的逐项核对清单不含 OCEAN。在 §13.1 列出 6×5 表，并在 test_config 中断言 6 人 OCEAN 等于文档 C。
3. **母船信号事件几乎不可达** — su 分支在首次触发前最多累积 1 条负面记忆，lu 分支依赖默认船长不倾向的 T19/T20/T27。给 su 增加一条事件外的负面 cue 路径（如 T09 cues 加 `data_audit`），或在设计里注明该事件在默认参数下预期不触发。
4. **“与 A 原式逐字一致”表述过度** — A 把匹配项和相反项分属不同维度求和，设计对每个 semantic tag 同时计两项。保留公式，把措辞改成“A 未定义匹配 / 相反的判定，本设计按对齐度连续混合两项”。
5. **结构验收第 3 条在归零回合不成立** — 强度被裁剪到 0 的那一回合下降量小于 decay_rate。改成“下降量等于 min(decay_rate, 当前强度)”。
6. **`--load-state` 不校验不变量** — I3/I4 只在提交时检查，加载的状态若 OCEAN 或投影被改，会在第一回合以回滚（退出码 2）而不是 ConfigError 暴露。`StateStore.load` 加载后跑 I2–I7。

</details>

<details>
<summary>Details</summary>

### 文档 C 数据核对

OCEAN 是唯一没有在设计中写出的角色数据（confirmed）。§13.1 只给了老周的 5 维，其余注释为“逐字取自 C”；§7.2 的普通衰减量反推出 5 人的 N 值与 C 一致，但 O/C/E/A 没有任何地方落字。§14.1 test_config 的逐项核对列了 stress、latent_tension、亲和、投影、记忆，唯独没有 OCEAN，而 I3 只保证状态与 params 一致，不保证 params 与 C 一致。抄错一位小数就会悄悄改变打分和衰减，且没有测试能发现。

### 记忆 create 与 cue 的同回合交互

§7.3 的顺序是 create → cues → 衰减，cues 的作用对象是“相关船员的每条 tag_list ∩ cues ≠ ∅ 的记忆”，没有排除第 1 步刚建的条目（confirmed）。而 §8.7 中 10 个 tag 的 create.tag_list 与自己的 cues 有交集：

```
T02  FORCED_REST_RESENTED  0.6 → 0.75   (≥ 0.7，立即进入 emotional_underlay)
T11  GUILT_SHARED          0.6 → 0.75
T23  FORGIVENESS           0.8 → 0.95
T26  COURSE_TO_WRECK       0.6 → 0.75
T27  VAULT_REOPENED        0.6 → 0.75
T01/T04/T13/T14/T24        0.4–0.5 → 0.55–0.65
```

这直接改变 `memory_active` 条件、emotional_underlay 和 M3 信物触发的结果，tag 表里的 weight 也就不再是“创建时强度”。两种处理都说得通，但实现者会各自猜一种，test_memory 的“重复 create 只刷新”“cue 封顶 1.0”用例也会因此写出不同的期望值。

### 事件可达性

EVT_MOTHERSHIP_SIGNAL 只靠 `memory_accumulation`（窗口 8 回合内 ≥ 2 条 last_touched 非空的负面 active 记忆）触发（likely 不可达）。苏砚的两条负面初始记忆里，HIDDEN_DATACARD 只被 T24 的 `data_audit` 戳到，而 T24 本身就是这个事件的选项；苏砚在事件外也没有任何负面记忆会被创建，所以 su 分支在首次触发前最多是 1。陆野分支要靠 T19 / T20 / T27 新建负面记忆，按 §10.3 贡献表默认船长在 ARMORY_REQUEST 里给 T18 的 OCEAN 分约 8.24，远高于 T19 的 3.64 和 T20 的 2.24；陆野的 T22 只是 cue SEPARATION_LEVER，计 1 条。没有完整跑过压力和亲和项，但 OCEAN 差距明显，50 回合内触发的可能性很低。§14.2 的验收不要求每个事件都触发，所以不阻断，但这是 C 8.8 里“苏砚 ×「薪」”这条长线的入口事件。

### auto_agent 公式表述

§10.3 对每个 semantic tag 计 `M·a + P·(1 − a)`，高极性时为 `M·v + P·(1 − v)`。文档 A 原式是“Σ 匹配维度 M·v + Σ 相反维度 P·(1 − v)”，两项按维度是否匹配分开求和，单个 tag 只落一项。设计说“与 A 原式逐字一致”不准确（confirmed）：现在每个 tag 都同时拿 bonus 和 penalty。由于 A 没给“匹配 / 相反”的判定（P3），连续混合是可辩护的解释，保留了 (1 − v) 这一关键修正，也满足“低值船长强烈排斥相反方向”的意图；问题只在措辞，不在公式。§10.3 的贡献表 10 行数值都已复算无误。

### 不变量与加载路径

I1–I7 只挂在 transaction 退出（§5.4），`StateStore.load(path, cfg)` 的描述只有 JSON 读取（likely 未校验）。`--load-state` 读入一个 OCEAN 或 captain_projection 被手改过的文件时，第一回合提交会因 I3/I4 失败，表现成退出码 2 的 TickRolledBack，而这其实是配置 / 输入错误。在 load 之后立即跑 I2–I7 并抛 ConfigError，退出码语义才和 §11.4 一致。

§14.2 结构验收第 3 条要求未被 cue 的回合下降量“恰为 decay_rate”，在强度被裁剪到 0 的那一回合不成立（confirmed），测试按字面写会在 50 回合内对 decay_rate 较大的记忆误报。

</details>

<details>
<summary>File map</summary>

- `.agents/tasks/be-m12-design.md` — 被审查的设计文档 v1（§0–§16，含冲突调和表、模块划分、数据结构、tick 流程、tag / 事件清单、auto_agent、配置规格、测试与验收、文档问题表）。
- 对照依据（只读）：`docs/01AI开发提示词.md`、`docs/02PRD产品需求文档.md`、`docs/03故事背景与船员设定.md`、`art/ship/xingbo_v4_decks.md`。

</details>
