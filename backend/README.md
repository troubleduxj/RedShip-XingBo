# 《红船·星泊》规则引擎（backend）

Python 规则引擎，里程碑 1（纯数值循环）+ 里程碑 2（记忆、事件、自动决策）+ 里程碑 3（LLM 叙事层）。所有状态变更由规则引擎 + tag 表完成；LLM 只把引擎已经定下的现状和选项写成文字，不改任何状态。设计文档：`.agents/tasks/be-m12-design.md`、`.agents/tasks/be-m3-plan.md`；调参报告：[docs/tuning-report.md](docs/tuning-report.md)。

## 安装

需要 Python 3.12。依赖已精确锁定在 `requirements.txt`：

| 包 | 版本 | 用途 |
|---|---|---|
| PyYAML | 6.0.3 | 数据文件 |
| jsonschema | 4.26.0 | 配置、快照、LLM 输出校验 |
| pytest | 9.1.1 | 测试 |
| httpx | 0.28.1 | M3 调用 OpenAI 兼容接口 |
| httpcore / h11 / anyio / certifi / idna / typing_extensions | 1.0.9 / 0.16.0 / 4.15.1 / 2026.7.22 / 3.20 / 4.16.0 | httpx 的传递依赖 |

不使用 openai SDK、python-dotenv、jinja2（理由见 be-m3-plan D4）。

```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

## 运行测试

```powershell
.\.venv\Scripts\python.exe -m pytest
```

测试目录由 `pytest.ini` 指定为 `tests/`（已带 `-q`），约 2 分钟。默认测试完全离线：conftest 的 autouse fixture 只放行回环地址，并关闭代理环境变量。`@pytest.mark.live` 的真实调用测试默认跳过，只有 `pytest -m live tests\test_llm_live.py` 才运行（每家服务商 1 次最小请求，会产生少量费用）。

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
| `--run N` | 里程碑 3：连跑 N 回合并生成 LLM 叙事（见下文） |

退出码：0 正常；1 配置错误（打印文件和键路径；含 llm.yaml 错误、缺 API key）；2 某回合回滚（JSONL 写一条 `rolled_back`）。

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
| `m3_runner.py` | M3 循环；唯一同时持有 `RuleEngine` 与 `NarrativeClient` 的模块 |
| `narrative/llm_config.py` | 加载校验 `llm.yaml`，解析服务商与 CLI 覆盖，拒绝明文密钥 |
| `narrative/snapshot_builder.py` | 决策前快照（文档 B snapshot_schema + 文档 C 11 个强制字段）、校验、哈希 |
| `narrative/secrets.py` | `.env` 解析、从环境变量取 key、脱敏、日志脱敏过滤器 |
| `narrative/providers.py` | `MockProvider`（离线确定性）、`OpenAICompatibleProvider`（httpx）、速率限制 |
| `narrative/prompt_builder.py` | 读取 `prompts/*.md` 模板并渲染两阶段消息 |
| `narrative/validation.py` | LLM 输出解析与校验（schema、长度、选项集合、称呼、tag 注释、forbidden_voice） |
| `narrative/llm_client.py` | 两阶段并发、重试 / 退避 / 参数降级 / 时延预算 / 兜底 / 流式 |
| `narrative/narrative_export.py` | 叙事 JSONL 与 Markdown 剧本 |
| `tools/tune_stats.py` | 多种子统计与调参目标判定（不属于引擎包） |

## 数据文件（`redship_engine/data/`）

| 文件 | 内容 |
|---|---|
| `params.yaml` | 全部可调数值：值域、阈值、压力动力学、文档 C 的压力 Delta 和信任损益、亲和回归、记忆、事件（冷却、窗口、防饿死）、船长风格及映射、打分权重、角色画像（M3 用） |
| `init_state.yaml` | Round 0：船体、6 人 stress / latent_tension / 房间、6×6 亲和、船长投影、8 条初始记忆 |
| `tag_catalog.yaml` | 29 个行为 tag + 2 个兜底 tag；唯一描述“行为 → 状态修改”的地方。stress 只写 cause 名，数值查 params |
| `events.yaml` | 10 个 major + 4 个 micro；条件只写阈值名（danger / high / calm…），不写数字 |
| `llm.yaml` | M3 叙事层配置（见“里程碑 3”）；`--fast-forward` / `--rounds` 不读取 |

提示词模板在 `redship_engine/prompts/`（`system.md`、`character.md`、`stage1.md`、`stage2.md`，mock 句库 `mock_lines.yaml`），代码里只有组装逻辑。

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

## 里程碑 3：LLM 叙事

每回合顺序：`engine.preview()`（决策前现状：S1–S5 在独立副本上跑，不提交）→ 有事件时构建快照 → 阶段1（情境叙事，不含选项）与阶段2（润色船长指令选项）并发 → `engine.tick()`（auto_agent 决策 + 原子提交，与 `--fast-forward` 完全相同）→ 写出。LLM 失败、超时、输出违规时用模板兜底，回合照常继续。

### 运行

```powershell
# 离线 mock（默认，不联网、不需要 key）
.\.venv\Scripts\python.exe -m redship_engine --run 50 --llm mock --out-dir out\m3
# 真实服务商（key 从环境变量或 backend\.env 读取）
.\.venv\Scripts\python.exe -m redship_engine --run 20 --llm deepseek --out-dir out\m3ds
.\.venv\Scripts\python.exe -m redship_engine --run 20 --llm openai --model gpt-6-luna --out-dir out\m3oa
# 任意 OpenAI 兼容服务
.\.venv\Scripts\python.exe -m redship_engine --run 20 --llm custom --model my-model --base-url http://127.0.0.1:8000/v1 --out-dir out\m3c
```

| 参数 | 说明 |
|---|---|
| `--run N` | M3 模式，与 `--fast-forward` / `--rounds` 互斥；要求 milestone 2（否则退出码 1）；不 sleep |
| `--llm {mock,openai,deepseek,custom}` | 覆盖 `llm.yaml` 的 `provider` |
| `--model NAME` / `--base-url URL` | 覆盖所选服务商的模型 / 接口地址 |
| `--llm-config PATH` | 换用其他 llm.yaml |
| `--env-file PATH` | `.env` 路径（默认 `backend\` 下的 `dotenv.path`）；只在 provider 不是 mock 且 `dotenv.enabled` 时读取，不覆盖已有环境变量 |

`--fast-forward` / `--rounds` 与这些参数同用时，stderr 打印 `note: --fast-forward skips LLM`（或 `--rounds`），完全不加载 llm.yaml、不构造 provider。`--run` 的 CSV、仿真 JSONL、控制台行与同种子 `--fast-forward` 逐字节相同（测试对 mock 的 normal / malicious / invalid_json / timeout 四种行为都做了核对）。

### `data/llm.yaml`

| 键 | 默认 | 说明 |
|---|---|---|
| `provider` | `mock` | mock / openai / deepseek / custom |
| `stream` | true | 阶段1 用流式（SSE）；阶段2 总是整体返回 |
| `json_mode` | true | 发 `response_format: {type: json_object}`；服务商 400 拒绝时自动关闭，改用文本解析 |
| `temperature` | 0.8 | `send_temperature: false` 的服务商不发送 |
| `max_tokens` | stage1 800 / stage2 300 | 按服务商的 `token_param` 发送（`max_tokens` 或 `max_completion_tokens`） |
| `timeout_seconds` | 6.0 | 单次 HTTP 请求 |
| `retries` | 2 | 每阶段重试次数（0–5）；401/403、其他 4xx 不重试 |
| `backoff` | base 0.5 / max 2.0 | 退避 `min(max, base × 2^(n−1))`，429 用 Retry-After（同样封顶） |
| `max_concurrency` / `rate_limit` | 2 / 60 rpm | 并发信号量与最小请求间隔（mock 不限速） |
| `budget` | 8.0 / 8.0 s | 每阶段含重试的总时长，超出即兜底；加载时校验 ≤ `params.vote.preview_seconds`（10） |
| `dotenv` | enabled, `.env` | 见上 |
| `providers.*` | 见下表 | `model`、`base_url`、`api_key_env`（变量名）、`api_key_required`、`token_param`、`send_temperature`、`extra_body`（浅合并进请求体）；mock 另有 `behavior`（normal / malicious / invalid_json / timeout / error）、`chunk_chars`、`chunk_delay_ms` |
| `limits` | 60 / 400 / 4 行 / 60 / 80 / 30 | 播报、叙事、台词行数、每行、信物动作、选项文本的字符上限 |
| `snapshot` | | 是否带上一回合叙事摘录及其长度上限（120）、记忆强度下限 0.3、每人最多 3 条、叙事锚点模板 |
| `narrative` | | 23 个房间中文名（键集合 = `world.room_ids`）、信物关键词、每人 forbidden_phrases、阶段1 禁用词、信物指令模板 |
| `fallback` | | 兜底播报 / 叙事 / 信物动作模板 |
| `output` | `narrative_log.jsonl` / `narrative_script.md` | 叙事输出文件名 |

服务商默认值（2026-10-09 联网核实，来源与价格见 `.agents/tasks/be-m3-plan.md` §5.1）：

| provider | base_url | 默认模型 | 其他 |
|---|---|---|---|
| openai | `https://api.openai.com/v1` | `gpt-6-luna` | `max_completion_tokens`，不发 temperature，`reasoning_effort: none`。**需用户确认**：base_url 未单独复核，模型参数部分来自非官方来源；400 参数降级兜底 |
| deepseek | `https://api.deepseek.com` | `deepseek-flash` | `max_tokens`，`thinking: {type: disabled}` 关闭思考模式；来源 [DeepSeek API Docs](https://api-docs.deepseek.com/) |
| custom | 必填（yaml 或 `--base-url`） | 必填（yaml 或 `--model`） | `CUSTOM_LLM_API_KEY`；本地无鉴权服务可设 `api_key_required: false`；非 https 且非回环地址会告警 |

### API key

- key 只来自环境变量：`OPENAI_API_KEY`、`DEEPSEEK_API_KEY`、`CUSTOM_LLM_API_KEY`（llm.yaml 只写变量名）。也可以把 `.env.example` 复制为 `backend\.env` 填写；`.env`、`.env.*` 已被 `backend\.gitignore` 忽略。
- llm.yaml 中出现疑似密钥的键名（api_key、secret、token…）或值（`sk-…`、`Bearer …`）会被拒绝（退出码 1）。
- 缺 key 时打印 `config error: missing API key env var <NAME>`，退出码 1，不含任何值。
- 异常、日志（`redship_engine.narrative` logger 挂了脱敏过滤器）、叙事 JSONL 中的字符串都经 `secrets.redact`。

### 输出

`--run` 在 `--out-dir` 下写 4 个文件：`simulation_out.csv`、`simulation_log.jsonl`（与 fast-forward 相同）、`narrative_log.jsonl`、`narrative_script.md`。

`narrative_log.jsonl`：每个事件回合一行紧凑 UTF-8 JSON，字段 `round`、`event_id`、`title`、`snapshot_sha256`、`snapshot_summary`（actors、involved、token_directives、enabled_options、required_fields_ok）、`state_hash_before` / `state_hash_after`（叙事前后的状态哈希，必须相等）、`provider`、`model`、`stage1`（broadcast、narration、dialogue、token_actions + 元数据）、`stage2`（options：option_id、skeleton_text、text、enabled + 元数据）、`chosen_option`、`chosen_text`（被选选项的润色文本）、`total_latency_ms`、`warnings`（preview 与 tick 不一致时为 `preview_mismatch`）。两阶段元数据：`fallback`、`fallback_reason`、`attempts`、`json_mode`、`latency_ms`、`usage`（mock 按字符数估算并带 `estimated: true`；服务商不返回时为 null）、`tag_annotations`、`warnings`。同种子两次 mock 运行去掉 `*latency_ms` 后完全相同。

`narrative_script.md`：标题 + provider / model / seed / 回合数；每个事件回合一段 `## 第 N 回合 · 标题（地点）`，含薪的播报（引用块）、情境叙事、台词（`**称呼**：台词`）、信物动作（斜体）、选项（可选的显示润色文本并括注原文；未解锁的显示删除线原文和原因）、`船长的选择：X. 文本`，兜底时注明阶段与原因；连续无事件回合合并为 `*第 a–b 回合：船上无事。*`。

### 权限隔离

- `narrative/` 包只拿冻结的 `RoundPreview` / 快照 dict，拿不到写接口。`tests/test_narrative_isolation.py` 用 AST 检查它的 import 白名单（标准库、httpx、jsonschema、yaml、`..config`、`..tags`、`..memory_system`、`..hashrng`、`..state_store` 中只许 `StateView`、同包模块），并禁止出现 `StateStore`、`StateWriter`、`issue_writer`、`transaction`、`from_json`、`RuleEngine`、`TagResolver`、`EffectBundle`、`_state`、`_store`、`_writer`。
- `m3_runner.py` 是唯一同时持有引擎和叙事客户端的模块，只调用 `engine.preview()`、`engine.tick()`（AST 检查无实参）、`engine.view()`；不引用 `TagResolver` / `StateWriter` / `issue_writer`。
- LLM 结果只写进叙事 JSONL 和剧本。输出中的 `TAG_*` 只经 `TagValidator.normalize` 记为 `tag_annotations` 并从文本删除，不产生任何效果；多出的选项、改写的 causal_tag 会被校验拒绝并兜底。
- 端到端证明：恶意 mock（多余字段 `set_stress` / `set_affinity`、选项 E、未知 tag）跑 30 回合，每个事件叙事前后状态哈希相等，最终状态与同种子 fast-forward 相等，RoundRecord 中不出现选项 E 和这些 tag。
- `test_architecture.py` 自动覆盖新模块：模块级可变值、global、硬编码船员 id / tag id。

### 已知差异与局限

- 信物 edge 口径（plan D2）：快照基于 preview 视图，`edge = triggered(preview) and not triggered(上一提交态)`；JSONL 记录里的 `token_trigger.edge` 是决策后口径。决策本身把某人推过阈值时，记录有 edge 而快照没有，下一回合快照也不会补发。快照只在 edge 回合给信物指令，避免陆野连续几十回合“握钥匙”。M1 记录没有 `edge` 字段，M1 基线逐字节不变。
- 文档冲突调和 D8（causal_tag）：文档 B 的 snapshot_schema 选项带 causal_tag，文档 A 说 LLM 不能读写 tag。后端保留快照中的 causal_tag（B 为准）；阶段1 提示词完全不含选项；阶段2 把 causal_tag 当作必须原样回传的不透明编号，只用来核对 option_id ↔ causal_tag；tag 的效果（tag_catalog）永不进提示词。
- forbidden_voice 与含义检查只做字面级：台词命中 `narrative.forbidden_phrases` 或 forbidden_voice 原文才判违规；“多话”“情绪化倾诉”这类语气描述无法字面检测。选项“含义不变”只检查船员称呼不增不减。更细的风格检查需要人工抽检或二次模型评审。
- 投票未接入：preview / tick 分离为它预留了位置，tick 仍由 auto_agent 决策。

## 尚未实现

- 预留字段：`crew.room_id`（23 个 RoomId，与前端 `ship.config.ts` 一致）、`crew.activity_intent`（M1/M2/M3 恒为 null）、`params.vote`（投票）。

### 与前端 `src/api/ws.ts` 的对接（只写约定）

前端连接 `WS /ws/live`（可用 `VITE_WS_URL` 覆盖），接收 `src/types.ts` 中的 `LiveMessage`，连不上会回退到本地 Mock。后端 M3 计划：

- 新增一个 WS 服务进程，正常模式每个 tick 结束后推送：
  - `{type: "tick", payload: WorldState}`：由本回合 `StateView` 映射。stress 0~100 直接对应；OCEAN × 100 对应前端展示制；`room_id` → `Character.room`；`activity_intent` → activityState（映射在 M3 设计里定）。
  - 回合有事件时推 `{type: "event", ...}`（来自 JSONL 的 `event` 段：title、location、actors、options）；决策推 `{type: "decision", ...}`（chosen_option、causal_tag、得分拆解）。
  - 连接建立时先推一次 `{type: "snapshot", payload: WorldState}`。
- 前置条件：`src/types.ts` 的 RoomId 仍是旧的 5 个房间，需要先换成 `ship.config.ts` 的 23 个（文档问题 P20）。
- WS 端点需要加访问控制（至少只监听本机或校验 token），本轮没有实现任何网络服务。
