import pytest

from redship_engine import rule_engine
from redship_engine.config import ConfigError
from redship_engine.state_store import StateStore, thaw

ROUNDS = 20


@pytest.fixture
def engine(cfg_m1):
    return rule_engine.build_engine(cfg_m1, StateStore.from_config(cfg_m1))


def _closed_form(cfg, view0, cid, n):
    dyn = cfg.params["stress_dynamics"]
    a = (dyn["work_inc"][cid] + dyn["latent_tension_factor"] * view0["crew"][cid]["latent_tension"]
         - dyn["base_decay_per_tick"])
    r = dyn["recovery_ratio"]
    return (a / r) * (1 - (1 - r) ** n)


def test_stress_follows_closed_form(engine, cfg_m1):
    view0 = engine.view()
    for n in range(1, ROUNDS + 1):
        record = engine.tick()
        view = engine.view()
        assert record.round == view["round"] == n
        for cid in cfg_m1.params["crew_order"]:
            expected = _closed_form(cfg_m1, view0, cid, n)
            assert abs(view["crew"][cid]["stress"] - expected) < 1e-9, (cid, n)
            assert abs(record.crew[cid]["stress"] - expected) < 1e-9


def test_round_20_zhou_matches_design(engine, cfg_m1):
    for _ in range(ROUNDS):
        engine.tick()
    zhou = cfg_m1.params["crew_order"][0]
    assert round(engine.view()["crew"][zhou]["stress"], 2) == 59.16   # be-m12b tuning: work_inc.zhou 4.0 -> 3.5 (design value was 65.07)


def test_static_parts_unchanged(engine):
    view0 = thaw(engine.view())
    static_keys = ("hull", "affinity", "captain_projection", "memory")
    for _ in range(ROUNDS):
        engine.tick()
        view = thaw(engine.view())
        for key in static_keys:
            assert view[key] == view0[key], key
        for cid, crew in view["crew"].items():
            for field_name in ("ocean", "latent_tension", "latent_tension_floor", "room_id", "activity_intent"):
                assert crew[field_name] == view0["crew"][cid][field_name], (cid, field_name)
        assert view["engine"]["rounds_since_event"] == view0["engine"]["rounds_since_event"]
        assert view["engine"]["event_last_fired"] == {}
        assert view["engine"]["next_memory_seq"] == view0["engine"]["next_memory_seq"]


def test_m1_record_fields(engine, cfg_m1):
    record = engine.tick()
    data = record.to_json()
    assert list(data) == ["round", "milestone", "crew", "event", "suppressed_events", "effects",
                          "previous_round_context", "warnings"]
    assert data["milestone"] == 1 and data["event"] is None
    assert data["suppressed_events"] == [] and data["warnings"] == []
    assert all(v == [] for v in data["effects"].values())
    assert set(data["effects"]) == {"stress", "affinity", "memory_created", "memory_cued",
                                    "memory_repressed", "memory_reactivated"}
    template = cfg_m1.params["context_templates"]["quiet_summary"]
    assert data["previous_round_context"] == {
        "last_narrative_summary": template.format(round=1), "last_decision": "",
        "last_affinity_change": {}}
    zhou = cfg_m1.params["crew_order"][0]
    crew = data["crew"][zhou]
    assert list(crew) == ["stress", "latent_tension", "room_id", "activity_intent", "strongest_memory",
                          "emotional_underlay", "token_trigger"]
    assert crew["strongest_memory"] == {"event_id": "AUTHORITY_MISTAKE", "strength": 0.85}
    assert crew["emotional_underlay"] == ["不信任外行干预、抵触强制停工指令"]
    assert crew["token_trigger"]["triggered"] is True


def test_build_engine_claims_writer(cfg_m1):
    store = StateStore.from_config(cfg_m1)
    rule_engine.build_engine(cfg_m1, store)
    from redship_engine.state_store import WriterAlreadyIssued
    with pytest.raises(WriterAlreadyIssued):
        rule_engine.build_engine(cfg_m1, store)


def test_unsupported_milestone_is_config_error(cfg_m1):
    import dataclasses
    unsupported = max(rule_engine.SUPPORTED_MILESTONES) + 1
    cfg2 = dataclasses.replace(cfg_m1, milestone=unsupported)
    with pytest.raises(ConfigError):
        rule_engine.build_engine(cfg2, StateStore.from_config(cfg_m1))
