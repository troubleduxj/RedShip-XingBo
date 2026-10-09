import dataclasses
import json

import pytest

from redship_engine.config import ConfigError
from redship_engine.state_store import (
    InvariantViolation, MemoryEntry, Ocean, StateStore, TickRolledBack, WriterAlreadyIssued,
    build_initial_state, check_commit_invariants, check_static_invariants, from_json, thaw, to_json,
)


@pytest.fixture
def store(cfg_m1):
    return StateStore.from_config(cfg_m1)


def test_initial_state_shape(store, cfg_m1):
    view = store.view()
    crew_order = list(cfg_m1.params["crew_order"])
    assert view["round"] == 0
    assert list(view["crew"]) == crew_order
    assert len(view["memory"]["active"]) == 8 and view["memory"]["repressed"] == ()
    zhou = crew_order[0]
    assert view["crew"][zhou]["latent_tension_floor"] == view["crew"][zhou]["latent_tension"]
    mem = view["memory"]["active"][0]
    assert mem["memory_id"] == f"init_{zhou}_AUTHORITY_MISTAKE"
    assert mem["timestamp"] == 0 and mem["source"] == "initial" and mem["last_touched"] is None
    assert mem["initial_strength"] == mem["current_strength"] == 0.85
    assert "captain" not in view["affinity"]


def test_save_load_round_trip(tmp_path, store, cfg_m1):
    path = tmp_path / "state.json"
    store.save(path)
    assert not (tmp_path / "state.json.tmp").exists()
    loaded = StateStore.load(path, cfg_m1)
    assert thaw(loaded.view()) == thaw(store.view())
    assert from_json(to_json(store._state), cfg_m1) == store._state


def test_state_schema_is_read_once_at_config_load(tmp_path, store, cfg_m1, monkeypatch):
    """be-m12b A4: commits and loads reuse cfg.state_validator; the schema file is not re-read."""
    from redship_engine import config as config_mod

    def no_disk(*args, **kwargs):
        raise AssertionError("state_schema re-read from disk")
    monkeypatch.setattr(config_mod, "load_schema", no_disk)
    path = tmp_path / "state.json"
    store.save(path)
    StateStore.load(path, cfg_m1)
    with store.issue_writer().transaction() as draft:
        draft.round += 1
    check_static_invariants(store._state, cfg_m1)


def _saved_doc(tmp_path, store):
    path = tmp_path / "state.json"
    store.save(path)
    return path, json.loads(path.read_text(encoding="utf-8"))


@pytest.mark.parametrize("mutate", [
    lambda d, c: d["crew"][c[0]].__setitem__("stress", 120),
    lambda d, c: d["crew"][c[1]]["ocean"].__setitem__("neuroticism", 0.1),
    lambda d, c: d["captain_projection"]["to_captain"].__setitem__(c[2], 99),
    lambda d, c: d["hull"].__setitem__("health", 80),
    lambda d, c: d["affinity"][c[0]].pop(c[1]),
    lambda d, c: d.__setitem__("extra", 1),
    lambda d, c: d["memory"]["repressed"].append(dict(d["memory"]["active"][0])),
])
def test_load_rejects_invalid_state(tmp_path, store, cfg_m1, mutate):
    path, doc = _saved_doc(tmp_path, store)
    mutate(doc, list(cfg_m1.params["crew_order"]))
    path.write_text(json.dumps(doc), encoding="utf-8")
    with pytest.raises(ConfigError) as info:
        StateStore.load(path, cfg_m1)
    assert info.value.file == str(path)


def test_load_rejects_unreadable_json(tmp_path, cfg_m1):
    path = tmp_path / "bad.json"
    path.write_text("{not json", encoding="utf-8")
    with pytest.raises(ConfigError):
        StateStore.load(path, cfg_m1)
    with pytest.raises(ConfigError):
        StateStore.load(tmp_path / "missing.json", cfg_m1)


def test_writer_is_one_shot(store):
    store.issue_writer()
    with pytest.raises(WriterAlreadyIssued):
        store.issue_writer()


def test_view_is_read_only(store, cfg_m1):
    view = store.view()
    cid = cfg_m1.params["crew_order"][0]
    with pytest.raises(TypeError):
        view["round"] = 5
    with pytest.raises(TypeError):
        view["crew"][cid]["stress"] = 50
    with pytest.raises(TypeError):
        view["affinity"][cid][cfg_m1.params["crew_order"][1]] = 0
    with pytest.raises(TypeError):
        view["memory"]["active"][0]["current_strength"] = 0.1
    with pytest.raises((TypeError, AttributeError)):
        view["memory"]["active"].append({})
    with pytest.raises(TypeError):
        view["engine"]["event_last_fired"]["EVT_X"] = 1
    with pytest.raises(TypeError):
        view["crew"][cid]["ocean"]["openness"] = 1.0


def test_successful_transaction_commits(store):
    writer = store.issue_writer()
    with writer.transaction() as draft:
        draft.round += 1
        draft.engine.rounds_since_event = 3
    assert store.view()["round"] == 1
    assert store.view()["engine"]["rounds_since_event"] == 3


def test_exception_rolls_back_everything(store, cfg_m1):
    before = thaw(store.view())
    writer = store.issue_writer()
    cid = cfg_m1.params["crew_order"][0]
    with pytest.raises(TickRolledBack) as info:
        with writer.transaction() as draft:
            draft.round += 1
            draft.crew[cid].stress = 42.0
            draft.engine.rounds_since_event = 9
            draft.engine.event_last_fired["EVT_ENGINE_OVERLOAD"] = 1
            draft.engine.next_memory_seq = 4
            draft.memory_active.pop()
            raise RuntimeError("boom")
    assert info.value.round == 1
    assert isinstance(info.value.cause, RuntimeError)
    assert isinstance(info.value.__cause__, RuntimeError)
    assert thaw(store.view()) == before


def _rollback_case(store, mutate):
    before = thaw(store.view())
    writer = store.issue_writer()
    with pytest.raises(TickRolledBack) as info:
        with writer.transaction() as draft:
            draft.round += 1
            mutate(draft)
    assert isinstance(info.value.cause, InvariantViolation)
    assert thaw(store.view()) == before
    return info.value


def test_replacing_ocean_rolls_back(store, cfg_m1):
    cid = cfg_m1.params["crew_order"][1]

    def mutate(draft):
        draft.crew[cid].ocean = dataclasses.replace(draft.crew[cid].ocean, neuroticism=0.1)
    assert "I3" in str(_rollback_case(store, mutate).cause)


def test_ocean_dataclass_is_frozen(store, cfg_m1):
    ocean = build_initial_state(cfg_m1).crew[cfg_m1.params["crew_order"][0]].ocean
    assert isinstance(ocean, Ocean)
    with pytest.raises(dataclasses.FrozenInstanceError):
        ocean.openness = 1.0


def test_captain_projection_change_rolls_back(store, cfg_m1):
    cid = cfg_m1.params["crew_order"][0]

    def mutate(draft):
        draft.captain_projection.to_captain[cid] += 5
    assert "I4" in str(_rollback_case(store, mutate).cause)


def test_hull_change_rolls_back(store):
    def mutate(draft):
        draft.hull_health = 90.0
    assert "I4" in str(_rollback_case(store, mutate).cause)


def test_round_skip_rolls_back(store):
    def mutate(draft):
        draft.round += 1
    assert "I1" in str(_rollback_case(store, mutate).cause)


def test_stress_out_of_range_rolls_back(store, cfg_m1):
    cid = cfg_m1.params["crew_order"][2]

    def mutate(draft):
        draft.crew[cid].stress = 101.0
    assert "I2" in str(_rollback_case(store, mutate).cause)


def test_latent_tension_below_floor_rolls_back(store, cfg_m1):
    cid = cfg_m1.params["crew_order"][3]

    def mutate(draft):
        draft.crew[cid].latent_tension = draft.crew[cid].latent_tension_floor - 1
    assert "I2" in str(_rollback_case(store, mutate).cause)


def test_captain_affinity_rolls_back(store, cfg_m1):
    cid = cfg_m1.params["crew_order"][0]

    def mutate(draft):
        draft.affinity[cid]["captain"] = 50.0
    assert "I6" in str(_rollback_case(store, mutate).cause)


def test_duplicate_memory_id_rolls_back(store):
    def mutate(draft):
        draft.memory_repressed.append(dataclasses.replace(draft.memory_active[0]))
    assert "I5" in str(_rollback_case(store, mutate).cause)


def test_schema_violation_rolls_back(store, cfg_m1):
    cid = cfg_m1.params["crew_order"][0]

    def mutate(draft):
        draft.crew[cid].room_id = "habitat"
    assert "I7" in str(_rollback_case(store, mutate).cause)


def test_invariant_helpers(cfg_m1):
    state = build_initial_state(cfg_m1)
    check_static_invariants(state, cfg_m1)
    nxt = build_initial_state(cfg_m1)
    nxt.round = 1
    check_commit_invariants(state, nxt, cfg_m1)
    bad = build_initial_state(cfg_m1)
    bad.memory_active.append(MemoryEntry(
        memory_id="m1_0", holder="captain", event_id="X", summary="", emotion_bias="", timestamp=1,
        tag_list=[], initial_strength=0.5, current_strength=0.5, decay_rate=0.1,
        emotion_valence=0.0, trauma=False, source="TAG_X", last_touched=1))
    with pytest.raises(InvariantViolation):
        check_static_invariants(bad, cfg_m1)
