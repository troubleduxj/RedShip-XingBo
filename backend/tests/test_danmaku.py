"""Danmaku adapters (P5 plan §3.1 / §8.1)."""
import asyncio

import pytest

from redship_engine.live.clock import FakeClock
from redship_engine.live.danmaku import (
    DanmakuMessage, DanmakuSource, MockDanmakuSource, parse_vote_text, vote_user_id)

DIST = {"A": 0.4, "B": 0.3, "C": 0.2, "D": 0.1}


@pytest.mark.parametrize("text, expected", [
    ("A", "A"), ("a", "A"), ("选B", "B"), ("投 c", "C"), ("Ｄ", "D"), ("  b  ", "B"), ("选　ａ", "A"),
    ("ABC", None), ("我选", None), ("E", None), ("", None), ("选AB", None), ("A!", None), (None, None),
])
def test_parse_vote_text(text, expected):
    assert parse_vote_text(text) == expected


@pytest.mark.parametrize("user, expected", [
    ("12345", "dm:12345"), ("用户 abc", "dm:abc"), ("中文", None), ("x" * 100, "dm:" + "x" * 61),
])
def test_vote_user_id(user, expected):
    assert vote_user_id(user) == expected


def test_mock_source_is_deterministic_and_follows_distribution():
    a = MockDanmakuSource(7, 2.0, DIST, FakeClock())
    b = MockDanmakuSource(7, 2.0, DIST, FakeClock())
    c = MockDanmakuSource(8, 2.0, DIST, FakeClock())
    first = [a.message(n) for n in range(4000)]
    assert first == [b.message(n) for n in range(4000)]
    assert first != [c.message(n) for n in range(4000)]
    assert len({m.user for m in first}) == len(first)
    picks = [parse_vote_text(m.text) for m in first]
    assert None not in picks
    for option, weight in DIST.items():
        assert abs(picks.count(option) / len(picks) - weight) < 0.03


def test_mock_source_paces_on_the_clock():
    clock = FakeClock(auto=True)
    source = MockDanmakuSource(1, 4.0, DIST, clock)

    async def go():
        out = []
        async for message in source.messages():
            out.append((clock.now(), message))
            if len(out) == 3:
                await source.aclose()
        return out

    out = asyncio.run(go())
    assert [t for t, _ in out] == [0.25, 0.5, 0.75]
    assert isinstance(source, DanmakuSource) and isinstance(out[0][1], DanmakuMessage)


def test_mock_source_rejects_bad_parameters():
    with pytest.raises(ValueError):
        MockDanmakuSource(1, 0, DIST, FakeClock())
    with pytest.raises(ValueError):
        MockDanmakuSource(1, 1, {"A": 0}, FakeClock())
