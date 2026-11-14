"""Static checks on the engine package (hard constraints, design §4)."""
import ast
from pathlib import Path

import pytest
import yaml

PACKAGE_DIR = Path(__file__).resolve().parents[1] / "redship_engine"
SOURCES = sorted(PACKAGE_DIR.rglob("*.py"))
CREW_IDS = ("zhou_shenxing", "lin_zhiwan", "su_yan", "a_li", "chen_mo", "lu_ye")
WRITER_NAMES = {"StateWriter", "issue_writer"}
WRITER_MODULES = {"rule_engine.py", "state_store.py"}
CREW_ID_MODULES = {"config.py", "state_store.py"}
MUTABLE_CALLS = {"list", "dict", "set", "defaultdict", "OrderedDict", "Counter", "deque", "bytearray"}
MUTABLE_NODES = (ast.List, ast.Dict, ast.Set, ast.ListComp, ast.DictComp, ast.SetComp)
# __all__ is an export declaration, never mutated at runtime; the rule targets shared mutable state.
ALLOWED_MUTABLE_NAMES = {"__all__"}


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


def test_sources_found():
    names = {p.name for p in SOURCES}
    assert {"rule_engine.py", "state_store.py", "config.py", "cli.py", "export.py"} <= names


@pytest.mark.parametrize("path", SOURCES, ids=lambda p: p.name)
def test_writer_only_in_rule_engine_and_state_store(path):
    if path.name in WRITER_MODULES:
        return
    used = WRITER_NAMES & set(_names(_tree(path)))
    assert not used, f"{path.name} references {used}"


def _is_mutable(value):
    if isinstance(value, MUTABLE_NODES):
        return True
    if isinstance(value, ast.Call):
        func = value.func
        name = func.id if isinstance(func, ast.Name) else getattr(func, "attr", None)
        return name in MUTABLE_CALLS
    return False


def _assigned_names(node):
    targets = node.targets if isinstance(node, ast.Assign) else [node.target]
    return [t.id for t in targets if isinstance(t, ast.Name)]


def _module_mutable_assignments(tree):
    for node in tree.body:
        if not isinstance(node, (ast.Assign, ast.AnnAssign, ast.AugAssign)) or node.value is None:
            continue
        if ALLOWED_MUTABLE_NAMES & set(_assigned_names(node)):
            continue
        if _is_mutable(node.value):
            yield node


@pytest.mark.parametrize("path", SOURCES, ids=lambda p: p.name)
def test_no_module_level_mutable_state(path):
    for node in _module_mutable_assignments(_tree(path)):
        assert not _is_mutable(node.value), f"{path.name}:{node.lineno} module-level mutable value"
    for node in ast.walk(_tree(path)):
        if isinstance(node, ast.Global):
            pytest.fail(f"{path.name}:{node.lineno} uses global")


@pytest.mark.parametrize("path", SOURCES, ids=lambda p: p.name)
def test_no_hard_coded_crew_ids(path):
    if path.name in CREW_ID_MODULES:
        return
    for node in ast.walk(_tree(path)):
        if isinstance(node, ast.Constant) and isinstance(node.value, str):
            hits = [cid for cid in CREW_IDS if cid in node.value]
            assert not hits, f"{path.name}:{node.lineno} hard-codes crew id {hits}"


def _catalog_tag_ids():
    doc = yaml.safe_load((PACKAGE_DIR / "data" / "tag_catalog.yaml").read_text(encoding="utf-8"))
    return set(doc)


FALLBACK_CONSTANTS = {"FALLBACK_UNKNOWN", "FALLBACK_CRITICAL"}


@pytest.mark.parametrize("path", SOURCES, ids=lambda p: p.name)
def test_no_hard_coded_tag_ids(path):
    """Tag ids live in tag_catalog.yaml; only tags.FALLBACK_* may name one in code."""
    tag_ids = _catalog_tag_ids()
    tree = _tree(path)
    allowed = set()
    if path.name == "tags.py":
        for node in tree.body:
            if (isinstance(node, ast.Assign) and len(node.targets) == 1
                    and isinstance(node.targets[0], ast.Name) and node.targets[0].id in FALLBACK_CONSTANTS):
                allowed.add(id(node.value))
    for node in ast.walk(tree):
        if isinstance(node, ast.Constant) and isinstance(node.value, str) and id(node) not in allowed:
            hits = [t for t in tag_ids if t in node.value]
            assert not hits, f"{path.name}:{node.lineno} hard-codes tag id {hits}"


def test_detectors_catch_violations():
    bad = ast.parse("CACHE = {}\nITEMS = [1]\nOK = (1, 2)\nS = set()\n__all__ = ['exported']\n")
    flagged = [n.targets[0].id for n in _module_mutable_assignments(bad)]
    assert flagged == ["CACHE", "ITEMS", "S"]
    assert "issue_writer" in set(_names(ast.parse("store.issue_writer()")))
