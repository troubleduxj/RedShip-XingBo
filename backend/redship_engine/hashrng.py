"""Stateless deterministic randomness (design §9.6).

u(seed, round, purpose) hashes its inputs, so there is no RNG state to store,
roll back, or leak between modules.
"""
from __future__ import annotations

import hashlib

_HEX_DIGITS = 16
_SCALE = 2 ** (4 * _HEX_DIGITS)


def u(seed: int, round_no: int, purpose: str) -> float:
    """Uniform value in [0, 1) derived from sha256(f"{seed}:{round_no}:{purpose}")."""
    digest = hashlib.sha256(f"{seed}:{round_no}:{purpose}".encode("utf-8")).hexdigest()
    return int(digest[:_HEX_DIGITS], 16) / _SCALE
