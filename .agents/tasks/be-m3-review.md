# be-m3 LLM 叙事层：preview 快照、两阶段 llm_client 与 --run 模式

审查轮次：第 1 轮（2026-10-09 23:55）。范围：`git diff 6a0d9cd -- backend` 加未跟踪新文件。

这次改动给规则引擎加了一层只读的 LLM 叙事。`RuleEngine.preview()` 在已提交状态的独立副本上跑 S1–S5，产出决策前的冻结视图。`snapshot_builder` 用它拼出文档 B 的快照（7 个字段）和每个涉及角色的 11 个 C 字段。`NarrativeClient` 并发跑阶段1（情境叙事）和阶段2（润色选项），带重试、退避、参数降级、预算和模板兜底。openai、deepseek、custom 共用一个基于 httpx 的 OpenAI 兼容 provider。`--run N` 先叙事再照常 `tick()`。我复核过：CSV 和仿真 JSONL 与 `--fast-forward` 逐字节相同，M1 基线 SHA256 没变，全量测试 675 passed、2 skipped（live）。

Watch for：真实服务商的阶段1 很可能在 6 s 单请求超时内跑不完（likely），也就是默认配置下真实叙事大多会走兜底。OpenAI 路径在 live 冒烟里没有拿到任何响应，默认模型和参数还需要用户确认（confirmed）。剩下的都是会多触发几次重试或兜底的校验粗糙点，不影响状态，也不会让回合卡住。

**Verdict**: APPROVED

## High-level view

引擎只多了 `preview()`，并且把 S3–S5 抽成 tick 和 preview 共用的 `_detect_stage`。tick 本身没动。叙事层只拿得到冻结视图和普通 dict，AST 测试把它的 import 限死在白名单里。所以“LLM 改不了状态”是结构上保证的，不靠约定。

快照缺 B 字段或角色缺 C 字段时直接兜底（`snapshot_invalid`），不调用 provider。信物指令只在 preview 口径的 edge 回合出现。它和 JSONL 里决策后口径的 edge 可能差一回合，README 写明了这一点（D2）。

两个阶段各有一个 8 s 预算（加载时校验不超过 10 s 的预告期），每次请求另有 6 s 超时。不管哪一步失败都会落到模板兜底，`narrate()` 不会抛出。阶段1 的提示词不含选项，输出会查 skeleton、禁用词和选项标号有没有泄露。阶段2 的 option_id 集合必须正好等于 enabled 集合，causal_tag 必须原样回传。自由文本里的 `TAG_*` 只经 `TagValidator` 记成注释，不产生任何效果。问题出在流式阶段1：6 s 超时限的是整个流的总时长，不是首包或空闲时间。

key 只来自环境变量或 `.env`（不覆盖已有变量）。llm.yaml 里出现明文 key 的迹象，加载时就会被拒绝。错误、日志和叙事 JSONL 都会脱敏。依赖用 `==` 锁定。测试默认禁网，live 测试只有显式 `-m live` 才跑。

## 重点核对项（第 1 轮）

| 项 | 结论 | 依据 |
|---|---|---|
| 快照 B 7 字段 / 每角色 C 11 字段，缺字段不生成 | 通过 | `snapshot_schema.json` required；`validate_snapshot` 按 `snapshot_required_fields` 二次检查；`_run_stage` 先校验，失败时 provider 0 次调用 |
| 信物只在 edge 回合 | 通过 | `token_directives` 只取 `preview.token[cid].edge`；口径差异见 README D2 |
| 阶段1 不暴露选项 / 阶段2 option_id 一一对应 | 通过 | stage1 提示词不含 allowed_options；skeleton / 禁用词 / 标号检查；stage2 查重复 id、集合相等、causal_tag 一致 |
| 规则外 tag → TagValidator，不改状态 | 通过 | `_TagScanner` → `normalize` → `tag_annotations`；恶意 mock 前后状态哈希相等 |
| forbidden_voice 检查与局限说明 | 通过（minor 5） | 字面匹配；README 和 validation docstring 写明了局限 |
| 重试 / 超时 / 预算 / 兜底，回合永远继续 | 通过（minor 1、3、4） | `narrate()` 只对编程错误抛出；四种 mock 行为下 `--run` 退出码都是 0 |
| 流式接口 | 通过 | `stream_stage1`（delta + final）；SSE 解析；runner 接缝测试 |
| 三类服务商；DeepSeek `https://api.deepseek.com` / `deepseek-flash` | 通过（minor 2：OpenAI 待确认） | `llm.yaml`；custom 必须给出 model 和 base_url |
| key 只来自环境变量，不进文件 / 日志 / 异常 / 报告 | 通过 | `get_api_key`、`redact`、`RedactingFilter`；源码只有假 key，out 目录 0 个命中 |
| `.env.example`、`.gitignore` | 通过 | 只有变量名；`.env` 和 `.env.*` 被忽略，`.env.example` 不被忽略 |
| 依赖用 `==` 锁定 | 通过 | requirements 7 个新包，与 `pip freeze` 一致 |
| `--run` / `--llm` / `--model` / `--base-url`；`--fast-forward` 不调用 LLM | 通过 | `test_fast_forward_never_builds_provider`（`build_provider` 和 `load_llm_config` 都被替换成直接报错的桩） |
| narrative 拿不到写接口；恶意输出状态哈希不变；`--run` 与 `--fast-forward` 字节一致 | 通过 | AST 白名单测试；本轮复核 50 回合 CSV `5F83171B…`、JSONL `F9E83C9D…` 两边相同 |
| M1 基线 SHA256 不变 | 通过 | 本轮复核 `A3E866F3…AEF2B9` / `BA84B0CD…FECD97D` |
| 没有越界到 src / public / package.json / art / docs | 通过 | 工作区改动只在 backend 和 .agents；3564d75、9987c84 是 ship3d 工作流的提交 |
| 测试默认离线 | 通过 | 本轮 `pytest`：675 passed、2 skipped（live），268 s；没有运行 `-m live` |

<details>
<summary>Issues (6)</summary>

1. **流式阶段1 被 6 s 单请求超时截断**：`timeout_seconds` 管的是整个流，真实服务商写 400 字叙事很可能超时，第二次尝试只剩约 1.5 s。建议流式请求只靠 httpx 的读空闲超时，总时长交给阶段预算；`limits` / `max_tokens` / 预算怎么取舍，需要用户手动跑一次真实阶段1 再定。
2. **OpenAI 默认配置没有验证**：live 冒烟 20 s 内没有任何响应（`budget_exceeded`）。正式使用前，需要用户确认 `gpt-6-luna`、`max_completion_tokens`、`reasoning_effort: none` 和本机到 api.openai.com 的连通性。
3. **速率限制吃掉阶段2 预算**：默认 60 rpm 是“两次请求至少间隔 1 s”，并发发出的阶段2 总要晚 1 s，这 1 s 算在它的 8 s 预算里。建议改成允许小突发的令牌桶，或者把每回合的两次请求当作一次突发放行。
4. **finish_reason=length 没有处理**：输出被截断后，会按 schema / invalid_json 用同样的 max_tokens 重试，结果一样失败（DeepSeek live 就是这样）。建议识别 `finish_reason == "length"`，直接兜底或调高 token 上限，不要原样重试。
5. **单字禁用短语误伤**：林知晚的 forbidden_phrases 里有 `滚`，台词里出现“滚动”“翻滚”也会判 forbidden_voice。建议改成多字短语，或者给单字加边界规则。
6. **称呼检查不认“林医生”**：events.yaml 的 skeleton 常用“林医生”，但称呼表只有 name / short。删掉“林医生”查不出来，改写成“林知晚”反而被当作新增称呼拒掉。建议在 params 或 llm.yaml 里给角色加别名表。

</details>

<details>
<summary>Details</summary>

### preview / tick 分离与字节一致性

`preview()` 在 `from_json(committed)` 的副本上执行 S1–S5，然后丢掉副本。所以 M3 下每回合会多调一次 `natural_stress`（只作用在副本上）。fast-forward 不调 preview，计数测试不受影响。preview 和 tick 结果是否一致，完全靠引擎的确定性来保证。万一不一致，runner 只写一条 `preview_mismatch` 警告，叙事照用 preview 的选项。本轮重跑的证据：`--run 50 --llm mock` 与 `--fast-forward 50` 的 CSV 都是 `5F83171B…`，JSONL 都是 `F9E83C9D…`；M1 仍是 `A3E866F3…` / `BA84B0CD…`。

```
cli --run ─► m3_runner ─┬─► engine.preview() ──► RoundPreview (frozen)
                        │         │
                        │         ▼
                        │   snapshot_builder ──► dict ──freeze──► NarrativeClient ──► provider
                        │                                              │
                        │                     Stage1Result / Stage2Result (data only)
                        │                                              ▼
                        ├─► engine.tick()  (no args)          narrative_log.jsonl / script.md
                        └─► CSV / sim JSONL (same as --fast-forward)
```

### 两阶段时延：流式超时与速率限制

`_call` 把 `_send` 整个包在 `asyncio.wait_for(timeout_seconds)` 里（confirmed，`llm_client.py` `_call`）。到了流式阶段1，这 6 s 限的就是首包加完整生成的总时长。阶段1 默认 `max_tokens: 800`，输出上限是 narration 400 字、台词 4×60 字、播报 60 字，再加 JSON 结构。DeepSeek live 的阶段2 生成 64 token 用了 2.5 s（包含首包时间），按这个速度推算，完整的阶段1 输出很可能超过 6 s（likely）。超时后退避 0.5 s 再试，离 8 s 预算只剩约 1.5 s，第二次尝试基本没用。httpx 客户端已经用 `timeout=6` 管住了每次读的空闲时间，所以流式路径可以去掉外层的总时长限制，只留阶段预算。即便这样，8 s 够不够写完一段 400 字的叙事仍是产品取舍，需要用户手动跑一次真实阶段1 来定。

`RateLimiter` 按 60/rpm 秒的最小间隔放行（confirmed）。阶段1 和阶段2 同时进入 `_call`，后到的那个要等满 1 s，这段等待算在它自己的阶段预算里。verify 记录里已经提到这一点。mock 不经过限速，所以离线测试测不出来。

### LLM 输出校验的粗糙点

被改写的 causal_tag 和多出来的选项 E 不走 TagValidator，而是让整次输出被拒、走兜底。只有自由文本里的 `TAG_*` 才会被注释后保留。两条路都不碰状态：恶意 mock 跑 30 回合，叙事前后的状态哈希相同，最终状态等于 fast-forward。

有几处校验会造成无谓的重试。`provider.complete` 返回了 `finish_reason`，但 llm_client 没有用它（confirmed）。被截断的输出只会被判成 schema / invalid_json，然后用同样的 max_tokens 再请求一次，DeepSeek live 那次就是 64 token 用满后判 `schema`。forbidden 检查是子串匹配，`lin_zhiwan: [闭嘴, 滚, 随便你]` 里的 `滚` 会命中“滚动”“翻滚”（confirmed）。称呼检查只认 `name` / `short`，而 events.yaml 里多处 skeleton 写的是“林医生”（如“林医生，继续疏导全员”）。LLM 把它改写成“林知晚”会被判 `name_changed: added`，把称呼整个删掉反而查不出来（confirmed）。这些问题的后果都只是重试或兜底。forbidden_voice 只能做字面检查，这个局限 README 和 validation 的 docstring 里都写了。

### 服务商配置与 key 管理

DeepSeek（`https://api.deepseek.com`、`deepseek-flash`、`thinking: disabled`）在 live 里通过了鉴权，参数也都被接受。OpenAI（`https://api.openai.com/v1`、`gpt-6-luna`、`max_completion_tokens`、不发 temperature、`reasoning_effort: none`）那次 20 s 内什么都没收到，模型名、参数和网络哪一项出了问题都无法排除。plan 和 README 都把它标成“需用户确认”。对 custom 来说，非 https 且非回环的 base_url 只会打 warning，不会被拒绝。用户自己配一个明文 http 端点，key 就会明文发出去。

本轮扫描了 backend 源码和 out 目录：key 形字符串只出现在 conftest 和 test_llm_config 的假 key 里，out 目录里一个都没有，也不存在 `.env` 文件。

### 范围与测试

工作区里的改动只在 `backend/` 和 `.agents/tasks/`。基线之后的两个提交（3564d75、9987c84）改的是 `src/ship3d` 和 `art/ship`，属于另一个 ship3d 工作流。没有测到的有两项：真实服务商下阶段1 的流式时延，以及限速和并发同时作用时阶段2 的时序。前者只能手动跑 live，后者可以用注入时钟的测试来补。

</details>

<details>
<summary>File map</summary>

- `backend/redship_engine/rule_engine.py`：`RoundPreview`、`preview()`、抽出的 `_detect_stage`
- `backend/redship_engine/cli.py`：`--run`、`--llm`、`--model`、`--base-url`、`--llm-config`、`--env-file`，LLM 模块延迟导入
- `backend/redship_engine/m3_runner.py`：M3 循环、preview/tick 比对、状态哈希
- `backend/redship_engine/narrative/snapshot_builder.py`：快照构建、校验、哈希
- `backend/redship_engine/narrative/llm_config.py`：llm.yaml 加载、明文密钥扫描、provider 解析
- `backend/redship_engine/narrative/secrets.py`：.env、环境变量取 key、脱敏
- `backend/redship_engine/narrative/providers.py`：MockProvider、OpenAICompatibleProvider、RateLimiter
- `backend/redship_engine/narrative/prompt_builder.py`：模板渲染
- `backend/redship_engine/narrative/validation.py`：输出解析与校验、tag 注释
- `backend/redship_engine/narrative/llm_client.py`：两阶段、重试、预算、兜底、流式
- `backend/redship_engine/narrative/narrative_export.py`：叙事 JSONL 与 Markdown 剧本
- `backend/redship_engine/prompts/*`：中文提示词与 mock 句库
- `backend/redship_engine/data/llm.yaml`、`schemas/{llm,snapshot,stage1_output,stage2_output}_schema.json`：新配置与 schema
- `backend/requirements.txt`、`pytest.ini`、`.env.example`、`.gitignore`、`README.md`：依赖锁定、live marker、密钥文件约定、M3 文档
- `backend/tests/*`：conftest 禁网与 live 跳过，9 个新测试文件和共用样例

完整 diff：`git -C d:\Projects\redship diff 6a0d9cd -- backend`，再加 `git status --short` 列出的未跟踪文件。

</details>
