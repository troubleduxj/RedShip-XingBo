"""auto_agent: captain OCEAN mapping and §10.3 scoring (plan step 15)."""
import copy
import dataclasses

import pytest

from redship_engine import auto_agent
from redship_engine.config import load_config
from redship_engine.state_store import build_initial_state, freeze, thaw, to_json
from redship_engine.tags import AffinityDelta, EffectBundle, EventOption, StressDelta, TagResolver

ZHOU, LIN, SU, ALI, CHEN, LU = "zhou_shenxing", "lin_zhiwan", "su_yan", "a_li", "chen_mo", "lu_ye"
DIMS = ("openness", "conscientiousness", "extraversion", "agreeableness", "neuroticism")


@pytest.fixture
def cfg(cfg_m2):
    return cfg_m2


def _doc(cfg):
    return to_json(build_initial_state(cfg))


def _opt(option_id, tag_id, enabled=True):
    return EventOption(option_id, tag_id, "x", enabled, None if enabled else "locked")


def _tag(cfg, semantic_tags=(), risk_level=None, base="TAG_ZHOU_FORCE_REST"):
    tag = cfg.tags[base]
    return dataclasses.replace(tag, semantic_tags=tuple(semantic_tags),
                               risk_level=risk_level or tag.risk_level)


def _cfg_with_override(tmp_path, write_params, v):
    path = write_params(tmp_path, {"captain_ocean_override": {d: v for d in DIMS}})
    return load_config(path, milestone=2)


def test_default_captain_ocean(cfg):
    ocean = auto_agent.captain_ocean(cfg)
    expected = {"openness": 0.40, "conscientiousness": 0.725, "extraversion": 0.43,
                "agreeableness": 0.29, "neuroticism": 0.65}
    assert set(ocean) == set(expected)
    for dim, value in expected.items():
        assert abs(ocean[dim] - value) < 1e-9, dim


def test_override_is_used(tmp_path, write_params):
    cfg = _cfg_with_override(tmp_path, write_params, 0.3)
    assert auto_agent.captain_ocean(cfg) == {d: 0.3 for d in DIMS}


@pytest.mark.parametrize("v", [0.0, 1.0, 0.3])
def test_mismatch_term_for_both_polarities(tmp_path, write_params, v):
    cfg = _cfg_with_override(tmp_path, write_params, v)
    ocean = auto_agent.captain_ocean(cfg)
    weights = cfg.params["ocean_scoring_weights"]
    view = freeze(_doc(cfg))
    empty = EffectBundle("T")
    for key, mapping in cfg.params["semantic_tag_to_ocean"].items():
        m = weights[f"{mapping['dim']}_match_bonus"]
        p = weights[f"{mapping['dim']}_mismatch_penalty"]
        expected = m * v + p * (1 - v) if mapping["polarity"] == "high" else m * (1 - v) + p * v
        assert abs(auto_agent.ocean_contribution(key, ocean, cfg) - expected) < 1e-9, key
        breakdown = auto_agent.score_option(_opt("A", "TAG_ZHOU_FORCE_REST"), empty, _tag(cfg, [key]),
                                            view, cfg, ocean)
        assert abs(breakdown.ocean - expected) < 1e-9, key


def test_default_captain_contributions_match_design_table(cfg):
    ocean = auto_agent.captain_ocean(cfg)
    table = {"comfort": -1.94, "authority_command": 3.94, "task_priority": 3.70, "breakdown": -1.70,
             "safe_conservative": 2.50, "high_risk": -0.50, "human_touch": 0.20, "protocol_bound": 1.80,
             "shared_burden": 0.58, "delegate_duty": 1.42}
    for key, value in table.items():
        assert abs(auto_agent.ocean_contribution(key, ocean, cfg) - value) < 1e-9, key


def test_affinity_term(cfg):
    doc = _doc(cfg)
    doc["affinity"][ZHOU][LIN] = 50.0
    doc["affinity"][LIN][ZHOU] = 55.0
    doc["affinity"][SU][CHEN] = 30.0
    doc["affinity"][CHEN][SU] = 20.0
    bundle = EffectBundle("T", affinity=(AffinityDelta(ZHOU, LIN, 5.0), AffinityDelta(SU, CHEN, -6.0)))
    b = auto_agent.score_option(_opt("A", "TAG_ZHOU_FORCE_REST"), bundle, _tag(cfg), freeze(doc), cfg,
                                auto_agent.captain_ocean(cfg))
    w = cfg.params["auto_agent_base_weights"]["affinity_weight"]
    hi = cfg.params["ranges"]["affinity"][1]
    expected = w * (5.0 * (50 + 55) / (2 * hi) + -6.0 * (30 + 20) / (2 * hi))
    assert abs(b.affinity - expected) < 1e-9


def test_stress_urgency_term_sums_per_crew(cfg):
    doc = _doc(cfg)
    doc["crew"][ZHOU]["stress"] = 80.0
    doc["crew"][LIN]["stress"] = 40.0
    bundle = EffectBundle("T", stress=(StressDelta(ZHOU, "fault_cleared", -30.0),
                                       StressDelta(ZHOU, "forced_rest", 10.0),
                                       StressDelta(LIN, "care_rejected", 20.0)))
    b = auto_agent.score_option(_opt("A", "TAG_ZHOU_FORCE_REST"), bundle, _tag(cfg), freeze(doc), cfg,
                                auto_agent.captain_ocean(cfg))
    w = cfg.params["auto_agent_base_weights"]["stress_urgency_weight"]
    hi = cfg.params["ranges"]["stress"][1]
    expected = w * (20.0 * 80.0 / hi + -20.0 * 40.0 / hi)
    assert abs(b.stress_urgency - expected) < 1e-9


def test_emotional_underlay_term_only_relevant_crew(cfg):
    view = freeze(_doc(cfg))
    w = cfg.params["auto_agent_base_weights"]["emotional_underlay_weight"]
    tag = _tag(cfg)
    ocean = auto_agent.captain_ocean(cfg)
    # zhou is relevant (stress item) and his AUTHORITY_MISTAKE (0.85, -0.7) lists forced_rest.
    hit = EffectBundle("T", stress=(StressDelta(ZHOU, "forced_rest", 18.0),), cues=("forced_rest",))
    b = auto_agent.score_option(_opt("A", "TAG_ZHOU_FORCE_REST"), hit, tag, view, cfg, ocean)
    assert abs(b.emotional_underlay - w * (-0.7 * 0.85 * 100)) < 1e-9
    # lin's OVERLOAD_CARE lists self_care_neglect, but lin is not part of this bundle.
    miss = EffectBundle("T", stress=(StressDelta(ZHOU, "forced_rest", 18.0),), cues=("self_care_neglect",))
    assert auto_agent.score_option(_opt("A", "TAG_ZHOU_FORCE_REST"), miss, tag, view, cfg,
                                   ocean).emotional_underlay == 0


def test_hull_term(cfg):
    ocean = auto_agent.captain_ocean(cfg)
    tag = _tag(cfg, risk_level="high")
    doc = _doc(cfg)
    assert auto_agent.score_option(_opt("A", "T"), EffectBundle("T"), tag, freeze(doc), cfg, ocean).hull == 0
    doc["hull"]["health"] = 60.0
    w = cfg.params["auto_agent_base_weights"]["hull_emergency_weight"]
    risk = cfg.params["risk_level_values"]["high"]
    b = auto_agent.score_option(_opt("A", "T"), EffectBundle("T"), tag, freeze(doc), cfg, ocean)
    assert abs(b.hull - w * -risk * 40.0) < 1e-9


def test_hull_full_comes_from_ranges(tmp_path, write_params):
    """be-m12b A3: the intact-hull value is ranges.hull's upper bound, not a code constant."""
    cfg = load_config(write_params(tmp_path, {"ranges": {"hull": [0, 120]}}), milestone=2)
    ocean = auto_agent.captain_ocean(cfg)
    w = cfg.params["auto_agent_base_weights"]["hull_emergency_weight"]
    risk = cfg.params["risk_level_values"]["high"]
    b = auto_agent.score_option(_opt("A", "T"), EffectBundle("T"), _tag(cfg, risk_level="high"),
                                freeze(_doc(cfg)), cfg, ocean)      # hull health 100 of 120
    assert abs(b.hull - w * -risk * 20.0) < 1e-9
    assert not hasattr(auto_agent, "HULL_FULL")


def test_score_is_base_plus_terms_and_breakdown_keys(cfg):
    view = freeze(_doc(cfg))
    resolver = TagResolver(cfg.tags, cfg.params)
    decision = auto_agent.decide([_opt("A", "TAG_ZHOU_FORCE_REST")], view, cfg, resolver)
    b = decision.breakdowns["A"]
    assert list(b.to_json()) == ["ocean", "affinity", "stress_urgency", "hull", "emotional_underlay"]
    base = cfg.params["auto_agent_base_weights"]["base_score"]
    assert decision.scores["A"] == pytest.approx(base + sum(b.to_json().values()))


def test_disabled_options_are_not_scored(cfg):
    view = freeze(_doc(cfg))
    resolver = TagResolver(cfg.tags, cfg.params)
    options = [_opt("A", "TAG_ZHOU_FORCE_REST", enabled=False), _opt("B", "TAG_ZHOU_CONTINUE_REPAIR")]
    decision = auto_agent.decide(options, view, cfg, resolver)
    assert set(decision.scores) == {"B"} and decision.chosen.option_id == "B"
    with pytest.raises(ValueError):
        auto_agent.decide([_opt("A", "TAG_ZHOU_FORCE_REST", enabled=False)], view, cfg, resolver)


def test_tie_goes_to_first_option(cfg):
    view = freeze(_doc(cfg))
    resolver = TagResolver(cfg.tags, cfg.params)
    options = [_opt("A", "TAG_SHARED_MEAL"), _opt("B", "TAG_SHARED_MEAL")]
    decision = auto_agent.decide(options, view, cfg, resolver)
    assert decision.scores["A"] == decision.scores["B"] and decision.chosen.option_id == "A"


def test_captain_projection_does_not_affect_scores(cfg):
    resolver = TagResolver(cfg.tags, cfg.params)
    options = [_opt(chr(ord("A") + i), o.causal_tag)
               for i, o in enumerate(next(e for e in cfg.events if e.event_id == "EVT_ENGINE_OVERLOAD").options)]
    doc = _doc(cfg)
    doc["crew"][ZHOU]["stress"] = 75.0
    changed = copy.deepcopy(doc)
    for side in ("to_captain", "from_captain"):
        for cid in changed["captain_projection"][side]:
            changed["captain_projection"][side][cid] = 0.0
    a = auto_agent.decide(options, freeze(doc), cfg, resolver)
    b = auto_agent.decide(options, freeze(changed), cfg, resolver)
    assert a.scores == b.scores and a.chosen == b.chosen


def test_decide_leaves_view_unchanged(cfg):
    doc = _doc(cfg)
    view = freeze(doc)
    resolver = TagResolver(cfg.tags, cfg.params)
    options = [_opt(o.option_id, o.causal_tag) for e in cfg.events if e.event_id == "EVT_ROUTE_DOUBT"
               for o in e.options]
    auto_agent.decide(options, view, cfg, resolver)
    assert thaw(view) == doc
