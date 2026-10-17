"""redship.stage protocol v1: schema, shared fixtures, builders, client parsing (P5 §4, D8)."""
import json
from pathlib import Path

import jsonschema
import pytest

from redship_engine.config import load_config, thaw
from redship_engine.live import protocol
from redship_engine.live.protocol import ProtocolError, parse_client_message

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "ws"
SERVER = sorted((FIXTURES / "server").glob("*.json"))
CLIENT = sorted((FIXTURES / "client").glob("*.json"))
INVALID = sorted((FIXTURES / "invalid").glob("*.json"))


def _load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def test_schema_is_valid_draft_2020_12():
    jsonschema.Draft202012Validator.check_schema(thaw(protocol.schema()))
    assert thaw(protocol.schema())["$schema"] == "https://json-schema.org/draft/2020-12/schema"


def test_protocol_constants():
    assert protocol.PROTOCOL == "redship.stage"
    assert protocol.PROTOCOL_VERSION == 1


def test_enums_follow_params():
    cfg = load_config(milestone=2)
    defs = thaw(protocol.schema())["$defs"]
    assert defs["crew_id"]["enum"] == list(cfg.params["crew_order"])
    assert defs["room_id"]["enum"] == list(cfg.params["world"]["room_ids"])
    assert defs["intent"]["enum"] == list(cfg.params["world"]["activity_intents"])
    assert defs["stress_tier"]["enum"] == list(cfg.params["stress"]["bands"])


def test_fixture_sets_are_complete():
    assert {p.stem for p in SERVER} == protocol.SERVER_TYPES
    assert {_load(p)["type"] for p in CLIENT} == protocol.CLIENT_TYPES
    assert len(INVALID) >= 10


@pytest.mark.parametrize("path", SERVER, ids=lambda p: p.stem)
def test_server_fixtures_valid(path):
    msg = _load(path)
    assert protocol.validation_error(msg, client=False) is None
    assert protocol.is_valid(msg)


@pytest.mark.parametrize("path", CLIENT, ids=lambda p: p.stem)
def test_client_fixtures_parse(path):
    raw = path.read_text(encoding="utf-8")
    assert thaw(parse_client_message(raw)) == json.loads(raw)
    assert protocol.is_valid(json.loads(raw))


@pytest.mark.parametrize("path", INVALID, ids=lambda p: p.stem)
def test_invalid_fixtures_rejected(path):
    raw = path.read_text(encoding="utf-8")
    assert not protocol.is_valid(json.loads(raw))
    with pytest.raises(ProtocolError) as info:
        parse_client_message(raw)
    assert info.value.code in {"bad_message", "unsupported_version"}


def test_version_2_is_unsupported_version():
    with pytest.raises(ProtocolError) as info:
        parse_client_message((FIXTURES / "invalid" / "version_2.json").read_text(encoding="utf-8"))
    assert info.value.code == "unsupported_version"


def test_size_limit_before_json():
    raw = "{" * 5000              # not JSON either: the byte check must come first
    with pytest.raises(ProtocolError) as info:
        parse_client_message(raw, max_bytes=4096)
    assert info.value.code == "too_large"
    multi = json.dumps({"type": "hello", "v": 1, "role": "stage", "client_name": "薪" * 30}, ensure_ascii=False)
    assert len(multi) < 100 < len(multi.encode("utf-8"))
    with pytest.raises(ProtocolError) as info:
        parse_client_message(multi, max_bytes=100)
    assert info.value.code == "too_large"


@pytest.mark.parametrize("raw", [b"\xff\xfe\x00", "not json", "", "42", "null", b'{"type": "ping", "v": 1'])
def test_garbage_is_bad_message(raw):
    with pytest.raises(ProtocolError) as info:
        parse_client_message(raw)
    assert info.value.code == "bad_message"


def test_binary_frame_with_json_is_parsed():
    assert parse_client_message(b'{"type": "ping", "v": 1}')["type"] == "ping"


def test_error_detail_never_echoes_values():
    secret = "tok-very-secret-value"
    raw = json.dumps({"type": "hello", "v": 1, "role": "stage", "token": secret, "evil": secret})
    with pytest.raises(ProtocolError) as info:
        parse_client_message(raw)
    assert secret not in str(info.value)


def test_builders_produce_valid_messages():
    seqd = {"seq": 3, "ts": 1200}
    built = [
        protocol.build_hello_ack(client_id="c-1", role="debug", auth="token", controls=True),
        protocol.build_xin(kind="system", text="第1回合", **seqd),
        protocol.build_xin(kind="preview", text="", stream_id="preview-1", final=False, **seqd),
        protocol.build_control_state(paused=True, phase="voting", **seqd),
        protocol.build_director(cmd="follow", crew="su_yan", hold_ms=0, **seqd),
        protocol.build_vote_ack(event_id="EVT_X", user_id="dm:abc", accepted=True),
        protocol.build_error(code="rate_limited", detail="x" * 500),
        protocol.build_pong(),
        protocol.build_narration_delta(event_id="EVT_X", attempt=2, field="broadcast", text="", reset=True, **seqd),
    ]
    for msg in built:
        assert protocol.is_valid(msg), msg
    assert built[0]["seq"] == 0 and built[1]["seq"] == 3
    assert len(built[6]["detail"]) == protocol.DETAIL_MAX_CHARS


def test_builder_rejects_invalid_message():
    with pytest.raises(ValueError):
        protocol.build_director(seq=1, ts=0, cmd="focus_room", hold_ms=0)       # focus_room needs room
    with pytest.raises(ValueError):
        protocol.build_xin(seq=1, ts=0, kind="gossip", text="x")


def test_unsequenced_replies_have_seq_zero():
    assert protocol.UNSEQUENCED == {"hello_ack", "error", "pong", "vote_ack"}
    for name in protocol.UNSEQUENCED:
        assert _load(FIXTURES / "server" / f"{name}.json")["seq"] == 0
