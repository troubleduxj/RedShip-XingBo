"""Push content assembly (P5 plan §3.6): crew_state, affinity summary, dialogue lines and
「薪」broadcast texts. Pure functions over frozen views / plain data. Every free text that
goes out is clipped to the llm.yaml limits and passed through secrets.redact.
"""
from __future__ import annotations

from typing import Any, Iterable, Mapping

from .. import hashrng, memory_system
from ..config import Config
from ..narrative.llm_config import LlmConfig
from ..narrative.secrets import redact
from ..state_store import StateView
from .schedule import Intent, tier_of
from .serve_config import ServeConfig

STRESS_DIGITS = 1
SOURCE_LLM = "llm"
SOURCE_TEMPLATE = "template"
XIN_MAX_CHARS = 200
TEMPLATE_EVENT = "event"
AMBIENT_INTENTS = ("meal", "rest")
ELLIPSIS = "…"


class _Blank(dict):
    def __missing__(self, key: str) -> str:
        return ""


def clip(text: str, max_chars: int) -> str:
    """Redacted text cut to max_chars (a cut ends with '…')."""
    text = redact(str(text))
    if len(text) <= max_chars:
        return text
    return text[:max(0, max_chars - len(ELLIPSIS))] + ELLIPSIS


def tokens_from_record(record) -> dict[str, dict[str, bool]]:
    """{crew: {triggered, edge}} of a committed round record (JSONL口径)."""
    return {cid: {"triggered": bool(c["token_trigger"]["triggered"]),
                  "edge": bool(c["token_trigger"].get("edge", False))}
            for cid, c in record.crew.items()}


def tokens_from_view(view: StateView, cfg: Config) -> dict[str, dict[str, bool]]:
    """Token flags of a committed view without an edge (used before the first round)."""
    return {cid: {"triggered": memory_system.token_trigger(view, cid, cfg).triggered, "edge": False}
            for cid in cfg.params["crew_order"]}


def crew_states(view: StateView, intents: Mapping[str, Intent], tokens: Mapping[str, Mapping[str, bool]],
                cfg: Config) -> list[dict[str, Any]]:
    bands = cfg.params["stress"]["bands"]
    out = []
    for cid in cfg.params["crew_order"]:
        char = cfg.params["characters"][cid]
        stress = view["crew"][cid]["stress"]
        intent = intents[cid]
        out.append({
            "id": cid, "name": char["name"], "short": char["short"],
            "stress": round(float(stress), STRESS_DIGITS), "tier": tier_of(stress, bands),
            "room": intent.room, "intent": intent.intent, "reason": intent.reason,
            "token": {"triggered": bool(tokens[cid]["triggered"]), "edge": bool(tokens[cid]["edge"])},
        })
    return out


def affinity_summary(view: StateView, changes: Iterable[Mapping[str, Any]], cfg: Config) -> dict[str, Any]:
    """30 directed pairs (1 decimal) + this round's tag changes (no regression)."""
    order = cfg.params["crew_order"]
    pairs = [{"source": src, "target": dst, "value": round(float(view["affinity"][src][dst]), STRESS_DIGITS)}
             for src in order for dst in order if src != dst]
    return {"pairs": pairs,
            "changes": [{"source": c["source"], "target": c["target"], "delta": round(float(c["delta"]), 3)}
                        for c in changes]}


def duration_ms(line: str, serve_cfg: ServeConfig) -> int:
    lines = serve_cfg.raw["lines"]
    return max(lines["dialogue_min_ms"], len(line) * lines["dialogue_ms_per_char"])


def dialogue_body(*, line_id: str, speaker: str, line: str, intent: Intent, tier: str, token_edge: bool,
                  event_id: str | None, source: str, llm_cfg: LlmConfig, serve_cfg: ServeConfig) -> dict[str, Any]:
    text = clip(line, llm_cfg.raw["limits"]["line_max_chars"])
    return {"line_id": line_id, "speaker": speaker, "line": text, "room": intent.room, "stress_tier": tier,
            "token_edge": bool(token_edge), "event_id": event_id, "intent": intent.intent, "source": source,
            "duration_ms": duration_ms(text, serve_cfg)}


def template_line(kind: str, speaker: str, round_no: int, fields: Mapping[str, Any], cfg: Config,
                  serve_cfg: ServeConfig) -> str:
    """Deterministic template line of serve.yaml lines.templates[kind]."""
    templates = serve_cfg.raw["lines"]["templates"][kind]
    pick = templates[int(hashrng.u(cfg.seed, round_no, f"line:{kind}:{speaker}") * len(templates))]
    char = cfg.params["characters"][speaker]
    return pick.format_map(_Blank(fields, short=char["short"], name=char["name"]))


def ambient_speaker(round_no: int, intents: Mapping[str, Intent], cfg: Config,
                    serve_cfg: ServeConfig) -> str | None:
    """Every ambient_every_rounds rounds: one crew member whose intent is meal / rest."""
    if round_no % serve_cfg.raw["lines"]["ambient_every_rounds"]:
        return None
    candidates = [cid for cid in cfg.params["crew_order"] if intents[cid].intent in AMBIENT_INTENTS]
    if not candidates:
        return None
    return candidates[int(hashrng.u(cfg.seed, round_no, "line:ambient") * len(candidates))]


def xin_system(round_no: int, time_text: str, summary: str, serve_cfg: ServeConfig) -> str:
    template = serve_cfg.raw["lines"]["xin"]["system"]
    return clip(template.format_map(_Blank(round=round_no, time=time_text, summary=summary)), XIN_MAX_CHARS)


def xin_summary(event_title: str | None, serve_cfg: ServeConfig) -> str:
    xin = serve_cfg.raw["lines"]["xin"]
    if event_title is None:
        return xin["quiet_summary"]
    return xin["event_summary"].format_map(_Blank(title=event_title))


def xin_result(option_id: str, text: str, source: str, serve_cfg: ServeConfig) -> str:
    xin = serve_cfg.raw["lines"]["xin"]
    return clip(xin["result"].format_map(_Blank(option_id=option_id, text=text,
                                                source_label=xin["source_labels"][source])), XIN_MAX_CHARS)


def xin_alert(short: str, serve_cfg: ServeConfig) -> str:
    return clip(serve_cfg.raw["lines"]["xin"]["alert"].format_map(_Blank(short=short)), XIN_MAX_CHARS)
