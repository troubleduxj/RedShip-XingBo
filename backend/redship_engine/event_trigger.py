"""Event detection and option generation (design §9.4-§9.5). Read-only over a StateView.

detect(): cooldown -> major candidates -> priority merge -> guaranteed micro event.
build_options(): EventOption per option with `requires` availability filtering.
The micro draw uses the stateless hashrng, so nothing here needs to be stored.
"""
from __future__ import annotations

import math
from dataclasses import dataclass

from . import conditions, hashrng
from .config import KIND_MAJOR, KIND_MICRO, Config, EventDef
from .state_store import StateView
from .tags import EventOption

MICRO_PURPOSE = "micro"


@dataclass(frozen=True)
class Detection:
    event: EventDef | None
    trigger_reason: str
    suppressed: tuple[dict, ...]       # [{event_id, reason}] major candidates merged away
    warnings: tuple[str, ...]


def is_cooling(event: EventDef, view: StateView, cfg: Config, round_no: int) -> bool:
    """§9.4-1: an event that fired less than cooldown_rounds[kind] rounds ago is cooling."""
    last = view["engine"]["event_last_fired"].get(event.event_id)
    if last is None:
        return False
    return round_no - last < cfg.params["events"]["cooldown_rounds"][event.kind]


def effective_priority(event: EventDef, view: StateView, cfg: Config) -> float:
    """priority + events.starvation_priority_boost × times merged away since it last fired."""
    debt = view["engine"]["event_suppressed"].get(event.event_id, 0)
    return event.priority + cfg.params["events"]["starvation_priority_boost"] * debt


def detect(view: StateView, cfg: Config, round_no: int) -> Detection:
    ev_params = cfg.params["events"]

    candidates = []
    for event in cfg.events:
        if event.kind != KIND_MAJOR or is_cooling(event, view, cfg, round_no):
            continue
        ok, reason = conditions.evaluate(event.trigger, view, cfg, round_no)
        if ok:
            candidates.append((event, reason))
    if candidates:
        def eff(ev: EventDef) -> float:
            return effective_priority(ev, view, cfg)

        candidates.sort(key=lambda pair: (-eff(pair[0]), pair[0].event_id))
        # One event per round (events.max_events_per_round = 1); the rest are not queued,
        # but each merge raises the loser's effective priority (anti-starvation, be-m12b).
        chosen, reason = candidates[0]
        if eff(chosen) != chosen.priority:
            reason = f"{reason}; effective priority {eff(chosen):g} (base {chosen.priority})"
        suppressed = tuple(
            {"event_id": ev.event_id,
             "reason": f"merged into {chosen.event_id} (effective priority {eff(ev):g} vs "
                       f"{eff(chosen):g}); {why}"}
            for ev, why in candidates[1:]
        )
        return Detection(chosen, reason, suppressed, ())

    quiet = view["engine"]["rounds_since_event"]
    max_quiet = ev_params["max_quiet_rounds"]
    if quiet < max_quiet:
        return Detection(None, "", (), ())

    pool = sorted((e for e in cfg.events
                   if e.kind == KIND_MICRO and not is_cooling(e, view, cfg, round_no)),
                  key=lambda e: e.event_id)
    if not pool:
        return Detection(None, "", (), (
            f"round {round_no}: {quiet} quiet rounds >= max_quiet_rounds {max_quiet} "
            f"but every micro event is cooling down",))
    u = hashrng.u(cfg.seed, round_no, MICRO_PURPOSE)
    event = pool[math.floor(u * len(pool))]
    reason = (f"quiet {quiet} >= max_quiet_rounds {max_quiet}; "
              f"micro u {u:.4f} -> {event.event_id} of {len(pool)}")
    return Detection(event, reason, (), ())


def build_options(event: EventDef, view: StateView, cfg: Config, round_no: int) -> tuple[EventOption, ...]:
    """§9.5: every option (disabled ones included) with enabled / requires_reason."""
    options = []
    for opt in event.options:
        if opt.requires is None:
            enabled, reason = True, None
        else:
            enabled, why = conditions.evaluate(opt.requires, view, cfg, round_no)
            reason = None if enabled else why
        options.append(EventOption(option_id=opt.option_id, causal_tag=opt.causal_tag,
                                   skeleton_text=opt.skeleton_text, enabled=enabled,
                                   requires_reason=reason))
    return tuple(options)
