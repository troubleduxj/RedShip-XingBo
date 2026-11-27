"""snapshot_builder + llm.yaml loading (be-m3 §3, §5.2, D2, D3, D9)."""
import copy
import json

import pytest
import yaml

from redship_engine import memory_system, rule_engine
from redship_engine.config import SCHEMA_DIR, ConfigError, load_config
from redship_engine.narrative import llm_config
from redship_engine.narrative.snapshot_builder import (
    SnapshotInvalid, build_snapshot, snapshot_hash, state_hash, truncate_excerpt, validate_snapshot)
from redship_engine.state_store import StateStore, thaw
from tests.conftest import DELETE, deep_merge, season_off_config

ROUNDS = 200
B_FIELDS = ("narrative_anchor", "active_memories", "emotional_underlay", "crew_state",
            "affinity_preview", "previous_round_context", "allowed_options")
TOP_REQUIRED = (*B_FIELDS, "event", "token_directives", "round")
FAKE_SECRET = "sk-" + "x" * 24


def _engine(cfg):
    return rule_engine.build_engine(cfg, StateStore.from_config(cfg))


def _flags(view, cfg):
    return {cid: memory_system.token_trigger(view, cid, cfg).triggered for cid in cfg.params["crew_order"]}


def _write_llm(tmp_path, overrides):
    base = yaml.safe_load(llm_config.DEFAULT_LLM_CONFIG.read_text(encoding="utf-8"))
    path = tmp_path / "llm.yaml"
    path.write_text(yaml.safe_dump(deep_merge(base, overrides), allow_unicode=True, sort_keys=False),
                    encoding="utf-8")
    return path


@pytest.fixture(scope="module")
def run200(tmp_path_factory):
    """Default config without season units, 200 rounds:
    [(committed token flags, preview, snapshot | None)]."""
    cfg = season_off_config(tmp_path_factory.mktemp("season_off"))
    llm_cfg = llm_config.load_llm_config(None, cfg)
    engine = _engine(cfg)
    rows = []
    for _ in range(ROUNDS):
        committed = _flags(engine.view(), cfg)
        preview = engine.preview()
        snap = build_snapshot(preview, cfg, llm_cfg) if preview.event is not None else None
        rows.append((committed, preview, snap))
        engine.tick()
    return cfg, llm_cfg, rows


@pytest.fixture
def llm_cfg(cfg_m2):
    return llm_config.load_llm_config(None, cfg_m2)


@pytest.fixture
def event_preview(cfg_m2):
    """(engine, first preview that carries an event)."""
    engine = _engine(cfg_m2)
    while True:
        preview = engine.preview()
        if preview.event is not None:
            return engine, preview
        engine.tick()


def _snapshots(run200):
    return [snap for _, _, snap in run200[2] if snap is not None]


# ---------------------------------------------------------------- fields

def test_all_snapshots_have_b_and_c_fields_and_validate(run200):
    cfg = run200[0]
    snaps = _snapshots(run200)
    assert snaps
    required = cfg.params["snapshot_required_fields"]
    for snap in snaps:
        validate_snapshot(snap, cfg)
        assert all(name in snap for name in TOP_REQUIRED)
        assert set(snap["previous_round_context"]) >= {"last_narrative_summary", "last_decision",
                                                      "last_affinity_change"}
        assert set(snap["crew_state"]) >= set(snap["event"]["actors"])
        for cid, block in snap["crew_state"].items():
            assert block["character_id"] == cid
            assert all(name in block for name in required)
        for opt in snap["allowed_options"]:
            assert {"option_id", "causal_tag", "enabled", "skeleton_text"} <= set(opt)


def test_schema_character_fields_equal_params(cfg_m2):
    schema = json.loads((SCHEMA_DIR / "snapshot_schema.json").read_text(encoding="utf-8"))
    assert schema["$defs"]["character"]["required"] == list(cfg_m2.params["snapshot_required_fields"])
    assert len(schema["$defs"]["character"]["required"]) == 11
    assert set(TOP_REQUIRED) == set(schema["required"])


def test_affinity_to_target_includes_captain_projection(event_preview, cfg_m2, llm_cfg):
    _, preview = event_preview
    snap = build_snapshot(preview, cfg_m2, llm_cfg)
    involved = set(snap["crew_state"])
    for cid, block in snap["crew_state"].items():
        targets = block["affinity_to_target"]
        assert targets["captain"] == preview.view["captain_projection"]["to_captain"][cid]
        assert set(targets) == (involved - {cid}) | {"captain"}
        for dst in involved - {cid}:
            assert targets[dst] == preview.view["affinity"][cid][dst]


def test_location_label_anchor_and_affinity_preview(event_preview, cfg_m2, llm_cfg):
    _, preview = event_preview
    snap = build_snapshot(preview, cfg_m2, llm_cfg)
    label = llm_cfg.raw["narrative"]["room_labels"][preview.event.location]
    assert snap["event"]["location_label"] == label
    assert snap["narrative_anchor"] == f"第{preview.round}回合·{preview.event.title}·{label}"
    n = len(snap["crew_state"])
    assert len(snap["affinity_preview"]) == n * (n - 1)
    labels = cfg_m2.params["affinity"]["mood_labels"]
    assert all(v["mood_label"] == labels[v["mood"]] for v in snap["affinity_preview"].values())


def test_no_event_raises(cfg_m2, llm_cfg):
    preview = _engine(cfg_m2).preview()          # round 1 is quiet with default params
    assert preview.event is None
    with pytest.raises(ValueError):
        build_snapshot(preview, cfg_m2, llm_cfg)


# ---------------------------------------------------------------- required fields

@pytest.mark.parametrize("field", load_config(milestone=1).params["snapshot_required_fields"])
@pytest.mark.parametrize("mode", ["delete", "empty"])
def test_missing_or_empty_character_field_is_invalid(event_preview, cfg_m2, llm_cfg, field, mode):
    _, preview = event_preview
    snap = build_snapshot(preview, cfg_m2, llm_cfg)
    cid = next(iter(snap["crew_state"]))
    if mode == "delete":
        del snap["crew_state"][cid][field]
    else:
        snap["crew_state"][cid][field] = ""
    with pytest.raises(SnapshotInvalid) as info:
        validate_snapshot(snap, cfg_m2)
    assert f"crew_state.{cid}.{field}" in info.value.missing


@pytest.mark.parametrize("field", TOP_REQUIRED)
def test_missing_top_level_field_is_invalid(event_preview, cfg_m2, llm_cfg, field):
    _, preview = event_preview
    snap = build_snapshot(preview, cfg_m2, llm_cfg)
    del snap[field]
    with pytest.raises(SnapshotInvalid) as info:
        validate_snapshot(snap, cfg_m2)
    assert field in info.value.missing


def test_whitespace_only_string_is_invalid(event_preview, cfg_m2, llm_cfg):
    _, preview = event_preview
    snap = build_snapshot(preview, cfg_m2, llm_cfg)
    cid = next(iter(snap["crew_state"]))
    snap["crew_state"][cid]["speech_style"] = "   "
    with pytest.raises(SnapshotInvalid) as info:
        validate_snapshot(snap, cfg_m2)
    assert info.value.missing == (f"crew_state.{cid}.speech_style",)


# ---------------------------------------------------------------- token directives (D2)

def test_token_directives_only_on_edge_rounds(run200):
    cfg, _, rows = run200
    directives = continued = outside_actors = 0
    for committed, preview, snap in rows:
        if snap is None:
            continue
        edge = {cid for cid in cfg.params["crew_order"] if preview.token[cid]["edge"]}
        ids = [d["character_id"] for d in snap["token_directives"]]
        assert set(ids) == edge and len(ids) == len(set(ids))
        directives += len(ids)
        for cid in edge:
            assert snap["crew_state"][cid]["token_required"] is True
            outside_actors += cid not in preview.event.actors
        for cid in cfg.params["crew_order"]:
            if preview.token[cid]["triggered"] and committed[cid]:
                continued += 1
                assert cid not in ids                 # a continuing trigger never repeats the directive
        for cid, block in snap["crew_state"].items():
            assert block["token_required"] == (cid in edge)
    assert directives > 0 and continued > 0 and outside_actors > 0


def test_token_directive_text(run200):
    cfg, llm_cfg, rows = run200
    template = llm_cfg.raw["narrative"]["token_instruction_template"]
    for _, _, snap in rows:
        for d in (snap or {}).get("token_directives", ()):
            char = cfg.params["characters"][d["character_id"]]
            assert d["token_anchor"] == char["token_anchor"]
            assert d["instruction"] == template.format(short=char["short"], token_anchor=char["token_anchor"])


# ---------------------------------------------------------------- excerpt

def test_excerpt_disabled_has_no_key(tmp_path, event_preview, cfg_m2):
    _, preview = event_preview
    off = llm_config.load_llm_config(_write_llm(tmp_path, {"snapshot": {"include_last_narrative_excerpt": False}}),
                                     cfg_m2)
    snap = build_snapshot(preview, cfg_m2, off, last_excerpt="上一段叙事。")
    assert "last_narrative_excerpt" not in snap["previous_round_context"]
    validate_snapshot(snap, cfg_m2)


def test_excerpt_enabled_is_truncated(event_preview, cfg_m2, llm_cfg):
    _, preview = event_preview
    limit = llm_cfg.raw["snapshot"]["last_narrative_excerpt_max_chars"]
    short = build_snapshot(preview, cfg_m2, llm_cfg, last_excerpt="上一段叙事。")
    assert short["previous_round_context"]["last_narrative_excerpt"] == "上一段叙事。"
    long_text = "星" * (limit * 2)
    snap = build_snapshot(preview, cfg_m2, llm_cfg, last_excerpt=long_text)
    excerpt = snap["previous_round_context"]["last_narrative_excerpt"]
    assert len(excerpt) == limit and excerpt.endswith("…")
    assert "last_narrative_excerpt" not in build_snapshot(preview, cfg_m2, llm_cfg)["previous_round_context"]
    validate_snapshot(snap, cfg_m2)


def test_truncate_excerpt_bounds():
    assert truncate_excerpt("abc", 3) == "abc"
    assert truncate_excerpt("abcd", 3) == "ab…"
    assert truncate_excerpt("abcd", 1) == "…"


# ---------------------------------------------------------------- read-only

def test_mutating_snapshot_leaves_state_untouched(event_preview, cfg_m2, llm_cfg):
    engine, preview = event_preview
    before = thaw(engine.view())
    preview_before = thaw(preview.view)
    snap = build_snapshot(preview, cfg_m2, llm_cfg)
    pristine = copy.deepcopy(snap)
    cid = next(iter(snap["crew_state"]))
    block = snap["crew_state"][cid]
    block["forbidden_voice"].append("篡改")
    block["ocean"]["neuroticism"] = 1.0
    block["affinity_to_target"]["captain"] = 0
    block["active_memory_tags"].append("FAKE")
    block["current_stress"] = 100
    snap["allowed_options"][0]["skeleton_text"] = "篡改"
    snap["allowed_options"].append({"option_id": "E"})
    snap["previous_round_context"]["last_affinity_change"]["x"] = 1.0
    snap["active_memories"].clear()
    assert thaw(engine.view()) == before
    assert thaw(preview.view) == preview_before
    assert build_snapshot(preview, cfg_m2, llm_cfg) == pristine
    assert list(cfg_m2.params["characters"][cid]["forbidden_voice"]) == pristine["crew_state"][cid]["forbidden_voice"]


def test_hashes_are_canonical(event_preview, cfg_m2, llm_cfg):
    engine, preview = event_preview
    a = build_snapshot(preview, cfg_m2, llm_cfg)
    b = json.loads(json.dumps(a, ensure_ascii=False))
    assert snapshot_hash(a) == snapshot_hash(b) and len(snapshot_hash(a)) == 64
    b["round"] += 1
    assert snapshot_hash(a) != snapshot_hash(b)
    h = state_hash(engine.view())
    engine.preview()
    assert state_hash(engine.view()) == h
    engine.tick()
    assert state_hash(engine.view()) != h


# ---------------------------------------------------------------- llm.yaml loading

def test_default_llm_yaml_loads(cfg_m2, llm_cfg):
    assert llm_cfg.provider == "mock" and llm_cfg.base_url is None and llm_cfg.api_key_env is None
    labels = llm_cfg.raw["narrative"]["room_labels"]
    assert set(labels) == set(cfg_m2.params["world"]["room_ids"])
    with pytest.raises(TypeError):
        llm_cfg.raw["provider"] = "openai"


def test_room_labels_missing_key(tmp_path, cfg_m2):
    path = _write_llm(tmp_path, {"narrative": {"room_labels": {"vault": DELETE}}})
    with pytest.raises(ConfigError) as info:
        llm_config.load_llm_config(path, cfg_m2)
    assert info.value.key_path == ("narrative", "room_labels", "vault")


@pytest.mark.parametrize("table", ["token_keywords", "forbidden_phrases"])
def test_per_crew_table_extra_key(tmp_path, cfg_m2, table):
    path = _write_llm(tmp_path, {"narrative": {table: {"captain": ["xx"]}}})   # forbidden_phrases need ≥ 2 chars
    with pytest.raises(ConfigError) as info:
        llm_config.load_llm_config(path, cfg_m2)
    assert info.value.key_path == ("narrative", table, "captain")


@pytest.mark.parametrize("stage", ["stage1_seconds", "stage2_seconds"])
def test_budget_over_preview_seconds(tmp_path, cfg_m2, stage):
    over = cfg_m2.params["vote"]["preview_seconds"] + 1
    path = _write_llm(tmp_path, {"budget": {stage: over}})
    with pytest.raises(ConfigError) as info:
        llm_config.load_llm_config(path, cfg_m2)
    assert info.value.key_path == ("budget", stage)


@pytest.mark.parametrize("overrides,key_path", [
    ({"providers": {"openai": {"api_key": "placeholder"}}}, ("providers", "openai", "api_key")),
    ({"providers": {"custom": {"extra_body": {"secret": "placeholder"}}}},
     ("providers", "custom", "extra_body", "secret")),
    ({"apiKey": "placeholder"}, ("apiKey",)),
])
def test_plaintext_key_name_rejected(tmp_path, cfg_m2, overrides, key_path):
    with pytest.raises(ConfigError) as info:
        llm_config.load_llm_config(_write_llm(tmp_path, overrides), cfg_m2)
    assert info.value.key_path == key_path


@pytest.mark.parametrize("overrides,key_path", [
    ({"providers": {"custom": {"extra_body": {"user": FAKE_SECRET}}}}, ("providers", "custom", "extra_body", "user")),
    ({"providers": {"openai": {"model": FAKE_SECRET}}}, ("providers", "openai", "model")),
    ({"providers": {"deepseek": {"extra_body": {"headers": ["Bearer abc"]}}}},
     ("providers", "deepseek", "extra_body", "headers", 0)),
])
def test_plaintext_key_value_rejected(tmp_path, cfg_m2, overrides, key_path):
    with pytest.raises(ConfigError) as info:
        llm_config.load_llm_config(_write_llm(tmp_path, overrides), cfg_m2)
    assert info.value.key_path == key_path
    assert FAKE_SECRET not in str(info.value) and "Bearer abc" not in str(info.value)


def test_secret_like_cli_override_rejected(cfg_m2):
    with pytest.raises(ConfigError) as info:
        llm_config.load_llm_config(None, cfg_m2, provider="custom", model=FAKE_SECRET,
                                   base_url="http://127.0.0.1:8000/v1")
    assert FAKE_SECRET not in str(info.value)


def test_custom_requires_model_and_base_url(cfg_m2):
    with pytest.raises(ConfigError) as info:
        llm_config.load_llm_config(None, cfg_m2, provider="custom")
    assert info.value.key_path == ("providers", "custom", "model")
    with pytest.raises(ConfigError) as info:
        llm_config.load_llm_config(None, cfg_m2, provider="custom", model="local-model")
    assert info.value.key_path == ("providers", "custom", "base_url")
    resolved = llm_config.load_llm_config(None, cfg_m2, provider="custom", model="local-model",
                                          base_url="http://127.0.0.1:8000/v1/")
    assert resolved.model == "local-model" and resolved.base_url == "http://127.0.0.1:8000/v1"
    assert resolved.api_key_env == "CUSTOM_LLM_API_KEY"


def test_unknown_provider_override(cfg_m2):
    with pytest.raises(ConfigError) as info:
        llm_config.load_llm_config(None, cfg_m2, provider="other")
    assert info.value.key_path == ("provider",)
