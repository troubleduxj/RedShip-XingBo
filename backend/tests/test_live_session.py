"""LiveSession state machine on a FakeClock (P5 plan §3.3 / §3.6 / §8.1)."""
import asyncio
import json

import pytest

from redship_engine.live import protocol
from redship_engine.live.danmaku import DanmakuMessage
from redship_engine.live.partial_json import extract_partial_string
from redship_engine.narrative.snapshot_builder import state_hash
from tests.live_samples import (
    drain, drive, first_vote_round, make_session, plain_hashes, write_fast_forward)

ROUNDS = 30


@pytest.fixture(scope="module")
def event_round():
    return first_vote_round()


def _run_auto(tmp_path, rounds, **kwargs):
    session, clock, engine, cfg, out = make_session(tmp_path, **kwargs)
    sub = session.subscribe()
    asyncio.run(session.run(rounds))
    return session, drain(sub), engine, cfg, out


def _event_messages(messages, round_no):
    """Messages from the event_preview of round_no to its round message."""
    start = next(i for i, m in enumerate(messages) if m["type"] == "event_preview" and m["round"] == round_no)
    end = next(i for i, m in enumerate(messages) if m["type"] == "round" and m["round"] == round_no)
    return messages[start:end + 1]


# ---------------------------------------------------------------- partial JSON

def test_partial_json_every_prefix():
    obj = {"broadcast": "【薪】\"引号\" \\ 斜杠 \u00e9 😀", "narration": "第二段\n换行", "dialogue": []}
    text = json.dumps(obj, ensure_ascii=True)
    seen = {"broadcast": "", "narration": ""}
    for cut in range(len(text) + 1):
        for key in seen:
            part = extract_partial_string(text[:cut], key)
            if part is None:
                continue
            assert obj[key].startswith(part), (cut, key, part)
            assert len(part) >= len(seen[key])
            seen[key] = part
    assert seen == {"broadcast": obj["broadcast"], "narration": obj["narration"]}
    assert extract_partial_string('{"a": 1', "b") is None
    assert extract_partial_string("noise", "a") is None


# ---------------------------------------------------------------- timing

def test_quiet_rounds_follow_tick_seconds(tmp_path, event_round):
    session, messages, _, cfg, _ = _run_auto(tmp_path, event_round - 1)
    rounds = [m for m in messages if m["type"] == "round"]
    assert [m["round"] for m in rounds] == list(range(1, event_round))
    tick_ms = cfg.params["engine"]["tick_interval_seconds"] * 1000
    assert [m["ts"] for m in rounds] == [i * tick_ms for i in range(event_round - 1)]
    assert [m["seq"] for m in messages] == list(range(1, len(messages) + 1))


@pytest.mark.parametrize("scale", [1.0, 2.0])
def test_event_round_timeline(tmp_path, event_round, scale):
    session, messages, _, cfg, _ = _run_auto(tmp_path, event_round, serve={"clock": {"time_scale": scale}})
    seq = _event_messages(messages, event_round)
    t0 = seq[0]["ts"]
    assert t0 == (event_round - 1) * cfg.params["engine"]["tick_interval_seconds"] * 1000 / scale

    def at(kind, **match):
        return [m["ts"] - t0 for m in seq if m["type"] == kind and all(m.get(k) == v for k, v in match.items())]

    vote = cfg.params["vote"]
    ms = lambda s: int(s * 1000 / scale)   # noqa: E731
    types = [m["type"] for m in seq]
    assert types[0] == "event_preview" and seq[0]["preview_ms"] == ms(vote["preview_seconds"])
    assert "narration_delta" in types
    assert types.index("narration_delta") < types.index("narration_final") < types.index("vote_open")
    assert at("vote_open") == [ms(vote["preview_seconds"])]
    voting = at("vote_tally", phase="voting")
    assert voting[0] == ms(vote["preview_seconds"])
    assert len(voting) == vote["window_seconds"] * 4
    assert all(b - a == ms(0.25) for a, b in zip(voting, voting[1:]))
    buffer = at("vote_tally", phase="buffer")
    assert buffer[0] == ms(vote["preview_seconds"] + vote["window_seconds"])
    assert at("vote_result") == [ms(vote["preview_seconds"] + vote["window_seconds"] + vote["buffer_after_close"])]
    tail = types[types.index("vote_result"):]
    assert tail[:2] == ["vote_result", "round"]


def test_next_round_waits_for_result_hold(tmp_path, event_round):
    session, messages, _, cfg, _ = _run_auto(tmp_path, event_round + 1, serve={"clock": {"tick_seconds": 5}})
    result = next(m for m in messages if m["type"] == "vote_result")
    nxt = next(m for m in messages if m["type"] in ("round", "event_preview")
               and m["round"] == event_round + 1)
    assert nxt["ts"] - result["ts"] == 4000      # result_hold_seconds 4 > the rest of the 5 s tick


# ---------------------------------------------------------------- determinism and outputs

def test_no_votes_equals_fast_forward(tmp_path):
    session, messages, engine, cfg, out = _run_auto(tmp_path, ROUNDS)
    assert engine.hashes == plain_hashes(ROUNDS)
    assert all(call == {"chosen_option_id": None} for call in engine.calls)
    ff = write_fast_forward(tmp_path / "ff", ROUNDS)
    exp = cfg.params["export"]
    for name in (exp["csv_filename"], exp["jsonl_filename"]):
        assert (out / name).read_bytes() == (ff / name).read_bytes(), name
    narrative = (out / "narrative_log.jsonl").read_text(encoding="utf-8").splitlines()
    vote_log = [json.loads(line) for line in (out / "vote_log.jsonl").read_text(encoding="utf-8").splitlines()]
    events = [m for m in messages if m["type"] == "vote_result"]
    assert len(narrative) == len(vote_log) == len(events) > 0
    for entry in vote_log:
        assert entry["outcome"] == {"option_id": None, "source": "auto_agent_fallback"}
        assert "sim-" not in json.dumps(entry)
    assert all(m["source"] == "auto_agent_fallback" for m in events)


def test_watch_only_narrates_events_and_auto_resolves_without_vote_window(tmp_path, event_round):
    session, messages, engine, _, _ = _run_auto(tmp_path, event_round, watch_only=True)
    seq = _event_messages(messages, event_round)
    types = [message["type"] for message in seq]

    assert types[0] == "event_preview"
    assert "narration_final" in types
    assert "vote_open" not in types
    assert "vote_tally" not in types
    assert types.index("narration_final") < types.index("vote_result") < types.index("round")
    assert engine.calls[-1] == {"chosen_option_id": None}

    result = next(message for message in seq if message["type"] == "vote_result")
    assert result["source"] == "auto_agent"
    assert result["valid"] == 0
    assert any(message["type"] == "dialogue" and message["event_id"] == result["event_id"]
               for message in messages)
    assert all(protocol.validation_error(message, client=False) is None for message in messages)


def test_round_content(tmp_path, event_round):
    session, messages, _, cfg, _ = _run_auto(tmp_path, event_round)
    for m in messages:
        assert protocol.validation_error(m, client=False) is None
    rounds = [m for m in messages if m["type"] == "round"]
    crew_order = list(cfg.params["crew_order"])
    for m in rounds:
        assert [c["id"] for c in m["crew"]] == crew_order
        assert len(m["affinity"]["pairs"]) == 30
    systems = [m for m in messages if m["type"] == "xin" and m["kind"] == "system"]
    assert len(systems) == len(rounds) and systems[0]["text"].startswith("第1回合 · 舰时 06:00")
    seq = _event_messages(messages, event_round) + [m for m in messages if m["type"] in ("xin", "dialogue")]
    lines = [m for m in seq if m["type"] == "dialogue" and m["event_id"] is not None]
    assert lines and all(m["duration_ms"] >= 2500 for m in lines)
    actors = next(m for m in messages if m["type"] == "event_preview")["event"]["actors"]
    final_round = rounds[-1]
    for c in final_round["crew"]:
        if c["id"] in actors:
            assert c["intent"] == "event"
    results = [m for m in messages if m["type"] == "xin" and m["kind"] == "result"]
    assert results and "票数不足·自动决策" in results[0]["text"]
    ambient = [m for m in messages if m["type"] == "dialogue" and m["event_id"] is None]
    assert all(m["source"] == "template" and m["intent"] in ("meal", "rest") for m in ambient)


def test_fallback_narration_replaces(tmp_path, event_round):
    session, messages, _, _, _ = _run_auto(tmp_path, event_round,
                                           llm={"providers": {"mock": {"behavior": "invalid_json"}}})
    final = next(m for m in messages if m["type"] == "narration_final")
    assert final["fallback"] is True and final["replace"] is True
    lines = [m for m in messages if m["type"] == "dialogue" and m["event_id"] is not None]
    assert lines and all(m["source"] == "template" for m in lines)


def test_votes_decide(tmp_path, event_round):
    async def go():
        session, clock, engine, cfg, out = make_session(tmp_path, auto=False, serve={"clock": {"tick_seconds": 1}})
        sub = session.subscribe()
        task = asyncio.ensure_future(session.run(event_round))
        await drive(clock, lambda: session.phase == "voting")
        preview_msg = next(m for m in drain(sub) if m["type"] == "vote_open")
        enabled = [o["option_id"] for o in preview_msg["options"] if o["enabled"]]
        target = enabled[-1]
        event_id = preview_msg["event_id"]
        acks = [session.submit_vote(f"sim-{i}", event_id, target) for i in range(5)]
        dup = session.submit_vote("sim-0", event_id, enabled[0])
        await drive(clock, lambda: task.done())
        return acks, dup, drain(sub), engine, out, target

    acks, dup, messages, engine, out, target = asyncio.run(go())
    assert all(a.accepted for a in acks) and dup.reason == "duplicate"
    result = next(m for m in messages if m["type"] == "vote_result")
    assert (result["source"], result["chosen_option"], result["valid"]) == ("vote", target, 5)
    assert engine.calls[-1] == {"chosen_option_id": target}
    record = json.loads((out / "simulation_log.jsonl").read_text(encoding="utf-8").splitlines()[-1])
    assert record["event"]["chosen_option"] == target and record["event"]["decision_source"] == "vote"
    round_msg = next(m for m in messages if m["type"] == "round" and m["round"] == event_round)
    assert round_msg["decision"]["source"] == "vote"


def test_pause_resume_freezes_remaining(tmp_path, event_round):
    async def go():
        session, clock, engine, cfg, out = make_session(tmp_path, auto=False, serve={"clock": {"tick_seconds": 1}})
        sub = session.subscribe()
        task = asyncio.ensure_future(session.run(event_round))
        await drive(clock, lambda: session.phase == "voting")
        await clock.advance(5.0)
        state = session.control("pause")
        frozen = session.snapshot("stage")["phase"]["remaining_ms"]
        drain(sub)
        await clock.advance(120.0)
        during = drain(sub)
        still = session.snapshot("stage")["phase"]
        ack = session.submit_vote("sim-p", session.snapshot("stage")["event"]["event"]["event_id"], "A")
        session.control("resume")
        await clock.advance(frozen / 1000 - 0.1)
        phase_before_end = session.phase
        await drive(clock, lambda: task.done())
        return state, frozen, during, still, ack, phase_before_end, drain(sub)

    state, frozen, during, still, ack, phase_before_end, rest = asyncio.run(go())
    assert state["type"] == "control_state" and state["paused"] is True and state["phase"] == "voting"
    assert 0 < frozen <= 25000 - 5000 + 250
    assert [m["type"] for m in during] == []                 # no tallies while paused
    assert still == {"name": "voting", "remaining_ms": frozen, "paused": True}
    assert ack.accepted                                      # votes are still taken while paused
    assert phase_before_end == "voting"
    assert any(m["type"] == "vote_result" for m in rest)


def test_pause_without_running_wait_shows_no_stale_remaining(tmp_path, event_round):
    async def go():
        session, clock, engine, cfg, out = make_session(tmp_path, auto=False, serve={"clock": {"tick_seconds": 1}})
        task = asyncio.ensure_future(session.run(event_round))
        await drive(clock, lambda: session.phase == "voting")
        await clock.advance(5.0)
        session.control("pause")
        stale = session.snapshot("stage")["phase"]["remaining_ms"]
        session.control("resume")
        await drive(clock, lambda: task.done())
        # Between waits (e.g. stage 1 / 2 narration) nothing counts down.
        assert session._deadline is None
        session.control("pause")
        return stale, session.snapshot("stage")["phase"]

    stale, phase = asyncio.run(go())
    assert stale > 0
    assert phase["remaining_ms"] == 0 and phase["paused"] is True


def test_step_plays_one_round_and_stays_paused(tmp_path, event_round):
    async def go():
        session, clock, engine, cfg, out = make_session(tmp_path, auto=False)
        session.control("pause")
        sub = session.subscribe()
        task = asyncio.ensure_future(session.run(event_round + 2))
        await clock.advance(1000.0)
        idle = session.rounds_done
        done = []
        for _ in range(event_round):
            session.control("step")
            for _ in range(50):
                await clock.advance(0)
                if session.rounds_done > (done[-1] if done else 0):
                    break
            done.append(session.rounds_done)
        paused = session.paused
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass
        return idle, done, paused, clock.now(), drain(sub)

    idle, done, paused, now, messages = asyncio.run(go())
    assert idle == 0
    assert done == list(range(1, event_round + 1))
    assert paused is True and now == 1000.0
    result = next(m for m in messages if m["type"] == "vote_result")
    assert result["source"] == "auto_agent_fallback"


def test_snapshot_roles_and_seq(tmp_path, event_round):
    async def go():
        session, clock, engine, cfg, out = make_session(tmp_path, auto=False, serve={"clock": {"tick_seconds": 1}})
        task = asyncio.ensure_future(session.run(event_round))
        await drive(clock, lambda: session.phase == "voting")
        stage, debug = session.snapshot("stage"), session.snapshot("debug")
        hashed = state_hash(engine.view())
        await drive(clock, lambda: task.done())
        return stage, debug, hashed, session.seq

    stage, debug, hashed, last_seq = asyncio.run(go())
    assert "state_hash" not in stage and debug["state_hash"] == hashed
    assert stage["event"]["event"]["event_id"] and stage["event"]["options"]
    assert stage["phase"]["name"] == "voting" and stage["seq"] <= last_seq
    assert protocol.validation_error(debug, client=False) is None


def test_director_is_validated_and_broadcast(tmp_path):
    session, clock, engine, cfg, out = make_session(tmp_path)
    sub = session.subscribe()
    msg = session.director({"type": "director", "v": 1, "cmd": "follow", "crew": cfg.params["crew_order"][0]})
    assert msg["hold_ms"] == 20000 and drain(sub) == [msg]
    with pytest.raises(protocol.ProtocolError):
        session.director({"cmd": "focus_room"})
    with pytest.raises(protocol.ProtocolError):
        session.control("explode")
    assert engine.calls == []


def test_danmaku_votes_dedupe_by_prefix(tmp_path, event_round):
    async def go():
        session, clock, engine, cfg, out = make_session(tmp_path, auto=False, serve={"clock": {"tick_seconds": 1}})
        task = asyncio.ensure_future(session.run(event_round))
        assert session.submit_danmaku(DanmakuMessage("u1", "A")) is None      # nothing open yet
        await drive(clock, lambda: session.phase == "voting")
        acks = [session.submit_danmaku(DanmakuMessage(user, text))
                for user, text in (("u1", "A"), ("u1", "选B"), ("u2", "hello"), ("u3", "投 a"))]
        counts = session.snapshot("stage")["event"]["tally"]
        await drive(clock, lambda: task.done())
        return acks, counts

    acks, counts = asyncio.run(go())
    assert acks[0].accepted and acks[0].user_id == "dm:u1"
    assert acks[1].reason == "duplicate" and acks[2] is None and acks[3].accepted
    assert counts["valid"] == 2


def test_bounded_subscription_overflows(tmp_path, event_round):
    session, clock, engine, cfg, out = make_session(tmp_path)
    small = session.subscribe(maxsize=3)
    asyncio.run(session.run(2))
    assert small.overflowed and small not in session._subs
