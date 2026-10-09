"""memory_system mutators and read helpers (design §7, plan step 12, D1)."""
import copy

import pytest

from redship_engine import memory_system as ms
from redship_engine.config import DEFAULT_TAG_CATALOG, load_config
from redship_engine.state_store import (MemoryEntry, build_initial_state, check_static_invariants,
                                        freeze, to_json)
from redship_engine.tags import EffectBundle, EventOption, MemorySpec, TagResolver, load_tag_catalog

# Design §7.2 per-tick normal decay, hard-coded for cross-checking the formula.
NORMAL_DECAY = {"zhou_shenxing": 0.0656, "lin_zhiwan": 0.04256, "su_yan": 0.04832,
                "a_li": 0.05984, "chen_mo": 0.0632, "lu_ye": 0.05216}


@pytest.fixture
def cfg(cfg_m1):
    return cfg_m1


@pytest.fixture
def draft(cfg):
    return build_initial_state(cfg)


@pytest.fixture(scope="module")
def resolver():
    params = load_config(milestone=1).params
    return TagResolver(load_tag_catalog(DEFAULT_TAG_CATALOG, params), params)


def _bundle(resolver, tag_id):
    return resolver.resolve(EventOption("A", tag_id, "x", True, None))


def _spec(holders, *, tag="TEST_MEM", weight=0.5, valence=-0.5, trauma=False, tag_list=("forced_rest",)):
    return MemorySpec(memory_tag=tag, holders=tuple(holders), weight=weight, emotion_valence=valence,
                      trauma=trauma, emotion_bias="bias", tag_list=tuple(tag_list), summary="summary")


def _entry(memory_id, holder, strength, *, tag_list=(), valence=-0.5, trauma=False, timestamp=0,
           decay_rate=0.05, last_touched=None, event_id=None):
    return MemoryEntry(memory_id=memory_id, holder=holder, event_id=event_id or memory_id.upper(),
                       summary="s", emotion_bias=f"bias_{memory_id}", timestamp=timestamp,
                       tag_list=list(tag_list), initial_strength=strength, current_strength=strength,
                       decay_rate=decay_rate, emotion_valence=valence, trauma=trauma, source="test",
                       last_touched=last_touched)


def _by_id(draft, memory_id):
    for pool in (draft.memory_active, draft.memory_repressed):
        for m in pool:
            if m.memory_id == memory_id:
                return m
    raise KeyError(memory_id)


def _active_ids(draft):
    return {m.memory_id for m in draft.memory_active}


def _repressed_ids(draft):
    return {m.memory_id for m in draft.memory_repressed}


# ---------------------------------------------------------------- decay

def test_initial_memories_decay_linearly(cfg, draft):
    initial = {m.memory_id: (m.current_strength, m.decay_rate) for m in draft.memory_active}
    for round_no in range(1, 6):
        assert ms.decay(draft, round_no, cfg) == ()
        for memory_id, (w, rate) in initial.items():
            assert _by_id(draft, memory_id).current_strength == pytest.approx(w - round_no * rate, abs=1e-12)
    zhou = cfg.params["crew_order"][0]
    first = _by_id(draft, f"init_{zhou}_AUTHORITY_MISTAKE")
    assert first.current_strength == pytest.approx(0.85 - 5 * 0.01)


def test_normal_decay_rate_for_all_crew(cfg, draft):
    mem = cfg.params["memory"]
    for cid in cfg.params["crew_order"]:
        n = cfg.params["characters"][cid]["ocean"]["neuroticism"]
        expected = mem["base_decay_per_tick"] * (1 - n * mem["ocean_n_damping"])
        assert ms.decay_rate_for(_spec([cid]), cid, cfg) == pytest.approx(expected, abs=1e-12)
        assert expected == pytest.approx(NORMAL_DECAY[cid], abs=1e-12)

    created, _ = ms.apply_create(draft, [_spec(cfg.params["crew_order"])], 1, cfg)
    assert len(created) == 6
    ms.decay(draft, 2, cfg)
    for memory_id in created:
        m = _by_id(draft, memory_id)
        assert m.decay_rate == pytest.approx(NORMAL_DECAY[m.holder], abs=1e-12)
        assert m.current_strength == pytest.approx(0.5 - NORMAL_DECAY[m.holder], abs=1e-12)


def test_new_trauma_memory_uses_trauma_decay(cfg, draft):
    trauma = cfg.params["memory"]["trauma_decay"]
    created, _ = ms.apply_create(draft, [_spec(cfg.params["crew_order"], trauma=True)], 1, cfg)
    for memory_id in created:
        m = _by_id(draft, memory_id)
        assert m.trauma is True
        assert m.decay_rate == trauma[m.holder]
    ms.decay(draft, 2, cfg)
    for memory_id in created:
        m = _by_id(draft, memory_id)
        assert m.current_strength == pytest.approx(0.5 - trauma[m.holder], abs=1e-12)


def test_active_to_repressed_drop_is_min_of_rate_and_strength(cfg, draft):
    crew = cfg.params["crew_order"]
    draft.memory_active = [_entry("weak", crew[0], 0.004, decay_rate=0.01),
                           _entry("exact", crew[1], 0.01, decay_rate=0.01),
                           _entry("strong", crew[2], 0.5, decay_rate=0.01)]
    before = {m.memory_id: m.current_strength for m in draft.memory_active}
    repressed = ms.decay(draft, 1, cfg)
    assert repressed == ("weak", "exact")
    assert _active_ids(draft) == {"strong"} and _repressed_ids(draft) == {"weak", "exact"}
    for memory_id, b in before.items():
        m = _by_id(draft, memory_id)
        assert b - m.current_strength == pytest.approx(min(m.decay_rate, b), abs=1e-12)
    assert _by_id(draft, "weak").current_strength == 0.0
    # repressed memories no longer decay
    ms.decay(draft, 2, cfg)
    assert _by_id(draft, "weak").current_strength == 0.0


def test_initial_memory_eventually_repressed(cfg, draft):
    su = cfg.params["crew_order"][2]
    datacard = f"init_{su}_HIDDEN_DATACARD"          # 0.60, decay 0.03 -> 20 rounds
    round_no = 0
    while datacard in _active_ids(draft):
        round_no += 1
        ms.decay(draft, round_no, cfg)
    assert round_no in (20, 21)
    assert _by_id(draft, datacard).current_strength == 0.0
    check_static_invariants(draft, cfg)


def test_new_memories_not_decayed_on_creation_round(cfg, draft):
    zhou = cfg.params["crew_order"][0]
    created, _ = ms.apply_create(draft, [_spec([zhou])], 3, cfg)
    ms.decay(draft, 3, cfg)
    m = _by_id(draft, created[0])
    assert m.current_strength == 0.5 and m.timestamp == 3 and m.last_touched == 3
    ms.decay(draft, 4, cfg)
    assert m.current_strength == pytest.approx(0.5 - m.decay_rate)


# ---------------------------------------------------------------- create

def test_create_entry_fields_and_ids(cfg, draft):
    zhou, lin = cfg.params["crew_order"][:2]
    draft.engine.next_memory_seq = 7
    created, touched = ms.apply_create(draft, [_spec([zhou, lin], tag="QUIET", valence=0.5)], 4, cfg)
    assert created == ("m4_7", "m4_8") and touched == created
    assert draft.engine.next_memory_seq == 9
    m = _by_id(draft, "m4_7")
    assert (m.holder, m.event_id, m.summary, m.emotion_bias) == (zhou, "QUIET", "summary", "bias")
    assert (m.initial_strength, m.current_strength, m.emotion_valence, m.trauma) == (0.5, 0.5, 0.5, False)
    assert (m.timestamp, m.last_touched, m.source, m.tag_list) == (4, 4, ms.RUNTIME_SOURCE, ["forced_rest"])
    check_static_invariants(draft, cfg)


def test_repeated_create_refreshes_to_max(cfg, draft):
    zhou = cfg.params["crew_order"][0]
    created, _ = ms.apply_create(draft, [_spec([zhou], weight=0.6)], 1, cfg)
    entry = _by_id(draft, created[0])
    ms.decay(draft, 2, cfg)
    decayed = entry.current_strength
    seq = draft.engine.next_memory_seq
    n_active = len(draft.memory_active)

    created2, touched2 = ms.apply_create(draft, [_spec([zhou], weight=0.4)], 3, cfg)
    assert created2 == () and touched2 == created
    assert entry.current_strength == decayed and entry.last_touched == 3

    ms.apply_create(draft, [_spec([zhou], weight=0.6)], 4, cfg)
    assert entry.current_strength == 0.6 and entry.last_touched == 4
    assert entry.timestamp == 1 and entry.initial_strength == 0.6
    assert draft.engine.next_memory_seq == seq and len(draft.memory_active) == n_active


def test_create_on_repressed_reactivates(cfg, draft):
    zhou = cfg.params["crew_order"][0]
    reactivation = cfg.params["memory"]["reactivation_strength"]
    draft.memory_repressed = [_entry("old", zhou, 0.0, event_id="TEST_MEM")]
    created, touched = ms.apply_create(draft, [_spec([zhou], weight=0.2)], 5, cfg)
    assert created == () and touched == ("old",)
    old = _by_id(draft, "old")
    assert "old" in _active_ids(draft) and not draft.memory_repressed
    assert old.current_strength == max(reactivation, 0.2) and old.last_touched == 5
    ms.apply_create(draft, [_spec([zhou], weight=0.9)], 6, cfg)
    assert old.current_strength == 0.9


def test_create_requires_resolved_summary(cfg, draft):
    zhou = cfg.params["crew_order"][0]
    spec = MemorySpec("X", (zhou,), 0.5, 0.0, False, "b", (), None)
    with pytest.raises(ValueError):
        ms.apply_create(draft, [spec], 1, cfg)


# ---------------------------------------------------------------- cues

def test_cue_boost_and_cap(cfg, draft):
    zhou = cfg.params["crew_order"][0]
    boost = cfg.params["memory"]["cue_boost"]
    draft.memory_active = [_entry("mid", zhou, 0.5, tag_list=["forced_rest"]),
                           _entry("high", zhou, 0.95, tag_list=["authority_order"]),
                           _entry("other_tag", zhou, 0.5, tag_list=["crop_loss"])]
    cued, reactivated = ms.apply_cues(draft, ["forced_rest", "authority_order"], [zhou], 2, cfg)
    assert cued == ("mid", "high") and reactivated == ()
    assert _by_id(draft, "mid").current_strength == pytest.approx(0.5 + boost)
    assert _by_id(draft, "high").current_strength == 1.0
    assert _by_id(draft, "other_tag").current_strength == 0.5
    assert _by_id(draft, "mid").last_touched == 2 and _by_id(draft, "other_tag").last_touched is None


def test_cue_reactivates_repressed(cfg, draft):
    lu = cfg.params["crew_order"][5]
    reactivation = cfg.params["memory"]["reactivation_strength"]
    draft.memory_repressed = [_entry("gone", lu, 0.0, tag_list=["separation_mentioned"]),
                              _entry("stays", lu, 0.0, tag_list=["crop_loss"])]
    cued, reactivated = ms.apply_cues(draft, ["separation_mentioned"], [lu], 7, cfg)
    assert reactivated == ("gone",)
    assert "gone" not in cued      # initial SEPARATION_LEVER is the active one that got cued
    gone = _by_id(draft, "gone")
    assert gone in draft.memory_active and gone.current_strength == reactivation and gone.last_touched == 7
    assert _repressed_ids(draft) == {"stays"}


def test_cue_only_affects_relevant_crew(cfg, draft):
    zhou, lin = cfg.params["crew_order"][:2]
    draft.memory_active = [_entry("zhou_m", zhou, 0.5, tag_list=["care_rejected"]),
                           _entry("lin_m", lin, 0.5, tag_list=["care_rejected"])]
    cued, _ = ms.apply_cues(draft, ["care_rejected"], [lin], 1, cfg)
    assert cued == ("lin_m",)
    assert _by_id(draft, "zhou_m").current_strength == 0.5


def test_cue_then_decay_same_round(cfg, draft):
    zhou = cfg.params["crew_order"][0]
    boost = cfg.params["memory"]["cue_boost"]
    draft.memory_active = [_entry("m", zhou, 0.5, tag_list=["forced_rest"], decay_rate=0.05)]
    ms.apply_cues(draft, ["forced_rest"], [zhou], 1, cfg)
    ms.decay(draft, 1, cfg)
    assert _by_id(draft, "m").current_strength == pytest.approx(0.5 + boost - 0.05)


def test_d1_created_memory_not_cued_by_same_bundle(cfg, draft, resolver):
    """T02: FORCED_REST_RESENTED is created at 0.6 (not 0.75); AUTHORITY_MISTAKE gets the cue."""
    zhou = cfg.params["crew_order"][0]
    boost = cfg.params["memory"]["cue_boost"]
    bundle = _bundle(resolver, "TAG_ZHOU_FORCE_REST")
    crew = ms.relevant_crew(bundle, cfg)
    assert crew == (zhou,)
    created, touched = ms.apply_create(draft, bundle.memory_create, 1, cfg)
    cued, reactivated = ms.apply_cues(draft, bundle.cues, crew, 1, cfg, skip_ids=touched)
    new = _by_id(draft, created[0])
    assert new.event_id == bundle.memory_create[0].memory_tag
    assert new.current_strength == 0.6 and new.summary == "船长强制老周停工轮休"
    assert cued == (f"init_{zhou}_AUTHORITY_MISTAKE",) and reactivated == ()
    assert _by_id(draft, cued[0]).current_strength == pytest.approx(min(1.0, 0.85 + boost))
    # without skip_ids the new memory would have been boosted too (the D1 hazard)
    other = build_initial_state(cfg)
    created2, _ = ms.apply_create(other, bundle.memory_create, 1, cfg)
    ms.apply_cues(other, bundle.cues, crew, 1, cfg)
    assert _by_id(other, created2[0]).current_strength == pytest.approx(0.6 + boost)


def test_relevant_crew_union_in_crew_order(cfg, resolver):
    order = cfg.params["crew_order"]
    bundle = _bundle(resolver, "TAG_ZHOU_CONTINUE_REPAIR")
    assert ms.relevant_crew(bundle, cfg) == (order[0], order[1], order[4])
    bundle = _bundle(resolver, "TAG_SHARED_MEAL")      # stress a_li/su/chen, affinity lin<->a_li
    assert ms.relevant_crew(bundle, cfg) == (order[1], order[2], order[3], order[4])
    assert ms.relevant_crew(EffectBundle(tag_id="TAG_X"), cfg) == ()


# ---------------------------------------------------------------- capacity

def test_capacity_evicts_weakest_non_trauma(cfg, draft):
    zhou = cfg.params["crew_order"][0]
    limit = cfg.params["memory"]["max_active_per_crew"]
    own_initial = [m for m in draft.memory_active if m.holder == zhou]   # 1 trauma memory
    extra = [_entry(f"n{i:02d}", zhou, 0.1 + i * 0.01) for i in range(limit)]
    draft.memory_active.extend(extra)
    assert len(own_initial) + len(extra) == limit + 1
    moved = ms.enforce_capacity(draft, cfg)
    assert moved == ("n00",)
    assert sum(m.holder == zhou for m in draft.memory_active) == limit
    assert all(m.memory_id in _active_ids(draft) for m in own_initial)


def test_capacity_never_evicts_trauma(tmp_path, write_params):
    cfg = load_config(write_params(tmp_path, {"memory": {"max_active_per_crew": 1}}), milestone=1)
    draft = build_initial_state(cfg)
    su, lu = cfg.params["crew_order"][2], cfg.params["crew_order"][5]
    draft.memory_active.append(_entry("normal", lu, 0.99))
    moved = ms.enforce_capacity(draft, cfg)
    # su loses its only non-trauma memory; lu still has 2 trauma memories > limit 1
    assert moved == (f"init_{su}_HIDDEN_DATACARD", "normal")
    assert sum(m.holder == lu for m in draft.memory_active) == 2
    assert all(m.trauma for m in draft.memory_active)


def test_capacity_tie_breaks_by_memory_id(tmp_path, write_params):
    cfg = load_config(write_params(tmp_path, {"memory": {"max_active_per_crew": 2}}), milestone=1)
    draft = build_initial_state(cfg)
    zhou = cfg.params["crew_order"][0]
    draft.memory_active.extend([_entry("b", zhou, 0.3), _entry("a", zhou, 0.3)])
    assert ms.enforce_capacity(draft, cfg) == ("a",)


# ---------------------------------------------------------------- read helpers

def _view_with(cfg, entries):
    state = build_initial_state(cfg)
    state.memory_active = entries
    return freeze(to_json(state))


def test_strongest_tie_breaks_by_memory_id(cfg):
    zhou = cfg.params["crew_order"][0]
    view = _view_with(cfg, [_entry("m2", zhou, 0.7, event_id="B"), _entry("m1", zhou, 0.7, event_id="A"),
                            _entry("m0", zhou, 0.2, event_id="C")])
    assert ms.strongest(view, zhou) == ("A", 0.7)


def test_emotional_underlay_threshold_and_order(cfg):
    zhou = cfg.params["crew_order"][0]
    threshold = cfg.params["memory"]["weight_threshold"]
    view = _view_with(cfg, [_entry("low", zhou, threshold - 0.01), _entry("at", zhou, threshold),
                            _entry("top", zhou, 0.95), _entry("mid", zhou, 0.8)])
    assert ms.emotional_underlay(view, zhou, cfg) == ["bias_top", "bias_mid", "bias_at"]


def test_accumulation_window(cfg):
    lin = cfg.params["crew_order"][1]
    window = cfg.params["events"]["memory_window_rounds"]
    r = 20
    view = _view_with(cfg, [
        _entry("edge", lin, 0.5, last_touched=r - window),
        _entry("outside", lin, 0.5, last_touched=r - window - 1),
        _entry("now", lin, 0.5, last_touched=r),
        _entry("positive", lin, 0.5, valence=0.5, last_touched=r),
        _entry("never", lin, 0.5, last_touched=None),
    ])
    assert ms.accumulation(view, lin, r, cfg) == 2


def test_mutators_keep_state_valid(cfg, draft, resolver):
    order = cfg.params["crew_order"]
    for round_no, tag_id in enumerate(("TAG_ZHOU_FORGIVES_LU", "TAG_MOTHERSHIP_COURSE_CHANGE",
                                       "TAG_SHARED_MEAL"), start=1):
        bundle = _bundle(resolver, tag_id)
        created, touched = ms.apply_create(draft, bundle.memory_create, round_no, cfg)
        ms.apply_cues(draft, bundle.cues, ms.relevant_crew(bundle, cfg), round_no, cfg, skip_ids=touched)
        ms.decay(draft, round_no, cfg)
        ms.enforce_capacity(draft, cfg)
        draft.round = round_no
        check_static_invariants(draft, cfg)
    assert {m.holder for m in draft.memory_active} <= set(order)
    snapshot = copy.deepcopy(to_json(draft))
    ms.strongest(freeze(snapshot), order[0])
    assert to_json(draft) == snapshot


def test_initial_memories_use_entry_values_not_runtime_rules(cfg, draft):
    """User decisions P14 / P11: initial memories keep the decay_rate written on the entry (the trauma
    table / normal formula are for runtime memories only), timestamp 0, event_id = tag and the
    emotion_valence from init_state."""
    by_tag = {m.event_id: m for m in draft.memory_active}
    for m in cfg.init_state["initial_memories"]:
        entry = by_tag[m["tag"]]
        assert entry.decay_rate == m["decay_rate"] and entry.emotion_valence == m["emotion_valence"]
        assert entry.timestamp == 0 and entry.source == "initial"
    trauma = cfg.params["memory"]["trauma_decay"]
    assert by_tag["VAULT_SEALED"].decay_rate == 0.02 != trauma["lu_ye"]
    assert by_tag["HIDDEN_DATACARD"].decay_rate == 0.03 != pytest.approx(NORMAL_DECAY["su_yan"])