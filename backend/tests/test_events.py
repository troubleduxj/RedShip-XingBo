"""events.yaml loading, condition DSL, detection and option filtering (design §9, plan step 14)."""
import copy
import math

import pytest
import yaml

from redship_engine import conditions, event_trigger, hashrng
from redship_engine.config import DEFAULT_EVENTS, ConfigError, load_config
from redship_engine.state_store import build_initial_state, freeze, thaw, to_json

ZHOU, LIN, SU, ALI, CHEN, LU = "zhou_shenxing", "lin_zhiwan", "su_yan", "a_li", "chen_mo", "lu_ye"


@pytest.fixture
def cfg(cfg_m2):
    return cfg_m2


def _events_doc():
    return yaml.safe_load(DEFAULT_EVENTS.read_text(encoding="utf-8"))


def _load_with(tmp_path, doc) -> ConfigError:
    path = tmp_path / "events.yaml"
    path.write_text(yaml.safe_dump(doc, allow_unicode=True, sort_keys=False), encoding="utf-8")
    with pytest.raises(ConfigError) as info:
        load_config(milestone=2, events_path=path)
    return info.value


# Season unit events fire once by round milestone with the top priority. The detection tests
# below are about the everyday events, so their states start with every unit already aired.
SEASON_AIRED = {"EVT_S1E01_BEACON": 0}


def _state(cfg, *, stress=None, affinity=None, round_no=10, engine=None, memories=None,
           season_aired=True):
    """State JSON dict of the initial state with overrides (stress / affinity / engine / memory)."""
    doc = to_json(build_initial_state(cfg))
    doc["round"] = round_no
    for cid, value in (stress or {}).items():
        doc["crew"][cid]["stress"] = value
    for (src, dst), value in (affinity or {}).items():
        doc["affinity"][src][dst] = value
    engine = dict(engine or {})
    fired = {**(SEASON_AIRED if season_aired else {}), **engine.pop("event_last_fired", {})}
    doc["engine"].update(engine)
    doc["engine"]["event_last_fired"] = fired
    for mid, changes in (memories or {}).items():
        entry = next(m for m in doc["memory"]["active"] if m["memory_id"] == mid)
        entry.update(changes)
    return doc


def _view(cfg, **kw):
    return freeze(_state(cfg, **kw))


def _event(cfg, event_id):
    return next(e for e in cfg.events if e.event_id == event_id)


# ---------------------------------------------------------------- loading

def test_load_counts(cfg):
    majors = [e for e in cfg.events if e.kind == "major"]
    micros = [e for e in cfg.events if e.kind == "micro"]
    assert len(cfg.events) == 15 and len(majors) == 11 and len(micros) == 4
    for e in cfg.events:
        assert 2 <= len(e.options) <= 4
        assert [o.option_id for o in e.options] == list("ABCD"[:len(e.options)])
        assert sum(o.requires is None for o in e.options) >= 2
        assert all(len(o.skeleton_text) <= 20 for o in e.options)
        assert e.location in cfg.params["world"]["room_ids"]
        assert set(e.actors) <= set(cfg.params["crew_order"])
        assert (e.trigger is None) == (e.kind == "micro")


def test_every_behavior_tag_is_referenced(cfg):
    used = {o.causal_tag for e in cfg.events for o in e.options}
    behavior = {t for t, d in cfg.tags.items() if not d.is_fallback}
    assert used == behavior


@pytest.mark.parametrize("field_name,value", [
    ("stress_delta", [{"crew": ZHOU, "cause": "forced_rest"}]),
    ("affinity_effects", []),
    ("delta", -5),
])
def test_numeric_effect_field_in_option_rejected(tmp_path, field_name, value):
    doc = _events_doc()
    doc["EVT_ENGINE_OVERLOAD"]["options"][0][field_name] = value
    err = _load_with(tmp_path, doc)
    assert err.key_path == ("EVT_ENGINE_OVERLOAD", "options", 0, field_name)


def test_numeric_field_on_event_rejected(tmp_path):
    doc = _events_doc()
    doc["EVT_ENGINE_OVERLOAD"]["stress_delta"] = 10
    assert _load_with(tmp_path, doc).key_path == ("EVT_ENGINE_OVERLOAD", "stress_delta")


def test_unknown_causal_tag_rejected(tmp_path):
    doc = _events_doc()
    doc["EVT_ENGINE_OVERLOAD"]["options"][0]["causal_tag"] = "TAG_DOES_NOT_EXIST"
    err = _load_with(tmp_path, doc)
    assert "rule 9" in err.reason
    assert err.key_path == ("EVT_ENGINE_OVERLOAD", "options", "A", "causal_tag")


def test_fallback_tag_as_option_rejected(tmp_path):
    doc = _events_doc()
    doc["EVT_ENGINE_OVERLOAD"]["options"][0]["causal_tag"] = "TAG_LLM_UNKNOWN_FALLBACK"
    assert "fallback" in _load_with(tmp_path, doc).reason


def test_dead_tag_rejected(tmp_path):
    doc = _events_doc()
    del doc["EVT_SUPPLY_SHORTFALL"]          # the only reference of TAG_SUPPLY_SALVAGE_EVA
    doc["EVT_EXTRA"] = copy.deepcopy(doc["EVT_VAULT_DEBATE"])   # keep 10 majors
    err = _load_with(tmp_path, doc)
    assert "dead tag" in err.reason and err.key_path == ("TAG_SUPPLY_SALVAGE_EVA",)


def test_bad_location_rejected(tmp_path):
    doc = _events_doc()
    doc["EVT_ENGINE_OVERLOAD"]["location"] = "reactor"
    assert _load_with(tmp_path, doc).key_path == ("EVT_ENGINE_OVERLOAD", "location")


def test_bad_actor_rejected(tmp_path):
    doc = _events_doc()
    doc["EVT_ENGINE_OVERLOAD"]["actors"] = [ZHOU, "captain"]
    assert _load_with(tmp_path, doc).key_path == ("EVT_ENGINE_OVERLOAD", "actors", 1)


def test_too_few_majors_rejected(tmp_path):
    doc = _events_doc()
    del doc["EVT_RATION_QUARREL"]
    del doc["EVT_S1E01_BEACON"]
    assert "major" in _load_with(tmp_path, doc).reason


def test_non_consecutive_option_ids_rejected(tmp_path):
    doc = _events_doc()
    doc["EVT_ENGINE_OVERLOAD"]["options"][1]["option_id"] = "C"
    doc["EVT_ENGINE_OVERLOAD"]["options"][2]["option_id"] = "B"
    assert _load_with(tmp_path, doc).key_path == ("EVT_ENGINE_OVERLOAD", "options", 1, "option_id")


def test_too_few_unconditional_options_rejected(tmp_path):
    doc = _events_doc()
    doc["EVT_VAULT_DEBATE"]["options"][1]["requires"] = {"stress": {"crew": ALI, "below": "high"}}
    assert _load_with(tmp_path, doc).key_path == ("EVT_VAULT_DEBATE", "options")


def test_micro_with_trigger_and_major_without_rejected(tmp_path):
    doc = _events_doc()
    doc["MICRO_DINNER"]["trigger"] = {"stress": {"crew": ALI, "at_least": "high"}}
    assert _load_with(tmp_path, doc).key_path == ("MICRO_DINNER", "trigger")
    doc = _events_doc()
    doc["EVT_ROUTE_DOUBT"]["trigger"] = None
    assert _load_with(tmp_path, doc).key_path == ("EVT_ROUTE_DOUBT", "trigger")


@pytest.mark.parametrize("trigger,path", [
    ({"stress": {"crew": ZHOU, "at_least": "panic"}}, ("stress", "at_least")),
    ({"stress": {"crew": "captain", "at_least": "danger"}}, ("stress", "crew")),
    ({"affinity": {"source": ZHOU, "target": LIN, "below": "love"}}, ("affinity", "below")),
    ({"any": [{"memory_accumulation": {"crew": "nobody"}}]}, ("any", 0, "memory_accumulation", "crew")),
])
def test_bad_condition_names_rejected(tmp_path, trigger, path):
    doc = _events_doc()
    doc["EVT_ROUTE_DOUBT"]["trigger"] = trigger
    assert _load_with(tmp_path, doc).key_path == ("EVT_ROUTE_DOUBT", "trigger", *path)


def test_numeric_threshold_in_condition_rejected(tmp_path):
    doc = _events_doc()
    doc["EVT_ROUTE_DOUBT"]["trigger"] = {"stress": {"crew": SU, "at_least": 70}}
    _load_with(tmp_path, doc)


def test_two_keys_in_condition_node_rejected(tmp_path):
    doc = _events_doc()
    doc["EVT_ROUTE_DOUBT"]["trigger"] = {"stress": {"crew": SU, "at_least": "danger"},
                                         "memory_accumulation": {"crew": SU}}
    _load_with(tmp_path, doc)


def test_skeleton_text_too_long_rejected(tmp_path):
    doc = _events_doc()
    doc["EVT_ROUTE_DOUBT"]["options"][0]["skeleton_text"] = "长" * 21
    _load_with(tmp_path, doc)


# ---------------------------------------------------------------- DSL nodes

def _eval(cfg, node, view, round_no=10):
    return conditions.evaluate(freeze(node), view, cfg, round_no)


def test_stress_at_least_and_below(cfg):
    node = {"stress": {"crew": ZHOU, "at_least": "danger"}}
    ok, reason = _eval(cfg, node, _view(cfg, stress={ZHOU: 70.0}))
    assert ok and reason == "stress zhou_shenxing 70.0000 >= danger 70"
    assert not _eval(cfg, node, _view(cfg, stress={ZHOU: 69.99}))[0]
    below = {"stress": {"crew": LIN, "below": "high"}}
    assert _eval(cfg, below, _view(cfg, stress={LIN: 59.9}))[0]
    assert not _eval(cfg, below, _view(cfg, stress={LIN: 60.0}))[0]


def test_stress_refs_cover_bands_and_thresholds(cfg):
    refs = conditions.stress_refs(cfg.params)
    assert set(refs) == set(cfg.params["stress"]["bands"]) | set(cfg.params["stress"]["thresholds"])


def test_affinity_node(cfg):
    node = {"affinity": {"source": ZHOU, "target": LIN, "at_least": "calm"}}
    calm = cfg.params["affinity"]["moods"]["calm"]
    assert _eval(cfg, node, _view(cfg, affinity={(ZHOU, LIN): calm}))[0]
    ok, reason = _eval(cfg, node, _view(cfg, affinity={(ZHOU, LIN): calm - 0.1}))
    assert not ok and "zhou_shenxing->lin_zhiwan" in reason
    below = {"affinity": {"source": ALI, "target": CHEN, "below": "calm"}}
    assert _eval(cfg, below, _view(cfg, affinity={(ALI, CHEN): calm - 0.1}))[0]
    assert not _eval(cfg, below, _view(cfg, affinity={(ALI, CHEN): calm}))[0]


def test_affinity_shift_window(cfg):
    threshold = cfg.params["events"]["affinity_shift_threshold"]
    node = {"affinity_shift": {"pair": [ALI, CHEN]}}
    key = conditions.pair_key(CHEN, ALI)            # reverse direction also counts
    half = threshold / 2
    hit = _view(cfg, engine={"affinity_window": [{key: -half}, {}, {key: -half}]})
    assert _eval(cfg, node, hit)[0]
    miss = _view(cfg, engine={"affinity_window": [{key: -half}, {key: half * 0.5}]})
    assert not _eval(cfg, node, miss)[0]
    other_pair = _view(cfg, engine={"affinity_window": [{conditions.pair_key(ZHOU, LIN): -threshold}]})
    assert not _eval(cfg, node, other_pair)[0]


def test_memory_active_threshold(cfg):
    threshold = cfg.params["memory"]["weight_threshold"]
    node = {"memory_active": {"crew": ZHOU, "memory_tag": "AUTHORITY_MISTAKE"}}
    mid = "init_zhou_shenxing_AUTHORITY_MISTAKE"
    assert _eval(cfg, node, _view(cfg, memories={mid: {"current_strength": threshold}}))[0]
    assert not _eval(cfg, node, _view(cfg, memories={mid: {"current_strength": threshold - 0.01}}))[0]
    other = {"memory_active": {"crew": LIN, "memory_tag": "AUTHORITY_MISTAKE"}}
    assert not _eval(cfg, other, _view(cfg))[0]


def test_memory_accumulation(cfg):
    window = cfg.params["events"]["memory_window_rounds"]
    node = {"memory_accumulation": {"crew": LU}}
    round_no = 20
    touched = {"init_lu_ye_SEPARATION_LEVER": {"last_touched": round_no - window},
               "init_lu_ye_VAULT_SEALED": {"last_touched": round_no - 1}}
    assert _eval(cfg, node, _view(cfg, memories=touched), round_no)[0]
    stale = dict(touched, init_lu_ye_VAULT_SEALED={"last_touched": round_no - window - 1})
    assert not _eval(cfg, node, _view(cfg, memories=stale), round_no)[0]
    assert not _eval(cfg, node, _view(cfg), round_no)[0]      # initial memories never touched


def test_all_any_not(cfg):
    hi = {"stress": {"crew": ZHOU, "at_least": "high"}}
    el = {"stress": {"crew": CHEN, "at_least": "elevated"}}
    both = _view(cfg, stress={ZHOU: 65.0, CHEN: 35.0})
    one = _view(cfg, stress={ZHOU: 65.0, CHEN: 5.0})
    none = _view(cfg)
    assert _eval(cfg, {"all": [hi, el]}, both)[0]
    assert not _eval(cfg, {"all": [hi, el]}, one)[0]
    assert _eval(cfg, {"any": [hi, el]}, one)[0]
    assert not _eval(cfg, {"any": [hi, el]}, none)[0]
    ok, reason = _eval(cfg, {"not": hi}, none)
    assert ok and reason.startswith("not (")
    assert not _eval(cfg, {"not": hi}, both)[0]


def test_evaluate_does_not_change_view(cfg):
    view = _view(cfg, stress={ZHOU: 75.0})
    before = copy.deepcopy(_state(cfg, stress={ZHOU: 75.0}))
    for e in cfg.events:
        if e.trigger is not None:
            conditions.evaluate(e.trigger, view, cfg, 10)
    assert thaw(view) == before


# ---------------------------------------------------------------- detection

def test_threshold_event_detected(cfg):
    det = event_trigger.detect(_view(cfg, stress={ZHOU: 75.0}), cfg, 10)
    assert det.event.event_id == "EVT_ENGINE_OVERLOAD"
    assert det.trigger_reason == "stress zhou_shenxing 75.0000 >= high 60"
    assert det.suppressed == () and det.warnings == ()


def test_cooldown_blocks_event(cfg):
    cooldown = cfg.params["events"]["cooldown_rounds"]["major"]
    round_no = 20
    cooling = _view(cfg, stress={ZHOU: 75.0},
                    engine={"event_last_fired": {"EVT_ENGINE_OVERLOAD": round_no - cooldown + 1}})
    assert event_trigger.detect(cooling, cfg, round_no).event is None
    ready = _view(cfg, stress={ZHOU: 75.0},
                  engine={"event_last_fired": {"EVT_ENGINE_OVERLOAD": round_no - cooldown}})
    assert event_trigger.detect(ready, cfg, round_no).event.event_id == "EVT_ENGINE_OVERLOAD"


# Weakened trauma memories keep EVT_MOTHERSHIP_SIGNAL's memory_active branches out of merge tests.
FADED = {"init_su_yan_ROUTE_GUILT": {"current_strength": 0.5},
         "init_lu_ye_SEPARATION_LEVER": {"current_strength": 0.5}}


def test_mothership_signal_on_high_stress_and_vivid_guilt(cfg):
    det = event_trigger.detect(_view(cfg, stress={SU: 65.0}), cfg, 10)
    assert det.event.event_id == "EVT_MOTHERSHIP_SIGNAL"
    assert "ROUTE_GUILT" in det.trigger_reason
    assert event_trigger.detect(_view(cfg, stress={SU: 65.0}, memories=FADED), cfg, 10).event is None


def test_priority_merge_and_suppressed(cfg):
    det = event_trigger.detect(_view(cfg, stress={ZHOU: 75.0, SU: 75.0}, memories=FADED), cfg, 10)
    assert det.event.event_id == "EVT_ENGINE_OVERLOAD"           # priority 90 > 70
    assert [s["event_id"] for s in det.suppressed] == ["EVT_ROUTE_DOUBT"]
    assert "EVT_ENGINE_OVERLOAD" in det.suppressed[0]["reason"]


def test_same_priority_merges_by_event_id(cfg):
    # LIN_BURNOUT and SEPARATION_SHADOW are both priority 80.
    det = event_trigger.detect(_view(cfg, stress={LIN: 75.0, LU: 75.0}, memories=FADED), cfg, 10)
    assert det.event.event_id == "EVT_LIN_BURNOUT"
    assert [s["event_id"] for s in det.suppressed] == ["EVT_SEPARATION_SHADOW"]


def test_micro_after_max_quiet_rounds(cfg):
    max_quiet = cfg.params["events"]["max_quiet_rounds"]
    assert event_trigger.detect(_view(cfg, engine={"rounds_since_event": max_quiet - 1}), cfg, 4).event is None
    det = event_trigger.detect(_view(cfg, engine={"rounds_since_event": max_quiet}), cfg, 4)
    assert det.event is not None and det.event.kind == "micro"


def test_micro_draw_is_deterministic_hashrng(cfg):
    max_quiet = cfg.params["events"]["max_quiet_rounds"]
    view = _view(cfg, engine={"rounds_since_event": max_quiet})
    pool = sorted(e.event_id for e in cfg.events if e.kind == "micro")
    for round_no in range(4, 30):
        first = event_trigger.detect(view, cfg, round_no).event.event_id
        assert event_trigger.detect(view, cfg, round_no).event.event_id == first
        u = hashrng.u(cfg.seed, round_no, "micro")
        assert first == pool[math.floor(u * len(pool))]


def test_micro_skips_cooling_and_warns_when_all_cool(cfg):
    max_quiet = cfg.params["events"]["max_quiet_rounds"]
    round_no = 10
    micros = sorted(e.event_id for e in cfg.events if e.kind == "micro")
    some = {eid: round_no - 1 for eid in micros[:-1]}
    det = event_trigger.detect(_view(cfg, engine={"rounds_since_event": max_quiet,
                                                  "event_last_fired": some}), cfg, round_no)
    assert det.event.event_id == micros[-1]
    every = {eid: round_no - 1 for eid in micros}
    det = event_trigger.detect(_view(cfg, engine={"rounds_since_event": max_quiet,
                                                  "event_last_fired": every}), cfg, round_no)
    assert det.event is None and len(det.warnings) == 1


def test_starvation_debt_raises_effective_priority(cfg):
    """be-m12b A1: each merge adds events.starvation_priority_boost to the loser's priority."""
    boost = cfg.params["events"]["starvation_priority_boost"]
    assert boost > 0
    hi, lo = _event(cfg, "EVT_ENGINE_OVERLOAD"), _event(cfg, "EVT_ROUTE_DOUBT")
    stress = {ZHOU: 75.0, SU: 75.0}
    need = math.floor((hi.priority - lo.priority) / boost) + 1      # smallest debt that wins outright
    still_loses = _view(cfg, stress=stress, memories=FADED,
                        engine={"event_suppressed": {lo.event_id: need - 1}})
    assert event_trigger.detect(still_loses, cfg, 10).event.event_id == hi.event_id
    wins = _view(cfg, stress=stress, memories=FADED, engine={"event_suppressed": {lo.event_id: need}})
    det = event_trigger.detect(wins, cfg, 10)
    assert det.event.event_id == lo.event_id
    assert "effective priority" in det.trigger_reason
    assert [s["event_id"] for s in det.suppressed] == [hi.event_id]
    assert event_trigger.effective_priority(lo, wins, cfg) == lo.priority + boost * need


def test_starvation_debt_bookkeeping_in_tick(cfg_m2_season_off):
    """S9: merged-away candidates gain one debt; the fired event's debt is cleared."""
    cfg = cfg_m2_season_off
    from redship_engine import rule_engine
    from redship_engine.state_store import StateStore
    engine = rule_engine.build_engine(cfg, StateStore.from_config(cfg))
    saw_debt = saw_clear = False
    for _ in range(80):
        before = thaw(engine.view())["engine"]["event_suppressed"]
        record = engine.tick()
        after = thaw(engine.view())["engine"]["event_suppressed"]
        merged = [s["event_id"] for s in record.suppressed_events]
        for eid in merged:
            assert after[eid] == before.get(eid, 0) + 1
            saw_debt = True
        if record.event is not None:
            assert record.event["event_id"] not in after
            saw_clear |= record.event["event_id"] in before
        for eid, n in before.items():
            if eid not in merged and (record.event is None or record.event["event_id"] != eid):
                assert after[eid] == n
    assert saw_debt and saw_clear


@pytest.mark.parametrize("where", ["trigger", "requires"])
def test_misspelled_memory_tag_rejected_at_load(tmp_path, where):
    """be-m12b A2: memory_active.memory_tag must be an initial memory tag or a memory_create tag."""
    doc = _events_doc()
    node = {"memory_active": {"crew": SU, "memory_tag": "ROUTE_GILT"}}      # typo of ROUTE_GUILT
    if where == "trigger":
        doc["EVT_ROUTE_DOUBT"]["trigger"] = {"any": [doc["EVT_ROUTE_DOUBT"]["trigger"], node]}
        expected = ("EVT_ROUTE_DOUBT", "trigger", "any", 1, "memory_active", "memory_tag")
    else:
        doc["EVT_ROUTE_DOUBT"]["options"][3]["requires"] = {"not": node}
        expected = ("EVT_ROUTE_DOUBT", "options", 3, "requires", "not", "memory_active", "memory_tag")
    err = _load_with(tmp_path, doc)
    assert "ROUTE_GILT" in err.reason and err.key_path == expected


@pytest.mark.parametrize("memory_tag", ["ROUTE_GUILT", "GUILT_SHARED"])   # initial / memory_create
def test_known_memory_tags_load(tmp_path, memory_tag):
    doc = _events_doc()
    node = {"memory_active": {"crew": SU, "memory_tag": memory_tag}}
    doc["EVT_ROUTE_DOUBT"]["trigger"] = {"any": [doc["EVT_ROUTE_DOUBT"]["trigger"], node]}
    path = tmp_path / "events.yaml"
    path.write_text(yaml.safe_dump(doc, allow_unicode=True, sort_keys=False), encoding="utf-8")
    load_config(milestone=2, events_path=path)


def test_major_beats_micro(cfg):
    max_quiet = cfg.params["events"]["max_quiet_rounds"]
    det = event_trigger.detect(_view(cfg, stress={ZHOU: 75.0}, engine={"rounds_since_event": max_quiet}),
                               cfg, 10)
    assert det.event.event_id == "EVT_ENGINE_OVERLOAD"


# ---------------------------------------------------------------- options

def _option(options, option_id):
    return next(o for o in options if o.option_id == option_id)


def test_engine_overload_d_requires_affinity(cfg):
    event = _event(cfg, "EVT_ENGINE_OVERLOAD")
    calm = cfg.params["affinity"]["moods"]["calm"]
    locked = event_trigger.build_options(event, _view(cfg, affinity={(ZHOU, LIN): calm - 0.1}), cfg, 10)
    d = _option(locked, "D")
    assert d.enabled is False and "zhou_shenxing->lin_zhiwan" in d.requires_reason
    assert all(o.enabled for o in locked if o.option_id != "D")
    unlocked = event_trigger.build_options(event, _view(cfg, affinity={(ZHOU, LIN): calm}), cfg, 10)
    assert _option(unlocked, "D").enabled is True and _option(unlocked, "D").requires_reason is None


def test_route_doubt_d_toggles_on_lin_stress(cfg):
    event = _event(cfg, "EVT_ROUTE_DOUBT")
    high = cfg.params["stress"]["bands"]["high"]
    ok = event_trigger.build_options(event, _view(cfg, stress={LIN: high - 0.1}), cfg, 10)
    assert _option(ok, "D").enabled is True
    blocked = event_trigger.build_options(event, _view(cfg, stress={LIN: high}), cfg, 10)
    assert _option(blocked, "D").enabled is False
    assert _option(blocked, "D").requires_reason == "stress lin_zhiwan 60.0000 >= high 60"


def test_options_carry_event_data(cfg):
    event = _event(cfg, "MICRO_DINNER")
    options = event_trigger.build_options(event, _view(cfg), cfg, 10)
    assert [(o.option_id, o.causal_tag, o.skeleton_text) for o in options] == \
        [(o.option_id, o.causal_tag, o.skeleton_text) for o in event.options]
    assert all(o.enabled and o.requires_reason is None for o in options)


# ---------------------------------------------------------------- season units (docs/04第一季大纲.md)

BEACON = "EVT_S1E01_BEACON"


def test_round_node_uses_named_milestone(cfg):
    at = cfg.params["events"]["season_milestones"]["s1_e01_beacon"]
    node = {"round": {"at_least": "s1_e01_beacon"}}
    assert conditions.evaluate(node, _view(cfg), cfg, at - 1) == \
        (False, f"round {at - 1} < s1_e01_beacon {at}")
    assert conditions.evaluate(node, _view(cfg), cfg, at) == (True, f"round {at} >= s1_e01_beacon {at}")


def test_event_fired_node(cfg):
    node = {"event_fired": {"event": BEACON}}
    assert conditions.evaluate(node, _view(cfg, season_aired=False), cfg, 10) == \
        (False, f"event_fired {BEACON} never")
    fired = _view(cfg, season_aired=False, engine={"event_last_fired": {BEACON: 6}})
    assert conditions.evaluate(node, fired, cfg, 10) == (True, f"event_fired {BEACON} round 6")


def test_unknown_milestone_rejected(tmp_path):
    doc = _events_doc()
    doc[BEACON]["trigger"]["all"][0] = {"round": {"at_least": "s9_nope"}}
    err = _load_with(tmp_path, doc)
    assert "s9_nope" in err.reason and err.key_path == (BEACON, "trigger", "all", 0, "round", "at_least")


def test_unknown_event_fired_rejected(tmp_path):
    doc = _events_doc()
    doc[BEACON]["trigger"]["all"][1] = {"not": {"event_fired": {"event": "EVT_NOPE"}}}
    err = _load_with(tmp_path, doc)
    assert "EVT_NOPE" in err.reason
    assert err.key_path == (BEACON, "trigger", "all", 1, "not", "event_fired", "event")


def test_beacon_airs_at_milestone_and_only_once(cfg):
    at = cfg.params["events"]["season_milestones"]["s1_e01_beacon"]
    def fired_id(view, round_no):
        event = event_trigger.detect(view, cfg, round_no).event
        return event and event.event_id

    fresh = _view(cfg, season_aired=False, round_no=at)
    assert fired_id(fresh, at - 1) != BEACON
    det = event_trigger.detect(fresh, cfg, at)
    assert det.event.event_id == BEACON
    assert det.trigger_reason == f"round {at} >= s1_e01_beacon {at} and not (event_fired {BEACON} never)"
    # 50 rounds later it still does not come back (one-shot, not a cooldown)
    aired = _view(cfg, season_aired=False, engine={"event_last_fired": {BEACON: at}})
    assert all(fired_id(aired, r) != BEACON for r in range(at + 1, at + 50))


def test_beacon_outranks_everyday_majors(cfg):
    at = cfg.params["events"]["season_milestones"]["s1_e01_beacon"]
    busy = _view(cfg, season_aired=False, stress={ZHOU: 75.0})
    det = event_trigger.detect(busy, cfg, at)
    assert det.event.event_id == BEACON
    assert [s["event_id"] for s in det.suppressed] == ["EVT_ENGINE_OVERLOAD"]


def test_beacon_options_all_open(cfg):
    options = event_trigger.build_options(_event(cfg, BEACON), _view(cfg, season_aired=False), cfg, 6)
    assert [o.option_id for o in options] == ["A", "B", "C", "D"]
    assert all(o.enabled for o in options)
    assert [o.causal_tag for o in options] == [
        "TAG_S1E01_BOOST_RECEIVER", "TAG_S1E01_LOG_ONLY", "TAG_S1E01_XIN_DECODE", "TAG_S1E01_LU_SEAL_SIGNAL"]
