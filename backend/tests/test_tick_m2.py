"""Milestone 2 tick: rollback, reproducibility, invariance and design §14.2 acceptance (plan step 17)."""
import csv
import json
import subprocess
import sys

import pytest

from redship_engine import cli, memory_system, rule_engine, tags
from redship_engine.state_store import StateStore, TickRolledBack, thaw
from tests.conftest import BACKEND_DIR

ROUNDS = 50
CSV_COLUMNS = [
    "round",
    "stress_zhou_shenxing", "stress_lin_zhiwan", "stress_su_yan", "stress_a_li", "stress_chen_mo", "stress_lu_ye",
    "memory_strongest_zhou_shenxing", "memory_strongest_lin_zhiwan", "memory_strongest_su_yan",
    "memory_strongest_a_li", "memory_strongest_chen_mo", "memory_strongest_lu_ye",
    "affinity_zhou_shenxing__lin_zhiwan", "affinity_zhou_shenxing__su_yan", "affinity_zhou_shenxing__a_li",
    "affinity_zhou_shenxing__chen_mo", "affinity_zhou_shenxing__lu_ye",
    "affinity_lin_zhiwan__zhou_shenxing", "affinity_lin_zhiwan__su_yan", "affinity_lin_zhiwan__a_li",
    "affinity_lin_zhiwan__chen_mo", "affinity_lin_zhiwan__lu_ye",
    "affinity_su_yan__zhou_shenxing", "affinity_su_yan__lin_zhiwan", "affinity_su_yan__a_li",
    "affinity_su_yan__chen_mo", "affinity_su_yan__lu_ye",
    "affinity_a_li__zhou_shenxing", "affinity_a_li__lin_zhiwan", "affinity_a_li__su_yan",
    "affinity_a_li__chen_mo", "affinity_a_li__lu_ye",
    "affinity_chen_mo__zhou_shenxing", "affinity_chen_mo__lin_zhiwan", "affinity_chen_mo__su_yan",
    "affinity_chen_mo__a_li", "affinity_chen_mo__lu_ye",
    "affinity_lu_ye__zhou_shenxing", "affinity_lu_ye__lin_zhiwan", "affinity_lu_ye__su_yan",
    "affinity_lu_ye__a_li", "affinity_lu_ye__chen_mo",
    "event_triggered", "event_type", "chosen_option", "causal_tag",
]


def _engine(cfg):
    return rule_engine.build_engine(cfg, StateStore.from_config(cfg))


@pytest.fixture(scope="module")
def run50():
    """Default params / seed, 50 rounds: (cfg, [view_0..view_50], [record_1..record_50])."""
    from redship_engine.config import load_config
    cfg = load_config(milestone=2)
    engine = _engine(cfg)
    views, records = [thaw(engine.view())], []
    for _ in range(ROUNDS):
        records.append(engine.tick())
        views.append(thaw(engine.view()))
    return cfg, views, records


# ---------------------------------------------------------------- fault injection

def _boom(*args, **kwargs):
    raise RuntimeError("injected failure")


@pytest.mark.parametrize("target,attr", [
    (tags.TagResolver, "resolve"),
    (memory_system, "decay"),
    (memory_system, "apply_cues"),
    (memory_system, "apply_create"),
])
def test_fault_injection_in_event_round_rolls_back(cfg_m2, monkeypatch, target, attr):
    engine = _engine(cfg_m2)
    max_quiet = cfg_m2.params["events"]["max_quiet_rounds"]
    for _ in range(max_quiet):            # quiet rounds 1..3; round 4 must carry a micro event
        assert engine.tick().event is None
    before = thaw(engine.view())
    monkeypatch.setattr(target, attr, _boom)
    with pytest.raises(TickRolledBack) as info:
        engine.tick()
    assert info.value.round == max_quiet + 1 and isinstance(info.value.cause, RuntimeError)
    assert thaw(engine.view()) == before            # incl. engine section and memory pools
    monkeypatch.undo()
    record = engine.tick()
    assert record.round == max_quiet + 1 and record.event is not None


def test_failing_option_choice_rolls_back(cfg_m2, monkeypatch):
    from redship_engine import auto_agent
    engine = _engine(cfg_m2)
    for _ in range(cfg_m2.params["events"]["max_quiet_rounds"]):
        engine.tick()
    before = thaw(engine.view())
    monkeypatch.setattr(auto_agent, "decide", _boom)
    with pytest.raises(TickRolledBack):
        engine.tick()
    assert thaw(engine.view()) == before


# ---------------------------------------------------------------- reproducibility

def _run_cli(out_dir, *extra):
    code = cli.main(["--fast-forward", str(ROUNDS), "--out-dir", str(out_dir), *extra])
    assert code == cli.EXIT_OK
    return (out_dir / "simulation_out.csv").read_bytes(), (out_dir / "simulation_log.jsonl").read_bytes()


def _micro_sequence(jsonl: bytes):
    lines = [json.loads(line) for line in jsonl.decode("utf-8").splitlines()]
    return [(r["round"], r["event"]["event_id"]) for r in lines
            if r["event"] is not None and r["event"]["kind"] == "micro"]


def test_same_seed_is_byte_identical(tmp_path, capsys):
    csv_a, jsonl_a = _run_cli(tmp_path / "a")
    csv_b, jsonl_b = _run_cli(tmp_path / "b")
    assert csv_a == csv_b and jsonl_a == jsonl_b


def test_save_load_continuation_matches_uninterrupted_run(tmp_path, capsys):
    """M2 engine bookkeeping (cooldowns, quiet counter, affinity window, runtime memories) survives
    --save-state / --load-state: 25 + 25 rounds == 50 rounds, line for line."""
    _, full = _run_cli(tmp_path / "full")
    half = ROUNDS // 2
    state = tmp_path / "half.json"
    assert cli.main(["--fast-forward", str(half), "--out-dir", str(tmp_path / "a"),
                     "--save-state", str(state)]) == cli.EXIT_OK
    assert cli.main(["--fast-forward", str(ROUNDS - half), "--out-dir", str(tmp_path / "b"),
                     "--load-state", str(state)]) == cli.EXIT_OK
    joined = ((tmp_path / "a" / "simulation_log.jsonl").read_bytes()
              + (tmp_path / "b" / "simulation_log.jsonl").read_bytes())
    assert joined == full


def test_different_seed_changes_micro_sequence(tmp_path, capsys):
    _, default = _run_cli(tmp_path / "a", "--seed", "20260501")
    _, other = _run_cli(tmp_path / "b", "--seed", "1")
    assert _micro_sequence(default) and _micro_sequence(other)
    assert _micro_sequence(default) != _micro_sequence(other)


# ---------------------------------------------------------------- invariance

def test_captain_projection_and_ocean_never_change(run50):
    cfg, views, _ = run50
    projection = views[0]["captain_projection"]
    for view in views:
        assert view["captain_projection"] == projection
        assert view["hull"] == views[0]["hull"]
        for cid in cfg.params["crew_order"]:
            assert view["crew"][cid]["ocean"] == dict(cfg.params["characters"][cid]["ocean"])


def test_records_are_complete(run50):
    cfg, views, records = run50
    for record, view in zip(records, views[1:]):
        data = json.loads(json.dumps(record.to_json(), ensure_ascii=False))
        assert data["milestone"] == 2 and data["round"] == view["round"]
        assert view["engine"]["previous_round_context"] == data["previous_round_context"]
        assert len(view["engine"]["affinity_window"]) <= cfg.params["events"]["affinity_window_rounds"]
        if data["event"] is None:
            continue
        ev = data["event"]
        assert list(ev) == ["event_id", "kind", "title", "location", "actors", "trigger_reason", "options",
                            "chosen_option", "causal_tag"]
        assert ev["trigger_reason"]
        for opt in ev["options"]:
            assert list(opt) == ["option_id", "causal_tag", "skeleton_text", "enabled", "requires_reason",
                                 "score", "score_breakdown"]
            assert (opt["score"] is None) == (not opt["enabled"]) == (opt["score_breakdown"] is None)
        chosen = next(o for o in ev["options"] if o["option_id"] == ev["chosen_option"])
        assert chosen["enabled"] and chosen["causal_tag"] == ev["causal_tag"]
        assert view["engine"]["rounds_since_event"] == 0
        assert view["engine"]["event_last_fired"][ev["event_id"]] == data["round"]
        assert data["previous_round_context"]["last_decision"] == f"{ev['chosen_option']}:{ev['causal_tag']}"


# ---------------------------------------------------------------- design §14.2 acceptance

def test_acceptance_1_no_long_quiet_stretch(run50):
    cfg, _, records = run50
    quiet = longest = 0
    for record in records:
        quiet = 0 if record.event is not None else quiet + 1
        longest = max(longest, quiet)
    assert longest <= cfg.params["events"]["max_quiet_rounds"]


def test_acceptance_2_major_event_and_three_causal_tags(run50):
    _, _, records = run50
    events = [r.event for r in records if r.event is not None]
    assert any(e["kind"] == "major" for e in events)
    assert len({e["causal_tag"] for e in events}) >= 3


def test_acceptance_3_memory_decay_and_creation(run50):
    """Uncued initial memories drop by min(decay_rate, strength) (D4); zero -> repressed; runtime memory exists."""
    _, views, records = run50
    checked = 0
    for prev, view, record in zip(views, views[1:], records):
        touched = set(record.effects["memory_cued"]) | set(record.effects["memory_reactivated"])
        active = {m["memory_id"]: m for m in view["memory"]["active"]}
        repressed = {m["memory_id"]: m for m in view["memory"]["repressed"]}
        for m in prev["memory"]["active"]:
            if m["source"] != "initial" or m["memory_id"] in touched:
                continue
            drop = min(m["decay_rate"], m["current_strength"])
            now = active.get(m["memory_id"]) or repressed[m["memory_id"]]
            assert abs((m["current_strength"] - now["current_strength"]) - drop) < 1e-9, (record.round, m)
            if m["memory_id"] in repressed:
                assert now["current_strength"] == 0.0
            checked += 1
        assert all(m["current_strength"] > 0 for m in view["memory"]["active"])
        assert set(record.effects["memory_repressed"]) <= set(repressed)
    assert checked > 0
    assert any(m["source"] == memory_system.RUNTIME_SOURCE
               for v in views for m in v["memory"]["active"] + v["memory"]["repressed"])


def test_acceptance_4_affinity_drifts(run50):
    cfg, views, _ = run50
    first, last = views[0]["affinity"], views[-1]["affinity"]
    changed = [(s, d) for s in first for d in first[s] if first[s][d] != last[s][d]]
    assert len(changed) >= 3


def test_acceptance_5_values_in_range(run50):
    cfg, views, records = run50
    assert [r.round for r in records] == list(range(1, ROUNDS + 1))
    r = cfg.params["ranges"]
    for view in views:
        for c in view["crew"].values():
            assert r["stress"][0] <= c["stress"] <= r["stress"][1]
            assert r["latent_tension"][0] <= c["latent_tension"] <= r["latent_tension"][1]
        for row in view["affinity"].values():
            assert all(r["affinity"][0] <= v <= r["affinity"][1] for v in row.values())
        for m in view["memory"]["active"] + view["memory"]["repressed"]:
            assert r["memory_strength"][0] <= m["current_strength"] <= r["memory_strength"][1]


def test_main_story_events_reachable_in_200_rounds(cfg_m2):
    """be-m12b: the three story-critical majors fire with default params / seed within 200 rounds."""
    engine = _engine(cfg_m2)
    fired = set()
    for _ in range(200):
        record = engine.tick()
        if record.event is not None:
            fired.add(record.event["event_id"])
    assert {"EVT_VAULT_DEBATE", "EVT_MOTHERSHIP_SIGNAL", "EVT_SEPARATION_SHADOW"} <= fired


# ---------------------------------------------------------------- fast-forward CSV (subprocess)

@pytest.fixture(scope="module")
def ff_csv(tmp_path_factory):
    out = tmp_path_factory.mktemp("m2")
    proc = subprocess.run([sys.executable, "-m", "redship_engine", "--fast-forward", str(ROUNDS),
                           "--out-dir", str(out)], cwd=BACKEND_DIR, capture_output=True, timeout=300)
    assert proc.returncode == 0, proc.stderr.decode("utf-8", "replace")
    assert len(proc.stdout.decode("utf-8").splitlines()) == ROUNDS
    with open(out / "simulation_out.csv", encoding="utf-8", newline="") as fh:
        return list(csv.reader(fh))


def test_fast_forward_csv_columns(ff_csv):
    header, *rows = ff_csv
    assert header == CSV_COLUMNS and len(CSV_COLUMNS) == 47
    assert len(rows) == ROUNDS and all(len(row) == 47 for row in rows)
    triggered = [row[header.index("event_triggered")] for row in rows]
    assert set(triggered) <= {"0", "1"} and "1" in triggered
    for row in rows:
        if row[header.index("event_triggered")] == "1":
            assert row[header.index("event_type")] and row[header.index("chosen_option")] in "ABCD"
            assert row[header.index("causal_tag")].startswith("TAG_")
        else:
            assert row[-3:] == ["", "", ""]


def test_acceptance_6_stress_and_memory_columns_vary(ff_csv):
    header, *rows = ff_csv
    for i, name in enumerate(header):
        if name.startswith(("stress_", "memory_strongest_")):
            assert len({row[i] for row in rows}) > 1, name
