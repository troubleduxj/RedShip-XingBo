# be-m12b 文档问题清单

来源：`be-m12-design.md` §16（P1–P25）。文档 A = `docs/01AI开发提示词.md`，B = `docs/02PRD产品需求文档.md`，C = `docs/03故事背景与船员设定.md`。docs 只读，下表“建议修改文本”供用户决定是否改原文。

| 编号 | 所在文档和位置 | 问题 | 后端采用的处理 | 需要用户决定？ | 建议修改文本 |
|---|---|---|---|---|---|
| P1 | A、B 全文 | 角色仍是 engineer / medic / captain、压力叫 pressure，与 C 的 6 人 id 和 stress 不一致 | 全部用 C 的 6 个 id 和 stress 命名（设计 R1、R2） | 否：C 是后写的角色权威来源，A/B 的双人示例只是原型 | A/B 开头加一句：“角色 id 与压力命名以文档 C 为准：zhou_shenxing、lin_zhiwan、su_yan、a_li、chen_mo、lu_ye；pressure 统一称 stress。” |
| P2 | B tag_catalog `TAG_ENGINEER_FORCE_REST` | semantic_tags 含 `soften_risk`，不在映射表里，无法打分 | 换成新增 key `safe_conservative` | 否：纯笔误级，替换不改语义 | 把 `soften_risk` 改为 `safe_conservative`，并在映射表中加入 `safe_conservative: neuroticism (high)` |
| P3 | A / B semantic_tag_to_ocean | 只给维度不给方向，comfort 与 authority_command 同属 agreeableness 但含义相反 | 每个 key 加 polarity（high / low） | 否：不加方向公式无法计算，方向按 A 的倾向表推出 | 映射表改为 `key: {dim: 维度, polarity: high|low}`，例如 `authority_command: {dim: agreeableness, polarity: low}` |
| P4 | B state_schema | 声明 draft-07 却用 `$defs`；缺 latent_tension；全局记忆池没有 holder | 用 2020-12，补 latent_tension、holder 等字段 | 否：schema 技术错误 | `"$schema": "https://json-schema.org/draft/2020-12/schema"`；crew 增加 `latent_tension`；memory 条目增加 `holder` |
| P5 | B params `memory_base_decay_per_tick: 0.8` | 与 C 的 0.08 差 10 倍；强度 0~1 尺度下一回合就清空 | 取 0.08 | 否：0.8 在 C 的尺度下不可用 | `memory_base_decay_per_tick: 0.08  # 记忆强度尺度 0~1` |
| P6 | A 里程碑 1 验收 | “亲和保持静态 50.0”与 C 8.6 矩阵冲突 | 静态值取 C 初值 | 否：M1 只验证静态，初值来源不影响验收目的 | “亲和值在本阶段保持静态（等于 init_state 中的初值）” |
| P7 | C 8.6 | 只有“船长（投影）”列，没有船长→船员的行；3.2 只给老周、林知晚两人的 50 | 船长→船员全部补 50（`from_captain`） | 用户已决定：按建议，已落实（be-m2p）。原判断——是：这是剧情数值，6 人是否都从 50 起由作者定；当前值不参与演化，改了也只影响 M3 叙事 | 在 8.6 后补一行：“船长 → 各船员（投影）：均为 50” |
| P8 | B tag_catalog vs C 8.6 第 7 条 / 第七部分 | B 的 tag 改 `engineer→captain` 亲和，C 规定船长亲和不演化 | 禁止任何 captain 亲和效果；“对船长不满”由记忆承载 | 否：C 是明确的设定约束 | 删除 B 中所有 `→captain` 的 affinity_effects，改为 memory_trigger（如 `FORCED_REST_RESENTED`） |
| P9 | B params 亲和步长；B `TAG_MEDIC_ACCOMPANY_SHIFT` | ±2、+1、+2 落在 C 的 [3,8] / [−15,−5] 之外 | 删步长参数，按每人区间加载期校验 | 否：C 的区间是值域约束 | 删除 `affinity_small_positive` 等步长；示例 tag 的 delta 改为区间内的值（如 +3） |
| P10 | C 第五部分 `affinity_update.negative: [-5, -15]` | 上下界写反 | 写成 [-15, -5] | 否：明显笔误 | `negative: [-15, -5]` |
| P11 | C 初始记忆 8.1~8.4 | 没有 emotion_valence、timestamp、event_id（B 的必填） | event_id ← tag，timestamp 0，valence 由设计补值（−0.3 ~ −0.95） | 用户已决定：按建议，已落实（be-m2p）。原判断——是：emotion_valence 影响打分里的情绪底色项，属于人物情感设定 | 每条初始记忆补 `emotion_valence`，例如 SEPARATION_LEVER `-0.95`、HIDDEN_DATACARD `-0.3`（当前值见 init_state.yaml） |
| P12 | C stress_thresholds | `[0,29]`、`[30,59]` 整数闭区间对浮点有空隙；“高压 60”与 B 的“危险 70”是两套阈值 | 改为左闭右开下界表；bands 用于分档，thresholds 用于触发，两套并存 | 否：只是表达方式，分档含义不变 | `stress_bands: {calm: 0, elevated: 30, high: 60, critical: 80}  # 下界，左闭右开` |
| P13 | B 2.2 心境五档 | 0~25 与 25~40 等边界重叠 | 左闭右开下界表 | 否：表达方式 | `hostile: 0, estranged: 25, calm: 40, trust: 60, deep_trust: 80  # 下界` |
| P14 | C 8.1~8.4 vs 8.7 `memory_decay.trauma` | VAULT_SEALED 是创伤、条目 0.02 但陆野创伤率 0.005；HIDDEN_DATACARD 非创伤 0.03 ≠ 公式 0.048 | 初始记忆用条目值；运行期新建记忆用表值 / 公式 | 用户已决定：按建议，已落实（be-m2p）。原判断——是：两种数都合理，取哪个决定这两条记忆存留多久（VAULT_SEALED 约 33 回合 vs 130 回合） | 在 8.7 注明：“初始记忆以条目上的 decay_rate 为准；trauma 表只用于运行中新建的创伤记忆” |
| P15 | C 第五部分与 8.7 | 信任损益键名不统一：professional_trust、emotional_care、emotional_or_professional_trust | 合并为 `affinity.trust_profiles` | 否：纯命名 | 统一写成 `trust_profiles: {<id>: {gain: x, loss: y}}` |
| P16 | B state / 打分公式 | 有 hull.health、hull_emergency_weight，但没有任何改船体的机制，A 又只允许三个字段改状态 | M1/M2 船体恒为 100，船体项恒为 0 | 用户已决定：按建议，已落实（be-m2p）。原判断——是：船体是否演化、由什么事件改变属于玩法设计 | 二选一：删去 hull 相关项；或在 A 的“可改状态字段”中加入 `hull_delta` 并定义来源 |
| P17 | C 第五部分 `token_trigger.stress_threshold: 70` | 与 B 的危险阈值 70 重复，两处来源 | 合并到 `stress.thresholds.danger` | 否：同值同义 | “信物触发的压力阈值即 danger 阈值（70）” |
| P18 | B `TAG_COOPERATION_FAILURE`、`TAG_CREW_DEFIANCE` | 三个改状态字段全空，选了等于没选 | 在 C 区间内重新赋予效果（T17、T20） | 用户已决定：按建议，已落实（be-m2p）。原判断——是：效果是剧情设计，当前值由后端补写 | 按 tag_catalog.yaml T17 / T20 补全 stress_delta、affinity_effects、memory_trigger |
| P19 | B params `captain_decision_style` vs C 同名块 | 同名键一边是 OCEAN 五维、一边是风格七维 | 名字归 C；新增 `captain_style_to_ocean` 线性映射；B 的五维降为 `captain_ocean_override` | 用户已决定：按建议，已落实（be-m2p）。原判断——是：映射系数（见 backend/README.md 的映射表）决定船长偏好，影响哪些选项被选中 | B 中改名为 `captain_ocean_override`，并引用映射表 |
| P20 | 前端 `src/types.ts` | RoomId 仍是旧的 5 个房间，与 `ship.config.ts` / decks.md 的 23 个不一致；Ocean 是 0~100 展示制 | 后端用 23 个 RoomId；M3 对接时 OCEAN × 100 | 否：前端内部不一致，跟随 ship.config.ts 即可（由前端工作流修改） | `export type RoomId = 'engine_control' \| 'workshop' \| …`（与 ship.config.ts 相同的 23 个） |
| P21 | `art/ship/xingbo_v4_decks.md` | 腹部火种库没有 RoomId，`ship.config.ts` 用 `vault` | 采用 `vault` | 否：沿用已有代码 | 在 decks.md 火种库条目后补 “RoomId: vault” |
| P22 | B 附带 state_store.py 示例 | 从 cwd 读 params；只裁剪 engineer 下界后又整体裁剪；参数和 2 人结构写死 | 仅作参考，不沿用 | 否：示例代码 | 在示例前注明“仅示意，不作为实现基准” |
| P23 | A TagValidator | 给了 similarity_threshold / ambiguity_delta，没有相似度算法和高危判定规则 | 设计 §8.5 定义（difflib 比率 + 关键词） | 否：实现细节，参数仍可调 | “相似度采用 difflib.SequenceMatcher 比率；包含 critical_keywords 时归入高危兜底” |
| P24 | A 里程碑 2 “CSV 增加 memory 字段” vs A 固定 CSV 列 | 固定列已含 memory 列，二者矛盾 | 列集合从 M1 起固定 47 列，M1 输出静态初始值 | 否：不影响功能 | “里程碑 2 起 memory 列随记忆衰减变化（M1 为静态初值）” |
| P25 | A “2~3 个可用选项” vs B “2~4 个选项” | 数量口径不同 | 每个事件 2~4 个选项、至少 2 个无条件可用 | 否：两者可同时满足 | “每个事件 2~4 个选项，其中至少 2 个始终可用” |

需要用户决定的共 6 条：P7、P11、P14、P16、P18、P19。都是剧情 / 玩法数值，后端已给出可运行的默认值，不阻塞 M3。其余 19 条为笔误、表达方式或技术错误，可按建议直接修文档。

用户已决定：6 条全部按建议，已落实（be-m2p）。落实位置：

- P7：C 8.6 补“船长 → 各船员（投影）：均为 50”。后端 init_state `captain_projection.from_captain` 6 人均为 50。
- P11：C 4.1 / 4.2、8.1~8.4、文末 init_state.yaml 的每条初始记忆补 `emotion_valence` / `timestamp: 0` / `event_id`，值取 init_state.yaml。
- P14：C 8.7 注明“初始记忆以条目 decay_rate 为准，trauma 表只用于运行期新建的创伤记忆”。后端 `build_initial_state` 用条目值，`memory_system.decay_rate_for` 只用于运行期新建记忆。
- P16：A 的 TagValidator / TagResolver 一节注明船体保留、M1 / M2 恒为 100，后续 M3 / P4 加 `hull_delta` 和“船体损伤”事件，由 TagResolver 统一处理。后端本轮不实现。
- P18：B tag_catalog 的 `TAG_COOPERATION_FAILURE` / `TAG_CREW_DEFIANCE` 同步为后端 T17 / T20。
- P19：B params.yaml 五维块改名 `captain_ocean_override` 并引用 README 映射表。C 第五部分注明风格参数须经映射。A 打分规则第 1 步同步。
- 各文档末尾追加“修订记录（用户决定 P7/P11/P14/P16/P18/P19）”。
