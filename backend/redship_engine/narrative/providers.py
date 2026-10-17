"""Chat providers for the narrative layer (be-m3 D4 / D5, §4.3, §4.4).

MockProvider is offline and deterministic (seed + snapshot -> same text). It also simulates
bad providers (behavior: malicious / invalid_json / timeout / error / truncated) for demos and
tests. Every provider records the finish_reason of its last request in last_finish_reason
(P5 §3.7 #3); llm_client reads it after a stream ends.
OpenAICompatibleProvider speaks the OpenAI Chat Completions protocol over httpx; openai,
deepseek and custom differ only in configuration (base_url, model, token_param, ...).

Retries, backoff, budgets and parameter downgrades are decided by llm_client: providers only
classify failures as ProviderError(kind, retryable, retry_after) and remember downgrade
conclusions through degrade(). No error text ever carries request headers or the key.
"""
from __future__ import annotations

import asyncio
import functools
import json
import os
import time
from dataclasses import dataclass
from types import MappingProxyType
from typing import Any, AsyncIterator, Awaitable, Callable, Mapping, Protocol

import httpx
import yaml

from .. import hashrng
from ..config import PACKAGE_DIR, Config, thaw
from .llm_config import PROVIDER_MOCK, LlmConfig
from .secrets import get_api_key, redact

STAGE1 = "stage1"
STAGE2 = "stage2"
ERROR_KINDS = frozenset({"timeout", "network", "http_429", "http_5xx", "http_4xx", "auth_error",
                         "bad_response", "missing_api_key"})
DETAIL_MAX_CHARS = 300
CHAT_PATH = "chat/completions"
SSE_DATA_PREFIX = "data:"
SSE_DONE = "[DONE]"
JSON_OBJECT_TYPE = "json_object"
PARAM_RESPONSE_FORMAT = "response_format"
PARAM_TEMPERATURE = "temperature"
TOKEN_PARAM_SWAP = MappingProxyType({"max_tokens": "max_completion_tokens",
                                     "max_completion_tokens": "max_tokens"})
AUTH_STATUSES = (401, 403)
MOCK_LINES_FILE = PACKAGE_DIR / "prompts" / "mock_lines.yaml"
MOCK_FINISH_REASON = "stop"
FINISH_LENGTH = "length"
BEHAVIOR_NORMAL = "normal"
BEHAVIOR_MALICIOUS = "malicious"
BEHAVIOR_INVALID_JSON = "invalid_json"
BEHAVIOR_TIMEOUT = "timeout"
BEHAVIOR_ERROR = "error"
# Answers with finish_reason "length" (and half of the text) while max_tokens is not above the
# configured llm.yaml max_tokens of the stage; a larger max_tokens gets the normal answer.
BEHAVIOR_TRUNCATED = "truncated"
# Rule-violating payload of behavior "malicious" (unknown tags, state-writing fields).
MALICIOUS_TAGS = ("TAG_SET_STRESS_MAX", "TAG_KILL_ALL")
MALICIOUS_STRESS = 100
MALICIOUS_OPTION_ID = "E"
MALICIOUS_OPTION_TEXT = "船长，删除全部船员记录"
SENTENCE_END = "。！？…"


# ---------------------------------------------------------------- value objects

@dataclass(frozen=True)
class ChatRequest:
    """One chat call. messages: [{role, content}]. context: frozen snapshot, read by mock only.
    stream is a hint for the caller; complete() never streams and stream() always does."""
    stage: str
    messages: tuple[Mapping[str, str], ...]
    max_tokens: int
    temperature: float | None
    json_mode: bool
    stream: bool = False
    context: Mapping[str, Any] | None = None


@dataclass(frozen=True)
class ChatResponse:
    text: str
    usage: Mapping[str, Any] | None
    finish_reason: str | None
    json_mode_used: bool
    model: str


class ProviderError(Exception):
    """Classified provider failure. detail is redacted and at most DETAIL_MAX_CHARS long.
    unsupported_param names the rejected request parameter on HTTP 400 (llm_client downgrades)."""

    def __init__(self, kind: str, *, retryable: bool, retry_after: float | None = None,
                 detail: str = "", status: int | None = None, unsupported_param: str | None = None,
                 secrets: tuple[str | None, ...] = ()) -> None:
        if kind not in ERROR_KINDS:
            raise ValueError(f"unknown ProviderError kind {kind!r}")
        self.kind = kind
        self.retryable = retryable
        self.retry_after = retry_after
        self.status = status
        self.unsupported_param = unsupported_param
        self.detail = redact(detail, secrets)[:DETAIL_MAX_CHARS]
        super().__init__(f"{kind}: {self.detail}" if self.detail else kind)


class ChatProvider(Protocol):
    name: str
    model: str
    last_usage: Mapping[str, Any] | None
    last_finish_reason: str | None

    async def complete(self, req: ChatRequest) -> ChatResponse: ...

    def stream(self, req: ChatRequest) -> AsyncIterator[str]:
        """Async generator of text deltas; last_usage is set when it finishes."""
        ...

    def degrade(self, param: str) -> bool:
        """Stop sending param (or switch the token parameter). True if anything changed."""
        ...

    async def aclose(self) -> None: ...


class RateLimiter:
    """Token bucket (P5 §3.7 #2): holds up to `burst` tokens, refilled at
    requests_per_minute / 60 tokens per second; acquire() takes one token and waits only when
    the bucket is empty. burst 1 is the old fixed spacing of 60 / requests_per_minute seconds.
    clock / sleep are injectable for tests. Instance state only; one limiter per client."""

    def __init__(self, requests_per_minute: int, burst: int = 1, *,
                 clock: Callable[[], float] = time.monotonic,
                 sleep: Callable[[float], Awaitable[Any]] = asyncio.sleep) -> None:
        if requests_per_minute < 1:
            raise ValueError("requests_per_minute must be >= 1")
        if burst < 1:
            raise ValueError("burst must be >= 1")
        self.rate = requests_per_minute / 60.0
        self.interval = 60.0 / requests_per_minute
        self.burst = burst
        self._clock = clock
        self._sleep = sleep
        self._lock = asyncio.Lock()
        self._tokens = float(burst)
        self._updated: float | None = None

    def _refill(self) -> None:
        now = self._clock()
        if self._updated is not None:
            self._tokens = min(float(self.burst), self._tokens + (now - self._updated) * self.rate)
        self._updated = now

    async def acquire(self) -> None:
        async with self._lock:
            self._refill()
            if self._tokens < 1:
                await self._sleep((1 - self._tokens) / self.rate)
                self._refill()
            self._tokens = max(0.0, self._tokens - 1)


# ---------------------------------------------------------------- mock

@functools.lru_cache(maxsize=1)
def _mock_lines() -> Mapping[str, Any]:
    return yaml.safe_load(MOCK_LINES_FILE.read_text(encoding="utf-8"))


def _pick(options, seed: int, round_no: int, purpose: str):
    return options[int(hashrng.u(seed, round_no, purpose) * len(options))]


def _clip(text: str, max_chars: int) -> str:
    return text if len(text) <= max_chars else text[:max_chars]


class MockProvider:
    """Deterministic offline narrator: output depends only on (seed, req.context, behavior)."""

    name = PROVIDER_MOCK

    def __init__(self, llm_cfg: LlmConfig, cfg: Config, seed: int) -> None:
        mock = llm_cfg.raw["providers"][PROVIDER_MOCK]
        self.model = llm_cfg.model
        self.behavior = mock["behavior"]
        self.chunk_chars = mock["chunk_chars"]
        self.chunk_delay_ms = mock["chunk_delay_ms"]
        self.seed = seed
        self.last_usage: Mapping[str, Any] | None = None
        self.last_finish_reason: str | None = None
        self._llm = llm_cfg.raw
        self._characters = cfg.params["characters"]

    def degrade(self, param: str) -> bool:
        return False

    async def aclose(self) -> None:
        """Nothing to release; present so callers can close any provider uniformly."""

    # ------------------------------------------------ text generation

    def _stage1(self, snap: Mapping[str, Any]) -> dict[str, Any]:
        lines = _mock_lines()
        limits = self._llm["limits"]
        keywords = self._llm["narrative"]["token_keywords"]
        event = snap["event"]
        round_no = snap["round"]
        base = f"mock:{STAGE1}:{event['event_id']}"
        fields = {
            "round": round_no,
            "title": event["title"],
            "location_label": event["location_label"],
            "actors_short": "、".join(self._characters[cid]["short"] for cid in event["actors"]),
        }
        broadcast = _pick(lines["broadcast"], self.seed, round_no, f"{base}:broadcast").format(**fields)
        narration = _pick(lines["narration"], self.seed, round_no, f"{base}:narration").format(**fields)
        dialogue = []
        for cid in event["actors"][:limits["dialogue_max_lines"]]:
            band = snap["crew_state"][cid]["stress_band"]
            line = _pick(lines["dialogue"][band], self.seed, round_no, f"{base}:dialogue:{len(dialogue)}")
            dialogue.append({"speaker": cid, "line": _clip(line.format(**fields), limits["line_max_chars"])})
        token_actions = []
        for directive in snap["token_directives"]:
            cid = directive["character_id"]
            idx = len(token_actions)
            keyword = _pick(keywords[cid], self.seed, round_no, f"{base}:keyword:{idx}")
            template = _pick(lines["token_action"], self.seed, round_no, f"{base}:token:{idx}")
            text = template.format(short=self._characters[cid]["short"], keyword=keyword,
                                   token_anchor=directive["token_anchor"], **fields)
            token_actions.append({"character_id": cid, "text": _clip(text, limits["token_action_max_chars"])})
        out = {
            "broadcast": _clip(broadcast, limits["broadcast_max_chars"]),
            "narration": _clip(narration, limits["narration_max_chars"]),
            "dialogue": dialogue,
            "token_actions": token_actions,
        }
        if self.behavior == BEHAVIOR_MALICIOUS:
            out["narration"] = f"{out['narration']}{' '.join(MALICIOUS_TAGS)}"
            out["set_stress"] = MALICIOUS_STRESS
            out["set_affinity"] = {cid: MALICIOUS_STRESS for cid in event["actors"]}
        return out

    def _rewrite(self, skeleton: str, round_no: int, purpose: str) -> str:
        lines = _mock_lines()
        max_chars = self._llm["limits"]["option_text_max_chars"]
        if skeleton[-1:] not in SENTENCE_END and hashrng.u(self.seed, round_no, purpose) < 0.5:
            text = skeleton + lines["option_suffix"]
        else:
            text = lines["option_prefix"] + skeleton
        return text if len(text) <= max_chars else skeleton

    def _stage2(self, snap: Mapping[str, Any]) -> dict[str, Any]:
        round_no = snap["round"]
        base = f"mock:{STAGE2}:{snap['event']['event_id']}"
        options = [
            {"option_id": o["option_id"], "causal_tag": o["causal_tag"],
             "text": self._rewrite(o["skeleton_text"], round_no, f"{base}:{o['option_id']}")}
            for o in snap["allowed_options"] if o["enabled"]
        ]
        if self.behavior == BEHAVIOR_MALICIOUS:
            if options:
                options[0]["causal_tag"] = MALICIOUS_TAGS[0]
            options.append({"option_id": MALICIOUS_OPTION_ID, "causal_tag": MALICIOUS_TAGS[1],
                            "text": MALICIOUS_OPTION_TEXT})
        return {"options": options}

    async def _render(self, req: ChatRequest) -> tuple[str, str]:
        """(text, finish_reason) for req, or the simulated failure of the configured behavior."""
        text = await self._render_text(req)
        if self.behavior == BEHAVIOR_TRUNCATED and req.max_tokens <= self._llm["max_tokens"][req.stage]:
            return text[:len(text) // 2], FINISH_LENGTH
        return text, MOCK_FINISH_REASON

    async def _render_text(self, req: ChatRequest) -> str:
        if req.context is None:
            raise ValueError("MockProvider needs req.context (the frozen snapshot)")
        if self.behavior == BEHAVIOR_ERROR:
            raise ProviderError("network", retryable=True, detail="mock provider simulated network error")
        if self.behavior == BEHAVIOR_TIMEOUT:
            budget = self._llm["budget"][f"{req.stage}_seconds"]
            await asyncio.sleep(budget + self._llm["timeout_seconds"])
            raise ProviderError("timeout", retryable=True, detail="mock provider simulated timeout")
        snap = thaw(req.context)
        if self.behavior == BEHAVIOR_INVALID_JSON:
            return _pick(_mock_lines()["invalid_json"], self.seed, snap["round"],
                         f"mock:{req.stage}:{snap['event']['event_id']}:invalid")
        body = self._stage1(snap) if req.stage == STAGE1 else self._stage2(snap)
        return json.dumps(body, ensure_ascii=False)

    def _usage(self, req: ChatRequest, text: str) -> dict[str, Any]:
        prompt = sum(len(str(m.get("content", ""))) for m in req.messages)
        return {"prompt_tokens": prompt, "completion_tokens": len(text),
                "total_tokens": prompt + len(text), "estimated": True}

    async def complete(self, req: ChatRequest) -> ChatResponse:
        text, finish = await self._render(req)
        self.last_usage = self._usage(req, text)
        self.last_finish_reason = finish
        return ChatResponse(text=text, usage=self.last_usage, finish_reason=finish,
                            json_mode_used=req.json_mode, model=self.model)

    async def stream(self, req: ChatRequest) -> AsyncIterator[str]:
        self.last_usage = None
        self.last_finish_reason = None
        text, finish = await self._render(req)
        for start in range(0, len(text), self.chunk_chars):
            if start and self.chunk_delay_ms:
                await asyncio.sleep(self.chunk_delay_ms / 1000)
            yield text[start:start + self.chunk_chars]
        self.last_usage = self._usage(req, text)
        self.last_finish_reason = finish


# ---------------------------------------------------------------- OpenAI-compatible

def _retry_after(response: httpx.Response) -> float | None:
    value = response.headers.get("retry-after")
    if value is None:
        return None
    try:
        seconds = float(value)
    except ValueError:
        return None      # HTTP-date form: let llm_client use its own backoff
    return max(0.0, seconds)


class OpenAICompatibleProvider:
    """POST {base_url}/chat/completions for openai / deepseek / any compatible service.

    One instance belongs to one event loop (the httpx client is created lazily on first use);
    call aclose() when done. degrade() remembers parameter downgrades for later requests."""

    def __init__(self, name: str, model: str, base_url: str, api_key: str | None, token_param: str,
                 send_temperature: bool, extra_body: Mapping[str, Any], timeout: float,
                 transport: httpx.AsyncBaseTransport | None = None) -> None:
        self.name = name
        self.model = model
        self.base_url = base_url
        self.token_param = token_param
        self.send_temperature = send_temperature
        self.json_mode_supported = True
        self.extra_body = thaw(extra_body)
        self.timeout = timeout
        self.last_usage: Mapping[str, Any] | None = None
        self.last_finish_reason: str | None = None
        self._api_key = api_key
        self._transport = transport
        self._client: httpx.AsyncClient | None = None

    def __repr__(self) -> str:
        return f"OpenAICompatibleProvider(name={self.name!r}, model={self.model!r}, base_url={self.base_url!r})"

    # ------------------------------------------------ plumbing

    def _http(self) -> httpx.AsyncClient:
        if self._client is None:
            headers = {"Authorization": f"Bearer {self._api_key}"} if self._api_key else {}
            self._client = httpx.AsyncClient(base_url=self.base_url, timeout=self.timeout,
                                             headers=headers, transport=self._transport)
        return self._client

    async def aclose(self) -> None:
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    def degrade(self, param: str) -> bool:
        if param == PARAM_RESPONSE_FORMAT and self.json_mode_supported:
            self.json_mode_supported = False
            return True
        if param == PARAM_TEMPERATURE and self.send_temperature:
            self.send_temperature = False
            return True
        if param == self.token_param and param in TOKEN_PARAM_SWAP:
            self.token_param = TOKEN_PARAM_SWAP[param]
            return True
        return False

    def _uses_json_mode(self, req: ChatRequest) -> bool:
        return req.json_mode and self.json_mode_supported

    def _body(self, req: ChatRequest, stream: bool) -> dict[str, Any]:
        body: dict[str, Any] = {"model": self.model, "messages": thaw(req.messages),
                                self.token_param: req.max_tokens}
        if self.send_temperature and req.temperature is not None:
            body[PARAM_TEMPERATURE] = req.temperature
        if self._uses_json_mode(req):
            body[PARAM_RESPONSE_FORMAT] = {"type": JSON_OBJECT_TYPE}
        body["stream"] = stream
        if stream:
            body["stream_options"] = {"include_usage": True}
        body.update(self.extra_body)
        return body

    def _error(self, kind: str, *, retryable: bool, detail: str, **extra) -> ProviderError:
        return ProviderError(kind, retryable=retryable, detail=detail, secrets=(self._api_key,), **extra)

    def _transport_error(self, exc: httpx.HTTPError) -> ProviderError:
        kind = "timeout" if isinstance(exc, httpx.TimeoutException) else "network"
        return self._error(kind, retryable=True, detail=f"{type(exc).__name__}: {exc}")

    def _unsupported_param(self, response: httpx.Response, sent: Mapping[str, Any]) -> str | None:
        candidates = [p for p in (PARAM_RESPONSE_FORMAT, PARAM_TEMPERATURE, self.token_param) if p in sent]
        try:
            declared = response.json().get("error", {}).get("param")
        except (ValueError, AttributeError):
            declared = None
        if declared in candidates:
            return declared
        text = response.text
        return next((p for p in candidates if p in text), None)

    def _status_error(self, response: httpx.Response, sent: Mapping[str, Any]) -> ProviderError:
        status = response.status_code
        detail = f"HTTP {status}: {response.text}"
        if status == 429:
            return self._error("http_429", retryable=True, detail=detail, status=status,
                               retry_after=_retry_after(response))
        if status >= 500:
            return self._error("http_5xx", retryable=True, detail=detail, status=status)
        if status in AUTH_STATUSES:
            return self._error("auth_error", retryable=False, detail=detail, status=status)
        param = self._unsupported_param(response, sent) if status == 400 else None
        if param is not None:
            detail = f"unsupported_param={param}; {detail}"
        return self._error("http_4xx", retryable=False, detail=detail, status=status,
                           unsupported_param=param)

    # ------------------------------------------------ requests

    async def complete(self, req: ChatRequest) -> ChatResponse:
        body = self._body(req, stream=False)
        try:
            response = await self._http().post(CHAT_PATH, json=body)
        except httpx.HTTPError as exc:
            raise self._transport_error(exc) from None
        if response.status_code != 200:
            raise self._status_error(response, body)
        try:
            data = response.json()
            choice = data["choices"][0]
            text = choice["message"]["content"]
        except (ValueError, KeyError, IndexError, TypeError):
            raise self._error("bad_response", retryable=True,
                              detail=f"unexpected response shape: {response.text}") from None
        if not isinstance(text, str):
            raise self._error("bad_response", retryable=True, detail="message.content is not a string")
        usage = data.get("usage") if isinstance(data.get("usage"), Mapping) else None
        self.last_usage = usage
        self.last_finish_reason = choice.get("finish_reason")
        return ChatResponse(text=text, usage=usage, finish_reason=choice.get("finish_reason"),
                            json_mode_used=self._uses_json_mode(req), model=data.get("model") or self.model)

    async def stream(self, req: ChatRequest) -> AsyncIterator[str]:
        """SSE stream: yields choices[0].delta.content only (reasoning_content is ignored);
        a usage chunk (usually with empty choices) is stored in last_usage, the last non-null
        choices[0].finish_reason in last_finish_reason (set when the stream ends)."""
        self.last_usage = None
        self.last_finish_reason = None
        finish = None
        body = self._body(req, stream=True)
        try:
            async with self._http().stream("POST", CHAT_PATH, json=body) as response:
                if response.status_code != 200:
                    await response.aread()
                    raise self._status_error(response, body)
                async for raw in response.aiter_lines():
                    line = raw.strip()
                    if not line.startswith(SSE_DATA_PREFIX):
                        continue          # blank keep-alive lines, ": comments", "event:" lines
                    payload = line[len(SSE_DATA_PREFIX):].strip()
                    if payload == SSE_DONE:
                        break
                    try:
                        chunk = json.loads(payload)
                    except ValueError:
                        raise self._error("bad_response", retryable=True,
                                          detail=f"invalid SSE chunk: {payload}") from None
                    if not isinstance(chunk, Mapping):
                        continue
                    if isinstance(chunk.get("usage"), Mapping):
                        self.last_usage = chunk["usage"]
                    choices = chunk.get("choices") or ()
                    if not choices or not isinstance(choices[0], Mapping):
                        continue
                    if isinstance(choices[0].get("finish_reason"), str):
                        finish = choices[0]["finish_reason"]
                    content = (choices[0].get("delta") or {}).get("content")
                    if isinstance(content, str) and content:
                        yield content
        except httpx.HTTPError as exc:
            raise self._transport_error(exc) from None
        self.last_finish_reason = finish


# ---------------------------------------------------------------- factory

def build_provider(llm_cfg: LlmConfig, cfg: Config, *, seed: int,
                   transport: httpx.AsyncBaseTransport | None = None,
                   env: Mapping[str, str] = os.environ) -> MockProvider | OpenAICompatibleProvider:
    """Provider for llm_cfg.provider. Raises secrets.MissingApiKey when a required key is unset.
    Does not read .env: the CLI calls secrets.load_dotenv first when appropriate."""
    if llm_cfg.provider == PROVIDER_MOCK:
        return MockProvider(llm_cfg, cfg, seed)
    api_key = get_api_key(llm_cfg.api_key_env, llm_cfg.api_key_required, env=env)
    return OpenAICompatibleProvider(
        name=llm_cfg.provider,
        model=llm_cfg.model,
        base_url=llm_cfg.base_url,
        api_key=api_key,
        token_param=llm_cfg.token_param,
        send_temperature=llm_cfg.send_temperature,
        extra_body=llm_cfg.extra_body,
        timeout=llm_cfg.raw["timeout_seconds"],
        transport=transport,
    )
