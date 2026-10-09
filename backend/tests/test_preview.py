"""RuleEngine.preview(): decision-time look at the next round without committing (be-m3 D1/D2)."""
import dataclasses

import pytest

from redship_engine import cli, memory_system, rule_engine, stress_model
from redship_engine.config import ConfigError, load_config
from redship_engine.state_store import StateStore, thaw

ROUNDS = 200


def _engine(cfg):
    return rule_engine.build_engine(cfg, StateStore.from_config(cfg))


def _flags(view, cfg):
    return {cid: memory_system.token_trigger(view, cid, cfg).triggered for cid in cfg.params["crew_order"]}


def test_preview_does_not_change_state(cfg_m2):
    engine = _engine(cfg_m2)
    for _ in range(5):
        engine.tick()
    before = thaw(engine.view())
    first = engine.preview()
    second = engine.preview()
    assert thaw(engine.view()) == before
    assert first.round == before["round"] + 1
    assert thaw(first.view) == thaw(second.view)
    assert first.token == second.token


def test_preview_result_is_frozen(cfg_m2):
    preview = _engine(cfg_m2).preview()
    with pytest.raises(dataclasses.FrozenInstanceError):
        preview.round = 99
    with pytest.raises(TypeError):
        preview.view["round"] = 99
    with pytest.raises(TypeError):
        preview.token[cfg_m2.params["crew_order"][0]]["edge"] = True


@pytest.fixture(scope="module")
def run200():
    """Default config, 200 rounds: [(committed token flags, preview, record)]."""
    cfg = load_config(milestone=2)
    engine = _engine(cfg)
    rows = []
    for _ in range(ROUNDS):
        committed = _flags(engine.view(), cfg)
        preview = engine.preview()
        rows.append((committed, preview, engine.tick()))
    return cfg, rows


def test_preview_matches_following_tick(run200):
    events = 0
    for _, preview, record in run200[1]:
        assert preview.round == record.round
        if record.event is None:
            assert preview.event is None and preview.options == ()
            continue
        events += 1
        assert preview.event.event_id == record.event["event_id"]
        assert preview.trigger_reason == record.event["trigger_reason"]
        assert [(o.option_id, o.enabled, o.requires_reason) for o in preview.options] == [
            (o["option_id"], o["enabled"], o["requires_reason"]) for o in record.event["options"]]
    assert events > 0


def test_preview_token_edge_matches_rule_over_long_run(run200):
    """edge = triggered(preview view) and not triggered(last committed view), every crew, every round."""
    cfg, rows = run200
    edges = continued = 0
    for committed, preview, _ in rows:
        for cid, token in preview.token.items():
            assert token["triggered"] == memory_system.token_trigger(preview.view, cid, cfg).triggered
            assert token["edge"] == (token["triggered"] and not committed[cid])
            edges += token["edge"]
            continued += token["triggered"] and committed[cid]
    assert edges > 0 and continued > 0


def test_preview_token_edge_constructed(tmp_path, write_params):
    """Low danger threshold, no memory triggers: round 1 crosses the threshold (edge), round 2 stays."""
    params = write_params(tmp_path, {"stress": {"thresholds": {"danger": 5}},
                                     "memory": {"weight_threshold": 1.0}})
    cfg = load_config(params, milestone=2)
    engine = _engine(cfg)
    first_cid = cfg.params["crew_order"][0]
    assert not any(_flags(engine.view(), cfg).values())
    p1 = engine.preview()
    assert p1.token[first_cid]["triggered"] and p1.token[first_cid]["edge"]
    assert any("stress" in r for r in p1.token[first_cid]["reasons"])
    engine.tick()
    p2 = engine.preview()
    assert p2.token[first_cid]["triggered"] and not p2.token[first_cid]["edge"]


def test_preview_requires_milestone_2(cfg_m1):
    engine = _engine(cfg_m1)
    with pytest.raises(ConfigError) as info:
        engine.preview()
    assert info.value.key_path == ("engine", "milestone")


def test_fast_forward_calls_natural_stress_once_per_round(tmp_path, monkeypatch):
    real = stress_model.natural_stress
    calls = {"n": 0}

    def counting(draft, cfg, round_no):
        calls["n"] += 1
        return real(draft, cfg, round_no)

    monkeypatch.setattr(stress_model, "natural_stress", counting)
    code = cli.main(["--fast-forward", "20", "--out-dir", str(tmp_path)])
    assert code == cli.EXIT_OK
    assert calls["n"] == 20
