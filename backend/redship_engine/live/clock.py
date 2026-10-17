"""Clocks for the live session (P5 §3.1).

Clock: now() in seconds and `await sleep_until(t)`. RealClock follows time.monotonic.
FakeClock is for tests: time only moves through advance(dt) (manual) or, with auto=True,
jumps to the deadline of every sleep_until at once (fast deterministic runs with a single
sleeper). Durations are scaled by the session (config seconds ÷ time_scale), not here.
"""
from __future__ import annotations

import asyncio
import heapq
import itertools
import time
from typing import Protocol

# How many loop iterations FakeClock.advance() yields to let woken tasks reach their next
# sleep before it looks for further deadlines.
SETTLE_ITERATIONS = 2000
SETTLE_MIN = 20


class Clock(Protocol):
    def now(self) -> float: ...

    async def sleep_until(self, t: float) -> None: ...


class RealClock:
    """Monotonic wall clock; now() is seconds since construction."""

    def __init__(self) -> None:
        self._origin = time.monotonic()

    def now(self) -> float:
        return time.monotonic() - self._origin

    async def sleep_until(self, t: float) -> None:
        delay = t - self.now()
        if delay > 0:
            await asyncio.sleep(delay)


class FakeClock:
    """Virtual time for tests. Sleepers are woken in deadline order."""

    def __init__(self, start: float = 0.0, *, auto: bool = False) -> None:
        self._now = float(start)
        self._auto = auto
        self._waiters: list[tuple[float, int, asyncio.Future]] = []
        self._counter = itertools.count()

    def now(self) -> float:
        return self._now

    @property
    def pending(self) -> int:
        """Number of sleepers that are still waiting."""
        return sum(1 for _, _, fut in self._waiters if not fut.done())

    async def sleep_until(self, t: float) -> None:
        if t <= self._now:
            await asyncio.sleep(0)
            return
        if self._auto:
            self._now = t
            await asyncio.sleep(0)
            return
        fut = asyncio.get_running_loop().create_future()
        heapq.heappush(self._waiters, (t, next(self._counter), fut))
        await fut

    async def settle(self) -> None:
        """Let pending callbacks run (at least SETTLE_MIN iterations, so a sleeper that is being
        cancelled is gone), then yield until some task sleeps on this clock (or give up after
        SETTLE_ITERATIONS iterations, e.g. when every task waits on something else)."""
        for _ in range(SETTLE_MIN):
            await asyncio.sleep(0)
        for _ in range(SETTLE_ITERATIONS):
            if self.pending:
                return
            await asyncio.sleep(0)

    async def advance(self, dt: float) -> None:
        """Move time forward by dt, waking sleepers one deadline at a time."""
        target = self._now + dt
        await self.settle()
        while True:
            while self._waiters and self._waiters[0][2].done():
                heapq.heappop(self._waiters)          # cancelled sleepers
            if not self._waiters or self._waiters[0][0] > target:
                break
            deadline, _, fut = heapq.heappop(self._waiters)
            self._now = max(self._now, deadline)
            fut.set_result(None)
            await asyncio.sleep(0)
            await self.settle()
        self._now = max(self._now, target)
        for _ in range(3):
            await asyncio.sleep(0)
