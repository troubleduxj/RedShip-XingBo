import pytest

from redship_engine import stress_model
from redship_engine.config import load_config
from redship_engine.state_store import build_initial_state


def test_natural_stress_single_step(cfg_m1):
    draft = build_initial_state(cfg_m1)
    dyn = cfg_m1.params["stress_dynamics"]
    changes = stress_model.natural_stress(draft, cfg_m1, 1)
    for cid in cfg_m1.params["crew_order"]:
        lt = draft.crew[cid].latent_tension
        expected = dyn["work_inc"][cid] + dyn["latent_tension_factor"] * lt - dyn["base_decay_per_tick"]
        assert changes[cid] == (0.0, pytest.approx(expected, abs=1e-12))
        assert draft.crew[cid].stress == pytest.approx(expected, abs=1e-12)


def test_stress_clips_at_upper_bound(tmp_path, write_params):
    crew = ("zhou_shenxing", "lin_zhiwan", "su_yan", "a_li", "chen_mo", "lu_ye")
    path = write_params(tmp_path, {"stress_dynamics": {"work_inc": {c: 60.0 for c in crew}}})
    cfg = load_config(path, milestone=1)
    draft = build_initial_state(cfg)
    hi = cfg.params["ranges"]["stress"][1]
    for round_no in (1, 2, 3):
        stress_model.natural_stress(draft, cfg, round_no)
        assert all(c.stress <= hi for c in draft.crew.values())
    assert all(c.stress == hi for c in draft.crew.values())


def test_negative_delta_clips_at_zero(cfg_m1):
    draft = build_initial_state(cfg_m1)
    cid = cfg_m1.params["crew_order"][0]
    draft.crew[cid].stress = 10.0
    records = stress_model.apply_stress_deltas(draft, [(cid, "fault_cleared", -30)], cfg_m1)
    assert draft.crew[cid].stress == cfg_m1.params["ranges"]["stress"][0]
    assert records == [{"crew": cid, "cause": "fault_cleared", "delta": -30, "before": 10.0, "after": 0.0}]


def test_same_crew_deltas_sum_before_clip(cfg_m1):
    draft = build_initial_state(cfg_m1)
    a, b = cfg_m1.params["crew_order"][:2]
    draft.crew[a].stress = 90.0
    draft.crew[b].stress = 50.0
    # +20 then -15: summed (+5) gives 95; clipping each step would give 85.
    records = stress_model.apply_stress_deltas(
        draft, [(a, "x", 20), (b, "y", -10), (a, "z", -15)], cfg_m1)
    assert draft.crew[a].stress == 95.0
    assert draft.crew[b].stress == 40.0
    assert [r["crew"] for r in records] == [a, b]
    assert records[0]["delta"] == 5 and records[0]["cause"] == "x+z"
    # Sum that overshoots is clipped once.
    records = stress_model.apply_stress_deltas(draft, [(a, "x", 20), (a, "y", 10)], cfg_m1)
    assert records[0]["before"] == 95.0 and records[0]["after"] == 100.0 and records[0]["delta"] == 30


def test_latent_tension_rises_when_critical(cfg_m1):
    draft = build_initial_state(cfg_m1)
    cid = cfg_m1.params["crew_order"][0]
    gain = cfg_m1.params["latent_tension_dynamics"]["gain_per_critical_tick"]
    start = draft.crew[cid].latent_tension
    draft.crew[cid].stress = float(cfg_m1.params["stress"]["bands"]["critical"])
    stress_model.evolve_latent_tension(draft, cfg_m1)
    assert draft.crew[cid].latent_tension == pytest.approx(start + gain)


def test_latent_tension_recovers_to_floor_when_calm(cfg_m1):
    draft = build_initial_state(cfg_m1)
    cid = cfg_m1.params["crew_order"][1]
    rec = cfg_m1.params["latent_tension_dynamics"]["recover_per_calm_tick"]
    floor = draft.crew[cid].latent_tension_floor
    draft.crew[cid].latent_tension = floor + 1.5 * rec
    draft.crew[cid].stress = 0.0
    stress_model.evolve_latent_tension(draft, cfg_m1)
    assert draft.crew[cid].latent_tension == pytest.approx(floor + 0.5 * rec)
    stress_model.evolve_latent_tension(draft, cfg_m1)
    assert draft.crew[cid].latent_tension == floor
    stress_model.evolve_latent_tension(draft, cfg_m1)
    assert draft.crew[cid].latent_tension == floor


def test_latent_tension_unchanged_in_middle_bands(cfg_m1):
    draft = build_initial_state(cfg_m1)
    cid = cfg_m1.params["crew_order"][2]
    bands = cfg_m1.params["stress"]["bands"]
    start = draft.crew[cid].latent_tension
    for stress in (bands["elevated"], bands["high"], bands["critical"] - 0.01):
        draft.crew[cid].stress = float(stress)
        stress_model.evolve_latent_tension(draft, cfg_m1)
        assert draft.crew[cid].latent_tension == start
