"""Ship time and per-round location intents (P5 plan §3.4, D5).

Intents are a read-only projection for the stage: they are derived every round from ship
time + serve.yaml schedule + stress tier + the event in focus, and are never written into
the engine state. plan_intents() is a pure function; its only randomness is hashrng.u.
Rules, in order (later ones override): base schedule, night watch, stress, event actors,
and last the room-access check, so no path can send anybody into a room they may not enter.
"""
from __future__ import annotations

from dataclasses import dataclass
from types import MappingProxyType
from typing import Any, Iterable, Mapping

from .. import hashrng
from ..config import Config
from ..state_store import StateView
from .serve_config import MINUTES_PER_DAY, ServeConfig, can_enter, minutes_of

REASON_SCHEDULE = "schedule"
REASON_DUTY = "duty"
REASON_STRESS = "stress"
REASON_EVENT = "event"
REASON_FALLBACK = "fallback:"
INTENT_WORK = "work"
INTENT_REST = "rest"
INTENT_SLEEP = "sleep"
INTENT_DUTY = "duty"
INTENT_EVENT = "event"
ROOM_SLOT_CABIN = "cabin"
NOON = 12 * 60      # the night-watch shift belongs to the ship day on which it started


@dataclass(frozen=True)
class Intent:
    room: str
    intent: str
    reason: str

    def to_json(self) -> dict[str, str]:
        return {"room": self.room, "intent": self.intent, "reason": self.reason}


def _total_minutes(round_no: int, serve_cfg: ServeConfig) -> int:
    st = serve_cfg.raw["ship_time"]
    return minutes_of(st["start"]) + (max(round_no, 1) - 1) * st["minutes_per_round"]


def ship_time(round_no: int, serve_cfg: ServeConfig) -> tuple[int, str]:
    """(ship day, "HH:MM") of a round; round 1 = start_day at ship_time.start."""
    total = _total_minutes(round_no, serve_cfg)
    minute = total % MINUTES_PER_DAY
    return serve_cfg.raw["ship_time"]["start_day"] + total // MINUTES_PER_DAY, f"{minute // 60:02d}:{minute % 60:02d}"


def tier_of(stress: float, bands: Mapping[str, float]) -> str:
    """Name of the last lower bound <= stress (params.stress.bands is strictly increasing)."""
    chosen = next(iter(bands))
    for name, bound in bands.items():
        if stress >= bound:
            chosen = name
    return chosen


def _block_at(minute: int, blocks) -> Mapping[str, Any]:
    for block in blocks:
        start, end = minutes_of(block["from"]), minutes_of(block["to"])
        inside = start <= minute < end if start < end else (minute >= start or minute < end)
        if inside:
            return block
    raise ValueError(f"no schedule block covers minute {minute}")   # serve_config rules this out


def night_watcher(round_no: int, serve_cfg: ServeConfig) -> str | None:
    roster = serve_cfg.raw["schedule"]["night_watch"]["roster"]
    if not roster:
        return None
    total = _total_minutes(round_no, serve_cfg)
    day_index = total // MINUTES_PER_DAY - (1 if total % MINUTES_PER_DAY < NOON else 0)
    return roster[day_index % len(roster)]


def _pick(rooms, seed: int, block_no: int, purpose: str) -> str:
    return rooms[int(hashrng.u(seed, block_no, purpose) * len(rooms))]


def _slot_room(intent: str, cid: str, entry: Mapping[str, Any], seed: int, block_no: int) -> str:
    if intent == INTENT_WORK:
        return _pick(entry["work_rooms"], seed, block_no, f"work:{cid}")
    if intent == INTENT_REST:
        return _pick(entry["rest_rooms"], seed, block_no, f"rest:{cid}")
    if intent == INTENT_DUTY:
        return entry["duty_room"]
    return entry["cabin"]


def plan_intents(view: StateView, round_no: int, event: Any, linger: Iterable[Any],
                 serve_cfg: ServeConfig, cfg: Config) -> Mapping[str, Intent]:
    """crew_id -> Intent for round_no. event: the event in focus this round (anything with
    .actors / .location, or None); linger: earlier events whose actors still stay at their
    location (oldest first, event wins over them)."""
    schedule = serve_cfg.raw["schedule"]
    access = serve_cfg.room_access
    bands = cfg.params["stress"]["bands"]
    minute = _total_minutes(round_no, serve_cfg) % MINUTES_PER_DAY
    block = _block_at(minute, schedule["blocks"])
    block_no = round_no // schedule["work_block_rounds"]
    watcher = night_watcher(round_no, serve_cfg)
    watch_intent = schedule["night_watch"]["intent"]
    focus = [e for e in (*linger, event) if e is not None]
    fallback = schedule["event"]["fallback_rooms"]
    out: dict[str, Intent] = {}
    for cid in cfg.params["crew_order"]:
        entry = schedule["crew"][cid]
        intent = block["intent"]
        room = block["room"] or _slot_room(intent, cid, entry, cfg.seed, block_no)
        reason = REASON_SCHEDULE
        if intent == watch_intent and cid == watcher:                                    # rule 1
            intent, room, reason = INTENT_DUTY, entry["duty_room"], REASON_DUTY
        tier = tier_of(view["crew"][cid]["stress"], bands)
        for rule in schedule["stress_rules"]:                                            # rule 2
            if rule["tier"] == tier and intent in rule["intents"]:
                slot = "cabin" if rule["to_room"] == ROOM_SLOT_CABIN else "duty_room"
                intent, room, reason = rule["to_intent"], entry[slot], REASON_STRESS
                break
        for ev in focus:                                                                 # rule 3
            if cid in ev.actors:
                intent, room, reason = INTENT_EVENT, ev.location, REASON_EVENT
        if not can_enter(cid, room, access):                                             # rule 4
            reason = f"{REASON_FALLBACK}{room}"
            room = fallback.get(room, schedule["event"]["fallback_default"])
        out[cid] = Intent(room=room, intent=intent, reason=reason)
    return MappingProxyType(out)
