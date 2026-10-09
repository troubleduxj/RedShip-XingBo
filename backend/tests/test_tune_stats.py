"""Goal judgement of tools/tune_stats.py (be-m12b review: (b) exemption, (d) monotonic-to-bound)."""
from __future__ import annotations

import importlib.util
from pathlib import Path

import pytest

from redship_engine.config import load_config

TOOL = Path(__file__).resolve().parents[1] / "tools" / "tune_stats.py"
NO_FILES = {"params_path": None, "init_state_path": None, "tag_catalog_path": None, "events_path": None}
SEED = 20260501
ROUNDS = 10


@pytest.fixture(scope="module")
def ts():
    spec = importlib.util.spec_from_file_location("tune_stats", TOOL)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture(scope="module")
def cfg():
    return load_config(milestone=2)


def _trace(ts):
    return ts.run_seed(NO_FILES, SEED, ROUNDS)


def _make_static(trace):
    """Every pair stays at its start value."""
    for p, start in trace["affinity_start"].items():
        trace["affinity"][p] = [start] * ROUNDS


def test_monotonic_to_bound_fails_goal_d(ts, cfg):
    trace = _trace(ts)
    _make_static(trace)
    pairs = list(trace["affinity_start"])
    up, down = pairs[0], pairs[1]
    trace["affinity"][down] = [trace["affinity_start"][down] - 1] * ROUNDS
    start = trace["affinity_start"][up]
    trace["affinity"][up] = [start + (100 - start) * (i + 1) / ROUNDS for i in range(ROUNDS)]   # monotonic to 100
    goal = ts.summarise(cfg, {SEED: trace}, ROUNDS)["goals"]["d"]
    assert not goal["pass"]
    assert goal["seeds_with_monotonic_to_bound"] == 1
    assert "monotonic" in goal["failures"][0]


def test_non_monotonic_bound_and_two_way_pass_goal_d(ts, cfg):
    trace = _trace(ts)
    _make_static(trace)
    pairs = list(trace["affinity_start"])
    up, down = pairs[0], pairs[1]
    start = trace["affinity_start"][up]
    # reaches 100 but dips once on the way: not monotonic
    trace["affinity"][up] = [start + 5, start + 2, *[100.0] * (ROUNDS - 2)]
    trace["affinity"][down] = [trace["affinity_start"][down] - 1] * ROUNDS
    summary = ts.summarise(cfg, {SEED: trace}, ROUNDS)
    assert summary["goals"]["d"]["pass"]
    per_seed = summary["affinity_per_seed"][SEED]
    assert per_seed["at_bound"] == 1 and per_seed["monotonic_to_bound"] == 0
    assert per_seed["two_way"] == 1 and per_seed["static"] == len(pairs) - 2


def _set_all_stress(trace, value):
    for cid in trace["stress"]:
        trace["stress"][cid] = [value] * ROUNDS


def test_lu_ye_over_high_plus_is_user_accepted_exception(ts, cfg):
    trace = _trace(ts)
    _set_all_stress(trace, 50.0)
    for cid in trace["stress"]:                         # 20% high+ for everyone: inside [10%, 45%]
        trace["stress"][cid][:2] = [65.0, 65.0]
    trace["stress"]["lu_ye"] = [65.0] * ROUNDS          # 100% high+, above the 45% upper bound
    goal = ts.summarise(cfg, {SEED: trace}, ROUNDS)["goals"]["b"]
    assert goal["pass"], goal
    assert goal["failures"] == [] and goal["user_accepted"] == ["lu_ye high+ 100.0%"]


def test_lu_ye_exception_does_not_cover_critical_or_pinned(ts, cfg):
    trace = _trace(ts)
    _set_all_stress(trace, 50.0)
    for cid in trace["stress"]:
        trace["stress"][cid][:2] = [65.0, 65.0]
    trace["stress"]["lu_ye"] = [100.0] * ROUNDS         # critical and pinned at the upper bound
    goal = ts.summarise(cfg, {SEED: trace}, ROUNDS)["goals"]["b"]
    assert not goal["pass"]
    assert any(f.startswith("lu_ye critical") for f in goal["failures"])
    assert any(f.startswith("lu_ye at max") for f in goal["failures"])


def test_su_yan_over_high_plus_is_strict(ts, cfg):
    trace = _trace(ts)
    _set_all_stress(trace, 50.0)
    for cid in trace["stress"]:
        trace["stress"][cid][:2] = [65.0, 65.0]
    trace["stress"]["su_yan"] = [65.0] * ROUNDS
    goal = ts.summarise(cfg, {SEED: trace}, ROUNDS)["goals"]["b"]
    assert not goal["pass"]
    assert goal["failures"] == ["su_yan high+ 100.0%"] and goal["user_accepted"] == []
