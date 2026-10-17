"""Vote box and fusion (P5 plan §3.5, D2 / D4).

VoteBox only ever sees (event_id, option_id, user_id); fuse() only ever produces one
option_id string (or None = let auto_agent decide). Neither touches the engine.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any, Iterable, Mapping

from ..config import freeze

USER_ID_PATTERN = re.compile(r"^[A-Za-z0-9_.:-]{1,64}$")
RULE_WEIGHTED = "weighted"
RULE_MAJORITY = "majority"
RULE_NONE = "none"
SOURCE_VOTE = "vote"
SOURCE_FALLBACK = "auto_agent_fallback"
SOURCE_AUTO = "auto_agent"
REASON_DUPLICATE = "duplicate"
REASON_CLOSED = "closed"
REASON_UNKNOWN_EVENT = "unknown_event"
REASON_INVALID_OPTION = "invalid_option"
REASON_INVALID_USER = "invalid_user"
SCORE_DIGITS = 9            # fused / score comparisons are rounded so float noise cannot break ties
SHARE_DIGITS = 4            # breakdown numbers as pushed / logged


@dataclass(frozen=True)
class VoteAck:
    event_id: str
    user_id: str
    accepted: bool
    reason: str | None = None


@dataclass(frozen=True)
class VoteOutcome:
    """option_id None = no audience decision (auto_agent decides). breakdown is frozen."""
    option_id: str | None
    source: str
    breakdown: Mapping[str, Any]


class VoteBox:
    """One open event at a time. Each user counts once per event (their first valid vote)."""

    def __init__(self) -> None:
        self.event_id: str | None = None
        self.options: tuple[str, ...] = ()
        self.enabled: frozenset[str] = frozenset()
        self.is_open = False
        self._votes: dict[str, str] = {}

    def open(self, event_id: str, options: Iterable[tuple[str, bool]]) -> None:
        """options: (option_id, enabled) in display order."""
        options = tuple(options)
        self.event_id = event_id
        self.options = tuple(o for o, _ in options)
        self.enabled = frozenset(o for o, enabled in options if enabled)
        self._votes = {}
        self.is_open = True

    def close(self) -> None:
        self.is_open = False

    def submit(self, user_id: str, event_id: str, option_id: str) -> VoteAck:
        def ack(reason=None):
            return VoteAck(event_id=event_id, user_id=user_id, accepted=reason is None, reason=reason)

        if not isinstance(user_id, str) or not USER_ID_PATTERN.match(user_id):
            return ack(REASON_INVALID_USER)
        if self.event_id is None or event_id != self.event_id:
            return ack(REASON_UNKNOWN_EVENT)
        if not self.is_open:
            return ack(REASON_CLOSED)
        if option_id not in self.enabled:
            return ack(REASON_INVALID_OPTION)
        if user_id in self._votes:
            return ack(REASON_DUPLICATE)
        self._votes[user_id] = option_id
        return ack()

    def counts(self) -> dict[str, int]:
        """option_id -> votes, for every option of the event (disabled ones stay 0)."""
        out = {o: 0 for o in self.options}
        for option_id in self._votes.values():
            out[option_id] += 1
        return out

    @property
    def valid(self) -> int:
        return len(self._votes)


def _weights(weights: Mapping[str, float]) -> tuple[float, float]:
    poll, preset = float(weights["poll"]), float(weights["preset"])
    total = poll + preset
    if total <= 0:
        return 1.0, 0.0
    return poll / total, preset / total


def fuse(counts: Mapping[str, int], preview_scores: Mapping[str, float], enabled: Iterable[str],
         rule: str, weights: Mapping[str, float], min_valid: int) -> VoteOutcome:
    """Fused decision (§3.5). counts of non-enabled options are ignored. weights: {poll, preset}
    (normalized here). Fewer than min_valid valid votes -> option_id None, auto_agent_fallback."""
    enabled = sorted(set(enabled))
    if rule not in (RULE_WEIGHTED, RULE_MAJORITY):
        raise ValueError(f"unknown fusion rule {rule!r}")
    w_poll, w_preset = _weights(weights)
    votes = {o: int(counts.get(o, 0)) for o in enabled}
    total = sum(votes.values())
    scores = {o: float(preview_scores.get(o, 0.0)) for o in enabled}
    lo = min(scores.values(), default=0.0)
    hi = max(scores.values(), default=0.0)
    per_option = {}
    for o in enabled:
        share = votes[o] / total if total else 0.0
        pref = 1.0 if hi == lo else (scores[o] - lo) / (hi - lo)
        fused = w_poll * share + w_preset * pref if rule == RULE_WEIGHTED else share
        per_option[o] = {"votes": votes[o], "share": share, "pref": pref, "fused": fused}
    breakdown = {
        "rule": rule,
        "weights": {"poll": round(w_poll, SHARE_DIGITS), "preset": round(w_preset, SHARE_DIGITS)},
        "valid": total,
        "min_valid": int(min_valid),
        "per_option": {o: {k: (v if k == "votes" else round(v, SHARE_DIGITS)) for k, v in e.items()}
                       for o, e in per_option.items()},
    }
    if total < min_valid or not enabled:
        return VoteOutcome(option_id=None, source=SOURCE_FALLBACK, breakdown=freeze(breakdown))
    if rule == RULE_WEIGHTED:
        key = lambda o: (-round(per_option[o]["fused"], SCORE_DIGITS), -votes[o],   # noqa: E731
                         -round(scores[o], SCORE_DIGITS), o)
    else:
        key = lambda o: (-votes[o], -round(scores[o], SCORE_DIGITS), o)            # noqa: E731
    return VoteOutcome(option_id=min(enabled, key=key), source=SOURCE_VOTE, breakdown=freeze(breakdown))


def no_vote() -> VoteOutcome:
    """Outcome of a round without an audience vote (quiet round, or an event outside
    serve.yaml vote.events): auto_agent decides."""
    return VoteOutcome(option_id=None, source=SOURCE_AUTO,
                       breakdown=freeze({"rule": RULE_NONE, "weights": {"poll": 0.0, "preset": 1.0},
                                         "valid": 0, "min_valid": 0, "per_option": {}}))
