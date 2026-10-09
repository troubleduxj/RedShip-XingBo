# be-m12b 文档修订结果

依据：`be-m12b-doc-issues.md` 中“需要用户决定？”为“否”的 19 条。为“是”的 P7、P11、P14、P16、P18、P19 未动，等用户决定。只改了文档，没有动 src\、public\、package.json、backend\。A = `docs/01AI开发提示词.md`，B = `docs/02PRD产品需求文档.md`，C = `docs/03故事背景与船员设定.md`。每份被改的文档末尾都加了“修订记录（be-m12b）”。

| 编号 | 结果 | 位置 / 说明 |
|---|---|---|
| P1 | 已修改 | A、B 开头（项目名下）加一句“角色 id 与压力命名以文档 C 为准……pressure 统一称 stress”；B §5 state_schema 中 crew 的 `pressure` 改为 `stress`。其余正文里的 engineer / pressure 原型示例未逐处改名，由这句话统一口径 |
| P2 | 已修改 | B tag_catalog `TAG_ENGINEER_FORCE_REST`：`soften_risk` → `safe_conservative`；A、B 映射表加入 `safe_conservative: {dim: neuroticism, polarity: high}` |
| P3 | 已修改 | A“semantic_tag → OCEAN 维度映射表”和 B params.yaml `semantic_tag_to_ocean` 改为 `{dim, polarity}`，与后端 params.yaml 的 19 个 key 一致；A“auto_agent打分规则”第 3 步补充 polarity 含义 |
| P4 | 已修改 | B §5 state_schema：`$schema` 改为 2020-12；crew 增加 `latent_tension`；`$defs.memory_entry` 增加 `holder` 并列入 required |
| P5 | 已修改 | B params.yaml“记忆系统”：`memory_base_decay_per_tick: 0.08  # 记忆强度尺度 0~1` |
| P6 | 已修改 | A 里程碑 1 验收：“亲和值在本阶段保持静态（等于 init_state 中的初值）” |
| P8 | 已修改 | B tag_catalog `TAG_ENGINEER_CONTINUE_SHIFT`、`TAG_ENGINEER_FORCE_REST`：删除 `target: captain` 的 affinity_effects（改为 `[]` 并注释原因）；FORCE_REST 的 memory_trigger 改为 `FORCED_REST_RESENTED`；B §2.2 “TAG_ENGINEER_FORCE_REST说明”首句同步改为不满由记忆承载 |
| P9 | 已修改 | B params.yaml 删除“亲和变化步长”5 个参数，改为注释“delta 必须落在文档 C affinity_update 区间内，加载期按 source 校验”；`TAG_MEDIC_ACCOMPANY_SHIFT` 两条 delta 2.0 / 1.0 → 3.0 / 3.0 |
| P10 | 已修改 | C 第五部分及文末 params.yaml：`negative: [-15, -5]` |
| P12 | 已修改 | C 第五部分及文末 params.yaml：`stress_thresholds` 改为 `stress_bands: {calm: 0, elevated: 30, high: 60, critical: 80}  # 下界，左闭右开`，并注明 bands 分档、thresholds 触发两套并存 |
| P13 | 已修改 | B §2.2 心境五档改为下界表（附 YAML 一行 + 下界表格）；B params.yaml“心境阈值”改为 `affinity_moods` 下界表，与后端 `affinity.moods` 一致 |
| P15 | 已修改 | C 第五部分、文末 params.yaml 的 `professional_trust` / `emotional_care`，以及 8.7 的 `emotional_or_professional_trust`，统一为 `trust_profiles`，数值不变 |
| P17 | 已修改 | C 第五部分及文末 params.yaml：删除 `token_trigger.stress_threshold: 70`，注释“信物触发的压力阈值即 danger 阈值（70）” |
| P20 | 未修改 | 前端 `src/types.ts` 问题，由前端工作流处理；本任务只改文档 |
| P21 | 已修改 | `art/ship/xingbo_v4_decks.md`“腹部舱 · 火种库”条目首行补 `RoomId: vault`；文末加修订记录 |
| P22 | 已修改 | B “state_store.py（里程碑1初始代码·修正版）”标题下注明“仅示意，不作为实现基准” |
| P23 | 已修改 | A “TagValidator / TagResolver”加一条：difflib.SequenceMatcher 比率、critical_keywords 归入高危兜底，以及阈值 / 歧义差的判定 |
| P24 | 已修改 | A 里程碑 2 输出改为“里程碑 2 起 memory 列随记忆衰减变化（M1 为静态初值）”；A “CSV固定列顺序”下补一段 47 列固定列集合的说明（旧的 14 列示例保留） |
| P25 | 已修改 | A 里程碑 2 行为、B §3：“每个事件 2~4 个选项，其中至少 2 个始终可用” |
