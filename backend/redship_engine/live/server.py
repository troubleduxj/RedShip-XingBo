"""WebSocket front of the live service (P5 plan §4, D1 / D9 / D10).

websockets 17.2 (asyncio API). One endpoint, server.path; any other path gets HTTP 404 and an
Origin outside the whitelist gets HTTP 403 (a missing Origin, i.e. a non-browser client, is
allowed). Frames over max_message_bytes are closed with 1009 by websockets itself.

Per connection: hello within hello_timeout_seconds (else 4408) -> version / token / role
checks -> hello_ack -> snapshot -> broadcast messages with seq > snapshot.seq. A receive task
applies a token-bucket rate limit and hands votes to the session; control / director need
the debug role. Nothing a client sends reaches the engine except through
session.submit_vote / control / director. The token is compared with hmac.compare_digest
and never logged or echoed.
"""
from __future__ import annotations

import asyncio
import contextlib
import hmac
import http
import itertools
import logging
import time
from typing import Any, Callable, Mapping

from websockets.asyncio.server import Server, ServerConnection, serve
from websockets.exceptions import ConnectionClosed

from ..narrative.secrets import RedactingFilter, redact
from . import protocol
from .protocol import ProtocolError
from .serve_config import ServeConfig
from .session import ROLE_DEBUG

CLOSE_TRY_AGAIN = 1013            # server busy (max_clients) / send queue overflow
CLOSE_BAD_MESSAGE = 4400          # unsupported version, too many invalid messages, no hello
CLOSE_UNAUTHORIZED = 4401
CLOSE_HELLO_TIMEOUT = 4408
CLOSE_RATE_LIMITED = 4429
RATE_CLOSE_SECONDS = 3.0          # close when messages keep being dropped for this long
RATE_GAP_SECONDS = 1.0            # a gap this long without drops ends an "over the limit" run
RATE_ERROR_EVERY_SECONDS = 1.0    # at most one rate_limited error per second
AUTH_TOKEN = "token"
AUTH_NONE = "none"
LOGGER_NAME = "redship.live.server"


def _send_text(message: Mapping[str, Any]) -> str:
    return protocol.encode(message)


class _Bucket:
    """Token bucket (capacity burst, refill rate per second) plus the drop-run bookkeeping
    behind the 4429 rule."""

    def __init__(self, rate: float, burst: int, now: float) -> None:
        self.rate = rate
        self.burst = float(burst)
        self.tokens = float(burst)
        self.last = now
        self.over_since: float | None = None
        self.last_drop = float("-inf")
        self.last_error = float("-inf")

    def take(self, now: float) -> bool:
        self.tokens = min(self.burst, self.tokens + (now - self.last) * self.rate)
        self.last = now
        if self.tokens >= 1.0:
            self.tokens -= 1.0
            return True
        if self.over_since is None or now - self.last_drop > RATE_GAP_SECONDS:
            self.over_since = now
        self.last_drop = now
        return False


class StageServer:
    """Serves one LiveSession. start() binds and returns the actual (host, port)."""

    def __init__(self, session, serve_cfg: ServeConfig, *, now: Callable[[], float] = time.monotonic,
                 rate_close_seconds: float = RATE_CLOSE_SECONDS) -> None:
        self._session = session
        self._cfg = serve_cfg
        self._srv = serve_cfg.raw["server"]
        self._now = now
        self._rate_close = rate_close_seconds
        self._server: Server | None = None
        self._active = 0
        self._ids = itertools.count(1)
        self.log = logging.getLogger(LOGGER_NAME)
        self._filter = RedactingFilter((serve_cfg.token,))
        self.log.addFilter(self._filter)

    @property
    def active_clients(self) -> int:
        return self._active

    async def start(self) -> tuple[str, int]:
        srv = self._srv
        origins = [*srv["allowed_origins"], None]
        self._server = await serve(
            self._handler, srv["host"], srv["port"],
            origins=origins,
            process_request=self._process_request,
            max_size=srv["max_message_bytes"],
            ping_interval=srv["ping_interval_seconds"],
            ping_timeout=srv["ping_interval_seconds"],
        )
        host, port = self._server.sockets[0].getsockname()[:2]
        return host, port

    async def close(self) -> None:
        if self._server is None:
            return
        self._server.close()
        await self._server.wait_closed()
        self._server = None
        self.log.removeFilter(self._filter)

    # ------------------------------------------------------------ handshake

    def _process_request(self, connection: ServerConnection, request):
        path = request.path.split("?", 1)[0]
        if path != self._srv["path"]:
            return connection.respond(http.HTTPStatus.NOT_FOUND, "not found\n")
        return None

    # ------------------------------------------------------------ connection

    async def _send(self, ws: ServerConnection, message: Mapping[str, Any]) -> None:
        await ws.send(_send_text(message))

    async def _reject(self, ws: ServerConnection, code: str, detail: str, close_code: int) -> None:
        with contextlib.suppress(ConnectionClosed):
            await self._send(ws, protocol.build_error(code=code, detail=detail))
            await ws.close(close_code, code)

    async def _handler(self, ws: ServerConnection) -> None:
        self._active += 1
        try:
            if self._active > self._srv["max_clients"]:
                await self._reject(ws, "server_busy", "too many clients", CLOSE_TRY_AGAIN)
                return
            await self._client(ws)
        except ConnectionClosed:
            pass
        finally:
            self._active -= 1

    async def _client(self, ws: ServerConnection) -> None:
        try:
            raw = await asyncio.wait_for(ws.recv(), self._srv["hello_timeout_seconds"])
        except TimeoutError:
            await ws.close(CLOSE_HELLO_TIMEOUT, "hello timeout")
            return
        try:
            hello = protocol.parse_client_message(raw, self._srv["max_message_bytes"])
        except ProtocolError as exc:
            await self._reject(ws, exc.code, exc.detail, CLOSE_BAD_MESSAGE)
            return
        if hello["type"] != "hello":
            await self._reject(ws, "bad_message", "hello expected", CLOSE_BAD_MESSAGE)
            return
        token = self._cfg.token
        if token is not None:
            given = hello.get("token") or ""
            if not hmac.compare_digest(given.encode("utf-8"), token.encode("utf-8")):
                await self._reject(ws, "unauthorized", "token missing or wrong", CLOSE_UNAUTHORIZED)
                return
        role = hello["role"]
        controls = role == ROLE_DEBUG or not self._cfg.raw["auth"]["controls_require_debug_role"]
        client_id = f"c{next(self._ids)}"
        await self._send(ws, protocol.build_hello_ack(client_id=client_id, role=role,
                                                      auth=AUTH_TOKEN if token is not None else AUTH_NONE,
                                                      controls=controls))
        self.log.info(redact(f"{client_id} connected role={role} from {ws.remote_address}"))
        sub = self._session.subscribe(maxsize=self._srv["send_queue_max"])
        try:
            snapshot = self._session.snapshot(role)       # no await between subscribe and snapshot
            await self._send(ws, snapshot)
            sender = asyncio.ensure_future(self._forward(ws, sub, snapshot["seq"]))
            receiver = asyncio.ensure_future(self._receive(ws, controls))
            done, pending = await asyncio.wait({sender, receiver}, return_when=asyncio.FIRST_COMPLETED)
            for task in pending:
                task.cancel()
                with contextlib.suppress(asyncio.CancelledError, ConnectionClosed):
                    await task
            for task in done:
                with contextlib.suppress(ConnectionClosed):
                    task.result()
        finally:
            self._session.unsubscribe(sub)
            self.log.info(f"{client_id} disconnected code={ws.close_code}")

    async def _forward(self, ws: ServerConnection, sub, snapshot_seq: int) -> None:
        """Broadcast messages after the snapshot; a full queue (slow client) closes 1013."""
        while True:
            if sub.overflowed:
                await self._reject(ws, "server_busy", "send queue overflow", CLOSE_TRY_AGAIN)
                return
            message = await sub.get()
            if sub.overflowed:
                await self._reject(ws, "server_busy", "send queue overflow", CLOSE_TRY_AGAIN)
                return
            if message["seq"] <= snapshot_seq:
                continue
            await self._send(ws, message)

    async def _receive(self, ws: ServerConnection, controls: bool) -> None:
        limits = self._srv["rate_limit"]
        bucket = _Bucket(limits["messages_per_second"], limits["burst"], self._now())
        invalid = 0
        async for raw in ws:
            now = self._now()
            if not bucket.take(now):
                if now - bucket.over_since >= self._rate_close:
                    await self._reject(ws, "rate_limited", "rate limit exceeded", CLOSE_RATE_LIMITED)
                    return
                if now - bucket.last_error >= RATE_ERROR_EVERY_SECONDS:
                    bucket.last_error = now
                    await self._send(ws, protocol.build_error(code="rate_limited", detail="message dropped"))
                continue
            try:
                message = protocol.parse_client_message(raw, self._srv["max_message_bytes"])
                reply = self._dispatch(message, controls)
            except ProtocolError as exc:
                if exc.code == "unsupported_version":
                    await self._reject(ws, exc.code, exc.detail, CLOSE_BAD_MESSAGE)
                    return
                if exc.code != "forbidden":
                    invalid += 1
                await self._send(ws, protocol.build_error(code=exc.code, detail=exc.detail))
                if invalid >= limits["max_invalid"]:
                    with contextlib.suppress(ConnectionClosed):
                        await ws.close(CLOSE_BAD_MESSAGE, "too many invalid messages")
                    return
                continue
            if reply is not None:
                await self._send(ws, reply)

    def _dispatch(self, message: Mapping[str, Any], controls: bool) -> dict[str, Any] | None:
        """Reply for this connection (None when the answer is a broadcast). ProtocolError on a
        rejected message."""
        kind = message["type"]
        if kind == "ping":
            return protocol.build_pong()
        if kind == "vote":
            ack = self._session.submit_vote(message["user_id"], message["event_id"], message["option_id"])
            return protocol.build_vote_ack(event_id=ack.event_id, user_id=ack.user_id, accepted=ack.accepted,
                                           reason=ack.reason)
        if kind in ("control", "director"):
            if not controls:
                raise ProtocolError("forbidden", f"{kind} needs role {ROLE_DEBUG}")
            if kind == "control":
                self._session.control(message["action"])
            else:
                self._session.director(message)
            return None
        raise ProtocolError("bad_message", "hello already received")
