"""redship.stage protocol v1 (P5 plan §4, D7 / D8).

schemas/ws_protocol_schema.json is the authority (the frontend keeps a byte-identical copy).
build_*() construct server messages and check them against the schema (a failure is a
programming error: ValueError). parse_client_message() is the only way a client frame enters
the server: byte limit first, then json.loads, then the version, then the schema. Every
rejection is a ProtocolError(code, detail); detail names a JSON path and the failed keyword,
never a value from the message (a client token must not be echoed back or logged).
"""
from __future__ import annotations

import functools
import json
from typing import Any, Mapping

import jsonschema

from ..config import freeze, load_schema, thaw

PROTOCOL = "redship.stage"
PROTOCOL_VERSION = 1
SERVER_VERSION = "p5-1"
SCHEMA_NAME = "ws_protocol_schema"
DEFAULT_MAX_BYTES = 4096
DETAIL_MAX_CHARS = 200
# Messages that are replies to one connection, not part of the broadcast stream: seq 0.
UNSEQUENCED = frozenset({"hello_ack", "error", "pong", "vote_ack"})
SERVER_TYPES = frozenset({
    "hello_ack", "snapshot", "round", "event_preview", "narration_delta", "narration_final", "vote_open",
    "vote_tally", "vote_result", "xin", "dialogue", "director", "control_state", "vote_ack", "error", "pong",
})
CLIENT_TYPES = frozenset({"hello", "vote", "director", "control", "ping"})
ERROR_CODES = frozenset({"bad_message", "too_large", "rate_limited", "unauthorized", "unsupported_version",
                         "forbidden", "server_busy"})
CLIENT_DEF = "client_message"
SERVER_DEF = "server_message"

ClientMessage = Mapping[str, Any]


class ProtocolError(Exception):
    """A client frame was rejected. code is one of ERROR_CODES."""

    def __init__(self, code: str, detail: str = "") -> None:
        if code not in ERROR_CODES:
            raise ValueError(f"unknown protocol error code {code!r}")
        self.code = code
        self.detail = detail[:DETAIL_MAX_CHARS]
        super().__init__(f"{code}: {self.detail}" if self.detail else code)


# ---------------------------------------------------------------- schema

@functools.lru_cache(maxsize=1)
def schema() -> Mapping[str, Any]:
    return freeze(load_schema(SCHEMA_NAME))


@functools.lru_cache(maxsize=None)
def _validator(definition: str | None) -> jsonschema.Draft202012Validator:
    doc = thaw(schema())
    if definition is not None:
        doc = {"$schema": doc["$schema"], "$defs": doc["$defs"], "$ref": f"#/$defs/{definition}"}
    return jsonschema.Draft202012Validator(doc)


def _type_def(message: Mapping[str, Any], client: bool) -> str | None:
    """$defs name for message's type, so errors come from that definition, not the oneOf."""
    kind = message.get("type") if isinstance(message, Mapping) else None
    if client:
        return f"client_{kind}" if kind in CLIENT_TYPES else None
    return kind if kind in SERVER_TYPES else None


def _first_error(validator, obj) -> jsonschema.ValidationError | None:
    return jsonschema.exceptions.best_match(validator.iter_errors(obj))


def _describe(error: jsonschema.ValidationError) -> str:
    where = ".".join(str(p) for p in error.absolute_path) or "<root>"
    return f"{where}: {error.validator}"


def validation_error(message: Any, *, client: bool) -> str | None:
    """None when message is a valid client (or server) message, else a value-free description."""
    definition = _type_def(message, client)
    if definition is None:
        return "type: unknown"
    error = _first_error(_validator(definition), message)
    return None if error is None else _describe(error)


def is_valid(message: Any) -> bool:
    """Whole-schema check (server or client message)."""
    return _first_error(_validator(None), message) is None


# ---------------------------------------------------------------- client side

def parse_client_message(raw: str | bytes, max_bytes: int = DEFAULT_MAX_BYTES) -> ClientMessage:
    """Frozen client message, or ProtocolError: too_large -> bad_message (not UTF-8 / not JSON /
    not an object) -> unsupported_version (v ≠ 1) -> bad_message (schema)."""
    if isinstance(raw, str):
        data = raw.encode("utf-8", "surrogatepass")
    elif isinstance(raw, (bytes, bytearray, memoryview)):
        data = bytes(raw)
    else:
        raise ProtocolError("bad_message", f"frame type {type(raw).__name__}")
    if len(data) > max_bytes:
        raise ProtocolError("too_large", f"{len(data)} bytes > {max_bytes}")
    try:
        text = data.decode("utf-8")
        obj = json.loads(text)
    except (UnicodeDecodeError, ValueError):
        raise ProtocolError("bad_message", "not UTF-8 JSON") from None
    if not isinstance(obj, dict):
        raise ProtocolError("bad_message", "message is not a JSON object")
    if "v" in obj and obj["v"] != PROTOCOL_VERSION:
        raise ProtocolError("unsupported_version", f"protocol v{PROTOCOL_VERSION} only")
    problem = validation_error(obj, client=True)
    if problem is not None:
        raise ProtocolError("bad_message", problem)
    return freeze(obj)


def encode(message: Mapping[str, Any]) -> str:
    return json.dumps(thaw(message), ensure_ascii=False, separators=(",", ":"))


# ---------------------------------------------------------------- server side

def _build(kind: str, body: Mapping[str, Any], seq: int, ts: int) -> dict[str, Any]:
    message = {"type": kind, "v": PROTOCOL_VERSION, "seq": 0 if kind in UNSEQUENCED else seq, "ts": ts}
    message.update({k: thaw(v) for k, v in body.items() if v is not None or k in _NULLABLE})
    problem = validation_error(message, client=False)
    if problem is not None:
        raise ValueError(f"built {kind} message is invalid: {problem}")
    return message


# Fields whose null is meaningful (kept); other None-valued keyword arguments are dropped.
_NULLABLE = frozenset({"event", "decision", "event_id", "result"})


def build_hello_ack(*, client_id: str, role: str, auth: str, controls: bool, ts: int = 0) -> dict[str, Any]:
    return _build("hello_ack", {"protocol": PROTOCOL, "server_version": SERVER_VERSION, "client_id": client_id,
                                "role": role, "auth": auth, "controls": controls}, 0, ts)


def build_snapshot(*, seq: int, ts: int, round: int, ship_time, phase, crew, affinity, event,
                   recent_xin, recent_dialogue, config, state_hash: str | None = None) -> dict[str, Any]:
    return _build("snapshot", {"round": round, "ship_time": ship_time, "phase": phase, "crew": crew,
                               "affinity": affinity, "event": event, "recent_xin": recent_xin,
                               "recent_dialogue": recent_dialogue, "config": config,
                               "state_hash": state_hash}, seq, ts)


def build_round(*, seq: int, ts: int, round: int, ship_time, crew, affinity, decision) -> dict[str, Any]:
    return _build("round", {"round": round, "ship_time": ship_time, "crew": crew, "affinity": affinity,
                            "decision": decision}, seq, ts)


def build_event_preview(*, seq: int, ts: int, round: int, event, preview_ms: int) -> dict[str, Any]:
    return _build("event_preview", {"round": round, "event": event, "preview_ms": preview_ms}, seq, ts)


def build_narration_delta(*, seq: int, ts: int, event_id: str, attempt: int, field: str, text: str,
                          reset: bool | None = None) -> dict[str, Any]:
    return _build("narration_delta", {"event_id": event_id, "attempt": attempt, "field": field, "text": text,
                                      "reset": reset}, seq, ts)


def build_narration_final(*, seq: int, ts: int, event_id: str, broadcast: str, narration: str,
                          fallback: bool, replace: bool) -> dict[str, Any]:
    return _build("narration_final", {"event_id": event_id, "broadcast": broadcast, "narration": narration,
                                      "fallback": fallback, "replace": replace}, seq, ts)


def build_vote_open(*, seq: int, ts: int, event_id: str, options, window_ms: int, buffer_ms: int) -> dict[str, Any]:
    return _build("vote_open", {"event_id": event_id, "options": options, "window_ms": window_ms,
                                "buffer_ms": buffer_ms}, seq, ts)


def build_vote_tally(*, seq: int, ts: int, event_id: str, phase: str, counts, valid: int,
                     remaining_ms: int) -> dict[str, Any]:
    return _build("vote_tally", {"event_id": event_id, "phase": phase, "counts": counts, "valid": valid,
                                 "remaining_ms": remaining_ms}, seq, ts)


def build_vote_result(*, seq: int, ts: int, event_id: str, source: str, chosen_option: str, chosen_text: str,
                      counts, valid: int, min_valid: int, breakdown) -> dict[str, Any]:
    return _build("vote_result", {"event_id": event_id, "source": source, "chosen_option": chosen_option,
                                  "chosen_text": chosen_text, "counts": counts, "valid": valid,
                                  "min_valid": min_valid, "breakdown": breakdown}, seq, ts)


def build_xin(*, seq: int, ts: int, kind: str, text: str, final: bool = True,
              stream_id: str | None = None) -> dict[str, Any]:
    return _build("xin", {"kind": kind, "text": text, "stream_id": stream_id, "final": final}, seq, ts)


def build_dialogue(*, seq: int, ts: int, line_id: str, speaker: str, line: str, room: str, stress_tier: str,
                   token_edge: bool, event_id: str | None, intent: str, source: str,
                   duration_ms: int) -> dict[str, Any]:
    return _build("dialogue", {"line_id": line_id, "speaker": speaker, "line": line, "room": room,
                               "stress_tier": stress_tier, "token_edge": token_edge, "event_id": event_id,
                               "intent": intent, "source": source, "duration_ms": duration_ms}, seq, ts)


def build_director(*, seq: int, ts: int, cmd: str, hold_ms: int, room: str | None = None,
                   cam_index: int | None = None, crew: str | None = None,
                   deck: str | None = None) -> dict[str, Any]:
    return _build("director", {"cmd": cmd, "room": room, "cam_index": cam_index, "crew": crew, "deck": deck,
                               "hold_ms": hold_ms}, seq, ts)


def build_control_state(*, seq: int, ts: int, paused: bool, phase: str) -> dict[str, Any]:
    return _build("control_state", {"paused": paused, "phase": phase}, seq, ts)


def build_vote_ack(*, event_id: str, user_id: str, accepted: bool, reason: str | None = None,
                   ts: int = 0) -> dict[str, Any]:
    return _build("vote_ack", {"event_id": event_id, "user_id": user_id, "accepted": accepted,
                               "reason": reason}, 0, ts)


def build_error(*, code: str, detail: str = "", ts: int = 0) -> dict[str, Any]:
    return _build("error", {"code": code, "detail": detail[:DETAIL_MAX_CHARS]}, 0, ts)


def build_pong(*, ts: int = 0) -> dict[str, Any]:
    return _build("pong", {}, 0, ts)
