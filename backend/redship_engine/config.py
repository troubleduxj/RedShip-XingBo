"""Load and validate params.yaml / init_state.yaml into a frozen Config.

Every tunable number lives in params.yaml; this module only checks structure
(JSON Schema 2020-12) and cross-field semantics, then freezes the result.
"""
from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from types import MappingProxyType
from typing import Any, Iterable, Mapping

import jsonschema
import yaml

PACKAGE_DIR = Path(__file__).resolve().parent
DATA_DIR = PACKAGE_DIR / "data"
SCHEMA_DIR = PACKAGE_DIR / "schemas"

DEFAULT_PARAMS = DATA_DIR / "params.yaml"
DEFAULT_INIT_STATE = DATA_DIR / "init_state.yaml"
DEFAULT_TAG_CATALOG = DATA_DIR / "tag_catalog.yaml"
DEFAULT_EVENTS = DATA_DIR / "events.yaml"
STATE_SCHEMA = "state_schema"

# Per-crew tables in params.yaml whose key set must equal crew_order.
PER_CREW_TABLES = (
    ("stress_dynamics", "work_inc"),
    ("stress_deltas",),
    ("affinity", "trust_profiles"),
    ("memory", "trauma_decay"),
    ("characters",),
)
# Lower-bound tables whose values must be strictly increasing in file order.
MONOTONIC_TABLES = (
    ("stress", "bands"),
    ("affinity", "moods"),
)


class ConfigError(Exception):
    """Configuration / data file is invalid. Carries the file and key path."""

    def __init__(self, message: str, *, file: str | Path | None = None,
                 key_path: Iterable[Any] = ()) -> None:
        self.file = str(file) if file is not None else None
        self.key_path = tuple(key_path)
        self.reason = message
        super().__init__(self._format())

    @property
    def key_path_str(self) -> str:
        return ".".join(str(k) for k in self.key_path) or "<root>"

    def _format(self) -> str:
        where = self.file or "<unknown file>"
        return f"{where} [{self.key_path_str}]: {self.reason}"


# ---------------------------------------------------------------- freezing

def freeze(obj: Any) -> Any:
    """Recursively convert dict -> MappingProxyType and list/tuple -> tuple."""
    if isinstance(obj, Mapping):
        return MappingProxyType({k: freeze(v) for k, v in obj.items()})
    if isinstance(obj, (list, tuple)):
        return tuple(freeze(v) for v in obj)
    return obj


def thaw(obj: Any) -> Any:
    """Inverse of freeze: mappings -> dict, tuples/lists -> list (JSON-ready)."""
    if isinstance(obj, Mapping):
        return {k: thaw(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [thaw(v) for v in obj]
    return obj


# ---------------------------------------------------------------- loading

def load_yaml(path: str | Path) -> Any:
    path = Path(path)
    try:
        text = path.read_text(encoding="utf-8")
    except OSError as exc:
        raise ConfigError(f"cannot read file: {exc}", file=path) from exc
    try:
        return yaml.safe_load(text)
    except yaml.YAMLError as exc:
        raise ConfigError(f"invalid YAML: {exc}", file=path) from exc


def load_schema(schema_name: str) -> dict:
    path = SCHEMA_DIR / f"{schema_name}.json"
    return json.loads(path.read_text(encoding="utf-8"))


def _error_key_path(error: jsonschema.ValidationError) -> list:
    """Absolute instance path of the error, extended with the offending key."""
    path = list(error.absolute_path)
    instance = error.instance
    if error.validator == "additionalProperties" and isinstance(instance, Mapping):
        known = error.schema.get("properties", {})
        extras = sorted(k for k in instance if k not in known)
        if extras:
            path.append(extras[0])
    elif error.validator == "required" and isinstance(instance, Mapping):
        missing = [k for k in error.validator_value if k not in instance]
        if missing:
            path.append(missing[0])
    elif "propertyNames" in error.absolute_schema_path and isinstance(instance, str):
        path.append(instance)
    return path


def validate(doc: Any, schema_name: str, file: str | Path | None) -> None:
    """Validate doc against schemas/<schema_name>.json; raise ConfigError."""
    validator = jsonschema.Draft202012Validator(load_schema(schema_name))
    error = jsonschema.exceptions.best_match(validator.iter_errors(doc))
    if error is not None:
        raise ConfigError(f"schema: {error.message}", file=file, key_path=_error_key_path(error))


# ---------------------------------------------------------------- semantics

def _dig(doc: Mapping, keys: Iterable[str]) -> Any:
    node = doc
    for key in keys:
        node = node[key]
    return node


def _check_key_set(actual: Iterable[str], expected: Iterable[str], file, key_path) -> None:
    actual_set, expected_set = set(actual), set(expected)
    extra = sorted(actual_set - expected_set)
    missing = sorted(expected_set - actual_set)
    if extra:
        raise ConfigError(f"unexpected key {extra[0]!r}", file=file, key_path=(*key_path, extra[0]))
    if missing:
        raise ConfigError(f"missing key {missing[0]!r}", file=file, key_path=(*key_path, missing[0]))


def check_params_semantics(params: Mapping, file) -> None:
    crew_order = params["crew_order"]

    for table in PER_CREW_TABLES:
        _check_key_set(_dig(params, table).keys(), crew_order, file, table)

    for name, (lo, hi) in params["ranges"].items():
        if not lo < hi:
            raise ConfigError("range lower bound must be < upper bound", file=file,
                              key_path=("ranges", name))

    for table in MONOTONIC_TABLES:
        previous = None
        for name, bound in _dig(params, table).items():
            if previous is not None and not bound > previous:
                raise ConfigError("lower bounds must be strictly increasing", file=file,
                                  key_path=(*table, name))
            previous = bound

    style_keys = set(params["captain_decision_style"])
    for dim, mapping in params["captain_style_to_ocean"].items():
        for key in mapping["weights"]:
            if key not in style_keys:
                raise ConfigError("weight key is not a captain_decision_style key", file=file,
                                  key_path=("captain_style_to_ocean", dim, "weights", key))

    room_ids = set(params["world"]["room_ids"])
    for cid, char in params["characters"].items():
        if char["cabin"] not in room_ids:
            raise ConfigError("cabin not in world.room_ids", file=file,
                              key_path=("characters", cid, "cabin"))
        for idx, room in enumerate(char["home_rooms"]):
            if room not in room_ids:
                raise ConfigError("home room not in world.room_ids", file=file,
                                  key_path=("characters", cid, "home_rooms", idx))


def check_init_state_semantics(init_state: Mapping, params: Mapping, file) -> None:
    crew_order = params["crew_order"]
    ranges = params["ranges"]
    room_ids = set(params["world"]["room_ids"])
    intents = set(params["world"]["activity_intents"])

    h_lo, h_hi = ranges["hull"]
    if not h_lo <= init_state["hull"]["health"] <= h_hi:
        raise ConfigError("hull.health outside ranges.hull", file=file, key_path=("hull", "health"))

    _check_key_set(init_state["crew"].keys(), crew_order, file, ("crew",))
    for cid, crew in init_state["crew"].items():
        for field_name in ("stress", "latent_tension"):
            lo, hi = ranges[field_name]
            if not lo <= crew[field_name] <= hi:
                raise ConfigError(f"{field_name} outside ranges.{field_name}", file=file,
                                  key_path=("crew", cid, field_name))
        if crew["room_id"] is not None and crew["room_id"] not in room_ids:
            raise ConfigError("room_id not in world.room_ids", file=file,
                              key_path=("crew", cid, "room_id"))
        if crew["activity_intent"] is not None and crew["activity_intent"] not in intents:
            raise ConfigError("activity_intent not in world.activity_intents", file=file,
                              key_path=("crew", cid, "activity_intent"))

    lo, hi = ranges["affinity"]
    _check_key_set(init_state["affinity"].keys(), crew_order, file, ("affinity",))
    for src, row in init_state["affinity"].items():
        expected = [cid for cid in crew_order if cid != src]
        _check_key_set(row.keys(), expected, file, ("affinity", src))
        for dst, value in row.items():
            if not lo <= value <= hi:
                raise ConfigError("affinity outside ranges.affinity", file=file,
                                  key_path=("affinity", src, dst))

    for side in ("to_captain", "from_captain"):
        _check_key_set(init_state["captain_projection"][side].keys(), crew_order, file,
                       ("captain_projection", side))

    s_lo, s_hi = ranges["memory_strength"]
    v_lo, v_hi = ranges["emotion_valence"]
    seen = set()
    for idx, mem in enumerate(init_state["initial_memories"]):
        if mem["holder"] not in crew_order:
            raise ConfigError("holder not in crew_order", file=file,
                              key_path=("initial_memories", idx, "holder"))
        if not s_lo <= mem["weight"] <= s_hi:
            raise ConfigError("weight outside ranges.memory_strength", file=file,
                              key_path=("initial_memories", idx, "weight"))
        if not v_lo <= mem["emotion_valence"] <= v_hi:
            raise ConfigError("emotion_valence outside ranges.emotion_valence", file=file,
                              key_path=("initial_memories", idx, "emotion_valence"))
        key = (mem["holder"], mem["tag"])
        if key in seen:
            raise ConfigError("duplicate initial memory for holder", file=file,
                              key_path=("initial_memories", idx, "tag"))
        seen.add(key)


# ---------------------------------------------------------------- events (§9.1)

# Structural rules of events.yaml (design §9.1), not tunables.
MIN_MAJOR_EVENTS = 10
MIN_UNCONDITIONAL_OPTIONS = 2
KIND_MAJOR = "major"
KIND_MICRO = "micro"
FIRST_OPTION_ID = "A"

# First milestone whose pipeline needs tag_catalog.yaml / events.yaml (plan D9).
# rule_engine imports this; it is the only definition.
M2 = 2


@dataclass(frozen=True)
class OptionDef:
    option_id: str
    skeleton_text: str
    causal_tag: str
    requires: Mapping[str, Any] | None      # frozen condition node or None (always available)


@dataclass(frozen=True)
class EventDef:
    event_id: str
    kind: str                               # major | micro
    title: str
    location: str
    actors: tuple[str, ...]
    priority: int
    trigger: Mapping[str, Any] | None       # frozen condition node; None for micro
    options: tuple[OptionDef, ...]


def check_events_semantics(doc: Mapping, params: Mapping, file) -> None:
    """§9.1 load-time rules beyond the schema (cross-validation with tags is separate)."""
    from . import conditions   # local import: conditions depends on this module

    crew_order = tuple(params["crew_order"])
    room_ids = set(params["world"]["room_ids"])
    majors = 0
    for event_id, ev in doc.items():
        if ev["location"] not in room_ids:
            raise ConfigError("location not in world.room_ids", file=file,
                              key_path=(event_id, "location"))
        for i, actor in enumerate(ev["actors"]):
            if actor not in crew_order:
                raise ConfigError(f"actor {actor!r} not in crew_order", file=file,
                                  key_path=(event_id, "actors", i))
        if ev["kind"] == KIND_MAJOR:
            majors += 1
            if ev["trigger"] is None:
                raise ConfigError("major event needs a trigger", file=file, key_path=(event_id, "trigger"))
            conditions.validate_condition(ev["trigger"], params, file=file, key_path=(event_id, "trigger"))
        elif ev["trigger"] is not None:
            raise ConfigError("micro event trigger must be null", file=file, key_path=(event_id, "trigger"))
        unconditional = 0
        for i, opt in enumerate(ev["options"]):
            expected = chr(ord(FIRST_OPTION_ID) + i)
            if opt["option_id"] != expected:
                raise ConfigError(f"option_id must be {expected!r} (consecutive from "
                                  f"{FIRST_OPTION_ID!r})", file=file,
                                  key_path=(event_id, "options", i, "option_id"))
            if opt["requires"] is None:
                unconditional += 1
            else:
                conditions.validate_condition(opt["requires"], params, file=file,
                                              key_path=(event_id, "options", i, "requires"))
        if unconditional < MIN_UNCONDITIONAL_OPTIONS:
            raise ConfigError(f"at least {MIN_UNCONDITIONAL_OPTIONS} options need requires: null",
                              file=file, key_path=(event_id, "options"))
    event_ids = frozenset(doc)
    for event_id, ev in doc.items():
        if ev["trigger"] is not None:
            conditions.validate_event_refs(ev["trigger"], event_ids, file=file,
                                           key_path=(event_id, "trigger"))
        for i, opt in enumerate(ev["options"]):
            if opt["requires"] is not None:
                conditions.validate_event_refs(opt["requires"], event_ids, file=file,
                                               key_path=(event_id, "options", i, "requires"))
    if majors < MIN_MAJOR_EVENTS:
        raise ConfigError(f"at least {MIN_MAJOR_EVENTS} major events required (found {majors})",
                          file=file)


def load_events(path: str | Path, params: Mapping) -> tuple[EventDef, ...]:
    """Load events.yaml: duplicate keys rejected, schema, §9.1 semantics. Raises ConfigError."""
    from . import tags as tags_mod   # local import: tags depends on this module

    path = Path(path)
    doc = tags_mod._load_unique_yaml(path)
    validate(doc, "events_schema", path)
    check_events_semantics(doc, params, path)
    return tuple(
        EventDef(
            event_id=event_id,
            kind=ev["kind"],
            title=ev["title"],
            location=ev["location"],
            actors=tuple(ev["actors"]),
            priority=int(ev["priority"]),
            trigger=freeze(ev["trigger"]),
            options=tuple(OptionDef(option_id=o["option_id"], skeleton_text=o["skeleton_text"],
                                    causal_tag=o["causal_tag"], requires=freeze(o["requires"]))
                          for o in ev["options"]),
        )
        for event_id, ev in doc.items()
    )


# ---------------------------------------------------------------- Config

@dataclass(frozen=True)
class Config:
    params: Mapping[str, Any]
    init_state: Mapping[str, Any]
    tags: Mapping[str, Any]
    events: tuple
    milestone: int
    seed: int
    paths: Mapping[str, str]
    # state_schema.json compiled once at load time; state_store reuses it for every
    # commit / load instead of re-reading the file (review be-m12 #4).
    state_validator: jsonschema.Draft202012Validator


def load_config(params_path: str | Path | None = None,
                init_state_path: str | Path | None = None,
                tag_catalog_path: str | Path | None = None,
                events_path: str | Path | None = None,
                *,
                milestone: int | None = None,
                seed: int | None = None) -> Config:
    """Load, validate and freeze all configuration (plan D8)."""
    params_path = Path(params_path) if params_path is not None else DEFAULT_PARAMS
    init_state_path = Path(init_state_path) if init_state_path is not None else DEFAULT_INIT_STATE
    tag_catalog_path = Path(tag_catalog_path) if tag_catalog_path is not None else DEFAULT_TAG_CATALOG
    events_path = Path(events_path) if events_path is not None else DEFAULT_EVENTS

    params = load_yaml(params_path)
    validate(params, "params_schema", params_path)
    check_params_semantics(params, params_path)

    init_state = load_yaml(init_state_path)
    validate(init_state, "init_state_schema", init_state_path)
    check_init_state_semantics(init_state, params, init_state_path)

    effective_milestone = params["engine"]["milestone"] if milestone is None else milestone
    allowed_milestones = _schema_enum("params_schema", ("engine", "milestone"))
    if effective_milestone not in allowed_milestones:
        raise ConfigError(f"milestone must be one of {list(allowed_milestones)}",
                          file=params_path, key_path=("engine", "milestone"))
    effective_seed = params["engine"]["seed"] if seed is None else seed

    tag_defs: Mapping[str, Any] = MappingProxyType({})
    event_defs: tuple[EventDef, ...] = ()
    if effective_milestone >= M2:
        # Tag catalog / events are only part of the M2 pipeline (plan D9).
        for path in (tag_catalog_path, events_path):
            if not path.is_file():
                raise ConfigError(f"milestone {effective_milestone} requires this file",
                                  file=path)
        from . import conditions, tags as tags_mod   # local import: both depend on this module
        tag_defs = MappingProxyType(tags_mod.load_tag_catalog(tag_catalog_path, params))
        event_defs = load_events(events_path, params)
        tags_mod.cross_validate(tag_defs, event_defs, events_file=events_path,
                                tags_file=tag_catalog_path)
        known = conditions.known_memory_tags(init_state, tag_defs)
        for ev in event_defs:
            if ev.trigger is not None:
                conditions.validate_memory_tags(ev.trigger, known, file=events_path,
                                                key_path=(ev.event_id, "trigger"))
            for i, opt in enumerate(ev.options):
                if opt.requires is not None:
                    conditions.validate_memory_tags(opt.requires, known, file=events_path,
                                                    key_path=(ev.event_id, "options", i, "requires"))

    return Config(
        params=freeze(params),
        init_state=freeze(init_state),
        tags=tag_defs,
        events=event_defs,
        milestone=int(effective_milestone),
        seed=int(effective_seed),
        paths=MappingProxyType({
            "params": str(params_path),
            "init_state": str(init_state_path),
            "tag_catalog": str(tag_catalog_path),
            "events": str(events_path),
        }),
        state_validator=jsonschema.Draft202012Validator(load_schema(STATE_SCHEMA)),
    )


def _schema_enum(schema_name: str, keys: Iterable[str]) -> tuple:
    node = load_schema(schema_name)
    for key in keys:
        node = node["properties"][key]
    return tuple(node["enum"])
