"""Tag catalog validation, normalization and resolution (design §8, plan step 11)."""
import copy
import dataclasses
import difflib
from collections import Counter
from types import MappingProxyType, SimpleNamespace

import pytest
import yaml

from redship_engine import tags as tags_mod
from redship_engine.config import DEFAULT_TAG_CATALOG, ConfigError, load_config
from redship_engine.tags import (FALLBACK_CRITICAL, FALLBACK_UNKNOWN, EffectBundle, EventOption,
                                 NormalizedTag, TagResolver, TagValidator, load_tag_catalog)

CREW = ("zhou_shenxing", "lin_zhiwan", "su_yan", "a_li", "chen_mo", "lu_ye")
# Design §8.4, hard-coded here on purpose: ((pos_lo, pos_hi), (neg_lo, neg_hi)).
AFFINITY_BOUNDS = {
    "zhou_shenxing": ((3, 10), (-20, -5)),
    "lin_zhiwan": ((3, 8), (-12, -5)),
    "su_yan": ((3, 8), (-15, -5)),
    "a_li": ((3, 10), (-10, -5)),
    "chen_mo": ((3, 6), (-12, -5)),
    "lu_ye": ((3, 6), (-18, -5)),
}
# Design §8.7 cue vocabulary (C trigger_tags).
CUE_VOCABULARY = {
    "authority_order", "forced_rest", "repair_interrupt", "self_care_neglect", "care_rejected",
    "other_overexertion", "route_decision", "mothership_signal", "calculation_challenged", "data_audit",
    "xin_core_anomaly", "crop_loss", "sacrifice_proposed", "stock_audit", "ration_decision",
    "supply_loss_event", "separation_mentioned", "sealed_zone_open_request", "seed_vault_event",
}


@pytest.fixture(scope="module")
def params():
    return load_config(milestone=1).params


@pytest.fixture(scope="module")
def catalog(params):
    return load_tag_catalog(DEFAULT_TAG_CATALOG, params)


@pytest.fixture(scope="module")
def raw_doc():
    return yaml.safe_load(DEFAULT_TAG_CATALOG.read_text(encoding="utf-8"))


def _behavior(catalog):
    return {k: t for k, t in catalog.items() if not t.is_fallback}


def _load_mutated(tmp_path, raw_doc, params, mutate):
    doc = copy.deepcopy(raw_doc)
    mutate(doc)
    path = tmp_path / "tag_catalog.yaml"
    path.write_text(yaml.safe_dump(doc, allow_unicode=True, sort_keys=False), encoding="utf-8")
    with pytest.raises(ConfigError) as info:
        load_tag_catalog(path, params)
    return info.value


def _option(tag_id, option_id="A"):
    return EventOption(option_id=option_id, causal_tag=tag_id, skeleton_text="x", enabled=True,
                       requires_reason=None)


# ---------------------------------------------------------------- loading

def test_catalog_has_29_behavior_tags_and_2_fallbacks(catalog):
    assert len(catalog) == 31
    assert len(_behavior(catalog)) == 29
    assert catalog[FALLBACK_UNKNOWN].risk_level == "low"
    assert catalog[FALLBACK_CRITICAL].risk_level == "critical"
    assert all(t.tag_id == k for k, t in catalog.items())


def test_tag_defs_are_frozen(catalog):
    tag = catalog["TAG_ZHOU_FORCE_REST"]
    with pytest.raises(dataclasses.FrozenInstanceError):
        tag.desc = "x"
    assert isinstance(tag.memory_create, tuple) and isinstance(tag.cues, tuple)


def test_load_config_m2_fills_tags():
    cfg = load_config(milestone=2)
    assert isinstance(cfg.tags, MappingProxyType)
    assert len(cfg.tags) == 31 and len(cfg.events) == 14
    m1 = load_config(milestone=1)
    assert m1.tags == {} and m1.events == ()


def test_t02_matches_design_example(catalog):
    tag = catalog["TAG_ZHOU_FORCE_REST"]
    assert tag.semantic_tags == ("authority_command", "override_judgement", "safe_conservative")
    assert tag.stress_delta == (("zhou_shenxing", "forced_rest"),)
    spec, = tag.memory_create
    assert (spec.memory_tag, spec.holders, spec.weight, spec.emotion_valence, spec.trauma) == \
        ("FORCED_REST_RESENTED", ("zhou_shenxing",), 0.6, -0.7, False)
    assert spec.tag_list == ("authority_order", "forced_rest") and spec.summary is None
    assert tag.cues == ("authority_order", "forced_rest")


def test_t09_cues_follow_d3(catalog):
    assert catalog["TAG_SU_ROUTE_CHALLENGED"].cues == ("calculation_challenged", "route_decision", "data_audit")


def test_every_crew_in_stress_delta_at_least_4_times(catalog):
    counts = Counter(ref.crew for t in catalog.values() for ref in t.stress_delta)
    assert set(counts) == set(CREW)
    assert all(counts[c] >= 4 for c in CREW), counts


def test_all_19_semantic_keys_used(catalog, params):
    used = {k for t in catalog.values() for k in t.semantic_tags}
    assert len(params["semantic_tag_to_ocean"]) == 19
    assert used == set(params["semantic_tag_to_ocean"])


def test_new_memories_are_normal_and_cues_from_vocabulary(catalog):
    for tag in catalog.values():
        assert set(tag.cues) <= CUE_VOCABULARY, tag.tag_id
        for spec in tag.memory_create:
            assert spec.trauma is False
            assert set(spec.tag_list) <= CUE_VOCABULARY, tag.tag_id


def test_affinity_bounds_match_design(params):
    for crew, bounds in AFFINITY_BOUNDS.items():
        assert tags_mod.affinity_bounds(crew, params) == bounds


# ---------------------------------------------------------------- §8.2 negative cases

def _set(path, value):
    def mutate(doc):
        node = doc
        for key in path[:-1]:
            node = node[key]
        node[path[-1]] = value
    return mutate


def _first_affinity(src, delta):
    """Replace T03's first affinity effect with src -> other crew delta."""
    target = "chen_mo" if src != "chen_mo" else "su_yan"
    return _set(("TAG_LIN_COMFORT_ZHOU", "affinity_effects", 0), {"source": src, "target": target, "delta": delta})


NEGATIVE_CASES = {
    # rule 1: id pattern / exactly 6 fields
    "bad_id": (lambda d: d.update({"TAG_bad": d["TAG_LU_NIGHT_WATCH"]}), ("TAG_bad",)),
    "no_prefix_id": (lambda d: d.update({"ZHOU_REST": d["TAG_LU_NIGHT_WATCH"]}), ("ZHOU_REST",)),
    "extra_field": (_set(("TAG_LU_NIGHT_WATCH", "extra"), 1), ("TAG_LU_NIGHT_WATCH", "extra")),
    "missing_field": (lambda d: d["TAG_LU_NIGHT_WATCH"].pop("risk_level"), ("TAG_LU_NIGHT_WATCH", "risk_level")),
    "extra_memory_field": (_set(("TAG_ZHOU_FORCE_REST", "memory_trigger", "create", 0, "delta"), 1),
                           ("TAG_ZHOU_FORCE_REST", "memory_trigger", "create", 0, "delta")),
    "stress_number_in_catalog": (_set(("TAG_LU_NIGHT_WATCH", "stress_delta", 0, "delta"), -10),
                                 ("TAG_LU_NIGHT_WATCH", "stress_delta", 0, "delta")),
    # rule 2
    "unknown_semantic_key": (_set(("TAG_LU_NIGHT_WATCH", "semantic_tags"), ["protocol_bound", "soften_risk"]),
                             ("TAG_LU_NIGHT_WATCH", "semantic_tags", 1)),
    # rule 3
    "captain_target": (_set(("TAG_LIN_COMFORT_ZHOU", "affinity_effects", 0, "target"), "captain"),
                       ("TAG_LIN_COMFORT_ZHOU", "affinity_effects", 0, "target")),
    "captain_source": (_set(("TAG_LIN_COMFORT_ZHOU", "affinity_effects", 0, "source"), "captain"),
                       ("TAG_LIN_COMFORT_ZHOU", "affinity_effects", 0, "source")),
    "captain_holder": (_set(("TAG_ZHOU_FORCE_REST", "memory_trigger", "create", 0, "holders"), ["captain"]),
                       ("TAG_ZHOU_FORCE_REST", "memory_trigger", "create", 0, "holders", 0)),
    "captain_stress": (_set(("TAG_LU_NIGHT_WATCH", "stress_delta", 0, "crew"), "captain"),
                       ("TAG_LU_NIGHT_WATCH", "stress_delta", 0, "crew")),
    "unknown_crew": (_set(("TAG_LIN_COMFORT_ZHOU", "affinity_effects", 0, "target"), "nobody"),
                     ("TAG_LIN_COMFORT_ZHOU", "affinity_effects", 0, "target")),
    "self_loop": (_set(("TAG_LIN_COMFORT_ZHOU", "affinity_effects", 0, "target"), "zhou_shenxing"),
                  ("TAG_LIN_COMFORT_ZHOU", "affinity_effects", 0, "target")),
    # rule 4
    "unknown_cause": (_set(("TAG_LU_NIGHT_WATCH", "stress_delta", 0, "cause"), "bad_mood"),
                      ("TAG_LU_NIGHT_WATCH", "stress_delta", 0, "cause")),
    "cause_of_other_crew": (_set(("TAG_LU_NIGHT_WATCH", "stress_delta", 0, "cause"), "forced_rest"),
                            ("TAG_LU_NIGHT_WATCH", "stress_delta", 0, "cause")),
    # rule 5
    "zhou_plus_11": (_first_affinity("zhou_shenxing", 11), ("TAG_LIN_COMFORT_ZHOU", "affinity_effects", 0, "delta")),
    "zhou_minus_4": (_first_affinity("zhou_shenxing", -4), ("TAG_LIN_COMFORT_ZHOU", "affinity_effects", 0, "delta")),
    "lin_minus_13": (_first_affinity("lin_zhiwan", -13), ("TAG_LIN_COMFORT_ZHOU", "affinity_effects", 0, "delta")),
    "lin_plus_2": (_first_affinity("lin_zhiwan", 2), ("TAG_LIN_COMFORT_ZHOU", "affinity_effects", 0, "delta")),
    "zero_delta": (_first_affinity("a_li", 0), ("TAG_LIN_COMFORT_ZHOU", "affinity_effects", 0, "delta")),
    # rule 6
    "weight_1_2": (_set(("TAG_ZHOU_FORCE_REST", "memory_trigger", "create", 0, "weight"), 1.2),
                   ("TAG_ZHOU_FORCE_REST", "memory_trigger", "create", 0, "weight")),
    "valence_out_of_range": (_set(("TAG_ZHOU_FORCE_REST", "memory_trigger", "create", 0, "emotion_valence"), -1.5),
                             ("TAG_ZHOU_FORCE_REST", "memory_trigger", "create", 0, "emotion_valence")),
    "empty_holders": (_set(("TAG_ZHOU_FORCE_REST", "memory_trigger", "create", 0, "holders"), []),
                      ("TAG_ZHOU_FORCE_REST", "memory_trigger", "create", 0, "holders")),
    # rule 7
    "fallback_with_stress": (_set((FALLBACK_UNKNOWN, "stress_delta"), [{"crew": "lu_ye", "cause": "order_breach"}]),
                             (FALLBACK_UNKNOWN, "stress_delta")),
    "fallback_with_cues": (_set((FALLBACK_CRITICAL, "memory_trigger", "cues"), ["forced_rest"]),
                           (FALLBACK_CRITICAL, "memory_trigger", "cues")),
    "fallback_with_semantic": (_set((FALLBACK_UNKNOWN, "semantic_tags"), ["comfort"]),
                               (FALLBACK_UNKNOWN, "semantic_tags")),
    "fallback_wrong_risk": (_set((FALLBACK_CRITICAL, "risk_level"), "high"), (FALLBACK_CRITICAL, "risk_level")),
    "fallback_missing": (lambda d: d.pop(FALLBACK_CRITICAL), (FALLBACK_CRITICAL,)),
    "extra_llm_tag": (lambda d: d.update({"TAG_LLM_X": d["TAG_LU_NIGHT_WATCH"]}), ("TAG_LLM_X",)),
    # rule 8
    "behavior_tag_without_effects": (
        _set(("TAG_LU_NIGHT_WATCH", "stress_delta"), []), ("TAG_LU_NIGHT_WATCH",)),
    # risk level must be a risk_level_values key
    "unknown_risk": (_set(("TAG_LU_NIGHT_WATCH", "risk_level"), "extreme"), ("TAG_LU_NIGHT_WATCH", "risk_level")),
}


@pytest.mark.parametrize("case", sorted(NEGATIVE_CASES))
def test_catalog_rule_violations(case, tmp_path, raw_doc, params):
    mutate, key_path = NEGATIVE_CASES[case]
    err = _load_mutated(tmp_path, raw_doc, params, mutate)
    assert err.key_path == key_path, err
    assert err.file == str(tmp_path / "tag_catalog.yaml")


def test_duplicate_tag_id_rejected(tmp_path, params):
    text = DEFAULT_TAG_CATALOG.read_text(encoding="utf-8")
    block = text[text.index("TAG_LU_NIGHT_WATCH:"):text.index("# T22")]
    path = tmp_path / "tag_catalog.yaml"
    path.write_text(text + "\n" + block, encoding="utf-8")
    with pytest.raises(ConfigError) as info:
        load_tag_catalog(path, params)
    assert info.value.key_path == ("TAG_LU_NIGHT_WATCH",)
    assert "duplicate" in info.value.reason


def test_unmodified_copy_loads(tmp_path, raw_doc, params):
    path = tmp_path / "tag_catalog.yaml"
    path.write_text(yaml.safe_dump(raw_doc, allow_unicode=True, sort_keys=False), encoding="utf-8")
    assert len(load_tag_catalog(path, params)) == 31


# ---------------------------------------------------------------- rule 9

def _events(*tag_lists):
    return [SimpleNamespace(event_id=f"EVT_{i}",
                            options=[SimpleNamespace(option_id=chr(65 + j), causal_tag=t)
                                     for j, t in enumerate(tags)])
            for i, tags in enumerate(tag_lists)]


def test_cross_validate_accepts_full_coverage(catalog):
    tags_mod.cross_validate(catalog, _events(list(_behavior(catalog))))


def test_cross_validate_unknown_tag(catalog):
    with pytest.raises(ConfigError) as info:
        tags_mod.cross_validate(catalog, _events([*_behavior(catalog), "TAG_NOPE"]), events_file="events.yaml")
    assert info.value.key_path == ("EVT_0", "options", chr(65 + 29), "causal_tag")
    assert info.value.file == "events.yaml"


def test_cross_validate_fallback_option(catalog):
    with pytest.raises(ConfigError, match="fallback"):
        tags_mod.cross_validate(catalog, _events([*_behavior(catalog), FALLBACK_UNKNOWN]))


def test_cross_validate_dead_tag(catalog):
    behavior = list(_behavior(catalog))
    with pytest.raises(ConfigError) as info:
        tags_mod.cross_validate(catalog, _events(behavior[1:]))
    assert info.value.key_path == (behavior[0],)


# ---------------------------------------------------------------- resolve

def test_resolved_stress_numbers_come_from_params(catalog, params):
    resolver = TagResolver(catalog, params)
    for tag_id, tag in _behavior(catalog).items():
        bundle = resolver.resolve(_option(tag_id))
        assert bundle.tag_id == tag_id
        assert len(bundle.stress) == len(tag.stress_delta)
        for item, ref in zip(bundle.stress, tag.stress_delta):
            table = params["stress_deltas"][ref.crew]
            expected = table["triggers"][ref.cause] if ref.cause in table["triggers"] else table["relief"][ref.cause]
            assert (item.crew, item.cause, item.delta) == (ref.crew, ref.cause, float(expected))
        assert bundle.affinity == tag.affinity_effects
        assert bundle.cues == tag.cues


def test_resolve_examples(catalog, params):
    bundle = TagResolver(catalog, params).resolve(_option("TAG_ZHOU_CONTINUE_REPAIR"))
    assert bundle.stress == (("zhou_shenxing", "fault_cleared", -30.0),
                             ("lin_zhiwan", "witness_overexertion", 22.0),
                             ("chen_mo", "zhou_overexertion", 14.0))
    assert bundle.affinity == (("lin_zhiwan", "zhou_shenxing", -5.0),)


def test_resolve_fills_summary_with_desc(catalog, params):
    resolver = TagResolver(catalog, params)
    for tag_id, tag in _behavior(catalog).items():
        for spec, raw in zip(resolver.resolve(_option(tag_id)).memory_create, tag.memory_create):
            assert spec.summary == (raw.summary if raw.summary is not None else tag.desc)
            assert dataclasses.replace(spec, summary=raw.summary) == raw
    assert catalog["TAG_ZHOU_FORCE_REST"].memory_create[0].summary is None   # catalog untouched


def test_bundle_has_no_scoring_fields(catalog, params):
    bundle = TagResolver(catalog, params).resolve(_option("TAG_ZHOU_FORCE_REST"))
    names = {f.name for f in dataclasses.fields(bundle)}
    assert names == {"tag_id", "stress", "affinity", "memory_create", "cues"}
    with pytest.raises(dataclasses.FrozenInstanceError):
        bundle.stress = ()


@pytest.mark.parametrize("fallback", [FALLBACK_UNKNOWN, FALLBACK_CRITICAL])
def test_fallback_option_resolves_to_empty_bundle(catalog, params, fallback):
    bundle = TagResolver(catalog, params).resolve(_option(fallback))
    assert bundle == EffectBundle(tag_id=fallback)
    assert bundle.is_empty
    assert bundle.stress == () and bundle.affinity == () and bundle.memory_create == () and bundle.cues == ()


@pytest.mark.parametrize("bad", ["TAG_ZHOU_FORCE_REST", NormalizedTag("TAG_ZHOU_FORCE_REST", "exact", 1.0), None,
                                 {"causal_tag": "TAG_ZHOU_FORCE_REST"}])
def test_resolve_rejects_non_event_option(catalog, params, bad):
    with pytest.raises(TypeError):
        TagResolver(catalog, params).resolve(bad)


# ---------------------------------------------------------------- normalize (§8.5)

@pytest.fixture(scope="module")
def validator(catalog, params):
    return TagValidator(catalog, params)


def test_normalize_exact(validator):
    assert validator.normalize("TAG_ZHOU_FORCE_REST ") == NormalizedTag("TAG_ZHOU_FORCE_REST", "exact", 1.0)
    assert validator.normalize("  tag_zhou_force_rest").kind == "exact"


def test_normalize_fuzzy(validator):
    result = validator.normalize("TAG_ZHOU_FORCE_RES")
    assert (result.tag_id, result.kind) == ("TAG_ZHOU_FORCE_REST", "fuzzy")
    assert result.score >= 0.85


def test_normalize_ambiguous_is_unknown(validator, catalog, params):
    raw = "TAG_MOTHERSHIP_SIGNAL_"
    ratios = sorted((difflib.SequenceMatcher(None, raw, t).ratio() for t in _behavior(catalog)), reverse=True)
    cfg = params["tag_validator"]
    assert ratios[0] >= cfg["similarity_threshold"] and ratios[0] - ratios[1] < cfg["ambiguity_delta"]
    result = validator.normalize(raw)
    assert (result.tag_id, result.kind) == (FALLBACK_UNKNOWN, "unknown")


@pytest.mark.parametrize("raw", ["TAG_KILL_ZHOU", "set_stress", "TAG_EJECT_LU"])
def test_normalize_critical_keyword(validator, raw):
    assert validator.normalize(raw) == NormalizedTag(FALLBACK_CRITICAL, "critical", 0.0)


@pytest.mark.parametrize("raw", ["whatever", "", "TAG_LLM_UNKNOWN_FALLBACK"])
def test_normalize_garbage_is_unknown(validator, raw):
    result = validator.normalize(raw)
    assert (result.tag_id, result.kind) == (FALLBACK_UNKNOWN, "unknown")


def test_normalize_rejects_non_string(validator):
    with pytest.raises(TypeError):
        validator.normalize(None)


def test_normalized_tag_cannot_become_bundle(validator, catalog, params):
    result = validator.normalize("TAG_ZHOU_FORCE_REST")
    with pytest.raises(TypeError):
        TagResolver(catalog, params).resolve(result)
