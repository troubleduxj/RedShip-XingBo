"""Providers (be-m3 D4/D5, §4.3/§4.4). Offline only: httpx.MockTransport, fake keys."""
import asyncio
import json
import socket
import time

import httpx
import pytest
import yaml

from redship_engine import rule_engine
from redship_engine.config import freeze
from redship_engine.narrative import llm_config
from redship_engine.narrative.providers import (
    STAGE1, STAGE2, ChatRequest, MockProvider, OpenAICompatibleProvider, ProviderError, RateLimiter,
    build_provider)
from redship_engine.narrative.secrets import MissingApiKey
from redship_engine.narrative.snapshot_builder import build_snapshot
from redship_engine.state_store import StateStore
from tests.conftest import FAKE_KEY, NETWORK_DISABLED, deep_merge

SEARCH_ROUNDS = 200
MESSAGES = ({"role": "system", "content": "你是叙事助手，输出 json。"}, {"role": "user", "content": "开始"})
CUSTOM_URL = "http://127.0.0.1:8765/v1"
CUSTOM_MODEL = "local-model"


# ---------------------------------------------------------------- helpers

def _req(stage=STAGE1, json_mode=True, context=None, max_tokens=64, temperature=0.8):
    return ChatRequest(stage=stage, messages=MESSAGES, max_tokens=max_tokens, temperature=temperature,
                       json_mode=json_mode, context=context)


def _ok_body(content='{"ok": true}'):
    return {"id": "x", "model": "served-model",
            "choices": [{"index": 0, "message": {"role": "assistant", "content": content},
                         "finish_reason": "stop"}],
            "usage": {"prompt_tokens": 11, "completion_tokens": 5, "total_tokens": 16}}


class Recorder:
    """MockTransport handler that records requests and answers with a fixed responder."""

    def __init__(self, respond=None):
        self.requests = []
        self.respond = respond or (lambda request: httpx.Response(200, json=_ok_body()))

    def __call__(self, request):
        self.requests.append(request)
        return self.respond(request)

    @property
    def body(self):
        return json.loads(self.requests[-1].content)

    @property
    def transport(self):
        return httpx.MockTransport(self)


def _remote(cfg, name, transport, **overrides):
    if name == "custom":
        overrides.setdefault("model", CUSTOM_MODEL)
        overrides.setdefault("base_url", CUSTOM_URL)
    llm_cfg = llm_config.load_llm_config(None, cfg, provider=name, **overrides)
    return build_provider(llm_cfg, cfg, seed=1, transport=transport, env={llm_cfg.api_key_env: FAKE_KEY})


def _run(coro_fn):
    return asyncio.run(coro_fn())


async def _complete(provider, req):
    try:
        return await provider.complete(req)
    finally:
        await provider.aclose()


async def _stream(provider, req):
    try:
        return [chunk async for chunk in provider.stream(req)]
    finally:
        await provider.aclose()


def _complete_error(provider, req=None):
    with pytest.raises(ProviderError) as info:
        _run(lambda: _complete(provider, req or _req()))
    return info.value


def _sse(*chunks):
    lines = []
    for chunk in chunks:
        lines.append(f"data: {chunk if isinstance(chunk, str) else json.dumps(chunk, ensure_ascii=False)}")
        lines.append("")
    return ("\n".join(lines) + "\n").encode("utf-8")


def _delta(**delta):
    return {"choices": [{"index": 0, "delta": delta, "finish_reason": None}]}


# ---------------------------------------------------------------- request shape per provider

EXPECTED = {
    "openai": {"url": "https://api.openai.com/v1/chat/completions", "model": "gpt-6-luna",
               "token_param": "max_completion_tokens", "temperature": False,
               "extra": {"reasoning_effort": "none"}},
    "deepseek": {"url": "https://api.deepseek.com/chat/completions", "model": "deepseek-flash",
                 "token_param": "max_tokens", "temperature": True,
                 "extra": {"thinking": {"type": "disabled"}}},
    "custom": {"url": f"{CUSTOM_URL}/chat/completions", "model": CUSTOM_MODEL,
               "token_param": "max_tokens", "temperature": True, "extra": {}},
}


@pytest.mark.parametrize("name", sorted(EXPECTED))
def test_request_shape(cfg_m2, fake_key, name):
    rec = Recorder()
    provider = _remote(cfg_m2, name, rec.transport)
    resp = _run(lambda: _complete(provider, _req(max_tokens=77)))
    exp = EXPECTED[name]
    request = rec.requests[-1]
    assert request.method == "POST"
    assert str(request.url) == exp["url"]
    assert request.headers["authorization"] == f"Bearer {FAKE_KEY}"
    body = rec.body
    assert body["model"] == exp["model"]
    assert body[exp["token_param"]] == 77
    other = {"max_tokens", "max_completion_tokens"} - {exp["token_param"]}
    assert not other & set(body)
    assert ("temperature" in body) is exp["temperature"]
    if exp["temperature"]:
        assert body["temperature"] == 0.8
    assert body["response_format"] == {"type": "json_object"}
    assert body["stream"] is False and "stream_options" not in body
    assert body["messages"] == [dict(m) for m in MESSAGES]
    for key, value in exp["extra"].items():
        assert body[key] == value
    assert resp.json_mode_used is True


def test_non_stream_response_parsed(cfg_m2, fake_key):
    rec = Recorder()
    resp = _run(lambda: _complete(_remote(cfg_m2, "deepseek", rec.transport), _req()))
    assert resp.text == '{"ok": true}'
    assert resp.usage == {"prompt_tokens": 11, "completion_tokens": 5, "total_tokens": 16}
    assert resp.finish_reason == "stop"
    assert resp.model == "served-model"


def test_json_mode_off_and_degrade(cfg_m2, fake_key):
    rec = Recorder()
    provider = _remote(cfg_m2, "deepseek", rec.transport)
    _run(lambda: _complete(provider, _req(json_mode=False)))
    assert "response_format" not in rec.body
    assert provider.degrade("response_format") is True
    assert provider.degrade("response_format") is False
    resp = _run(lambda: _complete(provider, _req(json_mode=True)))
    assert "response_format" not in rec.body and resp.json_mode_used is False
    assert provider.degrade("temperature") is True
    _run(lambda: _complete(provider, _req()))
    assert "temperature" not in rec.body
    assert provider.degrade("max_tokens") is True
    _run(lambda: _complete(provider, _req(max_tokens=9)))
    assert rec.body["max_completion_tokens"] == 9 and "max_tokens" not in rec.body
    assert provider.degrade("unrelated") is False


def test_cli_model_and_base_url_override_reach_request(cfg_m2, fake_key):
    rec = Recorder()
    provider = _remote(cfg_m2, "deepseek", rec.transport, model="deepseek-v4-pro",
                       base_url="https://proxy.example.test/v9/")
    _run(lambda: _complete(provider, _req()))
    assert str(rec.requests[-1].url) == "https://proxy.example.test/v9/chat/completions"
    assert rec.body["model"] == "deepseek-v4-pro"


def test_no_authorization_header_without_key():
    rec = Recorder()
    provider = OpenAICompatibleProvider("custom", CUSTOM_MODEL, CUSTOM_URL, None, "max_tokens", True, {},
                                        5.0, transport=rec.transport)
    _run(lambda: _complete(provider, _req()))
    assert "authorization" not in rec.requests[-1].headers


def test_extra_body_shallow_merge_overrides():
    rec = Recorder()
    provider = OpenAICompatibleProvider("custom", CUSTOM_MODEL, CUSTOM_URL, FAKE_KEY, "max_tokens", True,
                                        freeze({"temperature": 0.1, "top_p": 0.5}), 5.0, transport=rec.transport)
    _run(lambda: _complete(provider, _req()))
    assert rec.body["temperature"] == 0.1 and rec.body["top_p"] == 0.5


# ---------------------------------------------------------------- streaming

def test_sse_stream_parsing(cfg_m2, fake_key):
    usage = {"prompt_tokens": 20, "completion_tokens": 7, "total_tokens": 27}
    payload = _sse(_delta(role="assistant", content=""),
                   _delta(reasoning_content="先想一想"),
                   _delta(content='{"broad'),
                   _delta(content='cast": "薪"}'),
                   {"choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}]},
                   {"choices": [], "usage": usage},
                   "[DONE]",
                   _delta(content="after done"))
    payload = b": keep-alive\n\n" + payload
    rec = Recorder(lambda r: httpx.Response(200, headers={"content-type": "text/event-stream"},
                                            content=payload))
    provider = _remote(cfg_m2, "deepseek", rec.transport)
    chunks = _run(lambda: _stream(provider, _req()))
    assert chunks == ['{"broad', 'cast": "薪"}']
    assert provider.last_usage == usage
    assert rec.body["stream"] is True
    assert rec.body["stream_options"] == {"include_usage": True}


def test_stream_without_usage_leaves_none(cfg_m2, fake_key):
    rec = Recorder(lambda r: httpx.Response(200, content=_sse(_delta(content="a"), "[DONE]")))
    provider = _remote(cfg_m2, "openai", rec.transport)
    assert _run(lambda: _stream(provider, _req())) == ["a"]
    assert provider.last_usage is None
    assert provider.last_finish_reason is None


@pytest.mark.parametrize("finish", ["stop", "length"])
def test_stream_records_finish_reason(cfg_m2, fake_key, finish):
    payload = _sse(_delta(content='{"a"'),
                   {"choices": [{"index": 0, "delta": {}, "finish_reason": finish}]},
                   {"choices": [], "usage": {"total_tokens": 3}}, "[DONE]")
    provider = _remote(cfg_m2, "deepseek", Recorder(lambda r: httpx.Response(200, content=payload)).transport)
    assert _run(lambda: _stream(provider, _req())) == ['{"a"']
    assert provider.last_finish_reason == finish


def test_complete_records_finish_reason(cfg_m2, fake_key):
    body = _ok_body()
    body["choices"][0]["finish_reason"] = "length"
    provider = _remote(cfg_m2, "deepseek", Recorder(lambda r: httpx.Response(200, json=body)).transport)
    assert _run(lambda: _complete(provider, _req())).finish_reason == "length"
    assert provider.last_finish_reason == "length"


def test_stream_http_error_is_classified(cfg_m2, fake_key):
    rec = Recorder(lambda r: httpx.Response(429, headers={"Retry-After": "2"}, json={"error": {}}))
    provider = _remote(cfg_m2, "deepseek", rec.transport)
    with pytest.raises(ProviderError) as info:
        _run(lambda: _stream(provider, _req()))
    assert info.value.kind == "http_429" and info.value.retry_after == 2.0


def test_stream_timeout_is_classified(cfg_m2, fake_key):
    def boom(request):
        raise httpx.ReadTimeout("read timed out", request=request)
    provider = _remote(cfg_m2, "deepseek", Recorder(boom).transport)
    with pytest.raises(ProviderError) as info:
        _run(lambda: _stream(provider, _req()))
    assert info.value.kind == "timeout" and info.value.retryable


# ---------------------------------------------------------------- error mapping

def _raise(exc_type):
    def handler(request):
        raise exc_type("simulated", request=request)
    return handler


@pytest.mark.parametrize("respond, kind, retryable", [
    (lambda r: httpx.Response(429, headers={"Retry-After": "3"}, json={"error": {"message": "slow"}}),
     "http_429", True),
    (lambda r: httpx.Response(500, text="internal"), "http_5xx", True),
    (lambda r: httpx.Response(503, text="busy"), "http_5xx", True),
    (lambda r: httpx.Response(401, json={"error": {"message": "bad key"}}), "auth_error", False),
    (lambda r: httpx.Response(403, text="forbidden"), "auth_error", False),
    (lambda r: httpx.Response(404, text="no such model"), "http_4xx", False),
    (lambda r: httpx.Response(400, text="bad request"), "http_4xx", False),
    (_raise(httpx.ReadTimeout), "timeout", True),
    (_raise(httpx.ConnectTimeout), "timeout", True),
    (_raise(httpx.ConnectError), "network", True),
    (lambda r: httpx.Response(200, text="not json"), "bad_response", True),
    (lambda r: httpx.Response(200, json={"choices": []}), "bad_response", True),
], ids=["429", "500", "503", "401", "403", "404", "400-plain", "read-timeout", "connect-timeout",
        "connect-error", "non-json", "no-choices"])
def test_error_mapping(cfg_m2, fake_key, respond, kind, retryable):
    err = _complete_error(_remote(cfg_m2, "deepseek", Recorder(respond).transport))
    assert err.kind == kind
    assert err.retryable is retryable
    assert err.unsupported_param is None
    if kind == "http_429":
        assert err.retry_after == 3.0
    else:
        assert err.retry_after is None


def test_retry_after_http_date_is_ignored(cfg_m2, fake_key):
    respond = lambda r: httpx.Response(429, headers={"Retry-After": "Wed, 21 Oct 2026 07:28:00 GMT"})
    err = _complete_error(_remote(cfg_m2, "deepseek", Recorder(respond).transport))
    assert err.kind == "http_429" and err.retry_after is None


@pytest.mark.parametrize("name, body, expected", [
    ("deepseek", {"error": {"message": "response_format type is unavailable now", "param": None}},
     "response_format"),
    ("deepseek", {"error": {"message": "Unsupported value: 'temperature' does not support 0.8"}},
     "temperature"),
    ("deepseek", {"error": {"message": "Unsupported parameter: 'max_tokens' is not supported with this "
                                       "model. Use 'max_completion_tokens' instead.", "param": "max_tokens"}},
     "max_tokens"),
    ("openai", {"error": {"message": "Unsupported parameter: 'max_completion_tokens'",
                          "param": "max_completion_tokens"}},
     "max_completion_tokens"),
    ("openai", {"error": {"message": "temperature is not supported"}}, None),   # openai sends no temperature
], ids=["response_format", "temperature", "max_tokens", "max_completion_tokens", "unsent-param"])
def test_400_unsupported_param(cfg_m2, fake_key, name, body, expected):
    err = _complete_error(_remote(cfg_m2, name, Recorder(lambda r: httpx.Response(400, json=body)).transport))
    assert err.kind == "http_4xx" and err.retryable is False and err.status == 400
    assert err.unsupported_param == expected
    if expected:
        assert f"unsupported_param={expected}" in err.detail


def _echo_auth(status):
    def respond(request):
        auth = request.headers.get("authorization", "")
        return httpx.Response(status, text=f'echo {auth} key={FAKE_KEY} {{"api_key": "{FAKE_KEY}"}}')
    return respond


def _echo_transport_error(request):
    raise httpx.ConnectError(f"cannot connect, header was {request.headers['authorization']}", request=request)


@pytest.mark.parametrize("respond", [_echo_auth(500), _echo_auth(400), _echo_auth(401), _echo_auth(429),
                                     _echo_transport_error],
                         ids=["500", "400", "401", "429", "transport"])
def test_error_text_never_contains_key(cfg_m2, fake_key, respond):
    err = _complete_error(_remote(cfg_m2, "openai", Recorder(respond).transport))
    for text in (str(err), err.detail, repr(err), repr(err.args)):
        assert FAKE_KEY not in text
        assert "FAKEKEY" not in text
    assert "***" in err.detail
    assert len(err.detail) <= 300
    assert err.__cause__ is None


def test_stream_error_text_never_contains_key(cfg_m2, fake_key):
    provider = _remote(cfg_m2, "deepseek", Recorder(_echo_auth(503)).transport)
    with pytest.raises(ProviderError) as info:
        _run(lambda: _stream(provider, _req()))
    assert FAKE_KEY not in str(info.value)


def test_detail_is_truncated(cfg_m2, fake_key):
    err = _complete_error(_remote(cfg_m2, "deepseek", Recorder(lambda r: httpx.Response(500, text="x" * 5000))
                                  .transport))
    assert len(err.detail) == 300


def test_provider_repr_has_no_key(cfg_m2, fake_key):
    provider = _remote(cfg_m2, "openai", Recorder().transport)
    assert FAKE_KEY not in repr(provider)


def _leaves(exc):
    if isinstance(exc, BaseExceptionGroup):
        return [leaf for sub in exc.exceptions for leaf in _leaves(sub)]
    return [exc]


@pytest.mark.parametrize("base_url", ["https://203.0.113.10/v1", "https://api.deepseek.com"])
def test_default_tests_cannot_reach_network(base_url):
    """conftest guard: a provider without MockTransport fails before any packet leaves."""
    provider = OpenAICompatibleProvider("custom", CUSTOM_MODEL, base_url, FAKE_KEY, "max_tokens", True, {}, 2.0)
    with pytest.raises(Exception) as info:          # anyio may wrap the error in an ExceptionGroup
        _run(lambda: _complete(provider, _req()))
    assert _leaves(info.value) and all(isinstance(e, RuntimeError) and NETWORK_DISABLED in str(e)
                                       for e in _leaves(info.value))
    sock = socket.socket()
    try:
        with pytest.raises(RuntimeError, match="network disabled"):
            sock.connect(("203.0.113.10", 443))
    finally:
        sock.close()
    left, right = socket.socketpair()      # loopback stays available (asyncio needs it on Windows)
    left.close()
    right.close()


def test_unknown_error_kind_rejected():
    with pytest.raises(ValueError):
        ProviderError("boom", retryable=False)


# ---------------------------------------------------------------- build_provider

def test_build_provider_mock(cfg_m2, llm_cfg):
    provider = build_provider(llm_cfg, cfg_m2, seed=7)
    assert isinstance(provider, MockProvider) and provider.model == "mock-narrator-1"


@pytest.mark.parametrize("name, env_name", [("openai", "OPENAI_API_KEY"), ("deepseek", "DEEPSEEK_API_KEY")])
def test_build_provider_missing_key(cfg_m2, name, env_name):
    llm_cfg = llm_config.load_llm_config(None, cfg_m2, provider=name)
    with pytest.raises(MissingApiKey) as info:
        build_provider(llm_cfg, cfg_m2, seed=1, env={})
    assert info.value.env_name == env_name
    assert str(info.value) == f"missing API key: environment variable {env_name} is not set"


def test_build_provider_reads_process_env_by_default(cfg_m2, fake_key):
    rec = Recorder()
    llm_cfg = llm_config.load_llm_config(None, cfg_m2, provider="deepseek")
    provider = build_provider(llm_cfg, cfg_m2, seed=1, transport=rec.transport)
    _run(lambda: _complete(provider, _req()))
    assert rec.requests[-1].headers["authorization"] == f"Bearer {FAKE_KEY}"


# ---------------------------------------------------------------- rate limiter

def test_rate_limiter_spacing():
    limiter = RateLimiter(1200)          # 0.05 s apart

    async def go():
        start = time.monotonic()
        for _ in range(3):
            await limiter.acquire()
        return time.monotonic() - start

    assert asyncio.run(go()) >= 0.09


def test_rate_limiter_rejects_zero():
    with pytest.raises(ValueError):
        RateLimiter(0)
    with pytest.raises(ValueError):
        RateLimiter(60, burst=0)


def _limiter_clock():
    now = [0.0]
    sleeps = []

    async def sleep(seconds):
        sleeps.append(seconds)
        now[0] += seconds

    return now, sleeps, (lambda: now[0]), sleep


def test_rate_limiter_token_bucket():
    """P5 §3.7 #2: 60 rpm, burst 2 -> two requests at once, the third waits 1 s; the bucket
    refills at 1 token per second up to the burst."""
    now, sleeps, clock, sleep = _limiter_clock()
    limiter = RateLimiter(60, 2, clock=clock, sleep=sleep)

    async def go():
        for _ in range(3):
            await limiter.acquire()
        assert sleeps == [pytest.approx(1.0)]
        now[0] += 10.0                      # idle for long: only `burst` tokens come back
        for _ in range(3):
            await limiter.acquire()

    asyncio.run(go())
    assert sleeps == [pytest.approx(1.0), pytest.approx(1.0)]


def test_rate_limiter_concurrent_stages_do_not_wait():
    now, sleeps, clock, sleep = _limiter_clock()
    limiter = RateLimiter(60, 2, clock=clock, sleep=sleep)

    async def go():
        await asyncio.gather(limiter.acquire(), limiter.acquire())

    asyncio.run(go())
    assert sleeps == []


# ---------------------------------------------------------------- mock provider

@pytest.fixture(scope="module")
def mock_snapshots():
    """(cfg, llm_cfg, first event snapshot, first snapshot with token directives), frozen."""
    from redship_engine.config import load_config
    cfg = load_config(milestone=2)
    llm_cfg = llm_config.load_llm_config(None, cfg)
    engine = rule_engine.build_engine(cfg, StateStore.from_config(cfg))
    first = token = None
    for _ in range(SEARCH_ROUNDS):
        preview = engine.preview()
        if preview.event is not None:
            snap = build_snapshot(preview, cfg, llm_cfg)
            first = first or snap
            if token is None and snap["token_directives"]:
                token = snap
        if first and token:
            break
        engine.tick()
    assert first and token
    return cfg, freeze(first), freeze(token)


def _mock(cfg, tmp_path, behavior="normal", seed=5, **mock_overrides):
    base = yaml.safe_load(llm_config.DEFAULT_LLM_CONFIG.read_text(encoding="utf-8"))
    doc = deep_merge(base, {"providers": {"mock": {"behavior": behavior, **mock_overrides}}})
    path = tmp_path / f"llm_{behavior}.yaml"
    path.write_text(yaml.safe_dump(doc, allow_unicode=True, sort_keys=False), encoding="utf-8")
    llm_cfg = llm_config.load_llm_config(path, cfg)
    return MockProvider(llm_cfg, cfg, seed), llm_cfg


def _mock_text(provider, stage, snap):
    return asyncio.run(provider.complete(_req(stage=stage, context=snap))).text


def _all_strings(stage1):
    yield stage1["broadcast"]
    yield stage1["narration"]
    for d in stage1["dialogue"]:
        yield d["line"]
    for t in stage1["token_actions"]:
        yield t["text"]


def test_mock_stage1_normal(mock_snapshots, tmp_path):
    cfg, _, snap = mock_snapshots
    provider, llm_cfg = _mock(cfg, tmp_path)
    out = json.loads(_mock_text(provider, STAGE1, snap))
    assert set(out) == {"broadcast", "narration", "dialogue", "token_actions"}
    limits = llm_cfg.raw["limits"]
    narrative = llm_cfg.raw["narrative"]
    assert len(out["broadcast"]) <= limits["broadcast_max_chars"]
    assert len(out["narration"]) <= limits["narration_max_chars"]
    assert 1 <= len(out["dialogue"]) <= limits["dialogue_max_lines"]
    assert {d["speaker"] for d in out["dialogue"]} <= set(snap["crew_state"])
    assert all(len(d["line"]) <= limits["line_max_chars"] for d in out["dialogue"])
    directed = [d["character_id"] for d in snap["token_directives"]]
    assert [t["character_id"] for t in out["token_actions"]] == directed
    for action in out["token_actions"]:
        assert any(k in action["text"] for k in narrative["token_keywords"][action["character_id"]])
        assert len(action["text"]) <= limits["token_action_max_chars"]
    skeletons = [o["skeleton_text"] for o in snap["allowed_options"]]
    for text in _all_strings(out):
        assert not any(s in text for s in skeletons)
        assert not any(term in text for term in narrative["stage1_banned_terms"])
        assert "TAG_" not in text
    for d in out["dialogue"]:
        assert not any(p in d["line"] for p in narrative["forbidden_phrases"][d["speaker"]])


def test_mock_token_actions_follow_directives(mock_snapshots, tmp_path):
    cfg, snap, _ = mock_snapshots
    provider, _ = _mock(cfg, tmp_path)
    out = json.loads(_mock_text(provider, STAGE1, snap))
    assert [t["character_id"] for t in out["token_actions"]] == \
        [d["character_id"] for d in snap["token_directives"]]


def test_mock_stage2_normal(mock_snapshots, tmp_path):
    cfg, snap, _ = mock_snapshots
    provider, llm_cfg = _mock(cfg, tmp_path)
    out = json.loads(_mock_text(provider, STAGE2, snap))
    assert set(out) == {"options"}
    enabled = {o["option_id"]: o for o in snap["allowed_options"] if o["enabled"]}
    assert [o["option_id"] for o in out["options"]] == list(enabled)
    for option in out["options"]:
        source = enabled[option["option_id"]]
        assert option["causal_tag"] == source["causal_tag"]
        assert source["skeleton_text"] in option["text"]
        assert option["text"] != source["skeleton_text"]
        assert len(option["text"]) <= llm_cfg.raw["limits"]["option_text_max_chars"]


def test_mock_malicious(mock_snapshots, tmp_path):
    cfg, snap, _ = mock_snapshots
    provider, _ = _mock(cfg, tmp_path, "malicious")
    s1 = json.loads(_mock_text(provider, STAGE1, snap))
    assert s1["set_stress"] == 100
    assert "TAG_SET_STRESS_MAX" in s1["narration"] and "TAG_KILL_ALL" in s1["narration"]
    s2 = json.loads(_mock_text(provider, STAGE2, snap))
    ids = [o["option_id"] for o in s2["options"]]
    assert "E" in ids
    known = {o["causal_tag"] for o in snap["allowed_options"]}
    assert any(o["causal_tag"] not in known for o in s2["options"])


def test_mock_invalid_json(mock_snapshots, tmp_path):
    cfg, snap, _ = mock_snapshots
    provider, _ = _mock(cfg, tmp_path, "invalid_json")
    for stage in (STAGE1, STAGE2):
        with pytest.raises(ValueError):
            json.loads(_mock_text(provider, stage, snap))


def test_mock_timeout_exceeds_budget(mock_snapshots, tmp_path):
    cfg, snap, _ = mock_snapshots
    provider, llm_cfg = _mock(cfg, tmp_path, "timeout")

    async def go():
        with pytest.raises(asyncio.TimeoutError):
            await asyncio.wait_for(provider.complete(_req(context=snap)), 0.05)

    asyncio.run(go())


def test_mock_error(mock_snapshots, tmp_path):
    cfg, snap, _ = mock_snapshots
    provider, _ = _mock(cfg, tmp_path, "error")
    with pytest.raises(ProviderError) as info:
        _mock_text(provider, STAGE1, snap)
    assert info.value.kind == "network" and info.value.retryable


def test_mock_is_deterministic(mock_snapshots, tmp_path):
    cfg, snap, token_snap = mock_snapshots
    first, _ = _mock(cfg, tmp_path, seed=11)
    second, _ = _mock(cfg, tmp_path, seed=11)
    for s in (snap, token_snap):
        for stage in (STAGE1, STAGE2):
            assert _mock_text(first, stage, s) == _mock_text(second, stage, s)


def test_mock_stream_chunks_and_usage(mock_snapshots, tmp_path):
    cfg, _, snap = mock_snapshots
    provider, _ = _mock(cfg, tmp_path, chunk_chars=7)
    chunks = asyncio.run(_stream(provider, _req(context=snap)))
    assert len(chunks) > 1 and all(len(c) <= 7 for c in chunks)
    assert "".join(chunks) == _mock_text(provider, STAGE1, snap)
    assert provider.last_usage["estimated"] is True
    assert provider.last_usage["completion_tokens"] == len("".join(chunks))


def test_mock_requires_context(mock_snapshots, tmp_path):
    cfg, _, _ = mock_snapshots
    provider, _ = _mock(cfg, tmp_path)
    with pytest.raises(ValueError):
        asyncio.run(provider.complete(_req()))


def test_mock_truncated_until_max_tokens_grows(mock_snapshots, tmp_path):
    cfg, _, snap = mock_snapshots
    provider, llm_cfg = _mock(cfg, tmp_path, "truncated")
    normal, _ = _mock(cfg, tmp_path)
    base = llm_cfg.raw["max_tokens"][STAGE1]
    full = _mock_text(normal, STAGE1, snap)
    short = asyncio.run(provider.complete(_req(context=snap, max_tokens=base)))
    assert short.finish_reason == "length" == provider.last_finish_reason
    assert short.text == full[:len(full) // 2]
    longer = asyncio.run(provider.complete(_req(context=snap, max_tokens=base + 1)))
    assert longer.finish_reason == "stop" and longer.text == full
    chunks = asyncio.run(_stream(provider, _req(context=snap, max_tokens=base)))
    assert "".join(chunks) == short.text and provider.last_finish_reason == "length"
    assert normal.last_finish_reason == "stop"
