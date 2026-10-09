import csv
import json

import pytest

from redship_engine import export, rule_engine
from redship_engine.state_store import StateStore

EXPECTED_COLUMNS = [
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
N = 20


def test_columns_are_fixed(cfg_m1):
    assert len(EXPECTED_COLUMNS) == 47
    assert export.csv_columns(cfg_m1.params["crew_order"]) == EXPECTED_COLUMNS


@pytest.fixture
def run_output(tmp_path, cfg_m1):
    engine = rule_engine.build_engine(cfg_m1, StateStore.from_config(cfg_m1))
    csv_path, jsonl_path = tmp_path / "out.csv", tmp_path / "out.jsonl"
    lines = []
    with export.CsvWriter(csv_path, cfg_m1.params["crew_order"]) as cw, export.JsonlWriter(jsonl_path) as jw:
        for _ in range(N):
            record = engine.tick()
            cw.write_row(export.csv_row(record, engine.view(), cfg_m1))
            jw.write(record)
            lines.append(export.console_line(record, cfg_m1))
    return csv_path, jsonl_path, lines


def test_csv_rows_and_format(run_output):
    csv_path, _, _ = run_output
    raw = csv_path.read_bytes()
    assert not raw.startswith(b"\xef\xbb\xbf")
    with open(csv_path, encoding="utf-8", newline="") as fh:
        rows = list(csv.reader(fh))
    assert rows[0] == EXPECTED_COLUMNS
    data = [dict(zip(rows[0], r)) for r in rows[1:]]
    assert len(data) == N
    assert [d["round"] for d in data] == [str(i) for i in range(1, N + 1)]
    for d in data:
        assert len(d) == 47
        assert d["event_triggered"] == "0"
        assert d["event_type"] == d["chosen_option"] == d["causal_tag"] == ""
        for col in EXPECTED_COLUMNS[1:43]:
            whole, frac = d[col].split(".")
            assert len(frac) == 4 and whole.isdigit(), (col, d[col])
    first = data[0]
    assert [first[f"memory_strongest_{c}"] for c in
            ("zhou_shenxing", "lin_zhiwan", "su_yan", "a_li", "chen_mo", "lu_ye")] == [
        "0.8500", "0.7500", "0.9000", "0.7000", "0.8000", "0.9500"]
    assert first["affinity_zhou_shenxing__chen_mo"] == "72.0000"
    assert first["affinity_chen_mo__zhou_shenxing"] == "75.0000"
    assert data[-1]["stress_zhou_shenxing"] == "59.1578"   # be-m12b: work_inc.zhou 4.0 -> 3.5 (was 65.0736)


def test_jsonl_lines(run_output):
    _, jsonl_path, _ = run_output
    text = jsonl_path.read_text(encoding="utf-8")
    lines = text.splitlines()
    assert len(lines) == N
    assert "第1回合" in lines[0]   # UTF-8 kept verbatim (ensure_ascii=False)
    rec = json.loads(lines[0])
    assert rec["round"] == 1 and rec["event"] is None
    assert "\\u" not in lines[0]
    assert ": " not in lines[0].split('"previous_round_context"')[0]   # compact separators


def test_console_line(run_output, cfg_m1):
    _, _, lines = run_output
    assert len(lines) == N
    assert lines[0] == "round 1 | 老周 5.0 林知晚 3.9 苏砚 4.6 阿荔 2.1 陈默 3.5 陆野 5.0"
    assert "→" not in lines[-1]


def test_console_line_with_event(cfg_m1):
    record = rule_engine.RoundRecord(
        round=3, milestone=2, crew={c: {"stress": 1.0} for c in cfg_m1.params["crew_order"]},
        event={"event_id": "EVT_X", "chosen_option": "A", "causal_tag": "TAG_Y"})
    assert export.console_line(record, cfg_m1).endswith("| EVT_X → A TAG_Y")


def test_rollback_line(tmp_path):
    path = tmp_path / "log.jsonl"
    with export.JsonlWriter(path) as jw:
        jw.write_rollback(7, RuntimeError("boom"))
    assert json.loads(path.read_text(encoding="utf-8")) == {
        "round": 7, "rolled_back": True, "error": "RuntimeError: boom"}
