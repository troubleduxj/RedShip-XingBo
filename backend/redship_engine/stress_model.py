"""Stress dynamics (design §6.2-§6.4). Pure functions over a transaction draft."""
from __future__ import annotations

from typing import Iterable

from .config import Config
from .state_store import GlobalState


def clip(value: float, bounds) -> float:
    lo, hi = bounds
    return min(max(value, lo), hi)


def natural_stress(draft: GlobalState, cfg: Config, round_no: int) -> dict[str, tuple[float, float]]:
    """S2: s' = clip(s + work_inc + k*lt - base_decay - r*s). Returns crew -> (before, after)."""
    dyn = cfg.params["stress_dynamics"]
    bounds = cfg.params["ranges"]["stress"]
    changes: dict[str, tuple[float, float]] = {}
    for cid in cfg.params["crew_order"]:
        crew = draft.crew[cid]
        before = crew.stress
        raw = (before
               + dyn["work_inc"][cid]
               + dyn["latent_tension_factor"] * crew.latent_tension
               - dyn["base_decay_per_tick"]
               - dyn["recovery_ratio"] * before)
        crew.stress = float(clip(raw, bounds))
        changes[cid] = (before, crew.stress)
    return changes


def apply_stress_deltas(draft: GlobalState, items: Iterable[tuple[str, str, float]],
                        cfg: Config) -> list[dict]:
    """§6.3: sum all deltas per crew, then add once and clip.

    items are (crew, cause, delta). Returns one record per crew in order of first
    appearance: {crew, cause ("+"-joined causes), delta (nominal sum), before, after}.
    """
    bounds = cfg.params["ranges"]["stress"]
    totals: dict[str, float] = {}
    causes: dict[str, list[str]] = {}
    for crew_id, cause, delta in items:
        totals[crew_id] = totals.get(crew_id, 0.0) + delta
        causes.setdefault(crew_id, []).append(cause)
    records = []
    for crew_id, delta in totals.items():
        crew = draft.crew[crew_id]
        before = crew.stress
        crew.stress = float(clip(before + delta, bounds))
        records.append({"crew": crew_id, "cause": "+".join(causes[crew_id]), "delta": delta,
                        "before": before, "after": crew.stress})
    return records


def evolve_latent_tension(draft: GlobalState, cfg: Config) -> dict[str, tuple[float, float]]:
    """§6.4 (M2): +gain while stress is critical; recover toward the floor while calm."""
    dyn = cfg.params["latent_tension_dynamics"]
    bands = cfg.params["stress"]["bands"]
    bounds = cfg.params["ranges"]["latent_tension"]
    changes: dict[str, tuple[float, float]] = {}
    for cid in cfg.params["crew_order"]:
        crew = draft.crew[cid]
        before = crew.latent_tension
        value = before
        if crew.stress >= bands["critical"]:
            value = before + dyn["gain_per_critical_tick"]
        elif crew.stress < bands["elevated"]:
            value = max(crew.latent_tension_floor, before - dyn["recover_per_calm_tick"])
        crew.latent_tension = float(clip(value, bounds))
        changes[cid] = (before, crew.latent_tension)
    return changes
