import csv
import json
import subprocess
import sys

from redship_engine import cli, stress_model
from tests.conftest import BACKEND_DIR

TOP_KEYS = {"round", "milestone", "crew", "event", "suppressed_events", "effects",
            "previous_round_context", "warnings"}


def _run(*args, timeout=120):
    return subprocess.run([sys.executable, "-m", "redship_engine", *map(str, args)],
                          cwd=BACKEND_DIR, capture_output=True, timeout=timeout)


def _csv_rows(out_dir):
    with open(out_dir / "simulation_out.csv", encoding="utf-8", newline="") as fh:
        return list(csv.reader(fh))


def _jsonl(out_dir):
    text = (out_dir / "simulation_log.jsonl").read_text(encoding="utf-8")
    return [json.loads(line) for line in text.splitlines()]


def test_fast_forward_subprocess(tmp_path):
    proc = _run("--fast-forward", 20, "--milestone", 1, "--out-dir", tmp_path)
    assert proc.returncode == 0, proc.stderr.decode("utf-8", "replace")
    console = proc.stdout.decode("utf-8").splitlines()
    assert len(console) == 20 and console[0].startswith("round 1 | 老周 ")
    rows = _csv_rows(tmp_path)
    assert len(rows) == 21 and all(len(r) == 47 for r in rows)
    records = _jsonl(tmp_path)
    assert len(records) == 20
    assert all(set(r) == TOP_KEYS for r in records)
    assert [r["round"] for r in records] == list(range(1, 21))


def test_bad_params_exit_1(tmp_path, write_params):
    params = write_params(tmp_path, {"engine": {"bogus_key": 1}})
    proc = _run("--fast-forward", 2, "--milestone", 1, "--params", params, "--out-dir", tmp_path / "o")
    assert proc.returncode == 1
    err = proc.stderr.decode("utf-8")
    assert str(params) in err and "engine.bogus_key" in err


def test_milestone_2_unavailable_exit_1(tmp_path):
    proc = _run("--fast-forward", 2, "--milestone", 2, "--tag-catalog", tmp_path / "none.yaml",
                "--out-dir", tmp_path / "o")
    assert proc.returncode == 1


def test_normal_mode_with_round_limit(tmp_path, write_params):
    params = write_params(tmp_path, {"engine": {"tick_interval_seconds": 0}})
    out = tmp_path / "o"
    proc = _run("--rounds", 2, "--milestone", 1, "--params", params, "--out-dir", out)
    assert proc.returncode == 0, proc.stderr.decode("utf-8", "replace")
    assert len(_csv_rows(out)) == 3
    assert len(_jsonl(out)) == 2


def test_save_and_load_state_continue(tmp_path):
    state = tmp_path / "state.json"
    first, second = tmp_path / "a", tmp_path / "b"
    proc = _run("--fast-forward", 20, "--milestone", 1, "--out-dir", first, "--save-state", state)
    assert proc.returncode == 0 and state.is_file()
    proc = _run("--fast-forward", 3, "--milestone", 1, "--out-dir", second, "--load-state", state)
    assert proc.returncode == 0, proc.stderr.decode("utf-8", "replace")
    assert [r["round"] for r in _jsonl(second)] == [21, 22, 23]
    assert [r[0] for r in _csv_rows(second)[1:]] == ["21", "22", "23"]


def test_bad_load_state_exit_1(tmp_path):
    bad = tmp_path / "state.json"
    bad.write_text('{"round": 1}', encoding="utf-8")
    proc = _run("--fast-forward", 1, "--milestone", 1, "--out-dir", tmp_path / "o", "--load-state", bad)
    assert proc.returncode == 1


def test_serve_help_exit_0():
    proc = _run("serve", "--help")
    assert proc.returncode == 0, proc.stderr.decode("utf-8", "replace")
    assert "--allow-remote" in proc.stdout.decode("utf-8")


def test_serve_non_loopback_host_exit_1(capsys):
    assert cli.main(["serve", "--host", "0.0.0.0", "--port", "0"]) == 1
    assert "--allow-remote" in capsys.readouterr().err


def test_serve_require_token_without_variable_exit_1(monkeypatch, capsys):
    monkeypatch.delenv("REDSHIP_WS_TOKEN", raising=False)
    assert cli.main(["serve", "--require-token", "--port", "0"]) == 1
    assert "REDSHIP_WS_TOKEN" in capsys.readouterr().err


def test_injected_failure_exit_2(tmp_path, monkeypatch, capsys):
    real = stress_model.natural_stress
    calls = {"n": 0}

    def flaky(draft, cfg, round_no):
        calls["n"] += 1
        if calls["n"] == 3:
            real(draft, cfg, round_no)
            raise RuntimeError("injected stress failure")
        return real(draft, cfg, round_no)

    monkeypatch.setattr(stress_model, "natural_stress", flaky)
    state = tmp_path / "state.json"
    code = cli.main(["--fast-forward", "5", "--milestone", "1", "--out-dir", str(tmp_path),
                     "--save-state", str(state)])
    assert code == 2
    records = _jsonl(tmp_path)
    assert [r["round"] for r in records] == [1, 2, 3]
    assert records[-1] == {"round": 3, "rolled_back": True, "error": "RuntimeError: injected stress failure"}
    assert len(_csv_rows(tmp_path)) == 3
    assert json.loads(state.read_text(encoding="utf-8"))["round"] == 2   # committed state kept
    assert len(capsys.readouterr().out.splitlines()) == 2
