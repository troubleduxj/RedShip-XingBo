# be-m3 实现计划：LLM 叙事层（snapshot_builder + llm_client）

> 规划日期 2026-10-09。所有命令在 `d:\Projects\redship\backend` 下执行，解释器 `.\.venv\Scripts\python.exe`（3.12.10）。
> 只改 `backend\` 下的文件；任务文档只写 `.agents\tasks\be-m3-*.md/json` 和 `.agents\tasks\task-be-m3\`。`src\`、`public\`、`package.json` 绝不碰，`art\`、`docs\` 只读。
> 根目录已是 git 仓库（基线 6a0d9cd）：**工作流内不执行 git commit / reset / checkout / stash**，只允许 `git status`、`git diff 6a0d9cd -- backend` 核对范围。

## 0. 探索结论（已读代码 / 文档）

- 规则引擎：`rule_engine.RuleEngine.tick()` 在一个 `StateWriter.transaction()` 里跑 S1–S10（检测→选项→auto_agent→tag→回归→衰减→上轮摘要），退出 with 时原子提交；`_build_record` 生成 RoundRecord，M2 记录里 `crew.<id>.token_trigger = {triggered, reasons, edge}`，`edge` 由“上一提交状态 vs 本回合提交状态”派生。
- 写权限：`StateStore.issue_writer()` 一次性，`build_engine` 领取；`test_architecture.py` 用 AST 扫描 `redship_engine/**/*.py`：只有 rule_engine / state_store 可出现 `StateWriter`/`issue_writer`；任何模块不得有模块级可变值（`{}`/`[]`/`set()`…）和 `global`；不得硬编码 6 个船员 id 字符串（config/state_store 除外）和 tag_catalog 中的 tag id（只有 `tags.FALLBACK_*`）。新 `narrative/` 子包自动受这些检查约束。
- `StateView` = `freeze(to_json(state))`（递归 MappingProxyType + tuple），`config.thaw` 可还原为普通 dict。`state_store.from_json(view, cfg)` 可从视图重建一个独立的 GlobalState（深拷贝）。
- params.yaml 已有 `characters.<id>.{name, short, role, core_belief, character_brief, speech_style, token_anchor, forbidden_voice[]}`、`snapshot_required_fields`（C 第六部分 11 个字段）、`vote.preview_seconds 10 / window_seconds 25 / buffer_after_close 2`、`context_templates`、`affinity.mood_labels`、`tag_validator`。`params_schema.json` 顶层及各段 `additionalProperties: false`。
- `tags.TagValidator(cfg.tags, cfg.params).normalize(raw) -> NormalizedTag(tag_id, kind ∈ exact|fuzzy|unknown|critical, score)`，只返回 id，不产生 EffectBundle；`TagResolver` 只接受 `EventOption`。
- `memory_system.token_trigger(view, cid, cfg)`、`emotional_underlay(view, cid, cfg)`、`strongest(view, cid)` 都是只读视图函数。`hashrng.u(seed, round, purpose)` 无状态。
- events.yaml：10 major + 4 micro，`title`、`location`（RoomId）、`actors`、options `{option_id A..D, skeleton_text ≤20 字, causal_tag, requires}`。
- 测试：360 个，约 80 s；`pytest.ini` = `testpaths = tests`、`addopts = -q`（计数要用不带 `-q` 的命令看汇总行）。`test_cli.py::test_injected_failure_exit_2` 统计 `stress_model.natural_stress` 调用次数——fast-forward 路径不能多调用它。
- 依赖：requirements.txt 只有 `PyYAML==6.0.3`、`jsonschema==4.26.0`、`pytest==9.1.1`。venv 未装 httpx / openai。PyPI 可达。
- 环境里 **`OPENAI_API_KEY` 与 `DEEPSEEK_API_KEY` 都已设置**（只检查了存在性，未读取值）。backend 下没有 `.gitignore`、`.env`。

## 1. 关键设计决定（每条附理由）

D1 **回合内两段式：`RuleEngine.preview()` + 不变的 `tick()`。** 用户要求循环顺序是“回合→触发事件→构建快照→阶段1/2→决策→状态更新”，快照必须是决策前的现状。新增 `preview()`：用 `from_json(self._store.view(), cfg)` 得到独立草稿，执行 S1（round+1）、S2、S3、S4 检测、S5 选项，返回 `RoundPreview`（冻结视图 + 事件 + 选项 + 信物标记），草稿直接丢弃，不经过 writer、不提交。随后 runner 照旧调 `tick()`（auto_agent 决策 + 原子提交）。引擎完全确定（无状态哈希 RNG），所以 tick 得到的事件和选项与 preview 相同；runner 仍逐项比对，不一致时在叙事日志写 `preview_mismatch` 警告。理由：不改动 tick 的原子语义和 M1/M2 产物；以后投票接入时只需给 tick 增加“外部选定 option_id”的入口。实现上把 `_m2_stages` 中 S3–S5 抽成 `_detect_stage(draft, round_no) -> (view, detection, options)` 由 tick 和 preview 共用；S2 仍在 tick 里按原顺序调用，fast-forward 路径调用次数不变。

D2 **信物 edge 的口径。** 快照只在 edge 回合写信物指令（用户决定）。快照基于 preview 视图，所以 `RoundPreview.token[cid].edge = triggered(preview 视图) and not triggered(上一提交视图)`，用的是同一个 `memory_system.token_trigger`。它与 JSONL 记录里的 edge（决策后口径）可能不同：决策本身把某人推过阈值时，记录有 edge 而快照没有；下一回合的 preview 与已触发的提交态比较也不会再出 edge。这符合“只在 edge 回合出现、避免刷屏”的决定，作为已知差异写进 README。

D3 **LLM 配置独立成 `data/llm.yaml` + `schemas/llm_schema.json`。** 不放进 params.yaml：params_schema 严格且 M1/M2 测试与 tune_stats 依赖它；叙事配置与规则参数分离，`--fast-forward` 完全不加载 llm.yaml。跨文件校验（预算 ≤ `vote.preview_seconds`、`token_keywords` / `room_labels` 键集合）在 `narrative/llm_config.py` 里做，失败抛 `ConfigError`（CLI 退出码 1）。

D4 **HTTP 层用 httpx 自实现 OpenAI Chat Completions 兼容客户端，不用 openai SDK。** 理由：① 三家服务商都走同一个 `POST {base_url}/chat/completions`；② 需要我们自己控制重试 / 退避 / 时延预算 / JSON 模式降级 / 参数降级，SDK 自带重试会与预算叠加；③ `httpx.MockTransport` 让真实 provider 代码路径（请求体、SSE 流、429/5xx/超时、401）完全离线可测；④ 依赖面小（openai SDK 额外带 pydantic、jiter、distro、tqdm 等）；⑤ 请求头和异常文本由我们自己脱敏，SDK 的异常对象会携带 request/response。锁定版本（2026-10-09 `pip install --dry-run httpx==0.28.1` 实测解析结果，httpx 0.28.1 是 PyPI 最新版）：`httpx==0.28.1`、`httpcore==1.0.9`、`h11==0.16.0`、`anyio==4.15.1`、`certifi==2026.7.22`、`idna==3.20`（`typing_extensions` 已在 venv 4.16.0，若 pip 报需要也照实锁定）。全部写进 requirements.txt 并用 `==`。不引入 python-dotenv / jinja2：.env 用 20 行解析器，模板用 `string.Template`。

D5 **provider 抽象。** `ChatProvider` 协议：`name`、`model`、`async complete(req) -> ChatResponse`、`stream(req) -> AsyncIterator[str]`（结束后 `last_usage`）。两种实现：`MockProvider`（离线确定性，默认）和 `OpenAICompatibleProvider`（openai / deepseek / custom 共用，差异全在配置：base_url、model、api_key_env、token_param、send_temperature、extra_body）。

D6 **两阶段并发、预算即兜底。** 阶段1（情境，不含选项）与阶段2（润色选项）只依赖快照，互不依赖，`asyncio.gather` 同时发出（即“预取”）；每个阶段整体（含重试）包在 `asyncio.wait_for(budget)` 里。两者都必须在 10 s 预告期结束前可用（阶段2 在选项弹出时要显示），所以默认 `stage1_seconds 8.0`、`stage2_seconds 8.0`，加载时校验都 ≤ `vote.preview_seconds`。超预算立即用模板兜底，回合照常继续。

D7 **LLM 输出只是数据。** llm_client 返回不可变的 `Stage1Result` / `Stage2Result`，只写入叙事 JSONL 和 Markdown（以及未来 overlay）。`RuleEngine.tick()` 没有任何参数，runner 也不把任何 LLM 字段传给引擎；规则外 tag 只经 `TagValidator.normalize` 变成注释。

D8 **快照里的 causal_tag。** 文档 B snapshot_schema 的 allowed_options 带 causal_tag；文档 A 说 LLM“不能读取/修改 tag”。调和：快照保留 causal_tag（B 为准），阶段1 提示词完全不含 allowed_options（也就不会泄露选项），阶段2 提示词把 causal_tag 作为“必须原样回传的不透明编号”，用来做 option_id↔causal_tag 双重对应校验；tag 的效果（tag_catalog）永不进提示词。在计划和 README 记为文档冲突调和。

D9 **API key 只来自环境变量。** llm.yaml 只能写 `api_key_env`（变量名）；加载时任何名为 `api_key`/`key`/`secret`/`token`（除 `api_key_env`、`token_param`、`max_tokens` 等白名单）的键，或任何形如 `sk-…`/长随机串的值都拒绝。`.env` 仅在 provider ≠ mock 时读取，且不覆盖已存在的环境变量。

## 2. 文件清单与模块边界

```
backend/
├── .gitignore                       # 新增：.env、.venv/、out/、__pycache__/、.pytest_cache/
├── .env.example                     # 新增：只写变量名 OPENAI_API_KEY= / DEEPSEEK_API_KEY= / CUSTOM_LLM_API_KEY=
├── requirements.txt                 # 加 httpx 及其传递依赖（==）
├── pytest.ini                       # 加 markers: live
├── README.md                        # M3 章节
├── redship_engine/
│   ├── rule_engine.py               # 改：RoundPreview、preview()、_detect_stage 抽取
│   ├── cli.py                       # 改：--run N、--llm、--model、--base-url、--llm-config、--env-file
│   ├── m3_runner.py                 # 新：M3 循环；唯一同时持有 engine 和 narrator 的地方（不在 narrative 包内）
│   ├── narrative/
│   │   ├── __init__.py
│   │   ├── snapshot_builder.py      # build_snapshot / validate_snapshot / snapshot_hash / SnapshotInvalid
│   │   ├── llm_config.py            # load_llm_config → 冻结 LlmConfig；provider 解析与 CLI 覆盖
│   │   ├── secrets.py               # load_dotenv、get_api_key、redact、RedactingFilter
│   │   ├── providers.py             # ChatRequest/ChatResponse/ProviderError、RateLimiter、MockProvider、OpenAICompatibleProvider、build_provider
│   │   ├── prompt_builder.py        # 模板加载与渲染（string.Template），stage1/stage2 messages
│   │   ├── validation.py            # JSON 解析（严格 + 降级抽取）、阶段1/2 校验、tag 扫描、forbidden_voice 检查
│   │   ├── llm_client.py            # NarrativeClient：stage1 / stage2 / stream_stage1 / narrate；重试、退避、预算、兜底
│   │   └── narrative_export.py      # NarrativeJsonlWriter、MarkdownScriptWriter
│   ├── prompts/                     # 中文模板（数据，与代码分离）
│   │   ├── system.md                # 世界观 + 「薪」口吻 + 硬约束
│   │   ├── character.md             # 单角色块
│   │   ├── stage1.md                # 阶段1 指令 + 输出 JSON 格式与示例
│   │   ├── stage2.md                # 阶段2 指令 + 输出 JSON 格式与示例
│   │   └── mock_lines.yaml          # mock provider 的确定性句库
│   ├── data/llm.yaml                # 新
│   └── schemas/
│       ├── llm_schema.json          # 新
│       ├── snapshot_schema.json     # 新（2020-12）
│       ├── stage1_output_schema.json
│       └── stage2_output_schema.json
└── tests/
    ├── conftest.py                  # 改：autouse 禁网（放行回环地址）、live 跳过逻辑、llm 配置 fixture
    ├── test_preview.py
    ├── test_snapshot.py
    ├── test_llm_config.py
    ├── test_providers.py
    ├── test_validation.py
    ├── test_llm_client.py
    ├── test_m3_run.py
    ├── test_narrative_isolation.py
    └── test_llm_live.py             # @pytest.mark.live
```

依赖方向：`cli → m3_runner → {rule_engine, narrative.*}`；`narrative.*` 只能 import 标准库、`httpx`、`jsonschema`、`yaml`、`..config`、`..tags`（TagValidator / FALLBACK_*）、`..memory_system`（只读函数）、`..hashrng`，以及 `..state_store` 中的 `StateView` 类型名。禁止 import `rule_engine`、`StateStore`、`StateWriter`、`from_json`、`m3_runner`、`cli`、`export`。新 AST 测试强制执行（见 §6）。

## 3. 快照：字段映射（文档 B §4 + 文档 C 第六部分）

`build_snapshot(preview: RoundPreview, cfg: Config, llm_cfg: LlmConfig, last_excerpt: str | None) -> dict`，输入只有冻结视图和值对象，输出是全新的普通 dict（`thaw` 深拷贝），再 `validate_snapshot()`。

| 快照字段 | 内容 | 来源 |
|---|---|---|
| `snapshot_version` | `"be-m3-1"` | 本设计 |
| `round` | preview.round | 引擎 |
| `event` | `{event_id, kind, title, location, location_label, actors, trigger_reason}` | events.yaml + 检测；`location_label` 来自 `llm.yaml narrative.room_labels` |
| `narrative_anchor` (B) | `llm.snapshot.narrative_anchor_template` 渲染，例 `第{round}回合·{title}·{location_label}` | B 必填 string |
| `active_memories` (B) | 涉及角色的 active 记忆，强度 ≥ `snapshot.active_memory_min_strength`（默认 0.3），每人最多 `max_memories_per_crew`（3），按强度降序：`{holder, event_id, summary, emotion_bias, strength(3 位小数), trauma}` | 状态 memory.active |
| `emotional_underlay` (B) | 每个涉及角色 `memory_system.emotional_underlay` 的结果，格式 `"{short}：{bias}"` | memory_system |
| `crew_state` (B) | `{cid: 角色块}`，只含涉及角色；角色块见下 | 状态 + params.characters |
| `affinity_preview` (B) | 涉及角色两两有向对 `"src->dst": {value, mood, mood_label}`（mood 用 `affinity.moods` 下界表，label 用 `mood_labels`） | 状态 affinity + params |
| `previous_round_context` (B) | `last_narrative_summary`、`last_decision`、`last_affinity_change`（规则引擎极简摘要，取 preview 前的提交态）；可选 `last_narrative_excerpt` | 状态 engine.previous_round_context；excerpt 由 runner 传入 |
| `allowed_options` (B) | 全部选项 `{option_id, causal_tag, enabled, skeleton_text, requires_reason}`（含 disabled） | preview.options |
| `token_directives` | 只在 edge 为真的角色：`{character_id, token_anchor, instruction}`，instruction 来自 `narrative.token_instruction_template`（“本段叙事必须出现{short}的信物微动作：{token_anchor}”） | preview.token（D2） |

“涉及角色” = 事件 actors ∪ 本回合 token edge 为真的角色，按 `crew_order` 排序。

角色块（C 第六部分 11 个强制字段 + 辅助字段）：

| 字段 | 来源 |
|---|---|
| `character_id` | crew id |
| `character_brief` / `speech_style` / `core_belief` / `token_anchor` | `params.characters.<id>` 同名字段 |
| `forbidden_voice` | `params.characters.<id>.forbidden_voice`（数组） |
| `ocean` | 状态 crew.ocean（= params，I3 保证只读） |
| `current_stress` | 状态 crew.stress（preview 视图，S2/S3 之后） |
| `latent_tension` | 状态 crew.latent_tension |
| `affinity_to_target` | 对其他涉及角色的 `affinity[cid][dst]`，外加 `"captain": captain_projection.to_captain[cid]`（C 第七部分 4：投影只用于口吻） |
| `active_memory_tags` | 该角色全部 active 记忆的 event_id（强度降序） |
| 辅助：`name`、`short`、`role`、`stress_band`（`stress.bands` 下界表）、`token_required`（bool，= 是否在 token_directives） | params / 计算 |

校验：`schemas/snapshot_schema.json`（Draft 2020-12）要求 B 的 7 个顶层字段 + `event`、`token_directives`；`crew_state` 的每个角色块 `required` 写死 11 个字段且字符串 `minLength: 1`、数组 `minItems: 1`（active_memory_tags 允许空数组）、ocean 5 维 ∈ [0,1]。另外 `validate_snapshot` 在运行时再用 `params.snapshot_required_fields` 逐角色检查（两份清单一致由测试保证）。任一失败抛 `SnapshotInvalid(missing=[...])`；llm_client 收到无效快照时**不调用 provider**，两阶段直接兜底，原因 `snapshot_invalid`。

只读：snapshot 是 thaw 出来的新 dict；交给 llm_client 前 `freeze`。测试：改 snapshot（含嵌套）后 `store.view()` 不变；preview 前后状态哈希不变。

`snapshot_hash = sha256(json.dumps(snapshot, ensure_ascii=False, sort_keys=True, separators=(",", ":")))`。

`last_narrative_excerpt`：runner 保存上一个事件回合阶段1 的 `narration`（只在非兜底时），截断到 `snapshot.last_narrative_excerpt_max_chars`（默认 120，末尾加“…”），开关 `snapshot.include_last_narrative_excerpt`（默认 true）。提示词里注明“仅供文风衔接，不是事实来源，状态以快照数值为准”。它不进入任何状态。

## 4. llm_client

### 4.1 输出格式（`schemas/stage*_output_schema.json`，`additionalProperties: false`）

阶段1：
```json
{"broadcast": "薪的系统播报一行", "narration": "情境叙事", 
 "dialogue": [{"speaker": "<crew_id>", "line": "台词"}],
 "token_actions": [{"character_id": "<crew_id>", "text": "信物微动作"}]}
```
阶段2：
```json
{"options": [{"option_id": "A", "causal_tag": "<原样回传>", "text": "润色后的选项"}]}
```

### 4.2 校验（validation.py）

1. 解析：先 `json.loads(text)`；失败则降级：去掉 ``` 代码栅栏，取第一个平衡的 `{…}` 再解析；仍失败 → `invalid_json`。
2. JSON schema（字段齐全、无多余字段、类型）。
3. 长度上限（`llm.limits`，全部可配）：broadcast 60、narration 400、line 60、dialogue ≤ 4 条、token_action 80、option_text 30（字符数）。
4. 阶段1：`speaker` / `character_id` ∈ 涉及角色；每个 `token_directives` 角色必须在 `token_actions` 中且文本含 `narrative.token_keywords[cid]` 任一关键词；非 edge 角色出现信物关键词只记 warning `token_outside_edge`。不暴露选项：narration/broadcast/dialogue 不得包含任一 `skeleton_text`，不得包含 `narrative.stage1_banned_terms`（默认 `[选项, 投票, 请选择]`），不得匹配 `^[A-D][\.、:：]` 形式的选项标号。
5. 阶段2：option_id 集合必须等于 **enabled** 选项集合（无增删、无重复；disabled 选项不润色，原样带出 skeleton_text）；`causal_tag` 必须等于该 option 的 tag；text 非空、≤ 上限；含义保护的基础检查：skeleton_text 中出现的船员称呼（`characters.*.short` 与 `name`）必须仍出现在 text 中，text 不得新增 skeleton 里没有的船员称呼。
6. tag 扫描（两阶段所有字符串）：正则 `(?i)\bTAG_[A-Z0-9_]+\b`。阶段2 中与本选项 causal_tag 相同的回传字段不算；其余命中一律 `TagValidator.normalize(raw)`，记为 `tag_annotations: [{raw, tag_id, kind}]`，并从文本中删除该串；kind = critical 时 `logger.warning`。这不算校验失败、不重试、不产生任何 EffectBundle（“按 TagValidator 兜底且不改状态”）。
7. forbidden_voice 基础检查：对 `dialogue` 中每个 speaker 的台词，检查 `narrative.forbidden_phrases[speaker]`（llm.yaml 中手写的字面短语，如林知晚 `[闭嘴, 滚, 随便你]`、苏砚 `[大概吧, 随便]`、陆野 `[哈哈, 开个玩笑]`、老周 `[委屈, 求求你]` 等）以及 `forbidden_voice` 条目本身的字面出现；命中 → 校验失败 `forbidden_voice` 并重试。**局限**（写进 README 和提示词注释）：forbidden_voice 是语气描述（“多话”“情绪化倾诉”），字面匹配只能拦截明显违例，不能判断语气；含义保护也只检查称呼。真正的风格检查需要人工抽检或后续二次模型评审。

### 4.3 重试、退避、预算、兜底

- 每阶段：`attempt` 从 1 到 `1 + retries`；可重试错误 = 超时（单请求 `timeout_seconds`）、网络错误、HTTP 429/5xx、invalid_json、schema/校验失败；不可重试 = 401/403（`auth_error`）、缺 key（`missing_api_key`）、其他 4xx（`http_4xx`）。
- 退避：`min(backoff.max_seconds, backoff.base_seconds × 2^(attempt-1))`，429 时优先 `Retry-After`（同样封顶）；若剩余预算不够退避，直接停止重试。
- 参数降级（不计入重试次数，每个 provider 实例记住结论）：HTTP 400 且响应体提到 `response_format` → 关闭 JSON 模式改用文本解析；提到 `temperature` → 不再发送 temperature；提到 `max_tokens` → 改用 `max_completion_tokens`（反之亦然）。
- 预算：整个阶段 `asyncio.wait_for(..., budget.stage{1,2}_seconds)`，超时 → `budget_exceeded`。
- 兜底：阶段1 用 `llm.fallback` 模板：`broadcast_template`（`【薪·日志】第{round}回合 {title}，{location_label}。`）+ `narration_template`（`{actors_short}在{location_label}。{last_narrative_summary}`）+ 每个 edge 角色 `token_template`（`{short}{token_anchor}`）；阶段2 用 skeleton_text。结果 `fallback=true, fallback_reason=<最后一个原因>`，同时 `logging.getLogger("redship_engine.narrative").warning("fallback stage=%s round=%s reason=%s", ...)`（经脱敏过滤器）。无论 LLM 如何失败，`narrate()` 都返回结果，不抛异常（只有编程错误例外）。
- 并发与速率：`asyncio.Semaphore(max_concurrency)`；`RateLimiter(requests_per_minute)` 以 `time.monotonic` 实现最小间隔（实例属性，非模块级）。

### 4.4 流式

`NarrativeClient.stream_stage1(snapshot) -> AsyncIterator[StreamEvent]`：`StreamEvent(kind="delta", text=..., provisional=True)` 若干 + 最后一个 `kind="final", result=Stage1Result`。delta 是原始 JSON 片段，仅供打字机效果和首字时延统计，消费者必须在 final 为 fallback 时丢弃已显示内容（docstring 写明）。provider 支持时请求带 `stream: true` 与 `stream_options: {"include_usage": true}`，SSE 逐行解析 `data: {...}` / `data: [DONE]`，只拼接 `choices[0].delta.content`（忽略 DeepSeek 的 `reasoning_content`）；MockProvider 把确定性输出按 `providers.mock.chunk_chars`（默认 16）切片逐块 yield，可选 `chunk_delay_ms`（默认 0）。`llm.stream=false` 时 runner 用非流式 `complete`。阶段2 不流式（选项需整体校验后一次性弹出）。

## 5. 服务商与配置

### 5.1 联网核实（2026-10-09）

| 项 | 值 | 来源 |
|---|---|---|
| DeepSeek base_url（OpenAI 格式） | `https://api.deepseek.com` | [DeepSeek API Docs: Your First API Call](https://api-docs.deepseek.com/)、[Models & Pricing](https://api-docs.deepseek.com/quick_start/pricing) |
| DeepSeek 模型名 | `deepseek-flash`（DeepSeek-V4.1-Flash，默认）、`deepseek-v4-pro`；旧名 `deepseek-v4-flash` 仍可用但已退役 | 同上 |
| DeepSeek 思考模式 | 默认开启；OpenAI 格式用请求体 `"thinking": {"type": "disabled"}` 关闭；思考模式下 temperature 无效 | [Thinking Mode](https://api-docs.deepseek.com/guides/thinking_mode) |
| DeepSeek JSON 输出 | `response_format: {"type": "json_object"}`，两种模型都支持；提示词需包含 json 字样和示例 | [JSON Output](https://api-docs.deepseek.com/guides/json_mode) |
| DeepSeek 价格（每 1M tokens，美元） | deepseek-flash：输入缓存命中 0.003（闲时）/0.006（高峰），未命中 0.15/0.3，输出 0.6/1.2；deepseek-v4-pro：命中 0.022/0.044，未命中 0.66/1.32，输出 1.98/3.96。高峰为工作日 UTC 01–04、06–10 点 | [Models & Pricing](https://api-docs.deepseek.com/quick_start/pricing) |
| OpenAI base_url | `https://api.openai.com/v1`（Chat Completions） | 官方 API 约定，未在本次单独页面复核 → 需用户确认 |
| OpenAI 模型 / 价格（每 1M tokens，短上下文标准价） | `gpt-6-luna` 输入 0.10、缓存 0.01、输出 0.50；`gpt-6.1-sol` 2.00/0.10/10.00；`gpt-6-astra` 10.00/1.00/50.00 | [OpenAI Pricing](https://developers.openai.com/api/docs/pricing)；GPT-6 Luna 价格另见 [Introducing GPT-6 Sol and Luna](https://openai.com/index/introducing-gpt-6-sol-and-luna/) |
| OpenAI 参数注意 | 第三方 issue 报告 GPT-6 Sol/Luna 发送 temperature/top_p 会 400；新模型 token 上限参数为 `max_completion_tokens`；`reasoning_effort: "none"` 可用（模型页提到） | [bifrost #7701](https://github.com/maximhq/bifrost/issues/7701)（非官方）、[GPT-6 Luna 模型页](https://developers.openai.com/api/docs/models/gpt-6-luna)（本次抓取超时，仅见搜索摘要）→ 默认值需用户确认，并由 live 冒烟测试与 400 参数降级兜底 |

内容已改写以符合引用规范。

### 5.2 `data/llm.yaml`（默认值）

```yaml
version: "be-m3-1"
provider: mock                 # mock | openai | deepseek | custom
stream: true
json_mode: true
temperature: 0.8
max_tokens: {stage1: 800, stage2: 300}
timeout_seconds: 6.0           # 单次 HTTP 请求
retries: 2
backoff: {base_seconds: 0.5, max_seconds: 2.0}
max_concurrency: 2
rate_limit: {requests_per_minute: 60}
budget: {stage1_seconds: 8.0, stage2_seconds: 8.0}   # 必须 ≤ params.vote.preview_seconds（10）
dotenv: {enabled: true, path: .env}                  # 相对 backend 目录；只在 provider ≠ mock 时读取
providers:
  mock:     {model: mock-narrator-1, behavior: normal, chunk_chars: 16, chunk_delay_ms: 0}
            # behavior: normal | malicious | invalid_json | timeout | error（演示与测试用）
  openai:   {model: gpt-6-luna, base_url: "https://api.openai.com/v1", api_key_env: OPENAI_API_KEY,
             api_key_required: true, token_param: max_completion_tokens, send_temperature: false,
             extra_body: {reasoning_effort: none}}
  deepseek: {model: deepseek-flash, base_url: "https://api.deepseek.com", api_key_env: DEEPSEEK_API_KEY,
             api_key_required: true, token_param: max_tokens, send_temperature: true,
             extra_body: {thinking: {type: disabled}}}
  custom:   {model: null, base_url: null, api_key_env: CUSTOM_LLM_API_KEY, api_key_required: true,
             token_param: max_tokens, send_temperature: true, extra_body: {}}
limits: {broadcast_max_chars: 60, narration_max_chars: 400, dialogue_max_lines: 4, line_max_chars: 60,
         token_action_max_chars: 80, option_text_max_chars: 30}
snapshot: {include_last_narrative_excerpt: true, last_narrative_excerpt_max_chars: 120,
           active_memory_min_strength: 0.3, max_memories_per_crew: 3,
           narrative_anchor_template: "第{round}回合·{title}·{location_label}"}
narrative:
  room_labels: {engine_control: 轮机控制室, workshop: 维修工坊, ...}   # 23 个，键集合 = params.world.room_ids
  token_keywords: {zhou_shenxing: [扳手], lin_zhiwan: [听诊器], su_yan: [数据卡], a_li: [稻种, 玻璃管],
                   chen_mo: [账本], lu_ye: [钥匙]}                     # 键集合 = crew_order
  forbidden_phrases: {...}                                            # 键集合 = crew_order
  stage1_banned_terms: [选项, 投票, 请选择]
  token_instruction_template: "本段叙事必须出现{short}的信物微动作：{token_anchor}"
fallback:
  broadcast_template: "【薪·日志】第{round}回合 {title}，{location_label}。"
  narration_template: "{actors_short}在{location_label}。{last_narrative_summary}"
  token_template: "{short}{token_anchor}"
output: {narrative_jsonl: narrative_log.jsonl, script_md: narrative_script.md}
```

`custom` 被选中时 `model` 与 `base_url` 必须非空（来自 yaml 或 `--model/--base-url`），否则 ConfigError；`api_key_required: false` 允许本地无 key 服务。`base_url` 必须是 `http(s)://`，末尾斜杠归一；非 https 且非回环地址时 warning（key 会明文传输）。

### 5.3 CLI

- `--run N`：M3 模式，与 `--fast-forward` / `--rounds` 互斥；要求 milestone 2（否则退出码 1）。
- `--llm {mock,openai,deepseek,custom}`、`--model NAME`、`--base-url URL`、`--llm-config PATH`、`--env-file PATH`：只在 `--run` 下生效；与 `--fast-forward` 同用时打印 `note: --fast-forward skips LLM` 到 stderr 并完全不加载 llm 配置。
- 退出码沿用：0 / 1 配置错误（含 llm.yaml、缺 key）/ 2 回滚。缺 key 的报错只写变量名，不写值。

## 6. 权限隔离（架构手段 + 测试）

1. narrative 包拿不到写接口：只接收 `RoundPreview`（冻结视图 + frozen dataclass）和 dict；`m3_runner` 是唯一同时持有 `RuleEngine` 与 `NarrativeClient` 的模块，它只调用 `engine.preview()` / `engine.tick()`（无参数）/ `engine.view()`。
2. 新 AST 测试 `test_narrative_isolation.py`：扫描 `redship_engine/narrative/*.py`，import 只能落在 §2 的白名单；不得出现名字 `StateStore`、`StateWriter`、`issue_writer`、`transaction`、`from_json`、`RuleEngine`、`TagResolver`、`EffectBundle`、`_state`、`_store`、`_writer`。扫描 `m3_runner.py`：不得引用 `TagResolver`、`issue_writer`、`StateWriter`，`tick(` 调用不带参数。
3. 现有 `test_architecture.py` 自动覆盖 narrative 包（模块级可变、global、硬编码船员 id / tag id）。
4. 状态哈希：`state_hash(view) = sha256(canonical json of thaw(view))`。runner 在每个事件的叙事前后各算一次并写进叙事日志；测试断言二者相等。
5. 恶意输出：mock `behavior: malicious` 产出含 `"stress": 100`、额外字段 `set_affinity`、多出选项 E、未知 tag `TAG_SET_STRESS_MAX` / `TAG_KILL_ALL` 的 JSON。断言：校验拒绝或注释化、最终兜底/注释；叙事前后状态哈希相等；**`--run 30 --llm mock`（normal / malicious / invalid_json / timeout 四种 behavior）的 CSV 与仿真 JSONL 与 `--fast-forward 30` 逐字节相同**——这是“LLM 不影响规则引擎”的端到端证明。

## 7. M3 运行模式与输出

`m3_runner.run(engine, cfg, llm_cfg, provider, n, out_dir) -> int`，`asyncio.run` 一个事件循环跑完整个 N 回合：

1. `preview = engine.preview()`；无事件 → 跳到 4。
2. `snapshot = build_snapshot(preview, cfg, llm_cfg, last_excerpt)`；`h0 = state_hash(engine.view())`。
3. `result = await client.narrate(frozen snapshot)`（两阶段并发 + 预算）；`h1 = state_hash(engine.view())`。
4. `record = engine.tick()`（auto_agent 决策 + 原子提交；回滚 → 与 fast-forward 相同的处理和退出码 2）；比对 preview 与 record 的 event_id / 选项。
5. 与 fast-forward 相同地写 `simulation_out.csv`、`simulation_log.jsonl`、控制台行；另写叙事日志和剧本。

`narrative_log.jsonl`（每个事件一行，UTF-8、紧凑 JSON）：
```json
{"round": 12, "event_id": "EVT_ENGINE_OVERLOAD", "title": "动力舱过载",
 "snapshot_sha256": "…", "snapshot_summary": {"actors": [...], "involved": [...], "token_directives": ["<cid>"],
   "enabled_options": ["A","B","C"], "required_fields_ok": true},
 "state_hash_before": "…", "state_hash_after": "…", "provider": "mock", "model": "mock-narrator-1",
 "stage1": {"broadcast": "…", "narration": "…", "dialogue": [...], "token_actions": [...],
            "fallback": false, "fallback_reason": null, "attempts": 1, "json_mode": true,
            "latency_ms": 3, "usage": {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
            "tag_annotations": [], "warnings": []},
 "stage2": {"options": [{"option_id": "A", "skeleton_text": "…", "text": "…", "enabled": true}],
            "fallback": false, "fallback_reason": null, "attempts": 1, "json_mode": true, "latency_ms": 2,
            "usage": {...}, "tag_annotations": [], "warnings": []},
 "chosen_option": "A", "chosen_text": "…", "total_latency_ms": 5, "warnings": []}
```
usage 由 provider 返回（mock 按字符数估算并标 `"estimated": true`；真实服务商不返回时为 null）。错误信息字段全部经 `redact()`。

`narrative_script.md`：标题 + 运行参数（provider、model、seed、回合数，不含任何 key）；每个事件回合：
```
## 第 12 回合 · 动力舱过载（轮机控制室）
> 【薪·日志】……            ← 薪的播报
……情境叙事……（台词逐行：**老周**：……；信物动作用斜体）
选项：
- A. 润色文本（原：skeleton）
- D. ~~skeleton~~（未解锁：requires_reason）
船长的选择：A. 润色文本
（阶段1 兜底：timeout）     ← 仅 fallback 时
```
连续无事件回合合并成一行 `*第 3–5 回合：船上无事。*`。

## 8. 测试清单（默认离线；`pytest -m live` 才跑真实调用）

conftest 新增：autouse fixture 对非 live 测试 monkeypatch `socket.socket.connect` / `connect_ex`，非回环地址抛 `RuntimeError("network disabled in tests")`（Windows 下 asyncio 需要回环 socketpair，必须放行 127.0.0.1/::1）；`pytest_collection_modifyitems` 在 `-m` 表达式不含 `live` 时跳过 live 项；所有涉及 key 的测试先 `monkeypatch.delenv/setenv`，**环境里有真实 key，测试绝不能读取或打印它们**。pytest.ini 增加 `markers = live: real provider smoke test (needs API key)`。

| 文件 | 覆盖 |
|---|---|
| test_preview.py | preview 不改状态（哈希）；preview 的事件/选项与随后 tick 的记录一致（200 回合逐回合）；token edge 口径（D2）；M1 下 preview 报错；fast-forward 调用 `natural_stress` 次数不变 |
| test_snapshot.py | 7 个 B 字段 + 每角色 11 个 C 字段齐全；schema 清单 = `params.snapshot_required_fields`；删任一字段 / 空字符串 → `SnapshotInvalid` 且 provider 调用次数为 0、两阶段兜底 `snapshot_invalid`；信物指令只在 edge 回合出现（200 回合，陆野连续触发段只在首回合出现）；excerpt 开关与截断长度；修改快照不影响 `store.view()`；affinity_to_target 含 captain 投影 |
| test_llm_config.py | 三类 provider 解析出正确 base_url / model / api_key_env / token_param；CLI 覆盖 `--model` `--base-url`；custom 缺 model/base_url → ConfigError；预算 > preview_seconds → ConfigError；llm.yaml 出现 `api_key` 键或 `sk-` 值 → ConfigError；.env 解析不覆盖已有环境变量；缺 key → `missing_api_key`，消息只含变量名 |
| test_providers.py | MockTransport 验证请求体（model、messages、response_format、token_param、temperature 有无、extra_body 合并、stream_options）；SSE 流解析与 `[DONE]`；429 带 Retry-After、500、超时、401 的分类；400 response_format/temperature 降级；Authorization 头值不出现在 ProviderError 文本 |
| test_validation.py | JSON 严格解析 + 代码栅栏/前后杂文降级抽取；阶段2 option_id 不一致 / 新增 / 删除 / 重复 / 超长 / causal_tag 不符 / 新增称呼；阶段1 暴露选项、超长、speaker 非涉及角色、缺 edge 信物；规则外 tag → TagValidator 注释（exact/fuzzy/unknown/critical 各一）且文本中删除、不重试；forbidden_phrases 命中失败，并有一个测试注明语气类条目无法检测（局限） |
| test_llm_client.py | 超时 / 网络错误 / 无效 JSON 的重试次数与最终兜底原因；退避不超过剩余预算；预算超时（provider sleep > budget）→ `budget_exceeded` 且总耗时 ≈ 预算；两阶段并发（总耗时 < 两个预算之和）；`stream_stage1` 在 mock 下产生多个 delta + final，final 与非流式结果相同；mock 固定种子两次运行结果相同（去掉 latency 字段后逐项相等）；API key 不出现在 caplog、异常、叙事 JSONL（用假 key + 回显 Authorization 的 MockTransport） |
| test_m3_run.py | `--run 30 --llm mock` 子进程退出码 0，生成 4 个文件；叙事 JSONL 行数 = 事件回合数，字段齐全；Markdown 含每个事件的播报/叙事/选项/船长的选择；CSV、仿真 JSONL 与 `--fast-forward 30` 逐字节相同（4 种 mock behavior）；同种子两次 `--run` 的叙事 JSONL 去掉 latency 后相同；`--fast-forward` 不构造 provider（monkeypatch `providers.build_provider` 抛错，`cli.main` 仍返回 0）；`--run` + `--milestone 1` → 1；`--llm openai` 且删除 key 环境变量 → 1 且 stderr 不含 key |
| test_narrative_isolation.py | §6 的 AST 白名单 / 禁用名；恶意 mock 前后状态哈希相等；恶意输出的选项文本 / tag 永远不出现在 RoundRecord |
| test_llm_live.py（`@pytest.mark.live`） | openai / deepseek 各 1 个测试：对应 key 存在才运行，否则 skip；每个只发 1 次最小请求（`max_tokens` 32、`retries 0`、阶段2 两个选项），断言返回可解析或合法兜底，打印 provider/model/耗时/usage，不打印 key |

真实调用策略：环境中两个 key 都存在。只在 FEAT-004 执行一次 `.\.venv\Scripts\python.exe -m pytest -m live tests\test_llm_live.py`（共 2 次最小请求），把结果（成功/失败、模型、耗时、usage，不含 key）写进 `.agents\tasks\be-m3-verify.md`；之后的修复/审查迭代不得再跑 live。若失败（例如参数被拒），照实记录，不为通过而反复重试。

## 9. 实施步骤

- [ ] 1. 引擎预览（FEAT-001 前半）：`rule_engine.py` 抽 `_detect_stage`，新增 `RoundPreview`（frozen dataclass：round、view、event、trigger_reason、options、token）和 `RuleEngine.preview()`；不改 tick 的阶段顺序和输出。
      Files: `redship_engine/rule_engine.py`, `tests/test_preview.py`
      Verify: `.\.venv\Scripts\python.exe -m pytest tests\test_preview.py tests\test_tick_m2.py tests\test_cli.py tests\test_tick_m1.py` 全过；`--fast-forward 20 --milestone 1 --out-dir out\m1chk` 的 CSV/JSONL SHA256 仍为 `A3E866F3…AEF2B9` / `BA84B0CD…FECD97D`。

- [ ] 2. 配置骨架与快照（FEAT-001 后半）：完整 `data/llm.yaml`（§5.2）+ `schemas/llm_schema.json` + `narrative/llm_config.py`（schema、跨文件键集合与预算校验、custom 必填、禁止明文 key、CLI 覆盖合并）；`narrative/__init__.py`、`snapshot_builder.py`、`schemas/snapshot_schema.json`。
      Files: 上述 + `tests/test_snapshot.py`
      Verify: `pytest tests\test_preview.py tests\test_snapshot.py tests\test_architecture.py` 全过。

- [ ] 3. 密钥与依赖（FEAT-002）：`secrets.py`；`.env.example`、`.gitignore`；requirements.txt 加锁定依赖并 `pip install -r requirements.txt`；pytest.ini markers；conftest 禁网 fixture 与 live 跳过。
      Files: 上述 + `tests/test_llm_config.py`, `tests/conftest.py`, `pytest.ini`
      Verify: `pip install -r requirements.txt` 成功、`pip freeze` 与 requirements 一致；`pytest tests\test_llm_config.py` 全过；全量 `pytest` 仍 ≥ 360 通过。

- [ ] 4. provider（FEAT-002）：`providers.py`（MockProvider 含 5 种 behavior + `prompts/mock_lines.yaml`；OpenAICompatibleProvider；RateLimiter；`build_provider(llm_cfg, cfg, transport=None)`）。
      Files: `redship_engine/narrative/providers.py`, `redship_engine/prompts/mock_lines.yaml`, `tests/test_providers.py`
      Verify: `pytest tests\test_providers.py tests\test_architecture.py` 全过，无网络访问。

- [ ] 5. 提示词与校验（FEAT-003）：`prompts/system.md|character.md|stage1.md|stage2.md`、`prompt_builder.py`、`validation.py`、`stage1/stage2_output_schema.json`。
      Files: 上述 + `tests/test_validation.py`
      Verify: `pytest tests\test_validation.py`；渲染测试断言 messages 含“JSON”字样、阶段1 不含任何 skeleton_text、无未替换的 `${`。

- [ ] 6. llm_client（FEAT-003）：`NarrativeClient`（stage1、stage2、stream_stage1、narrate；重试、退避、参数降级、预算、并发、兜底、脱敏日志）。
      Files: `redship_engine/narrative/llm_client.py`, `tests/test_llm_client.py`
      Verify: `pytest tests\test_llm_client.py tests\test_validation.py tests\test_providers.py` 全过。

- [ ] 7. M3 运行模式（FEAT-004）：`m3_runner.py`、`narrative_export.py`、`cli.py` 新参数；README M3 章节（运行方式、配置、key 管理、权限隔离、edge 口径、forbidden_voice 局限、文档冲突 D8）。
      Files: 上述 + `tests/test_m3_run.py`, `tests/test_narrative_isolation.py`, `tests/test_llm_live.py`, `README.md`
      Verify: `.\.venv\Scripts\python.exe -m pytest` 全量通过（不带 -q 看汇总，live 全部 skipped）；`.\.venv\Scripts\python.exe -m redship_engine --run 50 --llm mock --out-dir out\m3` 退出码 0；`--fast-forward 50 --out-dir out\m2chk` 的 CSV/JSONL 与 `out\m3` 的同名文件 SHA256 相同；一次 `pytest -m live tests\test_llm_live.py` 并记录结果。

## 10. 工作流拆分

FEAT 工件在 `.agents\tasks\task-be-m3\`（task.json、context.json、features\FEAT-001..004.json），顺序执行：FEAT-001 预览+配置骨架+快照 → FEAT-002 密钥/依赖/provider → FEAT-003 提示词/校验/llm_client → FEAT-004 runner/CLI/输出/隔离/live/README。之后是修复者+审查者循环（判定写 `.agents\tasks\be-m3-review.json`），最后是收尾核对步骤。任何步骤都不执行 git commit。

## 11. 风险与假设

- OpenAI 默认模型和参数（gpt-6-luna、`max_completion_tokens`、不发 temperature、`reasoning_effort: none`）部分来自非官方来源，标为“需用户确认”；400 参数降级 + live 冒烟测试兜底。
- 预算 8 s 对真实服务商偏紧时，结果会是兜底文本而不是卡住；预算可在 llm.yaml 调。
- forbidden_voice 与“含义不变”只能做字面/称呼级检查（§4.2-7），局限写进 README。
- 记忆池后期 active 偏少（tuning-report 风险 5），快照 `active_memories` 常只有 1–2 条；不在本轮调整。
- 投票未接入：D1 的 preview/tick 分离为它预留了位置，本轮不实现。
