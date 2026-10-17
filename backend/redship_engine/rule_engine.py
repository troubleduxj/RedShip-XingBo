"""RuleEngine.tick(): the only module that holds a StateWriter (design §6.1).

Milestone 1 runs S0 -> S1 -> S2 -> S10 (quiet template) -> S11 commit -> S12 record.
Affinity is static in M1: no tags and no regression (S7r) run there.
Milestone 2 adds S3 latent tension, S4 detection, S5 options, S6 auto_agent, S7 tag
effects, S7r affinity regression toward init_state, S8 memory decay / capacity and
S9 engine bookkeeping before S10. All of them act on the transaction draft, so they
commit or roll back together.
Stage functions are called through their module attributes so tests can
monkeypatch them for fault injection (plan D10).
preview() (M3, be-m3 D1) runs S1-S5 on a throwaway copy of the committed state and
returns a frozen RoundPreview; it never touches the writer or the store.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from types import MappingProxyType
from typing import Any, Mapping

from . import auto_agent, conditions, event_trigger, memory_system, stress_model, tags
from .config import M2, Config, ConfigError, EventDef, freeze, thaw
from .state_store import GlobalState, StateStore, StateView, StateWriter, from_json, to_json

SUPPORTED_MILESTONES = (1, M2)
# record.event["decision_source"] values (only present when tick() got a chosen_option_id).
DECISION_VOTE = "vote"
DECISION_FALLBACK = "auto_agent_fallback"
WARN_VOTE_REJECTED = "vote_option_rejected"


def empty_effects() -> dict[str, list]:
    return {
        "stress": [], "affinity": [],
        "memory_created": [], "memory_cued": [], "memory_repressed": [], "memory_reactivated": [],
    }


@dataclass
class RoundRecord:
    """One JSONL line (plan §4)."""
    round: int
    milestone: int
    crew: dict[str, dict[str, Any]]
    event: dict[str, Any] | None = None
    suppressed_events: list[dict[str, Any]] = field(default_factory=list)
    effects: dict[str, list] = field(default_factory=empty_effects)
    previous_round_context: dict[str, Any] = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)

    def to_json(self) -> dict:
        return {
            "round": self.round,
            "milestone": self.milestone,
            "crew": self.crew,
            "event": self.event,
            "suppressed_events": self.suppressed_events,
            "effects": self.effects,
            "previous_round_context": self.previous_round_context,
            "warnings": self.warnings,
        }


@dataclass(frozen=True)
class RoundPreview:
    """Decision-time view of the next round (be-m3 D1): state after S1-S3, the S4 event and
    the S5 options. token[cid] = {triggered, reasons, edge}; edge compares this preview view
    with the last committed view (plan D2). auto_scores / auto_choice (P5 D3): what S6
    auto_agent would score / choose on this view (empty / None without an event).
    Everything is frozen."""
    round: int
    view: StateView
    event: EventDef | None
    trigger_reason: str
    options: tuple[tags.EventOption, ...]
    token: Mapping[str, Mapping[str, Any]]
    auto_scores: Mapping[str, float] = field(default_factory=lambda: MappingProxyType({}))
    auto_choice: str | None = None


class RuleEngine:
    def __init__(self, cfg: Config, store: StateStore, writer: StateWriter) -> None:
        self._cfg = cfg
        self._store = store
        self._writer = writer

    @property
    def cfg(self) -> Config:
        return self._cfg

    def view(self) -> StateView:
        return self._store.view()

    def save(self, path: str | Path) -> None:
        self._store.save(path)

    def tick(self, chosen_option_id: str | None = None) -> RoundRecord:
        """Advance one round atomically; raises TickRolledBack on any failure.

        chosen_option_id (P5 D2 / D3): an outside decision (audience vote). It is only used
        when it names an enabled S5 option of this round's event; anything else falls back to
        auto_agent with warning vote_option_rejected. None keeps the record byte-identical to
        the plain tick()."""
        cfg = self._cfg
        outcome = None
        # Token flags of the last committed round, for the derived token_trigger.edge (M2 only).
        token_before = self._token_flags(self._store.view()) if cfg.milestone >= M2 else None
        with self._writer.transaction() as draft:      # S0
            draft.round += 1                            # S1
            round_no = draft.round
            stress_model.natural_stress(draft, cfg, round_no)   # S2
            if cfg.milestone >= M2:
                outcome = self._m2_stages(draft, round_no, chosen_option_id)   # S3-S10
            else:
                self._quiet_context(draft, round_no)    # S10
        # S11 commit happened on leaving the with-block.
        record = self._build_record(self._store.view(), token_before)   # S12
        if outcome is not None:
            record.event = outcome["event"]
            record.suppressed_events = outcome["suppressed_events"]
            record.effects = outcome["effects"]
            record.warnings = outcome["warnings"]
        return record

    def preview(self) -> RoundPreview:
        """S1-S5 of the next round on an independent copy of the committed state (be-m3 D1).
        The copy is discarded; no writer, no commit. M2 pipeline only."""
        cfg = self._cfg
        if cfg.milestone < M2:
            raise ConfigError(f"preview needs milestone >= {M2} (got {cfg.milestone})",
                              file=cfg.paths["params"], key_path=("engine", "milestone"))
        committed = self._store.view()
        draft = from_json(committed, cfg)
        draft.round += 1                                        # S1
        round_no = draft.round
        stress_model.natural_stress(draft, cfg, round_no)      # S2
        view, detection, options = self._detect_stage(draft, round_no)   # S3-S5
        before = self._token_flags(committed)
        token = {}
        for cid in cfg.params["crew_order"]:
            trig = memory_system.token_trigger(view, cid, cfg)
            token[cid] = {"triggered": trig.triggered, "reasons": list(trig.reasons),
                          "edge": trig.triggered and not before[cid]}
        auto_scores: dict[str, float] = {}
        auto_choice = None
        if detection.event is not None:                         # S6 scores, not applied
            decision = auto_agent.decide(options, view, cfg, tags.TagResolver(cfg.tags, cfg.params))
            auto_scores = dict(decision.scores)
            auto_choice = decision.chosen.option_id
        return RoundPreview(round=round_no, view=view, event=detection.event,
                            trigger_reason=detection.trigger_reason, options=tuple(options),
                            token=freeze(token), auto_scores=freeze(auto_scores), auto_choice=auto_choice)

    # ------------------------------------------------------------ M2 stages

    def _detect_stage(self, draft: GlobalState, round_no: int
                      ) -> tuple[StateView, event_trigger.Detection, tuple[tags.EventOption, ...]]:
        """S3 latent tension on the draft, then S4 detection and S5 options on a frozen view.
        Shared by tick() and preview(); options is () when no event fires."""
        cfg = self._cfg
        stress_model.evolve_latent_tension(draft, cfg)                    # S3
        view = freeze(to_json(draft))                                     # read-only S4-S6
        detection = event_trigger.detect(view, cfg, round_no)             # S4
        options: tuple[tags.EventOption, ...] = ()
        if detection.event is not None:
            options = event_trigger.build_options(detection.event, view, cfg, round_no)   # S5
        return view, detection, options

    def _m2_stages(self, draft: GlobalState, round_no: int,
                   chosen_option_id: str | None = None) -> dict[str, Any]:
        """S3-S10 on the draft. Returns the record parts; any exception rolls the tick back."""
        cfg = self._cfg
        effects = empty_effects()
        view, detection, options = self._detect_stage(draft, round_no)    # S3-S5
        warnings = list(detection.warnings)
        event_json = None
        affinity_change: dict[str, float] = {}
        written: set[tuple[str, str]] = set()
        chosen = None
        source = None
        if detection.event is None and chosen_option_id is not None:
            warnings.append(WARN_VOTE_REJECTED)                                 # nothing to vote on
        if detection.event is not None:
            event = detection.event
            resolver = tags.TagResolver(cfg.tags, cfg.params)
            decision = auto_agent.decide(options, view, cfg, resolver)          # S6
            chosen = decision.chosen
            if chosen_option_id is not None:                                    # S6 vote (P5 D3)
                voted = next((o for o in options if o.enabled and o.option_id == chosen_option_id), None)
                if voted is None:
                    source = DECISION_FALLBACK
                    warnings.append(WARN_VOTE_REJECTED)
                else:
                    source = DECISION_VOTE
                    chosen = voted
            bundle = resolver.resolve(chosen)                                   # S7
            self._apply_bundle(draft, bundle, round_no, effects, affinity_change)
            written = {(d.source, d.target) for d in bundle.affinity}
            event_json = {
                "event_id": event.event_id,
                "kind": event.kind,
                "title": event.title,
                "location": event.location,
                "actors": list(event.actors),
                "trigger_reason": detection.trigger_reason,
                "options": [
                    {
                        "option_id": o.option_id,
                        "causal_tag": o.causal_tag,
                        "skeleton_text": o.skeleton_text,
                        "enabled": o.enabled,
                        "requires_reason": o.requires_reason,
                        "score": decision.scores.get(o.option_id),
                        "score_breakdown": (decision.breakdowns[o.option_id].to_json()
                                            if o.option_id in decision.breakdowns else None),
                    }
                    for o in options
                ],
                "chosen_option": chosen.option_id,
                "causal_tag": chosen.causal_tag,
            }
            if source is not None:
                event_json["decision_source"] = source
                event_json["auto_choice"] = decision.chosen.option_id

        effects["affinity_regression"] = self._regress_affinity(draft, written)   # S7r

        repressed = memory_system.decay(draft, round_no, cfg)               # S8
        repressed += memory_system.enforce_capacity(draft, cfg)
        effects["memory_repressed"] = list(repressed)

        eng = draft.engine                                                  # S9
        if detection.event is not None:
            eng.rounds_since_event = 0
            eng.event_last_fired[detection.event.event_id] = round_no
            eng.event_suppressed.pop(detection.event.event_id, None)
        else:
            eng.rounds_since_event += 1
        for s in detection.suppressed:
            eng.event_suppressed[s["event_id"]] = eng.event_suppressed.get(s["event_id"], 0) + 1
        eng.affinity_window.append(dict(affinity_change))
        window = cfg.params["events"]["affinity_window_rounds"]
        eng.affinity_window[:] = eng.affinity_window[-window:]

        if detection.event is None:                                         # S10
            self._quiet_context(draft, round_no)
        else:
            templates = cfg.params["context_templates"]
            ctx = eng.previous_round_context
            ctx.last_narrative_summary = templates["event_summary"].format(
                title=detection.event.title, skeleton_text=chosen.skeleton_text)
            ctx.last_decision = templates["decision"].format(option_id=chosen.option_id,
                                                             causal_tag=chosen.causal_tag)
            ctx.last_affinity_change = dict(affinity_change)

        return {
            "event": event_json,
            "suppressed_events": [dict(s) for s in detection.suppressed],
            "effects": effects,
            "warnings": warnings,
        }

    def _apply_bundle(self, draft: GlobalState, bundle: tags.EffectBundle, round_no: int,
                      effects: dict[str, list], affinity_change: dict[str, float]) -> None:
        """S7: stress (§6.3), affinity (sum per pair, clip, record actual change), memory create
        then cues; cues skip memories the create step touched (plan D1)."""
        cfg = self._cfg
        effects["stress"] = stress_model.apply_stress_deltas(draft, bundle.stress, cfg)

        bounds = cfg.params["ranges"]["affinity"]
        totals: dict[tuple[str, str], float] = {}
        for d in bundle.affinity:
            totals[(d.source, d.target)] = totals.get((d.source, d.target), 0.0) + d.delta
        for (src, dst), delta in totals.items():
            before = draft.affinity[src][dst]
            after = float(stress_model.clip(before + delta, bounds))
            draft.affinity[src][dst] = after
            effects["affinity"].append({"source": src, "target": dst, "delta": delta,
                                        "before": before, "after": after})
            if after != before:
                affinity_change[conditions.pair_key(src, dst)] = after - before

        repressed_before = {m.memory_id for m in draft.memory_repressed}
        created, touched = memory_system.apply_create(draft, bundle.memory_create, round_no, cfg)
        crew_ids = memory_system.relevant_crew(bundle, cfg)
        cued, reactivated = memory_system.apply_cues(draft, bundle.cues, crew_ids, round_no, cfg,
                                                     skip_ids=touched)
        effects["memory_created"] = list(created)
        effects["memory_cued"] = list(cued)
        effects["memory_reactivated"] = ([mid for mid in touched if mid in repressed_before]
                                         + list(reactivated))

    def _regress_affinity(self, draft: GlobalState, written: set[tuple[str, str]]) -> list[dict]:
        """S7r (M2 only): affinity += (initial - affinity) x affinity.regression_rate per directed
        crew pair, initial taken from init_state. regression_scope "unwritten" skips the pairs a
        tag wrote this round; "all" regresses every pair. captain_projection is a separate,
        non-evolving structure and is never touched. Not counted in affinity_window /
        last_affinity_change (those stay tag-driven, so affinity_shift keeps its meaning)."""
        cfg = self._cfg
        params = cfg.params["affinity"]
        rate = params["regression_rate"]
        skip = written if params["regression_scope"] == "unwritten" else set()
        initial = cfg.init_state["affinity"]
        bounds = cfg.params["ranges"]["affinity"]
        changes = []
        for src, row in draft.affinity.items():
            for dst, before in row.items():
                if (src, dst) in skip:
                    continue
                after = float(stress_model.clip(before + (initial[src][dst] - before) * rate, bounds))
                if after != before:
                    row[dst] = after
                    changes.append({"source": src, "target": dst, "before": before, "after": after})
        return changes

    # ------------------------------------------------------------ stages

    def _token_flags(self, view: StateView) -> dict[str, bool]:
        return {cid: memory_system.token_trigger(view, cid, self._cfg).triggered
                for cid in self._cfg.params["crew_order"]}

    def _quiet_context(self, draft: GlobalState, round_no: int) -> None:
        templates = self._cfg.params["context_templates"]
        ctx = draft.engine.previous_round_context
        ctx.last_narrative_summary = templates["quiet_summary"].format(round=round_no)
        ctx.last_decision = ""
        ctx.last_affinity_change = {}

    def _build_record(self, view: StateView, token_before: dict[str, bool] | None = None) -> RoundRecord:
        """token_before (M2): token flags of the previous committed round. token_trigger.edge is
        then True only in the round the trigger turns from False to True. It is derived from
        two committed states and never feeds back into the state (M1 records have no edge,
        so the M1 baseline stays byte-identical)."""
        cfg = self._cfg
        crew = {}
        for cid in cfg.params["crew_order"]:
            c = view["crew"][cid]
            top = memory_system.strongest(view, cid)
            token = memory_system.token_trigger(view, cid, cfg).to_json()
            if token_before is not None:
                token["edge"] = token["triggered"] and not token_before[cid]
            crew[cid] = {
                "stress": c["stress"],
                "latent_tension": c["latent_tension"],
                "room_id": c["room_id"],
                "activity_intent": c["activity_intent"],
                "strongest_memory": None if top is None else {"event_id": top[0], "strength": top[1]},
                "emotional_underlay": memory_system.emotional_underlay(view, cid, cfg),
                "token_trigger": token,
            }
        return RoundRecord(
            round=view["round"],
            milestone=cfg.milestone,
            crew=crew,
            previous_round_context=thaw(view["engine"]["previous_round_context"]),
        )


def build_engine(cfg: Config, store: StateStore) -> RuleEngine:
    """Create the engine; it claims the store's one-shot writer."""
    if cfg.milestone not in SUPPORTED_MILESTONES:
        raise ConfigError(f"milestone {cfg.milestone} pipeline is not available in this build",
                          file=cfg.paths["params"], key_path=("engine", "milestone"))
    return RuleEngine(cfg, store, store.issue_writer())
