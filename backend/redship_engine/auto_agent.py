"""Automatic captain decisions (design §10). Read-only over a StateView.

captain_ocean(): captain_ocean_override, or the linear captain_style_to_ocean mapping.
score_option(): the five §10.3 terms. Only view["affinity"] is read for relationships;
the captain_projection is never consulted (it is a static projection, invariant I4).
decide(): scores enabled options only; ties go to the first option in option_id order.
"""
from __future__ import annotations

from dataclasses import dataclass, fields
from typing import Iterable, Mapping

from . import memory_system
from .config import Config
from .state_store import StateView
from .tags import EffectBundle, EventOption, TagDef, TagResolver

OCEAN_BOUNDS = (0.0, 1.0)          # value range of an OCEAN dimension
POLARITY_HIGH = "high"
PERCENT = 100.0                    # memory term scale: valence × strength × 100 (design §10.3)


@dataclass(frozen=True)
class ScoreBreakdown:
    ocean: float
    affinity: float
    stress_urgency: float
    hull: float
    emotional_underlay: float

    def to_json(self) -> dict:
        return {f.name: getattr(self, f.name) for f in fields(self)}

    def total(self, base: float) -> float:
        return base + self.ocean + self.affinity + self.stress_urgency + self.hull + self.emotional_underlay


@dataclass(frozen=True)
class Decision:
    chosen: EventOption
    bundle: EffectBundle
    scores: Mapping[str, float]                  # option_id -> score (enabled options only)
    breakdowns: Mapping[str, ScoreBreakdown]     # option_id -> breakdown (enabled options only)


def _clip(value: float, bounds) -> float:
    lo, hi = bounds
    return min(max(value, lo), hi)


def captain_ocean(cfg: Config) -> dict[str, float]:
    """§10.2: override if set, else v_d = clip(bias_d + Σ_k w_dk × style_k)."""
    override = cfg.params["captain_ocean_override"]
    if override is not None:
        return {dim: float(v) for dim, v in override.items()}
    style = cfg.params["captain_decision_style"]
    return {
        dim: float(_clip(m["bias"] + sum(w * style[k] for k, w in m["weights"].items()), OCEAN_BOUNDS))
        for dim, m in cfg.params["captain_style_to_ocean"].items()
    }


def ocean_contribution(semantic_key: str, ocean: Mapping[str, float], cfg: Config) -> float:
    """M_d × a + P_d × (1 − a), a = v_d (high polarity) or 1 − v_d (low polarity)."""
    mapping = cfg.params["semantic_tag_to_ocean"][semantic_key]
    dim = mapping["dim"]
    v = ocean[dim]
    a = v if mapping["polarity"] == POLARITY_HIGH else 1 - v
    weights = cfg.params["ocean_scoring_weights"]
    return weights[f"{dim}_match_bonus"] * a + weights[f"{dim}_mismatch_penalty"] * (1 - a)


def score_option(option: EventOption, bundle: EffectBundle, tag: TagDef, view: StateView,
                 cfg: Config, ocean: Mapping[str, float]) -> ScoreBreakdown:
    """§10.3 terms for one enabled option (base_score is added by total())."""
    params = cfg.params
    w = params["auto_agent_base_weights"]
    aff = view["affinity"]
    aff_hi = params["ranges"]["affinity"][1]
    stress_hi = params["ranges"]["stress"][1]
    hull_full = params["ranges"]["hull"][1]      # intact ship (design §10.3 "100 − hull_health")

    ocean_term = sum(ocean_contribution(k, ocean, cfg) for k in tag.semantic_tags)

    affinity_term = w["affinity_weight"] * sum(
        d.delta * (aff[d.source][d.target] + aff[d.target][d.source]) / (2 * aff_hi)
        for d in bundle.affinity)

    per_crew: dict[str, float] = {}
    for s in bundle.stress:
        per_crew[s.crew] = per_crew.get(s.crew, 0.0) + s.delta
    stress_term = w["stress_urgency_weight"] * sum(
        -delta * view["crew"][cid]["stress"] / stress_hi for cid, delta in per_crew.items())

    hull_term = (w["hull_emergency_weight"] * -params["risk_level_values"][tag.risk_level]
                 * (hull_full - view["hull"]["health"]))

    cues = set(bundle.cues)
    relevant = set(memory_system.relevant_crew(bundle, cfg))
    underlay_term = w["emotional_underlay_weight"] * sum(
        m["emotion_valence"] * m["current_strength"] * PERCENT
        for m in view["memory"]["active"]
        if m["holder"] in relevant and cues.intersection(m["tag_list"]))

    return ScoreBreakdown(ocean=ocean_term, affinity=affinity_term, stress_urgency=stress_term,
                          hull=hull_term, emotional_underlay=underlay_term)


def decide(options: Iterable[EventOption], view: StateView, cfg: Config,
           resolver: TagResolver) -> Decision:
    """Pick the best enabled option; raises ValueError (-> tick rollback) if none is enabled."""
    base = cfg.params["auto_agent_base_weights"]["base_score"]
    ocean = captain_ocean(cfg)
    best = None
    scores: dict[str, float] = {}
    breakdowns: dict[str, ScoreBreakdown] = {}
    for option in options:
        if not option.enabled:
            continue
        bundle = resolver.resolve(option)
        breakdown = score_option(option, bundle, cfg.tags[option.causal_tag], view, cfg, ocean)
        score = breakdown.total(base)
        scores[option.option_id] = score
        breakdowns[option.option_id] = breakdown
        if best is None or score > best[0]:
            best = (score, option, bundle)
    if best is None:
        raise ValueError("no enabled option to decide on")
    return Decision(chosen=best[1], bundle=best[2], scores=scores, breakdowns=breakdowns)
