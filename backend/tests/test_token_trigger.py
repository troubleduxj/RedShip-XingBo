import pytest

from redship_engine import memory_system
from redship_engine.state_store import build_initial_state, freeze, thaw, to_json


@pytest.fixture
def crew_id(cfg_m1):
    return cfg_m1.params["crew_order"][0]


def _view(cfg, crew_id, stress, strengths=(), repressed=()):
    """View where crew_id has the given stress and only the listed memories."""
    state = build_initial_state(cfg)
    template = next(m for m in state.memory_active if m.holder == crew_id)
    others = [m for m in state.memory_active if m.holder != crew_id]
    state.crew[crew_id].stress = float(stress)

    def make(i, s):
        m = type(template)(**{**template.__dict__})
        m.memory_id, m.event_id, m.current_strength = f"t{i}", f"MEM_{i}", float(s)
        m.tag_list = list(template.tag_list)
        return m
    state.memory_active = others + [make(i, s) for i, s in enumerate(strengths)]
    state.memory_repressed = [make(100 + i, s) for i, s in enumerate(repressed)]
    return freeze(to_json(state))


def test_below_both_thresholds(cfg_m1, crew_id):
    result = memory_system.token_trigger(_view(cfg_m1, crew_id, 69.9, [0.5]), crew_id, cfg_m1)
    assert result.triggered is False and result.reasons == ()


def test_stress_at_danger(cfg_m1, crew_id):
    danger = cfg_m1.params["stress"]["thresholds"]["danger"]
    result = memory_system.token_trigger(_view(cfg_m1, crew_id, danger), crew_id, cfg_m1)
    assert result.triggered is True
    assert result.reasons == (f"stress {float(danger):.4f} >= danger {danger}",)


def test_memory_at_weight_threshold(cfg_m1, crew_id):
    threshold = cfg_m1.params["memory"]["weight_threshold"]
    result = memory_system.token_trigger(_view(cfg_m1, crew_id, 0, [threshold]), crew_id, cfg_m1)
    assert result.triggered is True
    assert result.reasons == (f"memory MEM_0 {threshold:.4f} >= {threshold}",)


def test_memory_just_below_threshold(cfg_m1, crew_id):
    result = memory_system.token_trigger(_view(cfg_m1, crew_id, 0, [0.69]), crew_id, cfg_m1)
    assert result.triggered is False


def test_repressed_memory_does_not_count(cfg_m1, crew_id):
    result = memory_system.token_trigger(_view(cfg_m1, crew_id, 0, [], repressed=[0.95]), crew_id, cfg_m1)
    assert result.triggered is False


def test_reasons_content_and_order(cfg_m1, crew_id):
    view = _view(cfg_m1, crew_id, 71.2, [0.72, 0.9, 0.3, 0.8])
    result = memory_system.token_trigger(view, crew_id, cfg_m1)
    assert result.reasons == (
        "stress 71.2000 >= danger 70",
        "memory MEM_1 0.9000 >= 0.7",
        "memory MEM_3 0.8000 >= 0.7",
        "memory MEM_0 0.7200 >= 0.7",
    )
    assert result.to_json() == {"triggered": True, "reasons": list(result.reasons)}


def test_token_trigger_is_read_only(cfg_m1, crew_id):
    view = _view(cfg_m1, crew_id, 75, [0.8])
    before = thaw(view)
    memory_system.token_trigger(view, crew_id, cfg_m1)
    assert thaw(view) == before


def test_initial_state_triggers_from_memories(cfg_m1):
    view = freeze(to_json(build_initial_state(cfg_m1)))
    for cid in cfg_m1.params["crew_order"]:
        result = memory_system.token_trigger(view, cid, cfg_m1)
        assert result.triggered is True
        assert all(r.startswith("memory ") for r in result.reasons)


def test_read_helpers(cfg_m1, crew_id):
    view = _view(cfg_m1, crew_id, 0, [0.72, 0.9, 0.3])
    assert memory_system.strongest(view, crew_id) == ("MEM_1", 0.9)
    assert len(memory_system.emotional_underlay(view, crew_id, cfg_m1)) == 2
    empty = _view(cfg_m1, crew_id, 0, [])
    assert memory_system.strongest(empty, crew_id) is None
    assert memory_system.emotional_underlay(empty, crew_id, cfg_m1) == []
    assert memory_system.accumulation(view, crew_id, 1, cfg_m1) == 0   # initial memories untouched
