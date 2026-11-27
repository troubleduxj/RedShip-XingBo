"""Condition DSL over a read-only StateView (design §9.2).

Every node has exactly one key. Conditions never contain numbers: thresholds are
reference names resolved against params (stress.thresholds / stress.bands,
affinity.moods, events.*, events.season_milestones, memory.weight_threshold), so
params.yaml stays the only source of numbers. Season units use round (a named
milestone reached) and event_fired (an event has fired at least once; wrap it in
not for a one-shot event). evaluate() returns (bool, human-readable reason).
"""
from __future__ import annotations

from typing import Any, Iterable, Mapping

from . import memory_system
from .config import Config, ConfigError
from .state_store import StateView

# Comparison keys of the stress / affinity nodes.
AT_LEAST = "at_least"
BELOW = "below"


def stress_refs(params: Mapping) -> dict[str, float]:
    """REF name -> threshold: stress.thresholds and stress.bands (names are disjoint)."""
    refs = dict(params["stress"]["bands"])
    refs.update(params["stress"]["thresholds"])
    return refs


def pair_key(source: str, target: str) -> str:
    """Key of a directed pair in affinity_window / last_affinity_change ("src__dst")."""
    return f"{source}__{target}"


def _comparison(node: Mapping) -> tuple[str, str]:
    """(AT_LEAST | BELOW, ref name) of a stress / affinity node."""
    if AT_LEAST in node:
        return AT_LEAST, node[AT_LEAST]
    return BELOW, node[BELOW]


def _compare(value: float, op: str, bound: float) -> bool:
    return value >= bound if op == AT_LEAST else value < bound


def _symbol(ok: bool, op: str) -> str:
    if op == AT_LEAST:
        return ">=" if ok else "<"
    return "<" if ok else ">="


# ---------------------------------------------------------------- load-time validation

def validate_condition(node: Any, params: Mapping, *, file=None, key_path: Iterable[Any] = ()) -> None:
    """Semantic check of a (schema-valid) condition: crew ids, REF / MOOD names. Raises ConfigError."""
    key_path = tuple(key_path)
    crew_order = tuple(params["crew_order"])

    def crew(value: str, *path: Any) -> None:
        if value not in crew_order:
            raise ConfigError(f"{value!r} is not in crew_order", file=file, key_path=(*key_path, *path))

    if not isinstance(node, Mapping) or len(node) != 1:
        raise ConfigError("condition node must have exactly one key", file=file, key_path=key_path)
    (kind, body), = node.items()
    if kind == "stress":
        crew(body["crew"], kind, "crew")
        op, ref = _comparison(body)
        if ref not in stress_refs(params):
            raise ConfigError(f"unknown stress REF {ref!r}", file=file, key_path=(*key_path, kind, op))
    elif kind == "affinity":
        crew(body["source"], kind, "source")
        crew(body["target"], kind, "target")
        if body["source"] == body["target"]:
            raise ConfigError("affinity source must differ from target", file=file,
                              key_path=(*key_path, kind, "target"))
        op, mood = _comparison(body)
        if mood not in params["affinity"]["moods"]:
            raise ConfigError(f"unknown MOOD {mood!r}", file=file, key_path=(*key_path, kind, op))
    elif kind == "affinity_shift":
        for i, cid in enumerate(body["pair"]):
            crew(cid, kind, "pair", i)
        if body["pair"][0] == body["pair"][1]:
            raise ConfigError("affinity_shift pair must be two different crew", file=file,
                              key_path=(*key_path, kind, "pair"))
    elif kind in ("memory_active", "memory_accumulation"):
        crew(body["crew"], kind, "crew")
    elif kind == "round":
        if body[AT_LEAST] not in milestones(params):
            raise ConfigError(f"unknown season milestone {body[AT_LEAST]!r} (events.season_milestones)",
                              file=file, key_path=(*key_path, kind, AT_LEAST))
    elif kind == "event_fired":
        pass    # the event id is checked against events.yaml by validate_event_refs
    elif kind in ("all", "any"):
        for i, child in enumerate(body):
            validate_condition(child, params, file=file, key_path=(*key_path, kind, i))
    elif kind == "not":
        validate_condition(body, params, file=file, key_path=(*key_path, kind))
    else:
        raise ConfigError(f"unknown condition node {kind!r}", file=file, key_path=(*key_path, kind))


def milestones(params: Mapping) -> Mapping[str, int]:
    """Season milestone name -> round number (events.season_milestones; optional block)."""
    return params["events"].get("season_milestones") or {}


def validate_event_refs(node: Any, event_ids: frozenset[str], *, file=None,
                        key_path: Iterable[Any] = ()) -> None:
    """event_fired.event must name an event in events.yaml (else the node is always false)."""
    key_path = tuple(key_path)
    (kind, body), = node.items()
    if kind == "event_fired":
        if body["event"] not in event_ids:
            raise ConfigError(f"unknown event {body['event']!r}", file=file,
                              key_path=(*key_path, kind, "event"))
    elif kind in ("all", "any"):
        for i, child in enumerate(body):
            validate_event_refs(child, event_ids, file=file, key_path=(*key_path, kind, i))
    elif kind == "not":
        validate_event_refs(body, event_ids, file=file, key_path=(*key_path, kind))


def known_memory_tags(init_state: Mapping, tags: Mapping[str, Any]) -> frozenset[str]:
    """Every memory event_id that can exist: initial memory tags ∪ tag_catalog memory_create tags."""
    known = {m["tag"] for m in init_state["initial_memories"]}
    known.update(spec.memory_tag for tag in tags.values() for spec in tag.memory_create)
    return frozenset(known)


def validate_memory_tags(node: Any, known: frozenset[str], *, file=None,
                         key_path: Iterable[Any] = ()) -> None:
    """memory_active.memory_tag must name a memory that can exist (else the node is always false)."""
    key_path = tuple(key_path)
    (kind, body), = node.items()
    if kind == "memory_active":
        if body["memory_tag"] not in known:
            raise ConfigError(f"unknown memory_tag {body['memory_tag']!r} (not an initial memory tag "
                              f"nor a tag_catalog memory_create.memory_tag)",
                              file=file, key_path=(*key_path, kind, "memory_tag"))
    elif kind in ("all", "any"):
        for i, child in enumerate(body):
            validate_memory_tags(child, known, file=file, key_path=(*key_path, kind, i))
    elif kind == "not":
        validate_memory_tags(body, known, file=file, key_path=(*key_path, kind))


# ---------------------------------------------------------------- evaluation

def _ge(ok: bool) -> str:
    return ">=" if ok else "<"


def evaluate(node: Mapping, view: StateView, cfg: Config, round_no: int) -> tuple[bool, str]:
    """Evaluate a condition against a read-only view. Returns (result, reason)."""
    params = cfg.params
    (kind, body), = node.items()

    if kind == "stress":
        op, ref = _comparison(body)
        bound = stress_refs(params)[ref]
        value = view["crew"][body["crew"]]["stress"]
        ok = _compare(value, op, bound)
        return ok, f"stress {body['crew']} {value:.4f} {_symbol(ok, op)} {ref} {bound}"

    if kind == "affinity":
        op, mood = _comparison(body)
        bound = params["affinity"]["moods"][mood]
        value = view["affinity"][body["source"]][body["target"]]
        ok = _compare(value, op, bound)
        return ok, (f"affinity {body['source']}->{body['target']} {value:.4f} "
                    f"{_symbol(ok, op)} {mood} {bound}")

    if kind == "affinity_shift":
        a, b = body["pair"]
        threshold = params["events"]["affinity_shift_threshold"]
        window = view["engine"]["affinity_window"]
        shift = max(abs(sum(w.get(pair_key(src, dst), 0.0) for w in window))
                    for src, dst in ((a, b), (b, a)))
        ok = shift >= threshold
        return ok, f"affinity_shift {a}<->{b} {shift:.4f} {_ge(ok)} {threshold}"

    if kind == "memory_active":
        threshold = params["memory"]["weight_threshold"]
        strengths = [m["current_strength"] for m in view["memory"]["active"]
                     if m["holder"] == body["crew"] and m["event_id"] == body["memory_tag"]]
        best = max(strengths, default=None)
        ok = best is not None and best >= threshold
        shown = "none" if best is None else f"{best:.4f}"
        return ok, f"memory_active {body['crew']} {body['memory_tag']} {shown} {_ge(ok)} {threshold}"

    if kind == "memory_accumulation":
        need = params["events"]["memory_accumulation_count"]
        count = memory_system.accumulation(view, body["crew"], round_no, cfg)
        ok = count >= need
        return ok, f"memory_accumulation {body['crew']} {count} {_ge(ok)} {need}"

    if kind == "round":
        ref = body[AT_LEAST]
        bound = milestones(params)[ref]
        ok = round_no >= bound
        return ok, f"round {round_no} {_ge(ok)} {ref} {bound}"

    if kind == "event_fired":
        last = view["engine"]["event_last_fired"].get(body["event"])
        ok = last is not None
        shown = "never" if last is None else f"round {last}"
        return ok, f"event_fired {body['event']} {shown}"

    if kind == "all":
        reasons = []
        for child in body:
            ok, reason = evaluate(child, view, cfg, round_no)
            if not ok:
                return False, reason
            reasons.append(reason)
        return True, " and ".join(reasons)

    if kind == "any":
        reasons = []
        for child in body:
            ok, reason = evaluate(child, view, cfg, round_no)
            if ok:
                return True, reason
            reasons.append(reason)
        return False, " and ".join(reasons)

    if kind == "not":
        ok, reason = evaluate(body, view, cfg, round_no)
        return (not ok), f"not ({reason})"

    raise ValueError(f"unknown condition node {kind!r}")
