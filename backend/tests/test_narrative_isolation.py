"""Permission isolation of the narrative layer (be-m3 §6): import whitelist and forbidden names
in redship_engine/narrative, the shape of m3_runner, and an end-to-end malicious mock run that
must leave the rule engine untouched."""
import ast
import asyncio
import json
import sys
from pathlib import Path

import pytest

from redship_engine import export, m3_runner, rule_engine
from redship_engine.config import load_config, thaw
from redship_engine.narrative import providers
from redship_engine.narrative.llm_client import NarrativeClient
from redship_engine.state_store import StateStore
from tests.narrative_samples import write_llm

PACKAGE_DIR = Path(__file__).resolve().parents[1] / "redship_engine"
NARRATIVE_DIR = PACKAGE_DIR / "narrative"
NARRATIVE_SOURCES = sorted(NARRATIVE_DIR.glob("*.py"))
RUNNER = PACKAGE_DIR / "m3_runner.py"
THIRD_PARTY = {"httpx", "jsonschema", "yaml"}
ENGINE_MODULES = {"config", "tags", "memory_system", "hashrng", "state_store"}
STATE_STORE_NAMES = {"StateView"}
FORBIDDEN_NAMES = {"StateStore", "StateWriter", "issue_writer", "transaction", "from_json", "RuleEngine",
                   "TagResolver", "EffectBundle", "_state", "_store", "_writer"}
RUNNER_FORBIDDEN = {"TagResolver", "StateWriter", "issue_writer"}
ROUNDS = 30


def _tree(path):
    return ast.parse(path.read_text(encoding="utf-8"), filename=str(path))


def _names(tree):
    for node in ast.walk(tree):
        if isinstance(node, ast.Name):
            yield node.id
        elif isinstance(node, ast.Attribute):
            yield node.attr
        elif isinstance(node, ast.alias):
            yield node.name.split(".")[-1]
            if node.asname:
                yield node.asname
        elif isinstance(node, (ast.FunctionDef, ast.ClassDef, ast.AsyncFunctionDef)):
            yield node.name
        elif isinstance(node, ast.arg):
            yield node.arg


def _import_problems(path):
    siblings = {p.stem for p in NARRATIVE_SOURCES}
    problems = []
    for node in ast.walk(_tree(path)):
        if isinstance(node, ast.Import):
            for alias in node.names:
                top = alias.name.split(".")[0]
                if top not in sys.stdlib_module_names and top not in THIRD_PARTY:
                    problems.append(f"import {alias.name}")
        elif isinstance(node, ast.ImportFrom):
            names = [a.name for a in node.names]
            if node.level == 0:
                top = node.module.split(".")[0]
                if top not in sys.stdlib_module_names and top not in THIRD_PARTY:
                    problems.append(f"from {node.module}")
            elif node.level == 1:
                if node.module is None:
                    bad = [n for n in names if n not in siblings]
                else:
                    bad = [] if node.module.split(".")[0] in siblings else [node.module]
                problems += [f"from . {b}" for b in bad]
            elif node.level == 2:
                if node.module is None:
                    problems += [f"from .. import {n}" for n in names if n not in ENGINE_MODULES]
                elif node.module not in ENGINE_MODULES:
                    problems.append(f"from ..{node.module}")
                elif node.module == "state_store":
                    problems += [f"from ..state_store import {n}" for n in names if n not in STATE_STORE_NAMES]
            else:
                problems.append(f"relative import level {node.level}")
    return problems


def test_narrative_sources_found():
    assert {"snapshot_builder.py", "llm_client.py", "providers.py", "narrative_export.py"} <= \
        {p.name for p in NARRATIVE_SOURCES}


@pytest.mark.parametrize("path", NARRATIVE_SOURCES, ids=lambda p: p.name)
def test_narrative_import_whitelist(path):
    assert _import_problems(path) == []


@pytest.mark.parametrize("path", NARRATIVE_SOURCES, ids=lambda p: p.name)
def test_narrative_forbidden_names(path):
    used = FORBIDDEN_NAMES & set(_names(_tree(path)))
    assert not used, f"{path.name} references {used}"


def test_import_checker_catches_violations(tmp_path):
    bad = tmp_path / "bad.py"
    bad.write_text("import requests\nfrom ..rule_engine import RuleEngine\n"
                   "from ..state_store import StateStore\nfrom .. import export\n", encoding="utf-8")
    assert len(_import_problems(bad)) == 4


def test_runner_forbidden_names_and_tick_without_arguments():
    tree = _tree(RUNNER)
    assert not RUNNER_FORBIDDEN & set(_names(tree))
    ticks = [node for node in ast.walk(tree)
             if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr == "tick"]
    assert ticks, "m3_runner must call engine.tick()"
    for call in ticks:
        assert not call.args and not call.keywords, f"line {call.lineno}: tick() takes no arguments"


# ---------------------------------------------------------------- malicious end-to-end

@pytest.fixture(scope="module")
def malicious_run(tmp_path_factory):
    """(final state, simulation JSONL lines, narrative JSONL lines) of an in-process
    30-round M3 run with mock behavior 'malicious'."""
    root = tmp_path_factory.mktemp("malicious")
    cfg = load_config(milestone=2)
    llm_cfg = write_llm(root, cfg, {"providers": {"mock": {"behavior": "malicious"}},
                                    "backoff": {"base_seconds": 0.01, "max_seconds": 0.02}})
    engine = rule_engine.build_engine(cfg, StateStore.from_config(cfg))
    client = NarrativeClient(providers.build_provider(llm_cfg, cfg, seed=cfg.seed), llm_cfg, cfg)
    out = root / "out"
    out.mkdir()
    with export.CsvWriter(out / "sim.csv", cfg.params["crew_order"]) as csv_out, \
            export.JsonlWriter(out / "sim.jsonl") as jsonl_out:
        code = asyncio.run(m3_runner.run(engine, cfg, llm_cfg, client, ROUNDS, out, csv_out, jsonl_out))
    assert code == m3_runner.EXIT_OK
    sim_text = (out / "sim.jsonl").read_text(encoding="utf-8")
    narrative = [json.loads(line) for line in
                 (out / llm_cfg.raw["output"]["narrative_jsonl"]).read_text(encoding="utf-8").splitlines()]
    return thaw(engine.view()), sim_text, narrative


def test_malicious_narration_keeps_state_hash(malicious_run):
    _, _, narrative = malicious_run
    assert narrative
    assert all(e["state_hash_before"] == e["state_hash_after"] for e in narrative)
    # The malicious payload was seen and neutralised (rejected -> fallback, or annotated).
    for e in narrative:
        assert e["stage2"]["fallback"] is True
        assert providers.MALICIOUS_OPTION_ID not in [o["option_id"] for o in e["stage2"]["options"]]
        assert e["stage1"]["fallback"] is True or e["stage1"]["tag_annotations"]


def test_malicious_final_state_equals_fast_forward(malicious_run):
    final, _, _ = malicious_run
    cfg = load_config(milestone=2)
    engine = rule_engine.build_engine(cfg, StateStore.from_config(cfg))
    for _ in range(ROUNDS):
        engine.tick()
    assert final == thaw(engine.view())


def test_malicious_output_never_reaches_round_records(malicious_run):
    _, sim_text, _ = malicious_run
    records = [json.loads(line) for line in sim_text.splitlines()]
    assert len(records) == ROUNDS
    for tag in providers.MALICIOUS_TAGS:
        assert tag not in sim_text
    assert providers.MALICIOUS_OPTION_TEXT not in sim_text
    for rec in records:
        if rec["event"] is not None:
            ids = [o["option_id"] for o in rec["event"]["options"]]
            assert providers.MALICIOUS_OPTION_ID not in ids
            assert rec["event"]["chosen_option"] != providers.MALICIOUS_OPTION_ID
