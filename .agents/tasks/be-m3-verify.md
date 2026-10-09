# be-m3 验证记录

本文件不含任何 API key 值。命令都在 `d:\Projects\redship\backend` 下执行，解释器 `.\.venv\Scripts\python.exe`。

## FEAT-004 离线验证（2026-10-09）

| 项 | 命令 | 结果 |
|---|---|---|
| 全量测试 | `python -m pytest` | 674 passed, 2 skipped（2 个 live 测试默认跳过），147 s |
| M3 mock 运行 | `python -m redship_engine --run 50 --llm mock --out-dir out\m3` | 退出码 0；4 个文件；叙事 JSONL 14 行（= 50 回合中的事件回合数） |
| M2 对照 | `python -m redship_engine --fast-forward 50 --out-dir out\m2chk` | 退出码 0 |
| M3 与 M2 字节一致 | `Get-FileHash` | 两边 `simulation_out.csv` 都是 `5F83171BC9B27B102BD4FD5F26EAF97950DE65B32590EC4C5C7171C4D449773B`，`simulation_log.jsonl` 都是 `F9E83C9D369D480F40967FC0D99A22999BBC27C0EE049223CCCE7BEB57D340A2`（与 FEAT-001 的 m2base 相同） |
| M1 基线 | `python -m redship_engine --fast-forward 20 --milestone 1 --out-dir out\m1chk` | CSV `A3E866F3344ECCE59E5FA987E2EE05F23F03A1A08907468F05A1D12EE3AEF2B9`，JSONL `BA84B0CD838A2C2F529FCCC2FC122033A2071B1373059DB725FD0A069FECD97D`，不变 |

## 真实调用

只运行了一次：`python -m pytest -m live tests\test_llm_live.py -s`（2026-10-09 22:4x，本机）。结果：2 passed（23.4 s）。测试的合格标准是“返回结果或合法兜底”，两家都走到了兜底，下面照实记录。

每家只发 1 次请求：只调阶段2（固定小快照：第 4 回合 MICRO_MEDBAY_ROUND，2 个选项），`retries 0`，`max_tokens` stage1 32 / stage2 64，`timeout_seconds` 与 `budget` 都是 20 s（测试临时把 `vote.preview_seconds` 调到 20 以通过预算校验），`json_mode` 开。测试给 `provider.complete` 包了一层计数，第二次调用会直接报不可重试错误，所以参数降级也不会发出第二个请求；两家的 `requests` 计数都是 1。请求走 httpx 默认 `trust_env`，所以会用本机代理设置。

| 服务商 | 模型 | base_url | 耗时 | usage | 结果 |
|---|---|---|---|---|---|
| openai | gpt-6-luna | https://api.openai.com/v1 | 20000 ms | null | 兜底，`budget_exceeded`：20 s 内没有收到完整响应，attempts 1，没有 HTTP 状态码和响应体。无法判断原因是网络/代理、服务端慢，还是模型名/参数有问题（模型名和参数本来就标着“需用户确认”）。 |
| deepseek | deepseek-flash | https://api.deepseek.com | 2485 ms | prompt 882、completion 64、total 946（prompt_cache_hit 0 / miss 882） | 收到 HTTP 响应（鉴权、模型名、`thinking: disabled`、`response_format` 都被接受，没有 400），但兜底 `schema`：completion 正好用满 64 token 的上限，输出很可能被截断，没通过 stage2 输出 schema。attempts 1，warnings `["attempt 1: schema"]`。 |

结论与建议（未再运行任何真实调用）：
- DeepSeek：连接、鉴权和请求参数都可用。64 token 装不下两个润色选项的 JSON。默认 `max_tokens.stage2: 300` 应该够用，正式运行前需要确认。
- OpenAI：这次冒烟测试没有证明 OpenAI 可用。需要用户确认 `gpt-6-luna`、`https://api.openai.com/v1`，以及本机到 api.openai.com 的连通性（代理），再决定是否另外做一次手动验证。
- 按约定，后续修复和审查迭代不得再运行 live。

## 集成验证 / 第 1 轮（2026-10-09）

没有运行 live，没有读取或打印真实 key。探针只用假 key（`sk-test-FAKEKEY…`、`probe-fake-custom-key-…`），只连 httpx.MockTransport 或本机回环。

| 项 | 命令 | 结果 |
|---|---|---|
| 全量测试（改动前） | `python -m pytest` | 674 passed, 2 skipped（live），198 s |
| 全量测试（加接缝测试后） | `python -m pytest` | 675 passed, 2 skipped（live），258 s |
| M3 mock | `--run 50 --llm mock --out-dir out\m3` | 退出码 0；4 个文件；叙事 JSONL 14 行 |
| M2 对照 | `--fast-forward 50 --out-dir out\m2chk` | 退出码 0 |
| M3 = M2 | `Get-FileHash` | 两边 `simulation_out.csv` 都是 `5F83171BC9B27B102BD4FD5F26EAF97950DE65B32590EC4C5C7171C4D449773B`，`simulation_log.jsonl` 都是 `F9E83C9D369D480F40967FC0D99A22999BBC27C0EE049223CCCE7BEB57D340A2` |
| M1 基线 | `--fast-forward 20 --milestone 1 --out-dir out\m1chk` | CSV `A3E866F3344ECCE59E5FA987E2EE05F23F03A1A08907468F05A1D12EE3AEF2B9`，JSONL `BA84B0CD838A2C2F529FCCC2FC122033A2071B1373059DB725FD0A069FECD97D`，不变 |
| 叙事输出确定性 | 两次 `--run 50` | `narrative_script.md` 两次都是 `33F5CC01EBABA7FFC35E82A2738F3A87D00CDD228F0BE4B816141907566FBAD9`；`narrative_log.jsonl` 哈希不同，只因 `*latency_ms`（测试已按去掉 latency 后比较） |

接缝探针（临时脚本，已删除）：

- 真实 provider 代码路径 + 流式：in-process 跑 50 回合，`provider=deepseek` 配置，`OpenAICompatibleProvider` 走 httpx.MockTransport，阶段1 以 SSE 返回（含 `reasoning_content` 和空 choices 的 usage 块），内容由 MockProvider 按当前快照生成。结果：14 个事件、14 次流式 + 14 次非流式请求，0 次兜底，`json_mode` true，usage 取自 SSE usage 块，请求体带 `thinking: {type: disabled}` 和 `response_format: json_object`，输出文件不含假 key；CSV / 仿真 JSONL 与 fast-forward 50 相同（`5F83171B…` / `F9E83C9D…`）。
- custom + 网络失败：`--run 12 --llm custom --model probe-model --base-url http://127.0.0.1:9/v1`（假 key 只设在该进程环境，`NO_PROXY=*`）。退出码 0；3 个事件全部兜底（阶段1 `budget_exceeded`，约 8.0 s；阶段2 `network`，attempts 2–3，约 7.6 s）；输出和 stderr 中假 key 命中 0 次；CSV / 仿真 JSONL 与 `--fast-forward 12` 相同（`832947AA…2FF2E` / `6F7E24E6…D3A41`）。Windows 上连回环的关闭端口每次约 2 s 才报拒绝，所以单次 network 尝试较慢。
- CLI 开关：`--run 3 --llm custom`（无 model）→ 退出码 1，`[providers.custom.model]`；`--fast-forward 3 --llm openai --model x` → 退出码 0 且 stderr `note: --fast-forward skips LLM`；`--run 3 --milestone 1` → 退出码 1，`[engine.milestone]`。

对照需求逐条核对：快照字段（B 7 个 + 每角色 C 11 个，test_snapshot）、信物 edge（只在 edge 回合，test_snapshot 200 回合）、两阶段校验（test_validation）、兜底（上面的 custom 探针 + test_llm_client）、流式（新接缝测试）、预算（≈8 s 兜底 `budget_exceeded`）、配置与 key 脱敏（假 key 未出现在任何输出）、CLI 开关（上面三条 + test_m3_run）、M3 输出（4 个文件、Markdown 结构，test_m3_run）、权限隔离（test_narrative_isolation，状态哈希前后相等）、测试清单（plan §8 的 9 个测试文件都在）。三家服务商（openai / deepseek / custom 兼容）都走同一个 `OpenAICompatibleProvider`，差异只在 llm.yaml。

修复的接缝问题：原测试没有任何一条把 runner、NarrativeClient 的流式分支和 `OpenAICompatibleProvider` 的 SSE 解析串起来跑（流式只在 mock 上测过，真实 provider 的 SSE 只在 provider 单测里测过）。新增 `tests/test_m3_run.py::test_run_through_openai_compatible_provider`，就是上面第一个探针的固定版本（30 回合，rpm 调高以免限速拖慢）。只改了测试，没改 `redship_engine/` 下的代码。

观察（未改动，留给审查判断）：`rate_limit` 是“两次请求最小间隔 60/rpm 秒”。默认 60 rpm 时，并发发出的阶段2 总要比阶段1 晚 1 s 才拿到许可，而这 1 s 算在阶段2 的 8 s 预算里。这符合计划 §4.3 的写法，但会削弱 D6 的“两阶段同时发出”。如果要改成允许小突发的令牌桶，请求时序会变，需要用户决定。

## 最终核对（2026-10-10，未提交）

没有运行 `pytest -m live`，没有读取或打印真实 key，没有执行任何 git 写操作。

| 项 | 命令 | 结果 |
|---|---|---|
| 全量测试 | `python -m pytest` | 675 passed, 2 skipped（2 个 live 测试默认跳过），241 s |
| M3 mock | `--run 20 --llm mock --out-dir out\m3final` | 退出码 0；4 个文件；叙事 JSONL 5 行（第 4/8/12/16/20 回合事件） |
| M2 对照 | `--fast-forward 20 --out-dir out\m2final` | 退出码 0 |
| M3 = M2（20 回合） | `Get-FileHash` | `simulation_out.csv` 两边都是 `E8C3EDDBF0E6E8501C78D5C046D039EA0651A72F6DB4C1D0E50EB8EA9DB0FC98`；`simulation_log.jsonl` 两边都是 `3486E914F10F0C388CFCE2FDEF9014221F868181E41C37EAC711616F75253555` |
| M3 = M2（50 回合，先前产物） | `Get-FileHash out\m3 out\m2chk` | 仍为 `5F83171B…449773B` / `F9E83C9D…D340A2`，一致 |
| M1 基线 | `--fast-forward 20 --milestone 1 --out-dir out\m1final` | CSV `A3E866F3344ECCE59E5FA987E2EE05F23F03A1A08907468F05A1D12EE3AEF2B9`，JSONL `BA84B0CD838A2C2F529FCCC2FC122033A2071B1373059DB725FD0A069FECD97D`，与基线相同 |
| 密钥扫描 | `Select-String 'sk-[A-Za-z0-9_\-]{20,}'`，backend 下 77 个文件（排除 .venv、out、__pycache__、.pytest_cache） | 命中 1 处：`tests\conftest.py` 第 23 行，是测试用假 key（含 FAKE 标记），不是真实密钥。`backend\.env` 不存在 |
| 忽略规则 | `git status --short --ignored backend` | `.venv/`、`out/`、`.pytest_cache/`、`__pycache__/` 都是 `!!`（已忽略）；`.env`/`.env.*` 在 `backend\.gitignore` 中，`.env.example` 例外放行 |

live 调用：本轮未进行真实调用。唯一一次真实调用见上文“真实调用”一节（DeepSeek 收到响应但 64 token 截断走 `schema` 兜底；OpenAI 20 s 内无响应走 `budget_exceeded` 兜底）。

改动文件清单（相对 `6a0d9cd`，全部未提交）：

- 已跟踪、已修改：`backend/README.md`、`backend/pytest.ini`、`backend/redship_engine/cli.py`、`backend/redship_engine/rule_engine.py`、`backend/requirements.txt`、`backend/tests/conftest.py`（6 个文件，+359 / −40）
- 新增（backend）：`.env.example`、`.gitignore`、`redship_engine/data/llm.yaml`、`redship_engine/m3_runner.py`、`redship_engine/narrative/`、`redship_engine/prompts/`、`redship_engine/schemas/{llm,snapshot,stage1_output,stage2_output}_schema.json`、`tests/narrative_samples.py`、`tests/test_{llm_client,llm_config,llm_live,m3_run,narrative_isolation,preview,providers,snapshot,validation}.py`
- 新增（工作流记录）：`.agents/tasks/be-m3-plan.md`、`be-m3-review.json`、`be-m3-review.md`、`be-m3-verify.md`、`2026-10-09-235515-review.md`（be-m3 第 1 轮审查）、`task-be-m3/`
- 不属于本工作流：`.agents/tasks/p4-brief.md`（P4 简报，未处理）。`src/ship3d/` 下 3 个文件相对 `6a0d9cd` 有差异，来自已提交的 `3564d75`（P3 工作流），工作区无未提交改动；`public/`、`package.json` 无改动

已知局限：

- forbidden_voice 只做字面检查：台词命中 `narrative.forbidden_phrases` 或 forbidden_voice 原文才判违规，“多话”“情绪化倾诉”这类语气描述无法靠字符串匹配判断，需要人工抽检或二次模型评审。
- OpenAI 默认参数需用户确认：`gpt-6-luna`、`https://api.openai.com/v1` 以及本机到 api.openai.com 的连通性未经真实调用证实。DeepSeek 正式运行前也应确认 `max_tokens.stage2: 300` 足够。
- 信物 edge 口径（plan D2）：快照用 preview 视图计算 edge，JSONL 的 `token_trigger.edge` 是决策后口径；决策本身把人推过阈值时，记录有 edge 而快照没有，下一回合也不补发。
- 另见上文观察：`rate_limit` 最小间隔会让阶段2 比阶段1 晚约 1 s 拿到许可，占用阶段2 预算。
