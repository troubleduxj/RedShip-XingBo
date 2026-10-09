"""Memory system (design §7).

Read-only interfaces take a StateView. Mutators (create / cues / decay /
capacity) act on a transaction draft and are only called by rule_engine inside
StateWriter.transaction(); they return the affected memory ids for the record.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable

from .config import Config
from .state_store import GlobalState, MemoryEntry, StateView
from .tags import EffectBundle, MemorySpec

# MemoryEntry.source for memories created at runtime by a tag (initial ones use "initial").
RUNTIME_SOURCE = "runtime"


@dataclass(frozen=True)
class TokenTrigger:
    triggered: bool
    reasons: tuple[str, ...]

    def to_json(self) -> dict:
        return {"triggered": self.triggered, "reasons": list(self.reasons)}


def _active_of(view: StateView, crew_id: str) -> list:
    """Active memories of one holder, strongest first (ties by memory_id)."""
    entries = [m for m in view["memory"]["active"] if m["holder"] == crew_id]
    return sorted(entries, key=lambda m: (-m["current_strength"], m["memory_id"]))


def strongest(view: StateView, crew_id: str) -> tuple[str, float] | None:
    """(event_id, strength) of the holder's strongest active memory, or None."""
    entries = _active_of(view, crew_id)
    if not entries:
        return None
    return entries[0]["event_id"], entries[0]["current_strength"]


def emotional_underlay(view: StateView, crew_id: str, cfg: Config) -> list[str]:
    """emotion_bias of active memories with strength >= memory.weight_threshold."""
    threshold = cfg.params["memory"]["weight_threshold"]
    return [m["emotion_bias"] for m in _active_of(view, crew_id) if m["current_strength"] >= threshold]


def accumulation(view: StateView, crew_id: str, round_no: int, cfg: Config) -> int:
    """Count of negative active memories touched within events.memory_window_rounds."""
    window = cfg.params["events"]["memory_window_rounds"]
    return sum(
        1
        for m in view["memory"]["active"]
        if m["holder"] == crew_id
        and m["emotion_valence"] < 0
        and m["last_touched"] is not None
        and m["last_touched"] >= round_no - window
    )


def token_trigger(view: StateView, crew_id: str, cfg: Config) -> TokenTrigger:
    """Token micro-action rule (doc C: stress >= danger or a memory >= weight threshold, plan D6)."""
    danger = cfg.params["stress"]["thresholds"]["danger"]
    threshold = cfg.params["memory"]["weight_threshold"]
    reasons = []
    stress = view["crew"][crew_id]["stress"]
    if stress >= danger:
        reasons.append(f"stress {stress:.4f} >= danger {danger}")
    for m in _active_of(view, crew_id):
        if m["current_strength"] >= threshold:
            reasons.append(f"memory {m['event_id']} {m['current_strength']:.4f} >= {threshold}")
    return TokenTrigger(triggered=bool(reasons), reasons=tuple(reasons))


# ---------------------------------------------------------------- mutators (draft only)

def decay_rate_for(spec: MemorySpec, holder: str, cfg: Config) -> float:
    """§7.2: trauma -> memory.trauma_decay[holder]; else base x (1 - N_holder x damping)."""
    mem = cfg.params["memory"]
    if spec.trauma:
        return float(mem["trauma_decay"][holder])
    neuroticism = cfg.params["characters"][holder]["ocean"]["neuroticism"]
    return float(mem["base_decay_per_tick"] * (1 - neuroticism * mem["ocean_n_damping"]))


def _find(pool: list[MemoryEntry], holder: str, event_id: str) -> MemoryEntry | None:
    return next((m for m in pool if m.holder == holder and m.event_id == event_id), None)


def _move(entry: MemoryEntry, source: list[MemoryEntry], target: list[MemoryEntry]) -> None:
    source[:] = [m for m in source if m is not entry]
    target.append(entry)


def apply_create(draft: GlobalState, specs: Iterable[MemorySpec], round_no: int,
                 cfg: Config) -> tuple[tuple[str, ...], tuple[str, ...]]:
    """§7.3-1. Returns (created_ids, touched_ids); touched = created + refreshed + reactivated.

    An existing active memory with the same event_id is refreshed to max(current, weight);
    a repressed one returns to active at max(reactivation_strength, weight); otherwise a
    new entry m{round}_{seq} is created. Pass touched_ids to apply_cues(skip_ids=...) (D1).
    """
    reactivation = cfg.params["memory"]["reactivation_strength"]
    created: list[str] = []
    touched: list[str] = []
    for spec in specs:
        if spec.summary is None:
            raise ValueError(f"MemorySpec {spec.memory_tag} has no summary; resolve it with TagResolver")
        for holder in spec.holders:
            entry = _find(draft.memory_active, holder, spec.memory_tag)
            if entry is not None:
                entry.current_strength = max(entry.current_strength, spec.weight)
            else:
                entry = _find(draft.memory_repressed, holder, spec.memory_tag)
                if entry is not None:
                    _move(entry, draft.memory_repressed, draft.memory_active)
                    entry.current_strength = max(reactivation, spec.weight)
                else:
                    seq = draft.engine.next_memory_seq
                    draft.engine.next_memory_seq = seq + 1
                    entry = MemoryEntry(
                        memory_id=f"m{round_no}_{seq}",
                        holder=holder,
                        event_id=spec.memory_tag,
                        summary=spec.summary,
                        emotion_bias=spec.emotion_bias,
                        timestamp=round_no,
                        tag_list=list(spec.tag_list),
                        initial_strength=float(spec.weight),
                        current_strength=float(spec.weight),
                        decay_rate=decay_rate_for(spec, holder, cfg),
                        emotion_valence=float(spec.emotion_valence),
                        trauma=bool(spec.trauma),
                        source=RUNTIME_SOURCE,
                        last_touched=round_no,
                    )
                    draft.memory_active.append(entry)
                    created.append(entry.memory_id)
            entry.last_touched = round_no
            if entry.memory_id not in touched:
                touched.append(entry.memory_id)
    return tuple(created), tuple(touched)


def apply_cues(draft: GlobalState, cues: Iterable[str], crew_ids: Iterable[str], round_no: int,
               cfg: Config, skip_ids: Iterable[str] = ()) -> tuple[tuple[str, ...], tuple[str, ...]]:
    """§7.3-2 + D1. Returns (cued_ids, reactivated_ids).

    Only memories of crew_ids whose tag_list meets cues are affected; memories in
    skip_ids (touched by this bundle's create step) are left alone. Active ones get
    +memory.cue_boost (capped at the memory_strength upper bound); repressed ones
    return to active at memory.reactivation_strength.
    """
    cue_set, crew_set, skip = set(cues), set(crew_ids), set(skip_ids)
    mem = cfg.params["memory"]
    cap = cfg.params["ranges"]["memory_strength"][1]

    def hit(m: MemoryEntry) -> bool:
        return m.holder in crew_set and m.memory_id not in skip and bool(cue_set.intersection(m.tag_list))

    cued: list[str] = []
    for m in draft.memory_active:
        if hit(m):
            m.current_strength = min(cap, m.current_strength + mem["cue_boost"])
            m.last_touched = round_no
            cued.append(m.memory_id)
    reactivated: list[str] = []
    for m in [m for m in draft.memory_repressed if hit(m)]:
        _move(m, draft.memory_repressed, draft.memory_active)
        m.current_strength = float(mem["reactivation_strength"])
        m.last_touched = round_no
        reactivated.append(m.memory_id)
    return tuple(cued), tuple(reactivated)


def decay(draft: GlobalState, round_no: int, cfg: Config) -> tuple[str, ...]:
    """§7.3-3 (S8). Active memories with timestamp < round lose decay_rate; at <= floor they
    are set to the floor and moved to repressed. Returns the repressed ids."""
    floor = cfg.params["ranges"]["memory_strength"][0]
    keep: list[MemoryEntry] = []
    repressed: list[str] = []
    for m in draft.memory_active:
        if m.timestamp < round_no:
            m.current_strength -= m.decay_rate
            if m.current_strength <= floor:
                m.current_strength = float(floor)
                draft.memory_repressed.append(m)
                repressed.append(m.memory_id)
                continue
        keep.append(m)
    draft.memory_active[:] = keep
    return tuple(repressed)


def enforce_capacity(draft: GlobalState, cfg: Config) -> tuple[str, ...]:
    """§7.3-4. While a holder has more than memory.max_active_per_crew active memories, move
    its weakest non-trauma memory (ties by memory_id) to repressed. Returns the moved ids."""
    limit = cfg.params["memory"]["max_active_per_crew"]
    moved: list[str] = []
    for cid in cfg.params["crew_order"]:
        own = [m for m in draft.memory_active if m.holder == cid]
        candidates = sorted((m for m in own if not m.trauma),
                            key=lambda m: (m.current_strength, m.memory_id))
        excess = len(own) - limit
        for victim in candidates[:max(excess, 0)]:
            _move(victim, draft.memory_active, draft.memory_repressed)
            moved.append(victim.memory_id)
    return tuple(moved)


def relevant_crew(bundle: EffectBundle, cfg: Config) -> tuple[str, ...]:
    """§7.3-2: stress crew ∪ affinity source/target ∪ create holders, in crew_order."""
    involved = {s.crew for s in bundle.stress}
    involved.update(a.source for a in bundle.affinity)
    involved.update(a.target for a in bundle.affinity)
    for spec in bundle.memory_create:
        involved.update(spec.holders)
    return tuple(cid for cid in cfg.params["crew_order"] if cid in involved)
