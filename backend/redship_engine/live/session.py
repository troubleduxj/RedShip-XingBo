"""LiveSession: the round state machine of the live service (P5 plan §3.3, D2 / D3 / D10).

This is the only live module that holds both the rule engine and the NarrativeClient. It only
calls engine.preview(), engine.tick(chosen_option_id=outcome.option_id) and engine.view();
outcome always comes from votes.fuse() / votes.no_vote(), so the only thing the outside world
(WebSocket votes, danmaku) can ever hand the engine is an option id, which tick() checks again.
LLM output only goes into pushes and logs.

Timing: every duration is the configured seconds ÷ time_scale, measured on the injected clock.
Pause freezes the remaining time of the current phase; resume continues it; step (paused only)
plays one round at once with zero-length preview / voting / buffer and stays paused.
Broadcast messages carry a monotonic seq; subscribe() gives each consumer its own queue.
"""
from __future__ import annotations

import asyncio
import collections
import contextlib
import json
from pathlib import Path
from typing import Any, Mapping

from .. import export
from ..config import Config, freeze, thaw
from ..narrative.llm_client import KIND_DELTA, NarrativeResult
from ..narrative.llm_config import LlmConfig
from ..narrative.narrative_export import NarrativeJsonlWriter, narrative_entry
from ..narrative.secrets import redact
from ..narrative.snapshot_builder import build_snapshot as build_llm_snapshot
from ..narrative.snapshot_builder import state_hash, truncate_excerpt
from ..state_store import TickRolledBack
from . import lines, protocol, schedule, votes
from .clock import Clock
from .danmaku import DanmakuMessage, DanmakuSource, parse_vote_text, vote_user_id
from .partial_json import extract_partial_string
from .serve_config import ServeConfig

PHASE_IDLE = "idle"
PHASE_PREVIEW = "preview"
PHASE_VOTING = "voting"
PHASE_BUFFER = "buffer"
PHASE_RESOLVING = "resolving"
PHASE_RESULT = "result"
ROLE_DEBUG = "debug"
ACTION_PAUSE = "pause"
ACTION_RESUME = "resume"
ACTION_STEP = "step"
VOTE_EVENTS_MAJOR = "major"
KIND_MAJOR = "major"
DEFAULT_HOLD_MS = 20000
RECENT_XIN = 20
RECENT_DIALOGUE = 10
STREAM_FIELDS = ("broadcast", "narration")
BROADCAST_MAX_CHARS = 200
NARRATION_MAX_CHARS = 1000
OPTION_MAX_CHARS = 60
REASON_MAX_CHARS = 200
EPSILON = 1e-9
MS = 1000
CRITICAL_TIER = "critical"


class Subscription(asyncio.Queue):
    """Queue of broadcast messages for one consumer. When a bounded queue is full the
    subscription is dropped and overflowed is set (the server then closes that client)."""

    def __init__(self, maxsize: int = 0) -> None:
        super().__init__(maxsize)
        self.overflowed = False


def _jsonl(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


class LiveSession:
    def __init__(self, engine, cfg: Config, llm_cfg: LlmConfig, client, serve_cfg: ServeConfig,
                 clock: Clock, out_dir: str | Path, *, danmaku: DanmakuSource | None = None,
                 watch_only: bool = False) -> None:
        self._engine = engine
        self._cfg = cfg
        self._llm_cfg = llm_cfg
        self._client = client
        self._serve = serve_cfg
        self._clock = clock
        self._out_dir = Path(out_dir)
        self._danmaku = danmaku
        self._watch_only = watch_only
        self._scale = serve_cfg.time_scale
        self._box = votes.VoteBox()
        self._subs: list[Subscription] = []
        self._seq = 0
        self._wake = asyncio.Event()
        self._paused = False
        self._fast = False
        self._phase = PHASE_IDLE
        self._deadline: float | None = None
        self._remaining = 0.0
        self._phase_after = 0.0          # phase time left after the running wait (tally chunks)
        self._event_view: dict[str, Any] | None = None
        self._linger: list[tuple[Any, int]] = []
        self._last_excerpt: str | None = None
        self._line_no = 0
        self._recent_xin: collections.deque = collections.deque(maxlen=RECENT_XIN)
        self._recent_dialogue: collections.deque = collections.deque(maxlen=RECENT_DIALOGUE)
        self.rounds_done = 0
        self.rolled_back = False
        view = engine.view()
        self._round = view["round"]
        self._intents = schedule.plan_intents(view, max(self._round, 1), None, (), serve_cfg, cfg)
        self._tokens = lines.tokens_from_view(view, cfg)
        self._changes: list = []
        self._tiers = {cid: schedule.tier_of(view["crew"][cid]["stress"], cfg.params["stress"]["bands"])
                       for cid in cfg.params["crew_order"]}
        self._writers: dict[str, Any] = {}

    # ------------------------------------------------------------ public API

    @property
    def paused(self) -> bool:
        return self._paused

    @property
    def phase(self) -> str:
        return self._phase

    @property
    def seq(self) -> int:
        return self._seq

    def subscribe(self, maxsize: int = 0) -> Subscription:
        sub = Subscription(maxsize)
        self._subs.append(sub)
        return sub

    def unsubscribe(self, sub: Subscription) -> None:
        with contextlib.suppress(ValueError):
            self._subs.remove(sub)

    def submit_vote(self, user_id: str, event_id: str, option_id: str) -> votes.VoteAck:
        return self._box.submit(user_id, event_id, option_id)

    def submit_danmaku(self, message: DanmakuMessage) -> votes.VoteAck | None:
        """A live comment that reads as a vote counts for the event open right now."""
        option_id = parse_vote_text(message.text)
        user_id = vote_user_id(message.user)
        if option_id is None or user_id is None or self._box.event_id is None:
            return None
        return self.submit_vote(user_id, self._box.event_id, option_id)

    def control(self, action: str) -> dict[str, Any]:
        """pause / resume / step; returns (and broadcasts) the control_state message."""
        if action == ACTION_PAUSE:
            if not self._paused:
                # No running wait (e.g. stage 1 / 2 narration in progress): nothing is counting down,
                # same as the unpaused snapshot, so the stale value of an earlier pause must not show.
                self._remaining = (max(0.0, self._deadline - self._clock.now())
                                   if self._deadline is not None else 0.0)
            self._paused = True
        elif action == ACTION_RESUME:
            self._paused = False
        elif action == ACTION_STEP:
            if self._paused:
                self._fast = True
        else:
            raise protocol.ProtocolError("bad_message", "action: enum")
        self._wake.set()
        return self._publish(protocol.build_control_state, paused=self._paused, phase=self._phase)

    def director(self, cmd: Mapping[str, Any]) -> dict[str, Any]:
        """Validate a director command (client message fields, type / v optional) and broadcast
        it. The engine is not involved."""
        body = {k: v for k, v in thaw(cmd).items() if k not in ("type", "v")}
        problem = protocol.validation_error({"type": "director", "v": protocol.PROTOCOL_VERSION, **body},
                                            client=True)
        if problem is not None:
            raise protocol.ProtocolError("bad_message", problem)
        body.setdefault("hold_ms", DEFAULT_HOLD_MS)
        return self._publish(protocol.build_director, **body)

    def snapshot(self, role: str) -> dict[str, Any]:
        view = self._engine.view()
        day, time_text = schedule.ship_time(max(self._round, 1), self._serve)
        vote = self._cfg.params["vote"]
        return protocol.build_snapshot(
            seq=self._seq, ts=self._ts(), round=self._round, ship_time={"day": day, "time": time_text},
            phase={"name": self._phase, "remaining_ms": self._remaining_ms(), "paused": self._paused},
            crew=lines.crew_states(view, self._intents, self._tokens, self._cfg),
            affinity=lines.affinity_summary(view, self._changes, self._cfg),
            event=self._event_snapshot(), recent_xin=list(self._recent_xin),
            recent_dialogue=list(self._recent_dialogue),
            config={"tick_seconds": self._serve.tick_seconds, "time_scale": self._scale,
                    "vote": {"preview_s": vote["preview_seconds"], "window_s": vote["window_seconds"],
                             "buffer_s": vote["buffer_after_close"], "min_valid": vote["min_valid_count"],
                             "fusion": self._serve.raw["vote"]["fusion"]}},
            state_hash=state_hash(view) if role == ROLE_DEBUG else None)

    async def run(self, max_rounds: int | None = None) -> None:
        """Play rounds until max_rounds (None = forever) or a rolled-back tick."""
        self._open_writers()
        feeder = asyncio.ensure_future(self._feed_danmaku()) if self._danmaku is not None else None
        try:
            next_start = self._clock.now()
            done = 0
            while max_rounds is None or done < max_rounds:
                await self._wait(next_start - self._clock.now())
                await self._gate()
                start = self._clock.now()
                had_event = await self._play_round()
                if had_event is None:
                    return
                self._fast = False
                done += 1
                self.rounds_done = done
                next_start = start + self._dur(self._serve.tick_seconds)
                if had_event:
                    next_start = max(next_start,
                                     self._clock.now() + self._dur(self._serve.raw["clock"]["result_hold_seconds"]))
        finally:
            if feeder is not None:
                feeder.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await feeder
                await self._danmaku.aclose()
            self._close_writers()

    # ------------------------------------------------------------ timing

    def _dur(self, seconds: float) -> float:
        return seconds / self._scale

    def _ts(self) -> int:
        return max(0, int(round(self._clock.now() * MS)))

    def _remaining_ms(self) -> int:
        """Time left in the current phase: the running wait plus what the phase has after it."""
        if self._paused:
            remaining = self._remaining
        elif self._deadline is not None:
            remaining = self._deadline - self._clock.now()
        else:
            remaining = 0.0
        return max(0, int(round((remaining + self._phase_after) * MS)))

    async def _gate(self) -> None:
        """Block at a round boundary while paused (a step lets one round through)."""
        while self._paused and not self._fast:
            self._wake.clear()
            await self._wake.wait()

    async def _wait(self, duration: float) -> None:
        """Wait `duration` seconds of running (not paused) time; returns at once during a step."""
        remaining = duration
        while remaining > EPSILON and not self._fast:
            if self._paused:
                self._remaining = remaining
                self._deadline = None
                self._wake.clear()
                await self._wake.wait()
                continue
            start = self._clock.now()
            self._deadline = start + remaining
            await self._sleep_interruptible(self._deadline)
            if self._paused:
                remaining = self._remaining      # captured by control() at the moment of the pause
            else:
                remaining -= self._clock.now() - start
        self._deadline = None

    async def _sleep_interruptible(self, deadline: float) -> None:
        self._wake.clear()
        sleeper = asyncio.ensure_future(self._clock.sleep_until(deadline))
        waker = asyncio.ensure_future(self._wake.wait())
        try:
            await asyncio.wait({sleeper, waker}, return_when=asyncio.FIRST_COMPLETED)
        finally:
            for task in (sleeper, waker):
                if not task.done():
                    task.cancel()
                    with contextlib.suppress(asyncio.CancelledError):
                        await task

    # ------------------------------------------------------------ broadcast

    def _publish(self, builder, **body) -> dict[str, Any]:
        self._seq += 1
        message = builder(seq=self._seq, ts=self._ts(), **body)
        for sub in list(self._subs):
            try:
                sub.put_nowait(message)
            except asyncio.QueueFull:
                sub.overflowed = True
                self.unsubscribe(sub)
        if message["type"] == "xin":
            self._recent_xin.append({k: message[k] for k in ("kind", "text", "stream_id", "final") if k in message})
        elif message["type"] == "dialogue":
            self._recent_dialogue.append({k: v for k, v in message.items() if k not in ("type", "v", "seq", "ts")})
        return message

    def _xin(self, kind: str, text: str, stream_id: str | None = None) -> None:
        self._publish(protocol.build_xin, kind=kind, text=lines.clip(text, BROADCAST_MAX_CHARS),
                      stream_id=stream_id, final=True)

    # ------------------------------------------------------------ round

    def _votable(self, event) -> bool:
        return self._serve.raw["vote"]["events"] != VOTE_EVENTS_MAJOR or event.kind == KIND_MAJOR

    def _focus(self, round_no: int) -> list:
        self._linger = [(ev, until) for ev, until in self._linger if until >= round_no]
        return [ev for ev, _ in self._linger]

    def _plan(self, view, round_no: int, event) -> None:
        self._intents = schedule.plan_intents(view, round_no, event, self._focus(round_no), self._serve, self._cfg)

    def _event_info(self, event) -> dict[str, Any]:
        labels = self._llm_cfg.raw["narrative"]["room_labels"]
        return {"event_id": event.event_id, "kind": event.kind, "title": event.title,
                "location": event.location, "location_label": labels[event.location],
                "actors": list(event.actors)}

    def _event_snapshot(self) -> dict[str, Any] | None:
        if self._event_view is None:
            return None
        snap = dict(self._event_view)
        snap["tally"] = {"counts": self._box.counts(), "valid": self._box.valid} \
            if self._box.event_id == snap["event"]["event_id"] else {"counts": {}, "valid": 0}
        return snap

    async def _play_round(self) -> bool | None:
        """One round. True / False = had an event / quiet; None = the tick rolled back."""
        preview = self._engine.preview()
        event = preview.event
        self._round = preview.round
        self._changes = []
        self._plan(preview.view, preview.round, event)
        if event is None:
            self._event_view = None
            self._phase = PHASE_RESOLVING
            outcome = votes.no_vote()
            ok = self._commit(preview, outcome, None)
            return None if not ok else False
        if self._watch_only:
            narrated = await self._preview_phase(preview)
            self._phase = PHASE_RESOLVING
            outcome = votes.no_vote()
            ok = self._commit(preview, outcome, narrated)
            return None if not ok else True
        if not self._votable(event):
            self._event_view = None
            self._phase = PHASE_RESOLVING
            outcome = votes.no_vote()
            ok = self._commit(preview, outcome, None)
            return None if not ok else True
        narrated = await self._preview_phase(preview)
        options = self._vote_options(preview, narrated)
        self._box.open(event.event_id, ((o["option_id"], o["enabled"]) for o in options))
        self._event_view["options"] = options
        vote = self._cfg.params["vote"]
        self._phase = PHASE_VOTING
        self._publish(protocol.build_vote_open, event_id=event.event_id, options=options,
                      window_ms=int(round(self._dur(vote["window_seconds"]) * MS)),
                      buffer_ms=int(round(self._dur(vote["buffer_after_close"]) * MS)))
        await self._tally_phase(event.event_id, PHASE_VOTING, self._dur(vote["window_seconds"]))
        self._phase = PHASE_BUFFER
        await self._tally_phase(event.event_id, PHASE_BUFFER, self._dur(vote["buffer_after_close"]))
        self._phase = PHASE_RESOLVING
        self._box.close()
        style = self._cfg.params["captain_decision_style"]
        outcome = votes.fuse(self._box.counts(), preview.auto_scores, self._box.enabled,
                             self._serve.raw["vote"]["fusion"],
                             {"poll": style["poll_weight"], "preset": style["preset_weight"]},
                             vote["min_valid_count"])
        return None if not self._commit(preview, outcome, narrated) else True

    async def _preview_phase(self, preview) -> dict[str, Any]:
        event = preview.event
        start = self._clock.now()
        self._phase = PHASE_PREVIEW
        self._event_view = {"event": self._event_info(event),
                            "narration": {"broadcast": "", "narration": "", "final": False},
                            "options": [], "result": None}
        preview_s = self._dur(self._cfg.params["vote"]["preview_seconds"])
        self._publish(protocol.build_event_preview, round=preview.round, event=self._event_info(event),
                      preview_ms=int(round(preview_s * MS)))
        narrated = await self._narrate(preview)
        await self._wait(start + preview_s - self._clock.now())
        return narrated

    async def _tally_phase(self, event_id: str, phase: str, duration: float) -> None:
        step = self._dur(1.0 / self._serve.raw["vote"]["tally_hz"])
        end_remaining = duration
        while True:
            self._publish(protocol.build_vote_tally, event_id=event_id, phase=phase, counts=self._box.counts(),
                          valid=self._box.valid, remaining_ms=max(0, int(round(end_remaining * MS))))
            if end_remaining <= EPSILON or self._fast:
                return
            chunk = min(step, end_remaining)
            self._phase_after = end_remaining - chunk
            await self._wait(chunk)
            self._phase_after = 0.0
            end_remaining = 0.0 if self._fast else end_remaining - chunk
            if end_remaining <= EPSILON:
                return

    # ------------------------------------------------------------ narration

    async def _narrate(self, preview) -> dict[str, Any]:
        """Stage 1 (streamed, pushed as narration_delta) and stage 2 concurrently."""
        event_id = preview.event.event_id
        snapshot = build_llm_snapshot(preview, self._cfg, self._llm_cfg, self._last_excerpt)
        frozen = freeze(snapshot)
        before = state_hash(self._engine.view())
        start = self._clock.now()
        streamed = {f: "" for f in STREAM_FIELDS}

        async def stage1():
            attempt = None
            buffer = ""
            result = None
            async for item in self._client.stream_stage1(frozen):
                if item.kind != KIND_DELTA:
                    result = item.result
                    continue
                if item.attempt != attempt:
                    if attempt is not None:
                        self._publish(protocol.build_narration_delta, event_id=event_id, attempt=item.attempt,
                                      field=STREAM_FIELDS[0], text="", reset=True)
                        for f in STREAM_FIELDS:
                            streamed[f] = ""
                    attempt, buffer = item.attempt, ""
                buffer += item.text
                for f in STREAM_FIELDS:
                    part = extract_partial_string(buffer, f)
                    if part is None or len(part) <= len(streamed[f]):
                        continue
                    new = part[len(streamed[f]):]
                    streamed[f] = part
                    self._event_view["narration"][f] = streamed[f][:NARRATION_MAX_CHARS]
                    self._publish(protocol.build_narration_delta, event_id=event_id, attempt=item.attempt,
                                  field=f, text=new[:NARRATION_MAX_CHARS])
            return result

        s1, s2 = await asyncio.gather(stage1(), self._client.stage2(frozen))
        result = NarrativeResult(stage1=s1, stage2=s2, latency_ms=max(0, int(round((self._clock.now() - start) * MS))))
        after = state_hash(self._engine.view())
        broadcast = lines.clip(s1.broadcast, BROADCAST_MAX_CHARS)
        narration = lines.clip(s1.narration, NARRATION_MAX_CHARS)
        replace = bool(s1.fallback) or streamed["broadcast"] != s1.broadcast or streamed["narration"] != s1.narration
        self._event_view["narration"] = {"broadcast": broadcast, "narration": narration, "final": True}
        self._publish(protocol.build_narration_final, event_id=event_id, broadcast=broadcast, narration=narration,
                      fallback=bool(s1.fallback), replace=replace)
        self._xin("preview", broadcast, stream_id=f"preview-{preview.round}")
        if not s1.fallback:
            self._last_excerpt = truncate_excerpt(s1.narration,
                                                  self._llm_cfg.raw["snapshot"]["last_narrative_excerpt_max_chars"])
        return {"snapshot": snapshot, "result": result, "before": before, "after": after}

    def _vote_options(self, preview, narrated) -> list[dict[str, Any]]:
        polished = {o["option_id"]: o["text"] for o in narrated["result"].stage2.options}
        out = []
        for o in preview.options:
            entry = {"option_id": o.option_id, "text": lines.clip(polished.get(o.option_id, o.skeleton_text),
                                                                   OPTION_MAX_CHARS),
                     "enabled": o.enabled}
            if not o.enabled and o.requires_reason:
                entry["reason"] = lines.clip(o.requires_reason, REASON_MAX_CHARS)
            out.append(entry)
        return out

    # ------------------------------------------------------------ resolve

    def _commit(self, preview, outcome: votes.VoteOutcome, narrated) -> bool:
        """tick with the fused option id, write the outputs, push the round. False on rollback."""
        try:
            record = self._engine.tick(chosen_option_id=outcome.option_id)
        except TickRolledBack as exc:
            self._writers["jsonl"].write_rollback(exc.round, exc.cause)
            self._xin("alert", redact(f"rolled back: {exc}"))
            self.rolled_back = True
            return False
        view = self._engine.view()
        self._writers["csv"].write_row(export.csv_row(record, view, self._cfg))
        self._writers["jsonl"].write(record)
        event = preview.event
        self._round = record.round
        self._tokens = lines.tokens_from_record(record)
        self._changes = list(record.effects["affinity"])
        if record.event is not None:
            self._linger.append((event, record.round + self._serve.raw["schedule"]["event"]["linger_rounds"]))
        self._plan(view, record.round, event)
        decision = None
        source = outcome.source
        chosen_text = None
        if record.event is not None:
            if record.event.get("decision_source") == votes.SOURCE_FALLBACK:
                source = votes.SOURCE_FALLBACK
            chosen = record.event["chosen_option"]
            skeleton = next(o["skeleton_text"] for o in record.event["options"] if o["option_id"] == chosen)
            chosen_text = skeleton
            if narrated is not None:
                chosen_text = next((o["text"] for o in narrated["result"].stage2.options
                                    if o["option_id"] == chosen), skeleton)
            chosen_text = lines.clip(chosen_text, OPTION_MAX_CHARS)
            decision = {"event_id": record.event["event_id"], "chosen_option": chosen, "source": source}
        if narrated is not None:
            self._write_logs(record, outcome, narrated, preview)
            result = {"source": source, "chosen_option": decision["chosen_option"], "chosen_text": chosen_text,
                      "counts": self._box.counts(), "valid": self._box.valid,
                      "min_valid": outcome.breakdown["min_valid"], "breakdown": thaw(outcome.breakdown)}
            self._event_view["result"] = result
            self._publish(protocol.build_vote_result, event_id=decision["event_id"], **result)
        self._phase = PHASE_RESULT if record.event is not None else PHASE_IDLE
        day, time_text = schedule.ship_time(record.round, self._serve)
        self._publish(protocol.build_round, round=record.round, ship_time={"day": day, "time": time_text},
                      crew=lines.crew_states(view, self._intents, self._tokens, self._cfg),
                      affinity=lines.affinity_summary(view, self._changes, self._cfg), decision=decision)
        if decision is not None:
            self._xin("result", lines.xin_result(decision["chosen_option"], chosen_text, source, self._serve))
        self._xin("system", lines.xin_system(record.round, time_text,
                                             lines.xin_summary(event.title if event else None, self._serve),
                                             self._serve))
        self._alerts(view)
        self._dialogue(record, event, narrated, view)
        return True

    def _alerts(self, view) -> None:
        bands = self._cfg.params["stress"]["bands"]
        for cid in self._cfg.params["crew_order"]:
            tier = schedule.tier_of(view["crew"][cid]["stress"], bands)
            if tier == CRITICAL_TIER and self._tiers[cid] != CRITICAL_TIER:
                self._xin("alert", lines.xin_alert(self._cfg.params["characters"][cid]["short"], self._serve))
            self._tiers[cid] = tier

    def _dialogue(self, record, event, narrated, view) -> None:
        bands = self._cfg.params["stress"]["bands"]
        event_id = event.event_id if event is not None else None
        spoken: list[tuple[str, str, str]] = []
        if narrated is not None and not narrated["result"].stage1.fallback:
            spoken = [(d["speaker"], d["line"], lines.SOURCE_LLM) for d in narrated["result"].stage1.dialogue]
        if event is not None and not spoken:
            speaker = event.actors[0]
            fields = {"title": event.title,
                      "location_label": self._llm_cfg.raw["narrative"]["room_labels"][event.location]}
            spoken = [(speaker, lines.template_line(lines.TEMPLATE_EVENT, speaker, record.round, fields,
                                                    self._cfg, self._serve), lines.SOURCE_TEMPLATE)]
        if event is None:
            speaker = lines.ambient_speaker(record.round, self._intents, self._cfg, self._serve)
            if speaker is not None:
                kind = self._intents[speaker].intent
                spoken = [(speaker, lines.template_line(kind, speaker, record.round, {}, self._cfg, self._serve),
                           lines.SOURCE_TEMPLATE)]
        for speaker, line, source in spoken:
            self._line_no += 1
            body = lines.dialogue_body(
                line_id=f"r{record.round}-{self._line_no}", speaker=speaker, line=line,
                intent=self._intents[speaker], tier=schedule.tier_of(view["crew"][speaker]["stress"], bands),
                token_edge=self._tokens[speaker]["edge"], event_id=event_id, source=source,
                llm_cfg=self._llm_cfg, serve_cfg=self._serve)
            self._publish(protocol.build_dialogue, **body)

    # ------------------------------------------------------------ outputs

    def _open_writers(self) -> None:
        self._out_dir.mkdir(parents=True, exist_ok=True)
        exp = self._cfg.params["export"]
        self._writers = {
            "csv": export.CsvWriter(self._out_dir / exp["csv_filename"], self._cfg.params["crew_order"]),
            "jsonl": export.JsonlWriter(self._out_dir / exp["jsonl_filename"]),
            "narrative": NarrativeJsonlWriter(self._out_dir / self._llm_cfg.raw["output"]["narrative_jsonl"]),
            "votes": open(self._out_dir / self._serve.raw["output"]["vote_log"], "w", encoding="utf-8",
                          newline="\n"),
        }

    def _close_writers(self) -> None:
        for writer in self._writers.values():
            writer.close()
        self._writers = {}

    def _write_logs(self, record, outcome: votes.VoteOutcome, narrated, preview) -> None:
        chosen = record.event["chosen_option"]
        self._writers["narrative"].write(narrative_entry(
            snapshot=narrated["snapshot"], result=narrated["result"], cfg=self._cfg,
            provider=self._llm_cfg.provider, model=self._llm_cfg.model,
            state_hash_before=narrated["before"], state_hash_after=narrated["after"],
            chosen_option=chosen, warnings=()))
        entry = {"round": record.round, "event_id": record.event["event_id"], "counts": self._box.counts(),
                 "valid": self._box.valid, "outcome": {"option_id": outcome.option_id, "source": outcome.source},
                 "chosen_option": chosen, "auto_choice": preview.auto_choice,
                 "breakdown": thaw(outcome.breakdown)}
        fh = self._writers["votes"]
        fh.write(_jsonl(entry) + "\n")
        fh.flush()

    async def _feed_danmaku(self) -> None:
        async for message in self._danmaku.messages():
            self.submit_danmaku(message)
