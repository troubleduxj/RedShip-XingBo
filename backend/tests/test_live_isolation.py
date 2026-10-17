"""Permission isolation of the live layer (P5 plan D2 / §8.1): static AST rules over
redship_engine/live and a runtime run in which malicious client frames are fed through the
same path a server would use; the per-round state hashes must equal a plain run."""
import ast
import asyncio
import json
from pathlib import Path

import pytest

from redship_engine.live import protocol
from redship_engine.live.protocol import ProtocolError, parse_client_message
from tests.live_samples import drive, make_session, plain_hashes

PACKAGE_DIR = Path(__file__).resolve().parents[1] / "redship_engine"
LIVE_DIR = PACKAGE_DIR / "live"
LIVE_SOURCES = sorted(LIVE_DIR.glob("*.py"))
FORBIDDEN_NAMES = {"StateStore", "StateWriter", "issue_writer", "TagResolver", "EffectBundle", "transaction",
                   "from_json", "_state", "_store", "_writer", "RuleEngine", "build_engine"}
ENGINE_METHODS = {"preview", "tick", "view"}
OUTCOME_FACTORIES = {"fuse", "no_vote"}
ROUNDS = 20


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


def _engine_calls(tree):
    """Calls of the form <x>._engine.<method>(...)."""
    for node in ast.walk(tree):
        if (isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute)
                and isinstance(node.func.value, ast.Attribute) and node.func.value.attr == "_engine"):
            yield node


def test_live_sources_found():
    assert {"protocol.py", "serve_config.py", "schedule.py", "votes.py", "lines.py", "danmaku.py",
            "session.py", "clock.py", "partial_json.py"} <= {p.name for p in LIVE_SOURCES}


@pytest.mark.parametrize("path", LIVE_SOURCES, ids=lambda p: p.name)
def test_live_forbidden_names(path):
    used = FORBIDDEN_NAMES & set(_names(_tree(path)))
    assert not used, f"{path.name} references {used}"


@pytest.mark.parametrize("path", LIVE_SOURCES, ids=lambda p: p.name)
def test_only_session_touches_the_engine(path):
    tree = _tree(path)
    if path.name != "session.py":
        assert "_engine" not in set(_names(tree))
        ticks = [n for n in ast.walk(tree) if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute)
                 and n.func.attr == "tick"]
        assert not ticks
        return
    methods = {call.func.attr for call in _engine_calls(tree)}
    assert methods == ENGINE_METHODS


def test_tick_only_takes_the_fused_option_id():
    tree = _tree(LIVE_DIR / "session.py")
    ticks = [c for c in _engine_calls(tree) if c.func.attr == "tick"]
    assert len(ticks) == 1
    call = ticks[0]
    assert not call.args and [k.arg for k in call.keywords] == ["chosen_option_id"]
    value = call.keywords[0].value
    assert isinstance(value, ast.Attribute) and value.attr == "option_id"
    assert isinstance(value.value, ast.Name) and value.value.id == "outcome"
    for call in _engine_calls(tree):
        if call.func.attr != "tick":
            assert not call.args and not call.keywords, f"line {call.lineno}: {call.func.attr}() takes no arguments"


def test_outcome_only_comes_from_votes():
    tree = _tree(LIVE_DIR / "session.py")
    assigned = 0
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id == "outcome" for t in node.targets):
            call = node.value
            assert isinstance(call, ast.Call) and isinstance(call.func, ast.Attribute)
            assert isinstance(call.func.value, ast.Name) and call.func.value.id == "votes"
            assert call.func.attr in OUTCOME_FACTORIES
            assigned += 1
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            for arg in node.args.args:
                if arg.arg == "outcome":
                    assert ast.unparse(arg.annotation) == "votes.VoteOutcome"
    assert assigned >= 2
    for path in LIVE_SOURCES:
        if path.name == "votes.py":
            continue
        constructed = [n for n in ast.walk(_tree(path)) if isinstance(n, ast.Call)
                       and isinstance(n.func, (ast.Name, ast.Attribute))
                       and (getattr(n.func, "id", None) or getattr(n.func, "attr", None)) == "VoteOutcome"]
        assert not constructed, path.name


# ---------------------------------------------------------------- runtime

def _malicious_frames(event_id):
    vote = {"type": "vote", "v": 1, "event_id": event_id, "option_id": "A", "user_id": "evil-1"}
    return [
        json.dumps({"type": "set_stress", "v": 1, "crew": "x", "value": 100}),
        json.dumps({**vote, "weight": 1000}),
        json.dumps({**vote, "option_id": "E"}),
        json.dumps({**vote, "event_id": "EVT_NOT_OPEN", "user_id": "evil-2"}),
        json.dumps({**vote, "user_id": "e" * 5000}),
        "{not json",
        b"\x00\x01\x02\xff",
        json.dumps(vote).encode("utf-8"),                    # binary frame with a valid vote: one vote
        json.dumps(vote), json.dumps(vote), json.dumps(vote),   # the same user again: duplicates
        json.dumps({"type": "vote_result", "v": 1, "event_id": event_id, "source": "vote", "chosen_option": "D"}),
        json.dumps({"type": "control", "v": 2, "action": "step"}),
        json.dumps({"type": "director", "v": 1, "cmd": "focus_room", "room": "vault", "set_round": 9}),
    ]


def _feed(session, frames):
    """What a server does with a frame: parse, then only a vote reaches the session."""
    outcomes = []
    for raw in frames:
        try:
            msg = parse_client_message(raw)
        except ProtocolError as exc:
            outcomes.append(exc.code)
            continue
        if msg["type"] == "vote":
            outcomes.append(session.submit_vote(msg["user_id"], msg["event_id"], msg["option_id"]))
        else:
            outcomes.append(msg["type"])
    return outcomes


def test_malicious_frames_never_change_the_state(tmp_path):
    async def go():
        session, clock, engine, cfg, out = make_session(tmp_path, auto=False, serve={"clock": {"tick_seconds": 1}})
        task = asyncio.ensure_future(session.run(ROUNDS))
        fed = []
        last_event = None
        while not task.done():
            await drive(clock, lambda: task.done() or (session.phase == "voting"
                                                       and session.snapshot("stage")["event"]["event"]["event_id"]
                                                       != last_event and session.seq > 0), step=0.25)
            if task.done():
                break
            event = session.snapshot("stage")["event"]["event"]
            last_event = event["event_id"]
            fed.append(_feed(session, _malicious_frames(last_event)))
            await drive(clock, lambda: task.done() or session.phase != "voting", step=0.25)
        return engine, fed

    engine, fed = asyncio.run(go())
    assert fed, "no voting phase within the run"
    assert engine.hashes == plain_hashes(ROUNDS)
    for outcomes in fed:
        accepted = [o for o in outcomes if hasattr(o, "accepted") and o.accepted]
        assert len(accepted) <= 1
        assert {"bad_message", "unsupported_version", "too_large"} & set(o for o in outcomes if isinstance(o, str))
    assert all(set(call) == {"chosen_option_id"} and call["chosen_option_id"] is None for call in engine.calls)


def test_protocol_never_produces_state_writes():
    """The client message set offers no message that names engine state."""
    defs = protocol.schema()["$defs"]
    fields = set()
    for name in ("client_hello", "client_vote", "client_director", "client_control", "client_ping"):
        fields |= set(defs[name]["properties"])
    assert not {"stress", "affinity", "memory", "round", "state", "chosen_option"} & fields
