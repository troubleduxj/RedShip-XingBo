"""Two-stage narrative client (be-m3 §4.3 / §4.4, D6 / D7).

NarrativeClient turns a frozen snapshot into a Stage1Result (situation narrative) and a
Stage2Result (polished options). Each stage runs inside asyncio.wait_for(budget) and makes
up to 1 + retries attempts: semaphore + rate limiter -> provider -> parse -> validate.
Retryable failures back off min(max, base * 2^(n-1)) (429: Retry-After, same cap) unless the
remaining budget is too short. HTTP 400 naming an unsupported parameter downgrades the request
once per parameter (json mode / temperature / token parameter) and retries at once without
using up an attempt. Whatever goes wrong, the stage ends with a template fallback, so
narrate() always returns; only programming errors propagate.

Results are data only: they never reach the rule engine. Log records of the
'redship_engine.narrative' logger pass through secrets.RedactingFilter.
"""
from __future__ import annotations

import asyncio
import contextlib
import logging
import math
import time
from dataclasses import dataclass, replace
from typing import Any, AsyncIterator, Awaitable, Callable, Mapping

from ..config import Config, freeze, thaw
from ..tags import TagValidator
from .llm_config import PROVIDER_MOCK, LlmConfig
from .prompt_builder import PromptBuilder
from .providers import FINISH_LENGTH, STAGE1, STAGE2, ChatRequest, ProviderError, RateLimiter
from .secrets import RedactingFilter, redact
from .snapshot_builder import SnapshotInvalid, validate_snapshot
from .validation import (
    WARN_JSON_EXTRACTED, OutputInvalid, Stage1Result, Stage2Result, parse_json_text, stage2_options,
    validate_stage1, validate_stage2)

REASON_BUDGET = "budget_exceeded"
REASON_SNAPSHOT = "snapshot_invalid"
REASON_TRUNCATED = "truncated"
KIND_DELTA = "delta"
KIND_FINAL = "final"
PARAM_RESPONSE_FORMAT = "response_format"
PARAM_TEMPERATURE = "temperature"
WARN_BACKOFF_BUDGET = "retry_stopped_by_budget"
WARN_DEGRADED = "degraded"
WARN_SNAPSHOT_MISSING = "snapshot_missing"
ACTOR_SEPARATOR = "、"
_STREAM_DONE = object()      # queue sentinel for stream_stage1

logger = logging.getLogger("redship_engine.narrative")


@dataclass(frozen=True)
class StreamEvent:
    """One stream_stage1 item. kind 'delta': raw, unvalidated text of attempt `attempt`
    (provisional). kind 'final': result is the validated Stage1Result or the fallback."""
    kind: str
    text: str = ""
    provisional: bool = True
    result: Stage1Result | None = None
    attempt: int = 0


@dataclass(frozen=True)
class NarrativeResult:
    stage1: Stage1Result
    stage2: Stage2Result
    latency_ms: int = 0

    def to_json(self) -> dict[str, Any]:
        return {"stage1": self.stage1.to_json(), "stage2": self.stage2.to_json(),
                "latency_ms": self.latency_ms}


class _Blank(dict):
    """format_map mapping: unknown template fields render as ''."""

    def __missing__(self, key: str) -> str:
        return ""


def _redact_strings(obj: Any) -> Any:
    """Copy of parsed output with key-shaped strings scrubbed (a server could echo the key)."""
    if isinstance(obj, str):
        return redact(obj)
    if isinstance(obj, Mapping):
        return {k: _redact_strings(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_redact_strings(v) for v in obj]
    return obj


def _get(obj: Any, *keys: str, default: Any = "") -> Any:
    for key in keys:
        if not isinstance(obj, Mapping) or key not in obj:
            return default
        obj = obj[key]
    return obj


class _Run:
    """Bookkeeping of one stage call (kept outside wait_for so a budget timeout keeps it)."""

    def __init__(self, json_mode: bool, max_tokens: int) -> None:
        self.attempts = 0
        self.reason: str | None = None
        self.json_mode = json_mode
        self.usage: dict[str, Any] | None = None
        self.warnings: list[str] = []
        self.max_tokens = max_tokens            # grows after finish_reason "length" (P5 §3.7 #3)
        self.finish_reason: str | None = None   # of the last attempt

    def add_usage(self, usage: Any) -> None:
        """Sum numeric usage fields over attempts; other fields keep their first value."""
        if not isinstance(usage, Mapping):
            return
        if self.usage is None:
            self.usage = thaw(usage)
            return
        for key, value in usage.items():
            current = self.usage.get(key)
            if all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in (value, current)):
                self.usage[key] = current + value


class NarrativeClient:
    """Stage 1 / stage 2 narration with retries, backoff, downgrades, budgets and fallbacks.

    clock / sleep are injectable for tests (backoff decisions use clock; the budget itself is
    enforced by asyncio.wait_for in real time). The rate limiter is skipped for the offline
    mock provider."""

    def __init__(self, provider, llm_cfg: LlmConfig, cfg: Config, *,
                 clock: Callable[[], float] = time.monotonic,
                 sleep: Callable[[float], Awaitable[Any]] = asyncio.sleep) -> None:
        self.provider = provider
        self._llm_cfg = llm_cfg
        self._llm = llm_cfg.raw
        self._cfg = cfg
        self._clock = clock
        self._sleep = sleep
        self._prompts = PromptBuilder(llm_cfg, cfg)
        self._tags = TagValidator(cfg.tags, cfg.params)
        self._json_mode = bool(self._llm["json_mode"])
        self._send_temperature = True
        self._degraded: set[str] = set()
        self._rate_limited = getattr(provider, "name", None) != PROVIDER_MOCK
        self._loop: asyncio.AbstractEventLoop | None = None
        self._semaphore: asyncio.Semaphore | None = None
        self._limiter: RateLimiter | None = None
        if not any(isinstance(f, RedactingFilter) for f in logger.filters):
            logger.addFilter(RedactingFilter())

    # ------------------------------------------------ public API

    async def stage1(self, snapshot: Mapping[str, Any]) -> Stage1Result:
        return await self._run_stage(STAGE1, snapshot)

    async def stage2(self, snapshot: Mapping[str, Any]) -> Stage2Result:
        return await self._run_stage(STAGE2, snapshot)

    async def stream_stage1(self, snapshot: Mapping[str, Any]) -> AsyncIterator[StreamEvent]:
        """Stage 1 as a stream: 'delta' events, then exactly one 'final' event.

        Deltas are raw provider text, not validated (JSON fragments, possibly of an attempt
        that is later rejected; `attempt` tells retries apart). They are only good for a
        typewriter effect / first-token latency. When the final result is a fallback, the
        consumer must discard everything shown from the deltas. With llm.stream false only
        the final event is produced."""
        if not self._llm["stream"]:
            result = await self.stage1(snapshot)
            yield StreamEvent(KIND_FINAL, provisional=False, result=result, attempt=result.attempts)
            return
        queue: asyncio.Queue = asyncio.Queue()
        task = asyncio.ensure_future(
            self._run_stage(STAGE1, snapshot, on_delta=lambda attempt, text: queue.put_nowait((attempt, text))))
        task.add_done_callback(lambda _task: queue.put_nowait(_STREAM_DONE))
        try:
            while True:
                item = await queue.get()
                if item is _STREAM_DONE:
                    break
                yield StreamEvent(KIND_DELTA, text=item[1], provisional=True, attempt=item[0])
            result = task.result()
            yield StreamEvent(KIND_FINAL, provisional=False, result=result, attempt=result.attempts)
        finally:
            if not task.done():
                task.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await task

    async def narrate(self, snapshot: Mapping[str, Any]) -> NarrativeResult:
        """Both stages concurrently (stage 1 streamed when llm.stream). Always returns."""
        start = self._clock()
        first = self._collect_stream(snapshot) if self._llm["stream"] else self.stage1(snapshot)
        stage1, stage2 = await asyncio.gather(first, self.stage2(snapshot))
        return NarrativeResult(stage1=stage1, stage2=stage2, latency_ms=self._elapsed(start))

    async def _collect_stream(self, snapshot: Mapping[str, Any]) -> Stage1Result:
        result = None
        async for event in self.stream_stage1(snapshot):
            if event.kind == KIND_FINAL:
                result = event.result
        return result

    # ------------------------------------------------ stage run

    def _elapsed(self, start: float) -> int:
        return max(0, int(round((self._clock() - start) * 1000)))

    async def _run_stage(self, stage: str, snapshot: Mapping[str, Any],
                         on_delta: Callable[[int, str], None] | None = None):
        start = self._clock()
        snap = thaw(snapshot)
        run = _Run(self._json_mode, self._llm["max_tokens"][stage])
        try:
            validate_snapshot(snap, self._cfg)
        except SnapshotInvalid as exc:
            run.reason = REASON_SNAPSHOT
            run.warnings.append(f"{WARN_SNAPSHOT_MISSING}: {', '.join(exc.missing)}")
            return self._fallback(stage, snap, run, start)
        budget = self._llm["budget"][f"{stage}_seconds"]
        try:
            result = await asyncio.wait_for(
                self._attempts(stage, snap, run, start + budget, on_delta), budget)
        except asyncio.TimeoutError:
            run.reason = REASON_BUDGET
            result = None
        if result is None:
            return self._fallback(stage, snap, run, start)
        return replace(result, attempts=run.attempts, json_mode=run.json_mode,
                       latency_ms=self._elapsed(start), usage=freeze(run.usage),
                       warnings=(*run.warnings, *result.warnings))

    async def _attempts(self, stage: str, snap: dict, run: _Run, deadline: float,
                        on_delta: Callable[[int, str], None] | None):
        """Validated result, or None when attempts / budget for backoff ran out
        (run.reason holds the last failure)."""
        max_attempts = 1 + self._llm["retries"]
        while True:
            run.attempts += 1
            retry_after = None
            immediate = False
            try:
                text = await self._call(self._request(stage, snap, on_delta is not None, run.max_tokens),
                                        run, on_delta)
                if run.finish_reason == FINISH_LENGTH:
                    # Cut off by max_tokens: retry at once with a larger limit; at the cap, give up.
                    sent = run.max_tokens
                    immediate = self._grow_max_tokens(stage, run)
                    raise OutputInvalid(REASON_TRUNCATED, f"finish_reason length at max_tokens {sent}")
                obj, extracted = parse_json_text(text)
                result = self._validate(stage, _redact_strings(obj), snap)
                if extracted:
                    run.warnings.append(WARN_JSON_EXTRACTED)
                return result
            except ProviderError as exc:
                if exc.unsupported_param and self._degrade(exc.unsupported_param, run):
                    run.attempts -= 1          # a downgrade retry is free
                    continue
                reason, detail = exc.kind, exc.detail
                retry_after = exc.retry_after
                retryable = exc.retryable
            except OutputInvalid as exc:
                reason, detail = exc.reason, exc.detail
                retryable = immediate if exc.reason == REASON_TRUNCATED else True
            run.reason = reason
            run.warnings.append(f"attempt {run.attempts}: {reason}")
            logger.debug("attempt failed stage=%s round=%s attempt=%s reason=%s detail=%s",
                         stage, snap.get("round"), run.attempts, reason, detail)
            if not retryable or run.attempts >= max_attempts:
                return None
            if immediate:
                continue
            delay = self._backoff(run.attempts, retry_after)
            if self._clock() + delay >= deadline:
                run.warnings.append(WARN_BACKOFF_BUDGET)
                return None
            await self._sleep(delay)

    def _grow_max_tokens(self, stage: str, run: _Run) -> bool:
        """max_tokens × length_retry_factor, capped at max_tokens_cap[stage]. False when the
        limit already was at the cap (nothing left to try)."""
        cap = self._llm["max_tokens_cap"][stage]
        if run.max_tokens >= cap:
            return False
        run.max_tokens = min(cap, math.ceil(run.max_tokens * self._llm["length_retry_factor"]))
        return True

    def _backoff(self, attempt: int, retry_after: float | None) -> float:
        backoff = self._llm["backoff"]
        if retry_after is not None:
            return min(backoff["max_seconds"], retry_after)
        return min(backoff["max_seconds"], backoff["base_seconds"] * 2 ** (attempt - 1))

    def _degrade(self, param: str, run: _Run) -> bool:
        """Stop sending param for this client / provider. False when already downgraded."""
        if param in self._degraded:
            return False
        degrade = getattr(self.provider, "degrade", None)
        changed = bool(degrade(param)) if degrade is not None else False
        if param == PARAM_RESPONSE_FORMAT and self._json_mode:
            self._json_mode = False
            changed = True
        if param == PARAM_TEMPERATURE and self._send_temperature:
            self._send_temperature = False
            changed = True
        if changed:
            self._degraded.add(param)
            run.json_mode = run.json_mode and self._json_mode
            run.warnings.append(f"{WARN_DEGRADED}: {param}")
            logger.info("provider %s rejected %s; not sending it any more",
                        getattr(self.provider, "name", "?"), param)
        return changed

    # ------------------------------------------------ provider call

    def _primitives(self) -> tuple[asyncio.Semaphore, RateLimiter]:
        """Semaphore / rate limiter of the running loop (asyncio primitives bind to one loop)."""
        loop = asyncio.get_running_loop()
        if self._loop is not loop:
            self._loop = loop
            self._semaphore = asyncio.Semaphore(self._llm["max_concurrency"])
            rate = self._llm["rate_limit"]
            self._limiter = RateLimiter(rate["requests_per_minute"], rate["burst"])
        return self._semaphore, self._limiter

    def _request(self, stage: str, snap: dict, stream: bool, max_tokens: int) -> ChatRequest:
        if stage == STAGE1:
            messages = self._prompts.stage1_messages(snap)
        else:
            messages = self._prompts.stage2_messages(snap)
        return ChatRequest(
            stage=stage,
            messages=freeze(messages),
            max_tokens=max_tokens,
            temperature=self._llm["temperature"] if self._send_temperature else None,
            json_mode=self._json_mode,
            stream=stream,
            context=freeze(snap),
        )

    async def _call(self, req: ChatRequest, run: _Run, on_delta) -> str:
        """One provider request. Non-streamed requests get timeout_seconds as a whole; a stream
        only gets stream_idle_timeout_seconds per chunk (first chunk included, P5 §3.7 #1):
        its total length is bounded by the stage budget alone."""
        semaphore, limiter = self._primitives()
        timeout = self._llm["timeout_seconds"]
        run.finish_reason = None
        async with semaphore:
            if self._rate_limited:
                await limiter.acquire()
            if req.stream:
                return await self._send_stream(req, run, on_delta)
            try:
                return await asyncio.wait_for(self._send(req, run), timeout)
            except asyncio.TimeoutError:
                raise ProviderError("timeout", retryable=True,
                                    detail=f"no complete response within {timeout} s") from None

    async def _send_stream(self, req: ChatRequest, run: _Run, on_delta) -> str:
        idle = self._llm["stream_idle_timeout_seconds"]
        parts = []
        chunks = self.provider.stream(req).__aiter__()
        try:
            while True:
                try:
                    chunk = await asyncio.wait_for(chunks.__anext__(), idle)
                except StopAsyncIteration:
                    break
                except asyncio.TimeoutError:
                    raise ProviderError("timeout", retryable=True,
                                        detail=f"no stream chunk within {idle} s") from None
                parts.append(chunk)
                on_delta(run.attempts, redact(chunk))
        finally:
            aclose = getattr(chunks, "aclose", None)
            if aclose is not None:
                with contextlib.suppress(Exception):
                    await aclose()
        run.json_mode = req.json_mode and getattr(self.provider, "json_mode_supported", True)
        run.add_usage(getattr(self.provider, "last_usage", None))
        run.finish_reason = getattr(self.provider, "last_finish_reason", None)
        return "".join(parts)

    async def _send(self, req: ChatRequest, run: _Run) -> str:
        response = await self.provider.complete(req)
        run.json_mode = response.json_mode_used
        run.add_usage(response.usage)
        run.finish_reason = response.finish_reason
        return response.text

    def _validate(self, stage: str, obj: Any, snap: dict):
        if stage == STAGE1:
            return validate_stage1(obj, snap, self._llm_cfg, self._cfg, self._tags)
        return validate_stage2(obj, snap, self._llm_cfg, self._cfg, self._tags)

    # ------------------------------------------------ fallback

    def _fallback(self, stage: str, snap: Any, run: _Run, start: float):
        logger.warning("fallback stage=%s round=%s reason=%s", stage, _get(snap, "round", default=None),
                       run.reason)
        common = {
            "fallback": True,
            "fallback_reason": run.reason,
            "attempts": run.attempts,
            "json_mode": run.json_mode,
            "latency_ms": self._elapsed(start),
            "usage": freeze(run.usage),
            "warnings": tuple(run.warnings),
        }
        if stage == STAGE1:
            return Stage1Result(**self._fallback_stage1(snap), **common)
        options = [o for o in _get(snap, "allowed_options", default=()) or ()
                   if isinstance(o, Mapping) and isinstance(o.get("option_id"), str)
                   and isinstance(o.get("skeleton_text"), str)]
        options = [{**o, "enabled": bool(o.get("enabled", True))} for o in options]
        return Stage2Result(options=stage2_options(options, {}), **common)

    def _fallback_stage1(self, snap: Any) -> dict[str, Any]:
        templates = self._llm["fallback"]
        characters = self._cfg.params["characters"]
        actors = _get(snap, "event", "actors", default=()) or ()
        fields = _Blank(
            round=_get(snap, "round"),
            title=_get(snap, "event", "title"),
            location_label=_get(snap, "event", "location_label"),
            actors_short=ACTOR_SEPARATOR.join(characters[cid]["short"] for cid in actors
                                              if isinstance(cid, str) and cid in characters),
            last_narrative_summary=_get(snap, "previous_round_context", "last_narrative_summary"),
        )
        narration = templates["narration_template"].format_map(fields)
        if self._leaks_option(narration, snap):
            # The previous-round summary can quote an option of this round: drop it.
            narration = templates["narration_template"].format_map(_Blank(fields, last_narrative_summary=""))
        token_actions = []
        for directive in _get(snap, "token_directives", default=()) or ():
            cid = _get(directive, "character_id", default=None)
            if not isinstance(cid, str):
                continue
            short = characters[cid]["short"] if cid in characters else cid
            text = templates["token_template"].format_map(
                _Blank(short=short, token_anchor=_get(directive, "token_anchor")))
            token_actions.append({"character_id": cid, "text": text})
        return {
            "broadcast": templates["broadcast_template"].format_map(fields),
            "narration": narration.strip(),
            "dialogue": (),
            "token_actions": freeze(token_actions),
        }

    def _leaks_option(self, text: str, snap: Any) -> bool:
        skeletons = [_get(o, "skeleton_text", default=None) for o in _get(snap, "allowed_options", default=()) or ()]
        terms = [*(s for s in skeletons if isinstance(s, str) and s), *self._llm["narrative"]["stage1_banned_terms"]]
        return any(term in text for term in terms)
