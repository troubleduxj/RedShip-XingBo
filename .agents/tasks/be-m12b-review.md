# M2 调参结论改为严格口径：(b) 部分达成、(d) 未达成，并列出后续任务

这是 be-m12b 的第二轮审查。上一轮的三条 finding 都和调参结论的口径有关：陆野 high 以上越限却被脚本静默豁免、(d) 不检查"单调滑向两端"、(d) 的阈值 6 贴着基线定。本轮实现者没有改任何参数数值，只重写了 `tools/tune_stats.py` 的 (b)(d) 判定，补了 3 个判定测试，在 tuning-report 里把 (b) 改成"部分达成"、(d) 改成"未达成"，写明了探针数据、不采用的理由和 §8 的后续任务，并新增 brief 原文摘录作为豁免来源。审查方重跑统计脚本，产物与实现者的 `final.md` / `final.json` 逐字节一致，退出码 3，和报告一致。

Watch for: (d) 的后续方案只提了"亲和向初值回归"这个新机制，报告说"只调现有数值消除不了"，但 brief 允许改的 events.yaml 条件里，选项级 `requires` 已经支持 `affinity ... below`，这条路没有试过，也没在 §8 里列为备选（confirmed，不阻断）。

**Verdict**: APPROVED

## High-level view

上一轮的三条都已处理，新判定由 `test_tune_stats.py` 的 3 个测试覆盖。(b) 现在对所有人检查 10%–45%，陆野越限记入 `exempted`，但 `pass` 仍为假、结论写"部分达成"，豁免依据指向 `be-m12b-brief.md` 摘录的原文"允许陆野、苏砚偏高"。R9 探针说明能把陆野压回 45% 的只有 `work_inc.lu_ye` 2.8~3.0 这个窄窗口，代价是陆野信物 97~100% 回合触发、母船信号翻倍、阿荔 critical 升到 7~10%。这属于用户可见的剧情取舍，按 brief 的"产品行为保护"条款不该由实现者自行决定，所以保留 2.5 并列为 §8 任务 2，等用户决定。

(d) 去掉了阈值 6，改成任一对单调到 0/100 即判失败，并新增"从不变化"和"单对有升有降"两列。最终参数下每个种子都有 1~5 对单调到端点，30 对里 18~21 对完全不动，只有 lin→zhou 一对有升有降。根因分析可信：会变化的亲和对大多只被正向 tag 写入，这些 tag 所在的微事件由保底规则持续抽取，文档 C 的正向下限 +3 累加几十次就会撞到 100。不足之处在于后续方案只覆盖了新机制，没覆盖 brief 范围内的条件手段。

A1–A4（防饿死、memory_tag 交叉校验、船体满值单一来源、validator 缓存）上一轮已确认有实现和测试，本轮没有改动。人物参数没动：`tag_catalog.yaml`、`init_state.yaml` 在两轮审查之间都没有被修改，`params.yaml` 只新增了一行 R9 注释，统计结果逐字节不变也说明数值没变。改动范围也没越界：backend 之外同期改动的文件都属于并行的 ship3d p3 工作流。

<details>
<summary>Issues (2)</summary>

1. **(d) 后续方案漏了选项级亲和门控** — 报告 §3 R9 和 §8 任务 1 说只调数值消除不了单调到端点，只给了"亲和向初值回归"这个新机制。events.yaml 的选项 `requires` 已支持 `affinity: {..., below: ...}`（`conditions.py` 的 `BELOW`），在 brief 允许的范围内。§8 任务 1 应把它列为备选（例如 MICRO_MEDBAY_ROUND 的 T07 在 lin→a_li 达到 deep_trust 后不可选），并说明它会改变选项可见性、需要用户确认，再和回归机制比较。不阻断。
2. **README 没写 tune_stats 退出码** — README 的退出码说明只覆盖引擎 CLI（0/1/2），`tools\tune_stats.py --brief` 在当前参数下以 3 退出，看起来像出错。在 README 的调参命令旁注明"四个目标全部达成才返回 0，否则 3，当前为 3，见 tuning-report §6"。不阻断。

</details>

<details><summary>Details</summary>

## 统计复现

审查方在 `backend\` 下跑了 `tools\tune_stats.py --md %TEMP%\rv2\final.md --json %TEMP%\rv2\final.json`，退出码 3。SHA256 是 `C08582DC…961AD1` / `3E28EC3A…7DE24`，与 verify.md 记录的和 `out\tune\final.*` 完全相同；逐种子列出的单调到端点的对与报告 §4.5 一一对应。pytest 335 passed 和 fast-forward 20/50/200 的结果按要求直接采信 verify.md，没有重跑。

## (d) 的未尝试手段

报告把 (d) 未达成归结为结构问题，结论是"只调现有数值消除不了"。从数值角度看这没错：文档 C 的正向区间下限 +3，tag 数值不能更小。但 brief 允许改的不只是数值，还包括 events.yaml 的条件，而选项级 `requires` 已经能做亲和门控，现成的例子就是 ENGINE_OVERLOAD 选项 D 的 `affinity: {source: zhou_shenxing, target: lin_zhiwan, at_least: calm}`。对 TAG_CREW_CARE_FOR_LIN、TAG_SU_ROUTE_PEER_REVIEW、TAG_CHEN_ACCOMPANY_ZHOU 所在的选项加一个 `below: deep_trust` 之类的门控，就能让对应的亲和对停在端点以下。这条路也有代价：亲和对会贴着门槛停住，严格 (d) 在技术上通过了，但"有升有降"并没有改善；同时选项在 M3 里会时有时无，改变用户可见的行为。所以不采用是可以的，但 §8 任务 1 应该把它列出来和回归机制比较，让用户在完整的选项里做决定（confirmed：DSL 支持 `below`，选项 `requires` 已在用；likely：门控能消除单调到端点，没有实际跑过）。

</details>

<details>
<summary>File map</summary>

- `backend/tools/tune_stats.py`：(b) 严格判定加 `exempted` / `pass_with_exemption`；(d) 去掉阈值 6，单调到端点即失败；种子表新增"从不变化 / 单对有升有降 / 单调到端点的对"
- `backend/tests/test_tune_stats.py`（新增）：(b)(d) 判定的 3 个测试
- `backend/redship_engine/data/params.yaml`：只加了一行 R9 注释
- `backend/docs/tuning-report.md`：§1 判定口径、§3 R9 探针、§4.5 亲和种子表、§6 结论、§7 风险、新增 §8 后续任务
- `.agents/tasks/be-m12b-brief.md`（新增）：调参目标原文摘录
- `.agents/tasks/be-m12b-verify.md`：第二轮证据
- `backend/out/*`：重跑后的产物，哈希与第一轮相同

工作区不是 git 仓库，没有 diff 可看。以上范围是根据上一轮审查（10-09 00:29）之后的文件修改时间和 verify.md §6 整理的。

</details>
