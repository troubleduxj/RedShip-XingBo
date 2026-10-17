"""Live-comment (danmaku) adapters (P5 plan §3.1).

A DanmakuSource yields DanmakuMessage(user, text). The session turns a message whose text
parses as a vote (parse_vote_text) into a vote with user id "dm:<user>" for the event that is
open at that moment, through the same entry as WebSocket votes. MockDanmakuSource is a
seeded, deterministic stand-in for a platform adapter.
"""
from __future__ import annotations

import abc
import re
import unicodedata
from dataclasses import dataclass
from typing import AsyncIterator, Mapping

from .. import hashrng
from .clock import Clock

VOTE_TEXT = re.compile(r"^(?:选|投)?\s*([A-D])$")
USER_PREFIX = "dm:"
USER_CHARS = re.compile(r"[^A-Za-z0-9_.:-]")
USER_MAX_CHARS = 64
MOCK_USER_PREFIX = "mock-"
MOCK_TEXT_TEMPLATES = ("{option}", "选{option}", "投 {option}")


@dataclass(frozen=True)
class DanmakuMessage:
    user: str          # platform user id (not yet prefixed)
    text: str


def parse_vote_text(text: str) -> str | None:
    """'A' / 'a' / '选B' / '投 c' / full-width 'Ｄ' -> option id; anything else -> None."""
    if not isinstance(text, str):
        return None
    normalized = unicodedata.normalize("NFKC", text).strip().upper()
    match = VOTE_TEXT.match(normalized)
    return match.group(1) if match else None


def vote_user_id(user: str) -> str | None:
    """'dm:<user>' with characters outside the protocol user_id set removed; None if empty."""
    cleaned = USER_CHARS.sub("", str(user))[:USER_MAX_CHARS - len(USER_PREFIX)]
    return f"{USER_PREFIX}{cleaned}" if cleaned else None


class DanmakuSource(abc.ABC):
    @abc.abstractmethod
    def messages(self) -> AsyncIterator[DanmakuMessage]:
        """Async iterator of incoming messages; ends when the source is closed."""

    @abc.abstractmethod
    async def aclose(self) -> None:
        """Stop the source and release its resources."""


class MockDanmakuSource(DanmakuSource):
    """votes_per_second messages per (clock) second; option drawn from distribution
    (option -> weight) with hashrng, so the same seed gives the same sequence."""

    def __init__(self, seed: int, votes_per_second: float, distribution: Mapping[str, float],
                 clock: Clock) -> None:
        if votes_per_second <= 0:
            raise ValueError("votes_per_second must be > 0")
        total = sum(distribution.values())
        if total <= 0:
            raise ValueError("distribution weights sum to 0")
        self.seed = seed
        self.interval = 1.0 / votes_per_second
        self._options = tuple(sorted(distribution))
        self._weights = tuple(distribution[o] / total for o in self._options)
        self._clock = clock
        self._closed = False

    def message(self, n: int) -> DanmakuMessage:
        """The n-th message (n >= 0)."""
        u = hashrng.u(self.seed, n, "danmaku:option")
        acc = 0.0
        option = self._options[-1]
        for candidate, weight in zip(self._options, self._weights):
            acc += weight
            if u < acc:
                option = candidate
                break
        template = MOCK_TEXT_TEMPLATES[int(hashrng.u(self.seed, n, "danmaku:text") * len(MOCK_TEXT_TEMPLATES))]
        return DanmakuMessage(user=f"{MOCK_USER_PREFIX}{n}", text=template.format(option=option))

    async def messages(self) -> AsyncIterator[DanmakuMessage]:
        n = 0
        start = self._clock.now()
        while not self._closed:
            await self._clock.sleep_until(start + (n + 1) * self.interval)
            if self._closed:
                break
            yield self.message(n)
            n += 1

    async def aclose(self) -> None:
        self._closed = True
