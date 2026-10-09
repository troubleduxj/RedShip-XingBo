"""Decision-time snapshot for the LLM (doc B §4 snapshot_schema + doc C part 6, be-m3 §3).

build_snapshot() reads a RoundPreview (frozen view + value objects) and returns a brand-new
plain dict; nothing in it aliases the engine state. validate_snapshot() runs
schemas/snapshot_schema.json and then the per-character params.snapshot_required_fields
check. Hashes use canonical JSON (sorted keys, compact separators, UTF-8 text).
"""
from __future__ import annotations

import functools
import hashlib
import json
from typing import Any, Mapping, Protocol

import jsonschema

from .. import memory_system
from ..config import Config, load_schema, thaw
from ..state_store import StateView
from ..tags import CAPTAIN
from .llm_config import LlmConfig

SNAPSHOT_SCHEMA = "snapshot_schema"
SNAPSHOT_VERSION = "be-m3-1"
EXCERPT_ELLIPSIS = "…"
PAIR_SEPARATOR = "->"
# Required character fields that may legitimately be an empty list.
EMPTY_ALLOWED_FIELDS = ("active_memory_tags",)


class PreviewLike(Protocol):
    """Shape of rule_engine.RoundPreview (not imported: narrative never imports the engine)."""
    round: int
    view: StateView
    event: Any
    trigger_reason: str
    options: tuple
    token: Mapping[str, Mapping[str, Any]]


class SnapshotInvalid(Exception):
    """The snapshot misses required fields or fails the schema. missing names each field path."""

    def __init__(self, missing: tuple[str, ...]) -> None:
        self.missing = tuple(missing)
        super().__init__(f"snapshot invalid: {', '.join(self.missing)}")


# ---------------------------------------------------------------- helpers

def _band(value: float, lower_bounds: Mapping[str, float]) -> str:
    """Name of the last lower bound <= value (tables are strictly increasing; config checks it)."""
    names = list(lower_bounds)
    chosen = names[0]
    for name in names:
        if value >= lower_bounds[name]:
            chosen = name
    return chosen


def _active_sorted(view: StateView, crew_id: str) -> list:
    entries = [m for m in view["memory"]["active"] if m["holder"] == crew_id]
    return sorted(entries, key=lambda m: (-m["current_strength"], m["memory_id"]))


def truncate_excerpt(text: str, max_chars: int) -> str:
    """Cut to at most max_chars characters; a cut text ends with '…'."""
    if len(text) <= max_chars:
        return text
    return text[:max_chars - len(EXCERPT_ELLIPSIS)] + EXCERPT_ELLIPSIS


def _canonical(obj: Any) -> str:
    return json.dumps(obj, sort_keys=True, ensure_ascii=False, separators=(",", ":"))


def snapshot_hash(snapshot: Mapping[str, Any]) -> str:
    return hashlib.sha256(_canonical(thaw(snapshot)).encode("utf-8")).hexdigest()


def state_hash(view: StateView) -> str:
    return hashlib.sha256(_canonical(thaw(view)).encode("utf-8")).hexdigest()


# ---------------------------------------------------------------- build

def involved_crew(preview: PreviewLike, cfg: Config) -> tuple[str, ...]:
    """Event actors ∪ crew whose token edge is true this round, in crew_order."""
    actors = set(preview.event.actors)
    return tuple(cid for cid in cfg.params["crew_order"]
                 if cid in actors or preview.token[cid]["edge"])


def _character_block(cid: str, involved: tuple[str, ...], view: StateView, cfg: Config,
                     token_required: bool) -> dict[str, Any]:
    params = cfg.params
    char = params["characters"][cid]
    crew = view["crew"][cid]
    affinity = {dst: view["affinity"][cid][dst] for dst in involved if dst != cid}
    affinity[CAPTAIN] = view["captain_projection"]["to_captain"][cid]
    return {
        "character_id": cid,
        "name": char["name"],
        "short": char["short"],
        "role": char["role"],
        "character_brief": char["character_brief"],
        "speech_style": char["speech_style"],
        "core_belief": char["core_belief"],
        "token_anchor": char["token_anchor"],
        "forbidden_voice": thaw(char["forbidden_voice"]),
        "ocean": thaw(crew["ocean"]),
        "current_stress": crew["stress"],
        "latent_tension": crew["latent_tension"],
        "stress_band": _band(crew["stress"], params["stress"]["bands"]),
        "affinity_to_target": affinity,
        "active_memory_tags": [m["event_id"] for m in _active_sorted(view, cid)],
        "token_required": token_required,
    }


def build_snapshot(preview: PreviewLike, cfg: Config, llm_cfg: LlmConfig,
                   last_excerpt: str | None = None) -> dict[str, Any]:
    """Snapshot of an event round (plan §3). Raises ValueError when the round has no event."""
    if preview.event is None:
        raise ValueError(f"round {preview.round} has no event; snapshots exist only for event rounds")
    params = cfg.params
    snap_cfg = llm_cfg.raw["snapshot"]
    narrative = llm_cfg.raw["narrative"]
    view = preview.view
    event = preview.event
    involved = involved_crew(preview, cfg)
    edge = tuple(cid for cid in involved if preview.token[cid]["edge"])
    location_label = narrative["room_labels"][event.location]

    min_strength = snap_cfg["active_memory_min_strength"]
    per_crew = snap_cfg["max_memories_per_crew"]
    memories = []
    for cid in involved:
        strong = [m for m in _active_sorted(view, cid) if m["current_strength"] >= min_strength]
        for m in strong[:per_crew]:
            memories.append({
                "holder": m["holder"],
                "event_id": m["event_id"],
                "summary": m["summary"],
                "emotion_bias": m["emotion_bias"],
                "strength": round(m["current_strength"], 3),
                "trauma": m["trauma"],
            })

    moods = params["affinity"]["moods"]
    mood_labels = params["affinity"]["mood_labels"]
    affinity_preview = {}
    for src in involved:
        for dst in involved:
            if src == dst:
                continue
            value = view["affinity"][src][dst]
            mood = _band(value, moods)
            affinity_preview[f"{src}{PAIR_SEPARATOR}{dst}"] = {
                "value": value, "mood": mood, "mood_label": mood_labels[mood]}

    context = thaw(view["engine"]["previous_round_context"])
    if snap_cfg["include_last_narrative_excerpt"] and last_excerpt:
        context["last_narrative_excerpt"] = truncate_excerpt(
            last_excerpt, snap_cfg["last_narrative_excerpt_max_chars"])

    characters = params["characters"]
    return {
        "snapshot_version": SNAPSHOT_VERSION,
        "round": preview.round,
        "event": {
            "event_id": event.event_id,
            "kind": event.kind,
            "title": event.title,
            "location": event.location,
            "location_label": location_label,
            "actors": list(event.actors),
            "trigger_reason": preview.trigger_reason,
        },
        "narrative_anchor": snap_cfg["narrative_anchor_template"].format(
            round=preview.round, title=event.title, location_label=location_label),
        "active_memories": memories,
        "emotional_underlay": [f"{characters[cid]['short']}：{bias}"
                               for cid in involved
                               for bias in memory_system.emotional_underlay(view, cid, cfg)],
        "crew_state": {cid: _character_block(cid, involved, view, cfg, cid in edge) for cid in involved},
        "affinity_preview": affinity_preview,
        "previous_round_context": context,
        "allowed_options": [
            {"option_id": o.option_id, "causal_tag": o.causal_tag, "enabled": o.enabled,
             "skeleton_text": o.skeleton_text, "requires_reason": o.requires_reason}
            for o in preview.options
        ],
        "token_directives": [
            {"character_id": cid,
             "token_anchor": characters[cid]["token_anchor"],
             "instruction": narrative["token_instruction_template"].format(
                 short=characters[cid]["short"], token_anchor=characters[cid]["token_anchor"])}
            for cid in edge
        ],
    }


# ---------------------------------------------------------------- validate

@functools.lru_cache(maxsize=1)
def _validator() -> jsonschema.Draft202012Validator:
    return jsonschema.Draft202012Validator(load_schema(SNAPSHOT_SCHEMA))


def _path(parts) -> str:
    return ".".join(str(p) for p in parts) or "<root>"


def _schema_problems(snapshot: Any) -> list[str]:
    problems = []
    for error in _validator().iter_errors(snapshot):
        base = list(error.absolute_path)
        if error.validator == "required" and isinstance(error.instance, Mapping):
            problems.extend(_path([*base, key]) for key in error.validator_value
                            if key not in error.instance)
        else:
            problems.append(_path(base))
    return problems


def _is_empty(value: Any, field_name: str) -> bool:
    if value is None:
        return True
    if isinstance(value, str):
        return not value.strip()
    if isinstance(value, (list, tuple, Mapping)):
        return not value and field_name not in EMPTY_ALLOWED_FIELDS
    return False


def validate_snapshot(snapshot: Mapping[str, Any], cfg: Config) -> None:
    """JSON Schema, then params.snapshot_required_fields per character. Raises SnapshotInvalid."""
    problems = _schema_problems(thaw(snapshot))
    crew_state = snapshot.get("crew_state") if isinstance(snapshot, Mapping) else None
    if isinstance(crew_state, Mapping):
        for cid, block in crew_state.items():
            for name in cfg.params["snapshot_required_fields"]:
                if not isinstance(block, Mapping) or name not in block or _is_empty(block[name], name):
                    problems.append(_path(("crew_state", cid, name)))
    if problems:
        raise SnapshotInvalid(tuple(dict.fromkeys(problems)))
