"""Load serve.yaml and room_access.json into a frozen ServeConfig (P5 §3.1, D6 / D9).

Order: YAML -> plaintext-secret scan (key names ending in _env are allowed) -> CLI overrides
-> JSON Schema -> semantic checks against params.yaml and room_access.json. The WS token is
read from the environment variable named in auth.token_env; it only lives in memory and
repr() never shows it.
"""
from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Mapping

from ..config import DATA_DIR, Config, ConfigError, _check_key_set, freeze, load_yaml, thaw, validate
from ..narrative.llm_config import check_no_plaintext_secrets

DEFAULT_SERVE_CONFIG = DATA_DIR / "serve.yaml"
DEFAULT_ROOM_ACCESS = DATA_DIR / "room_access.json"
SERVE_SCHEMA = "serve_schema"
ROOM_ACCESS_SCHEMA = "room_access_schema"
MINUTES_PER_DAY = 24 * 60
MINUTES_PER_HOUR = 60
REDACTED = "***"
INTENT_ROOM_SLOTS = frozenset({"work", "rest", "sleep", "duty"})   # intents a null block room can resolve


@dataclass(frozen=True)
class ServeConfig:
    raw: Mapping[str, Any]
    path: str
    room_access: Mapping[str, Any]
    room_access_path: str
    tick_seconds: float              # resolved: clock.tick_seconds or params.engine.tick_interval_seconds
    time_scale: float
    token: str | None = field(default=None, repr=False)

    @property
    def token_required(self) -> bool:
        return self.token is not None

    def __repr__(self) -> str:
        token = REDACTED if self.token else None
        return (f"ServeConfig(path={self.path!r}, tick_seconds={self.tick_seconds}, "
                f"time_scale={self.time_scale}, token={token!r})")


# ---------------------------------------------------------------- helpers

def minutes_of(hhmm: str) -> int:
    hours, minutes = hhmm.split(":")
    return int(hours) * MINUTES_PER_HOUR + int(minutes)


def can_enter(crew_id: str, room_id: str, room_access: Mapping[str, Any]) -> bool:
    """Same rule as src/ship3d/ship.config.ts canEnter: sealed nobody, private owner only,
    restricted listed crew only, everything else open."""
    if room_id in room_access["sealed"]:
        return False
    if room_id in room_access["private"]:
        return room_access["private"][room_id] == crew_id
    if room_id in room_access["restricted"]:
        return crew_id in room_access["restricted"][room_id]
    return True


def _deep_merge(base: dict, overrides: Mapping) -> dict:
    out = dict(base)
    for key, value in overrides.items():
        if isinstance(value, Mapping) and isinstance(out.get(key), dict):
            out[key] = _deep_merge(out[key], value)
        else:
            out[key] = thaw(value)
    return out


def _block_minutes(block: Mapping[str, Any]) -> tuple[range, ...]:
    start, end = minutes_of(block["from"]), minutes_of(block["to"])
    if start < end:
        return (range(start, end),)
    return (range(start, MINUTES_PER_DAY), range(0, end))


# ---------------------------------------------------------------- semantics

def load_room_access(path: str | Path | None, cfg: Config) -> Mapping[str, Any]:
    path = Path(path) if path is not None else DEFAULT_ROOM_ACCESS
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
    except OSError as exc:
        raise ConfigError(f"cannot read file: {exc}", file=path) from exc
    except ValueError as exc:
        raise ConfigError(f"invalid JSON: {exc}", file=path) from exc
    validate(doc, ROOM_ACCESS_SCHEMA, path)
    rooms = set(cfg.params["world"]["room_ids"])
    crew = set(cfg.params["crew_order"])
    for idx, room in enumerate(doc["sealed"]):
        if room not in rooms:
            raise ConfigError("room not in world.room_ids", file=path, key_path=("sealed", idx))
    for table in ("private", "restricted"):
        for room, who in doc[table].items():
            if room not in rooms:
                raise ConfigError("room not in world.room_ids", file=path, key_path=(table, room))
            for member in ([who] if isinstance(who, str) else who):
                if member not in crew:
                    raise ConfigError(f"{member!r} not in crew_order", file=path, key_path=(table, room))
    seen: set[str] = set()
    for table in ("sealed", "private", "restricted"):
        for room in doc[table]:
            if room in seen:
                raise ConfigError("room listed in more than one access table", file=path, key_path=(table, room))
            seen.add(room)
    return freeze(doc)


def _check_room(room: str, crew_ids, rooms: set, access, file, key_path) -> None:
    if room not in rooms:
        raise ConfigError("room not in world.room_ids", file=file, key_path=key_path)
    for cid in crew_ids:
        if not can_enter(cid, room, access):
            raise ConfigError(f"{cid} may not enter {room} (room_access.json)", file=file, key_path=key_path)


def check_serve_semantics(doc: Mapping, cfg: Config, access: Mapping, file) -> None:
    params = cfg.params
    crew_order = tuple(params["crew_order"])
    rooms = set(params["world"]["room_ids"])
    intents = set(params["world"]["activity_intents"])
    tiers = set(params["stress"]["bands"])
    schedule = doc["schedule"]

    covered = [0] * MINUTES_PER_DAY
    for idx, block in enumerate(schedule["blocks"]):
        key = ("schedule", "blocks", idx)
        if block["from"] == block["to"]:
            raise ConfigError("empty block (from == to)", file=file, key_path=key)
        if block["intent"] not in intents:
            raise ConfigError("intent not in params world.activity_intents", file=file, key_path=(*key, "intent"))
        if block["room"] is None:
            if block["intent"] not in INTENT_ROOM_SLOTS:
                raise ConfigError(f"intent {block['intent']!r} needs a room", file=file, key_path=(*key, "room"))
        else:
            _check_room(block["room"], crew_order, rooms, access, file, (*key, "room"))
        for span in _block_minutes(block):
            for minute in span:
                covered[minute] += 1
    for minute, count in enumerate(covered):
        if count != 1:
            what = "overlap" if count else "gap"
            raise ConfigError(f"schedule {what} at {minute // 60:02d}:{minute % 60:02d}", file=file,
                              key_path=("schedule", "blocks"))

    _check_key_set(schedule["crew"].keys(), crew_order, file, ("schedule", "crew"))
    for cid, entry in schedule["crew"].items():
        key = ("schedule", "crew", cid)
        for slot in ("work_rooms", "rest_rooms"):
            for idx, room in enumerate(entry[slot]):
                _check_room(room, (cid,), rooms, access, file, (*key, slot, idx))
        for slot in ("duty_room", "cabin"):
            _check_room(entry[slot], (cid,), rooms, access, file, (*key, slot))

    watch = schedule["night_watch"]
    if watch["intent"] not in intents:
        raise ConfigError("intent not in params world.activity_intents", file=file,
                          key_path=("schedule", "night_watch", "intent"))
    for idx, cid in enumerate(watch["roster"]):
        if cid not in crew_order:
            raise ConfigError(f"{cid!r} not in crew_order", file=file,
                              key_path=("schedule", "night_watch", "roster", idx))

    for idx, rule in enumerate(schedule["stress_rules"]):
        key = ("schedule", "stress_rules", idx)
        if rule["tier"] not in tiers:
            raise ConfigError("tier not in params stress.bands", file=file, key_path=(*key, "tier"))
        for name in (*rule["intents"], rule["to_intent"]):
            if name not in intents:
                raise ConfigError(f"intent {name!r} not in params world.activity_intents", file=file, key_path=key)

    event = schedule["event"]
    for room, target in event["fallback_rooms"].items():
        if room not in rooms:
            raise ConfigError("room not in world.room_ids", file=file,
                              key_path=("schedule", "event", "fallback_rooms", room))
        _check_room(target, crew_order, rooms, access, file, ("schedule", "event", "fallback_rooms", room))
    _check_room(event["fallback_default"], crew_order, rooms, access, file,
                ("schedule", "event", "fallback_default"))

    distribution = doc["danmaku"]["mock"]["distribution"]
    if sum(distribution.values()) <= 0:
        raise ConfigError("distribution weights sum to 0", file=file, key_path=("danmaku", "mock", "distribution"))


# ---------------------------------------------------------------- load

def load_serve_config(path: str | Path | None, cfg: Config, *, room_access_path: str | Path | None = None,
                      overrides: Mapping[str, Any] | None = None,
                      environ: Mapping[str, str] | None = None) -> ServeConfig:
    """Load, check and freeze serve.yaml (path None -> DEFAULT_SERVE_CONFIG). overrides is a
    nested mapping deep-merged before validation (CLI options). Raises ConfigError."""
    path = Path(path) if path is not None else DEFAULT_SERVE_CONFIG
    environ = os.environ if environ is None else environ
    doc = load_yaml(path)
    check_no_plaintext_secrets(doc, path, allow_env_names=True)
    if overrides:
        check_no_plaintext_secrets(overrides, "<command line>", allow_env_names=True)
        if not isinstance(doc, dict):
            raise ConfigError("serve.yaml must be a mapping", file=path)
        doc = _deep_merge(doc, overrides)
    validate(doc, SERVE_SCHEMA, path)
    access = load_room_access(room_access_path, cfg)
    check_serve_semantics(doc, cfg, access, path)
    tick = doc["clock"]["tick_seconds"]
    if tick is None:
        tick = cfg.params["engine"]["tick_interval_seconds"]
    if tick < 1:
        raise ConfigError("tick seconds must be >= 1", file=path, key_path=("clock", "tick_seconds"))
    token = environ.get(doc["auth"]["token_env"])
    token = token.strip() if token and token.strip() else None
    return ServeConfig(
        raw=freeze(doc),
        path=str(path),
        room_access=access,
        room_access_path=str(room_access_path if room_access_path is not None else DEFAULT_ROOM_ACCESS),
        tick_seconds=float(tick),
        time_scale=float(doc["clock"]["time_scale"]),
        token=token,
    )
