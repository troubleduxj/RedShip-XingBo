"""be-m2p R10: affinity regression toward init_state (S7r) and the derived token_trigger.edge."""
import json

import pytest

from redship_engine import conditions, memory_system, rule_engine
from redship_engine.config import ConfigError, load_config
from redship_engine.state_store import StateStore, TickRolledBack, build_initial_state, thaw
from tests.conftest import DELETE

ROUNDS = 60


def _engine(cfg):
    return rule_engine.build_engine(cfg, StateStore.from_config(cfg))


def _cfg(tmp_path, write_params, milestone=2, seed=None, **affinity):
    path = write_params(tmp_path, {"affinity": affinity}) if affinity else None
    return load_config(path, milestone=milestone, seed=seed)


def _run(engine, rounds=ROUNDS):
    views, records = [thaw(engine.view())], []
    for _ in range(rounds):
        records.append(engine.tick())
        views.append(thaw(engine.view()))
    return views, records


# ---------------------------------------------------------------- formula

@pytest.mark.parametrize("rate", [0.01, 0.015, 0.2])
def test_regression_formula_all_pairs(tmp_path, write_params, rate):
    cfg = _cfg(tmp_path, write_params, regression_rate=rate, regression_scope="all")
    engine = _engine(cfg)
    state = build_initial_state(cfg)
    state.affinity["lin_zhiwan"]["a_li"] = 90.0        # initial 62
    state.affinity["a_li"]["chen_mo"] = 10.0           # initial 50
    changes = engine._regress_affinity(state, written={("lin_zhiwan", "a_li")})
    assert state.affinity["lin_zhiwan"]["a_li"] == pytest.approx(90.0 + (62 - 90.0) * rate)
    assert state.affinity["a_li"]["chen_mo"] == pytest.approx(10.0 + (50 - 10.0) * rate)
    # pairs already at their initial value do not move and are not logged
    assert [(c["source"], c["target"]) for c in changes] == [("lin_zhiwan", "a_li"), ("a_li", "chen_mo")]
    init = cfg.init_state["affinity"]
    for src, row in state.affinity.items():
        for dst, value in row.items():
            if (src, dst) not in {("lin_zhiwan", "a_li"), ("a_li", "chen_mo")}:
                assert value == init[src][dst]


def test_unwritten_scope_skips_pairs_written_this_round(tmp_path, write_params):
    cfg = _cfg(tmp_path, write_params, regression_rate=0.1, regression_scope="unwritten")
    engine = _engine(cfg)
    state = build_initial_state(cfg)
    state.affinity["lin_zhiwan"]["a_li"] = 90.0
    state.affinity["a_li"]["chen_mo"] = 10.0
    changes = engine._regress_affinity(state, written={("lin_zhiwan", "a_li")})
    assert state.affinity["lin_zhiwan"]["a_li"] == 90.0
    assert state.affinity["a_li"]["chen_mo"] == pytest.approx(14.0)
    assert [(c["source"], c["target"]) for c in changes] == [("a_li", "chen_mo")]


def test_rate_zero_never_regresses(tmp_path, write_params):
    cfg = _cfg(tmp_path, write_params, regression_rate=0)
    views, records = _run(_engine(cfg))
    assert all(r.effects["affinity_regression"] == [] for r in records)
    for prev, view, record in zip(views, views[1:], records):
        tag_after = {(a["source"], a["target"]): a["after"] for a in record.effects["affinity"]}
        for src, row in view["affinity"].items():
            for dst, value in row.items():
                assert value == tag_after.get((src, dst), prev["affinity"][src][dst])


def test_tick_applies_regression_after_tag_effects(tmp_path, write_params):
    """Every pair, every round: value = regress(tag result or previous value), default scope."""
    cfg = load_config(milestone=2)
    rate = cfg.params["affinity"]["regression_rate"]
    assert rate > 0 and cfg.params["affinity"]["regression_scope"] == "all"
    init = cfg.init_state["affinity"]
    views, records = _run(_engine(cfg))
    regressed = 0
    for prev, view, record in zip(views, views[1:], records):
        tag_after = {(a["source"], a["target"]): a["after"] for a in record.effects["affinity"]}
        logged = {(c["source"], c["target"]): c for c in record.effects["affinity_regression"]}
        for src, row in view["affinity"].items():
            for dst, value in row.items():
                base = tag_after.get((src, dst), prev["affinity"][src][dst])
                assert value == pytest.approx(base + (init[src][dst] - base) * rate, abs=1e-12)
                if (src, dst) in logged:
                    assert logged[(src, dst)]["before"] == base and logged[(src, dst)]["after"] == value
                    regressed += 1
                else:
                    assert value == base
    assert regressed > 0


def test_regression_is_not_counted_in_affinity_window(tmp_path, write_params):
    """affinity_window / last_affinity_change stay tag-driven, so affinity_shift keeps its meaning."""
    cfg = load_config(milestone=2)
    views, records = _run(_engine(cfg))
    for view, record in zip(views[1:], records):
        tag_changes = {conditions.pair_key(a["source"], a["target"]): a["after"] - a["before"]
                       for a in record.effects["affinity"] if a["after"] != a["before"]}
        assert view["engine"]["affinity_window"][-1] == tag_changes
        if record.event is not None:
            assert view["engine"]["previous_round_context"]["last_affinity_change"] == tag_changes


def test_captain_projection_does_not_regress(tmp_path, write_params, write_init_state):
    """Even with a projection value != 50 and a large rate the projection never moves."""
    init_path = write_init_state(tmp_path, {"captain_projection": {"from_captain": {"lu_ye": 70}}})
    params_path = write_params(tmp_path, {"affinity": {"regression_rate": 0.5}})
    cfg = load_config(params_path, init_path, milestone=2)
    views, records = _run(_engine(cfg))
    for view in views:
        assert view["captain_projection"] == thaw(cfg.init_state["captain_projection"])
    crew = set(cfg.params["crew_order"])
    for record in records:
        for c in record.effects["affinity_regression"]:
            assert c["source"] in crew and c["target"] in crew


def test_regression_failure_rolls_back(cfg_m2, monkeypatch):
    engine = _engine(cfg_m2)
    for _ in range(10):
        engine.tick()
    before = thaw(engine.view())

    def boom(self, draft, written):
        draft.affinity["a_li"]["chen_mo"] = 0.0      # partial write must not survive
        raise RuntimeError("injected failure")
    monkeypatch.setattr(rule_engine.RuleEngine, "_regress_affinity", boom)
    with pytest.raises(TickRolledBack):
        engine.tick()
    assert thaw(engine.view()) == before


# ---------------------------------------------------------------- M1

def test_m1_affinity_static_and_no_regression(tmp_path, write_params):
    cfg = _cfg(tmp_path, write_params, milestone=1, regression_rate=0.5)
    views, records = _run(_engine(cfg), rounds=20)
    for view in views:
        assert view["affinity"] == thaw(cfg.init_state["affinity"])
    for record in records:
        data = record.to_json()
        assert "affinity_regression" not in data["effects"]
        for crew in data["crew"].values():
            assert "edge" not in crew["token_trigger"]


def test_m1_output_independent_of_regression_params(tmp_path, write_params):
    (tmp_path / "a").mkdir()
    (tmp_path / "b").mkdir()
    a = _run(_engine(_cfg(tmp_path / "a", write_params, milestone=1, regression_rate=0)), rounds=20)
    b = _run(_engine(_cfg(tmp_path / "b", write_params, milestone=1, regression_rate=0.5,
                          regression_scope="unwritten")), rounds=20)
    assert a[0] == b[0]
    assert [r.to_json() for r in a[1]] == [r.to_json() for r in b[1]]


# ---------------------------------------------------------------- reproducibility

def test_fixed_seed_reproducible_with_regression(tmp_path, write_params):
    def run():
        cfg = _cfg(tmp_path, write_params, seed=7, regression_rate=0.02)
        views, records = _run(_engine(cfg))
        return views, [json.dumps(r.to_json(), ensure_ascii=False) for r in records]
    assert run() == run()


# ---------------------------------------------------------------- schema

@pytest.mark.parametrize("affinity, key_path", [
    ({"regression_rate": -0.01}, ("affinity", "regression_rate")),
    ({"regression_rate": 1.5}, ("affinity", "regression_rate")),
    ({"regression_rate": "0.01"}, ("affinity", "regression_rate")),
    ({"regression_rate": DELETE}, ("affinity", "regression_rate")),
    ({"regression_scope": "some"}, ("affinity", "regression_scope")),
    ({"regression_scope": DELETE}, ("affinity", "regression_scope")),
])
def test_regression_params_schema(tmp_path, write_params, affinity, key_path):
    path = write_params(tmp_path, {"affinity": affinity})
    with pytest.raises(ConfigError) as info:
        load_config(path)
    assert info.value.key_path == key_path, info.value


@pytest.mark.parametrize("rate", [0, 1])
def test_regression_rate_bounds_are_inclusive(tmp_path, write_params, rate):
    assert load_config(write_params(tmp_path, {"affinity": {"regression_rate": rate}})).params[
        "affinity"]["regression_rate"] == rate


# ---------------------------------------------------------------- token_trigger.edge

def test_token_edge_marks_false_to_true_rounds_only(cfg_m2):
    engine = _engine(cfg_m2)
    prev_view = engine.view()
    edges = 0
    for _ in range(200):
        record = engine.tick()
        for cid in cfg_m2.params["crew_order"]:
            token = record.crew[cid]["token_trigger"]
            was = memory_system.token_trigger(prev_view, cid, cfg_m2).triggered
            assert list(token) == ["triggered", "reasons", "edge"]
            assert token["edge"] == (token["triggered"] and not was)
            edges += token["edge"]
        prev_view = engine.view()
    assert edges > 0


def test_token_edge_round_one_uses_round_zero_state(cfg_m2):
    """All six crew are triggered at round 0 (a memory >= 0.7), so round 1 is no onset for anyone,
    even for those still triggered in round 1."""
    engine = _engine(cfg_m2)
    assert all(memory_system.token_trigger(engine.view(), cid, cfg_m2).triggered
               for cid in cfg_m2.params["crew_order"])
    record = engine.tick()
    assert any(c["token_trigger"]["triggered"] for c in record.crew.values())
    assert not any(c["token_trigger"]["edge"] for c in record.crew.values())
