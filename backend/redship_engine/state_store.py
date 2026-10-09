"""Single source of truth for the simulation state (design §5).

State lives only in StateStore._state. Everyone else gets a deep-frozen
StateView; the one-shot StateWriter (held by rule_engine) mutates a deepcopy
draft inside an atomic transaction that either commits wholesale or rolls back.
"""
from __future__ import annotations

import copy
import json
import os
from contextlib import contextmanager
from dataclasses import dataclass, field, fields
from pathlib import Path
from typing import Any, Iterator, Mapping

import jsonschema

from .config import Config, ConfigError, freeze, thaw

StateView = Mapping[str, Any]

__all__ = (
    "Ocean", "CrewState", "MemoryEntry", "PreviousRoundContext", "EngineMeta",
    "CaptainProjection", "GlobalState", "StateView", "freeze", "thaw", "to_json", "from_json",
    "build_initial_state", "check_static_invariants", "check_commit_invariants",
    "InvariantViolation", "TickRolledBack", "WriterAlreadyIssued", "StateStore", "StateWriter",
)


# ---------------------------------------------------------------- dataclasses

@dataclass(frozen=True)
class Ocean:
    openness: float
    conscientiousness: float
    extraversion: float
    agreeableness: float
    neuroticism: float

    @classmethod
    def from_mapping(cls, d: Mapping[str, Any]) -> "Ocean":
        return cls(**{f.name: float(d[f.name]) for f in fields(cls)})

    def to_json(self) -> dict:
        return {f.name: getattr(self, f.name) for f in fields(self)}


@dataclass
class CrewState:
    crew_id: str
    ocean: Ocean
    stress: float
    latent_tension: float
    latent_tension_floor: float
    room_id: str | None
    activity_intent: str | None


@dataclass
class MemoryEntry:
    memory_id: str
    holder: str
    event_id: str
    summary: str
    emotion_bias: str
    timestamp: int
    tag_list: list[str]
    initial_strength: float
    current_strength: float
    decay_rate: float
    emotion_valence: float
    trauma: bool
    source: str
    last_touched: int | None


@dataclass
class PreviousRoundContext:
    last_narrative_summary: str = ""
    last_decision: str = ""
    last_affinity_change: dict[str, float] = field(default_factory=dict)


@dataclass
class EngineMeta:
    rounds_since_event: int = 0
    event_last_fired: dict[str, int] = field(default_factory=dict)
    # Starvation debt: times a major candidate was merged away since it last fired (be-m12b).
    event_suppressed: dict[str, int] = field(default_factory=dict)
    affinity_window: list[dict[str, float]] = field(default_factory=list)
    next_memory_seq: int = 0
    previous_round_context: PreviousRoundContext = field(default_factory=PreviousRoundContext)


@dataclass
class CaptainProjection:
    to_captain: dict[str, float]
    from_captain: dict[str, float]


@dataclass
class GlobalState:
    round: int
    hull_health: float
    crew: dict[str, CrewState]
    affinity: dict[str, dict[str, float]]
    captain_projection: CaptainProjection
    memory_active: list[MemoryEntry]
    memory_repressed: list[MemoryEntry]
    engine: EngineMeta


# ---------------------------------------------------------------- exceptions

class InvariantViolation(Exception):
    """A commit invariant (I1-I7) does not hold."""


class WriterAlreadyIssued(Exception):
    """StateStore.issue_writer() may only be called once."""


class TickRolledBack(Exception):
    """A tick failed; the draft was discarded and the committed state is unchanged."""

    def __init__(self, round_no: int, cause: BaseException) -> None:
        self.round = round_no
        self.cause = cause
        super().__init__(f"round {round_no} rolled back: {type(cause).__name__}: {cause}")


# ---------------------------------------------------------------- JSON codec

def _memory_to_json(m: MemoryEntry) -> dict:
    return {f.name: copy.deepcopy(getattr(m, f.name)) for f in fields(m)}


def _memory_from_json(d: Mapping[str, Any]) -> MemoryEntry:
    return MemoryEntry(
        memory_id=d["memory_id"],
        holder=d["holder"],
        event_id=d["event_id"],
        summary=d["summary"],
        emotion_bias=d["emotion_bias"],
        timestamp=int(d["timestamp"]),
        tag_list=list(d["tag_list"]),
        initial_strength=float(d["initial_strength"]),
        current_strength=float(d["current_strength"]),
        decay_rate=float(d["decay_rate"]),
        emotion_valence=float(d["emotion_valence"]),
        trauma=bool(d["trauma"]),
        source=d["source"],
        last_touched=None if d["last_touched"] is None else int(d["last_touched"]),
    )


def to_json(state: GlobalState) -> dict:
    """Serialize to the state_schema.json layout (design §5.2)."""
    ctx = state.engine.previous_round_context
    return {
        "round": state.round,
        "hull": {"health": state.hull_health},
        "crew": {
            cid: {
                "ocean": c.ocean.to_json() if isinstance(c.ocean, Ocean) else copy.deepcopy(c.ocean),
                "stress": c.stress,
                "latent_tension": c.latent_tension,
                "latent_tension_floor": c.latent_tension_floor,
                "room_id": c.room_id,
                "activity_intent": c.activity_intent,
            }
            for cid, c in state.crew.items()
        },
        "affinity": {src: dict(row) for src, row in state.affinity.items()},
        "captain_projection": {
            "to_captain": dict(state.captain_projection.to_captain),
            "from_captain": dict(state.captain_projection.from_captain),
        },
        "memory": {
            "active": [_memory_to_json(m) for m in state.memory_active],
            "repressed": [_memory_to_json(m) for m in state.memory_repressed],
        },
        "engine": {
            "rounds_since_event": state.engine.rounds_since_event,
            "event_last_fired": dict(state.engine.event_last_fired),
            "event_suppressed": dict(state.engine.event_suppressed),
            "affinity_window": [dict(w) for w in state.engine.affinity_window],
            "next_memory_seq": state.engine.next_memory_seq,
            "previous_round_context": {
                "last_narrative_summary": ctx.last_narrative_summary,
                "last_decision": ctx.last_decision,
                "last_affinity_change": dict(ctx.last_affinity_change),
            },
        },
    }


def from_json(d: Mapping[str, Any], cfg: Config) -> GlobalState:
    """Inverse of to_json; crew / affinity ordered by params.crew_order."""
    d = thaw(d)
    crew_order = cfg.params["crew_order"]
    ctx = d["engine"]["previous_round_context"]
    return GlobalState(
        round=int(d["round"]),
        hull_health=float(d["hull"]["health"]),
        crew={
            cid: CrewState(
                crew_id=cid,
                ocean=Ocean.from_mapping(d["crew"][cid]["ocean"]),
                stress=float(d["crew"][cid]["stress"]),
                latent_tension=float(d["crew"][cid]["latent_tension"]),
                latent_tension_floor=float(d["crew"][cid]["latent_tension_floor"]),
                room_id=d["crew"][cid]["room_id"],
                activity_intent=d["crew"][cid]["activity_intent"],
            )
            for cid in crew_order
        },
        affinity={
            src: {dst: float(d["affinity"][src][dst]) for dst in crew_order if dst != src}
            for src in crew_order
        },
        captain_projection=CaptainProjection(
            to_captain={cid: float(d["captain_projection"]["to_captain"][cid]) for cid in crew_order},
            from_captain={cid: float(d["captain_projection"]["from_captain"][cid]) for cid in crew_order},
        ),
        memory_active=[_memory_from_json(m) for m in d["memory"]["active"]],
        memory_repressed=[_memory_from_json(m) for m in d["memory"]["repressed"]],
        engine=EngineMeta(
            rounds_since_event=int(d["engine"]["rounds_since_event"]),
            event_last_fired={k: int(v) for k, v in d["engine"]["event_last_fired"].items()},
            event_suppressed={k: int(v) for k, v in d["engine"]["event_suppressed"].items()},
            affinity_window=[{k: float(v) for k, v in w.items()} for w in d["engine"]["affinity_window"]],
            next_memory_seq=int(d["engine"]["next_memory_seq"]),
            previous_round_context=PreviousRoundContext(
                last_narrative_summary=ctx["last_narrative_summary"],
                last_decision=ctx["last_decision"],
                last_affinity_change={k: float(v) for k, v in ctx["last_affinity_change"].items()},
            ),
        ),
    )


def build_initial_state(cfg: Config) -> GlobalState:
    """Round-0 state from init_state + params.characters OCEAN (design §13.2)."""
    init = cfg.init_state
    params = cfg.params
    crew_order = params["crew_order"]
    memories = [
        MemoryEntry(
            memory_id=f"init_{m['holder']}_{m['tag']}",
            holder=m["holder"],
            event_id=m["tag"],
            summary=m["summary"],
            emotion_bias=m["emotion_bias"],
            timestamp=0,
            tag_list=list(m["trigger_tags"]),
            initial_strength=float(m["weight"]),
            current_strength=float(m["weight"]),
            decay_rate=float(m["decay_rate"]),
            emotion_valence=float(m["emotion_valence"]),
            trauma=bool(m["trauma"]),
            source="initial",
            last_touched=None,
        )
        for m in init["initial_memories"]
    ]
    return GlobalState(
        round=int(init["round"]),
        hull_health=float(init["hull"]["health"]),
        crew={
            cid: CrewState(
                crew_id=cid,
                ocean=Ocean.from_mapping(params["characters"][cid]["ocean"]),
                stress=float(init["crew"][cid]["stress"]),
                latent_tension=float(init["crew"][cid]["latent_tension"]),
                latent_tension_floor=float(init["crew"][cid]["latent_tension"]),
                room_id=init["crew"][cid]["room_id"],
                activity_intent=init["crew"][cid]["activity_intent"],
            )
            for cid in crew_order
        },
        affinity={
            src: {dst: float(init["affinity"][src][dst]) for dst in crew_order if dst != src}
            for src in crew_order
        },
        captain_projection=CaptainProjection(
            to_captain={cid: float(init["captain_projection"]["to_captain"][cid]) for cid in crew_order},
            from_captain={cid: float(init["captain_projection"]["from_captain"][cid]) for cid in crew_order},
        ),
        memory_active=memories,
        memory_repressed=[],
        engine=EngineMeta(),
    )


# ---------------------------------------------------------------- invariants

def _in_range(value: Any, bounds) -> bool:
    lo, hi = bounds
    return isinstance(value, (int, float)) and not isinstance(value, bool) and lo <= value <= hi


def check_static_invariants(state: GlobalState, cfg: Config) -> None:
    """I2-I7 (everything except the round step). Raises InvariantViolation."""
    params = cfg.params
    ranges = params["ranges"]
    crew_order = list(params["crew_order"])
    init = cfg.init_state

    if list(state.crew) != crew_order:
        raise InvariantViolation("crew keys must equal crew_order")

    # I2 value ranges
    for cid, c in state.crew.items():
        if not _in_range(c.stress, ranges["stress"]):
            raise InvariantViolation(f"I2: stress of {cid} = {c.stress!r} outside {list(ranges['stress'])}")
        if not _in_range(c.latent_tension, ranges["latent_tension"]):
            raise InvariantViolation(f"I2: latent_tension of {cid} = {c.latent_tension!r} out of range")
        if c.latent_tension < c.latent_tension_floor:
            raise InvariantViolation(f"I2: latent_tension of {cid} below its floor")
    for src, row in state.affinity.items():
        for dst, value in row.items():
            if not _in_range(value, ranges["affinity"]):
                raise InvariantViolation(f"I2: affinity {src}->{dst} = {value!r} out of range")
    for m in (*state.memory_active, *state.memory_repressed):
        for name in ("current_strength", "initial_strength"):
            if not _in_range(getattr(m, name), ranges["memory_strength"]):
                raise InvariantViolation(f"I2: {name} of {m.memory_id} out of range")

    # I3 OCEAN is read-only
    for cid, c in state.crew.items():
        expected = Ocean.from_mapping(params["characters"][cid]["ocean"])
        if not isinstance(c.ocean, Ocean) or c.ocean != expected:
            raise InvariantViolation(f"I3: ocean of {cid} differs from params.characters")

    # I4 captain projection and hull never evolve
    proj = state.captain_projection
    for side in ("to_captain", "from_captain"):
        expected = {cid: float(v) for cid, v in init["captain_projection"][side].items()}
        if dict(getattr(proj, side)) != expected:
            raise InvariantViolation(f"I4: captain_projection.{side} differs from init_state")
    if state.hull_health != float(init["hull"]["health"]):
        raise InvariantViolation("I4: hull health differs from init_state")

    # I5 memory ids unique, one pool each, holder known
    seen = set()
    for m in (*state.memory_active, *state.memory_repressed):
        if m.memory_id in seen:
            raise InvariantViolation(f"I5: duplicate memory_id {m.memory_id}")
        seen.add(m.memory_id)
        if m.holder not in crew_order:
            raise InvariantViolation(f"I5: memory {m.memory_id} holder {m.holder!r} not in crew_order")

    # I6 exactly the directed crew pairs, no self loops, no captain
    if set(state.affinity) != set(crew_order):
        raise InvariantViolation("I6: affinity sources must equal crew_order")
    for src, row in state.affinity.items():
        if set(row) != set(crew_order) - {src}:
            raise InvariantViolation(f"I6: affinity targets of {src} must be the other crew")

    # I7 schema
    error = jsonschema.exceptions.best_match(cfg.state_validator.iter_errors(to_json(state)))
    if error is not None:
        path = ".".join(str(p) for p in error.absolute_path) or "<root>"
        raise InvariantViolation(f"I7: state_schema [{path}]: {error.message}")


def check_commit_invariants(prev: GlobalState, draft: GlobalState, cfg: Config) -> None:
    """I1 + static invariants, run before every commit."""
    if draft.round != prev.round + 1:
        raise InvariantViolation(f"I1: round must advance by 1 ({prev.round} -> {draft.round})")
    check_static_invariants(draft, cfg)


# ---------------------------------------------------------------- store

class StateWriter:
    """One-shot write capability; only rule_engine should hold it."""

    def __init__(self, store: "StateStore") -> None:
        self._store = store

    @contextmanager
    def transaction(self) -> Iterator[GlobalState]:
        store = self._store
        prev = store._state
        draft = copy.deepcopy(prev)
        try:
            yield draft
            check_commit_invariants(prev, draft, store._cfg)
        except Exception as exc:
            raise TickRolledBack(prev.round + 1, exc) from exc
        store._state = draft


class StateStore:
    def __init__(self, state: GlobalState, cfg: Config) -> None:
        self._cfg = cfg
        self._state = state
        self._writer_issued = False

    @classmethod
    def from_config(cls, cfg: Config) -> "StateStore":
        state = build_initial_state(cfg)
        try:
            check_static_invariants(state, cfg)
        except InvariantViolation as exc:
            raise ConfigError(str(exc), file=cfg.paths["init_state"]) from exc
        return cls(state, cfg)

    @classmethod
    def load(cls, path: str | Path, cfg: Config) -> "StateStore":
        """Load a saved state; schema + static invariants I2-I7 (plan D5)."""
        path = Path(path)
        try:
            doc = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            raise ConfigError(f"cannot read state JSON: {exc}", file=path) from exc
        error = jsonschema.exceptions.best_match(cfg.state_validator.iter_errors(doc))
        if error is not None:
            raise ConfigError(f"schema: {error.message}", file=path, key_path=error.absolute_path)
        state = from_json(doc, cfg)
        try:
            check_static_invariants(state, cfg)
        except InvariantViolation as exc:
            raise ConfigError(str(exc), file=path) from exc
        return cls(state, cfg)

    def save(self, path: str | Path) -> None:
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_name(path.name + ".tmp")
        tmp.write_text(json.dumps(to_json(self._state), ensure_ascii=False, indent=2),
                       encoding="utf-8")
        os.replace(tmp, path)

    def view(self) -> StateView:
        return freeze(to_json(self._state))

    def issue_writer(self) -> StateWriter:
        if self._writer_issued:
            raise WriterAlreadyIssued("StateStore.issue_writer() was already called")
        self._writer_issued = True
        return StateWriter(self)
