"""NarrativeClient: retries, backoff, downgrades, budgets, concurrency, streaming, fallbacks
(be-m3 §4.3 / §4.4, D6 / D7). Offline: MockProvider, a scripted provider or httpx.MockTransport."""
import asyncio
import json
import logging
import time

import httpx
import pytest

from redship_engine.config import freeze, thaw
from redship_engine.narrative.llm_client import KIND_DELTA, KIND_FINAL, NarrativeClient, NarrativeResult
from redship_engine.narrative.providers import (
    STAGE1, STAGE2, ChatRequest, ChatResponse, MockProvider, ProviderError, build_provider)
from redship_engine.narrative.secrets import RedactingFilter
from tests.conftest import FAKE_KEY
from tests.narrative_samples import clone, event_snapshots, good_stage1, good_stage2, token_snapshot, write_llm

# Fast retries; the rate limiter (non-mock providers) allows 100 requests per second.
FAST = {"retries": 2, "backoff": {"base_seconds": 0.01, "max_seconds": 0.02},
        "rate_limit": {"requests_per_minute": 6000}}
LOGGER = "redship_engine.narrative"


# ---------------------------------------------------------------- fixtures / helpers

@pytest.fixture(scope="module")
def world():
    cfg, llm_cfg, snaps = event_snapshots(80)
    return cfg, llm_cfg, freeze(token_snapshot(snaps))


@pytest.fixture
def cfg(world):
    return world[0]


@pytest.fixture
def tsnap(world):
    return world[2]


@pytest.fixture
def fast(tmp_path, cfg):
    def make(**overrides):
        merged = {**FAST, **overrides}
        return write_llm(tmp_path, cfg, merged, name=f"llm_{len(list(tmp_path.iterdir()))}.yaml")
    return make


class Sleep:
    def __init__(self, seconds, then):
        self.seconds = seconds
        self.then = then


def err(kind, retryable=True, **extra):
    return lambda req: ProviderError(kind, retryable=retryable, **extra)


class ScriptedProvider:
    """Plays a per-stage script: str text, callable(req) -> text | exception, or Sleep.
    The last entry repeats once the script is exhausted."""

    name = "scripted"
    model = "scripted-1"

    def __init__(self, script=None, *, stage1=None, stage2=None, chunk_chars=5):
        self.scripts = {STAGE1: list(stage1 or script or ()), STAGE2: list(stage2 or script or ())}
        self.calls = {STAGE1: 0, STAGE2: 0}
        self.requests = []
        self.degraded = []
        self.chunk_chars = chunk_chars
        self.last_usage = None

    async def _resolve(self, req):
        self.requests.append(req)
        script = self.scripts[req.stage]
        action = script[min(self.calls[req.stage], len(script) - 1)]
        self.calls[req.stage] += 1
        while isinstance(action, Sleep):
            await asyncio.sleep(action.seconds)
            action = action.then
        if callable(action):
            action = action(req)
        if isinstance(action, BaseException):
            raise action
        return action

    async def complete(self, req):
        text = await self._resolve(req)
        self.last_usage = {"prompt_tokens": 3, "completion_tokens": 2, "total_tokens": 5}
        return ChatResponse(text=text, usage=self.last_usage, finish_reason="stop",
                            json_mode_used=req.json_mode, model=self.model)

    async def stream(self, req):
        text = await self._resolve(req)
        for start in range(0, len(text), self.chunk_chars):
            yield text[start:start + self.chunk_chars]
        self.last_usage = {"prompt_tokens": 3, "completion_tokens": 2, "total_tokens": 5}

    def degrade(self, param):
        self.degraded.append(param)
        return True

    async def aclose(self):
        pass


def ok1(llm_cfg):
    return lambda req: json.dumps(good_stage1(thaw(req.context), llm_cfg), ensure_ascii=False)


def ok2():
    return lambda req: json.dumps(good_stage2(thaw(req.context)), ensure_ascii=False)


def _run(coro):
    return asyncio.run(coro)


def _strip_latency(obj):
    if isinstance(obj, dict):
        return {k: _strip_latency(v) for k, v in obj.items() if k != "latency_ms"}
    if isinstance(obj, list):
        return [_strip_latency(v) for v in obj]
    return obj


def _texts(result: NarrativeResult):
    s1 = result.stage1
    return [s1.broadcast, s1.narration, *(d["line"] for d in s1.dialogue),
            *(t["text"] for t in s1.token_actions), *(o["text"] for o in result.stage2.options)]


# ---------------------------------------------------------------- retries

@pytest.mark.parametrize("action, reason", [
    (err("timeout"), "timeout"),
    (err("network"), "network"),
    (err("http_5xx", status=503), "http_5xx"),
    ("抱歉，这不是 JSON。", "invalid_json"),
    ('{"unexpected": 1}', "schema"),
], ids=["timeout", "network", "5xx", "invalid-json", "schema"])
@pytest.mark.parametrize("stage", [STAGE1, STAGE2])
def test_retryable_failures_use_all_attempts(cfg, tsnap, fast, action, reason, stage):
    llm_cfg = fast()
    provider = ScriptedProvider([action])
    client = NarrativeClient(provider, llm_cfg, cfg)
    result = _run(client.stage1(tsnap) if stage == STAGE1 else client.stage2(tsnap))
    assert provider.calls[stage] == 1 + FAST["retries"]
    assert result.fallback and result.fallback_reason == reason
    assert result.attempts == 1 + FAST["retries"]
    assert result.warnings[:3] == tuple(f"attempt {n}: {reason}" for n in (1, 2, 3))


def test_slow_request_hits_request_timeout(cfg, tsnap, fast):
    llm_cfg = fast(timeout_seconds=0.05)
    provider = ScriptedProvider([Sleep(5.0, ok1(llm_cfg))])
    start = time.monotonic()
    result = _run(NarrativeClient(provider, llm_cfg, cfg).stage1(tsnap))
    assert result.fallback_reason == "timeout" and result.attempts == 3
    assert provider.calls[STAGE1] == 3
    assert time.monotonic() - start < 2.0


def test_success_on_second_attempt(cfg, tsnap, fast):
    llm_cfg = fast()
    provider = ScriptedProvider([err("network"), ok1(llm_cfg)])
    result = _run(NarrativeClient(provider, llm_cfg, cfg).stage1(tsnap))
    assert not result.fallback and result.fallback_reason is None
    assert result.attempts == 2
    assert result.warnings == ("attempt 1: network",)
    assert result.usage == {"prompt_tokens": 3, "completion_tokens": 2, "total_tokens": 5}


def test_extracted_json_is_accepted_with_warning(cfg, tsnap, fast):
    llm_cfg = fast()
    provider = ScriptedProvider([lambda req: "```json\n" + ok1(llm_cfg)(req) + "\n```"])
    result = _run(NarrativeClient(provider, llm_cfg, cfg).stage1(tsnap))
    assert not result.fallback and result.warnings == ("json_extracted",)


@pytest.mark.parametrize("kind", ["auth_error", "http_4xx"])
def test_non_retryable_errors_stop_at_once(cfg, tsnap, fast, kind):
    llm_cfg = fast()
    provider = ScriptedProvider([err(kind, retryable=False, status=401)])
    result = _run(NarrativeClient(provider, llm_cfg, cfg).stage2(tsnap))
    assert provider.calls[STAGE2] == 1
    assert result.fallback_reason == kind and result.attempts == 1


# ---------------------------------------------------------------- parameter downgrade

def test_unsupported_response_format_downgrades_json_mode(cfg, tsnap, fast):
    llm_cfg = fast()
    provider = ScriptedProvider([err("http_4xx", retryable=False, status=400, unsupported_param="response_format"),
                                 ok1(llm_cfg)])
    client = NarrativeClient(provider, llm_cfg, cfg)
    result = _run(client.stage1(tsnap))
    assert not result.fallback
    assert result.attempts == 1 and result.json_mode is False
    assert [r.json_mode for r in provider.requests] == [True, False]
    assert provider.degraded == ["response_format"]
    assert "degraded: response_format" in result.warnings
    later = _run(client.stage2(tsnap))           # the downgrade sticks to the client
    assert later.json_mode is False and provider.requests[-1].json_mode is False


def test_unsupported_temperature_stops_sending_it(cfg, tsnap, fast):
    llm_cfg = fast()
    provider = ScriptedProvider([err("http_4xx", retryable=False, status=400, unsupported_param="temperature"),
                                 ok2()])
    result = _run(NarrativeClient(provider, llm_cfg, cfg).stage2(tsnap))
    assert not result.fallback and result.attempts == 1
    assert [r.temperature for r in provider.requests] == [llm_cfg.raw["temperature"], None]


def test_same_unsupported_param_twice_falls_back(cfg, tsnap, fast):
    llm_cfg = fast()
    provider = ScriptedProvider([err("http_4xx", retryable=False, status=400, unsupported_param="max_tokens")])
    result = _run(NarrativeClient(provider, llm_cfg, cfg).stage1(tsnap))
    assert provider.calls[STAGE1] == 2
    assert result.fallback_reason == "http_4xx"
    assert provider.degraded == ["max_tokens"]


# ---------------------------------------------------------------- backoff and budget

def _fake_time():
    now = [0.0]
    delays = []

    async def sleep(seconds):
        delays.append(seconds)
        now[0] += seconds
        await asyncio.sleep(0)

    return (lambda: now[0]), sleep, delays


@pytest.mark.parametrize("budget, expected", [
    (3.0, [0.5, 1.0]),                       # the next 2.0 s would cross the budget
    (8.0, [0.5, 1.0, 2.0, 2.0, 2.0]),        # all 5 retries fit
])
def test_backoff_never_exceeds_budget(cfg, tsnap, fast, budget, expected):
    llm_cfg = fast(retries=5, backoff={"base_seconds": 0.5, "max_seconds": 2.0},
                   budget={"stage1_seconds": budget, "stage2_seconds": budget})
    clock, sleep, delays = _fake_time()
    provider = ScriptedProvider([err("network")])
    result = _run(NarrativeClient(provider, llm_cfg, cfg, clock=clock, sleep=sleep).stage1(tsnap))
    assert delays == expected
    assert sum(delays) <= budget
    assert result.fallback_reason == "network"
    assert result.attempts == len(expected) + 1
    assert ("retry_stopped_by_budget" in result.warnings) is (len(expected) < 5)


@pytest.mark.parametrize("retry_after, expected", [(5.0, 2.0), (0.3, 0.3)])
def test_retry_after_is_capped(cfg, tsnap, fast, retry_after, expected):
    llm_cfg = fast(backoff={"base_seconds": 0.5, "max_seconds": 2.0})
    clock, sleep, delays = _fake_time()
    provider = ScriptedProvider([err("http_429", retry_after=retry_after, status=429), ok2()])
    result = _run(NarrativeClient(provider, llm_cfg, cfg, clock=clock, sleep=sleep).stage2(tsnap))
    assert delays == [expected]
    assert not result.fallback and result.attempts == 2


def test_budget_exceeded(cfg, tsnap, fast):
    llm_cfg = fast(budget={"stage1_seconds": 0.2, "stage2_seconds": 0.2})
    provider = ScriptedProvider([Sleep(30.0, "{}")])
    start = time.monotonic()
    result = _run(NarrativeClient(provider, llm_cfg, cfg).narrate(tsnap))
    elapsed = time.monotonic() - start
    assert elapsed < 0.2 + 0.5
    assert result.stage1.fallback_reason == "budget_exceeded"
    assert result.stage2.fallback_reason == "budget_exceeded"
    assert result.stage1.attempts == 1


def test_narrate_runs_stages_concurrently(cfg, tsnap, fast):
    llm_cfg = fast()
    provider = ScriptedProvider(stage1=[Sleep(0.3, ok1(llm_cfg))], stage2=[Sleep(0.3, ok2())])
    start = time.monotonic()
    result = _run(NarrativeClient(provider, llm_cfg, cfg).narrate(tsnap))
    elapsed = time.monotonic() - start
    assert not result.stage1.fallback and not result.stage2.fallback
    assert elapsed < 0.55


# ---------------------------------------------------------------- mock provider, streaming

def test_stream_stage1_matches_stage1(cfg, tsnap, world):
    llm_cfg = world[1]

    async def go():
        client = NarrativeClient(MockProvider(llm_cfg, cfg, seed=3), llm_cfg, cfg)
        events = [event async for event in client.stream_stage1(tsnap)]
        plain = await client.stage1(tsnap)
        return events, plain

    events, plain = _run(go())
    deltas = [e for e in events if e.kind == KIND_DELTA]
    assert len(deltas) >= 2 and all(e.provisional and e.attempt == 1 for e in deltas)
    assert [e.kind for e in events][-1] == KIND_FINAL and sum(e.kind == KIND_FINAL for e in events) == 1
    final = events[-1].result
    assert not final.fallback and not events[-1].provisional
    assert json.loads("".join(e.text for e in deltas))["broadcast"] == final.broadcast
    assert _strip_latency(final.to_json()) == _strip_latency(plain.to_json())


def test_stream_disabled_yields_only_final(cfg, tsnap, fast):
    llm_cfg = fast(stream=False)

    async def go():
        client = NarrativeClient(MockProvider(llm_cfg, cfg, seed=3), llm_cfg, cfg)
        return [event async for event in client.stream_stage1(tsnap)]

    events = _run(go())
    assert [e.kind for e in events] == [KIND_FINAL] and not events[0].result.fallback


def test_mock_narrate_is_deterministic(cfg, tsnap, world):
    llm_cfg = world[1]

    def once():
        client = NarrativeClient(MockProvider(llm_cfg, cfg, seed=11), llm_cfg, cfg)
        return _run(client.narrate(tsnap))

    first, second = once(), once()
    assert not first.stage1.fallback and not first.stage2.fallback
    assert _strip_latency(first.to_json()) == _strip_latency(second.to_json())
    assert first.stage1.json_mode is True


@pytest.mark.parametrize("behavior, reasons", [
    ("normal", (None, None)),
    ("malicious", ("schema", "option_set")),
    ("invalid_json", ("invalid_json", "invalid_json")),
    ("timeout", ("budget_exceeded", "budget_exceeded")),
    ("error", ("network", "network")),
])
def test_every_mock_behavior_returns_a_result(cfg, tsnap, fast, behavior, reasons):
    llm_cfg = fast(providers={"mock": {"behavior": behavior}},
                   budget={"stage1_seconds": 0.3, "stage2_seconds": 0.3})
    result = _run(NarrativeClient(MockProvider(llm_cfg, cfg, seed=1), llm_cfg, cfg).narrate(tsnap))
    assert isinstance(result, NarrativeResult)
    assert (result.stage1.fallback_reason, result.stage2.fallback_reason) == reasons
    assert [o["option_id"] for o in result.stage2.options] == [o["option_id"] for o in tsnap["allowed_options"]]


def test_malicious_output_never_reaches_result(cfg, tsnap, fast):
    llm_cfg = fast(providers={"mock": {"behavior": "malicious"}})
    result = _run(NarrativeClient(MockProvider(llm_cfg, cfg, seed=1), llm_cfg, cfg).narrate(tsnap))
    assert result.stage1.fallback and result.stage2.fallback
    ids = [o["option_id"] for o in result.stage2.options]
    assert "E" not in ids and ids == [o["option_id"] for o in tsnap["allowed_options"]]
    assert [o["text"] for o in result.stage2.options] == [o["skeleton_text"] for o in tsnap["allowed_options"]]
    dumped = json.dumps(result.to_json(), ensure_ascii=False)
    assert "TAG_" not in dumped and "set_stress" not in dumped and "set_affinity" not in dumped


# ---------------------------------------------------------------- P5 §3.7 #1: stream idle timeout

def test_slow_stream_outlives_request_timeout(cfg, tsnap, fast):
    """Every chunk arrives within stream_idle_timeout_seconds, the whole stream takes longer
    than timeout_seconds: the stream is not cut off any more."""
    llm_cfg = fast(timeout_seconds=0.1, stream_idle_timeout_seconds=0.5,
                   providers={"mock": {"chunk_chars": 16, "chunk_delay_ms": 20}})

    async def go():
        client = NarrativeClient(MockProvider(llm_cfg, cfg, seed=3), llm_cfg, cfg)
        start = time.monotonic()
        events = [event async for event in client.stream_stage1(tsnap)]
        return events, time.monotonic() - start

    events, elapsed = _run(go())
    final = events[-1].result
    assert elapsed > 0.1
    assert not final.fallback and final.attempts == 1


class StuckStream(ScriptedProvider):
    """Streams the first chunk of a good answer, then stalls for `stall` seconds."""

    def __init__(self, llm_cfg, stall):
        super().__init__([ok1(llm_cfg)])
        self.stall = stall

    async def stream(self, req):
        text = await self._resolve(req)
        yield text[:5]
        await asyncio.sleep(self.stall)
        yield text[5:]


def test_stalled_stream_times_out_and_retries(cfg, tsnap, fast):
    llm_cfg = fast(stream_idle_timeout_seconds=0.05)
    provider = StuckStream(llm_cfg, stall=5.0)

    async def go():
        client = NarrativeClient(provider, llm_cfg, cfg)
        return [event async for event in client.stream_stage1(tsnap)]

    start = time.monotonic()
    events = _run(go())
    final = events[-1].result
    assert time.monotonic() - start < 2.0
    assert final.fallback and final.fallback_reason == "timeout"
    assert final.attempts == 1 + FAST["retries"] == provider.calls[STAGE1]
    assert {e.attempt for e in events if e.kind == KIND_DELTA} == {1, 2, 3}


# ---------------------------------------------------------------- P5 §3.7 #3: finish_reason length

class RecordingMock(MockProvider):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.max_tokens = []

    async def complete(self, req):
        self.max_tokens.append(req.max_tokens)
        return await super().complete(req)

    def stream(self, req):
        self.max_tokens.append(req.max_tokens)
        return super().stream(req)


@pytest.mark.parametrize("stream", [False, True])
def test_truncated_answer_retries_with_more_tokens(cfg, tsnap, fast, stream):
    llm_cfg = fast(stream=stream, providers={"mock": {"behavior": "truncated"}})
    provider = RecordingMock(llm_cfg, cfg, seed=3)
    result = _run(NarrativeClient(provider, llm_cfg, cfg).narrate(tsnap))
    assert not result.stage1.fallback and not result.stage2.fallback
    assert result.stage1.attempts == 2 and result.stage1.warnings[0] == "attempt 1: truncated"
    assert sorted(provider.max_tokens) == [300, 450, 800, 1200]


class AlwaysLength(ScriptedProvider):
    async def complete(self, req):
        response = await super().complete(req)
        return ChatResponse(text=response.text[:10], usage=None, finish_reason="length",
                            json_mode_used=req.json_mode, model=self.model)


def test_always_truncated_falls_back_at_the_cap(cfg, tsnap, fast):
    llm_cfg = fast(stream=False)
    provider = AlwaysLength([ok1(llm_cfg)])
    result = _run(NarrativeClient(provider, llm_cfg, cfg).stage1(tsnap))
    assert result.fallback and result.fallback_reason == "truncated"
    assert [r.max_tokens for r in provider.requests] == [800, 1200, 1600]


def test_truncated_at_cap_falls_back_at_once(cfg, tsnap, fast):
    llm_cfg = fast(stream=False, retries=5, max_tokens_cap={"stage1": 800},
                   providers={"mock": {"behavior": "truncated"}})
    provider = RecordingMock(llm_cfg, cfg, seed=3)
    result = _run(NarrativeClient(provider, llm_cfg, cfg).stage1(tsnap))
    assert result.fallback and result.fallback_reason == "truncated"
    assert result.attempts == 1 and provider.max_tokens == [800]


# ---------------------------------------------------------------- fallbacks

def test_fallback_uses_templates(cfg, tsnap, fast, caplog):
    llm_cfg = fast()
    provider = ScriptedProvider([err("auth_error", retryable=False, status=401)])
    with caplog.at_level(logging.WARNING, logger=LOGGER):
        result = _run(NarrativeClient(provider, llm_cfg, cfg).narrate(tsnap))
    templates = llm_cfg.raw["fallback"]
    event = tsnap["event"]
    s1 = result.stage1
    assert s1.broadcast == templates["broadcast_template"].format(
        round=tsnap["round"], title=event["title"], location_label=event["location_label"])
    assert event["location_label"] in s1.narration
    assert s1.dialogue == ()
    chars = cfg.params["characters"]
    assert [dict(t) for t in s1.token_actions] == [
        {"character_id": d["character_id"],
         "text": templates["token_template"].format(short=chars[d["character_id"]]["short"],
                                                    token_anchor=d["token_anchor"])}
        for d in tsnap["token_directives"]]
    assert [o["text"] for o in result.stage2.options] == [o["skeleton_text"] for o in tsnap["allowed_options"]]
    assert f"fallback stage=stage1 round={tsnap['round']} reason=auth_error" in caplog.text
    assert f"fallback stage=stage2 round={tsnap['round']} reason=auth_error" in caplog.text


def test_fallback_narration_never_quotes_an_option(cfg, tsnap, fast):
    llm_cfg = fast()
    snap = clone(thaw(tsnap))
    skeleton = snap["allowed_options"][0]["skeleton_text"]
    snap["previous_round_context"]["last_narrative_summary"] = f"{snap['event']['title']}：{skeleton}"
    provider = ScriptedProvider([err("auth_error", retryable=False)])
    result = _run(NarrativeClient(provider, llm_cfg, cfg).stage1(snap))
    assert result.fallback and skeleton not in result.narration


@pytest.mark.parametrize("damage", ["field", "event"])
def test_invalid_snapshot_never_calls_provider(cfg, tsnap, fast, damage):
    llm_cfg = fast()
    snap = clone(thaw(tsnap))
    cid = next(iter(snap["crew_state"]))
    if damage == "field":
        del snap["crew_state"][cid]["speech_style"]
    else:
        del snap["event"]
    provider = ScriptedProvider([ok1(llm_cfg)])
    result = _run(NarrativeClient(provider, llm_cfg, cfg).narrate(snap))
    assert provider.calls == {STAGE1: 0, STAGE2: 0}
    assert result.stage1.fallback_reason == "snapshot_invalid" == result.stage2.fallback_reason
    assert result.stage1.attempts == 0 and result.stage1.broadcast
    assert any(w.startswith("snapshot_missing") for w in result.stage1.warnings)
    if damage == "field":
        assert f"crew_state.{cid}.speech_style" in result.stage1.warnings[0]
    assert [o["text"] for o in result.stage2.options] == [o["skeleton_text"] for o in tsnap["allowed_options"]]


def test_client_installs_redacting_filter_once(cfg, world):
    llm_cfg = world[1]
    NarrativeClient(MockProvider(llm_cfg, cfg, seed=1), llm_cfg, cfg)
    NarrativeClient(MockProvider(llm_cfg, cfg, seed=1), llm_cfg, cfg)
    filters = [f for f in logging.getLogger(LOGGER).filters if isinstance(f, RedactingFilter)]
    assert len(filters) == 1


# ---------------------------------------------------------------- key never leaks

def test_api_key_never_leaks(cfg, tsnap, tmp_path, fake_key, caplog):
    llm_cfg = write_llm(tmp_path, cfg, {**FAST, "provider": "deepseek", "stream": False})
    snap = thaw(tsnap)
    calls = {"stage1": 0}

    def respond(request):
        auth = request.headers["authorization"]
        prompt = json.loads(request.content)["messages"][1]["content"]
        if "阶段2" in prompt:
            return httpx.Response(401, text=f"bad key {auth}")
        calls["stage1"] += 1
        if calls["stage1"] == 1:
            return httpx.Response(500, text=f"echo {auth} {{\"api_key\": \"{FAKE_KEY}\"}}")
        body = good_stage1(snap, llm_cfg)
        body["broadcast"] = f"【薪·日志】{auth}"
        content = json.dumps(body, ensure_ascii=False)
        return httpx.Response(200, json={"choices": [{"message": {"content": content}, "finish_reason": "stop"}]})

    provider = build_provider(llm_cfg, cfg, seed=1, transport=httpx.MockTransport(respond),
                              env={llm_cfg.api_key_env: FAKE_KEY})

    direct = ChatRequest(stage=STAGE2, messages=({"role": "system", "content": "x"},
                                                 {"role": "user", "content": "阶段2"}),
                         max_tokens=8, temperature=None, json_mode=False)

    async def go():
        try:
            result = await NarrativeClient(provider, llm_cfg, cfg).narrate(tsnap)
            with pytest.raises(ProviderError) as info:     # the same failure, raised directly
                await provider.complete(direct)
            return result, str(info.value)
        finally:
            await provider.aclose()

    with caplog.at_level(logging.DEBUG, logger=LOGGER):
        result, error_text = _run(go())
    assert not result.stage1.fallback and result.stage1.attempts == 2
    assert result.stage1.broadcast == "【薪·日志】Bearer ***"
    assert result.stage2.fallback_reason == "auth_error"
    assert error_text.startswith("auth_error")
    dumped = json.dumps(result.to_json(), ensure_ascii=False)
    for text in (dumped, caplog.text, error_text):
        assert FAKE_KEY not in text and "FAKEKEY" not in text
    assert "attempt failed" in caplog.text          # the 500 detail was logged, redacted
