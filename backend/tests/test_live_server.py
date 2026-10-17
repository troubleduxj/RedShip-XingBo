"""WebSocket server (P5 plan §4 connection rules, §8.1): a real websockets client against
StageServer on 127.0.0.1 with an OS-assigned port. Broadcast traffic is produced by calling
session.control / session.director directly (deterministic); one test runs real rounds."""
import asyncio
import contextlib
import json
import time

import pytest
from websockets.asyncio.client import connect
from websockets.exceptions import ConnectionClosed, InvalidStatus

from redship_engine import rule_engine
from redship_engine.config import load_config
from redship_engine.live import cli_serve, serve_config
from redship_engine.live.clock import RealClock
from redship_engine.live.server import (CLOSE_BAD_MESSAGE, CLOSE_HELLO_TIMEOUT, CLOSE_RATE_LIMITED,
                                        CLOSE_TRY_AGAIN, CLOSE_UNAUTHORIZED, RATE_CLOSE_SECONDS, StageServer)
from redship_engine.live.session import LiveSession
from redship_engine.narrative import providers
from redship_engine.narrative.llm_client import NarrativeClient
from redship_engine.state_store import StateStore
from tests.live_samples import FAST_LLM, make_session
from tests.narrative_samples import write_llm

TOKEN = "test-ws-token-0123456789"
TIMEOUT = 5
ALLOWED_ORIGIN = "http://localhost:5173"


@contextlib.asynccontextmanager
async def running(tmp_path, server=None, token=None, rate_close=RATE_CLOSE_SECONDS):
    """(session, url, StageServer) with server overrides on top of port 0."""
    overrides = {"server": {"port": 0, **(server or {})}}
    session, clock, engine, cfg, out = make_session(tmp_path, auto=False, serve=overrides)
    environ = {"REDSHIP_WS_TOKEN": token} if token else {}
    scfg = serve_config.load_serve_config(None, cfg, overrides=overrides, environ=environ)
    stage = StageServer(session, scfg, rate_close_seconds=rate_close)
    host, port = await stage.start()
    try:
        yield session, f"ws://{host}:{port}{scfg.raw['server']['path']}", stage
    finally:
        await stage.close()


def _open(url, **kwargs):
    return connect(url, proxy=None, open_timeout=TIMEOUT, **kwargs)


async def send(ws, **message):
    await ws.send(json.dumps({"v": 1, **message}))


async def recv(ws):
    return json.loads(await asyncio.wait_for(ws.recv(), TIMEOUT))


async def greet(ws, role="stage", **fields):
    """hello -> (hello_ack, snapshot)."""
    await send(ws, type="hello", role=role, **fields)
    ack = await recv(ws)
    assert ack["type"] == "hello_ack", ack
    snapshot = await recv(ws)
    assert snapshot["type"] == "snapshot", snapshot
    return ack, snapshot


async def close_code(ws):
    """Read until the server closes; returns the close code it sent."""
    try:
        while True:
            await asyncio.wait_for(ws.recv(), TIMEOUT)
    except ConnectionClosed as exc:
        return exc.rcvd.code if exc.rcvd is not None else None


async def until_type(ws, kind):
    while True:
        msg = await recv(ws)
        if msg["type"] == kind:
            return msg


# ---------------------------------------------------------------- binding


def test_default_bind_is_loopback(tmp_path):
    cfg = load_config(milestone=2)
    assert serve_config.load_serve_config(None, cfg, environ={}).raw["server"]["host"] == "127.0.0.1"

    async def go():
        async with running(tmp_path) as (_, url, stage):
            return stage._server.sockets[0].getsockname()[0], url

    host, url = asyncio.run(go())
    assert host == "127.0.0.1" and url.startswith("ws://127.0.0.1:")


def test_non_loopback_needs_allow_remote(capsys):
    assert cli_serve.is_loopback("127.0.0.1") and cli_serve.is_loopback("localhost") and cli_serve.is_loopback("::1")
    assert not cli_serve.is_loopback("0.0.0.0") and not cli_serve.is_loopback("192.168.1.5")
    assert cli_serve.main(["--host", "0.0.0.0", "--port", "0"]) == 1
    assert "--allow-remote" in capsys.readouterr().err


def test_remote_without_token_warns_about_debug_role():
    plain = cli_serve.remote_warnings("0.0.0.0", False, "REDSHIP_WS_TOKEN")
    assert len(plain) == 2 and "never expose it to the internet" in plain[0]
    assert "debug role" in plain[1] and "pause" in plain[1] and "--require-token" in plain[1]
    assert "REDSHIP_WS_TOKEN" in plain[1]
    with_token = cli_serve.remote_warnings("0.0.0.0", True, "REDSHIP_WS_TOKEN")
    assert with_token == plain[:1]


# ---------------------------------------------------------------- handshake / hello


def test_token_missing_wrong_and_right(tmp_path):
    async def go():
        out = {}
        async with running(tmp_path, token=TOKEN) as (_, url, _stage):
            async with _open(url) as ws:
                await send(ws, type="hello", role="stage")
                out["missing"] = (await recv(ws), await close_code(ws))
            async with _open(url) as ws:
                await send(ws, type="hello", role="stage", token="wrong-token-value")
                out["wrong"] = (await recv(ws), await close_code(ws))
            async with _open(url) as ws:
                out["right"] = await greet(ws, token=TOKEN)
        return out

    out = asyncio.run(go())
    for case in ("missing", "wrong"):
        error, code = out[case]
        assert error["type"] == "error" and error["code"] == "unauthorized" and code == CLOSE_UNAUTHORIZED
        assert TOKEN not in json.dumps(error)
    ack, snapshot = out["right"]
    assert ack["auth"] == "token" and ack["seq"] == 0 and ack["protocol"] == "redship.stage"
    assert TOKEN not in json.dumps(ack) + json.dumps(snapshot)


def test_token_field_ignored_without_token(tmp_path):
    async def go():
        async with running(tmp_path) as (_, url, _stage):
            async with _open(url) as ws:
                return await greet(ws, token="anything-goes")

    ack, _ = asyncio.run(go())
    assert ack["auth"] == "none"


def test_origin_whitelist(tmp_path):
    async def go():
        async with running(tmp_path) as (_, url, _stage):
            with pytest.raises(InvalidStatus) as bad:
                async with _open(url, origin="http://evil.example"):
                    pass
            async with _open(url, origin=ALLOWED_ORIGIN) as ws:
                allowed = await greet(ws)
            async with _open(url) as ws:            # no Origin header (non-browser client)
                missing = await greet(ws)
            return bad.value.response.status_code, allowed, missing

    status, allowed, missing = asyncio.run(go())
    assert status == 403
    assert allowed[0]["type"] == "hello_ack" and missing[0]["type"] == "hello_ack"


def test_wrong_path_404(tmp_path):
    async def go():
        async with running(tmp_path) as (_, url, _stage):
            with pytest.raises(InvalidStatus) as bad:
                async with _open(url.replace("/ws/stage", "/ws/live")):
                    pass
            return bad.value.response.status_code

    assert asyncio.run(go()) == 404


def test_hello_timeout_4408(tmp_path):
    async def go():
        async with running(tmp_path, server={"hello_timeout_seconds": 0.3}) as (_, url, _stage):
            async with _open(url) as ws:
                return await close_code(ws)

    assert asyncio.run(go()) == CLOSE_HELLO_TIMEOUT


def test_version_2_closes_4400(tmp_path):
    async def go():
        async with running(tmp_path) as (_, url, _stage):
            async with _open(url) as ws:
                await ws.send(json.dumps({"type": "hello", "v": 2, "role": "stage"}))
                first = (await recv(ws), await close_code(ws))
            async with _open(url) as ws:
                await greet(ws)
                await ws.send(json.dumps({"type": "ping", "v": 2}))
                later = (await recv(ws), await close_code(ws))
            return first, later

    for error, code in asyncio.run(go()):
        assert error["code"] == "unsupported_version" and code == CLOSE_BAD_MESSAGE


def test_first_message_must_be_hello(tmp_path):
    async def go():
        async with running(tmp_path) as (_, url, _stage):
            async with _open(url) as ws:
                await send(ws, type="ping")
                return await recv(ws), await close_code(ws)

    error, code = asyncio.run(go())
    assert error["code"] == "bad_message" and code == CLOSE_BAD_MESSAGE


def test_max_clients_1013(tmp_path):
    async def go():
        async with running(tmp_path, server={"max_clients": 1}) as (_, url, _stage):
            async with _open(url) as first:
                await greet(first)
                async with _open(url) as second:
                    return await recv(second), await close_code(second)

    error, code = asyncio.run(go())
    assert error["code"] == "server_busy" and code == CLOSE_TRY_AGAIN


# ---------------------------------------------------------------- limits


def test_oversized_message_1009(tmp_path):
    async def go():
        async with running(tmp_path) as (_, url, _stage):
            async with _open(url) as ws:
                await greet(ws)
                await ws.send(json.dumps({"type": "ping", "v": 1, "pad": "x" * 5000}))
                return await close_code(ws)

    assert asyncio.run(go()) == 1009


def test_invalid_messages_error_then_4400(tmp_path):
    rate = {"messages_per_second": 50, "burst": 100, "max_invalid": 3}

    async def go():
        async with running(tmp_path, server={"rate_limit": rate}) as (_, url, _stage):
            async with _open(url) as ws:
                await greet(ws)
                await ws.send("{not json")
                first = await recv(ws)
                await send(ws, type="set_stress", crew="x", value=100)
                second = await recv(ws)
                await send(ws, type="ping")               # still connected
                pong = await recv(ws)
                await send(ws, type="vote", event_id="E", option_id="E", user_id="u1")
                third = await recv(ws)
                return first, second, pong, third, await close_code(ws)

    first, second, pong, third, code = asyncio.run(go())
    assert [m["code"] for m in (first, second, third)] == ["bad_message"] * 3
    assert pong["type"] == "pong" and pong["seq"] == 0
    assert code == CLOSE_BAD_MESSAGE


def test_rate_limit_drops_and_errors(tmp_path):
    rate = {"messages_per_second": 1, "burst": 2, "max_invalid": 20}

    async def go():
        async with running(tmp_path, server={"rate_limit": rate}) as (_, url, _stage):
            async with _open(url) as ws:
                await greet(ws)
                for _ in range(5):
                    await send(ws, type="ping")
                got = [await recv(ws) for _ in range(3)]
                with pytest.raises(asyncio.TimeoutError):
                    await asyncio.wait_for(ws.recv(), 0.3)     # the rest were dropped silently
                return got

    got = asyncio.run(go())
    assert [m["type"] for m in got] == ["pong", "pong", "error"]
    assert got[2]["code"] == "rate_limited"


def test_rate_limit_sustained_closes_4429(tmp_path):
    rate = {"messages_per_second": 1, "burst": 1, "max_invalid": 20}

    async def go():
        async with running(tmp_path, server={"rate_limit": rate}, rate_close=0.4) as (_, url, _stage):
            async with _open(url) as ws:
                await greet(ws)
                end = time.monotonic() + 3
                try:
                    while time.monotonic() < end:
                        await send(ws, type="ping")
                        await asyncio.sleep(0.02)
                except ConnectionClosed:
                    pass
                return await close_code(ws)

    assert asyncio.run(go()) == CLOSE_RATE_LIMITED


def test_send_queue_overflow_closes_1013(tmp_path):
    async def go():
        async with running(tmp_path, server={"send_queue_max": 2}) as (session, url, _stage):
            async with _open(url) as ws:
                await greet(ws)
                for _ in range(5):                    # no await: the sender cannot drain in between
                    session.director({"cmd": "auto"})
                return await close_code(ws)

    assert asyncio.run(go()) == CLOSE_TRY_AGAIN


# ---------------------------------------------------------------- roles / broadcast / reconnect


def test_controls_need_debug_role(tmp_path):
    async def go():
        async with running(tmp_path) as (session, url, _stage):
            async with _open(url) as stage_ws, _open(url) as debug_ws:
                stage_ack, stage_snap = await greet(stage_ws)
                debug_ack, debug_snap = await greet(debug_ws, role="debug")
                await send(stage_ws, type="control", action="pause")
                denied_control = await recv(stage_ws)
                await send(stage_ws, type="director", cmd="auto")
                denied_director = await recv(stage_ws)
                paused_after_denied = session.paused
                await send(debug_ws, type="control", action="pause")
                control = await until_type(debug_ws, "control_state")
                await send(debug_ws, type="director", cmd="focus_room", room="bridge")
                director = await until_type(debug_ws, "director")
                seen_by_stage = [await recv(stage_ws), await recv(stage_ws)]
                return (stage_ack, stage_snap, debug_ack, debug_snap, denied_control, denied_director,
                        paused_after_denied, control, director, seen_by_stage, session.paused)

    (stage_ack, stage_snap, debug_ack, debug_snap, denied_control, denied_director, paused_after_denied,
     control, director, seen_by_stage, paused) = asyncio.run(go())
    assert not stage_ack["controls"] and debug_ack["controls"]
    assert "state_hash" not in stage_snap and "state_hash" in debug_snap
    assert denied_control["code"] == "forbidden" and denied_director["code"] == "forbidden"
    assert paused_after_denied is False
    assert control["paused"] is True and paused is True
    assert director["cmd"] == "focus_room" and director["room"] == "bridge" and director["hold_ms"] == 20000
    assert [m["type"] for m in seen_by_stage] == ["control_state", "director"]


def test_vote_ack(tmp_path):
    async def go():
        async with running(tmp_path) as (_, url, _stage):
            async with _open(url) as ws:
                await greet(ws)
                await send(ws, type="vote", event_id="EVT_NONE", option_id="A", user_id="sim-1")
                return await recv(ws)

    ack = asyncio.run(go())
    assert ack["type"] == "vote_ack" and ack["seq"] == 0
    assert ack["accepted"] is False and ack["reason"] == "unknown_event"


def test_broadcast_to_many_clients(tmp_path):
    async def go():
        async with running(tmp_path) as (session, url, _stage):
            async with _open(url) as a, _open(url) as b, _open(url) as c:
                for ws in (a, b, c):
                    await greet(ws)
                sent = session.director({"cmd": "deck", "deck": "B"})
                got = [await recv(ws) for ws in (a, b, c)]
                return sent, got

    sent, got = asyncio.run(go())
    assert all(m == sent for m in got)


def test_reconnect_snapshot_first_and_seq_continuous(tmp_path):
    async def go():
        async with running(tmp_path) as (session, url, _stage):
            async with _open(url) as ws:
                await greet(ws)
                session.director({"cmd": "auto"})
                last = (await recv(ws))["seq"]
            for _ in range(3):                         # missed while disconnected
                session.director({"cmd": "auto"})
            async with _open(url) as ws:
                await send(ws, type="hello", role="stage", last_seq=last)
                ack = await recv(ws)
                first = await recv(ws)
                for _ in range(2):
                    session.director({"cmd": "auto"})
                after = [await recv(ws), await recv(ws)]
            return last, ack, first, after

    last, ack, first, after = asyncio.run(go())
    assert ack["type"] == "hello_ack"
    assert first["type"] == "snapshot" and first["seq"] >= last
    assert [m["seq"] for m in after] == [first["seq"] + 1, first["seq"] + 2]


def test_rounds_flow_with_real_clock(tmp_path):
    async def go():
        overrides = {"server": {"port": 0}, "clock": {"tick_seconds": 1, "time_scale": 20}}
        cfg = load_config(milestone=2)
        llm_cfg = write_llm(tmp_path, cfg, FAST_LLM, name="llm_live.yaml")
        scfg = serve_config.load_serve_config(None, cfg, overrides=overrides, environ={})
        engine = rule_engine.build_engine(cfg, StateStore.from_config(cfg))
        client = NarrativeClient(providers.build_provider(llm_cfg, cfg, seed=cfg.seed), llm_cfg, cfg)
        session = LiveSession(engine, cfg, llm_cfg, client, scfg, RealClock(), tmp_path / "out")
        stage = StageServer(session, scfg)
        host, port = await stage.start()
        try:
            async with _open(f"ws://{host}:{port}/ws/stage") as ws:
                _, snapshot = await greet(ws)
                runner = asyncio.ensure_future(session.run(3))
                seqs, rounds = [], []
                while len(rounds) < 3:
                    msg = await recv(ws)
                    seqs.append(msg["seq"])
                    if msg["type"] == "round":
                        rounds.append(msg["round"])
                await runner
                return snapshot, seqs, rounds
        finally:
            await stage.close()

    snapshot, seqs, rounds = asyncio.run(go())
    assert rounds == [1, 2, 3]
    assert seqs == list(range(snapshot["seq"] + 1, snapshot["seq"] + 1 + len(seqs)))
    assert (tmp_path / "out" / "simulation_out.csv").is_file()
